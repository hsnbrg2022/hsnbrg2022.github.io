import { isTradingDay } from "../trading-calendar.js";
import { normalizeEtfRows } from "../etf-core.js";

const ENDPOINT = "https://mcp.cryptoetf.today/mcp";
const SOURCE = { label:"CryptoETF.today",url:"https://cryptoetf.today/en/bitcoin-etf-flows",method:"fund-api" };
const NY_DATE = new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York"});

export function parseSettledEtfDays(payload, now) {
  if (payload?.symbol !== "BTC" || !Array.isArray(payload.days)) throw new Error("ETF fund feed has an unexpected shape");
  const today = NY_DATE.format(now);
  return normalizeEtfRows(payload.days.flatMap(({date,totalUsdM,funds}) => {
    if (isTradingDay(date) !== true || date >= today || !Number.isFinite(totalUsdM) || Math.abs(totalUsdM)>10000
      || !Array.isArray(funds) || funds.length < 10 || funds.some(fund => !/^[A-Z][A-Z0-9]{1,7}$/.test(fund?.ticker)
        || !Number.isFinite(fund.netFlowUsdM))) return [];
    const tickers = new Set(funds.map(fund => fund.ticker));
    if (tickers.size !== funds.length || !["IBIT","FBTC","GBTC"].every(ticker=>tickers.has(ticker))) return [];
    const sum = funds.reduce((value,fund)=>value+fund.netFlowUsdM,0);
    // Each component and the aggregate are rounded to $0.1M.
    if (Math.abs(sum-totalUsdM) > 0.05*(funds.length+1)+1e-8) return [];
    return [{date,flowUsdMillions:totalUsdM}];
  }));
}

export async function loadSettledFundEtf({now = new Date(),fetchImpl = globalThis.fetch} = {}) {
  const response = await fetchImpl(ENDPOINT,{method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
    headers:{"content-type":"application/json",accept:"application/json, text/event-stream"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"get_fund_flows",arguments:{asset:"btc"}}})});
  if (!response.ok) throw new Error(`ETF fund feed HTTP ${response.status}`);
  const text = await response.text();
  const data = text.trim().startsWith("{") ? text : text.split("\n").find(line=>line.startsWith("data: "))?.slice(6);
  const result = JSON.parse(data ?? "null")?.result;
  if (!result || result.isError) throw new Error("ETF fund tool returned no result");
  const payload = result.structuredContent ?? JSON.parse(result.content?.[0]?.text ?? "null");
  const rows = parseSettledEtfDays(payload,now);
  if (!rows.length) throw new Error("ETF fund feed has no fully reported sessions");
  const generatedAt = now.toISOString();
  return {schemaVersion:1,asset:"BTC",unit:"USD_MILLIONS",status:"snapshot",source:SOURCE,
    marketDate:rows.at(-1).date,generatedAt,rows,
    recordOrigins:Object.fromEntries(rows.map(({date})=>[date,{...SOURCE,precisionUsdMillions:0.1,revisedAt:generatedAt}]))};
}
