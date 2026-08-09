// Position size and risk calculator.
//
// Two layers in one file, in this order:
//
//   1. The engine. Pure functions on numbers: no DOM, no globals, no network.
//      They stay unit testable on their own and are exported as
//      `tradignCalc` for that reason.
//   2. The interface. Reads the form, validates, calls the engine, paints the
//      results with the working shown, and mirrors every input into the query
//      string so each result is a link someone can send.
//
// Everything here is arithmetic on user-supplied numbers. Nothing fetches a
// price or calls a calculator API, so there is no key or rate limit.
(function (global) {
  "use strict";

  var BPS = 10000;

  // Placeholder for anything that cannot be computed. Declared here because
  // the exported `format` object is built before the formatting section runs,
  // and a var assigned there would export as undefined.
  var DASH = "—";

  // Illustrative isolated-margin maintenance margin. This is a transparent
  // generic-model assumption, not a parameter sourced from any venue. The
  // interface states it beside the result instead of presenting venue truth.
  var MAINTENANCE_MARGIN = 0.005;

  function finiteNumber(value) {
    return typeof value === "number" && isFinite(value);
  }

  function nonNegativeNumber(value) {
    return finiteNumber(value) && value >= 0;
  }

  /* =======================================================================
     Engine. Pure functions, no DOM.
     ===================================================================== */

  /**
   * Position size from a risk budget and a stop distance.
   * Returns base units and quote notional.
   */
  function positionSize(equity, riskPercent, entry, stop, totalCostBps) {
    var costBps = totalCostBps == null ? 0 : totalCostBps;
    if (
      !finiteNumber(equity) ||
      !finiteNumber(riskPercent) ||
      !finiteNumber(entry) ||
      !finiteNumber(stop) ||
      !nonNegativeNumber(costBps) ||
      !(equity > 0) ||
      riskPercent < 0 ||
      riskPercent > 100 ||
      !(entry > 0) ||
      !(stop > 0)
    ) {
      return null;
    }
    if (entry === stop) return null;

    var riskAmount = equity * (riskPercent / 100);
    var stopDistance = Math.abs(entry - stop);
    var costPrice = (entry * costBps) / BPS;
    var lossPerUnit = stopDistance + costPrice;
    var units = riskAmount / lossPerUnit;
    var notional = units * entry;

    return {
      riskAmount: riskAmount,
      stopDistance: stopDistance,
      costPrice: costPrice,
      lossPerUnit: lossPerUnit,
      units: units,
      notional: notional,
      priceRisk: units * stopDistance,
      modeledRoundTripCost: (notional * costBps) / BPS,
      formula:
        "size = (equity × risk%) ÷ " +
        "(|entry − stop| + entry × cost bps ÷ 10000)",
    };
  }

  /** Total modeled execution cost in basis points for the full round trip. */
  function roundTripBps(feeBps, spreadBps, slippageBps) {
    if (
      !nonNegativeNumber(feeBps) ||
      !nonNegativeNumber(spreadBps) ||
      !nonNegativeNumber(slippageBps)
    ) {
      return null;
    }
    return 2 * (feeBps + spreadBps / 2 + slippageBps);
  }

  /**
   * Round-trip cost in quote currency. Both sides, plus spread and slippage.
   */
  function roundTripCost(notional, feeBps, spreadBps, slippageBps) {
    var totalBps = roundTripBps(feeBps, spreadBps, slippageBps);
    if (!nonNegativeNumber(notional) || totalBps === null) return null;

    var perSide = feeBps + spreadBps / 2 + slippageBps;

    return {
      perSideBps: perSide,
      totalBps: totalBps,
      quote: (notional * totalBps) / BPS,
      formula: "cost = notional × 2 × (fee + spread ÷ 2 + slippage)",
    };
  }

  /**
   * Funding paid or received over a holding period, for perpetuals.
   * `ratePerInterval` is a decimal, e.g. 0.0001 for 0.01%.
   * `intervals` is a whole number of funding settlements.
   */
  function fundingCost(notional, ratePerInterval, intervals) {
    if (
      !nonNegativeNumber(notional) ||
      !finiteNumber(ratePerInterval) ||
      !nonNegativeNumber(intervals) ||
      intervals % 1 !== 0
    ) {
      return null;
    }
    return {
      quote: notional * ratePerInterval * intervals,
      formula: "funding estimate = entry notional × rate × intervals",
    };
  }

  /**
   * Approximate liquidation price for an isolated-margin position.
   *
   * Deliberately labelled approximate: venues differ on maintenance margin and
   * on whether fees are included. Always state the assumption in the interface
   * rather than presenting this as exact.
   */
  function liquidationPrice(entry, leverage, side, maintenanceMarginRate) {
    var mmr =
      maintenanceMarginRate == null
        ? MAINTENANCE_MARGIN
        : maintenanceMarginRate;
    if (
      !finiteNumber(entry) ||
      !finiteNumber(leverage) ||
      !nonNegativeNumber(mmr) ||
      !(entry > 0) ||
      leverage < 1 ||
      mmr >= 1 ||
      (side !== "long" && side !== "short")
    ) {
      return null;
    }

    var long = side === "long";
    var price = long
      ? (entry * (1 - 1 / leverage)) / (1 - mmr)
      : (entry * (1 + 1 / leverage)) / (1 + mmr);

    return {
      price: price,
      formula: long
        ? "long liq = entry × (1 − 1 ÷ leverage) ÷ (1 − maintenance margin rate)"
        : "short liq = entry × (1 + 1 ÷ leverage) ÷ (1 + maintenance margin rate)",
      approximate: true,
    };
  }

  /** Price at which the trade breaks even once costs are paid. */
  function breakEven(entry, side, totalCostBps) {
    var costBps = totalCostBps == null ? 0 : totalCostBps;
    if (
      !finiteNumber(entry) ||
      !(entry > 0) ||
      !nonNegativeNumber(costBps) ||
      (side !== "long" && side !== "short")
    ) {
      return null;
    }
    var direction = side === "short" ? -1 : 1;
    return {
      price: entry * (1 + (direction * costBps) / BPS),
      formula: "break-even = entry × (1 + dir × cost bps ÷ 10000)",
    };
  }

  /** Risk-to-reward against a target, net of round-trip cost. */
  function riskReward(entry, stop, target, totalCostBps) {
    var costBps = totalCostBps == null ? 0 : totalCostBps;
    if (
      !finiteNumber(entry) ||
      !finiteNumber(stop) ||
      !finiteNumber(target) ||
      !nonNegativeNumber(costBps) ||
      !(entry > 0) ||
      !(stop > 0) ||
      !(target > 0)
    ) {
      return null;
    }

    var risk = Math.abs(entry - stop);
    var reward = Math.abs(target - entry);
    var costPrice = (entry * costBps) / BPS;

    if (risk === 0) return null;

    return {
      gross: reward / risk,
      net: (reward - costPrice) / (risk + costPrice),
      risk: risk,
      reward: reward,
      costPrice: costPrice,
      netRisk: risk + costPrice,
      netReward: reward - costPrice,
      formula: "net R:R = (reward − cost) ÷ (risk + cost)",
    };
  }

  /* -----------------------------------------------------------------------
     Second-page tools. Same rules as above: pure, no DOM, null on any input
     the model cannot honestly answer for.
     --------------------------------------------------------------------- */

  /**
   * Per-side cost as a fraction of notional. Half the quoted spread is charged
   * per side because a round turn crosses it once in total.
   */
  function perSideFraction(feeBps, spreadBps, slippageBps) {
    if (
      !nonNegativeNumber(feeBps) ||
      !nonNegativeNumber(spreadBps) ||
      !nonNegativeNumber(slippageBps)
    ) {
      return null;
    }
    return (feeBps + spreadBps / 2 + slippageBps) / BPS;
  }

  /**
   * Realised profit and loss for a closed position.
   *
   * Derivation. With dir = +1 long and -1 short:
   *   gross = units × (exit − entry) × dir
   *   cost  = (units × entry + units × exit) × p,  p = per-side fraction
   *   net   = gross − cost
   *
   * Cost is charged against each side's own notional. positionSize() cannot do
   * that because it runs before an exit price exists, so it charges the entry
   * notional twice; here the exit is known, so the closing side is charged at
   * the price it actually closes at.
   *
   * Return on margin uses the initial margin the entry required, which is what
   * a venue reports as ROE. Return on notional is the price move net of cost.
   */
  function pnl(entry, exit, units, side, leverage, feeBps, spreadBps, slippageBps) {
    var p = perSideFraction(feeBps, spreadBps, slippageBps);
    if (
      p === null ||
      !finiteNumber(entry) ||
      !finiteNumber(exit) ||
      !finiteNumber(units) ||
      !(entry > 0) ||
      !(exit > 0) ||
      !(units > 0)
    ) {
      return null;
    }

    var direction = side === "short" ? -1 : 1;
    var notionalIn = units * entry;
    var notionalOut = units * exit;
    var gross = units * (exit - entry) * direction;
    var cost = (notionalIn + notionalOut) * p;
    var net = gross - cost;

    var margin = null;
    var returnOnMargin = null;
    if (finiteNumber(leverage) && leverage > 0) {
      margin = notionalIn / leverage;
      returnOnMargin = (net / margin) * 100;
    }

    return {
      direction: direction,
      notionalIn: notionalIn,
      notionalOut: notionalOut,
      gross: gross,
      cost: cost,
      net: net,
      margin: margin,
      returnOnMargin: returnOnMargin,
      returnOnNotional: (net / notionalIn) * 100,
      formula: "net = units × (exit − entry) × dir − (notional in + out) × cost",
    };
  }

  /**
   * Average entry across fills.
   *
   * Derivation: average = Σ(units × price) ÷ Σ units, which is the notional
   * paid divided by the units held. Fills with no units are ignored rather
   * than treated as zero-priced, so a half-typed row cannot drag the average.
   */
  function averageEntry(fills) {
    if (!Array.isArray(fills) || fills.length === 0) return null;

    var totalUnits = 0;
    var totalNotional = 0;
    var counted = 0;

    for (var i = 0; i < fills.length; i += 1) {
      var fill = fills[i];
      if (!fill) continue;
      var units = fill.units;
      var price = fill.price;
      if (units == null && price == null) continue;
      if (!finiteNumber(units) || !finiteNumber(price)) return null;
      if (!(units > 0) || !(price > 0)) return null;
      totalUnits += units;
      totalNotional += units * price;
      counted += 1;
    }

    if (counted === 0 || !(totalUnits > 0)) return null;

    return {
      fills: counted,
      units: totalUnits,
      notional: totalNotional,
      average: totalNotional / totalUnits,
      formula: "average = Σ(units × price) ÷ Σ units",
    };
  }

  /**
   * Margin required, and the leverage a chosen liquidation distance allows.
   *
   * Derivation. The ceiling is the exact inverse of liquidationPrice(), so the
   * two can never disagree. Writing d for the target distance as a fraction of
   * entry, and solving each side of that model for leverage:
   *
   *   long   d = 1 − (1 − 1÷L) ÷ (1 − mmr)
   *            ⇒ L = 1 ÷ [1 − (1 − d)(1 − mmr)]
   *   short  d = (1 + 1÷L) ÷ (1 + mmr) − 1
   *            ⇒ L = 1 ÷ [(1 + d)(1 + mmr) − 1]
   *
   * The two differ, so the ceiling depends on side. A result below 1 means no
   * leverage the model accepts keeps liquidation that far away.
   */
  function marginProfile(entry, units, leverage, side, distancePercent, maintenanceMarginRate) {
    var mmr =
      finiteNumber(maintenanceMarginRate) && maintenanceMarginRate >= 0
        ? maintenanceMarginRate
        : MAINTENANCE_MARGIN;

    if (
      !finiteNumber(entry) ||
      !finiteNumber(units) ||
      !finiteNumber(leverage) ||
      !(entry > 0) ||
      !(units > 0) ||
      !(leverage > 0)
    ) {
      return null;
    }

    var notional = units * entry;
    var liq = liquidationPrice(entry, leverage, side, mmr);

    var maxLeverage = null;
    if (finiteNumber(distancePercent) && distancePercent > 0) {
      var d = distancePercent / 100;
      var denominator =
        side === "short" ? (1 + d) * (1 + mmr) - 1 : 1 - (1 - d) * (1 - mmr);
      if (denominator > 0) maxLeverage = 1 / denominator;
    }

    return {
      notional: notional,
      initialMargin: notional / leverage,
      maintenanceMargin: notional * mmr,
      liquidationPrice: liq ? liq.price : null,
      liquidationDistancePercent: liq
        ? (Math.abs(liq.price - entry) / entry) * 100
        : null,
      maxLeverage: maxLeverage,
      maintenanceMarginRate: mmr,
      formula: "margin = notional ÷ leverage; leverage ceiling inverts the liquidation model",
    };
  }

  /**
   * The exit price that produces a target profit, costs included.
   *
   * Derivation. Starting from the pnl() identity and solving for exit:
   *   target = units × (exit − entry) × dir − (units × entry + units × exit) × p
   *          = exit × units × (dir − p) − units × entry × (dir + p)
   *   exit   = [target + units × entry × (dir + p)] ÷ [units × (dir − p)]
   * With p = 0 this collapses to entry ± target ÷ units, as it should.
   */
  function targetExit(entry, units, side, targetProfit, feeBps, spreadBps, slippageBps) {
    var p = perSideFraction(feeBps, spreadBps, slippageBps);
    if (
      p === null ||
      !finiteNumber(entry) ||
      !finiteNumber(units) ||
      !finiteNumber(targetProfit) ||
      !(entry > 0) ||
      !(units > 0)
    ) {
      return null;
    }

    var direction = side === "short" ? -1 : 1;
    var denominator = units * (direction - p);
    if (denominator === 0) return null;

    var exit = (targetProfit + units * entry * (direction + p)) / denominator;
    // A negative or zero exit is not a price, so the target is unreachable.
    if (!finiteNumber(exit) || exit <= 0) return null;

    return {
      price: exit,
      movePercent: ((exit - entry) / entry) * 100,
      formula:
        "exit = (target + units × entry × (dir + cost)) ÷ (units × (dir − cost))",
    };
  }

  /**
   * Expectancy per trade in R, and the win rate a given payoff needs to break
   * even.
   *
   * Derivation. With w the win rate as a fraction, and wins and losses in R:
   *   expectancy = w × avgWin − (1 − w) × avgLoss
   * Setting expectancy to zero and solving for w:
   *   w = avgLoss ÷ (avgWin + avgLoss)
   * avgLoss is entered as a magnitude, so it is positive.
   */
  function expectancy(winRatePercent, avgWinR, avgLossR, trades) {
    if (
      !finiteNumber(winRatePercent) ||
      !finiteNumber(avgWinR) ||
      !finiteNumber(avgLossR) ||
      winRatePercent < 0 ||
      winRatePercent > 100 ||
      avgWinR < 0 ||
      !(avgLossR > 0)
    ) {
      return null;
    }

    var w = winRatePercent / 100;
    var perTrade = w * avgWinR - (1 - w) * avgLossR;
    var over = null;
    if (finiteNumber(trades) && trades >= 0) over = perTrade * trades;

    return {
      perTrade: perTrade,
      breakEvenWinRate: (avgLossR / (avgWinR + avgLossR)) * 100,
      payoffRatio: avgLossR > 0 ? avgWinR / avgLossR : null,
      overTrades: over,
      formula: "expectancy = win% × avg win − (1 − win%) × avg loss",
    };
  }

  /**
   * Strict decimal parse used by both the interface and dependency-free tests.
   * Grouping characters and decimal commas are rejected because silently
   * removing them can change a value by an order of magnitude.
   */
  function parseNumber(raw) {
    var text = String(raw).trim();
    if (text === "") return null;
    if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(text)) return NaN;
    var value = Number(text);
    return finiteNumber(value) ? value : NaN;
  }

  var calc = {
    positionSize: positionSize,
    roundTripBps: roundTripBps,
    roundTripCost: roundTripCost,
    fundingCost: fundingCost,
    liquidationPrice: liquidationPrice,
    breakEven: breakEven,
    riskReward: riskReward,
    pnl: pnl,
    averageEntry: averageEntry,
    marginProfile: marginProfile,
    targetExit: targetExit,
    expectancy: expectancy,
    parseNumber: parseNumber,
    // Shared with the tools page so both surfaces round identically.
    format: {
      dash: DASH,
      isNum: isNum,
      value: fmtVal,
      money: fmtMoney,
      ratio: fmtRatio,
      bps: fmtBps,
      percent: fmtPct,
      signedPercent: fmtSignedPct,
      input: fmtIn,
    },
    maintenanceMarginRate: MAINTENANCE_MARGIN,
  };

  global.tradignCalc = calc;

  /* =======================================================================
     Formatting. Pure number-to-string helpers, so they sit with the engine:
     the tests reach them, and a second page reuses them rather than
     keeping a second copy that can drift.
     ===================================================================== */
  var formatters = Object.create(null);

  // Intl.NumberFormat construction is the expensive part, and this runs on
  // every keystroke across ~20 slots. Build each shape once, reuse forever.
  function formatter(key, options) {
    var cached = formatters[key];
    if (!cached) {
      cached = formatters[key] = new Intl.NumberFormat("en-US", options);
    }
    return cached;
  }

  function isNum(n) {
    return typeof n === "number" && isFinite(n);
  }

  /** Prices and unit counts: precision that follows the magnitude. */
  function fmtVal(n) {
    if (!isNum(n)) return DASH;
    var abs = Math.abs(n);
    if (abs !== 0 && abs < 1) {
      return formatter("sig6", { maximumSignificantDigits: 6 }).format(n);
    }
    if (abs >= 1000) return formatter("frac2", { maximumFractionDigits: 2 }).format(n);
    return formatter("frac6", { maximumFractionDigits: 6 }).format(n);
  }

  /** Quote-currency amounts: two decimals, unless the amount is dust. */
  function fmtMoney(n) {
    if (!isNum(n)) return DASH;
    if (n !== 0 && Math.abs(n) < 0.01) {
      return formatter("sig4", { maximumSignificantDigits: 4 }).format(n);
    }
    return formatter("money", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  }

  function fmtRatio(n) {
    if (!isNum(n)) return DASH;
    return formatter("ratio", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  }

  function fmtBps(n) {
    if (!isNum(n)) return DASH;
    return formatter("bps", { maximumFractionDigits: 2 }).format(n);
  }

  function fmtPct(n) {
    if (!isNum(n)) return DASH;
    return formatter("pct", { maximumFractionDigits: 2 }).format(n) + "%";
  }

  /** Percentages where the direction matters, e.g. distance from entry. */
  function fmtSignedPct(n) {
    if (!isNum(n)) return DASH;
    return (n > 0 ? "+" : "") + fmtPct(n);
  }

  /**
   * A number as it appears inside a substituted formula. Grouped for reading,
   * never rounded past what the user typed.
   */
  function fmtIn(n) {
    if (!isNum(n)) return DASH;
    var abs = Math.abs(n);
    if (abs !== 0 && abs < 1) {
      return formatter("sig8", { maximumSignificantDigits: 8 }).format(n);
    }
    return formatter("frac8", { maximumFractionDigits: 8 }).format(n);
  }


  // The engine above is the whole public surface. Everything below needs a
  // document, so a non-browser consumer stops here.
  if (typeof document === "undefined") return;

  /* =======================================================================
     Fields. One declarative table drives the DOM ids, the query-string keys,
     the defaults, and the ranges.
     ===================================================================== */

  var FIELDS = [
    { id: "equity", key: "eq", def: "", min: 0, open: true, label: "equity" },
    { id: "risk", key: "risk", def: "1", min: 0, max: 100, label: "risk %" },
    { id: "side", key: "side", def: "long", kind: "side" },
    { id: "entry", key: "entry", def: "", min: 0, open: true, label: "entry" },
    { id: "stop", key: "stop", def: "", min: 0, open: true, label: "stop" },
    { id: "target", key: "tgt", def: "", min: 0, open: true, optional: true },
    { id: "leverage", key: "lev", def: "1", min: 1, max: 125 },
    { id: "fee", key: "fee", def: "5", min: 0, max: 1000 },
    { id: "spread", key: "sprd", def: "2", min: 0, max: 1000 },
    { id: "slippage", key: "slip", def: "2", min: 0, max: 1000 },
    { id: "funding", key: "fund", def: "0.01", min: -10, max: 10 },
    {
      id: "intervals",
      key: "ivl",
      def: "3",
      min: 0,
      max: 100000,
      integer: true,
    },
  ];

  // Fields the cost-inclusive position-size result cannot be computed without.
  var REQUIRED = [
    "equity",
    "risk",
    "entry",
    "stop",
    "fee",
    "spread",
    "slippage",
  ];

  var MAX_RAW = 24;

  /** URL values are untrusted text: cap the length and drop control chars. */
  function sanitiseRaw(raw) {
    return String(raw)
      .replace(/[\x00-\x1f\x7f]/g, "")
      .trim()
      .slice(0, MAX_RAW);
  }

  /* =======================================================================
     DOM handles.
     ===================================================================== */

  var form = document.getElementById("calc-form");
  if (!form) return;

  var inputs = Object.create(null);
  var errors = Object.create(null);
  var outs = Object.create(null);
  var notes = Object.create(null);
  var templates = Object.create(null);

  FIELDS.forEach(function (spec) {
    if (spec.kind === "side") return;
    inputs[spec.id] = document.getElementById("f-" + spec.id);
    errors[spec.id] = form.querySelector('[data-error="' + spec.id + '"]');
  });

  var sideInputs = [].slice.call(form.querySelectorAll('input[name="side"]'));

  document.querySelectorAll("[data-out]").forEach(function (node) {
    outs[node.getAttribute("data-out")] = node;
  });
  document.querySelectorAll("[data-note]").forEach(function (node) {
    notes[node.getAttribute("data-note")] = node;
  });
  document.querySelectorAll("[data-template]").forEach(function (node) {
    templates[node.getAttribute("data-template")] = node;
  });

  var statusEl = document.getElementById("calc-status");
  var announcementEl = document.getElementById("calc-announcement");
  var copyButton = document.getElementById("copy-link");
  var resetButton = document.getElementById("reset");

  function set(key, text) {
    var node = outs[key];
    if (!node) return;
    var empty = text === DASH;
    node.textContent = text;
    // In a result card a placeholder should read as absence, so it stays and
    // goes quiet. In the working it would be a dangling dash under a formula
    // that has nothing to substitute yet, so that whole line drops out and
    // leaves the expression standing on its own.
    node.classList.toggle("is-empty", empty);
    if (node.tagName === "DD") node.hidden = empty;
  }

  function setTone(key, tone) {
    var node = outs[key];
    if (!node) return;
    node.classList.toggle("is-positive", tone === "positive");
    node.classList.toggle("is-negative", tone === "negative");
  }

  function setNote(key, text, warn) {
    var node = notes[key];
    if (!node) return;
    node.textContent = text || "";
    node.hidden = !text;
    node.classList.toggle("result__note--warn", !!warn);
  }

  function setTemplate(key, text) {
    var node = templates[key];
    if (node && text) node.textContent = text;
  }

  function sideValue() {
    for (var i = 0; i < sideInputs.length; i += 1) {
      if (sideInputs[i].checked) return sideInputs[i].value;
    }
    return "long";
  }

  /* =======================================================================
     Read and validate.
     ===================================================================== */

  function readForm() {
    var state = { side: sideValue(), fields: Object.create(null) };

    FIELDS.forEach(function (spec) {
      if (spec.kind === "side") return;

      var raw = (inputs[spec.id].value || "").trim();
      var field = { raw: raw, value: null, ok: false, error: "" };

      if (raw === "") {
        state.fields[spec.id] = field;
        return;
      }

      var value = parseNumber(raw);
      if (value === null || !isFinite(value)) {
        field.error = "Use digits and a dot for decimals.";
      } else if (spec.integer && value % 1 !== 0) {
        field.error = "Use a whole number of intervals.";
      } else if (spec.open && !(value > spec.min)) {
        field.error = "Must be greater than " + spec.min + ".";
      } else if (!spec.open && spec.min != null && value < spec.min) {
        field.error = "Minimum is " + spec.min + ".";
      } else if (spec.max != null && value > spec.max) {
        field.error = "Maximum is " + spec.max + ".";
      } else {
        field.value = value;
        field.ok = true;
      }

      state.fields[spec.id] = field;
    });

    checkDirection(state);
    return state;
  }

  /**
   * A long with a stop above entry is not a long with a stop, and a target on
   * the wrong side of entry turns |target − entry| into a loss dressed up as a
   * reward. Both are validation errors here rather than numbers that look
   * right and are not.
   */
  function checkDirection(state) {
    var f = state.fields;
    var entry = f.entry;
    if (!entry.ok) return;

    var long = state.side === "long";
    var stopSide = long ? "below" : "above";
    var targetSide = long ? "above" : "below";

    if (f.stop.ok) {
      var stopWrong = long
        ? f.stop.value >= entry.value
        : f.stop.value <= entry.value;
      if (stopWrong) {
        f.stop.ok = false;
        f.stop.value = null;
        f.stop.error =
          "Stop must be " + stopSide + " entry for a " + state.side + ".";
      }
    }

    if (f.target.ok) {
      var targetWrong = long
        ? f.target.value <= entry.value
        : f.target.value >= entry.value;
      if (targetWrong) {
        f.target.ok = false;
        f.target.value = null;
        f.target.error =
          "Target must be " + targetSide + " entry for a " + state.side + ".";
      }
    }
  }

  function paintErrors(state) {
    var invalid = 0;
    FIELDS.forEach(function (spec) {
      if (spec.kind === "side") return;
      var field = state.fields[spec.id];
      var input = inputs[spec.id];
      var slot = errors[spec.id];
      var bad = !!field.error;
      if (bad) invalid += 1;

      if (bad) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");

      if (slot) {
        slot.textContent = field.error;
        slot.hidden = !bad;
      }
    });
    return invalid;
  }

  /* =======================================================================
     Compute.
     ===================================================================== */

  function compute(state) {
    var f = state.fields;
    var side = state.side;
    var dir = side === "short" ? -1 : 1;

    function v(id) {
      return f[id].ok ? f[id].value : null;
    }

    var equity = v("equity");
    var riskPct = v("risk");
    var entry = v("entry");
    var stop = v("stop");
    var target = v("target");
    var leverage = v("leverage");
    var fee = v("fee");
    var spread = v("spread");
    var slippage = v("slippage");
    var fundingPct = v("funding");
    var intervals = v("intervals");

    var totalBps =
      fee !== null && spread !== null && slippage !== null
        ? calc.roundTripBps(fee, spread, slippage)
        : null;

    var size =
      equity !== null &&
      riskPct !== null &&
      entry !== null &&
      stop !== null &&
      totalBps !== null
        ? calc.positionSize(equity, riskPct, entry, stop, totalBps)
        : null;

    // NaN rather than 0 when there is no size yet: a missing notional must
    // format as a dash, never as a confident 0.00.
    var notional = size ? size.notional : NaN;

    var cost = size
      ? calc.roundTripCost(notional, fee, spread, slippage)
      : null;

    var funding =
      fundingPct !== null && intervals !== null
        ? calc.fundingCost(notional, fundingPct / 100, intervals)
        : null;

    var liq =
      entry !== null && leverage !== null
        ? calc.liquidationPrice(entry, leverage, side, MAINTENANCE_MARGIN)
        : null;

    var be =
      entry !== null && totalBps !== null
        ? calc.breakEven(entry, side, totalBps)
        : null;

    var rr =
      entry !== null && stop !== null && target !== null && totalBps !== null
        ? calc.riskReward(entry, stop, target, totalBps)
        : null;

    return {
      side: side,
      dir: dir,
      equity: equity,
      riskPct: riskPct,
      entry: entry,
      stop: stop,
      target: target,
      leverage: leverage,
      fee: fee,
      spread: spread,
      slippage: slippage,
      fundingPct: fundingPct,
      intervals: intervals,
      size: size,
      cost: cost,
      totalBps: totalBps,
      funding: funding,
      liq: liq,
      be: be,
      rr: rr,
    };
  }

  /* =======================================================================
     Paint. Every card writes a value and the same expression with the
     entered numbers substituted in; when a number cannot be computed both
     fall back to a dash rather than to NaN.
     ===================================================================== */

  function paintSize(r) {
    if (!r.size) {
      set("size", DASH);
      set("bar-size", DASH);
      set("size-notional", DASH);
      set("f-size", DASH);
      set("f-notional", DASH);
      setNote("size", "");
      return;
    }

    setTemplate("t-size", r.size.formula);
    set("size", fmtVal(r.size.units));
    set("bar-size", fmtVal(r.size.units));
    set("size-notional", fmtMoney(r.size.notional));
    set(
      "f-size",
      "(" +
        fmtIn(r.equity) +
        " × " +
        fmtIn(r.riskPct) +
        "%) ÷ (|" +
        fmtIn(r.entry) +
        " − " +
        fmtIn(r.stop) +
        "| + " +
        fmtIn(r.entry) +
        " × " +
        fmtBps(r.totalBps) +
        " ÷ 10,000) = " +
        fmtVal(r.size.units)
    );
    set(
      "f-notional",
      fmtVal(r.size.units) +
        " × " +
        fmtIn(r.entry) +
        " = " +
        fmtMoney(r.size.notional)
    );

    // Not advice, just arithmetic the venue will also do: a notional above
    // margin × leverage is not placeable at that leverage.
    if (r.leverage !== null && r.size.notional > r.equity * r.leverage) {
      setNote(
        "size",
        "Above equity × leverage (" +
          fmtMoney(r.equity * r.leverage) +
          "). Not placeable at " +
          fmtVal(r.leverage) +
          "×.",
        true
      );
    } else {
      setNote("size", "");
    }
  }

  function paintRisk(r) {
    if (!r.size) {
      set("risk-amount", DASH);
      set("bar-risk", DASH);
      set("f-risk", DASH);
      set("risk-sub", "price loss plus modeled costs; funding separate");
      return;
    }

    set("risk-amount", fmtMoney(r.size.riskAmount));
    set("bar-risk", fmtMoney(r.size.riskAmount));
    set(
      "f-risk",
      fmtVal(r.size.units) +
        " × (" +
        fmtVal(r.size.stopDistance) +
        " + " +
        fmtVal(r.size.costPrice) +
        ") = " +
        fmtMoney(r.size.riskAmount)
    );
    set(
      "risk-sub",
      fmtMoney(r.size.priceRisk) +
        " price loss + " +
        fmtMoney(r.size.modeledRoundTripCost) +
        " modeled costs; funding separate"
    );
  }

  function paintLiquidation(r) {
    if (!r.liq) {
      set("liq", DASH);
      set("liq-sub", DASH);
      set("f-liq", DASH);
      return;
    }

    setTemplate("t-liq", r.liq.formula);
    set("liq", fmtVal(r.liq.price));
    set("liq-sub", fmtSignedPct(((r.liq.price - r.entry) / r.entry) * 100));
    set(
      "f-liq",
      fmtIn(r.entry) +
        (r.side === "long" ? " × (1 − 1 ÷ " : " × (1 + 1 ÷ ") +
        fmtIn(r.leverage) +
        (r.side === "long" ? ") ÷ (1 − " : ") ÷ (1 + ") +
        MAINTENANCE_MARGIN +
        ") = " +
        fmtVal(r.liq.price)
    );
  }

  function paintCost(r) {
    if (r.totalBps === null) {
      set("cost-bps", DASH);
      set("cost-quote", DASH);
      set("f-cost-bps", DASH);
      set("f-cost-quote", DASH);
      return;
    }

    setTemplate(
      "t-cost",
      r.cost
        ? r.cost.formula
        : "cost = notional × 2 × (fee + spread ÷ 2 + slippage)"
    );
    set("cost-bps", fmtBps(r.totalBps));
    set("cost-quote", r.cost ? fmtMoney(r.cost.quote) : DASH);
    set(
      "f-cost-bps",
      "2 × (" +
        fmtIn(r.fee) +
        " + " +
        fmtIn(r.spread) +
        " ÷ 2 + " +
        fmtIn(r.slippage) +
        ") = " +
        fmtBps(r.totalBps) +
        " bps"
    );
    set(
      "f-cost-quote",
      r.cost
        ? fmtMoney(r.size.notional) +
            " × " +
            fmtBps(r.totalBps) +
            " ÷ 10,000 = " +
            fmtMoney(r.cost.quote)
        : DASH
    );
  }

  function paintFunding(r) {
    if (!r.funding) {
      set("funding", DASH);
      set("funding-unit", "quote");
      setTone("funding", "");
      set("f-funding", DASH);
      set("funding-sub", "estimated from entry notional");
      return;
    }

    setTemplate("t-funding", r.funding.formula);

    var raw = r.funding.quote;
    // The engine is side-agnostic: a positive rate is paid by longs and
    // received by shorts, so the direction is applied here.
    var paid = r.dir * raw;

    set("funding", isNum(raw) ? fmtMoney(Math.abs(raw)) : DASH);
    set(
      "f-funding",
      r.size && isNum(raw)
        ? fmtMoney(r.size.notional) +
            " × " +
            fmtIn(r.fundingPct) +
            "% × " +
            fmtIn(r.intervals) +
            " = " +
            fmtMoney(raw)
        : DASH
    );

    if (!isNum(raw) || paid === 0) {
      set("funding-unit", "quote");
      setTone("funding", "");
      set(
        "funding-sub",
        r.fundingPct === 0 || r.intervals === 0
          ? "rate or intervals is zero, nothing settles"
          : "estimated from entry notional"
      );
      return;
    }

    var receives = paid < 0;
    set("funding-unit", "quote " + (receives ? "received" : "paid"));
    setTone("funding", receives ? "positive" : "negative");
    set(
      "funding-sub",
      "a " +
        r.side +
        " " +
        (receives ? "receives" : "pays") +
        " at a " +
        (r.fundingPct >= 0 ? "positive" : "negative") +
        " rate, over " +
        fmtVal(r.intervals) +
        " intervals, estimated from entry notional"
    );
  }

  function paintBreakEven(r) {
    if (!r.be) {
      set("be", DASH);
      set("be-sub", DASH);
      set("f-be", DASH);
      return;
    }

    setTemplate("t-be", r.be.formula);
    set("be", fmtVal(r.be.price));
    set("be-sub", fmtSignedPct(((r.be.price - r.entry) / r.entry) * 100));
    set(
      "f-be",
      fmtIn(r.entry) +
        " × (1 + " +
        (r.dir === 1 ? "1" : "(−1)") +
        " × " +
        fmtBps(r.totalBps) +
        " ÷ 10,000) = " +
        fmtVal(r.be.price)
    );
  }

  function paintRiskReward(r) {
    if (!r.rr) {
      set("rr-gross", DASH);
      set("bar-rr", DASH);
      set("rr-net", DASH);
      set("f-rr-gross", DASH);
      set("f-rr-net", DASH);
      setNote(
        "rr",
        r.target === null ? "Enter a target price to see risk-to-reward." : ""
      );
      return;
    }

    setTemplate("t-rr", r.rr.formula);

    set("rr-gross", fmtRatio(r.rr.gross));
    set("bar-rr", fmtRatio(r.rr.gross));
    set("rr-net", fmtRatio(r.rr.net));
    set(
      "f-rr-gross",
      "|" +
        fmtIn(r.target) +
        " − " +
        fmtIn(r.entry) +
        "| ÷ |" +
        fmtIn(r.entry) +
        " − " +
        fmtIn(r.stop) +
        "| = " +
        fmtRatio(r.rr.gross)
    );
    set(
      "f-rr-net",
      "(" +
        fmtVal(r.rr.reward) +
        " − " +
        fmtVal(r.rr.costPrice) +
        ") ÷ (" +
        fmtVal(r.rr.risk) +
        " + " +
        fmtVal(r.rr.costPrice) +
        ")" +
        " = " +
        fmtRatio(r.rr.net)
    );
    setNote(
      "rr",
      "Cost as a price distance: " +
        fmtVal(r.rr.costPrice) +
        ", included in both reward and risk. Funding is not included."
    );
  }

  function paintStatus(state, invalidCount) {
    if (!statusEl) return;

    if (invalidCount > 0) {
      statusEl.textContent =
        invalidCount === 1
          ? "One field needs fixing."
          : invalidCount + " fields need fixing.";
      statusEl.classList.add("results-status--warn");
      return;
    }

    var missing = [];
    REQUIRED.forEach(function (id) {
      if (!state.fields[id].ok) {
        var spec = FIELDS.filter(function (s) {
          return s.id === id;
        })[0];
        missing.push(spec.label || id);
      }
    });

    statusEl.classList.remove("results-status--warn");
    if (missing.length === 0) {
      statusEl.textContent = "";
      return;
    }

    var list =
      missing.length === 1
        ? missing[0]
        : missing.slice(0, -1).join(", ") + " and " + missing[missing.length - 1];
    statusEl.textContent = "Enter " + list + " to see results.";
  }

  var announcementTimer = 0;

  function scheduleAnnouncement(result, invalidCount) {
    if (!announcementEl) return;
    window.clearTimeout(announcementTimer);

    if (invalidCount > 0 || !result.size) {
      announcementEl.textContent = "";
      return;
    }

    announcementTimer = window.setTimeout(function () {
      var message =
        "Position size " +
        fmtVal(result.size.units) +
        " base units. Amount at risk " +
        fmtMoney(result.size.riskAmount) +
        " quote, including modeled execution costs; funding separate.";
      if (result.rr) {
        message +=
          " Cost-adjusted risk to reward " + fmtRatio(result.rr.net) + ".";
      }
      announcementEl.textContent = message;
    }, 400);
  }

  function render(announce) {
    var state = readForm();
    var invalidCount = paintErrors(state);
    var r = compute(state);

    paintSize(r);
    paintRisk(r);
    paintLiquidation(r);
    paintCost(r);
    paintFunding(r);
    paintBreakEven(r);
    paintRiskReward(r);
    paintStatus(state, invalidCount);
    if (announce) scheduleAnnouncement(r, invalidCount);
  }

  /* =======================================================================
     URL state. Every input is mirrored into the query string, so any result
     is a link. Only values that differ from the default travel, which keeps
     a shared link short and readable.
     ===================================================================== */

  function rawFor(spec) {
    if (spec.kind === "side") return sideValue();
    return (inputs[spec.id].value || "").trim();
  }

  function buildQuery() {
    var params = new URLSearchParams();
    FIELDS.forEach(function (spec) {
      var raw = rawFor(spec);
      // An empty field with a non-empty default still needs a key, otherwise
      // restoring the link would silently put the default back.
      if (raw === spec.def) return;
      params.set(spec.key, raw);
    });
    return params.toString();
  }

  function syncUrl() {
    var query = buildQuery();
    var url = window.location.pathname + (query ? "?" + query : "");
    try {
      window.history.replaceState(null, "", url + window.location.hash);
    } catch (error) {
      // Restrictive browser contexts can reject replaceState. Calculation
      // still works, but the share URL cannot be updated there.
    }
  }

  function restore() {
    var params = new URLSearchParams(window.location.search);
    FIELDS.forEach(function (spec) {
      var raw = params.has(spec.key)
        ? sanitiseRaw(params.get(spec.key))
        : spec.def;

      if (spec.kind === "side") {
        var side = raw === "short" ? "short" : "long";
        sideInputs.forEach(function (input) {
          input.checked = input.value === side;
        });
        return;
      }

      inputs[spec.id].value = raw;
    });
  }

  /* =======================================================================
     Wiring.
     ===================================================================== */

  var urlTimer = 0;

  function onChange() {
    render(true);
    window.clearTimeout(urlTimer);
    urlTimer = window.setTimeout(syncUrl, 300);
  }

  form.addEventListener("input", onChange);
  form.addEventListener("change", onChange);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    window.clearTimeout(urlTimer);
    syncUrl();
  });

  window.addEventListener("popstate", function () {
    restore();
    render(true);
  });

  if (resetButton) {
    resetButton.addEventListener("click", function () {
      FIELDS.forEach(function (spec) {
        if (spec.kind === "side") {
          sideInputs.forEach(function (input) {
            input.checked = input.value === spec.def;
          });
          return;
        }
        inputs[spec.id].value = spec.def;
      });
      render(false);
      window.clearTimeout(announcementTimer);
      if (announcementEl) announcementEl.textContent = "";
      window.clearTimeout(urlTimer);
      syncUrl();
      if (inputs.equity) inputs.equity.focus();
    });
  }

  if (copyButton) {
    var copyStatus = document.getElementById("copy-status");
    var copyTimer = 0;

    // The button is icon-only, so the confirmation is the icon swapping to a
    // check. Screen readers get the same news through the live region.
    var flash = function (message, ok) {
      copyButton.classList.toggle("icon-button--done", !!ok);
      if (copyStatus) copyStatus.textContent = message;
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(function () {
        copyButton.classList.remove("icon-button--done");
        if (copyStatus) copyStatus.textContent = "";
      }, 1800);
    };

    var fallbackCopy = function (text) {
      var scratch = document.createElement("textarea");
      scratch.value = text;
      scratch.setAttribute("readonly", "");
      scratch.className = "clipboard-scratch";
      document.body.appendChild(scratch);
      scratch.select();
      var copied = false;
      try {
        copied = document.execCommand("copy");
      } catch (error) {
        copied = false;
      }
      document.body.removeChild(scratch);
      return copied;
    };

    copyButton.addEventListener("click", function () {
      window.clearTimeout(urlTimer);
      syncUrl();
      var link = window.location.href;

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(
          function () {
            flash("Link copied", true);
          },
          function () {
            var ok = fallbackCopy(link);
            flash(ok ? "Link copied" : "Copy failed. Use the address bar.", ok);
          }
        );
        return;
      }

      var ok = fallbackCopy(link);
      flash(ok ? "Link copied" : "Copy failed. Use the address bar.", ok);
    });
  }

  restore();
  render(false);
})(typeof window !== "undefined" ? window : globalThis);
