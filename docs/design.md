# What to design here

The strategy, the order to build in, and the reasoning. Read this before
writing any feature.

The public product is a client-only educational calculator for estimates on
linear, quote-margined perpetual contracts such as USDT- or USDC-margined
products. It does not fetch live prices, execute orders, generate signals, give
financial advice, or contain private Velator code. This checkout is local-only;
source ownership and deployment remain unverified.

## The bet

Search traffic, not virality. Those are different mechanics and this site is
built for the first one.

Viral traffic can spike briefly and decay. Search traffic arrives slowly and
can compound around the questions the intended audience already asks. The
long-horizon domain and search strategy is a planning premise; domain ownership,
renewal term, and live routing must be verified outside this checkout before a
launch depends on them.

The tools below are chosen because people type them into Google every day, not
because they are clever.

## The wedge: position size and risk

**Everything starts with one page.** A trader has an account balance, a risk
tolerance, an entry, and a stop. They want to know how much to buy. They search
this daily, across many keyword variants: position size calculator, risk
calculator, liquidation price, leverage calculator, risk reward ratio,
break-even price.

One form, one screen, instant answers, no signup, no ads.

Inputs: account equity, risk percent, side, leverage, entry, stop, target, fee,
spread, slippage, funding rate, and whole funding-settlement count.

Outputs, all at once:

- Position size, in base units and in quote notional
- Cost-inclusive amount at risk in quote currency, with funding separate
- Approximate liquidation price at that leverage under the stated model
- Modeled fees, spread, slippage, and total round-trip cost
- Estimated funding over the entered whole settlement count, using entry notional
- Break-even price after costs
- Risk-to-reward at a chosen target

## Why this beats the alternatives

**Explicit about the model.** Most ranking calculators are spot-only or omit
funding. This tool accepts a funding-rate input and labels its linear,
quote-margined assumptions. It must not imply that one estimate covers inverse
contracts, cross margin, portfolio margin, tiered maintenance schedules, or
venue-specific mark-price and liquidation rules.

**Explicit about costs.** Maker and taker rates differ, tiers differ, and a
round trip has two sides. The calculator uses the values supplied by the user;
it does not verify a venue's current fee tier.

**Honest about liquidation.** Isolated and cross behave differently. State
which model is assumed rather than producing a number with no stated basis.
The current generic linear model derives its result by solving initial margin
plus unrealized P&L equal to maintenance margin. Its fixed 0.5% maintenance
rate is illustrative, not sourced from or claimed to match a venue. A
venue-specific model requires current official documentation and tests.

## Build order

1. **Position size + risk** — the wedge above. Ships first, alone.
2. **Liquidation price** — its own page for the keyword, sharing the same
   engine, cross-linked to the calculator.
3. **Fee and funding cost** — what a position costs to hold for N days.
4. **Break-even and R:R** — small, fast, links back to the main tool.
5. **Backtest reality check** — paste a Sharpe, trade count, and the number of
   parameter combinations tried, get a deflated Sharpe and a verdict. This one
   is the shareable, argument-starting tool rather than the search tool, and it
   reuses the maths already proven in the `overfit` project.

Each new page is a new landing surface for a new keyword cluster, sharing one
engine and one shell.

## Design constraints

**Client-only calculator.** Everything in the current scope is arithmetic. The
calculator makes no API request and users paste market values themselves. A
backend, live feed, account, or execution integration is a separate product and
must not be introduced as an incidental calculator feature.

**No accounts, analytics integration, or ads in this source today.** Adding
analytics requires an explicit product and privacy decision, documentation of
the collected data, and updated public copy before it ships. A
privacy-oriented provider does not make a literal no-tracking claim
automatically true.

**State in the URL.** Every result is a shareable link, which means the URL
contains the entered values and may be saved in browser history or sent to
another person. Copy must say this plainly. Browser-cache availability is not
guaranteed, so do not promise offline operation without a tested cache design.

**Mobile first.** Traders check position size on a phone, next to the exchange
app, not at a desk.

**Show the formula.** Under each result, the actual expression with the user's
numbers substituted in. It builds trust, it is genuinely educational, and it
gives search engines real text on an otherwise interactive page.

## How this serves Velator

The footer identifies Velator as the builder and links to its public site. That
relationship is attribution only. This repository makes no Velator feature or
performance claim. Do not copy private Velator source, configuration,
credentials, customer data, or internal product claims into this repository.

Never gate a calculation behind a signup. The tool works completely for people
who never click through, and that is what makes it worth linking to.

## Measuring it

No analytics is installed today. If measurement becomes necessary, first make
an explicit product and privacy decision: identify the exact questions, data,
retention, provider, user-facing disclosure, and whether the existing
no-tracking copy must be removed. Provider pricing, consent requirements, and
deployment settings must be verified at that time rather than assumed here.

Expect no traffic for the first two to three months. Search does not reward
new domains quickly. Judge this at month six, not week two.
