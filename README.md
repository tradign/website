# tradign.com

Public source for free, no-signup educational trading calculators. The current
tool estimates position risk for linear, quote-margined perpetual contracts
such as USDT- or USDC-margined products.

This checkout is local-only today: it has no configured remote or verified
deployment. `tradign.com` is the intended public address, not a claim that this
working tree currently serves it.

Built and maintained by the team behind [Velator](https://velator.ai), an
AI-native workspace for systematic crypto traders.

## Why this exists

Traders repeatedly estimate how large a position is, where liquidation may
occur, what fees and funding may cost, and what risk-to-reward an entered target
implies. Many calculators hide their assumptions or model spot products while
being used for perpetuals.

This project keeps the model visible. It shows the formula, the substituted
inputs, and the assumptions beside each estimate so users can compare them with
their venue's current documentation.

## What it is not

- Not financial advice or a recommendation to place a trade.
- Not a signal service, strategy, bot, order router, or execution surface.
- Not a live-price or venue-data provider. Users supply every market value.
- Not a universal liquidation model. Inverse contracts, cross margin,
  portfolio margin, tiered maintenance schedules, mark-price rules, and venue
  buffers require separate documented models.
- Not a public copy of Velator. No private Velator code, configuration,
  credentials, customer information, or operating documents belong here.

## Shape

Plain HTML, CSS, and JavaScript. No framework, package runtime, bundler, or
calculator backend. A dependency-free script copies an explicit allowlist into
`dist/` for publishing; it does not transform the source. The calculator makes
no API request: arithmetic runs in the browser. Shareable URLs contain the
entered values, so users should treat the URL as part of the calculation.
Availability from browser cache is not guaranteed and the site does not promise
offline operation.

Every page uses the same shell:

```html
<a class="skip-link" href="#main-content">Skip to calculator</a>
<header class="header" data-site-header></header>
<section class="site-frame">
  <main id="main-content">...</main>
  <footer class="footer" data-site-footer></footer>
</section>
```

`_tools/js/site.js` renders the shared header, navigation, and footer once for
all pages.

Implementation assets are namespaced under `_tools/` on purpose, mirroring the
`_landing/` convention in the Velator site, so the served paths stay free for
whatever else ends up on this domain.

## Calculation model

The formulas are generic algebra, not adapted from or claimed to match one
venue. Position size divides the quote-currency risk budget by the stop distance
plus the modeled round-trip cost expressed as a price distance. Fee and
slippage inputs are per side; spread is the full quoted bid-ask width and is
counted once across the round trip. Funding uses entry notional and a whole
number of expected settlements.

The liquidation estimate assumes isolated margin on a linear, quote-margined
position. Let `E` be entry, `L` leverage, `m` maintenance-margin rate and `P`
the liquidation mark price. Solving initial margin plus unrealized P&L equal to
maintenance margin gives:

- Long: `E/L + (P - E) = mP`, so `P = E(1 - 1/L)/(1 - m)`.
- Short: `E/L + (E - P) = mP`, so `P = E(1 + 1/L)/(1 + m)`.

The calculator uses an illustrative fixed `m = 0.5%`. That value is not a
venue parameter or a claim of venue accuracy. Actual liquidation can use
different maintenance tiers, deductions, fees, extra margin, mark-price rules,
and position modes. Any venue-specific model must cite that venue's current
official documentation and add focused tests.

## Files

| Path | What it is |
| --- | --- |
| [index.html](index.html) | Position size and risk calculator. The main tool. |
| [_tools/js/site.js](_tools/js/site.js) | Shared header/footer/nav shell. |
| [_tools/js/calculator.js](_tools/js/calculator.js) | Calculator logic and URL state. |
| [_tools/styles/tokens.css](_tools/styles/tokens.css) | Colour, spacing, and type tokens. |
| [_tools/styles/reset.css](_tools/styles/reset.css) | Browser reset. |
| [_tools/styles/primitives.css](_tools/styles/primitives.css) | Container, buttons, fields. |
| [_tools/styles/components.css](_tools/styles/components.css) | Header, footer, tool surfaces. |
| [docs/design.md](docs/design.md) | What to build, in what order, and why. |
| [errors/](errors/) | Self-contained error-page placeholders; deployment mapping is not verified. |
| [scripts/validate-static.mjs](scripts/validate-static.mjs) | Pre-deploy checks. |
| [scripts/prepare-dist.mjs](scripts/prepare-dist.mjs) | Deterministic publish allowlist. |
| [_headers](_headers) | Cloudflare Pages security and privacy headers. |
| [404.html](404.html) | Top-level not-found page for Cloudflare Pages. |

## Local preview

Serve the folder so browser URL state and navigation behave like a hosted
static site:

```bash
python3 -m http.server 8102
```

Then visit `http://127.0.0.1:8102/index.html`.

## Local validation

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

There is no analytics or tracking integration in this source today. Adding one
requires an explicit product and privacy decision, documentation of the data it
collects, and an update to every public no-tracking claim before it ships.

## Deployment

Cloudflare Pages is a deployment candidate, documented in
[deploy/production-frontdoor.md](deploy/production-frontdoor.md). This checkout
does not prove repository ownership, provider configuration, route rules, DNS,
security headers, analytics, or a live deployment. None of those should be
changed from this repository without separate explicit approval and live
verification.

## Contributing

Corrections to the maths are the most valuable contribution. If a formula is
wrong for a venue, open an issue naming the venue, the formula, and the source.
See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
