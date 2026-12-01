# LEVELING.md — Using the provided EXP engine

`src/leveling/` is a **finished, tested** module. Phase 4 wires it to orders.
**Do not reimplement EXP logic.** Import and call it.

## Public API

```ts
import { LevelingEngine } from "../leveling/index.js";
import type { Order as EngineOrder, RiskContext } from "../leveling/index.js";

const engine = new LevelingEngine(risk, configOverrides?);

engine.setMentor(apprenticeId, mentorId, atMs);
engine.onOrderComplete(engineOrder);   // queues pending EXP (seller + mentor)
engine.grantAux(auxAction);            // capped auxiliary EXP
engine.runSettlement(nowMs);           // matures pending → settled; returns Set<userId>
engine.getLevel(userId);               // { level, name, segment, totalExp, toNextLevel }
engine.getTotals(userId);              // { total, tx, aux }
engine.getLedger(userId);              // audit trail
```

## The engine `Order` shape (map your domain Order to this)

```ts
{
  id: string;
  sellerId: string;
  buyerId: string;
  gmv: number;
  rating?: number;          // 1..5
  isRepeatBuyer: boolean;
  status: "completed" | "cancelled_by_seller" | "refunded";
  completedAt: number;      // epoch ms
}
```

## RiskContext you must supply (Phase 4 stub is fine)

```ts
const risk: RiskContext = {
  isSelfDeal:      (o) => o.sellerId === o.buyerId,
  passesRiskCheck: (_o) => true,                    // real fraud model later
  isReversed:      (orderId) => /* is this order refunded? */,
};
```

## Behaviour you can rely on (already covered by engine's own tests)

- EXP = `floor(gmv/10) × qualityMultiplier` (5★ +0.3, repeat +0.2, bad ≤2 −0.5).
- EXP is **pending** until `holdDays` (default 7) pass, then `runSettlement` matures it.
- Refunded / risk-failing orders are **discarded** at settlement (clawback).
- Mentor earns 15% of the apprentice order's EXP, single-layer, within 12 months.
- Levels: `[0,500,3000,15000,50000,120000]` → 新手/成长/成熟/大师/传奇/殿堂.

## Phase 4 adapter responsibilities

1. Keep ONE engine instance in the leveling adapter (injected, not global).
2. On order completion, translate the domain Order → engine Order, call `onOrderComplete`.
3. Track refunds so `isReversed` returns true for refunded order ids.
4. Expose `runDailySettlement(now)`, `getLevel(userId)`, `getExpTotals(userId)`.
5. Do not leak engine types out of the adapter — wrap them.
