export const storeReviewRating = (value: unknown) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 5 ? Number(value) : null;

export const canReviewStoreOrder = (order: { status?: string; storeReviewedAt?: unknown }) => order.status === 'Entregue' && !order.storeReviewedAt;
