import { nextTradingDay, isTradingDay, validTradingDate, tradingDaysSince } from "./trading-calendar.js";
import { isSnapshotTime, marketSnapshotReference } from "./briefing-state.js";
import { summarizeEtfFlows } from "./etf-core.js";
import { strategyMnavStatus } from "./mnav-source.js?v=20261201-mnav-provider";

export const MARKET_SNAPSHOT_METRICS = ["btcEtf", "btcPositioning", "strategyMnav", "usdBasketEcb"];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const positive = value => Number.isFinite(value) && value > 0;
const newYork = new Intl.DateTimeFormat("en-CA", {timeZone:"America/New_York"});
const paris = new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Paris"});
const ETF_SOURCES = {
  "www.panewslab.com":"PANews / SoSoValue", "panewslab.com":"PANews / SoSoValue",
  "www.dailymarket.report":"Daily Market Report", "dailymarket.report":"Daily Market Report",
  "cryptoetf.today":"CryptoETF.today", "sosovalue.com":"SoSoValue", "farside.co.uk":"Farside"
};
const ETF_SOURCE_LABELS = new Set(Object.values(ETF_SOURCES));

export function marketSnapshotId(snapshot) {
  return snapshot ? `${snapshot.version}@${snapshot.generatedAt}` : null;
}

function etfReading(row, now) {
  const {tradingDate,flowUsdMillions,disputedDates} = row;
  if (isTradingDay(tradingDate) !== true || tradingDate > newYork.format(now)
    || !Number.isFinite(flowUsdMillions)
    || !Array.isArray(disputedDates) || disputedDates.some(date => !validTradingDate(date) || date === tradingDate)) return null;
  const host = typeof row.source === "string" && URL.canParse(row.source) ? new URL(row.source).hostname : null;
  const source = (host && Object.hasOwn(ETF_SOURCES,host) ? ETF_SOURCES[host] : null)
    ?? (ETF_SOURCE_LABELS.has(row.source) ? row.source : null);
  const result = {tradingDate,flowUsdMillions,source,disputedDates:[...new Set(disputedDates)].sort().slice(-12),scoreEligible:false};
  if (!Object.hasOwn(row, "history")) return result;
  const { history } = row;
  const disputes = new Set(disputedDates);
  if (!Array.isArray(history) || history.length > 1000 || history.some((item, i) =>
    isTradingDay(item?.date) !== true || !Number.isFinite(item?.flowUsdMillions)
    || disputes.has(item.date) || (i > 0 && item.date <= history[i - 1].date))) return null;
  const summary = summarizeEtfFlows(history);
  if (!summary || summary.latest.date !== tradingDate || summary.latest.flowUsdMillions !== flowUsdMillions) return null;
  const { direction, streak, cumulative, gapAfter, calendarUnknown, recent } = summary;
  // Shanghai can already be a day ahead while the New York session is open.
  const nyHour = Number(new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",hourCycle:"h23"}).format(now));
  const cap = new Date(Date.parse(newYork.format(now)+"T12:00:00Z") - (nyHour < 17 ? DAY : 0));
  const missed = tradingDaysSince(tradingDate,cap);
  const carryForward = missed === 1 && row.carryForward === true && row.disclosureState === "pending"
    && row.expectedTradingDayDue === true && !!row.pendingDate && row.pendingDate === nextTradingDay(tradingDate)
    && (row.eligible === true || row.scoreEligible === true);
  return {
    ...result, history: history.map(({date, flowUsdMillions}) => ({date, flowUsdMillions})),
    flowSummary: { direction, streak, cumulativeUsdMillions: Number(cumulative.toFixed(8)), gapAfter, calendarUnknown, recent },
    expectedTradingDayDue: row.expectedTradingDayDue === true,
    disclosureState: ["confirmed","pending","disputed"].includes(row.disclosureState) ? row.disclosureState
      : row.latestConflict === true || disputedDates.some(date => date > tradingDate) ? "disputed"
      : row.expectedTradingDayDue === true ? "pending" : "confirmed",
    pendingDate: validTradingDate(row.pendingDate) && row.pendingDate > tradingDate ? row.pendingDate : null,
    carryForward,
    scoreEligible: row.eligible !== false && row.latestConflict !== true && row.scoreEligible !== false
      && (row.expectedTradingDayDue !== true || carryForward) && row.disclosureState !== "disputed"
      && !disputedDates.some(date => date > tradingDate)
      && (carryForward || (row.carryForward === undefined ? tradingDaysSince(tradingDate,now) <= 2 : missed === 0))
  };
}

const POSITIONING_HISTORY_KEYS = ["24h", "7d", "30d"];
const POSITIONING_HISTORY_MAX_POINTS = 300;

function positioningHistoryWindow(rows, generatedAt, now) {
  if (!Array.isArray(rows) || rows.length > POSITIONING_HISTORY_MAX_POINTS) return [];
  const generatedMs = Date.parse(generatedAt);
  const cutoff = generatedMs - 31 * DAY;
  const maxMs = Math.min(generatedMs, +now);
  const cleaned = [];
  let prevMs = -Infinity;
  for (const item of rows) {
    const observedAt = item?.observedAt;
    if (!isSnapshotTime(observedAt) || observedAt > generatedAt) continue;
    const time = Date.parse(observedAt);
    if (time < cutoff || time > maxMs || time <= prevMs || time % (5 * MINUTE)) continue;
    const { accountRatio, positionRatio } = item;
    if (![accountRatio, positionRatio].every(positive)) continue;
    const bookAccountRatio = positionRatio / accountRatio;
    if (!positive(bookAccountRatio)) continue;
    cleaned.push({ observedAt, accountRatio, positionRatio, bookAccountRatio });
    prevMs = time;
  }
  return cleaned;
}

function positioningHistory(raw, generatedAt, now) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const series = {};
  let hasAny = false;
  for (const key of POSITIONING_HISTORY_KEYS) {
    const rows = positioningHistoryWindow(raw[key], generatedAt, now);
    series[key] = rows;
    if (rows.length) hasAny = true;
  }
  return hasAny ? series : null;
}

function positioningReading(row, now, generatedAt) {
  const {instrument,observedAt,accountRatio,positionRatio} = row;
  const age = +now-Date.parse(observedAt);
  if (instrument !== "BTCUSDT" || !isSnapshotTime(observedAt) || observedAt > generatedAt || age < 0
    || Date.parse(observedAt) % (5*MINUTE) || age > 15*MINUTE || ![accountRatio,positionRatio].every(positive)) return null;
  const bookAccountRatio = positionRatio/accountRatio;
  if (!positive(bookAccountRatio)) return null;
  const history = positioningHistory(row.history, generatedAt, now);
  return {instrument,observedAt,accountRatio,positionRatio,bookAccountRatio,source:"Binance USDⓈ-M",scoreEligible:true,
    ...(history && { history })};
}

function mnavReading(row, now, generatedAt) {
  const {aligned,capital,reference} = row;
  const stockTime = aligned?.mstr?.observedAt, btcTime = aligned?.btc?.observedAt;
  const capitalAsOf = validTradingDate(capital?.asOf) && capital.asOf <= now.toISOString().slice(0,10) ? capital.asOf : null;
  const coverage = capitalAsOf && ["fresh","stale","incomplete"].includes(capital.status) ? capital.status : "incomplete";
  const basis = {asOf:capitalAsOf,status:coverage};
  if (reference?.source === "fuckbtc.com" && Number.isFinite(reference.mnav)) {
    return {aligned:null,
      reference:{source:reference.source,mnav:reference.mnav,
        generatedAt:isSnapshotTime(reference.generatedAt) ? reference.generatedAt : null},
      capital:basis,status:strategyMnavStatus(reference.mnav),scoreEligible:row.scoreEligible === true};
  }
  if (!isSnapshotTime(stockTime) || !isSnapshotTime(btcTime) || stockTime.slice(0,16) !== btcTime.slice(0,16)
    || [stockTime,btcTime].some(at => at > generatedAt) || isTradingDay(aligned.marketAsOf) !== true
    || newYork.format(new Date(stockTime)) !== aligned.marketAsOf || tradingDaysSince(aligned.marketAsOf,now) > 2
    || ![aligned.mstr.priceUsd,aligned.btc.netBtcPerShareUsd,aligned.mnav].every(positive)
    || Math.abs(aligned.mstr.priceUsd/aligned.btc.netBtcPerShareUsd-aligned.mnav) > 0.030000001
    || aligned.methodologyEffectiveDate !== "2026-07-23") return {aligned:null,capital:basis,scoreEligible:false};
  return {aligned:{mnav:aligned.mnav,marketAsOf:aligned.marketAsOf,observedAt: stockTime > btcTime ? stockTime : btcTime,
    methodologyEffectiveDate:aligned.methodologyEffectiveDate,
    mstr:{priceUsd:aligned.mstr.priceUsd,observedAt:stockTime},
    btc:{netBtcPerShareUsd:aligned.btc.netBtcPerShareUsd,observedAt:btcTime}},capital:basis,scoreEligible:false};
}

export function applyStrategySnapshot(card, strategy) {
  if (card.id !== 2 || !strategy?.reference) return card;
  const {reference,capital,status,scoreEligible} = strategy;
  const headline = `${reference.mnav}x · fuckbtc.com`;
  return {...card,headline,status,change:headline,facts:[headline],detail:headline,
    source:{label:"fuckbtc.com",url:"https://fuckbtc.com/"},
    dataAsOf:reference.generatedAt?.slice(0,10) ?? null,
    mnavMode:"provider-reported",mnavScoreEligible:scoreEligible,mnavQuote:{multiple:reference.mnav},mnavObservedAt:null,
    mnavCapital:{asOf:capital.asOf,reason:capital.status === "fresh" ? null : "mnavBasisUnknown"},
    refreshStatus:scoreEligible ? "ok" : "failed"};
}

function basketReading(row, now) {
  const {instrument, asOf, value, reference} = row;
  const today = paris.format(now);
  if (instrument !== "USD-BASKET-ECB" || !validTradingDate(asOf) || !validTradingDate(reference?.asOf)
    || reference.asOf >= asOf || asOf > today || Date.parse(today)-Date.parse(asOf) > 7*DAY
    || ![value,reference.value].every(positive)) return null;
  const changePct = (value/reference.value-1)*100;
  if (!Number.isFinite(changePct)) return null;
  return {instrument,asOf,value,reference:{asOf:reference.asOf,value:reference.value},changePct,
    source:"ECB / Frankfurter",scoreEligible:false};
}

const readings = {btcEtf:etfReading,btcPositioning:positioningReading,strategyMnav:mnavReading,usdBasketEcb:basketReading};

export function marketSnapshotView(input, {allowed = MARKET_SNAPSHOT_METRICS, now = new Date()} = {}) {
  const ref = marketSnapshotReference(input);
  const age = +now-Date.parse(ref?.generatedAt);
  if (!ref || input.schemaVersion !== 1 || !Number.isFinite(age) || age < 0 || age > 20*MINUTE
    || !input.metrics || typeof input.metrics !== "object" || Array.isArray(input.metrics)) return null;
  const metrics = {};
  for (const key of MARKET_SNAPSHOT_METRICS) {
    const row = input.metrics[key];
    if (!allowed.includes(key) || !row || typeof row !== "object" || Array.isArray(row)) continue;
    const value = readings[key](row,now,ref.generatedAt);
    if (value) metrics[key] = value;
  }
  return {schemaVersion:1,...ref,metrics};
}

export async function fetchMarketSnapshot(origin, fetchImpl = globalThis.fetch) {
  if (!origin) return null;
  const url = new URL("/briefing?resource=market-snapshot",origin);
  try {
    const response = await fetchImpl(url,{cache:"no-store", credentials:"omit", redirect:"error", signal:AbortSignal.timeout(4_000)});
    return response.ok ? marketSnapshotView(await response.json()) : null;
  } catch {
    return null;
  }
}
