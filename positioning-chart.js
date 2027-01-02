export const POSITIONING_CHART_RANGES = Object.freeze(["24h", "7d", "30d"]);
export const DEFAULT_POSITIONING_CHART_RANGE = "7d";
export const POSITIONING_BALANCE_LINE = 1.0;
export const POSITIONING_S_PLUS_THRESHOLD = 1.4;

const GAP_LIMIT_MS = Object.freeze({
  "24h": 60 * 60_000,
  "7d": 4 * 3600_000,
  "30d": 16 * 3600_000
});

const CHART_W = 760;
const CHART_H = 132;
const CHART_PAD = Object.freeze({ top: 14, right: 56, bottom: 24, left: 42 });

const positive = value => Number.isFinite(value) && value > 0;

function escapeHtml(value = "") {
  return String(value).replace(/[&<>'"]/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[char]));
}

export function normalizePositioningRange(range) {
  return POSITIONING_CHART_RANGES.includes(range) ? range : DEFAULT_POSITIONING_CHART_RANGE;
}

export function positioningChartSeries(positioning, range = DEFAULT_POSITIONING_CHART_RANGE) {
  const activeRange = normalizePositioningRange(range);
  const raw = positioning?.history?.[activeRange];
  const rows = [];
  if (Array.isArray(raw)) {
    let prevMs = -Infinity;
    for (const item of raw) {
      const time = Date.parse(item?.observedAt);
      const accountRatio = Number(item?.accountRatio);
      const positionRatio = Number(item?.positionRatio);
      const bookAccountRatio = positive(Number(item?.bookAccountRatio))
        ? Number(item.bookAccountRatio)
        : positive(accountRatio) && positive(positionRatio)
          ? positionRatio / accountRatio
          : NaN;
      if (!Number.isFinite(time) || time <= prevMs
        || ![accountRatio, positionRatio, bookAccountRatio].every(positive)) continue;
      rows.push({
        time,
        observedAt: item.observedAt,
        accountRatio,
        positionRatio,
        bookAccountRatio
      });
      prevMs = time;
    }
  }
  if (!rows.length) return { range: activeRange, rows, stats: null };
  let min = Infinity;
  let max = -Infinity;
  for (const row of rows) {
    if (row.bookAccountRatio < min) min = row.bookAccountRatio;
    if (row.bookAccountRatio > max) max = row.bookAccountRatio;
  }
  const first = rows[0].bookAccountRatio;
  const last = rows[rows.length - 1].bookAccountRatio;
  const changePct = first > 0 ? ((last / first) - 1) * 100 : 0;
  return {
    range: activeRange,
    rows,
    stats: { min, max, first, last, changePct, count: rows.length }
  };
}

export function formatChartAxisTime(ms, range, language = "zh") {
  const locale = language === "en" ? "en-GB" : "zh-CN";
  const options = range === "24h"
    ? { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai" }
    : { month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" };
  return new Intl.DateTimeFormat(locale, options).format(new Date(ms));
}

export function formatChartTooltipTime(ms, language = "zh") {
  return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai"
  }).format(new Date(ms));
}

export function buildPositioningChartModel(positioning, { range = DEFAULT_POSITIONING_CHART_RANGE, hoverIndex = null } = {}) {
  const { range: activeRange, rows, stats } = positioningChartSeries(positioning, range);
  const pw = CHART_W - CHART_PAD.left - CHART_PAD.right;
  const ph = CHART_H - CHART_PAD.top - CHART_PAD.bottom;
  if (rows.length < 2) {
    return {
      ready: false,
      hasHistoryObject: Boolean(positioning?.history && typeof positioning.history === "object"),
      range: activeRange,
      rows,
      stats,
      width: CHART_W,
      height: CHART_H,
      pad: CHART_PAD
    };
  }
  const tMin = rows[0].time;
  const tMax = rows[rows.length - 1].time;
  let yMin = Math.floor((Math.min(stats.min, POSITIONING_BALANCE_LINE) - 0.04) * 10) / 10;
  let yMax = Math.ceil((Math.max(stats.max, POSITIONING_BALANCE_LINE) + 0.05) * 10) / 10;
  if (stats.max >= 1.28) yMax = Math.max(yMax, 1.48);
  if (yMin < 0) yMin = 0;
  if (yMax <= yMin) {
    yMin = Math.max(0, stats.min - 0.05);
    yMax = stats.max + 0.05;
  }
  const xOf = time => CHART_PAD.left + ((time - tMin) / (tMax - tMin || 1)) * pw;
  const yOf = value => CHART_PAD.top + (1 - (value - yMin) / (yMax - yMin || 1)) * ph;

  const points = rows.map(row => ({
    ...row,
    x: xOf(row.time),
    y: yOf(row.bookAccountRatio)
  }));

  const gapLimit = GAP_LIMIT_MS[activeRange];
  const segments = [];
  let current = [];
  for (let i = 0; i < points.length; i++) {
    if (i > 0 && points[i].time - points[i - 1].time > gapLimit) {
      if (current.length) segments.push(current);
      current = [points[i]];
    } else {
      current.push(points[i]);
    }
  }
  if (current.length) segments.push(current);

  const baselineY = CHART_PAD.top + ph;
  const linePaths = [];
  const areaPaths = [];
  const isolatedPoints = [];
  for (const seg of segments) {
    if (seg.length === 1) {
      isolatedPoints.push(seg[0]);
      continue;
    }
    const lineD = seg.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${seg[seg.length - 1].x.toFixed(1)},${baselineY.toFixed(1)} L${seg[0].x.toFixed(1)},${baselineY.toFixed(1)} Z`;
    linePaths.push(lineD);
    areaPaths.push(areaD);
  }

  const showBalance = POSITIONING_BALANCE_LINE >= yMin && POSITIONING_BALANCE_LINE <= yMax;
  const showThreshold = POSITIONING_S_PLUS_THRESHOLD >= yMin && POSITIONING_S_PLUS_THRESHOLD <= yMax;
  const splitPct = Math.max(0, Math.min(100, ((yOf(POSITIONING_S_PLUS_THRESHOLD) - CHART_PAD.top) / ph) * 100));

  const clampedHover = Number.isInteger(hoverIndex) && hoverIndex >= 0 && hoverIndex < points.length ? hoverIndex : null;
  const activeIndex = clampedHover ?? points.length - 1;

  const tickIndices = rows.length <= 4
    ? rows.map((_, i) => i)
    : [0, Math.floor(rows.length / 3), Math.floor((rows.length * 2) / 3), rows.length - 1];
  const uniqueTickIndices = [...new Set(tickIndices)];

  return {
    ready: true,
    hasHistoryObject: true,
    range: activeRange,
    rows,
    stats,
    points,
    segments,
    linePaths,
    areaPaths,
    isolatedPoints,
    width: CHART_W,
    height: CHART_H,
    pad: CHART_PAD,
    plotWidth: pw,
    plotHeight: ph,
    tMin,
    tMax,
    yMin,
    yMax,
    yTicks: [yMin, (yMin + yMax) / 2, yMax].map(value => ({ value, y: yOf(value) })),
    xTickIndices: uniqueTickIndices,
    balanceY: showBalance ? yOf(POSITIONING_BALANCE_LINE) : null,
    thresholdY: showThreshold ? yOf(POSITIONING_S_PLUS_THRESHOLD) : null,
    showThreshold,
    splitPct,
    hoverIndex: clampedHover,
    activeIndex,
    activePoint: points[activeIndex]
  };
}

export function nearestPositioningPointIndex(model, svgX) {
  if (!model?.ready || !model.points.length || !Number.isFinite(svgX)) return null;
  const { left, right } = model.pad;
  const clampedX = Math.max(left, Math.min(model.width - right, svgX));
  const targetTime = model.tMin + ((clampedX - left) / (model.plotWidth || 1)) * (model.tMax - model.tMin);
  let bestIndex = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < model.points.length; i++) {
    const diff = Math.abs(model.points[i].time - targetTime);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIndex = i;
    }
  }
  return bestIndex;
}

function defaultLabels(language) {
  return language === "en" ? {
    title: "Position/account trend",
    rangeAria: "Position/account chart timeframe",
    chartAria: "Position/account ratio line chart",
    rangeSummary: "Range {min}–{max}",
    thresholdHint: "S+ ≥ 1.40",
    ratioShort: "P/A",
    accountShort: "Acct",
    positionShort: "Pos",
    pending: "Collecting history; at least two 5-minute observations are needed."
  } : {
    title: "仓帐比走势",
    rangeAria: "仓帐比走势时间范围",
    chartAria: "仓帐比折线图",
    rangeSummary: "区间 {min}–{max}",
    thresholdHint: "S+阈值 ≥1.40",
    ratioShort: "仓帐比",
    accountShort: "账户",
    positionShort: "仓位",
    pending: "历史点位积累中，至少需要 2 个 5 分钟档记录。"
  };
}

export function formatPositioningReadout(model, { language = "zh", labels } = {}) {
  const copy = { ...defaultLabels(language), ...(labels || {}) };
  if (!model?.ready) return "";
  if (model.hoverIndex !== null) {
    const pt = model.points[model.hoverIndex];
    const toneClass = pt.bookAccountRatio >= POSITIONING_S_PLUS_THRESHOLD ? "is-mint" : "is-gold";
    return `<span class="positioning-readout-time">${escapeHtml(formatChartTooltipTime(pt.time, language))}</span> · ` +
      `${escapeHtml(copy.ratioShort)} <b class="${toneClass}">${pt.bookAccountRatio.toFixed(4)}</b> · ` +
      `${escapeHtml(copy.accountShort)} ${pt.accountRatio.toFixed(2)} / ${escapeHtml(copy.positionShort)} ${pt.positionRatio.toFixed(2)}`;
  }
  const { min, max, changePct } = model.stats;
  const sign = changePct >= 0 ? "+" : "";
  const pctClass = changePct >= 0 ? "is-positive" : "is-negative";
  const rangeText = copy.rangeSummary.replace("{min}", min.toFixed(2)).replace("{max}", max.toFixed(2));
  const threshold = model.showThreshold ? "" : ` · <span class="positioning-readout-threshold">${escapeHtml(copy.thresholdHint)}</span>`;
  return `${escapeHtml(rangeText)} · <span class="${pctClass}">${sign}${changePct.toFixed(1)}%</span>${threshold}`;
}

export function renderPositioningSvgInner(model, { language = "zh", gradientPrefix = "pos-chart" } = {}) {
  if (!model?.ready) return "";
  const { width, height, pad, plotWidth, plotHeight, yTicks, xTickIndices, points, linePaths, areaPaths, isolatedPoints,
    balanceY, thresholdY, showThreshold, splitPct, hoverIndex, activePoint, stats, range } = model;
  const lineGradId = `${gradientPrefix}-line`;
  const areaGradId = `${gradientPrefix}-area`;
  const activeIsMint = activePoint.bookAccountRatio >= POSITIONING_S_PLUS_THRESHOLD;
  const activeColor = activeIsMint ? "#78d7b7" : "#e5b766";
  const latestY = Math.max(pad.top + 10, Math.min(pad.top + plotHeight, activePoint.y + 4));

  return `
    <defs>
      <linearGradient id="${lineGradId}" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotHeight}" gradientUnits="userSpaceOnUse">
        ${showThreshold ? `
          <stop offset="0%" stop-color="#78d7b7" />
          <stop offset="${splitPct.toFixed(1)}%" stop-color="#78d7b7" />
          <stop offset="${splitPct.toFixed(1)}%" stop-color="#e5b766" />
          <stop offset="100%" stop-color="#e5b766" />
        ` : `
          <stop offset="0%" stop-color="#e5b766" />
          <stop offset="100%" stop-color="#e5b766" />
        `}
      </linearGradient>
      <linearGradient id="${areaGradId}" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotHeight}" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${showThreshold ? "#78d7b7" : "#e5b766"}" stop-opacity="0.18" />
        <stop offset="100%" stop-color="#e5b766" stop-opacity="0.01" />
      </linearGradient>
    </defs>
    ${yTicks.map(tick => `
      <line x1="${pad.left}" y1="${tick.y.toFixed(1)}" x2="${width - pad.right}" y2="${tick.y.toFixed(1)}" class="positioning-grid-line" />
      <text x="${pad.left - 6}" y="${(tick.y + 4).toFixed(1)}" text-anchor="end" class="positioning-axis-label">${tick.value.toFixed(2)}</text>
    `).join("")}
    ${balanceY !== null ? `
      <line x1="${pad.left}" y1="${balanceY.toFixed(1)}" x2="${width - pad.right}" y2="${balanceY.toFixed(1)}" class="positioning-ref-balance" />
      <text x="${width - pad.right + 6}" y="${(balanceY + 4).toFixed(1)}" class="positioning-ref-label">1.00</text>
    ` : ""}
    ${thresholdY !== null ? `
      <line x1="${pad.left}" y1="${thresholdY.toFixed(1)}" x2="${width - pad.right}" y2="${thresholdY.toFixed(1)}" class="positioning-ref-threshold" />
      <text x="${width - pad.right + 6}" y="${(thresholdY + 4).toFixed(1)}" class="positioning-ref-label is-threshold">1.40</text>
    ` : ""}
    ${areaPaths.map(d => `<path d="${d}" fill="url(#${areaGradId})" />`).join("")}
    ${linePaths.map(d => `<path d="${d}" fill="none" stroke="url(#${lineGradId})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`).join("")}
    ${isolatedPoints.map(pt => `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="2.6" fill="${pt.bookAccountRatio >= POSITIONING_S_PLUS_THRESHOLD ? "#78d7b7" : "#e5b766"}" />`).join("")}
    ${hoverIndex !== null ? `
      <line x1="${activePoint.x.toFixed(1)}" y1="${pad.top}" x2="${activePoint.x.toFixed(1)}" y2="${pad.top + plotHeight}" class="positioning-crosshair" />
    ` : ""}
    <circle cx="${activePoint.x.toFixed(1)}" cy="${activePoint.y.toFixed(1)}" r="6" fill="${activeColor}" fill-opacity="0.22" />
    <circle cx="${activePoint.x.toFixed(1)}" cy="${activePoint.y.toFixed(1)}" r="3.2" fill="${activeColor}" stroke="#0d1112" stroke-width="1.5" />
    ${hoverIndex === null ? `
      <text x="${width - pad.right + 6}" y="${latestY.toFixed(1)}" fill="${activeColor}" class="positioning-latest-label">${stats.last.toFixed(2)}</text>
    ` : ""}
    ${xTickIndices.map((idx, i) => {
      const pt = points[idx];
      const anchor = i === 0 ? "start" : i === xTickIndices.length - 1 ? "end" : "middle";
      return `<text x="${pt.x.toFixed(1)}" y="${height - 4}" text-anchor="${anchor}" class="positioning-axis-label">${escapeHtml(formatChartAxisTime(pt.time, range, language))}</text>`;
    }).join("")}
    <rect data-positioning-hit x="${pad.left}" y="${pad.top}" width="${plotWidth}" height="${plotHeight}" fill="transparent" class="positioning-hit-area" />
  `;
}

export function renderPositioningChartMarkup(positioning, { range = DEFAULT_POSITIONING_CHART_RANGE, hoverIndex = null, language = "zh", labels } = {}) {
  if (!positioning?.history || typeof positioning.history !== "object") return "";
  const copy = { ...defaultLabels(language), ...(labels || {}) };
  const model = buildPositioningChartModel(positioning, { range, hoverIndex });
  const buttons = POSITIONING_CHART_RANGES.map(key => {
    const active = key === model.range;
    return `<button type="button" class="positioning-range-btn${active ? " is-active" : ""}" data-positioning-range="${key}" aria-pressed="${active ? "true" : "false"}">${key.toUpperCase()}</button>`;
  }).join("");

  return `
    <div class="positioning-chart" data-positioning-chart data-range="${model.range}">
      <div class="positioning-chart-head">
        <div class="positioning-chart-meta">
          <span class="positioning-chart-title">${escapeHtml(copy.title)}</span>
          <span class="positioning-chart-readout" data-positioning-readout>${formatPositioningReadout(model, { language, labels: copy })}</span>
        </div>
        <div class="positioning-range-group" role="group" aria-label="${escapeHtml(copy.rangeAria)}">${buttons}</div>
      </div>
      ${model.ready
        ? `<div class="positioning-chart-canvas"><svg class="positioning-chart-svg" data-positioning-svg viewBox="0 0 ${model.width} ${model.height}" role="img" tabindex="0" aria-label="${escapeHtml(copy.chartAria)}">${renderPositioningSvgInner(model, { language })}</svg></div>`
        : `<p class="positioning-chart-empty">${escapeHtml(copy.pending)}</p>`}
    </div>`;
}
