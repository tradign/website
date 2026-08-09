// The five calculators on /calculator/.
//
// The engine and the number formatting both come from calculator.js, so this
// file holds only what is specific to this page: the switch bar, one field
// table per calculator, and the query string that makes any switch a link.
//
// Everything here is arithmetic on user-supplied numbers. Nothing fetches a
// price or calls a calculator API.
(function (global) {
  "use strict";

  var calc = global.tradignCalc;
  if (!calc || typeof document === "undefined") return;

  var bar = document.querySelector("[data-switches]");
  if (!bar) return;

  var fmt = calc.format;
  var DASH = fmt.dash;
  var MAX_RAW = 24;

  /* =======================================================================
     Field tables. `open` means strictly greater than min; `optional` means an
     empty value is a valid state rather than a missing one.
     ===================================================================== */

  var PRICE = { min: 0, open: true };
  var SIZE = { min: 0, open: true };

  var TOOLS = {
    pnl: {
      fields: {
        side: { kind: "side", def: "long" },
        entry: PRICE,
        exit: PRICE,
        units: SIZE,
        leverage: { min: 1, max: 125, def: "1" },
        cost: { min: 0, max: 1000, def: "8" },
      },
      required: ["entry", "exit", "units"],
      labels: { entry: "entry", exit: "exit", units: "size" },
      compute: computePnl,
    },
    avg: {
      fields: fillFields(),
      required: [],
      labels: {},
      compute: computeAverage,
    },
    margin: {
      fields: {
        side: { kind: "side", def: "long" },
        entry: PRICE,
        units: SIZE,
        leverage: { min: 1, max: 125, def: "1" },
        distance: { min: 0, max: 100, open: true, optional: true, def: "20" },
      },
      required: ["entry", "units"],
      labels: { entry: "entry", units: "size" },
      compute: computeMargin,
    },
    target: {
      fields: {
        side: { kind: "side", def: "long" },
        entry: PRICE,
        units: SIZE,
        profit: { min: -1e12, max: 1e12 },
        cost: { min: 0, max: 1000, def: "8" },
      },
      required: ["entry", "units", "profit"],
      labels: { entry: "entry", units: "size", profit: "target profit" },
      compute: computeTarget,
    },
    edge: {
      fields: {
        winrate: { min: 0, max: 100 },
        win: { min: 0, max: 1000 },
        loss: { min: 0, max: 1000, open: true },
        trades: { min: 0, max: 100000, optional: true, def: "100" },
      },
      required: ["winrate", "win", "loss"],
      labels: { winrate: "win rate", win: "average win", loss: "average loss" },
      compute: computeEdge,
    },
  };

  function fillFields() {
    var out = {};
    for (var i = 1; i <= 4; i += 1) {
      out["units" + i] = { min: 0, open: true, optional: true };
      out["price" + i] = { min: 0, open: true, optional: true };
    }
    return out;
  }

  /* =======================================================================
     Reading the form.
     ===================================================================== */

  /** URL values are untrusted text: cap the length and drop control chars. */
  function sanitiseRaw(raw) {
    return String(raw)
      .replace(/[\x00-\x1f\x7f]/g, "")
      .trim()
      .slice(0, MAX_RAW);
  }

  function inputFor(tool, key) {
    return document.getElementById("t-" + tool + "-" + key);
  }

  function sideValue(tool) {
    var checked = document.querySelector(
      'input[name="' + tool + '-side"]:checked'
    );
    return checked ? checked.value : "long";
  }

  function readTool(tool) {
    var spec = TOOLS[tool];
    var state = { values: {}, errors: {}, missing: [], invalid: 0 };

    Object.keys(spec.fields).forEach(function (key) {
      var rule = spec.fields[key];

      if (rule.kind === "side") {
        state.values[key] = sideValue(tool);
        return;
      }

      var el = inputFor(tool, key);
      if (!el) return;
      var raw = (el.value || "").trim();

      if (raw === "") {
        state.values[key] = null;
        if (spec.required.indexOf(key) > -1) {
          state.missing.push(spec.labels[key] || key);
        }
        return;
      }

      var value = calc.parseNumber(raw);
      var error = "";

      if (value === null || !fmt.isNum(value)) {
        error = "Enter a number.";
      } else if (rule.open && !(value > rule.min)) {
        error = "Must be greater than " + rule.min + ".";
      } else if (!rule.open && rule.min != null && value < rule.min) {
        error = "Minimum is " + rule.min + ".";
      } else if (rule.max != null && value > rule.max) {
        error = "Maximum is " + rule.max + ".";
      }

      if (error) {
        state.errors[key] = error;
        state.invalid += 1;
        state.values[key] = null;
      } else {
        state.values[key] = value;
      }
    });

    return state;
  }

  function paintErrors(tool, state) {
    var spec = TOOLS[tool];
    Object.keys(spec.fields).forEach(function (key) {
      if (spec.fields[key].kind === "side") return;
      var el = inputFor(tool, key);
      var slot = document.querySelector(
        '[data-error="' + tool + "-" + key + '"]'
      );
      var message = state.errors[key] || "";
      if (el) {
        if (message) el.setAttribute("aria-invalid", "true");
        else el.removeAttribute("aria-invalid");
      }
      if (slot) {
        slot.textContent = message;
        slot.hidden = !message;
      }
    });
  }

  /* =======================================================================
     Painting. Every slot goes through set(), so an uncomputable result can
     only ever be a dash.
     ===================================================================== */

  function set(tool, key, text) {
    var node = document.querySelector('[data-out="' + tool + "-" + key + '"]');
    if (!node) return;
    var empty = text === DASH || text == null || text === "";
    node.textContent = empty ? DASH : text;
    node.classList.toggle("is-empty", empty);
  }

  function clear(tool) {
    document
      .querySelectorAll("#panel-" + tool + " [data-out]")
      .forEach(function (node) {
        node.textContent = DASH;
        node.classList.add("is-empty");
        // A sign colour from the last valid answer must not survive onto a
        // blanked one.
        node.classList.remove("is-positive", "is-negative");
      });
  }

  function setStatus(tool, state) {
    var node = document.querySelector('[data-status="' + tool + '"]');
    if (!node) return;

    if (state.invalid > 0) {
      node.textContent =
        state.invalid === 1
          ? "One field needs fixing."
          : state.invalid + " fields need fixing.";
      node.classList.add("results-status--warn");
      return;
    }

    node.classList.remove("results-status--warn");
    if (state.missing.length === 0) {
      node.textContent = "";
      return;
    }
    var list =
      state.missing.length === 1
        ? state.missing[0]
        : state.missing.slice(0, -1).join(", ") +
          " and " +
          state.missing[state.missing.length - 1];
    node.textContent = "Enter " + list + " to see results.";
  }

  /* =======================================================================
     The working. One substituted line per formula shown below the switches.
     ===================================================================== */

  function setFormula(tool, key, text) {
    var node = document.querySelector(
      '[data-out="f-' + tool + "-" + key + '"]'
    );
    if (!node) return;
    var empty = text == null || text === "";
    node.textContent = empty ? DASH : text;
    node.classList.toggle("is-empty", empty);
  }

  function clearFormulas(tool) {
    document
      .querySelectorAll('[data-out^="f-' + tool + '-"]')
      .forEach(function (node) {
        node.textContent = DASH;
        node.classList.add("is-empty");
      });
  }

  var IN = fmt.input;

  /* =======================================================================
     One compute per calculator. Each returns nothing and paints its own
     slots, because the shapes differ too much to share a painter.
     ===================================================================== */

  function computePnl(v) {
    var r = calc.pnl(
      v.entry,
      v.exit,
      v.units,
      v.side,
      v.leverage,
      v.cost,
      0,
      0
    );
    if (!r) return clear("pnl");

    set("pnl", "net", fmt.money(r.net));
    set("pnl", "roe", r.returnOnMargin === null ? DASH : fmt.percent(r.returnOnMargin));
    set("pnl", "gross", fmt.money(r.gross));
    set("pnl", "cost", fmt.money(r.cost));
    set("pnl", "margin", r.margin === null ? DASH : fmt.money(r.margin));
    set("pnl", "ron", fmt.percent(r.returnOnNotional));

    tone("pnl", "net", r.net);
    tone("pnl", "roe", r.net);

    var dir = r.direction === 1 ? "1" : "(−1)";
    setFormula(
      "pnl",
      "net",
      IN(v.units) + " × (" + IN(v.exit) + " − " + IN(v.entry) + ") × " + dir +
        " − (" + fmt.money(r.notionalIn) + " + " + fmt.money(r.notionalOut) +
        ") × " + IN(v.cost) + " bp = " + fmt.money(r.net)
    );
    setFormula(
      "pnl",
      "roe",
      r.margin === null
        ? null
        : fmt.money(r.net) + " ÷ " + fmt.money(r.margin) + " = " +
          fmt.percent(r.returnOnMargin)
    );
  }

  function computeAverage(v) {
    var fills = [];
    for (var i = 1; i <= 4; i += 1) {
      fills.push({ units: v["units" + i], price: v["price" + i] });
    }
    var r = calc.averageEntry(fills);
    if (!r) return clear("avg");

    set("avg", "avg", fmt.value(r.average));
    set("avg", "units", fmt.value(r.units));
    set("avg", "notional", fmt.money(r.notional));
    set("avg", "fills", String(r.fills));

    var terms = [];
    for (var n = 1; n <= 4; n += 1) {
      if (fmt.isNum(v["units" + n]) && fmt.isNum(v["price" + n])) {
        terms.push(IN(v["units" + n]) + " × " + IN(v["price" + n]));
      }
    }
    setFormula(
      "avg",
      "avg",
      "(" + terms.join(" + ") + ") ÷ " + fmt.value(r.units) + " = " +
        fmt.value(r.average)
    );
  }

  function computeMargin(v) {
    var r = calc.marginProfile(
      v.entry,
      v.units,
      v.leverage,
      v.side,
      v.distance,
      calc.maintenanceMarginRate
    );
    if (!r) return clear("margin");

    set("margin", "margin", fmt.money(r.initialMargin));
    set("margin", "liq", r.liquidationPrice === null ? DASH : fmt.value(r.liquidationPrice));
    set("margin", "maint", fmt.money(r.maintenanceMargin));
    set(
      "margin",
      "distance",
      r.liquidationDistancePercent === null
        ? DASH
        : fmt.percent(r.liquidationDistancePercent)
    );
    set(
      "margin",
      "maxlev",
      r.maxLeverage === null ? DASH : fmt.ratio(r.maxLeverage)
    );
    set("margin", "notional", fmt.money(r.notional));

    setFormula(
      "margin",
      "margin",
      IN(v.units) + " × " + IN(v.entry) + " ÷ " + IN(v.leverage) + " = " +
        fmt.money(r.initialMargin)
    );
    setFormula(
      "margin",
      "liq",
      r.liquidationPrice === null
        ? null
        : IN(v.entry) + " × (1 " + (v.side === "short" ? "+" : "−") + " 1 ÷ " +
          IN(v.leverage) + ") ÷ (1 " + (v.side === "short" ? "+" : "−") + " " +
          r.maintenanceMarginRate + ") = " + fmt.value(r.liquidationPrice)
    );
    setFormula(
      "margin",
      "ceiling",
      r.maxLeverage === null
        ? null
        : "distance " + fmt.percent(v.distance) + ", mmr " +
          r.maintenanceMarginRate + " → " + fmt.ratio(r.maxLeverage) + "×"
    );
  }

  function computeTarget(v) {
    var r = calc.targetExit(v.entry, v.units, v.side, v.profit, v.cost, 0, 0);
    if (!r) return clear("target");

    set("target", "exit", fmt.value(r.price));
    set("target", "move", fmt.signedPercent(r.movePercent));

    var notional = v.units * v.entry;
    set("target", "notional", fmt.money(notional));

    // The round turn the target already accounts for, at the exit it implies.
    var check = calc.pnl(v.entry, r.price, v.units, v.side, null, v.cost, 0, 0);
    set("target", "cost", check ? fmt.money(check.cost) : DASH);

    setFormula(
      "target",
      "exit",
      "target " + fmt.money(v.profit) + " on " + IN(v.units) + " from " +
        IN(v.entry) + " at " + IN(v.cost) + " bp = " + fmt.value(r.price)
    );
  }

  function computeEdge(v) {
    var r = calc.expectancy(v.winrate, v.win, v.loss, v.trades);
    if (!r) return clear("edge");

    set("edge", "per", fmt.ratio(r.perTrade));
    set("edge", "bewr", fmt.percent(r.breakEvenWinRate));
    set("edge", "payoff", r.payoffRatio === null ? DASH : fmt.ratio(r.payoffRatio));
    set("edge", "over", r.overTrades === null ? DASH : fmt.ratio(r.overTrades));

    tone("edge", "per", r.perTrade);
    tone("edge", "over", r.overTrades);

    setFormula(
      "edge",
      "per",
      fmt.percent(v.winrate) + " × " + IN(v.win) + " − " +
        fmt.percent(100 - v.winrate) + " × " + IN(v.loss) + " = " +
        fmt.ratio(r.perTrade) + "R"
    );
    setFormula(
      "edge",
      "bewr",
      IN(v.loss) + " ÷ (" + IN(v.win) + " + " + IN(v.loss) + ") = " +
        fmt.percent(r.breakEvenWinRate)
    );
  }

  /** Sign carries meaning on results that can go either way. */
  function tone(tool, key, value) {
    var node = document.querySelector('[data-out="' + tool + "-" + key + '"]');
    if (!node) return;
    var positive = fmt.isNum(value) && value > 0;
    var negative = fmt.isNum(value) && value < 0;
    node.classList.toggle("is-positive", positive);
    node.classList.toggle("is-negative", negative);
  }

  /* =======================================================================
     Render and URL state.
     ===================================================================== */

  var active = "pnl";

  function renderTool(tool) {
    var state = readTool(tool);
    paintErrors(tool, state);
    if (state.invalid > 0 || state.missing.length > 0) {
      clear(tool);
      clearFormulas(tool);
    } else {
      TOOLS[tool].compute(state.values);
    }
    setStatus(tool, state);
  }

  /**
   * All five, not just the visible one. The working below the calculators
   * lists every formula at once, so a hidden panel's numbers still have to be
   * current, and each calculator is a handful of arithmetic operations.
   */
  function render() {
    Object.keys(TOOLS).forEach(renderTool);
  }

  function buildQuery() {
    var params = new URLSearchParams();
    params.set("calc", active);
    var spec = TOOLS[active];
    Object.keys(spec.fields).forEach(function (key) {
      var rule = spec.fields[key];
      var def = rule.def == null ? "" : rule.def;
      var raw =
        rule.kind === "side"
          ? sideValue(active)
          : (inputFor(active, key) || { value: "" }).value.trim();
      // An empty field with a non-empty default still needs a key, otherwise
      // reopening the link would put the default back.
      if (raw === def) return;
      params.set(key, raw);
    });
    return params.toString();
  }

  var urlTimer = 0;

  function syncUrl() {
    var query = buildQuery();
    try {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + (query ? "?" + query : "")
      );
    } catch (error) {
      // A restrictive browser context can reject replaceState. The page still
      // calculates; only the shareable link is unavailable.
    }
  }

  function restore() {
    var params = new URLSearchParams(window.location.search);
    var wanted = params.get("calc");
    if (wanted && TOOLS[wanted]) active = wanted;

    Object.keys(TOOLS).forEach(function (tool) {
      var spec = TOOLS[tool];
      Object.keys(spec.fields).forEach(function (key) {
        var rule = spec.fields[key];
        var def = rule.def == null ? "" : rule.def;
        // Only the active calculator's values travel in the query.
        var raw =
          tool === active && params.has(key)
            ? sanitiseRaw(params.get(key))
            : def;

        if (rule.kind === "side") {
          var side = raw === "short" ? "short" : "long";
          var el = document.getElementById("t-" + tool + "-side-" + side);
          if (el) el.checked = true;
          return;
        }
        var input = inputFor(tool, key);
        if (input) input.value = raw;
      });
    });
  }

  /* =======================================================================
     The switch bar. A real tablist: arrows move, Home and End jump.
     ===================================================================== */

  var tabs = [].slice.call(bar.querySelectorAll("[data-tab]"));

  function showPanel(tool) {
    document.querySelectorAll("[data-panel]").forEach(function (panel) {
      panel.classList.toggle(
        "tool-panel--off",
        panel.getAttribute("data-panel") !== tool
      );
    });
  }

  function activate(tool, focusTab) {
    if (!TOOLS[tool]) return;
    active = tool;

    tabs.forEach(function (tab) {
      var on = tab.getAttribute("data-tab") === tool;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.setAttribute("tabindex", on ? "0" : "-1");
      if (on && focusTab) tab.focus();
    });

    showPanel(tool);
    render();
    syncUrl();
  }

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      activate(tab.getAttribute("data-tab"), false);
    });
  });

  bar.addEventListener("keydown", function (event) {
    var index = tabs.indexOf(document.activeElement);
    if (index === -1) return;

    var next = null;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next === null) return;

    event.preventDefault();
    activate(tabs[next].getAttribute("data-tab"), true);
  });

  document.querySelectorAll("[data-panel] form").forEach(function (form) {
    function onChange() {
      render();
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
  });

  window.addEventListener("popstate", function () {
    restore();
    activate(active, false);
  });

  restore();
  // Paint the restored switch without writing the address on first load, so a
  // shared link survives until the visitor actually changes something.
  tabs.forEach(function (tab) {
    var on = tab.getAttribute("data-tab") === active;
    tab.setAttribute("aria-selected", on ? "true" : "false");
    tab.setAttribute("tabindex", on ? "0" : "-1");
  });
  showPanel(active);
  render();
})(typeof window !== "undefined" ? window : globalThis);
