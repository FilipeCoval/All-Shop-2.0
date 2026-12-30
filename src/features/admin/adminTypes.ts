import type { Product, ProductReview } from '../../types/domain';
import type { AfterSalesCase, AfterSalesPublicUnit } from '../../domain/afterSales';

export type OrderStatus =
  | 'A confirmar'
  | 'Pendente'
  | 'Processamento'
  | 'Pago'
  | 'Enviado'
  | 'Entregue'
  | 'Cancelado'
  | 'Reclamação'
  | 'Devolvido'
  | 'Levantamento em Loja';

export interface InventoryUnit {
  afterSalesState?: string;
  afterSalesCaseId?: string;
  id?: string;
  serialNumber?: string;
  internalLabel?: string;
  barcode?: string;
  notes?: string;
  status?: string;
  addedAt?: string;
  reservedBy?: string;
  reservedUntil?: string;
  soldAt?: string;
  soldToOrder?: string;
  soldToCustomerName?: string;
  soldToCustomerEmail?: string;
}

export interface InventoryLot {
  id: string;
  publicProductId?: number;
  name: string;
  variant?: string;
  supplierName?: string;
  supplierOrderId?: string;
  purchaseDate?: string;
  quantityBought: number;
  quantitySold: number;
  purchasePrice?: number;
  salePrice?: number;
  status?: string;
  receiptStatus?: 'IN_TRANSIT' | 'RECEIVED';
  expectedArrivalDate?: string;
  receivedAt?: string | { seconds?: number; toDate?: () => Date };
  cashbackStatus?: string;
  cashbackValue?: number;
  cashbackPlatform?: string;
  cashbackExpectedDate?: string;
  cashbackPaidDate?: string;
  grossPurchaseTotal?: number;
  supplierShippingCost?: number;
  customsCost?: number;
  units?: InventoryUnit[];
}

export interface StockReservation {
  id: string;
  productId: number;
  variantName?: string;
  variantKey?: string;
  quantity: number;
  expiresAt: number | { seconds?: number; toMillis?: () => number };
}

export interface AdminOrderItem {
  productId?: number;
  name?: string;
  quantity?: number;
  price?: number;
  /** Artigo vendido por pedido, sem ficha pública nem movimento de inventário. */
  isCustom?: boolean;
  /** Custo unitário indicado numa encomenda manual fora do catálogo. */
  unitCost?: number;
  selectedVariant?: string;
  color?: string;
  image?: string;
  unitIds?: string[];
  serialNumbers?: string[];
}

export interface AdminOrderPackage {
  id: string;
  trackingNumber?: string;
  weight?: number;
  items: AdminOrderItem[];
}

export interface AdminOrder {
  trackingProvider?: 'IZIGO';
  izigoShipment?: import('../../domain/izigoShipping').IzigoOrderAssociation;
  amendmentPayment?: import('../../domain/orderAmendment').OrderAmendmentPayment;
  amendmentRevision?: number;
  afterSalesCount?: number;
  afterSalesUnits?: AfterSalesPublicUnit[];
  id: string;
  userId?: string | null;
  guestToken?: string;
  date?: string;
  total?: number;
  subtotal?: number;
  discountValue?: number;
  shippingCost?: number;
  storeShippingCost?: number;
  totalProductCost?: number;
  serialNumbersUsed?: string[];
  fulfillmentStatus?: string;
  fulfilledAt?: string;
  fulfilledBy?: string;
  status: OrderStatus;
  stockDeducted?: boolean;
  stockReservationMode?: 'QUANTITY';
  stockReservationReleasedAt?: string;
  awaitingCustomerConfirmation?: boolean;
  confirmationDeadlineAt?: string;
  preorder?: {
    kind?: 'PREORDER'; productId?: number; variantName?: string | null; quantity?: number;
    status?: 'DEPOSIT_PENDING' | 'DEPOSIT_RECEIVED' | 'BALANCE_RECEIVED' | 'CANCELLED' | 'EXPIRED' | 'FULFILLED';
    capacityHeld?: boolean; depositPercent?: number; depositDue?: number; balanceDue?: number;
    depositDeadlineAt?: string; estimatedDispatchDate?: string; termsAcceptedAt?: string;
    messagePlatform?: 'WHATSAPP' | 'TELEGRAM'; messageConfirmedAt?: string;
    messagePending?: boolean;
    depositReceivedAt?: string; balanceReceivedAt?: string; capacityReleasedAt?: string;
    lines?: Array<{ productId: number; variantName?: string | null; quantity: number; estimatedDispatchDate?: string }>;
    productIds?: number[]; editedAt?: string;
  };
  shippingInfo?: {
    name?: string; email?: string; phone?: string; street?: string; doorNumber?: string;
    addressExtra?: string; zip?: string; city?: string; paymentMethod?: string; deliveryMethod?: string;
  };
  items?: AdminOrderItem[];
  packages?: AdminOrderPackage[];
  trackingNumber?: string;
  statusHistory?: Array<{ status?: string; date?: string; notes?: string }>;
  cancellationRequest?: { status?: string; type?: string; reason?: string; requestedAt?: string };
  returnRequest?: { status?: string; reason?: string; requestedAt?: string; date?: string };
}

export interface AdminSnapshot {
  storeReviews: Array<{ id: string; orderId: string; name: string; overall: number; response: number; shipping: number; comment: string; date: string }>;
  afterSales: AfterSalesCase[];
  products: Product[];
  reviews: ProductReview[];
  lots: InventoryLot[];
  reservations: StockReservation[];
  orders: AdminOrder[];
  users: AdminUser[];
  coupons: AdminCoupon[];
  tickets: SupportTicket[];
  imports: ImportShipment[];
  requests: ProductRequest[];
  categories: StoreCategory[];
  audit: AdminAuditEntry[];
  stockAlerts: StockAlert[];
}

export interface StockAlert {
  id: string;
  email?: string;
  productId?: number;
  productName?: string;
  variantName?: string;
  date?: string | { seconds?: number; toDate?: () => Date };
  status?: 'PENDING' | 'NOTIFIED' | string;
  notifiedAt?: string | { seconds?: number; toDate?: () => Date };
  notifiedBy?: string;
}

export interface AdminUser {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  tier?: string;
  loyaltyPoints?: number;
  totalSpent?: number;
  freebieQuota?: number;
  pointsHistory?: AdminPointHistory[];
  isGuest?: boolean;
  isMerged?: boolean;
  mergedInto?: string;
  fcmToken?: string;
  deviceTokens?: string[];
}

export interface AdminPointHistory {
  id?: string;
  date?: string;
  amount?: number;
  reason?: string;
  adjustedBy?: string;
}

export interface AdminAuditEntry {
  id: string;
  action?: string;
  targetId?: string;
  targetType?: string;
  targetLabel?: string;
  operation?: 'CRIADO' | 'ALTERADO' | 'APAGADO' | string;
  summary?: string;
  changedFields?: string[];
  changes?: Array<{ field?: string; before?: string; after?: string }>;
  details?: Record<string, unknown>;
  actorType?: 'ADMIN' | 'CLIENT' | 'SYSTEM' | string;
  adminEmail?: string;
  createdAt?: string | { seconds?: number; toDate?: () => Date };
}

export interface AdminCoupon {
  loyaltyCampaign?: import('../../domain/loyaltyCampaign').LoyaltyCampaign | null;
  id: string;
  code?: string;
  type?: 'PERCENTAGE' | 'FIXED';
  value?: number;
  minPurchase?: number;
  maxDiscount?: number | null;
  validProductId?: number | null;
  isActive?: boolean;
  usageCount?: number;
  maxUsages?: number;
}

export interface SupportTicket {
  id: string;
  userId?: string;
  subject?: string;
  description?: string;
  customerName?: string;
  customerEmail?: string;
  category?: string;
  status?: string;
  priority?: string;
  createdAt?: string;
  updatedAt?: string;
  orderId?: string;
  messages?: SupportTicketMessage[];
  unreadUser?: boolean;
  unreadAdmin?: boolean;
}

export interface SupportTicketMessage {
  id: string;
  senderId?: string;
  senderName?: string;
  role: 'user' | 'admin' | 'system';
  text: string;
  timestamp?: string;
  attachments?: string[];
}

export interface ImportShipment {
  id: string;
  name?: string;
  status?: 'GATHERING' | 'SHIPPED' | 'RECEIVED';
  agentShippingCost?: number;
  customsCost?: number;
  distributionMethod?: 'QUANTITY' | 'VALUE';
  purchaseCurrency?: 'EUR' | 'USD' | 'GBP' | 'CNY' | 'OTHER';
  actualPaidEur?: number;
  exchangeRate?: number;
  trackingNumber?: string;
  estimatedArrival?: string;
  notes?: string;
  orders?: ImportOrder[];
  createdAt?: string;
}

export interface ImportOrder {
  id: string;
  supplierName?: string;
  orderNumber?: string;
  localShippingCost?: number;
  items?: ImportItem[];
}

export interface ImportItem {
  id: string;
  publicProductId?: number;
  name?: string;
  variant?: string;
  quantity?: number;
  unitPrice?: number;
  purchaseTotal?: number;
  salePrice?: number;
  cashbackValue?: number;
  cashbackPlatform?: string;
  cashbackStatus?: 'NONE' | 'PENDING' | 'RECEIVED' | 'REJECTED';
  cashbackExpectedDate?: string;
}

export interface ProductRequest {
  id: string;
  userId?: string;
  productName?: string;
  userEmail?: string;
  category?: string;
  state?: string;
  urgency?: string;
  specifications?: string;
  details?: string;
  budgetRange?: string;
  referenceLink?: string;
  notificationsEnabled?: boolean;
  photos?: string[];
  status?: string;
  adminComment?: string;
  userDecision?: 'Aceite' | 'Recusada' | string;
  createdAt?: string | { seconds?: number; toDate?: () => Date };
  updatedAt?: string | { seconds?: number; toDate?: () => Date };
}

export interface StoreCategory {
  id: string;
  name?: string;
  image?: string;
  order?: number;
}

export interface StockGroup {
  productId: number | null;
  name: string;
  lots: number;
  variants: string[];
  physical: number;
  incoming: number;
  reserved: number;
  available: number;
  sold: number;
  published: number;
  warnings: string[];
  lotItems: InventoryLot[];
}
