export type OrderStatus =
  | "created"
  | "completed"
  | "cancelled_by_seller"
  | "refunded";

export interface Order {
  id: string;
  listingId: string;
  sellerId: string;
  buyerId: string;
  gmv: number;
  status: OrderStatus;
  rating?: number;
  isRepeatBuyer: boolean;
  createdAt: number;
  completedAt?: number;
}
