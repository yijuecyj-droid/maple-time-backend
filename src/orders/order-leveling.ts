import {
  LevelingEngine,
  type LevelingConfig,
  type Order as EngineOrder,
  type RiskContext,
} from "../leveling/index.js";
import type { OrderRepo } from "./order-repo.js";
import type { Order } from "./order.js";
import type { OrderLifecycle } from "./order-service.js";

export interface UserLevel {
  level: number;
  name: string;
  segment: number;
  totalExp: number;
  toNextLevel: number;
}

export interface ExpTotals {
  total: number;
  tx: number;
  aux: number;
}

/**
 * Adapter between the order domain and the leveling engine.
 *
 * Orders are the single source of truth. Every settlement rebuilds the engine
 * from the latest stored order state, which guarantees:
 *  - EXP survives restarts/redeploys (call `hydrate()` on startup),
 *  - ratings given AFTER completion still earn their quality bonus,
 *  - refunded orders are always excluded,
 *  - settlement is idempotent (safe to run on a timer).
 */
export class OrderLeveling implements OrderLifecycle {
  private readonly knownOrders = new Map<string, Order>();
  private readonly mentors = new Map<string, { mentorId: string; at: number }>();
  private engine: LevelingEngine;

  constructor(
    private readonly orders: OrderRepo,
    private readonly config: Partial<LevelingConfig> = {},
  ) {
    this.engine = this.createEngine();
  }

  private createEngine(): LevelingEngine {
    const risk: RiskContext = {
      isSelfDeal: (order) => order.buyerId === order.sellerId,
      passesRiskCheck: () => true,
      isReversed: (orderId) =>
        this.knownOrders.get(orderId)?.status === "refunded" ||
        this.orders.findById(orderId)?.status === "refunded",
    };
    return new LevelingEngine(risk, this.config);
  }

  /** Load every completed/refunded order from storage. Call once on startup. */
  hydrate(): number {
    let loaded = 0;
    for (const order of this.orders.listAll()) {
      if (
        order.completedAt !== undefined &&
        (order.status === "completed" || order.status === "refunded")
      ) {
        this.knownOrders.set(order.id, order);
        loaded++;
      }
    }
    return loaded;
  }

  onOrderComplete(order: Order): void {
    if (order.status !== "completed" || order.completedAt === undefined) {
      return;
    }
    this.knownOrders.set(order.id, order);
  }

  onOrderRefund(order: Order): void {
    if (order.status === "refunded") {
      this.knownOrders.set(order.id, order);
    }
  }

  setMentor(apprenticeId: string, mentorId: string, at: number): void {
    if (apprenticeId === mentorId) return;
    this.mentors.set(apprenticeId, { mentorId, at });
  }

  /**
   * Rebuild the engine from the latest order state and settle everything
   * past the hold period as of `now`. Idempotent: safe to run repeatedly.
   */
  runDailySettlement(now: number): Set<string> {
    const engine = this.createEngine();
    for (const [apprenticeId, { mentorId, at }] of this.mentors) {
      engine.setMentor(apprenticeId, mentorId, at);
    }

    for (const [id, known] of this.knownOrders) {
      const latest = this.orders.findById(id) ?? known;
      this.knownOrders.set(id, latest);
      if (latest.status !== "completed" || latest.completedAt === undefined) {
        continue;
      }
      const engineOrder: EngineOrder = {
        id: latest.id,
        sellerId: latest.sellerId,
        buyerId: latest.buyerId,
        gmv: latest.gmv,
        rating: latest.rating,
        isRepeatBuyer: latest.isRepeatBuyer,
        status: "completed",
        completedAt: latest.completedAt,
      };
      engine.onOrderComplete(engineOrder);
    }

    const touched = engine.runSettlement(now);
    this.engine = engine;
    return touched;
  }

  getLevel(userId: string): UserLevel {
    return { ...this.engine.getLevel(userId) };
  }

  getExpTotals(userId: string): ExpTotals {
    return { ...this.engine.getTotals(userId) };
  }
}
