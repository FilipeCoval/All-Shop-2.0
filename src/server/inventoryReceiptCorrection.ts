import { normaliseVariant, timestampToMillis } from '../../services/server/stock-utils.js';
import type { ReservationData } from './stockProjection.js';

/** Quantity holds are not tied to one lot. A received lot must not be withdrawn
 * while any active hold could depend on it, including legacy unclassified stock. */
export const hasReceiptCorrectionReservation = (
  productId: number, variant: unknown, reservations: ReservationData[], now = Date.now(),
) => {
  const lotVariant = normaliseVariant(variant);
  return reservations.some((reservation) => {
    const heldVariants = [normaliseVariant(reservation.variantKey ?? reservation.variantName), normaliseVariant(reservation.variantName ?? reservation.variantKey)];
    return Number(reservation.productId) === productId
      && Number(reservation.quantity) > 0
      && (timestampToMillis(reservation.expiresAt) > now || reservation.kind === 'ORDER' || Boolean(reservation.orderId))
      && (!lotVariant || heldVariants.some(heldVariant => !heldVariant || lotVariant === heldVariant));
  });
};
