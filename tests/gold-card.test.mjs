import assert from "node:assert/strict";
import { test } from "node:test";
import { GOLD_SOURCE, goldAnalysis, goldCardView } from "../gold-card.js";

const now = new Date("2026-12-01T12:00:00Z");
const dates = ["2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-27", "2026-11-30"];
const quote = { instrument: "XAU-USD-SPOT", price: 101.5, asOf: "2026-12-01T11:57:00Z" };
const report = {
  schemaVersion: 1, source: GOLD_SOURCE,
  closes: dates.map((date, i) => ({date, price: 100 + i / 2})),
  evidence: [{ from: dates[0], to: dates[5], usd: -0.4, eur: 0.05, jpy: 0.1, realBp: -8 }]
};

test("live comparison and five completed sessions keep independent anchors over a holiday", () => {
  const result = goldAnalysis(report, quote, now);
  assert.equal(result.sinceClose.date, dates[5]);
  assert.ok(result.sinceClose.value < 0);
  assert.ok(result.week.gold > 0);
  assert.equal(result.week.from, dates[0]);
  assert.equal(result.week.dollar, "currencyLed");
  assert.equal(result.week.rates, "support");
  assert.equal(result.week.risk, "pending");
  assert.equal(result.day.from, dates[4]);
  assert.equal(result.day.dollar, "pending");
  assert.equal(goldAnalysis(report, { ...quote, instrument: "GC=F" }, now).sinceClose, null);
  const stale = goldAnalysis(report, { ...quote, asOf: "2026-12-01T08:30:00Z" }, now);
  assert.equal(stale.sinceClose, null);
  assert.equal(stale.live, false);
  assert.ok(stale.week.gold > 0);
});

test("the current day, missing trading sessions, and missing source payloads cannot fabricate comparisons", () => {
  assert.equal(goldAnalysis({ ...report, closes: [...report.closes.slice(1), { date: "2026-12-01", price: 103 }] }, quote, now).week, null);
  assert.equal(goldAnalysis({ ...report, closes: [null] }, quote, now).week, null);
  assert.equal(goldAnalysis({ ...report, closes: report.closes.filter(row => row.date !== dates[2]) }, quote, now).week, null);
  assert.equal(goldAnalysis({ ...report, closes: [report.closes.at(-1)] }, quote, now).sinceClose.date, dates[5]);
  assert.equal(goldAnalysis(report, quote, new Date("2026-12-03T12:00:00Z")).week, null);
  assert.equal(goldAnalysis({ ...report, source: "Futures" }, quote, now).sinceClose, null);
  assert.equal(goldAnalysis(null, quote, now).price, quote.price);
});

test("broad gains plus weaker equities and higher VIX can support risk, alongside other drivers", () => {
  const evidence = [{ ...report.evidence[0], usd: 0.3, realBp: 6, eur: 1, jpy: 2, equity: -1.3, vix: 2 }];
  assert.equal(goldAnalysis({ ...report, evidence }, quote, now).week.risk, "strong");
  const alsoRates = { ...report, evidence: [{ ...evidence[0], realBp: -5 }] };
  assert.equal(goldAnalysis(alsoRates, quote, now).week.risk, "support");
  assert.match(goldCardView(alsoRates, quote, "zh", now).summary, /实际利率.*避险/);
  assert.match(goldCardView(report, quote, "en", now).summary, /Evidence is incomplete/);
});
