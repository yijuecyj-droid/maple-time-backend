/**
 * Maple Time · Leveling Engine — Types
 */

export type OrderStatus = "completed" | "cancelled_by_seller" | "refunded";

export interface Order {
  id: string;
  sellerId: string;
  buyerId: string;
  /** Gross merchandise value in ¥ (or minor-unit-consistent number). */
  gmv: number;
  /** Buyer rating of this order, 1–5. Undefined = not yet rated. */
  rating?: number;
  /** True if the buyer has purchased from this seller before. */
  isRepeatBuyer: boolean;
  status: OrderStatus;
  /** Epoch ms when the order completed. */
  completedAt: number;
}

/** Auxiliary (non-transaction) EXP action types. */
export type AuxType =
  | "main_task" // one-off onboarding tasks
  | "reputation" // good review received, favourited, on-time
  | "milestone" // cumulative achievements
  | "activity" // streak / monthly active
  | "side_task"; // challenges, paid tasks, pop-up attendance

export interface AuxAction {
  userId: string;
  type: AuxType;
  /** Requested EXP before caps/decay. */
  amount: number;
  /** Sub-key to track repeat-decay for the SAME task (e.g. "7day-challenge"). */
  taskKey?: string;
  /** Epoch ms. */
  at: number;
}

export type ExpState = "pending" | "settled" | "discarded";

export interface ExpEntry {
  id: string;
  userId: string;
  amount: number;
  source: "transaction" | "mentor" | AuxType;
  state: ExpState;
  /** Epoch ms the entry was created. */
  createdAt: number;
  /** Reference to the order, when applicable. */
  orderId?: string;
}

export interface LevelInfo {
  /** 0-based big level index. */
  level: number;
  /** Display name, e.g. "成熟". */
  name: string;
  /** Sub-segment within the big level, 1..subSegments. */
  segment: number;
  /** Total settled EXP. */
  totalExp: number;
  /** EXP still needed to reach the next big level (0 if maxed). */
  toNextLevel: number;
}

export interface RiskContext {
  /** Returns true if this order looks like a self-deal (same device/pay/IP/identity). */
  isSelfDeal: (order: Order) => boolean;
  /** Returns true if the order passes fraud checks at settlement time. */
  passesRiskCheck: (order: Order) => boolean;
  /** Returns true if the order was reversed (refund/chargeback) after completion. */
  isReversed: (orderId: string) => boolean;
}
