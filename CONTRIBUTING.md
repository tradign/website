# Contributing

The most valuable contribution is a **correction to the maths**.

The supported model is a client-only educational estimate for linear,
quote-margined perpetual contracts such as USDT- or USDC-margined products.
Inverse contracts, cross or portfolio margin, tiered maintenance schedules, and
venue-specific mark-price rules are out of scope until they are explicitly
modeled, labelled, sourced, and tested.

If a formula is wrong for a venue, open an issue with three things: the venue,
the formula as this site computes it, and the formula as the venue documents
it, with a link. Screenshots of a mismatch are useful; assertions are not.
Generic formula changes must document their algebra and assumptions. A
venue-specific change must cite that venue's current official documentation.

## In scope

- Corrections to position sizing, liquidation, fee, and funding formulas
- Venue-specific behaviour this site models incorrectly
- Accessibility and mobile layout defects
- New calculators traders actually search for

## Out of scope

- Signals, strategies, indicators, or anything predicting a price
- Live market data, accounts, or anything requiring a backend
- Order execution, exchange connections, bots, signals, or recommendations
- Advertising, trackers, or affiliate links
- Claims about profitability
- Private Velator code, configuration, credentials, customer data, or internal
  documents

## House rules

No calculator backend and no runtime dependencies. Arithmetic runs in the
browser and the calculator makes no API request. Share URLs contain the entered
values; browser-cache availability is not guaranteed.

Show the formula in the interface. A number without its working is not useful
to a trader deciding whether to trust it.

Never present a computed number as advice.

No analytics integration exists today. Adding one requires an explicit product
and privacy decision plus updated public copy before it ships.

## Verification

```bash
node --check _tools/js/site.js
node --check _tools/js/calculator.js
node --check scripts/validate-static.mjs
node --test tests/calculator.test.js
node scripts/validate-static.mjs
```

Formula changes also require focused fixtures for the affected assumptions and
boundary cases. Do not commit, push, configure a remote, or deploy unless the
task explicitly requests that separate action.
