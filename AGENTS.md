# AGENTS.md

Repository rules for agents working in this public source tree.

## Product and public boundary

- This is a client-only educational calculator for linear, quote-margined
  perpetual estimates such as USDT- or USDC-margined products.
- It does not fetch live prices, connect to an exchange, execute orders,
  generate signals, recommend trades, or provide financial advice.
- Never add secrets, environment files, customer data, private Velator code,
  credentials, internal runbooks, or unverified private product claims.
- Keep every limitation and venue-specific assumption visible in code and copy.

## Stack and design

- Keep the site plain HTML, CSS, and JavaScript with no framework, package
  manager, runtime dependency, or calculator backend. Publish preparation must
  stay dependency-free and copy only the explicit `dist/` allowlist.
- Preserve the CSS order: tokens, reset, primitives, then components.
- Use existing tokens and neutral primitives first. Put calculator-specific or
  trading-specific presentation in components rather than generic primitives.
- Prefer semantic HTML and native controls. Preserve keyboard access, visible
  focus, reduced motion, light/dark schemes, and responsive layouts.
- Add abstraction only after real repetition appears.

## Formula, privacy, and copy safety

- Treat outputs as estimates from user-supplied inputs, not venue truth.
- Generic formula changes need a documented derivation and assumptions.
  Venue-specific changes also need the venue's current primary documentation.
  Both need focused fixtures for valid, boundary, and malformed inputs.
- The calculator makes no API request, but share URLs contain entered values.
  Browser-cache availability is not guaranteed; do not claim strict privacy or
  offline support.
- No analytics exists today. Adding it requires an explicit product and privacy
  decision and updated public copy before it ships.

## Workflow

- Start with `git status --short --branch` and preserve unrelated dirty files.
- Edit only task-owned paths and keep changes small and reviewable.
- Do not create a branch, commit, push, configure a remote, deploy, change DNS,
  or create provider resources unless explicitly requested for that action.

## Verification

Run the relevant focused checks, normally:

```bash
node --check _tools/js/site.js
node --check _tools/js/calculator.js
node --check _tools/js/tools.js
node --check scripts/validate-static.mjs
node --check scripts/prepare-dist.mjs
node --test tests/calculator.test.js
node scripts/validate-static.mjs
node scripts/prepare-dist.mjs
```

Report any skipped or failing check exactly. Local success is not deployment
proof.
