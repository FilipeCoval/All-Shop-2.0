export const NOTIFICATION_KINDS = ['orders','preorders','support','stock','campaigns','news','level','coins','referral'] as const;
export type NotificationKind = typeof NOTIFICATION_KINDS[number];
export type CustomerNotificationPreferences = Partial<Record<NotificationKind, boolean>>;
export function notificationKind(type?:string):NotificationKind|null {
  switch(type){
    case 'order_fulfilled':case 'order_status':return 'orders';
    case 'preorder_fulfilled':case 'preorder_status':return 'preorders';
    case 'support_reply':return 'support';
    case 'stock_alert':return 'stock';
    case 'campaign':return 'campaigns';
    case 'store_news':return 'news';
    case 'loyalty_level':return 'level';
    case 'allcoins':return 'coins';
    case 'referral':return 'referral';
    default:return null;
  }
}
export function acceptsCustomerNotification(user:Record<string,any>,type?:string) {
  const kind=notificationKind(type);
  if(!kind)return true; // Admin alerts and tests retain their existing behavior.
  if(user.isMerged || user.notificationPreferences?.[kind]===false)return false;
  return !['stock','campaigns','news'].includes(kind)||user.notificationsEnabled===true;
}
