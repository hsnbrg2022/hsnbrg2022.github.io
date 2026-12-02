import { STATUS, analyzeTrueMarketMean, calculateBookAccountRatio, deriveDashboard, derivePositioningSignal, formatMoney, mergeRefreshView, mergeMaintenanceView } from "./model.js?v=20261201-mnav-provider";
import { DAILY_BASELINE_KEY, dailyBaselineView, saveDailyBaseline } from "./daily-baseline.js?v=20261023-gold";
import { mnavBasisQuality, mnavHealthRows } from "./mnav-source.js?v=20261114-mnav-copy";
import { etfHealthRows } from "./etf-health.js?v=20261003-health";
import { detectLocalMaintenance } from "./maintenance-mode.js?v=20261023-local-progress";
import { applyEtfDatasetToDashboard, refreshPublicDashboard } from "./public-refresh.js?v=20261117-gold-terms";
import { nextEtfTradingDate } from "./scripts/manual-etf-flow.mjs?v=20260906-5";
import { ETF_STORAGE_KEY, ETF_LEGACY_KEY, emptyEtfEdits, readEtfEdits, saveEtfEdit, mergeEtfEdits, migrateEtfSelection } from "./etf-overrides.js?v=20260906-5";
import { LANGUAGE_STORAGE_KEY, getInitialLanguage, indicatorHelp, indicatorHelpKeyForCard, indicatorHelpKeyForFact, localizeDashboard, statusLabel, t, translateMode, translateText, btcChangePresentation, btcPricePresentation, fearGreedNote } from "./i18n.js?v=20261117-gold-spot";
import { briefingApiOrigin, validateBriefingReport } from "./briefing-state.js?v=20261201-briefing-2h";
import { fetchMarketSnapshot, marketSnapshotId, marketSnapshotView } from "./shared-market-snapshot.js?v=20261201-etf";

import { goldCardView } from "./gold-card.js?v=20261202";

const SECTION_META = {
  capital: { number: "01", titleKey: "capital", subtitleKey: "capitalSub", accent: "mint" },
  macro: { number: "02", titleKey: "macro", subtitleKey: "macroSub", accent: "gold" },
  onchain: { number: "03", titleKey: "onchain", subtitleKey: "onchainSub", accent: "blue" },
  positioning: { number: "04", titleKey: "positioning", subtitleKey: "positioningSub", accent: "violet" }
};

let dashboard;
let refreshState = null;
let dailyHistorySaveFailed = false;
let browserNoticeKey = "";
let hasBrowserPositioning = false;
const dailyHistoryStorage = {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value)
};
let language = getInitialLanguage();
let publishedEtfDataset;
let currentEtfDataset;
let editingEtfDate = "";
let publishedPositioningCard;
let publishedDataMode;
let activeIndicatorTooltip;
let IS_LOCAL_MAINTENANCE = false;
let HAS_LOCAL_REFRESH_PROGRESS = false;
let HAS_AI_BRIEFING = false;
let refreshPromise;
let aiBriefing;
let briefingPending = false;
let briefingStatus = "";
let publicBriefingOrigin;
let publicBriefingRemaining = null;
let briefingExpiryTimer;
let goldSnapshot, goldSnapshotRequest;
let publicMarketSnapshot, marketSnapshotRequest, marketSnapshotExpiry;
const BRIEFING_ERRORS = {
  DEEPSEEK_UNCONFIGURED: "briefingUnavailable", DEEPSEEK_401: "briefingAuth", DEEPSEEK_402: "briefingBalance",
  DEEPSEEK_429: "briefingRateLimit", DEEPSEEK_TIMEOUT: "briefingTimeout", BRIEFING_BUSY: "briefingBusy",
  BRIEFING_QUOTA: "briefingQuota", BRIEFING_COOLDOWN: "briefingCooldown"
};
const POSITIONING_STORAGE_KEY = "crypto-signal-tracker:positioning-v1";
const $ = (selector) => document.querySelector(selector);

function escapeHtml(value = "") {
  return String(value).replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[char]));
}

function renderIndicatorHelp(key, context = key) {
  const help = indicatorHelp(language, key);
  if (!help) return "";
  const tooltipId = `indicator-help-${context}`;
  const points = help.points.map((point) => `<li>${escapeHtml(point)}</li>`).join("");
  const confluence = help.confluence
    ? `<div class="indicator-confluence"><b>${t(language, "confluenceTitle")}</b><span>${escapeHtml(help.confluence)}</span></div>`
    : "";
  return `<span class="indicator-help" data-indicator-help>
    <button class="indicator-help-button" type="button" aria-label="${escapeHtml(t(language, "indicatorHelpLabel", { indicator: help.title }))}" aria-describedby="${tooltipId}" aria-expanded="false">i</button>
    <span id="${tooltipId}" class="indicator-tooltip" role="tooltip" popover="manual">
      <span class="indicator-tooltip-kicker">${t(language, "indicatorGuide")}</span>
      <strong>${escapeHtml(help.title)}</strong>
      <span class="indicator-tooltip-summary">${escapeHtml(help.summary)}</span>
      <ul>${points}</ul>${confluence}
    </span>
  </span>`;
}

function closeIndicatorTooltip(wrapper) {
  if (!wrapper) return;
  const panel = wrapper.querySelector(".indicator-tooltip");
  const button = wrapper.querySelector(".indicator-help-button");
  if (panel?.matches(":popover-open")) panel.hidePopover();
  wrapper.classList.remove("is-open");
  button?.setAttribute("aria-expanded", "false");
  if (activeIndicatorTooltip === wrapper) activeIndicatorTooltip = null;
}

function positionIndicatorTooltip(panel, button) {
  const viewportGap = 16;
  const buttonRect = button.getBoundingClientRect();
  const panelRect = panel.getBoundingClientRect();
  const left = Math.min(Math.max(buttonRect.left - 12, viewportGap), window.innerWidth - panelRect.width - viewportGap);
  const roomBelow = window.innerHeight - buttonRect.bottom;
  const top = roomBelow >= panelRect.height + 18
    ? buttonRect.bottom + 10
    : Math.max(viewportGap, buttonRect.top - panelRect.height - 10);
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

function openIndicatorTooltip(wrapper) {
  if (activeIndicatorTooltip && activeIndicatorTooltip !== wrapper) closeIndicatorTooltip(activeIndicatorTooltip);
  const panel = wrapper.querySelector(".indicator-tooltip");
  const button = wrapper.querySelector(".indicator-help-button");
  if (!panel || !button) return;
  if (typeof panel.showPopover === "function" && !panel.matches(":popover-open")) panel.showPopover();
  wrapper.classList.add("is-open");
  button.setAttribute("aria-expanded", "true");
  activeIndicatorTooltip = wrapper;
  requestAnimationFrame(() => positionIndicatorTooltip(panel, button));
}

function bindIndicatorTooltips() {
  document.querySelectorAll("[data-indicator-help]").forEach((wrapper) => {
    if (wrapper.dataset.bound) return;
    wrapper.dataset.bound = "true";
    wrapper.addEventListener("mouseenter", () => openIndicatorTooltip(wrapper));
    wrapper.addEventListener("mouseleave", () => {
      if (!wrapper.contains(document.activeElement)) closeIndicatorTooltip(wrapper);
    });
    wrapper.addEventListener("focusin", () => openIndicatorTooltip(wrapper));
    wrapper.addEventListener("focusout", (event) => {
      if (!wrapper.contains(event.relatedTarget)) closeIndicatorTooltip(wrapper);
    });
  });
}

function formatDate(dateString) {
  return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", timeZone: "Asia/Shanghai" })
    .format(new Date(`${dateString}T00:00:00+08:00`));
}

function applyStaticTranslations() {
  document.documentElement.lang = language === "en" ? "en" : "zh-CN";
  document.title = t(language, "brand");
  $(".brand").ariaLabel = t(language, "backTop");
  $(".brand small").textContent = t(language, "brand");
  $("#languageButton").textContent = t(language, "languageButton");
  $("#languageButton").title = t(language, "switchLanguage");
  $("#pageTitle").innerHTML = t(language, "heroTitle");
  $(".hero-copy").textContent = t(language, "heroCopy");
  $(".score-heading span").textContent = t(language, "todayStatus");
  $(".briefing-head h2").textContent = t(language, "briefing");
  $("#copyButton").textContent = t(language, "copy");
  $("#snapshotButton").hidden = !IS_LOCAL_MAINTENANCE;
  $("#snapshotButton").textContent = t(language, "snapshotAction");
  $(".summary-panel .panel-index").textContent = `01 / ${t(language, "summary").toUpperCase()}`;
  $(".change-panel .panel-index").textContent = `02 / ${t(language, "changes").toUpperCase()}`;
  $(".risk-panel h3").textContent = t(language, "risks");
  $(".macro-panel h3").textContent = t(language, "watch");
  $("footer p").textContent = t(language, IS_LOCAL_MAINTENANCE ? "footerLocal" : "footer");
  renderRefreshProgress();
  $("#refreshButton").title = t(language, "refreshTitle");
  $("#positioningDialog h2").textContent = t(language, "positioningTitle");
  $("#positioningNote").textContent = t(language, IS_LOCAL_MAINTENANCE ? "positioningLocalNote" : "positioningNote");
  $("#maintenanceAccountLabel").textContent = t(language, "accountRatio");
  $("#maintenancePositionLabel").textContent = t(language, "positionRatio");
  $("#maintenanceBookLabel").textContent = t(language, "bookAccountRatio");
  $("#maintenanceRatioHelp").textContent = t(language, "ratioHelp");
  $("#resetPositioning").textContent = t(language, "reset");
  $("#cancelPositioning").textContent = t(language, "cancel");
  $("#savePositioning").textContent = t(language, IS_LOCAL_MAINTENANCE ? "saveAndSync" : "saveBrowser");
  $("#resetPositioning").hidden = IS_LOCAL_MAINTENANCE;
  $("#closePositioning").ariaLabel = t(language, "close");
  $("#etfDialogTitle").textContent = t(language, "etfMaintenanceTitle");
  $("#etfDialogNote").textContent = t(language, IS_LOCAL_MAINTENANCE ? "etfLocalNote" : "etfBrowserNote");
  $("#etfDateLabel").textContent = t(language, "etfTradeDate");
  $("#etfFlowLabel").textContent = t(language, "etfNetFlow");
  $("#etfFlowHelp").textContent = t(language, "etfNetFlowHelp");
  $("#etfSourceLabel").textContent = t(language, "etfManualSource");
  $("#etfHistoryTitle").textContent = t(language, "etfRecentHistory");
  $("#etfHistoryHint").textContent = t(language, "etfRecentHistoryHint");
  $("#etfSavePolicy").textContent = t(language, IS_LOCAL_MAINTENANCE ? "etfLocalPolicy" : "etfBrowserPolicy");
  $("#resetEtf").textContent = t(language, "reset");
  $("#resetEtf").hidden = IS_LOCAL_MAINTENANCE;
  $("#cancelEtf").textContent = t(language, "cancel");
  $("#saveEtf").textContent = t(language, IS_LOCAL_MAINTENANCE ? "saveAndSync" : "saveBrowser");
  $("#closeEtf").ariaLabel = t(language, "close");
  $("#qualityCoverage").title = t(language, "qualityRules");
  $("#etfLegacyTitle").textContent = t(language, "etfLegacyTitle");
  $("#etfLegacyNote").textContent = t(language, "etfLegacyNote");
  $("#migrateEtf").textContent = t(language, "etfMigrate");
  $("#skipEtfLegacy").textContent = t(language, "etfSkipLegacy");
  syncEtfEditorState();
  $("#fngHelp").innerHTML = renderIndicatorHelp("fearGreed", "fear-greed");
  $("#wmaHelp").innerHTML = renderIndicatorHelp("wma200", "200-wma");
}

function renderTaskCheck(name) {
  if (!refreshState || (IS_LOCAL_MAINTENANCE && !refreshState.localProgress)) return "";
  const check = refreshState.checks?.find(item => item.name === name);
  return `<p class="task-refresh-status quality-note" data-refresh-task="${escapeHtml(name)}">${t(language, !check ? "refreshCheckPending" : check.status === "ok" ? "refreshCheckOk" : "refreshCheckFailed")}</p>`;
}

function renderGoldCard(card) {
  const { labels, reading, summary, evidence, format } = goldCardView(goldSnapshot, card.marketQuote, language);
  const time = reading.asOf && new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Shanghai"
  }).format(new Date(reading.asOf));
  const range = period => period ? `${period.from} → ${period.to} UTC` : labels.pending;
  const rows = period => evidence(period).map(([name, state, numbers]) => `<div>
    <dt>${escapeHtml(name)}</dt><dd>${escapeHtml(state)}<small>${escapeHtml(numbers)}</small></dd>
  </div>`).join("");
  return `<strong class="signal-headline">${reading.price === null ? "—" : escapeHtml(formatMoney(reading.price, 2))}</strong>
    <p class="quality-note">${escapeHtml(labels.spot)}${time ? ` · ${reading.live ? "" : escapeHtml(labels.old) + " · "}<time datetime="${escapeHtml(reading.asOf)}">${escapeHtml(time)} UTC+8</time>` : ""}</p>
    ${renderTaskCheck("黄金")}
    <div class="facts gold-periods">
      <span>${escapeHtml(labels.daily)} <b>${escapeHtml(format(reading.sinceClose?.value))}</b>${reading.sinceClose ? `<small>${reading.sinceClose.date} UTC</small>` : ""}</span>
      <span>${escapeHtml(labels.weekly)} <b>${escapeHtml(format(reading.week?.gold))}</b>${reading.week ? `<small>${range(reading.week)}</small>` : ""}</span>
    </div>
    <p>${escapeHtml(summary)}</p>
    <details class="gold-evidence collection-health quality-note">
      <summary>${escapeHtml(labels.evidence)}</summary>
      <p><b>${escapeHtml(labels.weekly)}</b> · ${range(reading.week)}</p>
      <dl>${rows(reading.week)}</dl>
      <p><b>${escapeHtml(labels.oneDay)}</b> · ${range(reading.day)}${reading.day ? ` · ${format(reading.day.gold)}` : ""}</p>
      <dl>${rows(reading.day)}</dl>
      <p>${escapeHtml(labels.method)}
        <a href="https://gold-api.com/docs">Gold API</a> ·
        <a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html">ECB</a> ·
        <a href="https://fred.stlouisfed.org/series/DFII10">FRED</a>
      </p>
    </details>`;
}

function renderCard(card) {
  const isGold = card.id === 6 && !IS_LOCAL_MAINTENANCE;
  const isMnav = card.id === 2;
  const mnavPending = isMnav && !card.quality?.eligible;
  const capitalReason = isMnav
    ? card.mnavCapital?.reason ?? mnavBasisQuality(card.basisAsOf, card.mnavMode, new Date(), card.mnavBasisComplete).reason
    : null;
  const displayStatus = mnavPending ? "off" : card.status;
  const statusIcon = mnavPending ? "?" : STATUS[displayStatus].icon;
  const badgeLabel = mnavPending ? t(language, "mnavBadgePending") : statusLabel(language, displayStatus);
  const badgeScore = isMnav && !mnavPending ? ` · ${t(language, "mnavBadgeScore", { score: STATUS[displayStatus].score ? "+1" : "0" })}` : "";
  const fetchedAt = ` title="${escapeHtml(card.quality?.state === "unknown" || !card.marketFetchedAt ? t(language, "marketTimeUnknown") : t(language, "quoteObservedTime", { date: translateText(card.marketFetchedAt, language) }))}"`;
  const source = card.source?.url
    ? `<a href="${escapeHtml(card.source.url)}" target="_blank" rel="noreferrer"${fetchedAt}>${escapeHtml(card.source.label)} ↗</a>`
    : `<span>${escapeHtml(card.source?.label || t(language, "sourceMissing"))}</span>`;
  const dataAsOf = card.dataAsOf ? card.dataAsOf.replaceAll("-", "/") : "—";
  const refreshLabel = card.id === 3 && card.refreshStatus === "failed"
    ? `<i class="stale-dot"></i> ${t(language, "stablecoinSevenDayFailed")}`
    : card.id === 1 && card.dataAsOf
    ? card.refreshStatus === "failed"
      ? `<i class="stale-dot"></i> ${t(language, "etfFailedAsOf", { date: dataAsOf })}`
      : card.refreshStatus === "stale"
      ? `<i class="stale-dot"></i> ${t(language, "etfStaleAsOf", { date: dataAsOf })}`
      : card.refreshStatus === "snapshot"
        ? `<i class="snapshot-dot"></i> ${t(language, "etfSnapshotAsOf", { date: dataAsOf })}`
        : `<i class="live-dot"></i> ${t(language, "etfLiveAsOf", { date: dataAsOf })}`
    : [7, 8].includes(card.id)
      ? card.refreshStatus === "failed"
        ? `<i class="stale-dot"></i> ${t(language, "refreshFailed")}`
        : card.refresh === "auto"
          ? `<i class="live-dot"></i> ${t(language, card.refreshMethod === "public-daily" ? "onchainFreeDirect" : card.refreshMethod === "official-daily" ? "onchainDirect" : "onchainSnapshot")}`
          : t(language, "onchainPending")
    : card.refresh === "auto"
    ? card.refreshStatus === "failed"
      ? `<i class="stale-dot"></i> ${t(language, "refreshFailed")}`
      : card.refreshMethod === "public-manual"
        ? `<i class="live-dot"></i> ${t(language, "visitorRefresh")}`
        : `<i class="live-dot"></i> ${t(language, "publishedRefresh")}`
    : t(language, "manual");
  const maintenanceButton = card.id === 1
    ? `<button class="maintenance-button" type="button" data-maintain-etf>${t(language, "maintain")}</button>`
    : card.id === 9
      ? `<button class="maintenance-button" type="button" data-maintain-positioning>${t(language, "maintain")}</button>`
      : "";
  const helpKey = indicatorHelpKeyForCard(card.id);
  const headlineHelp = card.id === 8 && /SOPR/i.test(card.headline) ? renderIndicatorHelp("sopr", `card-${card.id}-sopr`) : "";
  const health = [1, 2].includes(card.id) && card.mnavMode !== "provider-reported" ? `<details class="collection-health quality-note"><summary>${t(language, isMnav ? "mnavDetails" : "healthTitle")}</summary>
    <dl>${(isMnav ? mnavHealthRows(card) : etfHealthRows(card)).map(([label, value, key]) => `<dt>${t(language, label)}</dt><dd>${escapeHtml(value == null ? t(language, key || "healthUnknown") : translateText(value, language))}</dd>`).join("")}</dl>
    <p>${t(language, isMnav ? "healthReadOnlyNote" : "etfHealthReadOnlyNote")}</p></details>` : "";
  return `
    <article class="signal-card status-${displayStatus}${card.id === 1 ? " etf-card" : isMnav ? " mnav-card" : isGold ? " gold-card" : ""}">
      <div class="signal-topline">
        <span class="signal-number">${String(card.id).padStart(2, "0")}</span>
        <span class="status-chip"><i>${statusIcon}</i>${badgeLabel}${badgeScore}</span>
        ${maintenanceButton}
      </div>
      <div class="signal-title-row"><h3>${escapeHtml(card.title)}</h3>${helpKey ? renderIndicatorHelp(helpKey, `card-${card.id}`) : ""}</div>
      ${isGold ? renderGoldCard(card) : `<strong class="signal-headline">${escapeHtml(card.headline)}${headlineHelp}</strong>
      ${card.id === 9 ? "" : renderTaskCheck({ 1: "ETF", 2: "mNAV", 3: "稳定币", 4: "Fed", 5: "DXY", 6: "黄金", 7: "MVRV", 8: "Puell" }[card.id])}
      ${isMnav ? renderMnavReading(card, capitalReason) : `<div class="facts">${card.facts.map((fact, index) => {
        const factHelpKey = indicatorHelpKeyForFact(card.id, fact);
        return `<span>${escapeHtml(fact)}${factHelpKey ? renderIndicatorHelp(factHelpKey, `card-${card.id}-fact-${index}`) : ""}</span>`;
      }).join("")}</div>
      <p>${escapeHtml(card.detail)}</p>`}`}
      ${card.id === 3 && card.stablecoinAux ? `<p class="quality-note">${escapeHtml(t(language, "stablecoinAux", {
        change: `${card.stablecoinAux.change >= 0 ? "+" : ""}${card.stablecoinAux.change.toFixed(2)}%`, total: formatMoney(card.stablecoinAux.total, 0), date: card.stablecoinAux.asOf || t(language, "marketTimeUnknown")
      }))}</p>` : ""}
      ${!isMnav || mnavPending ? `<p class="quality-note ${card.quality?.eligible ? "" : "needs-review"}">${t(language, card.quality?.reason || (card.quality?.eligible ? "qualityFresh" : card.quality?.state === "stale" ? "qualityStale" : "qualityUnknown"))}${card.browserEditCount ? ` · ${t(language, "etfEditsCount", { count: card.browserEditCount })}` : ""}</p>` : ""}
      ${isMnav ? "" : health}
      <div class="signal-footer">
        ${isMnav ? health : `<span title="${escapeHtml(card.refreshStatus === "failed" ? t(language, "refreshFailed") : translateText(card.refreshMessage || "", language))}">${refreshLabel}</span>`}
        ${source}
      </div>
    </article>`;
}

function renderMnavReading(card, capitalReason) {
  if (card.mnavMode === "provider-reported") {
    const en = language === "en";
    const published = card.dataAsOf ? (en ? "Source date " : "来源日期 ") + card.dataAsOf : "";
    return `<p class="quality-note">${escapeHtml([published,capitalReason && t(language,"mnavCapitalPending")].filter(Boolean).join(" · "))}</p>`;
  }
  const locale = language === "en" ? "en-US" : "zh-CN";
  const quote = card.mnavQuote;
  const deviation = Math.round((quote?.multiple - 1) * 1000) / 10;
  const relation = deviation > 0 ? "mnavPremium" : deviation < 0 ? "mnavDiscount" : "mnavParity";
  const observedAt = card.mnavObservedAt;
  const quoteTime = observedAt && new Intl.DateTimeFormat(locale, {
    timeZone: "America/New_York", year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(new Date(observedAt));
  const capitalDate = card.mnavCapital?.asOf;
  const capitalLabel = t(language, capitalReason ? "mnavCapitalPending" : "mnavCapitalVerified");
  return `
    ${quote ? `<p>${t(language, relation, { percent: Math.abs(deviation) })}</p>` : ""}
    ${quote ? `<div class="facts">
      <span>${escapeHtml(t(language, "mnavNetBps", { value: formatMoney(quote.netBpsUsd, 2) }))}</span>
      ${quoteTime ? `<span><time datetime="${escapeHtml(observedAt)}">${escapeHtml(t(language, "mnavOfficialQuoteTime", { time: quoteTime }))}</time></span>` : ""}
    </div>` : ""}
    <p class="quality-note ${capitalReason ? "needs-review" : ""}">${capitalDate ? `${escapeHtml(capitalDate)} · ` : ""}${capitalLabel}${capitalReason && capitalReason !== "mnavBasisUnknown" ? ` · ${t(language, capitalReason)}` : ""}</p>`;
}

function trueMarketMeanView(data) {
  const metric = data.trueMarketMean;
  const analysis = analyzeTrueMarketMean(data.market.btcPrice, metric);
  if (!analysis) return null;
  if (!data.marketQuality.btc.eligible) analysis.relation = "pending";
  const distance = Math.abs(analysis.deviationPct).toFixed(1);
  const insightKey = analysis.relation === "support"
    ? "trueMarketMeanSupport"
    : analysis.relation === "resistance" ? "trueMarketMeanResistance" : "trueMarketMeanTesting";
  const freshnessKey = { fresh: "freshnessFresh", aging: "freshnessAging", stale: "freshnessStale", unknown: "freshnessUnknown" }[analysis.freshness];
  const asOf = analysis.freshness === "unknown" ? t(language, "freshnessUnknown") : new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai"
  }).format(new Date(`${metric.asOf}T00:00:00+08:00`));
  return {
    metric, analysis, asOf,
    insight: !data.marketQuality.btc.eligible ? t(language, "pricePending") : analysis.freshness === "unknown" ? t(language, "trueMarketMeanDatePending") : t(language, insightKey, { distance }),
    freshnessLabel: t(language, freshnessKey)
  };
}

function renderTrueMarketMean(data) {
  const view = trueMarketMeanView(data);
  if (!view) return "";
  const source = view.metric.source?.url
    ? `<a href="${escapeHtml(view.metric.source.url)}" target="_blank" rel="noreferrer">${escapeHtml(view.metric.source.label)} ↗</a>`
    : `<span>${escapeHtml(view.metric.source?.label || t(language, "sourceMissing"))}</span>`;
  const refreshLabel = view.metric.refreshStatus === "failed"
    ? t(language, "trueMarketMeanFailed")
    : t(language, view.metric.refresh === "auto" ? view.metric.formula === "published_true_market_mean" ? "trueMarketMeanPublished" : "trueMarketMeanAuto" : "trueMarketMeanManual");
  return `<article class="true-market-mean relation-${view.analysis.relation} freshness-${view.analysis.freshness}">
    <div class="true-market-mean-topline">
      <span>${t(language, "trueMarketMeanEyebrow")}</span>
      <b>${view.freshnessLabel}</b>
    </div>
    <div class="true-market-mean-main">
      <div>
        <div class="true-market-mean-title"><h3>True Market Mean</h3>${renderIndicatorHelp("trueMarketMean", "true-market-mean")}</div>
        <p>${escapeHtml(view.insight)}</p>
        ${renderTaskCheck("True Market Mean")}
      </div>
      <strong>${formatMoney(view.analysis.value, 0)}</strong>
    </div>
    <div class="true-market-mean-footer">
      <span title="${escapeHtml(view.metric.refreshStatus === "failed" ? t(language, "trueMarketMeanFailed") : translateText(view.metric.refreshMessage || "", language))}">${t(language, "trueMarketMeanAsOf", { date: view.asOf })} · ${refreshLabel}</span>
      ${source}
    </div>
  </article>`;
}

function renderSections(data) {
  const cards = data.cards;
  $("#sections").innerHTML = Object.entries(SECTION_META).map(([key, meta]) => {
    const items = cards.filter((card) => card.section === key);
    return `
      <section class="signal-section accent-${meta.accent}">
        <div class="section-heading">
          <span>${meta.number}</span>
          <div><h2>${t(language, meta.titleKey)}</h2><p>${t(language, meta.subtitleKey)}</p></div>
          <i></i>
        </div>
        ${key === "onchain" ? renderTrueMarketMean(data) : ""}
        <div class="cards-grid ${items.length === 1 ? "single-card" : ""}">${items.map(renderCard).join("")}</div>
      </section>`;
  }).join("");
}

function renderTracker(data) {
  const ordered = [...data.cards].sort((a, b) => {
    const rank = { green: 0, yellow: 1, red: 2, off: 3 };
    return rank[a.status] - rank[b.status] || a.id - b.id;
  });
  $("#trackerList").innerHTML = ordered.map((card) => `
    <div class="tracker-row">
      <span class="tracker-status tracker-${card.status}">${STATUS[card.status].icon}</span>
      <b>${String(card.id).padStart(2, "0")}</b>
      <span>${escapeHtml(card.shortName)}</span>
      <em>${escapeHtml(card.change || "—")}${card.quality?.eligible ? "" : ` · ${t(language, "qualityPending")}`}</em>
    </div>`).join("");
  $("#statusLegend").innerHTML = ["green", "yellow", "red", "off"].map((key) => `
    <div><i class="legend-${key}"></i><strong>${data.counts[key]}</strong><span>${statusLabel(language, key)}</span></div>`).join("");
}

function dailyChangeLines(data) {
  const previous = data.previous;
  const note = previous.baselineStatus === "available"
    ? t(language, "dailyBaselineReady", { time: new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", {
      timeZone: "Asia/Shanghai", dateStyle: "short", timeStyle: "medium", hour12: false
    }).format(new Date(previous.capturedAt)) })
    : t(language, previous.baselineStatus === "unavailable" ? "dailyHistoryUnavailable" : "dailyBaselineMissing");
  return [note, ...(dailyHistorySaveFailed ? [t(language, "dailyHistorySaveFailed")] : []), ...(previous.changes || [])];
}

function renderBriefing(data) {
  $("#summaryText").textContent = data.summary;
  $("#changeTitle").textContent = data.previous.date
    ? `${t(language, "changes")} (${data.previous.date} → ${data.previous.today})`
    : t(language, "changes");
  $("#changeList").innerHTML = dailyChangeLines(data)
    .map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  $("#riskList").innerHTML = (data.risks.length ? data.risks : ["当前规则未识别到突出风险，仍需保持仓位纪律。"])
    .map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  $("#macroList").innerHTML = data.macroNotes.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
}

function renderMarketSource(selector, source, quality) {
  const label = t(language, { fresh: "marketFresh", stale: "marketStale", unknown: "marketUnknown" }[quality.state]);
  $(selector).textContent = `· ${source || t(language, "cached")} · ${label}`;
  $(selector).title = quality.asOf ? t(language, selector === "#btcSource" ? "btcTime" : "marketTime", {
    time: new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", {
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Shanghai"
    }).format(new Date(quality.asOf))
  }) : t(language, "marketTimeUnknown");
}

function dashboardView() {
  return deriveDashboard({...dailyBaselineView(dashboard,dailyHistoryStorage),marketSnapshot:publicMarketSnapshot});
}

function render() {
  activeIndicatorTooltip = null;
  applyStaticTranslations();
  const data = localizeDashboard(dashboardView(), language);
  $("#dashboardDate").textContent = formatDate(data.date);
  const updateTime = new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Shanghai" }).format(new Date(data.updatedAt));
  $("#updatedAt").textContent = t(language, "lastUpdated", { time: updateTime });
  $("#modePill").textContent = translateMode(dashboard.dataMode, language);
  $("#modePill").classList.toggle("is-live", data.dataMode.includes("实时"));
  const btcPrice = btcPricePresentation(data.market, language);
  $("#btcPrice").textContent = btcPrice.text;
  renderMarketSource("#btcSource", data.market.btcSource, data.marketQuality.btc);
  $("#btcSource").textContent += ` · ${btcPrice.currency}`;
  const btcChange = btcChangePresentation(data, language);
  $("#btcChange").textContent = btcChange.text;
  $("#btcChange").className = `change-pill ${btcChange.tone}`;
  $("#fngValue").textContent = data.market.fng;
  renderMarketSource("#fngSource", data.market.fngSource, data.marketQuality.fng);
  $("#fngPolicy").textContent = fearGreedNote(data.market, language);
  $("#fngLabel").textContent = data.heat.label;
  $("#heatFill").style.width = `${data.market.fng}%`;
  $("#heatMarker").style.left = `${data.market.fng}%`;
  $("#wmaRatio").textContent = data.marketQuality.btc.eligible ? `${data.market.wmaRatio.toFixed(2)}x` : "—";
  $("#wmaSource").textContent = data.market.wmaSource ? `· ${data.market.wmaSource}` : "· 最近缓存";
  $("#wmaSource").title = data.market.wmaFetchedAt ? `计算时间 ${data.market.wmaFetchedAt}` : "尚未完成实时刷新";
  $("#wmaValue").textContent = formatMoney(data.market.wma200, 0);
  $("#wmaInsight").textContent = !data.marketQuality.btc.eligible ? t(language, "pricePending") : data.market.wmaObservation?.rule === "200-completed-weeks-UTC-Monday-v1"
    ? `${t(language, data.market.wmaRefreshStatus === "failed" ? "wmaRetained" : "wmaVerified")} · ${data.market.wmaObservation.asOf.slice(0, 10)}`
    : t(language, "wmaUnverified");
  $("#scoreValue").textContent = data.score;
  $("#qualityCoverage").textContent = t(language, "qualityCoverage", { count: data.coverage, total: data.total, pending: data.pending });
  $("#scoreRing").style.setProperty("--score-angle", `${data.score / data.total * 360}deg`);
  $("#scoreVerdict").textContent = data.pending ? t(language, "qualityIncomplete") : data.counts.red === 0 && data.score >= 6 ? t(language, "bullishNoRed") : data.counts.red ? t(language, "redSignals", { count: data.counts.red }) : t(language, "mixedSignals");
  const goldEvidenceOpen = $(".gold-evidence")?.open;
  renderSections(data);
  if (goldEvidenceOpen) $(".gold-evidence").open = true;
  renderTracker(data);
  renderBriefing(data);
  renderMarketSnapshot();
  renderAiBriefing();
  bindIndicatorTooltips();
  renderEtfArchive();
  $("#browserStorageNotice").hidden = !browserNoticeKey;
  $("#browserStorageNotice").textContent = browserNoticeKey ? t(language, browserNoticeKey) : "";
}

async function api(url, options = {}) {
  // Bound reads, including response bodies. Do not infer that a slow write failed.
  const deadline = (options.method || "GET").toUpperCase() === "GET" ? AbortSignal.timeout(10_000) : null;
  const signal = deadline && options.signal ? AbortSignal.any([deadline, options.signal]) : deadline || options.signal;
  try {
    const response = await fetch(url, {
      ...options,
      signal,
      headers: { "content-type": "application/json", ...(options.headers || {}) }
    });
    const payload = await response.json();
    if (!response.ok) {
      const busy = payload.code === "DASHBOARD_WRITE_BUSY";
      const code = busy || Object.hasOwn(BRIEFING_ERRORS, payload.code) ? payload.code : "REQUEST_FAILED";
      throw Object.assign(new Error(t(language, busy ? "writeBusy" : "requestFailed")), { code });
    }
    return payload;
  } catch (error) {
    if (deadline?.aborted && signal.reason === deadline.reason) throw Object.assign(new Error(t(language, "readTimeout")), { code: "READ_TIMEOUT" });
    throw error;
  }
}

function maintenanceError(error) {
  if (error?.code === "DASHBOARD_WRITE_BUSY") return t(language, "writeBusy");
  if (error?.code === "READ_TIMEOUT") return t(language, "readTimeout");
  if (["SecurityError", "QuotaExceededError"].includes(error?.name)) return t(language, "storageUnavailable");
  return t(language, "requestFailed");
}

function showToast(message, tone = "default", duration = 3800) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.className = `toast show ${tone}`;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.className = "toast", duration);
}

function renderRefreshProgress() {
  const progress = $("#refreshProgress");
  progress.hidden = !refreshState;
  $("#refreshButton").innerHTML = `<span class="refresh-icon">↻</span> ${t(language, refreshState ? "refreshing" : "refresh")}`;
  if (!refreshState) { progress.textContent = ""; return; }
  const count = refreshState.total == null ? t(language, "refreshWaiting")
    : t(language, "refreshProgress", refreshState);
  const latest = refreshState.name ? t(language, "refreshLastCheck", {
    name: translateText(refreshState.name, language),
    status: t(language, refreshState.status === "ok" ? "refreshCheckOk" : "refreshCheckFailed")
  }) : "";
  progress.textContent = `${count}${latest} ${t(language, !IS_LOCAL_MAINTENANCE ? "refreshIncremental" : refreshState.localProgress ? "refreshLocalChecks" : "refreshAtomic")}`;
}

async function refreshLocalWithProgress() {
  const refreshId = HAS_LOCAL_REFRESH_PROGRESS && globalThis.crypto?.randomUUID?.();
  if (!refreshId) return api("/api/refresh", { method: "POST" });
  let active = true;
  const controller = new AbortController();
  // The write is never aborted or retried. Only optional progress GETs are canceled.
  const result = api("/api/refresh", { method: "POST", body: JSON.stringify({ refreshId }) });
  const poll = async () => {
    const names = new Set(["ETF", "mNAV", "MVRV", "Puell", "BTC", "F&G", "稳定币", "Fed", "True Market Mean", "DXY", "黄金", "200WMA"]);
    while (active) {
      try {
        const value = await api("/api/refresh-progress?id=" + encodeURIComponent(refreshId), { signal: controller.signal });
        if (!active) return;
        if (value.available) {
          if (value.schemaVersion !== 1 || value.total !== 12 || !Array.isArray(value.checks)
            || value.completed !== value.checks.length || value.checks.length > 12
            || new Set(value.checks.map(c => c.name)).size !== value.checks.length
            || !value.checks.every(c => names.has(c.name) && ["ok", "failed"].includes(c.status))) throw new Error("Invalid progress");
          const checks = value.checks.map(c => ({ name: c.name, status: c.status }));
          const last = checks.at(-1);
          refreshState = { completed: checks.length, total: 12, checks, name: last?.name || "", status: last?.status || "pending", localProgress: true };
          render();
        }
      } catch {
        if (active) { refreshState = { completed: 0, total: null }; render(); }
        return; // Legacy/invalid progress falls back to the original write result.
      }
      await new Promise(resolve => setTimeout(resolve, 750));
    }
  };
  void poll().catch(() => {});
  try { return await result; }
  finally { active = false; controller.abort(); }
}

async function refreshData({ automatic = false } = {}) {
  refreshPromise ??= performRefresh({ automatic }).finally(() => { refreshPromise = null; });
  return refreshPromise;
}

async function performRefresh({ automatic }) {
  const button = $("#refreshButton");
  if (!dashboard) {
    showToast(t(language, "loadingDashboard"), "warning");
    return;
  }
  button.disabled = true;
  button.classList.add("loading");
  refreshState = { completed: 0, total: null };
  renderRefreshProgress();
  if (automatic) $("#updatedAt").textContent = t(language, "syncing");
  if (publicBriefingOrigin) {
    void refreshMarketSnapshot();
    void refreshGoldSnapshot();
  }
  const started = cloneValue(dashboard);
  try {
    const result = IS_LOCAL_MAINTENANCE
      ? await refreshLocalWithProgress()
      : await refreshPublicDashboard(dashboard, { onProgress: progress => {
        refreshState = progress;
        if (progress.data) {
          if (progress.etfDataset) publishedEtfDataset = cloneValue(progress.etfDataset);
          dashboard = mergeRefreshView(dashboard, started, progress.data);
          if (progress.name === "ETF" && publishedEtfDataset) composeBrowserEtf({ keepFailure: progress.status === "failed" });
          render();
        } else renderRefreshProgress();
      } });
    if (result.etfDataset) publishedEtfDataset = cloneValue(result.etfDataset);
    if (!IS_LOCAL_MAINTENANCE && hasBrowserPositioning) {
      result.data.dataMode = result.warnings.length ? "本地维护 + 混合数据" : "本地维护 + 实时数据";
    }
    dashboard = mergeRefreshView(dashboard, started, result.data);
    if (!IS_LOCAL_MAINTENANCE && publishedEtfDataset) composeBrowserEtf({ keepFailure: !result.etfDataset });
    if (IS_LOCAL_MAINTENANCE) {
      try { currentEtfDataset = (await api("/api/etf-flows")).dataset; }
      catch { /* Keep the last successfully loaded editor history. */ }
    }
    if ($("#etfDialog").open) renderEtfHistory(currentEtfDataset);
    if (result.updated.length) {
      try {
        const save = () => saveDailyBaseline(dailyHistoryStorage, dashboard);
        if (navigator.locks?.request) await navigator.locks.request(DAILY_BASELINE_KEY, save);
        else save();
        dailyHistorySaveFailed = false;
      } catch { dailyHistorySaveFailed = true; }
    }
    render();
    const retainedNote = result.retained?.length
      ? (language === "en" ? ` Changes saved during refresh were retained: ${result.retained.map((name) => translateText(name, language)).join(", ")}.` : `；已保留刷新期间保存的值：${result.retained.join("、")}`)
      : "";
    if (result.warnings.length) {
      const warningNames = result.warnings.map((item) => item.split("：")[0]).join("、");
      showToast(language === "en"
        ? `${automatic ? "Auto-refresh" : "Refresh"} updated ${result.updated.length} item(s); ${translateText(warningNames, language)} failed, last values retained.${retainedNote}`
        : `${automatic ? "自动刷新" : "刷新"}已更新 ${result.updated.length} 项；${warningNames} 失败，已保留最近值${retainedNote}`, "warning", 7000);
    } else {
      const updatedNames = result.updated.map((item) => translateText(item, language)).join(language === "en" ? ", " : "、");
      showToast(language === "en"
        ? `${automatic ? "Page opened and auto-refreshed" : "Latest data loaded"}: ${updatedNames}${retainedNote}`
        : `${automatic ? "打开页面已自动刷新" : "已获取最新数据"}：${updatedNames}${retainedNote}`, "success", 5000);
    }
  } catch (error) {
    if (automatic) render();
    showToast(`${language === "en" ? "Refresh failed" : "刷新失败"}: ${maintenanceError(error)}`, "error");
  } finally {
    button.disabled = false;
    button.classList.remove("loading");
    refreshState = null;
    document.querySelectorAll(".task-refresh-status").forEach(node => node.remove());
    renderRefreshProgress();
  }
}

function renderMarketSnapshot() {
  const panel = $("#marketSnapshot");
  if (!panel) return;
  clearTimeout(marketSnapshotExpiry);
  const snapshot = marketSnapshotView(publicMarketSnapshot);
  panel.hidden = !snapshot;
  if (!snapshot) return;
  const en = language === "en";
  const n = value => value.toLocaleString(en ? "en-GB" : "zh-CN", {maximumFractionDigits:2});
  const {btcEtf:etf,btcPositioning:positioning,strategyMnav:strategy,usdBasketEcb:basket} = snapshot.metrics;
  const rows = [
    etf && `BTC ETF · ${n(etf.flowUsdMillions)} USD M · ${etf.tradingDate}${etf.source ? " · " + etf.source : ""}`,
    positioning && `Binance BTCUSDT · ${en ? "Top accounts / positions" : "大户账户比 / 持仓比"} ${n(positioning.accountRatio)} / ${n(positioning.positionRatio)} · ${positioning.observedAt.replace("T"," ").slice(0,16)} UTC`,
    strategy && (strategy.aligned
      ? `Strategy mNAV · ${n(strategy.aligned.mnav)}x · ${strategy.aligned.marketAsOf}`
      : strategy.reference
        ? `Strategy mNAV · ${strategy.reference.mnav}x · fuckbtc.com · ${strategy.scoreEligible ? statusLabel(language,strategy.status) : t(language,"refreshFailed")}`
        : `Strategy mNAV · ${en ? "Aligned quote unavailable" : "同分钟估值待取得"}`),
    basket && `${en ? "ECB USD basket (calculated)" : "ECB 美元篮子（按汇率计算）"} · ${n(basket.value)} · ${basket.changePct >= 0 ? "+" : ""}${n(basket.changePct)}% · ${basket.asOf} / ${basket.reference.asOf} · ${basket.source}`
  ].filter(Boolean);
  $("#marketSnapshotTitle").textContent = en ? `Server snapshot #${snapshot.version}` : `服务端行情快照 #${snapshot.version}`;
  $("#marketSnapshotRows").replaceChildren(...rows.map(value => {
    const item = document.createElement("li");
    item.textContent = value;
    return item;
  }));
  const snapshotExpires = Date.parse(snapshot.generatedAt)+20*60_000;
  const positioningExpires = positioning ? Date.parse(positioning.observedAt)+15*60_000 : Infinity;
  marketSnapshotExpiry = setTimeout(render, Math.max(1,Math.min(snapshotExpires,positioningExpires)-Date.now()+1));
}

function refreshGoldSnapshot() {
  goldSnapshotRequest ??= fetch(`${publicBriefingOrigin}/briefing?resource=gold-context`, {
    signal: AbortSignal.timeout(5000), redirect: "error"
  }).then(response => response.ok ? response.json() : null).catch(() => null).then(snapshot => {
    if (snapshot) goldSnapshot = snapshot;
    if (dashboard) render();
  }).finally(() => { goldSnapshotRequest = null; });
  return goldSnapshotRequest;
}

function refreshMarketSnapshot() {
  marketSnapshotRequest ??= fetchMarketSnapshot(publicBriefingOrigin).then(snapshot => {
    if (snapshot && (!publicMarketSnapshot || snapshot.generatedAt >= publicMarketSnapshot.generatedAt)) {
      publicMarketSnapshot = snapshot;
    }
    if (dashboard) render();
    return snapshot;
  }).finally(() => { marketSnapshotRequest = null; });
  return marketSnapshotRequest;
}

function briefingTimestamp(report) {
  const format = new Intl.DateTimeFormat(language === "en" ? "en-GB" : "zh-CN", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Shanghai"
  });
  const timestamps = t(language, "briefingTime", {
    checked: format.format(new Date(report.checkedAt)),
    generated: format.format(new Date(report.generatedAt)),
    expires: format.format(new Date(report.expiresAt))
  });
  if (!report.marketSnapshot) return timestamps;
  const sources = report.marketSnapshot.sources?.join(" / ");
  return timestamps + (language === "en" ? " · Market snapshot #" : " · 行情快照 #") + report.marketSnapshot.version
    + (sources ? (language === "en" ? " · Sources " : " · 来源 ") + sources : "");
}

function useBriefingReport(value) {
  const report = validateBriefingReport(value);
  if (!report || (aiBriefing && report.generatedAt < aiBriefing.generatedAt)) return;
  aiBriefing = report;
  clearTimeout(briefingExpiryTimer);
  const untilExpiry = Date.parse(report.expiresAt) - Date.now();
  if (untilExpiry > 0) briefingExpiryTimer = setTimeout(renderAiBriefing, untilExpiry);
}

function briefingReportVisible() {
  return aiBriefing && (!IS_LOCAL_MAINTENANCE || aiBriefing.language === language);
}

function renderAiBriefing() {
  const button = $("#updateBriefingButton");
  button.disabled = !dashboard || !(HAS_AI_BRIEFING || publicBriefingOrigin) || briefingPending;
  button.textContent = t(language, "updateBriefing");
  const status = briefingStatus || (!(HAS_AI_BRIEFING || publicBriefingOrigin) ? "briefingUnavailable" : "");
  $("#briefingStatus").textContent = [
    status && t(language, status),
    publicBriefingRemaining !== null && t(language, "briefingRemaining", { count: publicBriefingRemaining })
  ].filter(Boolean).join(" · ");
  const panel = $("#aiBriefing");
  panel.hidden = !briefingReportVisible();
  if (panel.hidden) return;
  $("#aiBriefingTitle").textContent = t(language, "briefingTitle");
  const expired = Date.parse(aiBriefing.expiresAt) <= Date.now();
  $("#aiBriefingTime").textContent = [briefingTimestamp(aiBriefing), expired && t(language, "briefingExpired")].filter(Boolean).join(" · ");
  $("#aiBriefingTime").classList.toggle("briefing-expired", expired);
  $("#aiBriefingSections").lang = aiBriefing.language === "en" ? "en" : "zh-CN";
  $("#aiBriefingSections").replaceChildren(...Object.entries(aiBriefing.sections).flatMap(([key, value]) => {
    const title = document.createElement("dt");
    const description = document.createElement("dd");
    title.textContent = t(language, `briefing_${key}`);
    description.textContent = value;
    return [title, description];
  }));
}

async function requestPublicBriefing(requestedLanguage, snapshot) {
  const endpoint = new URL("/briefing", publicBriefingOrigin);
  if (requestedLanguage) endpoint.searchParams.set("lang", requestedLanguage);
  if (requestedLanguage && snapshot) endpoint.searchParams.set("snapshot",marketSnapshotId(snapshot));
  const response = await fetch(endpoint, {
    method: requestedLanguage ? "POST" : "GET",
    headers: requestedLanguage ? { "content-type": "application/json" } : undefined,
    cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(6_000)
  });
  const result = await response.json();
  publicBriefingRemaining = Number.isInteger(result.remaining) && result.remaining >= 0 && result.remaining <= 10 ? result.remaining : null;
  if (!response.ok || result.phase === "failed") throw Object.assign(new Error("Briefing unavailable"), { code: result.code });
  return result;
}

async function loadPublicBriefing() {
  try {
    const snapshot = await api(`./briefing.json?v=${Date.now()}`);
    if (snapshot?.schemaVersion !== 1) return;
    publicBriefingOrigin = briefingApiOrigin(snapshot.apiOrigin);
    useBriefingReport(snapshot.report);
    renderAiBriefing();
  } catch { return; }
  if (!publicBriefingOrigin) return;
  void refreshMarketSnapshot();
  void refreshGoldSnapshot();
  try {
    const result = await requestPublicBriefing();
    useBriefingReport(result.report);
  } catch (error) {
    if (!briefingPending) briefingStatus = BRIEFING_ERRORS[error.code] || (error.code ? "briefingFailed" : "briefingOffline");
  }
  if (!briefingPending) renderAiBriefing();
}

async function updateBriefing() {
  if (!(HAS_AI_BRIEFING || publicBriefingOrigin) || briefingPending || !dashboard) return;
  if (publicBriefingOrigin && aiBriefing && Date.parse(aiBriefing.expiresAt) > Date.now()) {
    if (!briefingStatus) briefingStatus = "briefingReused";
    renderAiBriefing();
    return;
  }
  const requestedLanguage = language;
  briefingPending = true;
  briefingStatus = "briefingRefreshing";
  renderAiBriefing();
  try {
    if (publicBriefingOrigin) {
      let snapshot = await refreshMarketSnapshot();
      let result;
      try {
        result = await requestPublicBriefing(requestedLanguage,snapshot);
      } catch (error) {
        if (error.code !== "MARKET_SNAPSHOT_CHANGED") throw error;
        snapshot = await refreshMarketSnapshot();
        if (!snapshot) throw error;
        result = await requestPublicBriefing(requestedLanguage,snapshot);
      }
      const deadline = Date.now() + 150_000;
      while (result.phase === "running" && Date.now() < deadline) {
        briefingStatus = "briefingGenerating";
        renderAiBriefing();
        await new Promise(resolve => setTimeout(resolve, 2_000));
        result = await requestPublicBriefing();
      }
      if (result.phase === "running") throw Object.assign(new Error("Briefing still running"), { code: "BRIEFING_BUSY" });
      useBriefingReport(result.report);
    } else {
      await refreshData();
      briefingStatus = "briefingGenerating";
      renderAiBriefing();
      useBriefingReport(await api("/api/briefing", {
        method: "POST", body: JSON.stringify({ language: requestedLanguage }),
        signal: AbortSignal.timeout(50_000)
      }));
    }
    briefingStatus = "";
  } catch (error) {
    briefingStatus = Object.hasOwn(BRIEFING_ERRORS, error.code) ? BRIEFING_ERRORS[error.code]
      : publicBriefingOrigin && !error.code ? "briefingOffline" : error.name === "TimeoutError" ? "briefingTimeout" : "briefingFailed";
  } finally {
    briefingPending = false;
    renderAiBriefing();
  }
}

function ratioFromFacts(facts, label) {
  const fact = facts.find((item) => item.startsWith(label));
  const value = Number(fact?.match(/-?\d+(?:\.\d+)?/)?.[0]);
  return Number.isFinite(value) ? value : null;
}

function cloneValue(value) {
  return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

function formatEtfFlow(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "—";
  const sign = numeric > 0 ? "+" : numeric < 0 ? "−" : "";
  return `${sign}$${Math.abs(numeric).toLocaleString(language === "en" ? "en-US" : "zh-CN", { maximumFractionDigits: 2 })}M`;
}

function renderEtfHistory(dataset) {
  const rows = Array.isArray(dataset?.rows) ? dataset.rows.slice(-6).reverse() : [];
  $("#etfHistoryAsOf").textContent = dataset?.marketDate ? dataset.marketDate.replaceAll("-", "/") : "—";
  $("#etfHistory").innerHTML = rows.length
    ? rows.map((row) => `<button type="button" class="etf-history-row ${Number(row.flowUsdMillions) < 0 ? "is-outflow" : ""} ${editingEtfDate === row.date ? "is-editing" : ""}" data-etf-edit-date="${escapeHtml(row.date)}" aria-pressed="${editingEtfDate === row.date}"><span>${escapeHtml(row.date.replaceAll("-", "/"))}</span><strong>${escapeHtml(formatEtfFlow(row.flowUsdMillions))}</strong><em>${t(language, "etfEditAction")}</em></button>`).join("")
    : `<div class="etf-history-row"><span>—</span><strong>—</strong></div>`;
}

function findEtfRecord(date) {
  return Array.isArray(currentEtfDataset?.rows)
    ? currentEtfDataset.rows.find((row) => row.date === date)
    : null;
}

function syncEtfEditorState() {
  const state = $("#etfEditState");
  if (!state) return;
  state.hidden = !editingEtfDate;
  state.textContent = editingEtfDate
    ? t(language, "etfEditingRecord", { date: editingEtfDate.replaceAll("-", "/") })
    : "";
  $("#saveEtf").textContent = editingEtfDate
    ? t(language, IS_LOCAL_MAINTENANCE ? "etfUpdateAndSync" : "etfUpdateBrowser")
    : t(language, IS_LOCAL_MAINTENANCE ? "saveAndSync" : "saveBrowser");
}

function selectEtfRecord(date, { focus = true } = {}) {
  const row = findEtfRecord(date);
  if (!row) return false;
  editingEtfDate = row.date;
  $("#etfDate").value = row.date;
  $("#etfFlow").value = String(row.flowUsdMillions);
  if (row.sourceKey) $("#etfSource").value = row.sourceKey;
  syncEtfEditorState();
  renderEtfHistory(currentEtfDataset);
  if (focus) {
    $("#etfFlow").focus();
    $("#etfFlow").select();
  }
  return true;
}

function composeBrowserEtf({ keepFailure = false } = {}) {
  if (!publishedEtfDataset) return;
  let edits;
  try { edits = readEtfEdits(localStorage); }
  catch { edits = emptyEtfEdits(); }
  const target = dashboard.cards.find((item) => item.id === 1);
  const failed = keepFailure && target.refreshStatus === "failed";
  const message = target.refreshMessage;
  currentEtfDataset = mergeEtfEdits(publishedEtfDataset, edits);
  applyEtfDatasetToDashboard(dashboard, currentEtfDataset);
  target.browserEditCount = edits.edits.length;
  if (edits.edits.length) target.source.label += " + 本浏览器覆盖";
  if (failed) { target.refreshStatus = "failed"; target.refreshMessage = message; }
  if (edits.edits.length) dashboard.dataMode = dashboard.dataMode.includes("实时") ? "本地维护 + 实时数据" : "本地维护 + 公开快照";
}

function renderEtfArchive() {
  const panel = $("#etfLegacy");
  const notice = $("#etfCacheNotice");
  panel.hidden = true;
  notice.hidden = true;
  if (IS_LOCAL_MAINTENANCE) return;
  try {
    const edits = readEtfEdits(localStorage);
    const raw = localStorage.getItem(ETF_LEGACY_KEY);
    const legacy = raw ? JSON.parse(raw) : null;
    if (legacy?.rows?.length) {
      panel.hidden = false;
      const selected = new Set([...panel.querySelectorAll("input:checked")].map((input) => input.value));
      $("#etfLegacyRows").innerHTML = legacy.rows.map((row) => `<label class="legacy-row"><input type="checkbox" value="${escapeHtml(row.date)}" ${selected.has(row.date) ? "checked" : ""}><span>${escapeHtml(row.date)} · ${escapeHtml(formatEtfFlow(row.flowUsdMillions))}</span></label>`).join("");
      if (!edits.legacyReviewed) {
        notice.hidden = false;
        notice.textContent = t(language, "etfMigrationNotice");
      }
    }
    $("#etfConflictNote").textContent = currentEtfDataset?.browserConflicts?.length
      ? t(language, "etfConflicts", { dates: currentEtfDataset.browserConflicts.join(", ") }) : "";
  } catch {
    notice.hidden = false;
    notice.textContent = t(language, "etfCacheError");
  }
}

function migrateEtfLegacy({ skip = false } = {}) {
  try {
    const dates = skip ? [] : [...$("#etfLegacyRows").querySelectorAll("input:checked")].map((input) => input.value);
    if (!skip && !dates.length) { showToast(t(language, "etfSelectDates"), "warning"); return; }
    const legacy = JSON.parse(localStorage.getItem(ETF_LEGACY_KEY));
    const next = migrateEtfSelection(readEtfEdits(localStorage), publishedEtfDataset, legacy, dates);
    localStorage.setItem(ETF_STORAGE_KEY, JSON.stringify(next));
    composeBrowserEtf({ keepFailure: true });
    render();
    renderEtfHistory(currentEtfDataset);
    showToast(t(language, "etfMigrationSaved"), "success");
  } catch (error) { showToast(`${t(language, "saveFailed")}：${maintenanceError(error)}`, "error"); }
}

async function openEtfMaintenance() {
  const dialog = $("#etfDialog");
  $("#etfHistory").textContent = t(language, "etfLoading");
  $("#etfHistoryAsOf").textContent = "—";
  editingEtfDate = "";
  syncEtfEditorState();
  $("#etfFlow").value = "";
  dialog.showModal();
  try {
    let suggestedNextDate;
    if (IS_LOCAL_MAINTENANCE) {
      const result = await api("/api/etf-flows");
      currentEtfDataset = result.dataset;
      suggestedNextDate = result.suggestedNextDate;
    } else if (!currentEtfDataset) {
      publishedEtfDataset = await api(`./etf-flows.json?v=${Date.now()}`);
      composeBrowserEtf();
    }
    suggestedNextDate ||= nextEtfTradingDate(currentEtfDataset?.marketDate);
    const initialDate = suggestedNextDate || currentEtfDataset?.marketDate || "";
    $("#etfDate").value = initialDate;
    $("#etfDate").max = new Intl.DateTimeFormat("en-CA", {
      year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai"
    }).format(new Date());
    $("#etfSource").value = /farside/i.test(currentEtfDataset?.source?.label || "") ? "farside" : "sosovalue";
    if (!selectEtfRecord(initialDate, { focus: false })) {
      editingEtfDate = "";
      $("#etfFlow").value = "";
      syncEtfEditorState();
      renderEtfHistory(currentEtfDataset);
    }
    $("#etfFlow").focus();
  } catch (error) {
    dialog.close();
    showToast(`${t(language, "etfLoadFailed")}：${maintenanceError(error)}`, "error");
  }
}

async function saveEtfMaintenance(event) {
  event.preventDefault();
  const button = $("#saveEtf");
  button.disabled = true;
  const input = {
    date: $("#etfDate").value,
    flowUsdMillions: $("#etfFlow").value,
    sourceKey: $("#etfSource").value
  };
  try {
    let action;
    if (IS_LOCAL_MAINTENANCE) {
      const result = await api("/api/etf-flows", { method: "POST", body: JSON.stringify(input) });
      dashboard = mergeMaintenanceView(dashboard, result.data, 1);
      currentEtfDataset = result.dataset;
      action = result.action;
      const messageKey = action === "updated" ? "etfUpdated" : "etfSaved";
      showToast(`${t(language, messageKey)} · ${result.publishFiles.join(" + ")}`, "success", 7000);
    } else {
      if (!publishedEtfDataset) throw new Error(t(language, "etfLoadFailed"));
      action = findEtfRecord(input.date) ? "updated" : "added";
      const next = saveEtfEdit(readEtfEdits(localStorage), publishedEtfDataset, input);
      localStorage.setItem(ETF_STORAGE_KEY, JSON.stringify(next));
      composeBrowserEtf({ keepFailure: true });
      showToast(t(language, action === "updated" ? "etfUpdatedBrowser" : "etfSavedBrowser"), "success", 6000);
    }
    editingEtfDate = "";
    $("#etfDialog").close();
    render();
  } catch (error) {
    showToast(`${t(language, "saveFailed")}：${maintenanceError(error)}`, "error", 7000);
  } finally {
    button.disabled = false;
  }
}

function resetEtfMaintenance() {
  if (IS_LOCAL_MAINTENANCE || !publishedEtfDataset) return;
  try {
    const raw = localStorage.getItem(ETF_STORAGE_KEY);
    if (raw) localStorage.setItem(`${ETF_STORAGE_KEY}:backup:${Date.now()}`, raw);
    localStorage.setItem(ETF_STORAGE_KEY, JSON.stringify({ ...emptyEtfEdits(), legacyReviewed: true }));
  } catch (error) { showToast(`${t(language, "saveFailed")}：${maintenanceError(error)}`, "error"); return; }
  composeBrowserEtf({ keepFailure: true });
  dashboard.dataMode = hasBrowserPositioning
    ? dashboard.dataMode.includes("实时") ? "本地维护 + 实时数据" : "本地维护 + 公开快照"
    : dashboard.refreshChecks?.some((item) => item.status === "failed") ? "公开混合数据" : "公开实时数据";
  $("#etfDialog").close();
  render();
  showToast(t(language, "etfResetBrowser"), "success");
}

function applyPositioning(accountRatio, positionRatio, savedAt = new Date().toISOString()) {
  const signal = derivePositioningSignal(accountRatio, positionRatio);
  if (!signal) return false;
  const target = dashboard.cards.find((item) => item.id === 9);
  Object.assign(target, signal, {
    source: { label: "访客手工维护", url: "https://www.binance.com/en/futures/BTCUSDT" },
    marketFetchedAt: savedAt
  });
  dashboard.dataMode = dashboard.dataMode.includes("实时") ? "本地维护 + 实时数据" : "本地维护 + 公开快照";
  hasBrowserPositioning = true;
  browserNoticeKey = "";
  return true;
}

function updateMaintenanceRatio() {
  const ratio = calculateBookAccountRatio($("#maintenanceAccountRatio").value, $("#maintenancePositionRatio").value);
  $("#maintenanceBookAccountRatio").textContent = ratio === null ? "—" : ratio.toFixed(2);
  $("#maintenanceBookAccountRatio").classList.toggle("is-invalid", ratio === null);
}

function openPositioningMaintenance() {
  const target = dashboard.cards.find((item) => item.id === 9);
  const accountRatio = target.positioning?.accountRatio ?? ratioFromFacts(target.facts, "账户比");
  const positionRatio = target.positioning?.positionRatio ?? ratioFromFacts(target.facts, "仓位比");
  $("#maintenanceAccountRatio").value = Number.isFinite(accountRatio) ? accountRatio : "";
  $("#maintenancePositionRatio").value = Number.isFinite(positionRatio) ? positionRatio : "";
  updateMaintenanceRatio();
  $("#positioningDialog").showModal();
}

async function savePositioningMaintenance(event) {
  event.preventDefault();
  const accountRatio = Number($("#maintenanceAccountRatio").value);
  const positionRatio = Number($("#maintenancePositionRatio").value);
  const savedAt = new Date().toISOString();
  if (!derivePositioningSignal(accountRatio, positionRatio)) {
    showToast(t(language, "invalidRatio"), "error");
    return;
  }
  const button = $("#savePositioning");
  button.disabled = true;
  try {
    if (IS_LOCAL_MAINTENANCE) {
      const result = await api("/api/positioning", {
        method: "POST",
        body: JSON.stringify({ accountRatio, positionRatio })
      });
      dashboard = mergeMaintenanceView(dashboard, result.data, 9);
      showToast(`${t(language, "savedPositioningLocal")} · ${result.publishFiles.join(" + ")}`, "success", 7000);
    } else {
      localStorage.setItem(POSITIONING_STORAGE_KEY, JSON.stringify({ accountRatio, positionRatio, savedAt }));
      applyPositioning(accountRatio, positionRatio, savedAt);
      showToast(t(language, "savedPositioning"), "success");
    }
    $("#positioningDialog").close();
    render();
  } catch (error) {
    showToast(`${t(language, "saveFailed")}：${maintenanceError(error)}`, "error", 7000);
  } finally {
    button.disabled = false;
  }
}

function resetPositioningMaintenance() {
  try { localStorage.removeItem(POSITIONING_STORAGE_KEY); }
  catch (error) { showToast(`${t(language, "saveFailed")}：${maintenanceError(error)}`, "error"); return; }
  hasBrowserPositioning = false;
  browserNoticeKey = "";
  const index = dashboard.cards.findIndex((item) => item.id === 9);
  dashboard.cards[index] = typeof structuredClone === "function"
    ? structuredClone(publishedPositioningCard)
    : JSON.parse(JSON.stringify(publishedPositioningCard));
  dashboard.dataMode = publishedDataMode;
  $("#positioningDialog").close();
  render();
  showToast(t(language, "resetPositioning"), "success");
}

function buildReport() {
  const data = localizeDashboard(dashboardView(), language);
  const { text: btcChange } = btcChangePresentation(data, language);
  const wmaRatio = data.marketQuality.btc.eligible ? `${data.market.wmaRatio.toFixed(2)}x` : "—";
  const btcPrice = btcPricePresentation(data.market, language);
  const headline = `${data.date} | BTC ${btcPrice.text} [${btcPrice.currency}] ${btcChange} | F&G ${data.market.fng} ${data.heat.label} (${fearGreedNote(data.market, language)}) | 200WMA ${wmaRatio}`;
  const trueMean = trueMarketMeanView(data);
  let trueMeanLine = trueMean ? `True Market Mean ${formatMoney(trueMean.analysis.value, 0)} | ${trueMean.insight} | ${t(language, "trueMarketMeanAsOf", { date: trueMean.asOf })}` : "";
  if (trueMean?.metric.refreshStatus === "failed") trueMeanLine += ` | ${t(language, "trueMarketMeanFailed")}`;
  const cards = data.cards.map((card) => {
    const quality = t(language, card.quality.reason || (card.quality.eligible ? "qualityFresh" : card.quality.state === "stale" ? "qualityStale" : "qualityUnknown"));
    const observation = card.quality.state === "unknown" || !card.quality.asOf ? t(language, "marketTimeUnknown")
      : t(language, "quoteObservedTime", { date: translateText(card.quality.asOf, language) });
    const failure = card.refreshStatus === "failed" ? t(language, "refreshFailed") + "\n" : "";
    return `${STATUS[card.status].emoji} ${String(card.id).padStart(2, "0")} ${card.title} — ${card.headline}\n${quality}\n${observation}\n${failure}${card.facts.join(" · ")}\n→ ${card.detail}\n来源：${card.source?.label || t(language, "sourceMissing")}`;
  }).join("\n\n");
  const comparison = `${t(language, "changes")}\n${dailyChangeLines(data).map(item => `• ${item}`).join("\n")}`;
  const tracking = data.cards.map((card) => `• #: ${String(card.id).padStart(2, "0")} | 信号: ${card.shortName} | 状态: ${STATUS[card.status].emoji} | 变动: ${card.change} | ${t(language, card.quality.eligible ? "qualityFresh" : "qualityPending")}`).join("\n");
  if (language === "en") {
    return `${headline}\n${trueMeanLine}\n\n${cards.replaceAll("来源：", "Source: ")}\n\n${comparison}\n\nSignal tracker:\n${tracking.replaceAll("信号:", "Signal:").replaceAll("状态:", "Status:").replaceAll("变动:", "Change:")}\n\n${data.score}/9 active | ${data.counts.yellow} watch | ${data.counts.red} risk | ${data.counts.off} inactive\n\nRisk alerts:\n${data.risks.map((item) => `• ${item}`).join("\n")}\n\nSummary: ${data.summary}\n\nFor research only; not financial advice.`;
  }
  return `${headline}\n${trueMeanLine}\n\n${cards}\n\n${comparison}\n\n状态跟踪：\n${tracking}\n\n${data.score}/9 ✅ | ${data.counts.yellow} 🟡 | ${data.counts.red} 🔴 | ${data.counts.off} ❌\n\n⚠️ 风险提示：\n${data.risks.map((item) => `• ${item}`).join("\n")}\n\n总结：${data.summary}\n\n仅供研究，不构成投资建议。`;
}

async function copyReport() {
  try {
    const brief = briefingReportVisible()
      ? [t(language, "briefingTitle"), briefingTimestamp(aiBriefing),
        ...Object.entries(aiBriefing.sections).map(([key, value]) => `${t(language, `briefing_${key}`)}\n${value}`)].join("\n\n")
      : "";
    await navigator.clipboard.writeText([brief, buildReport()].filter(Boolean).join("\n\n"));
    showToast(language === "en" ? "Report copied" : "全文已复制", "success");
  } catch {
    showToast(language === "en" ? "Copy failed. Check browser permissions." : "复制失败，请检查浏览器权限", "error");
  }
}

async function saveSnapshot() {
  if (!IS_LOCAL_MAINTENANCE) return;
  try {
    const result = await api("/api/snapshot", { method: "POST" });
    showToast(t(language, "snapshotSaved", { count: result.count }), "success");
  } catch (error) {
    showToast(`${t(language, "saveFailed")}：${maintenanceError(error)}`, "error");
  }
}

async function init() {
  try {
    $("#snapshotButton").hidden = true;
    IS_LOCAL_MAINTENANCE = await detectLocalMaintenance(location, globalThis.fetch, { onCapabilities: value => {
      HAS_LOCAL_REFRESH_PROGRESS = value.maintenance?.refreshProgress === true;
      HAS_AI_BRIEFING = value.maintenance?.briefing === true;
    } });
    dashboard = await api(IS_LOCAL_MAINTENANCE ? "/api/dashboard" : `./dashboard.json?v=${Date.now()}`);
    publishedPositioningCard = cloneValue(dashboard.cards.find((item) => item.id === 9));
    publishedDataMode = dashboard.dataMode;
    if (!IS_LOCAL_MAINTENANCE) {
      try {
        const saved = JSON.parse(localStorage.getItem(POSITIONING_STORAGE_KEY));
        if (saved && !applyPositioning(saved.accountRatio, saved.positionRatio, saved.savedAt)) browserNoticeKey = "browserCacheUnavailable";
      } catch {
        // Preserve unreadable personal data; do not delete it or block the dashboard.
        browserNoticeKey = "browserCacheUnavailable";
      }
    }
    // Show the saved dashboard before the optional ETF history request settles.
    // Keep its original timestamps; only the subsequent refresh reports new checks.
    render();
    if (!IS_LOCAL_MAINTENANCE) void loadPublicBriefing();
    try {
      const etfResult = IS_LOCAL_MAINTENANCE
        ? await api("/api/etf-flows")
        : { dataset: await api(`./etf-flows.json?v=${Date.now()}`) };
      publishedEtfDataset = cloneValue(etfResult.dataset);
      currentEtfDataset = cloneValue(publishedEtfDataset);
    } catch { /* A failed ETF request must not hide the rest of the dashboard. */ }
    if (!IS_LOCAL_MAINTENANCE) {
      composeBrowserEtf();
    }
    render();
    await refreshData({ automatic: true });
  } catch (error) {
    showToast(`${language === "en" ? "Unable to load dashboard" : "无法载入看板"}：${maintenanceError(error)}`, "error", 8000);
  }
}

$("#refreshButton").addEventListener("click", refreshData);
$("#updateBriefingButton").addEventListener("click", updateBriefing);
$("#languageButton").addEventListener("click", () => {
  language = language === "zh" ? "en" : "zh";
  let persisted = true;
  try { localStorage.setItem(LANGUAGE_STORAGE_KEY, language); }
  catch { persisted = false; }
  render();
  showToast(t(language, persisted ? "languageChanged" : "languageSessionOnly"), persisted ? "success" : "warning");
});
$("#snapshotButton").addEventListener("click", saveSnapshot);
$("#copyButton").addEventListener("click", copyReport);
$("#sections").addEventListener("click", (event) => {
  if (event.target.closest("[data-maintain-etf]")) openEtfMaintenance();
  if (event.target.closest("[data-maintain-positioning]")) openPositioningMaintenance();
});
$("#etfForm").addEventListener("submit", saveEtfMaintenance);
$("#etfHistory").addEventListener("click", (event) => {
  const record = event.target.closest("[data-etf-edit-date]");
  if (record) selectEtfRecord(record.dataset.etfEditDate);
});
$("#etfDate").addEventListener("change", () => {
  const date = $("#etfDate").value;
  if (selectEtfRecord(date, { focus: false })) return;
  editingEtfDate = "";
  $("#etfFlow").value = "";
  syncEtfEditorState();
  renderEtfHistory(currentEtfDataset);
});
$("#resetEtf").addEventListener("click", resetEtfMaintenance);
$("#migrateEtf").addEventListener("click", () => migrateEtfLegacy());
$("#skipEtfLegacy").addEventListener("click", () => migrateEtfLegacy({ skip: true }));
$("#closeEtf").addEventListener("click", () => $("#etfDialog").close());
$("#cancelEtf").addEventListener("click", () => $("#etfDialog").close());
$("#etfDialog").addEventListener("click", (event) => {
  if (event.target === $("#etfDialog")) $("#etfDialog").close();
});
$("#positioningForm").addEventListener("submit", savePositioningMaintenance);
$("#maintenanceAccountRatio").addEventListener("input", updateMaintenanceRatio);
$("#maintenancePositionRatio").addEventListener("input", updateMaintenanceRatio);
$("#resetPositioning").addEventListener("click", resetPositioningMaintenance);
$("#closePositioning").addEventListener("click", () => $("#positioningDialog").close());
$("#cancelPositioning").addEventListener("click", () => $("#positioningDialog").close());
$("#positioningDialog").addEventListener("click", (event) => {
  if (event.target === $("#positioningDialog")) $("#positioningDialog").close();
});

init();
