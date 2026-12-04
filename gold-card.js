import { isTradingDay, validTradingDate } from "./trading-calendar.js";

export const GOLD_SOURCE = "gold-api.com/XAU/USD";
const DAY = 86_400_000;
const MINUTE = 60_000;
const previous = (date, days) => new Date(Date.parse(date) - days * DAY).toISOString().slice(0, 10);
const pct = (start, end) => (end / start - 1) * 100;
const positive = value => Number.isFinite(value) && value > 0;
const boundedChange = value => Number.isFinite(value) && Math.abs(value) < 100 ? value : null;

// The collector must supply actual UTC day-end spot closes, in sequence.
export function goldAnalysis(report, quote, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const items = report?.schemaVersion === 1 && report.source === GOLD_SOURCE && Array.isArray(report.closes)
    ? report.closes : [];
  const closes = items.length > 0 && items.length <= 6 && items.every((item, index) => {
    const {date, price} = item ?? {};
    return validTradingDate(date) && date >= previous(today, 15) && date < today && ![0, 6].includes(new Date(date).getUTCDay()) && positive(price)
    && (!index || items[index - 1].date < date);
  }) ? items : [];
  const latest = closes.at(-1);
  const delay = latest ? (Date.parse(today) - Date.parse(latest.date)) / DAY : Infinity;
  const current = delay <= 4 && Array.from({ length: delay - 1 }, (_, i) => previous(today, i + 1))
    .every(date => isTradingDay(date) === false);
  const complete = current && closes.length === 6 && Array.from(
    { length: (Date.parse(latest.date) - Date.parse(closes[0].date)) / DAY }, (_, i) => previous(latest.date, i)
  ).every(date => isTradingDay(date) === false || closes.some(close => close.date === date));
  const observedAt = Date.parse(quote?.asOf);
  const price = quote?.instrument === "XAU-USD-SPOT" && positive(quote.price) && Number.isFinite(observedAt)
    && observedAt <= +now + MINUTE ? quote.price : null;
  const live = price !== null && +now - observedAt <= 15 * MINUTE;
  const sinceClose = live && current && observedAt >= Date.parse(latest.date) + DAY
    ? { value: pct(latest.price, price), date: latest.date } : null;

  function period(start) {
    if (!start || !current) return null;
    const from = start.date;
    const to = latest.date;
    const gold = pct(start.price, latest.price);
    const evidence = (Array.isArray(report.evidence) ? report.evidence : []).find(row => row?.from === from && row?.to === to);
    const eur = boundedChange(evidence?.eur);
    const jpy = boundedChange(evidence?.jpy);
    const usd = boundedChange(evidence?.usd);
    const realBp = Number.isFinite(evidence?.realBp) && Math.abs(evidence.realBp) < 1000 ? evidence.realBp : null;
    const equity = boundedChange(evidence?.equity);
    const vix = Number.isFinite(evidence?.vix) && Math.abs(evidence.vix) < 100 ? evidence.vix : null;
    const dollarComplete = [eur, jpy, usd].every(value => value !== null);
    const dollarSupport = dollarComplete && gold >= 0.2 && usd <= -0.15;
    const dollarPressure = dollarComplete && gold <= -0.2 && usd >= 0.15;
    const currencyLed = Math.max(Math.abs(eur), Math.abs(jpy)) < 0.2;
    const ratesSupport = realBp !== null && gold >= 0.2 && realBp <= -3;
    const ratesPressure = realBp !== null && gold <= -0.2 && realBp >= 3;
    const riskComplete = [eur, jpy, equity, vix].every(value => value !== null);
    const riskSupport = riskComplete && Math.min(gold, eur, jpy) >= 0.2 && equity <= -0.5 && vix >= 1;
    const strongRisk = riskSupport && usd !== null && usd > -0.15 && realBp !== null && realBp > -3;
    return { from, to, gold, eur, jpy, usd, realBp, equity, vix,
      dollar: dollarComplete ? dollarSupport ? currencyLed ? "currencyLed" : "support" : dollarPressure ? currencyLed ? "currencyLedDown" : "dollarPressure" : "mixed" : "pending",
      rates: realBp === null ? "pending" : ratesSupport ? "support" : ratesPressure ? "ratesPressure" : "mixed",
      risk: riskComplete ? strongRisk ? "strong" : riskSupport ? "support" : "mixed" : "pending"
    };
  }
  return { price, live, asOf: price === null ? null : quote.asOf, sinceClose, close: current ? latest : null,
    week: complete ? period(closes[0]) : null,
    day: closes.length >= 2 && Array.from(
      { length: (Date.parse(latest.date) - Date.parse(closes.at(-2).date)) / DAY - 1 },
      (_, i) => previous(latest.date, i + 1)
    ).every(date => isTradingDay(date) === false) ? period(closes.at(-2)) : null };
}

const copy = {
  zh: {
    pending: "待确认", spot: "XAU/USD 现货", closed: "XAU/USD 最近已确认日终", old: "最近报价", daily: "较上个日终", weekly: "近 5 个交易日",
    evidence: "查看依据", oneDay: "最近 1 个已完成交易日", dollar: "美元影响", rates: "实际利率影响",
    risk: "避险需求", fx: "ECB 美元篮子（近似）", eur: "欧元金价", jpy: "日元金价", ust: "美国 10 年期实际利率",
    spx: "标普 500", vix: "VIX", points: "点", bps: "基点", mixed: "方向未形成一致证据",
    currencyLed: "金价变化主要与美元走弱一致", dollarSupport: "美元走弱与黄金上涨方向一致",
    currencyLedDown: "金价变化主要与美元走强一致", dollarPressure: "美元走强与黄金回落方向一致", ratesPressure: "实际利率上升与黄金回落方向一致",
    ratesSupport: "实际利率下降为金价提供支撑", riskSupport: "有避险升温迹象", strong: "避险信号较强",
    noSignal: "本期三项未形成一致信号", incomplete: "交叉验证数据未齐",
    method: "金价用 Gold API 的 UTC 日终收盘。欧元和日元金价按同日 ECB 参考汇率换算。"
  },
  en: {
    pending: "Pending", spot: "XAU/USD spot", closed: "XAU/USD last confirmed close", old: "Last quote", daily: "Since last daily close", weekly: "Last 5 trading days",
    evidence: "View evidence", oneDay: "Last completed trading day", dollar: "US dollar", rates: "Real yields",
    risk: "Haven demand", fx: "ECB dollar basket (proxy)", eur: "Gold in EUR", jpy: "Gold in JPY", ust: "10-year US real yield",
    spx: "S&P 500", vix: "VIX", points: "pts", bps: "bp", mixed: "No consistent signal",
    currencyLed: "Gold's move is consistent with a weaker dollar", dollarSupport: "A weaker dollar supports gold",
    currencyLedDown: "Gold’s move is consistent with a stronger dollar", dollarPressure: "A stronger dollar is consistent with lower gold", ratesPressure: "Higher real yields are consistent with lower gold",
    ratesSupport: "Lower real yields support gold", riskSupport: "Signs of rising haven demand", strong: "Stronger evidence of haven demand",
    noSignal: "No consistent signal across the three checks", incomplete: "Evidence is incomplete",
    method: "Gold API UTC closes. EUR and JPY gold are converted using same-date ECB reference rates."
  }
};

export function goldCardView(report, quote, language, now) {
  const labels = copy[language] ?? copy.zh;
  const reading = goldAnalysis(report, quote, now);
  const format = (value, unit = "%") => value === null || value === undefined ? labels.pending
    : `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}${unit === "%" ? unit : " " + unit}`;
  const week = reading.week;
  const driverText = [
    week?.dollar === "support" ? labels.dollarSupport : ["currencyLed", "currencyLedDown", "dollarPressure"].includes(week?.dollar) ? labels[week.dollar] : "",
    week?.rates === "support" ? labels.ratesSupport : week?.rates === "ratesPressure" ? labels.ratesPressure : "",
    week?.risk === "strong" ? labels.strong : week?.risk === "support" ? labels.riskSupport : ""
  ].filter(Boolean);
  if (!week || [week.dollar, week.rates, week.risk].includes("pending")) driverText.push(labels.incomplete);
  const evidence = period => [
    [labels.dollar, labels[period?.dollar === "support" ? "dollarSupport" : period?.dollar ?? "pending"],
      `${labels.fx} ${format(period?.usd)} · ${labels.eur} ${format(period?.eur)} · ${labels.jpy} ${format(period?.jpy)}`],
    [labels.rates, labels[period?.rates === "support" ? "ratesSupport" : period?.rates ?? "pending"],
      `${labels.ust} ${format(period?.realBp, labels.bps)}`],
    [labels.risk, labels[period?.risk === "support" ? "riskSupport" : period?.risk ?? "pending"],
      `${labels.spx} ${format(period?.equity)} · ${labels.vix} ${format(period?.vix, labels.points)}`]
  ];
  return { labels, reading, summary: driverText.join(" · ") || labels.noSignal, evidence, format };
}
