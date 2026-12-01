# ROADMAP.md — Maple Time Backend (TDD)

Work **top to bottom, one phase per run**. Each phase lists a goal, what to build,
and the **acceptance tests** that must pass before the phase is done. Tick the box
when green. Do not start a phase until the previous one is checked.

Legend: `[ ]` not done · `[x]` done

---

## [x] Phase 0 — Project skeleton  ✅ (shipped working in this starter)

**Goal:** a repo that installs, type-checks, and runs an empty test suite.
**Status:** DONE. `src/shared/` (ids, clock, result, errors) and
`test/shared/smoke.test.ts` are provided and green. Start at Phase 1.

**Build:**
- `package.json` (ESM, scripts: `test` = `tsc --noEmit && node --import tsx --test test/**/*.test.ts`).
- `tsconfig.json` (strict, ES2021, ESM, `outDir: dist`).
- `src/shared/`:
  - `ids.ts` — `newId(prefix): string` (sortable-ish unique id).
  - `clock.ts` — `Clock` interface `{ now(): number }` + `SystemClock` + `FixedClock(ms)` for tests.
  - `result.ts` — `Result<T> = { ok: true, value: T } | { ok: false, error: string }`.
  - `errors.ts` — `NotFoundError`, `ValidationError`.
- One smoke test.

**Acceptance tests:**
- `test/shared/smoke.test.ts`:
  - `newId("u")` starts with `"u_"` and two calls differ.
  - `FixedClock(1000).now() === 1000`.
  - a `Result` ok/err narrows correctly (compile + runtime).

**Done when:** `npm install && npm test` is green.

---

## [x] Phase 1 — Users

**Goal:** create and fetch users; enforce basic validation.

**Build:**
- `src/users/user.ts` — `User { id, displayName, role: "buyer"|"seller"|"both", kycVerified: boolean, createdAt }`.
- `src/users/user-repo.ts` — `UserRepo` interface + `InMemoryUserRepo`.
- `src/users/user-service.ts` — `createUser(input)`, `getUser(id)`, `verifyKyc(id)`.

**Rules:**
- `displayName` required, 1–40 chars → else `ValidationError`.
- `getUser` on missing id → `NotFoundError`.
- new users default `kycVerified: false`, role defaults to `"both"`.

**Acceptance tests (`test/users/user-service.test.ts`):**
- create returns a user with an id prefixed `u_`, `kycVerified === false`.
- empty / 41-char displayName → ValidationError.
- getUser(missing) → NotFoundError.
- verifyKyc flips the flag; getUser reflects it.

---

## [x] Phase 2 — Listings

**Goal:** sellers publish listings (a service + price).

**Build:**
- `src/listings/listing.ts` — `Listing { id, sellerId, title, category, priceGmv, active, createdAt }`.
- `src/listings/listing-repo.ts` — interface + in-memory.
- `src/listings/listing-service.ts` — `createListing`, `getListing`, `listBySeller`, `deactivate`.

**Rules:**
- seller must exist (inject UserRepo) → else NotFoundError.
- `title` 1–80 chars; `priceGmv > 0` → else ValidationError.
- `category` from a fixed enum: `design|education|companionship|home|consulting|other`.
- new listings `active: true`.

**Acceptance tests (`test/listings/listing-service.test.ts`):**
- create by an existing seller returns listing with `l_` id, `active: true`.
- create by unknown seller → NotFoundError.
- priceGmv 0 or negative → ValidationError.
- listBySeller returns only that seller's listings.
- deactivate sets active=false.

---

## [x] Phase 3 — Orders (the core loop)

**Goal:** a buyer orders a listing; the order moves through a valid lifecycle.

**Build:**
- `src/orders/order.ts` — `Order { id, listingId, sellerId, buyerId, gmv, status, rating?, isRepeatBuyer, createdAt, completedAt? }`.
  - `status: "created" | "completed" | "cancelled_by_seller" | "refunded"`.
- `src/orders/order-repo.ts` — interface + in-memory.
- `src/orders/order-service.ts` — `placeOrder`, `completeOrder`, `cancelOrder`, `refundOrder`, `rateOrder`.

**Rules:**
- listing must exist & be active; buyer must exist; **buyer ≠ seller** → else Validation/NotFound.
- `gmv` snapshots the listing price at order time.
- `isRepeatBuyer` = true if this buyer has a prior **completed** order with this seller.
- lifecycle guards: can only `completeOrder` from `created`; `refundOrder` only from `completed`; `rateOrder` (1–5) only on `completed`.
- illegal transitions → ValidationError.

**Acceptance tests (`test/orders/order-service.test.ts`):**
- place → status `created`, gmv equals listing price.
- buyer === seller → ValidationError.
- order on inactive listing → ValidationError.
- complete moves to `completed`, sets `completedAt`.
- second completed order by same buyer→seller has `isRepeatBuyer: true`.
- refund from `created` → ValidationError; refund from `completed` → ok.
- rate with 6 → ValidationError; rate 5 on completed → ok.

---

## [x] Phase 4 — Wire leveling to orders

**Goal:** completing/refunding orders drives EXP via the provided engine.

**Build:**
- `src/leveling/` is already provided (see `docs/LEVELING.md`). Do not rewrite it.
- `src/orders/order-leveling.ts` — a thin adapter:
  - on `completeOrder` → build an engine `Order` and call `engine.onOrderComplete(...)`.
  - provide a `RiskContext` (stub: `isSelfDeal = buyerId===sellerId`, `passesRiskCheck=true`, `isReversed` looks up refunded orders).
  - expose `runDailySettlement(now)` that calls the engine and returns touched userIds.
  - expose `getLevel(userId)` and `getExpTotals(userId)` passthroughs.

**Acceptance tests (`test/orders/order-leveling.test.ts`):**
- complete a ¥500, 5-star, repeat order → after settlement (hold days later) seller has 75 EXP.
- a self-deal order (buyer===seller is already blocked in Phase 3, so simulate via engine risk) grants 0.
- refunded order's EXP is clawed back (not counted) at settlement.
- mentor set on seller → mentor gets 15% after settlement.
- `getLevel` returns `新手` for a fresh seller.

---

## [x] Phase 5 — HTTP API (thin layer)

**Goal:** expose the services over HTTP with a tiny router; still fully tested.

**Build:**
- `src/api/router.ts` — minimal router over Node `http` (method + path → handler).
- `src/api/server.ts` — wires repos + services + routes; `createServer(deps)`.
- Endpoints (JSON in/out):
  - `POST /users` , `GET /users/:id`
  - `POST /listings` , `GET /listings/:id` , `GET /sellers/:id/listings`
  - `POST /orders` , `POST /orders/:id/complete` , `POST /orders/:id/rate`
  - `GET /users/:id/level`
- Errors map to status codes: ValidationError→400, NotFoundError→404, else 500.

**Acceptance tests (`test/api/server.test.ts`):**
- start server on an ephemeral port; use `fetch` against it.
- full happy path over HTTP: create seller → create buyer → create listing →
  place order → complete → (settle) → `GET /users/:id/level` shows EXP > 0.
- POST /users with empty name → 400.
- GET /users/unknown → 404.

**Done when:** the end-to-end HTTP test passes. This is the walking-skeleton MVP.

---

## [x] Phase 6 — Persistence swap (optional, when ready)

**Goal:** replace in-memory repos with a real DB **without changing services**.

**Build:**
- Implement the existing repo interfaces against SQLite (or Postgres).
- A migration/seed script.
- Reuse ALL existing service/API tests unchanged — they must still pass against
  the DB-backed repos (integration mode).

**Acceptance:** the full existing test suite passes with `REPO=sqlite npm test`.

---

## Notes for the agent

- If a phase's acceptance test contradicts something you built earlier, the test
  wins — fix the code, not the test.
- Keep each phase's code inside its module folder; shared helpers go in `src/shared/`.
- After each phase: run `npm test`, tick the box above, write a short summary, STOP.

---

## [x] Phase 7 — Production readiness ✅

Done outside the Codex loop, all test-first and green (`npm test` 59/59).

- Leveling: orders are the source of truth. `OrderLeveling.hydrate()` on startup;
  `runDailySettlement()` rebuilds the engine from the latest order state
  (survives redeploys, post-completion ratings count, refunds excluded, idempotent).
- `start.ts`: settles on startup and every `SETTLEMENT_INTERVAL_MINUTES` (default 60);
  graceful SIGTERM shutdown. `HOLD_DAYS` env override for demos.
- New `GET /listings` (marketplace feed, active, newest first) and `GET /health`.
- `CORS_ORIGIN` accepts several comma-separated origins; trailing `/` ignored.
- `render.yaml` Blueprint (Singapore, Starter, 1 GB disk at `/var/data`).
- See `docs/DEPLOY.md` and `docs/LAUNCH.md`.
