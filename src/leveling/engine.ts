/**
 * Maple Time · Leveling Engine — Core
 *
 * Implements the EXP algorithm spec:
 *   §2 EXP formulas (transaction, mentor, level resolution)
 *   §3 Anti-cheat (self-deal block, settlement hold, refund clawback)
 *   §4 Anti-inflation (daily/weekly caps, non-tx ratio, repeat decay)
 *
 * The engine is storage-agnostic: it holds state in memory and exposes
 * pure-ish methods. Wire the persistence (DB) and risk signals via the
 * injected RiskContext. Deterministic given inputs + injected `now`.
 */

import { DEFAULT_CONFIG, LevelingConfig } from "./config";
import {
  Order,
  AuxAction,
  AuxType,
  ExpEntry,
  ExpState,
  LevelInfo,
  RiskContext,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

interface UserAccount {
  userId: string;
  totalExp: number; // settled EXP only
  txExp: number; // settled EXP from transactions + mentor
  auxExp: number; // settled EXP from non-tx sources
  mentorId?: string;
  mentorSince?: number; // epoch ms
}

let _seq = 0;
const nextId = (p: string) => `${p}_${Date.now().toString(36)}_${(_seq++).toString(36)}`;

export class LevelingEngine {
  private cfg: LevelingConfig;
  private users = new Map<string, UserAccount>();
  private pending: ExpEntry[] = [];
  private ledger: ExpEntry[] = []; // settled + discarded, for auditability
  private risk: RiskContext;

  // aux rate-limit tracking (per user)
  private dailyAux = new Map<string, { day: number; used: number }>();
  private weeklyAux = new Map<string, { week: number; used: number }>();
  private taskRepeats = new Map<string, number>(); // `${userId}:${taskKey}` -> count

  constructor(risk: RiskContext, cfg: Partial<LevelingConfig> = {}) {
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
    this.risk = risk;
  }

  // ---------- account helpers ----------
  private acct(userId: string): UserAccount {
    let a = this.users.get(userId);
    if (!a) {
      a = { userId, totalExp: 0, txExp: 0, auxExp: 0 };
      this.users.set(userId, a);
    }
    return a;
  }

  /** Register a mentor relationship (single-layer; enforced at settlement). */
  setMentor(apprenticeId: string, mentorId: string, at: number): void {
    if (apprenticeId === mentorId) return; // no self-mentoring
    const a = this.acct(apprenticeId);
    a.mentorId = mentorId;
    a.mentorSince = at;
  }

  // ---------- §2.1 transaction EXP ----------
  /** Compute EXP for a single completed order (before settlement). */
  computeTxExp(order: Order): number {
    if (order.status !== "completed") {
      if (order.status === "refunded") {
        // clawback handled at settlement; a fresh compute returns negative base
        return -this.baseGmvExp(order.gmv);
      }
      return 0; // cancelled_by_seller
    }
    const base = this.baseGmvExp(order.gmv);
    let mult = 1.0;
    if (order.rating === 5) mult += this.cfg.rating5Bonus;
    if (order.isRepeatBuyer) mult += this.cfg.repeatBonus;
    if (order.rating !== undefined && order.rating <= this.cfg.badRatingThreshold) {
      mult -= this.cfg.badRatePenalty;
    }
    if (mult < 0) mult = 0;
    return Math.round(base * mult);
  }

  private baseGmvExp(gmv: number): number {
    return Math.floor(Math.max(0, gmv) / this.cfg.gmvPerExp);
  }

  // ---------- order intake ----------
  /**
   * Called when an order completes. Blocks self-deals, queues seller EXP,
   * and queues mentor EXP if a valid single-layer relationship is in window.
   * Returns the pending entries created (may be empty).
   */
  onOrderComplete(order: Order): ExpEntry[] {
    if (this.risk.isSelfDeal(order)) return []; // §3 self-deal → 0 EXP

    const created: ExpEntry[] = [];
    const exp = this.computeTxExp(order);
    if (exp !== 0) {
      created.push(this.addPending(order.sellerId, exp, "transaction", order.id, order.completedAt));
    }

    // §2.2 mentor EXP — bound to real GMV, single-layer, within window
    const seller = this.acct(order.sellerId);
    if (seller.mentorId && seller.mentorSince !== undefined) {
      const withinWindow =
        order.completedAt - seller.mentorSince <= this.cfg.mentorWindowDays * DAY_MS;
      if (withinWindow && exp > 0) {
        const mentorExp = Math.round(exp * this.cfg.mentorShare);
        if (mentorExp > 0) {
          created.push(
            this.addPending(seller.mentorId, mentorExp, "mentor", order.id, order.completedAt)
          );
        }
      }
    }
    this.pending.push(...created);
    return created;
  }

  private addPending(
    userId: string,
    amount: number,
    source: ExpEntry["source"],
    orderId: string | undefined,
    createdAt: number
  ): ExpEntry {
    return {
      id: nextId("exp"),
      userId,
      amount,
      source,
      state: "pending",
      createdAt,
      orderId,
    };
  }

  // ---------- §3 settlement (hold period + risk + clawback) ----------
  /**
   * Settle all pending EXP older than holdDays as of `now`.
   * Entries failing risk or reversed are discarded (clawback).
   * Returns the set of userIds whose level may have changed.
   */
  runSettlement(now: number): Set<string> {
    const touched = new Set<string>();
    const stillPending: ExpEntry[] = [];

    for (const entry of this.pending) {
      const mature = now - entry.createdAt >= this.cfg.holdDays * DAY_MS;
      if (!mature) {
        stillPending.push(entry);
        continue;
      }
      const orderOk =
        entry.orderId === undefined ||
        (this.risk.passesRiskCheck({ id: entry.orderId } as Order) &&
          !this.risk.isReversed(entry.orderId));

      if (orderOk) {
        this.commit(entry.userId, entry.amount, entry.source);
        entry.state = "settled";
        touched.add(entry.userId);
      } else {
        entry.state = "discarded"; // §3 refund/fraud → not counted
      }
      this.ledger.push(entry);
    }
    this.pending = stillPending;
    return touched;
  }

  /** Commit settled EXP into a user's totals, tracking tx vs non-tx buckets. */
  private commit(userId: string, amount: number, source: ExpEntry["source"]): void {
    const a = this.acct(userId);
    a.totalExp = Math.max(0, a.totalExp + amount);
    if (source === "transaction" || source === "mentor") {
      a.txExp = Math.max(0, a.txExp + amount);
    } else {
      a.auxExp = Math.max(0, a.auxExp + amount);
    }
  }

  // ---------- §4 auxiliary EXP with caps ----------
  /**
   * Grant auxiliary (non-transaction) EXP subject to daily cap, weekly cap,
   * non-tx ratio constraint, and same-task repeat decay.
   * Aux EXP settles immediately (no hold) but is capped. Returns granted amount.
   */
  grantAux(action: AuxAction): number {
    const a = this.acct(action.userId);
    let amount = Math.max(0, action.amount);

    // repeat decay for same task type
    if (action.taskKey) {
      const key = `${action.userId}:${action.taskKey}`;
      const n = this.taskRepeats.get(key) ?? 0;
      const decay = this.cfg.repeatDecay[Math.min(n, this.cfg.repeatDecay.length - 1)];
      amount = Math.round(amount * decay);
      this.taskRepeats.set(key, n + 1);
    }

    // daily cap
    const day = Math.floor(action.at / DAY_MS);
    const d = this.dailyAux.get(action.userId);
    const dUsed = d && d.day === day ? d.used : 0;
    if (dUsed + amount > this.cfg.dailyAuxCap) {
      amount = Math.max(0, this.cfg.dailyAuxCap - dUsed);
    }

    // weekly cap (non-tx)
    const week = Math.floor(action.at / (7 * DAY_MS));
    const w = this.weeklyAux.get(action.userId);
    const wUsed = w && w.week === week ? w.used : 0;
    if (wUsed + amount > this.cfg.weeklyAuxCap) {
      amount = Math.max(0, this.cfg.weeklyAuxCap - wUsed);
    }

    // non-tx ratio constraint: if aux already >40% of total, halve further aux
    const projectedTotal = a.totalExp + amount;
    if (projectedTotal > 0) {
      const projectedRatio = (a.auxExp + amount) / projectedTotal;
      if (projectedRatio > this.cfg.nonTxRatioMax) {
        amount = Math.round(amount * 0.5);
      }
    }

    if (amount <= 0) return 0;

    // record usage
    this.dailyAux.set(action.userId, { day, used: dUsed + amount });
    this.weeklyAux.set(action.userId, { week, used: wUsed + amount });

    // aux commits immediately + ledger entry
    this.commit(action.userId, amount, action.type);
    this.ledger.push({
      id: nextId("aux"),
      userId: action.userId,
      amount,
      source: action.type,
      state: "settled",
      createdAt: action.at,
    });
    return amount;
  }

  // ---------- §2.3 level resolution ----------
  getLevel(userId: string): LevelInfo {
    const total = this.acct(userId).totalExp;
    const th = this.cfg.levelThresholds;
    let level = 0;
    for (let i = 0; i < th.length; i++) {
      if (total >= th[i]) level = i;
    }
    const name = this.cfg.levelNames[level] ?? `L${level}`;
    const isMax = level >= th.length - 1;

    // sub-segment within the current big level
    let segment = this.cfg.subSegments; // maxed → top segment
    let toNext = 0;
    if (!isMax) {
      const floor = th[level];
      const ceil = th[level + 1];
      const span = ceil - floor;
      const into = total - floor;
      segment = Math.min(this.cfg.subSegments, Math.floor((into / span) * this.cfg.subSegments) + 1);
      toNext = ceil - total;
    }
    return { level, name, segment, totalExp: total, toNextLevel: toNext };
  }

  // ---------- introspection / audit ----------
  getTotals(userId: string): { total: number; tx: number; aux: number } {
    const a = this.acct(userId);
    return { total: a.totalExp, tx: a.txExp, aux: a.auxExp };
  }

  getPending(userId?: string): ExpEntry[] {
    return this.pending.filter((e) => !userId || e.userId === userId);
  }

  /** Full EXP history for a user (settled + discarded), for transparency UIs. */
  getLedger(userId?: string): ExpEntry[] {
    return this.ledger.filter((e) => !userId || e.userId === userId);
  }
}
