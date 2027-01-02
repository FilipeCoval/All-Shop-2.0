import { auth } from '../../lib/firebase';
import type { OrderStatus } from './adminTypes';
import { adminApiErrorMessage, isRetryableAdminResponse, parseAdminApiPayload } from './adminRequestPolicy';

const pause = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));
const adminApiPath = (resource: 'catalog' | 'inventory' | 'marketing' | 'misc' | 'orders' | 'traffic' | 'loyalty' | 'loyalty-profile') => `/api/admin?resource=${resource}`;

async function callAdminApi(path: string, body: Record<string, unknown>, options: { retryTransient?: boolean } = {}) {
  const user = auth?.currentUser;
  if (!user) throw new Error('A sessão terminou. Entre novamente.');
  const requestId = globalThis.crypto?.randomUUID?.() ?? `admin-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let token = await user.getIdToken();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-AllShop-Request': requestId },
        body: JSON.stringify(body),
      });
    } catch {
      if (options.retryTransient && attempt === 0) { await pause(700); continue; }
      throw new Error(`Não foi possível contactar o servidor. O rascunho foi mantido. (referência ${requestId})`);
    }

    const raw = await response.text().catch(() => '');
    const result = parseAdminApiPayload(raw);
    if (response.ok && result?.success === true) return result;

    const sessionCanRefresh = response.status === 401 && attempt === 0;
    const transientCanRetry = Boolean(options.retryTransient && attempt === 0 && isRetryableAdminResponse(response.status, result));
    if (sessionCanRefresh || transientCanRetry) {
      if (sessionCanRefresh) token = await user.getIdToken(true);
      await pause(response.status === 429 ? 1200 : 700);
      continue;
    }
    throw new Error(adminApiErrorMessage(response.status, result, response.headers.get('x-vercel-id') ?? requestId));
  }
  throw new Error(`Não foi possível concluir a operação após nova tentativa. O rascunho foi mantido. (referência ${requestId})`);
}

export const adminMutationsAvailable = import.meta.env.PROD || import.meta.env.VITE_ADMIN_API_ENABLED === 'true';

export const loadAfterSales = () => callAdminApi(adminApiPath('orders'), { action: 'after_sales_list' }, { retryTransient: true });
export const loadTrafficSummary = () => callAdminApi(adminApiPath('traffic'), { action: 'summary' }, { retryTransient: true });
export const loadAnnualMedals = () => callAdminApi(adminApiPath('loyalty-profile'), {action:'admin_medals'}, {retryTransient:true});
export const confirmAnnualMedal = (userId:string,year:number,level:string) => callAdminApi(adminApiPath('loyalty-profile'), {action:'confirm_medal',userId,year,level});
export const loadLoyaltyReviews = () => callAdminApi(adminApiPath('loyalty'), { action: 'list' }, { retryTransient: true });
export const verifyLoyaltyOrder = (documentId: string, fingerprint: string) => callAdminApi(adminApiPath('loyalty'), { action: 'verify', documentId, fingerprint, confirmed: true });
export const recordLoyaltyFreight = (documentId: string, fingerprint: string, cents: number) => callAdminApi(adminApiPath('loyalty'), { action: 'record_freight', documentId, fingerprint, cents, confirmed: true });
export const revokeLoyaltyOrder = (orderId: string) => callAdminApi(adminApiPath('loyalty'), { action: 'revoke', orderId });
export const saveAfterSales = (orderId: string, payload: Record<string, unknown>) => callAdminApi(adminApiPath('orders'), { ...payload, action: 'after_sales', orderId }, { retryTransient: true });

export const confirmFixedOrderColor = (orderId: string, productId: number, color: string) => callAdminApi(adminApiPath('orders'), { action: 'confirm_fixed_color', orderId, productId, color });
export const setOrderStatus = (orderId: string, status: OrderStatus, manualConfirmation = false) => callAdminApi(adminApiPath('orders'), { action: 'set_status', orderId, status, ...(manualConfirmation ? { manualConfirmation: true } : {}) }, { retryTransient: true });
export const recoverTelegramOrder = (payload: Record<string, unknown>) => callAdminApi(adminApiPath('orders'), { action: 'recover_telegram_order', ...payload });
export const createManualOrder = (payload: Record<string, unknown>) => callAdminApi(adminApiPath('orders'), { action: 'create_manual_order', ...payload });
export const linkOrderToCustomerAccount = (orderId: string, accountEmail: string) => callAdminApi(adminApiPath('orders'), { action: 'link_customer_account', orderId, accountEmail });
export const updateOrderTracking = (orderId: string, trackingNumber: string, packageTrackingNumbers?: string[]) => callAdminApi(adminApiPath('orders'), { action: 'update_tracking', orderId, trackingNumber, ...(packageTrackingNumbers ? { packageTrackingNumbers } : {}) }, { retryTransient: true });
export const updateOrderShippingAddress = (orderId: string, address: Record<string, string>) => callAdminApi('/api/update-order', { action: 'update_shipping_address', orderId, address });
export const updateOrderStoreShippingCost = (orderId: string, cents: number, expectedRevision: number) => callAdminApi(adminApiPath('orders'), {action:'update_store_shipping_cost',orderId,cents,expectedRevision}, {retryTransient:true});
export const fulfillOrder = (orderId: string, selections: Array<{ serialNumber: string; itemIndex: number }>, trackingNumber: string, packageTrackingNumbers?: string[]) => callAdminApi(adminApiPath('orders'), { action: 'fulfill_order', orderId, selections, trackingNumber, ...(packageTrackingNumbers ? { packageTrackingNumbers } : {}) });
export const correctFulfillmentSerials = (orderId: string, selections: Array<{ serialNumber: string; itemIndex: number }>) => callAdminApi(adminApiPath('orders'), { action: 'correct_fulfillment_serials', orderId, selections });
export const releasePendingOrderSerials = (orderId: string) => callAdminApi(adminApiPath('orders'), { action: 'release_pending_serials', orderId }, { retryTransient: true });
export const confirmPreorderDeposit = (orderId: string) => callAdminApi(adminApiPath('orders'), { action: 'confirm_preorder_deposit', orderId });
export const confirmPreorderBalance = (orderId: string) => callAdminApi(adminApiPath('orders'), { action: 'confirm_preorder_balance', orderId });
export const cancelPreorder = (orderId: string) => callAdminApi(adminApiPath('orders'), { action: 'cancel_preorder', orderId });
export const deleteCancelledOrder = (orderId: string) => callAdminApi(adminApiPath('orders'), { action: 'delete_cancelled_order', orderId });
export const reviewOrderRequest = (orderId: string, requestKind: 'cancellation' | 'return', decision: 'approve' | 'reject', reviewNote = '') => callAdminApi(adminApiPath('orders'), { action: 'review_request', orderId, requestKind, decision, reviewNote });
export const saveCatalogProduct = (product: Record<string, unknown>) => callAdminApi(adminApiPath('catalog'), { action: 'save_product', product });
export const saveVariantPublicText = (productId: number, variantName: string, displayName: string, description: string, features: string[]) => callAdminApi(adminApiPath('catalog'), { action: 'set_variant_label', productId, variantName, displayName, description, features });
export const reviewCatalogContent = () => callAdminApi(adminApiPath('catalog'), { action: 'review_catalog_content' }, { retryTransient: true });
export const deleteProductReview = (reviewId: string, productId: number) => callAdminApi(adminApiPath('catalog'), { action: 'delete_review', reviewId, productId });
export const deleteStoreReview = (reviewId: string) => callAdminApi(adminApiPath('catalog'), { action: 'delete_store_review', reviewId });
export const saveInventoryLot = (lot: Record<string, unknown>, lotId: string) => callAdminApi(adminApiPath('inventory'), { action: 'save_lot', lotId, lot }, { retryTransient: true });
export const revertInventoryLotReceipt = (lotId: string, publicProductId: number, reason: string) => callAdminApi(adminApiPath('inventory'), { action: 'correct_lot_receipt', lotId, publicProductId, reason }, { retryTransient: true });
export const confirmInventoryLotReceived = (lotId: string, publicProductId: number) => callAdminApi(adminApiPath('inventory'), { action: 'confirm_lot_received', lotId, publicProductId }, { retryTransient: true });
export const confirmInventoryCashbackReceived = (lotId: string, paidDate: string) => callAdminApi(adminApiPath('inventory'), { action: 'confirm_cashback_received', lotId, paidDate }, { retryTransient: true });
export const deleteInventoryLot = (publicProductId: number, lotId: string) => callAdminApi(adminApiPath('inventory'), { action: 'delete_lot', publicProductId, lotId });
export const syncProductStock = (publicProductId: number) => callAdminApi(adminApiPath('inventory'), { action: 'sync_product', publicProductId }, { retryTransient: true });
export const classifyLegacyInventoryLots = (publicProductId: number, variant: string) => callAdminApi(adminApiPath('inventory'), { action: 'classify_legacy_lots', publicProductId, variant }, { retryTransient: true });
export const correctLegacyInventorySale = (publicProductId: number, lotId: string, quantity: number, reason: string) => callAdminApi(adminApiPath('inventory'), { action: 'correct_legacy_sale', publicProductId, lotId, quantity, reason });
export const saveCoupon = (coupon: Record<string, unknown>) => callAdminApi(adminApiPath('misc'), { action: 'save_coupon', coupon });
export const updateSupportTicket = (ticketId: string, status: string, priority: string, message = '') => callAdminApi(adminApiPath('misc'), { action: 'update_ticket', ticketId, status, priority, message });
export const markSupportTicketRead = (ticketId: string) => callAdminApi(adminApiPath('misc'), { action: 'mark_ticket_read', ticketId });
export const updateProductRequest = (requestId: string, status: string, adminComment = '') => callAdminApi(adminApiPath('misc'), { action: 'update_request', requestId, status, adminComment });
export const updateImportStatus = (shipmentId: string, status: string) => callAdminApi(adminApiPath('misc'), { action: 'update_import_status', shipmentId, status });
export const saveImportShipment = (shipment: Record<string, unknown>) => callAdminApi(adminApiPath('misc'), { action: 'save_import', shipment });
export const deleteImportShipment = (shipmentId: string) => callAdminApi(adminApiPath('misc'), { action: 'delete_import', shipmentId });
export const adjustClientPoints = (userId: string, amount: number, reason: string) => callAdminApi(adminApiPath('misc'), { action: 'adjust_points', userId, amount, reason });
export const updateClientFreebieQuota = (userId: string, freebieQuota: number) => callAdminApi(adminApiPath('misc'), { action: 'update_client_quota', userId, freebieQuota }, { retryTransient: true });
export const recalculateClientLoyalty = (userId: string) => callAdminApi(adminApiPath('misc'), { action: 'recalculate_client_loyalty', userId }, { retryTransient: true });
export const mergeClientAccounts = (primaryUserId: string, duplicateUserId: string, confirmation: string) => callAdminApi(adminApiPath('misc'), { action: 'merge_client_accounts', primaryUserId, duplicateUserId, confirmation });
export const saveCategory = (category: Record<string, unknown>) => callAdminApi(adminApiPath('misc'), { action: 'save_category', category });
export const deleteCategory = (categoryId: string) => callAdminApi(adminApiPath('misc'), { action: 'delete_category', categoryId });
export const testTelegramNotification = (orderId = '') => callAdminApi(adminApiPath('misc'), { action: 'test_telegram_notification', ...(orderId ? { orderId } : {}) });
export const registerAdminPushToken = (token: string) => callAdminApi(adminApiPath('misc'), { action: 'register_admin_push', token }, { retryTransient: true });
export const sendMarketingPush = (message: Record<string, unknown>) => callAdminApi(adminApiPath('marketing'), message);
export const notifyStockWaitlist = (message: Record<string, unknown>) => callAdminApi(adminApiPath('marketing'), { action: 'notify_stock_waitlist', ...message });
export const closeStockWaitlist = (alertIds: string[]) => callAdminApi(adminApiPath('marketing'), { action: 'close_stock_waitlist', alertIds });
