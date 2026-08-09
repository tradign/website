"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

require("../_tools/js/calculator.js");

const calc = global.tradignCalc;

function assertClose(actual, expected, tolerance = 1e-12) {
  const scale = Math.max(1, Math.abs(expected));
  assert.ok(
    Math.abs(actual - expected) <= tolerance * scale,
    `expected ${actual} to be within ${tolerance} of ${expected}`
  );
}

test("parseNumber accepts plain decimals and rejects ambiguous separators", () => {
  assert.equal(calc.parseNumber(""), null);
  assert.equal(calc.parseNumber(" 1.25 "), 1.25);
  assert.equal(calc.parseNumber(".5"), 0.5);
  assert.equal(calc.parseNumber("1."), 1);
  assert.equal(calc.parseNumber("-0.01"), -0.01);

  for (const raw of ["0,5", "1,000", "1 000", "10_000", "1e3", "--1"]) {
    assert.ok(Number.isNaN(calc.parseNumber(raw)), `${raw} should be rejected`);
  }
});

test("roundTripBps and roundTripCost cover zero and invalid boundaries", () => {
  assert.equal(calc.roundTripBps(5, 2, 2), 16);
  assert.equal(calc.roundTripBps(0, 0, 0), 0);
  assert.equal(calc.roundTripBps(-1, 0, 0), null);
  assert.equal(calc.roundTripBps(0, NaN, 0), null);
  assert.equal(calc.roundTripBps("5", 2, 2), null);

  const cost = calc.roundTripCost(10000, 5, 2, 2);
  assert.equal(cost.perSideBps, 8);
  assert.equal(cost.totalBps, 16);
  assert.equal(cost.quote, 16);
  assert.equal(calc.roundTripCost(0, 0, 0, 0).quote, 0);
  assert.equal(calc.roundTripCost(-1, 0, 0, 0), null);
  assert.equal(calc.roundTripCost(Infinity, 0, 0, 0), null);
});

test("position size keeps stop loss plus modeled round-trip cost in budget", () => {
  const totalBps = calc.roundTripBps(5, 2, 2);
  const size = calc.positionSize(10000, 1, 65000, 63500, totalBps);
  const cost = calc.roundTripCost(size.notional, 5, 2, 2);

  assertClose(size.riskAmount, 100);
  assertClose(size.lossPerUnit, 1604);
  assertClose(size.units, 100 / 1604);
  assertClose(size.priceRisk + size.modeledRoundTripCost, size.riskAmount);
  assertClose(cost.quote, size.modeledRoundTripCost);

  const zeroRisk = calc.positionSize(10000, 0, 65000, 63500, totalBps);
  assert.equal(zeroRisk.units, 0);
  assert.equal(zeroRisk.notional, 0);

  assert.equal(calc.positionSize(0, 1, 65000, 63500, totalBps), null);
  assert.equal(calc.positionSize(10000, -1, 65000, 63500, totalBps), null);
  assert.equal(calc.positionSize(10000, 101, 65000, 63500, totalBps), null);
  assert.equal(calc.positionSize(10000, 1, 65000, 65000, totalBps), null);
  assert.equal(calc.positionSize(10000, 1, 65000, 63500, -1), null);
});

test("riskReward applies round-trip cost to both reward and risk", () => {
  const rr = calc.riskReward(65000, 63500, 68000, 16);

  assert.equal(rr.gross, 2);
  assert.equal(rr.costPrice, 104);
  assert.equal(rr.netReward, 2896);
  assert.equal(rr.netRisk, 1604);
  assertClose(rr.net, 2896 / 1604);

  const noCost = calc.riskReward(65000, 63500, 68000, 0);
  assert.equal(noCost.net, noCost.gross);
  assert.equal(calc.riskReward(65000, 65000, 68000, 16), null);
  assert.equal(calc.riskReward(65000, 63500, 68000, -1), null);
  assert.equal(calc.riskReward(NaN, 63500, 68000, 16), null);
});

test("liquidation uses exact linear isolated formulas", () => {
  const entry = 65000;
  const leverage = 10;
  const mmr = 0.005;
  const long = calc.liquidationPrice(entry, leverage, "long", mmr);
  const short = calc.liquidationPrice(entry, leverage, "short", mmr);

  assertClose(long.price, (entry * (1 - 1 / leverage)) / (1 - mmr));
  assertClose(short.price, (entry * (1 + 1 / leverage)) / (1 + mmr));
  assert.equal(calc.liquidationPrice(entry, 1, "long", mmr).price, 0);
  assert.equal(calc.liquidationPrice(entry, 10, "long", 0).price, 58500);

  assert.equal(calc.liquidationPrice(entry, 0.5, "long", mmr), null);
  assert.equal(calc.liquidationPrice(entry, 10, "buy", mmr), null);
  assert.equal(calc.liquidationPrice(entry, 10, "long", 1), null);
  assert.equal(calc.liquidationPrice(-1, 10, "long", mmr), null);
});

test("funding and break-even validate inputs without rejecting signed rates", () => {
  assert.equal(calc.fundingCost(10000, 0.0001, 3).quote, 3);
  assert.equal(calc.fundingCost(10000, -0.0001, 3).quote, -3);
  assert.equal(calc.fundingCost(0, 0.0001, 3).quote, 0);
  assert.equal(calc.fundingCost(10000, 0, 0).quote, 0);
  assert.equal(calc.fundingCost(-1, 0.0001, 3), null);
  assert.equal(calc.fundingCost(10000, 0.0001, -1), null);
  assert.equal(calc.fundingCost(10000, 0.0001, 1.5), null);
  assert.equal(calc.fundingCost(10000, Infinity, 3), null);

  assert.equal(calc.breakEven(65000, "long", 0).price, 65000);
  assert.equal(calc.breakEven(65000, "short", 16).price, 64896);
  assert.equal(calc.breakEven(0, "long", 16), null);
  assert.equal(calc.breakEven(65000, "buy", 16), null);
  assert.equal(calc.breakEven(65000, "long", -1), null);
});

test("pnl charges each side at its own notional and reports both returns", () => {
  // 0.25 @ 65000 -> 68000, 8 bps per side.
  // gross 750; cost (16250 + 17000) x 0.0008 = 26.6; net 723.4.
  const long = calc.pnl(65000, 68000, 0.25, "long", 10, 5, 2, 2);
  assertClose(long.gross, 750);
  assertClose(long.cost, 26.6);
  assertClose(long.net, 723.4);
  assertClose(long.margin, 1625);
  assertClose(long.returnOnMargin, (723.4 / 1625) * 100);
  assertClose(long.returnOnNotional, (723.4 / 16250) * 100);

  // A short profits on the way down and pays the same round turn.
  const short = calc.pnl(65000, 62000, 0.25, "short", 10, 5, 2, 2);
  assertClose(short.gross, 750);
  assertClose(short.cost, (16250 + 15500) * 0.0008);

  // Zero costs leave gross untouched; leverage is optional.
  assertClose(calc.pnl(100, 110, 1, "long", 1, 0, 0, 0).net, 10);
  assert.equal(calc.pnl(100, 110, 1, "long", null, 0, 0, 0).margin, null);
  assert.equal(calc.pnl(100, 110, 1, "long", null, 0, 0, 0).returnOnMargin, null);

  for (const bad of [
    [0, 110, 1, "long", 1, 0, 0, 0],
    [100, 0, 1, "long", 1, 0, 0, 0],
    [100, 110, 0, "long", 1, 0, 0, 0],
    [100, 110, -1, "long", 1, 0, 0, 0],
    [100, 110, 1, "long", 1, -1, 0, 0],
    [Infinity, 110, 1, "long", 1, 0, 0, 0],
  ]) {
    assert.equal(calc.pnl(...bad), null, `${bad} should be rejected`);
  }
});

test("averageEntry weights by units and ignores untouched rows", () => {
  const two = calc.averageEntry([
    { units: 0.5, price: 65000 },
    { units: 0.5, price: 63000 },
  ]);
  assertClose(two.average, 64000);
  assertClose(two.units, 1);
  assertClose(two.notional, 64000);
  assert.equal(two.fills, 2);

  // Weighted, not a plain mean: 0.75 at 60000 dominates 0.25 at 68000.
  assertClose(
    calc.averageEntry([
      { units: 0.25, price: 68000 },
      { units: 0.75, price: 60000 },
    ]).average,
    62000
  );

  // A row the user has not started yet is skipped, not counted as zero.
  const partial = calc.averageEntry([
    { units: 1, price: 100 },
    { units: null, price: null },
  ]);
  assert.equal(partial.fills, 1);
  assertClose(partial.average, 100);

  assert.equal(calc.averageEntry([]), null);
  assert.equal(calc.averageEntry(null), null);
  assert.equal(calc.averageEntry([{ units: null, price: null }]), null);
  assert.equal(calc.averageEntry([{ units: 1, price: 0 }]), null);
  assert.equal(calc.averageEntry([{ units: 0, price: 100 }]), null);
  assert.equal(calc.averageEntry([{ units: 1, price: NaN }]), null);
});

test("marginProfile inverts the liquidation model to a leverage ceiling", () => {
  const m = calc.marginProfile(65000, 0.25, 10, "long", 20, 0.005);
  assertClose(m.notional, 16250);
  assertClose(m.initialMargin, 1625);
  assertClose(m.maintenanceMargin, 81.25);
  // Exactly what liquidationPrice returns, never a second model.
  assertClose(m.liquidationPrice, calc.liquidationPrice(65000, 10, "long", 0.005).price);
  assertClose(m.liquidationDistancePercent, 9.547738693467336);
  // Long ceiling for 20% away: 1 / (1 - 0.8 x 0.995).
  assertClose(m.maxLeverage, 1 / (1 - 0.8 * 0.995));

  // The ceiling round-trips on both sides: at maxLeverage the liquidation
  // distance is the one that was asked for.
  for (const side of ["long", "short"]) {
    const ceiling = calc.marginProfile(65000, 0.25, 10, side, 20, 0.005).maxLeverage;
    const back = calc.marginProfile(65000, 0.25, ceiling, side, null, 0.005);
    assertClose(back.liquidationDistancePercent, 20, 1e-9);
  }

  // The two sides do not share a ceiling.
  assert.notEqual(
    calc.marginProfile(65000, 0.25, 10, "long", 20, 0.005).maxLeverage,
    calc.marginProfile(65000, 0.25, 10, "short", 20, 0.005).maxLeverage
  );

  assert.equal(calc.marginProfile(65000, 0.25, 10, "long", 0, 0.005).maxLeverage, null);
  assert.equal(calc.marginProfile(0, 0.25, 10, "long", 20, 0.005), null);
  assert.equal(calc.marginProfile(65000, 0, 10, "long", 20, 0.005), null);
  assert.equal(calc.marginProfile(65000, 0.25, 0, "long", 20, 0.005), null);
});

test("targetExit is the inverse of pnl", () => {
  // Round-tripping the two is the real assertion: solve for the exit that
  // makes 723.4, then feed it back and expect 723.4 out.
  const t = calc.targetExit(65000, 0.25, "long", 723.4, 5, 2, 2);
  assertClose(t.price, 68000, 1e-9);
  assertClose(calc.pnl(65000, t.price, 0.25, "long", 10, 5, 2, 2).net, 723.4, 1e-9);

  const s = calc.targetExit(65000, 0.25, "short", 723.4, 5, 2, 2);
  assertClose(calc.pnl(65000, s.price, 0.25, "short", 10, 5, 2, 2).net, 723.4, 1e-9);

  // With no costs it collapses to entry +/- target / units.
  assertClose(calc.targetExit(100, 1, "long", 10, 0, 0, 0).price, 110);
  assertClose(calc.targetExit(100, 1, "short", 10, 0, 0, 0).price, 90);
  assertClose(calc.targetExit(100, 1, "long", 0, 0, 0, 0).price, 100);

  // A short cannot profit more than the position is worth: no such price.
  assert.equal(calc.targetExit(100, 1, "short", 500, 0, 0, 0), null);
  assert.equal(calc.targetExit(0, 1, "long", 10, 0, 0, 0), null);
  assert.equal(calc.targetExit(100, 0, "long", 10, 0, 0, 0), null);
  assert.equal(calc.targetExit(100, 1, "long", 10, -1, 0, 0), null);
});

test("expectancy reports per-trade edge and the break-even win rate", () => {
  // 40% at 2R against 60% at 1R: 0.8 - 0.6 = 0.2R per trade.
  const e = calc.expectancy(40, 2, 1, 100);
  assertClose(e.perTrade, 0.2);
  assertClose(e.overTrades, 20);
  assertClose(e.breakEvenWinRate, (1 / 3) * 100);
  assertClose(e.payoffRatio, 2);

  // At exactly the break-even win rate the edge is zero.
  assertClose(calc.expectancy((1 / 3) * 100, 2, 1, 10).perTrade, 0, 1e-12);
  assertClose(calc.expectancy(50, 1, 1, 10).perTrade, 0);
  assertClose(calc.expectancy(0, 2, 1, 10).perTrade, -1);
  assertClose(calc.expectancy(100, 2, 1, 10).perTrade, 2);

  assert.equal(calc.expectancy(101, 2, 1, 10), null);
  assert.equal(calc.expectancy(-1, 2, 1, 10), null);
  assert.equal(calc.expectancy(40, -1, 1, 10), null);
  assert.equal(calc.expectancy(40, 2, 0, 10), null);
  assert.equal(calc.expectancy(40, 2, 1, -5).overTrades, null);
  assert.equal(calc.expectancy(NaN, 2, 1, 10), null);
});
