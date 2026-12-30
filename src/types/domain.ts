export interface ProductVariant {
  name: string;
  displayName?: string;
  price: number;
  originalPrice?: number | null;
  image?: string;
  description?: string;
  features?: string[];
  stock?: number;
}
export interface Product {
  id: number;
  name: string;
  category: string;
  price: number;
  originalPrice?: number;
  promoEndsAt?: string | null;
  image: string;
  images?: string[];
  description: string;
  stock: number;
  variants?: ProductVariant[];
  variantLabel?: string;
  features?: string[];
  badges?: string[];
  comingSoon?: boolean;
  availabilityMode?: import('../domain/productAvailability').ProductAvailabilityMode;
  isPrivate?: boolean;
  isFreebie?: boolean;
  weight?: number;
  specs?: Record<string, string | boolean>;
  maxQuantityPerOrder?: number;
  preorder?: {
    enabled: boolean;
    capacity: number;
    reservedQuantity: number;
    variantCapacities?: Record<string, number>;
    reservedByVariant?: Record<string, number>;
    estimatedDispatchDate: string;
    depositPercent: 50;
    paymentDeadlineHours: number;
    note?: string;
  };
}

export interface ProductReview {
  id: string;
  productId: number;
  userName: string;
  rating: number;
  comment: string;
  date: string;
  images?: string[];
}

export interface CartItem {
  key: string;
  productId: number;
  name: string;
  image: string;
  price: number;
  quantity: number;
  variantName?: string;
  availableStock: number;
  maxQuantityPerOrder?: number;
}
