/** Customer-linked ordinary vouchers retain their issuer for history, not redemption.
 * Old admin-issued rewards sometimes lack maxUsages; they are still single-use.
 * Campaigns retain their original level, customer and usage restrictions.
 */
export const couponSharingEnabled = false; // Enable only after private Firestore coupon rules are deployed.
type CouponPolicy = { userId?: unknown; loyaltyCampaign?: unknown; isActive?: unknown; maxUsages?: unknown; usageCount?: unknown };
export function couponUsageLimit(coupon: CouponPolicy): number | undefined {
  if (coupon.userId && !coupon.loyaltyCampaign) return 1;
  const limit = Number(coupon.maxUsages || 0);
  return Number.isFinite(limit) && limit > 0 ? limit : undefined;
}
export function couponAvailable(coupon: CouponPolicy): boolean {
  const limit = couponUsageLimit(coupon);
  return coupon.isActive === true && (limit === undefined || Number(coupon.usageCount || 0) < limit);
}
export function couponHolderAllowed(coupon: CouponPolicy, uid: string | null | undefined, sharing = couponSharingEnabled): boolean {
  if (!coupon.userId) return true;
  return (sharing && !coupon.loyaltyCampaign) || coupon.userId === uid;
}
