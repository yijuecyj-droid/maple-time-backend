# AGENTS.md — Maple Time Backend

> This file is read automatically by Codex (and other coding agents). It defines
> how you should work in this repo. Read it fully before doing anything.

## What we're building

The backend for **Maple Time**, a two-sided marketplace where ordinary people
rent out their free time. Core domain: **Users → Listings → Orders → Leveling (EXP)**.

This is a **from-scratch** build, done **test-first**, one small verifiable step
at a time. Do NOT try to build everything at once.

## Your working method (non-negotiable)

**Test-Driven Development, strictly:**

1. Open `docs/ROADMAP.md`. Find the **first phase that is not yet complete**.
2. Read that phase's goal and its **acceptance tests**.
3. Write the tests **first** (or use the ones described), watch them fail.
4. Write the **minimum** code to make them pass.
5. Run `npm test`. All tests must pass AND `tsc --noEmit` must be clean.
6. Only when green: mark the phase done in ROADMAP.md, then STOP and summarise.

**One phase per run.** After finishing a phase, stop and let the human review
before starting the next. Never skip ahead.

## Stack (fixed — do not swap without asking)

- **Language:** TypeScript (strict mode), ESM modules.
- **Runtime:** Node.js ≥ 18.
- **Test runner:** Node's built-in `node:test` + `node:assert/strict`. No Jest.
- **Dev tools:** `typescript`, `tsx`. Nothing heavy unless a phase explicitly says so.
- **HTTP (from Phase 5):** plain Node `http` or a tiny router. No large frameworks
  unless the roadmap says so.
- **Storage:** in-memory repositories first (interfaces!), real DB only when a
  phase calls for it. Keep persistence behind an interface so it's swappable.

## Hard rules

- **Every phase ends green.** If you can't make tests pass, stop and explain why —
  do not weaken a test to force a pass.
- **Strict types.** No `any` to dodge errors. `tsc --noEmit` must be clean.
- **Small commits.** One phase = one logical change set.
- **Reuse the leveling engine.** `src/leveling/` already contains a tested EXP
  engine (see `docs/LEVELING.md`). Do NOT reimplement EXP logic — call it.
- **Domain integrity over shortcuts.** e.g. an Order must reference a real Listing
  and two distinct Users; EXP only accrues on completed, settled orders.
- **No secrets, no external calls** in tests. Everything deterministic.

## Repo layout (grows as phases complete)

```
src/
  users/        # Phase 1
  listings/     # Phase 2
  orders/       # Phase 3
  leveling/     # already provided — the EXP engine
  shared/       # ids, errors, clock, result types
  api/          # Phase 5+
test/           # mirrors src/, one *.test.ts per module
docs/
  ROADMAP.md    # the phased plan + acceptance criteria  ← your task list
  LEVELING.md   # how to use the provided engine
```

## Commands

```bash
npm install
npm test        # tsc --noEmit + all node:test suites
npx tsx <file>  # run a script/example
```

## Definition of Done (per phase)

- [ ] Acceptance tests for the phase exist and pass.
- [ ] `tsc --noEmit` is clean (strict).
- [ ] No unrelated files changed.
- [ ] ROADMAP.md phase checkbox ticked.
- [ ] A 3–5 line summary of what changed and what's next.
