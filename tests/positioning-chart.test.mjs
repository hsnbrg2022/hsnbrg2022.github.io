import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { marketSnapshotView } from "../shared-market-snapshot.js";
import { deriveDashboard } from "../model.js";
import { t } from "../i18n.js";
import {
  DEFAULT_POSITIONING_CHART_RANGE,
  POSITIONING_CHART_RANGES,
  buildPositioningChartModel,
  formatPositioningReadout,
  nearestPositioningPointIndex,
  renderPositioningChartMarkup
} from "../positioning-chart.js";

const fixture = JSON.parse(await readFile(new URL("../dashboard.json", import.meta.url), "utf8"));
const NOW = new Date("2027-01-02T00:46:00.000Z");
const GENERATED_AT = "2027-01-02T00:45:01.000Z";
const LATEST_AT = "2027-01-02T00:45:00.000Z";

function samplePoints(count, stepMs, startMs, fn) {
  return Array.from({ length: count }, (_, i) => {
    const time = startMs + i * stepMs;
    const { a, p } = fn(i);
    return {
      observedAt: new Date(time).toISOString(),
      accountRatio: a,
      positionRatio: p,
      bookAccountRatio: p / a
    };
  });
}

function makeSnapshot(history) {
  return {
    schemaVersion: 1,
    version: 11620,
    generatedAt: GENERATED_AT,
    metrics: {
      btcPositioning: {
        instrument: "BTCUSDT",
        observedAt: LATEST_AT,
        accountRatio: 2.4674,
        positionRatio: 1.8322,
        bookAccountRatio: 1.8322 / 2.4674,
        ...(history !== undefined ? { history } : {})
      }
    }
  };
}

test("默认周期为 7D，且中英文图表标题与现有仓帐比用字一致", () => {
  assert.equal(DEFAULT_POSITIONING_CHART_RANGE, "7d");
  assert.deepEqual(POSITIONING_CHART_RANGES, ["24h", "7d", "30d"]);
  assert.equal(t("zh", "positioningChartTitle"), "仓帐比走势");
  assert.equal(t("en", "positioningChartTitle"), "Position/account trend");
  for (const key of [
    "positioningChartTitle", "positioningChartRangeAria", "positioningChartAria",
    "positioningChartRangeSummary", "positioningChartThresholdHint",
    "positioningChartRatioShort", "positioningChartAccountShort",
    "positioningChartPositionShort", "positioningChartPending"
  ]) {
    assert.notEqual(t("zh", key), t("en", key));
    assert.doesNotMatch(t("en", key), /[\u4e00-\u9fff]/);
  }
});

test("shared-market-snapshot 向后兼容无历史快照，并严格校验合法历史序列", () => {
  const withoutHistory = marketSnapshotView(makeSnapshot(undefined), { now: NOW });
  assert.ok(withoutHistory?.metrics?.btcPositioning);
  assert.equal(withoutHistory.metrics.btcPositioning.scoreEligible, true);
  assert.equal("history" in withoutHistory.metrics.btcPositioning, false);

  const endMs = Date.parse(LATEST_AT);
  const h24 = samplePoints(6, 15 * 60_000, endMs - 5 * 15 * 60_000, i => ({ a: 2.0 + i * 0.08, p: 2.1 - i * 0.05 }));
  const h7d = samplePoints(6, 60 * 60_000, endMs - 5 * 60 * 60_000, i => ({ a: i === 2 ? 1.3 : 1.9, p: i === 2 ? 1.9 : 1.85 }));
  const h30d = samplePoints(6, 4 * 3600_000, endMs - 5 * 4 * 3600_000, i => ({ a: 2.5 - i * 0.1, p: 1.95 }));

  const valid = marketSnapshotView(makeSnapshot({ "24h": h24, "7d": h7d, "30d": h30d }), { now: NOW });
  assert.equal(valid.metrics.btcPositioning.scoreEligible, true);
  assert.equal(valid.metrics.btcPositioning.history["24h"].length, 6);
  assert.equal(valid.metrics.btcPositioning.history["7d"].length, 6);
  assert.equal(valid.metrics.btcPositioning.history["30d"].length, 6);
  // bookAccountRatio is recomputed from positionRatio / accountRatio
  const pt = valid.metrics.btcPositioning.history["7d"][2];
  assert.ok(Math.abs(pt.bookAccountRatio - (1.9 / 1.3)) < 1e-12);
});

test("异常历史字段不会影响多空比主读数和评分资格", () => {
  const endMs = Date.parse(LATEST_AT);
  const badHistory = {
    "24h": [
      { observedAt: new Date(endMs - 30 * 60_000).toISOString(), accountRatio: 2.0, positionRatio: 2.0 },
      { observedAt: new Date(endMs - 29 * 60_000).toISOString(), accountRatio: 2.0, positionRatio: 2.0 }, // non-5m
      { observedAt: new Date(endMs - 30 * 60_000).toISOString(), accountRatio: 2.0, positionRatio: 2.0 }, // duplicate/non-ascending
      { observedAt: "2027-01-02T01:00:00.000Z", accountRatio: 2.0, positionRatio: 2.0 }, // future
      { observedAt: new Date(endMs - 15 * 60_000).toISOString(), accountRatio: -1, positionRatio: 2.0 }, // invalid ratio
      { observedAt: new Date(endMs).toISOString(), accountRatio: 2.4674, positionRatio: 1.8322 }
    ],
    "7d": "not-an-array",
    "30d": Array.from({ length: 305 }, () => ({ observedAt: LATEST_AT, accountRatio: 2, positionRatio: 2 }))
  };
  const view = marketSnapshotView(makeSnapshot(badHistory), { now: NOW });
  assert.equal(view.metrics.btcPositioning.scoreEligible, true);
  assert.equal(view.metrics.btcPositioning.accountRatio, 2.4674);
  assert.equal(view.metrics.btcPositioning.history["24h"].length, 2);
  assert.deepEqual(view.metrics.btcPositioning.history["7d"], []);
  assert.deepEqual(view.metrics.btcPositioning.history["30d"], []);

  const fullyMalformed = marketSnapshotView(makeSnapshot("corrupt"), { now: NOW });
  assert.equal(fullyMalformed.metrics.btcPositioning.scoreEligible, true);
  assert.equal("history" in fullyMalformed.metrics.btcPositioning, false);
});

test("新增历史字段不改变 model.js 多空比信号判定与全局评分", () => {
  const endMs = Date.parse(LATEST_AT);
  const h7d = samplePoints(5, 60 * 60_000, endMs - 4 * 60 * 60_000, () => ({ a: 2.4, p: 1.8 }));
  const baseData = structuredClone(fixture);
  baseData.publicPositioning = true;
  baseData.marketSnapshot = makeSnapshot(undefined);

  const withHistoryData = structuredClone(fixture);
  withHistoryData.publicPositioning = true;
  withHistoryData.marketSnapshot = makeSnapshot({ "24h": h7d, "7d": h7d, "30d": h7d });

  const d1 = deriveDashboard(baseData, NOW);
  const d2 = deriveDashboard(withHistoryData, NOW);
  const c1 = d1.cards.find(c => c.id === 9);
  const c2 = d2.cards.find(c => c.id === 9);
  assert.equal(d1.score, d2.score);
  assert.equal(d1.coverage, d2.coverage);
  assert.deepEqual(d1.counts, d2.counts);
  assert.equal(c1.status, c2.status);
  assert.equal(c1.headline, c2.headline);
  assert.equal(c1.detail, c2.detail);
  assert.deepEqual(c1.facts, c2.facts);
  assert.equal(c1.change, c2.change);
  assert.equal(c2.positioning.history["7d"].length, 5);
});

test("SVG 折线图默认 7D、支持 1.40 阈值线、断档拆段、悬停定位与双语渲染", () => {
  const endMs = Date.parse(LATEST_AT);
  // 7d series with a 6-hour gap (> 4h limit) and a peak > 1.40
  const h7d = [
    { observedAt: new Date(endMs - 10 * 3600_000).toISOString(), accountRatio: 1.30, positionRatio: 1.90, bookAccountRatio: 1.90 / 1.30 },
    { observedAt: new Date(endMs - 9 * 3600_000).toISOString(), accountRatio: 1.50, positionRatio: 1.80, bookAccountRatio: 1.20 },
    // 6-hour gap here -> must split into 2 segments
    { observedAt: new Date(endMs - 3 * 3600_000).toISOString(), accountRatio: 2.10, positionRatio: 1.95, bookAccountRatio: 1.95 / 2.10 },
    { observedAt: new Date(endMs - 2 * 3600_000).toISOString(), accountRatio: 2.30, positionRatio: 1.85, bookAccountRatio: 1.85 / 2.30 },
    { observedAt: new Date(endMs).toISOString(), accountRatio: 2.4674, positionRatio: 1.8322, bookAccountRatio: 1.8322 / 2.4674 }
  ];
  const positioning = { history: { "24h": h7d.slice(-2), "7d": h7d, "30d": h7d } };

  const model = buildPositioningChartModel(positioning);
  assert.equal(model.ready, true);
  assert.equal(model.range, "7d");
  assert.equal(model.showThreshold, true);
  assert.equal(model.segments.length, 2);
  assert.equal(model.linePaths.length, 2);

  // Hit-testing leftmost, rightmost, and out-of-bounds
  assert.equal(nearestPositioningPointIndex(model, 0), 0);
  assert.equal(nearestPositioningPointIndex(model, 9999), h7d.length - 1);

  // Markup checks (ZH)
  const zhHtml = renderPositioningChartMarkup(positioning, { language: "zh" });
  assert.match(zhHtml, /仓帐比走势/);
  assert.match(zhHtml, /data-positioning-range="7d" aria-pressed="true"/);
  assert.match(zhHtml, /data-positioning-range="24h" aria-pressed="false"/);
  assert.match(zhHtml, /data-positioning-range="30d" aria-pressed="false"/);
  assert.match(zhHtml, /1\.40/);
  assert.match(zhHtml, /1\.00/);

  // Hover readout (ZH & EN)
  const hoverModel = buildPositioningChartModel(positioning, { range: "7d", hoverIndex: 0 });
  const zhHover = formatPositioningReadout(hoverModel, { language: "zh" });
  const enHover = formatPositioningReadout(hoverModel, { language: "en" });
  assert.match(zhHover, /仓帐比/);
  assert.match(zhHover, /1\.4615/);
  assert.match(zhHover, /账户 1\.30 \/ 仓位 1\.90/);
  assert.doesNotMatch(enHover, /[\u4e00-\u9fff]/);
  assert.match(enHover, /P\/A/);
});

test("点数不足或无历史对象时优雅降级", () => {
  assert.equal(renderPositioningChartMarkup(null), "");
  assert.equal(renderPositioningChartMarkup({ accountRatio: 2.4, positionRatio: 1.8 }), "");
  const single = {
    history: {
      "24h": [{ observedAt: LATEST_AT, accountRatio: 2.4674, positionRatio: 1.8322, bookAccountRatio: 0.7426 }],
      "7d": [],
      "30d": []
    }
  };
  const html = renderPositioningChartMarkup(single, { range: "7d", language: "zh" });
  assert.match(html, /历史点位积累中/);
  assert.doesNotMatch(html, /<svg /);
});
