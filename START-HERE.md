# START HERE — how to run this with Codex

This repo is a **guided, test-driven build** of the Maple Time backend. Codex
(or any coding agent) builds it one phase at a time, proving each phase with tests.

## 1. First, verify the environment

```bash
npm install
npm test        # Phase 0 may not exist yet — that's expected before the first run
```

You need **Node.js ≥ 18**. The only dev dependencies are `typescript` and `tsx`.

## 2. Paste this prompt into Codex to start

> Read `AGENTS.md` and `docs/ROADMAP.md` in full.
> Then implement **only the first unchecked phase** in `docs/ROADMAP.md`, strictly
> test-first: write the acceptance tests, make them fail, then write the minimum
> code to pass. Run `npm test` and ensure `tsc --noEmit` is clean. When everything
> is green, tick that phase's checkbox in ROADMAP.md and give me a short summary.
> Do NOT start the next phase. Stop and wait for me.

## 3. After each phase

Review what it did, run `npm test` yourself, then tell Codex:

> Continue with the next unchecked phase in `docs/ROADMAP.md`, same rules.

Repeat until Phase 5 (walking-skeleton MVP over HTTP) is green.

## Why this way

- **Every step is verifiable.** Tests are the contract; you always know it works.
- **The agent can't run off.** One phase per turn, human review between.
- **The hard part is already done.** `src/leveling/` is a finished, tested EXP
  engine — Phase 4 just wires it in (see `docs/LEVELING.md`).

## What you'll have at the end

A tested TypeScript backend with Users, Listings, Orders, a working EXP/leveling
loop, and a small HTTP API — the Phase 1 MVP core loop from the product plan,
built on solid, tested foundations.

## Files in this starter

```
AGENTS.md            ← global rules Codex auto-reads
START-HERE.md        ← this file
docs/ROADMAP.md      ← the phased TDD plan (the task list)
docs/LEVELING.md     ← how to use the provided engine
src/leveling/        ← finished, tested EXP engine (don't rewrite)
```

`package.json` and `tsconfig.json` are created by Codex in Phase 0 (or use the
templates below if you prefer to scaffold first).
