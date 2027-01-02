import { initAiGuardUi, postExplicitAi, refreshBudgetBadge } from "./ai-auth.js?v=20270102-aiguard1"

const BASE = window.__ASHARE_API_BASE__ || "https://43.156.93.132"
const $ = id => document.getElementById(id)
const esc = s => String(s ?? "缺失-未核验").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";")
const cleanZero = n => (Number.isFinite(n) && Math.abs(n) < 0.005) ? 0 : n
const fmt = (n, suf = "", dec = 2) => Number.isFinite(n) ? cleanZero(n).toFixed(dec) + suf : "缺失-未核验"
const signed = (n, suf = "", dec = 2) => {
  if (!Number.isFinite(n)) return "缺失-未核验"
  const v = cleanZero(n)
  return (v > 0 ? "+" : "") + v.toFixed(dec) + suf
}
const signCls = n => (!Number.isFinite(n) || Math.abs(n) < 0.005) ? "flat" : n > 0 ? "up" : "down"

export function fmtWan(wan, withSign = true) {
  if (!Number.isFinite(wan)) return "暂无数据"
  const v = cleanZero(wan)
  const s = withSign && v > 0 ? "+" : ""
  if (Math.abs(v) >= 10000) return s + (v / 10000).toFixed(2) + " 亿"
  return s + v.toFixed(0) + " 万"
}

export function validateQuery(raw) {
  const q = String(raw || "").trim()
  if (!q) return { ok: false, msg: "请输入 6 位股票代码或完整简称" }
  if (/^\d+$/.test(q) && q.length !== 6) return { ok: false, msg: "股票代码须为 6 位数字" }
  if (q.length > 24) return { ok: false, msg: "输入过长，请输入 6 位代码或简称" }
  return { ok: true, value: q }
}

function fmtWeightPct(w) {
  const pct = Number(w || 0) * 100
  return Math.abs(pct - Math.round(pct)) < 0.05 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`
}

export function formatFusionWeights(fusion) {
  const w = fusion?.weights || {}
  const items = []
  if (w.vps > 0) items.push(`VPS ${fmtWeightPct(w.vps)}`)
  if (w.mainFlow > 0) items.push(`主力 ${fmtWeightPct(w.mainFlow)}`)
  if (w.sector > 0) items.push(`行业 ${fmtWeightPct(w.sector)}`)
  if (!items.length) return ""
  const missing = []
  if (!(w.mainFlow > 0)) missing.push("主力")
  if (!(w.sector > 0)) missing.push("行业")
  if (!(w.vps > 0)) missing.push("VPS")
  const suffix = (fusion?.reweighted && missing.length) ? `（${missing.join("/")}缺失已重权）` : ""
  return items.join(" + ") + suffix
}

export function buildOverallWeightTip(s) {
  const o = s.overall || {}
  const w = o.weights || {}
  const contrib = o.contrib || {}
  const cz = s.cangzhangbi || {}
  const f = s.flow || {}
  const fusionStr = f.fusion ? formatFusionWeights(f.fusion) : ""
  const capLabel = fusionStr
    ? `资金面（${fusionStr}）`
    : "资金面（多周期主力+行业共振）"
  return [
    "综合评分权重说明（一期实装 3 维度，满分 100）",
    `• 基本面（五维评分卡）：${((w.fundamental || 0) * 100).toFixed(1)}%  →  ${s.fundamental?.totalScore ?? 0} × ${((w.fundamental || 0) * 100).toFixed(1)}% = ${contrib.fundamental ?? 0} 分`,
    `• ${capLabel}：${((w.capital || 0) * 100).toFixed(1)}%  →  ${f.valid ? `${f.score} × ${((w.capital || 0) * 100).toFixed(1)}% = ${contrib.capital ?? 0} 分` : "资金历史待补采，权重动态重分配"}`,
    `• 仓账比（聪明钱筹码集中度）：${((w.cangzhangbi || 0) * 100).toFixed(1)}%  →  ${cz.valid ? `${cz.score} × ${((w.cangzhangbi || 0) * 100).toFixed(1)}% = ${contrib.cangzhangbi ?? 0} 分` : "缺省/新股期不计分，权重已按比例重分配至有效维度"}`,
    "• 比价面（2.4 二期待定）：0%（预留二期权重 15%）",
    "• 五问六有（2.5 二期待定）：0%（预留二期权重 15%）",
    "------------------------------------",
    "二期完整目标权重：基本面 35% + 资金面 20% + 仓账比 15% + 比价面 15% + 五问六有 15%",
    "评级标准：≥80 优选 · 65–79.9 关注 · 50–64.9 中性 · <50 偏弱",
  ].join("\n")
}

export function renderCzbSvg(series) {
  if (!series || series.length < 2) {
    return `<div style="padding:20px;text-align:center;color:var(--faint);font-size:12px">暂无连续多期股东户数曲线数据</div>`
  }
  const W = 540, H = 195, padL = 46, padR = 48, padT = 22, padB = 30
  const plotW = W - padL - padR, plotH = H - padT - padB
  const maxH = Math.max(...series.map(d => d.holders)) * 1.15 || 1
  const finiteAmts = series.map(d => d.avgAmtWan).filter(Number.isFinite)
  const hasAmtLine = finiteAmts.length >= 2
  const minA = hasAmtLine ? Math.min(...finiteAmts) * 0.85 : 0
  const maxA = hasAmtLine ? (Math.max(...finiteAmts) * 1.12 || 1) : 1
  const spanA = Math.max(0.1, maxA - minA)
  const stepX = plotW / series.length

  const bars = series.map((d, i) => {
    const bw = Math.min(34, stepX * 0.48)
    const cx = padL + stepX * (i + 0.5)
    const bh = Math.max(4, (d.holders / maxH) * plotH)
    const y = padT + plotH - bh
    const fill = d.ratio < 0 ? "#58d5a066" : d.ratio > 0 ? "#ff778555" : "#7aa7ff55"
    const stroke = d.ratio < 0 ? "#58d5a0" : d.ratio > 0 ? "#ff7785" : "#7aa7ff"
    const amtTxt = Number.isFinite(d.avgAmtWan)
      ? `${d.avgAmtWan} 万元${d.estimated ? "（当前市值估算）" : ""}`
      : "缺失（补源无历史实值）"
    const srTxt = Number.isFinite(d.avgSharesRatio) ? signed(d.avgSharesRatio, "%") : "缺失（补源无历史实值）"
    const tip = `${d.date}\n股东户数：${d.holders.toLocaleString()} 户（环比 ${signed(d.ratio, "%")}）\n户均持股金额：${amtTxt}\n去价户均流通股增速：${srTxt}`
    return `<g data-tip="${esc(tip)}" style="cursor:help">
      <rect x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1"/>
      <text x="${cx.toFixed(1)}" y="${(H - 10).toFixed(1)}" text-anchor="middle" fill="#8b94a8" font-size="10.5">${esc(d.date.slice(2))}</text>
    </g>`
  }).join("")

  const pts = hasAmtLine ? series.map((d, i) => Number.isFinite(d.avgAmtWan) ? ({
    cx: padL + stepX * (i + 0.5),
    cy: padT + plotH - ((d.avgAmtWan - minA) / spanA) * plotH,
    d,
  }) : null).filter(Boolean) : []
  const poly = pts.map(p => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(" ")
  const dots = pts.map(p => `
    <circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="4.2" fill="#eac17a" stroke="#10131b" stroke-width="1.5"/>
    <text x="${p.cx.toFixed(1)}" y="${(p.cy - 8).toFixed(1)}" text-anchor="middle" fill="#f6d594" font-size="10.5" font-weight="600">${p.d.avgAmtWan}万</text>
  `).join("")

  return `<svg viewBox="0 0 ${W} ${H}" aria-label="股东户数与户均持股金额双轴趋势图">
    <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#ffffff1a"/>
    <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="#ffffff0c" stroke-dasharray="3 3"/>
    <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" fill="#7d8597" font-size="10">${(maxH / 10000).toFixed(1)}万户</text>
    <text x="${padL - 6}" y="${padT + plotH}" text-anchor="end" fill="#7d8597" font-size="10">0</text>
    ${hasAmtLine ? `
      <text x="${W - padR + 6}" y="${padT + 4}" text-anchor="start" fill="#eac17a" font-size="10">${maxA.toFixed(0)}万</text>
      <text x="${W - padR + 6}" y="${padT + plotH}" text-anchor="start" fill="#eac17a" font-size="10">${minA.toFixed(0)}万</text>
    ` : `<text x="${W - padR}" y="${padT + 10}" text-anchor="end" fill="#8b94a8" font-size="10">补源无历史户均金额实值</text>`}
    ${bars}
    ${hasAmtLine ? `<polyline fill="none" stroke="#eac17a" stroke-width="2.2" points="${poly}"/>${dots}` : ""}
  </svg>`
}

const FLOW_DEF_TIP = [
  "2.2 资金面口径说明（V4.1 双引擎融合）",
  "• 东方财富定义：主力净流入 ≡ 超大单净流入 + 大单净流入（中单 4–20万 / 小单 <4万）",
  "• 盘口恒等式：超大单 + 大单 + 中单 + 小单 ≈ 0（四档相加会互相抵消为残差）",
  "• 降级补源：东财多日资金流断链时由 Tushare Pro moneyflow 补齐（中单 5–20万 / 小单 <5万），已归档东财收盘日优先不被覆盖。",
  "• V4.1 融合公式：资金面子分 = 50% 量价强度(VPS) + 30% 多周期主力净流入 + 20% 主行业5日共振（任一缺项按有效权重动态重分配）。",
].join("\n")

const VPS_TIP = [
  "量价强度（VPS · Volume-Price Strength，0–100）反拆单独立引擎",
  "• 完全不依赖按金额切分的大小单阈值，天然免疫机构 TWAP/VWAP 算法拆单与高低价股失真",
  "• CMF 收盘承接（35 分）：60% 20日 + 40% 5日资金流向强度（衡量收盘价在日内振幅中的真实承接）",
  "• 涨跌量比 UDVR（25 分）：近 20 已收盘交易日上涨日均成交额 / 下跌日均成交额（对数映射）",
  "• 量能激活 V-Boost（20 分）：分状态评估 5日/20日量比（缩量锁仓不误杀，放量滞涨自动压分警示）",
  "• OBV 与 MA20 趋势（20 分）：成交额加权 OBV 偏离度（12）+ 股价相对 20 日均线位置（8）",
  "• 严格剔除未收盘日（<15:00 CST）半天 K 线；一字涨跌停自带零除保护。",
].join("\n")

function vpsSourceLabel(src) {
  const s = String(src || "")
  if (s.startsWith("tushare")) return "Tushare 前复权"
  if (s.startsWith("tencent")) return "腾讯前复权"
  if (s.startsWith("sina")) return "新浪日K"
  return "多源前复权"
}

export function renderVpsCard(v, fusion, quadrant) {
  if (!v || !v.valid) {
    return `<div class="vps-box vps-empty">
      <span><b>量价强度（VPS · 反拆单引擎）：</b>${esc(v?.reason || "待收盘同步后自动计算")}</span>
    </div>`
  }
  const sub = v.subScores || {}
  const m = v.metrics || {}
  const rt = v.intraday || null
  const gCls = v.score >= 68 ? "ok" : v.score >= 55 ? "blue" : v.score >= 42 ? "mid" : "high"
  const factors = [
    ["CMF 收盘承接", sub.cmf ?? 0, 35],
    ["涨跌量比 UDVR", sub.udvr ?? 0, 25],
    ["量能激活 V-Boost", sub.boost ?? 0, 20],
    ["OBV / MA20 趋势", sub.trend ?? 0, 20],
  ]
  const fusionStr = formatFusionWeights(fusion)
  const fusionTxt = fusionStr ? `资金面融合：${fusionStr}` : ""
  return `
    <div class="vps-box">
      <div class="vps-head">
        <div class="vps-title">
          <span>量价强度（VPS · 反拆单独立引擎）</span>
          <span class="ver-pill ${gCls}">${esc(v.grade)} · ${Number(v.score).toFixed(1)} / 100</span>
          <i class="tip-icon" tabindex="0" data-tip="${esc(VPS_TIP)}">?</i>
        </div>
        <div class="vps-meta">
          <span class="chip">${esc(vpsSourceLabel(v.source))}</span>
          <span class="chip">收盘窗口截至 ${esc(v.lastClosedDate || "—")}</span>
          ${rt && Number.isFinite(rt.outerRatio) ? `<span class="chip blue" data-tip="腾讯盘中实时盘口参考（外盘主动买 / 内外盘总和），不混入近20日已收盘量价窗口">盘中外盘买比 <b>${fmt(rt.outerRatio, "%", 1)}</b>${Number.isFinite(rt.volRatio) ? ` · 量比 ${fmt(rt.volRatio, "", 2)}` : ""}</span>` : ""}
        </div>
      </div>
      <div class="vps-factors">
        ${factors.map(([nm, val, mx]) => {
          const r = val / mx
          const bCls = r >= 0.68 ? "" : r >= 0.45 ? "mid" : "low"
          return `<div class="vps-f-item">
            <div class="vps-f-top"><span>${nm}</span><b>${Number(val).toFixed(1)} / ${mx}</b></div>
            <div class="sc-bar ${bCls}"><i style="width:${Math.max(0, Math.min(100, 100 * val / mx)).toFixed(0)}%"></i></div>
          </div>`
        }).join("")}
      </div>
      <div class="vps-metrics">
        <span>CMF20 <b class="${signCls(m.cmf20)}">${signed(m.cmf20, "", 3)}</b></span>
        <span>CMF5 <b class="${signCls(m.cmf5)}">${signed(m.cmf5, "", 3)}</b></span>
        <span>涨跌量比 <b class="${m.udvr >= 1.15 ? "up" : m.udvr <= 0.85 ? "down" : "flat"}">${fmt(m.udvr, "x", 2)}</b></span>
        <span>5/20量比 <b>${fmt(m.vr5_20, "x", 2)}</b></span>
        <span>5日涨跌 <b class="${signCls(m.ret5)}">${signed(m.ret5, "%", 2)}</b></span>
        <span>偏离MA20 <b class="${signCls(m.pxVsMa20)}">${signed(m.pxVsMa20, "%", 2)}</b></span>
        ${fusionTxt ? `<span class="vps-fusion-note">${esc(fusionTxt)}</span>` : ""}
      </div>
      ${v.stagnationWarn ? `<div class="warn-note" style="margin-top:8px;padding:7px 11px;font-size:12px">⚠ 触发放量滞涨保护：近 5 日放量明显但涨幅受阻且收盘承接偏弱（CMF5 &lt; 0），警惕冲高派发。</div>` : ""}
      ${quadrant && (quadrant.code === "stealth_accum" || quadrant.code === "fake_inflow") ? `<div class="vps-diag-note ${esc(quadrant.severity)}"><b>四象限交叉提示 · ${esc(quadrant.label)}：</b>${esc(quadrant.detail)}</div>` : ""}
    </div>`
}

const CZB_TIP = [
  "2.6 仓账比（聪明钱筹码集中度）算法说明",
  "数据源：东方财富 F10 股东户数 RPT_F10_EH_HOLDERNUM（季报 + 互动平台旬度披露）",
  "• 户数缩减动量（35 分）：最新环比降幅 + 近 3 期累计降幅",
  "• 去价户均增持（30 分）：户均流通股数增速（剔除涨价虚胖）+ 户均金额增幅",
  "• 连续集中趋势（20 分）：连续户数下降期数（连降 4 期满分）",
  "• 机构控盘底座（15 分）：前十大流通股东占比 + 户均金额档位",
  "防陷阱保护：新股上期户数<500或变动>300%自动不计分；基本面<50分时防弱势阴跌被动集中，封顶65分。",
].join("\n")

const GATE_NAMES = ["估值保护", "盈利确定性", "现金流质量", "护城河", "成长可见性", "非对称结构"]
const GATE_RULES = [
  "正 PE ≤15 或五年分位 ≤30%，PE ≤20 可得 10 分。",
  "五年 ROE 均值 ≥15%，标准差 ≤5；负债率 <70%、扣非占比 ≥80%。",
  "经营现金流/归母净利均值 ≥1，近三年 FCF 均正，应收增速未连三年超营收。",
  "DeepSeek 基于东财 F10 核验品牌、成本、网络或特许壁垒。",
  "营收、归母净利、机构预期增速 ≥7% 或行业未衰退，至少满足两项。",
  "评估下行风险与上行空间的非对称赔率，不另计分但为正式组合硬门槛。",
]
const FIELD_LABELS = {
  peTtm: "PE (TTM)", pePct5y: "五年分位 %", industryAvgPe: "同行正 PE 均值",
  roeMean5y: "五年 ROE 均值 %", roeStd5y: "ROE 标准差", debt: "资产负债率 %", regular: "扣非占比 %",
  ocfToNpMean: "经营现金流/净利", fcfByYear: "自由现金流(亿)", arOverRev3y: "应收连3年超营收",
  description: "壁垒依据", revCagr: "营收复合增长 %", npCagr: "归母净利复合增长 %",
  consensusNpCagr2627: "一致预期增速 %", downside: "下行风险", upside: "上行空间",
}

export function renderStockMarkup(s, stockFlowDays = "5") {
  const o = s.overall
  const c1 = s.fundamental
  const f = s.flow || { valid: false, periods: {}, daily: [], historyDays: 0 }
  const cz = s.cangzhangbi || { valid: false, status: "missing", statusLabel: "暂无有效历史户数", series: [] }
  const ind = s.primaryIndustry || { id: "", name: "缺失", periods: {} }
  const ind5 = ind.periods?.["5"]?.netYi
  const concepts = s.concepts || []
  const removedPseudo = s.removedPseudo || []
  const removedCount = s.removedPseudoCount ?? removedPseudo.length

  const activeDay = stockFlowDays
  const fp = f.periods?.[activeDay] || null
  const circ = 2 * Math.PI * 42
  const dash = ((o.total || 0) / 100) * circ
  const ringColor = o.total >= 80 ? "#79dfbf" : o.total >= 65 ? "#7aa7ff" : o.total >= 50 ? "#eac17a" : "#ff7785"

  const gateBadge = g => g.pass === true ? ["ok", "通过"] : g.pass === false ? ["high", "未过"] : ["mid", g.evidenceStatus === "insufficient_evidence" ? "证据不足" : "待核验"]
  const dsComment = c1.deepSeekComment && c1.deepSeekComment !== "缺失-未核验" ? c1.deepSeekComment : null
  const hasQuote = c1.buffettQuote && c1.buffettQuote !== "缺失-未核验" && c1.buffettQuote !== dsComment

  const flowBody = fp ? (() => {
    const retailNet = fp.mid + fp.small
    const mainAbs = Math.abs(fp.main)
    const retailAbs = Math.abs(retailNet)
    const mainShare = mainAbs + retailAbs > 0 ? Math.max(12, Math.min(88, 50 + (fp.main / (mainAbs + retailAbs + 0.01)) * 45)) : 50
    const residual = fp.super + fp.big + fp.mid + fp.small
    const residualTxt = Math.abs(residual) <= 1 ? `四档对倒校验：${residual.toFixed(1)} 万 ≈ 0` : `四档汇总残差（中性盘/集合竞价差）：${residual.toFixed(1)} 万（不作主口径）`
    const maxAbsDaily = Math.max(100, ...(f.daily || []).map(x => Math.abs(x.main)))
    const winN = parseInt(activeDay, 10)
    const winDaily = (f.daily || []).slice(-winN)
    let srcMode = fp.sourceMode
    let tsDays = fp.tushareDays
    let emDays = fp.eastmoneyDays
    if (!srcMode) {
      tsDays = winDaily.filter(d => d.flowSource === "tushare_mf_5w").length
      emDays = winDaily.length - tsDays
      srcMode = tsDays === 0 ? "eastmoney" : (emDays === 0 ? "tushare_mf_5w" : "mixed")
    }
    const midThreshold = srcMode === "tushare_mf_5w"
      ? "5–20万 (TS)"
      : srcMode === "mixed"
        ? "混合 4–20万 / 5–20万"
        : "4–20万"
    const smallThreshold = srcMode === "tushare_mf_5w"
      ? "<5万 (TS)"
      : srcMode === "mixed"
        ? "混合 <4万 / <5万"
        : "<4万"
    const mixedBanner = srcMode === "mixed"
      ? `<div class="warn-note" style="margin-top:10px;padding:7px 11px;font-size:12px">⚠ 当前 ${activeDay} 日窗口为混合数据源（东方财富 ${emDays ?? "?"} 日 + Tushare 补源 ${tsDays ?? "?"} 日）：东财小单 &lt;4万 / 中单 4–20万，Tushare 小单 &lt;5万 / 中单 5–20万；逐日柱体悬浮提示已标注对应来源。</div>`
      : srcMode === "tushare_mf_5w"
        ? `<div class="warn-note" style="margin-top:10px;padding:7px 11px;font-size:12px">ℹ 当前 ${activeDay} 日窗口全部来自 Tushare Pro moneyflow 补源（中单 5–20万、小单 &lt;5万）。</div>`
        : ""
    return `
      <div class="flow-grid-5">
        <div class="flow-card main-card" data-tip="${esc(FLOW_DEF_TIP)}">
          <div class="fc-k"><span>主力净流入（汇总主指标）</span><span style="color:var(--mint)">超大单+大单</span></div>
          <div class="fc-v ${signCls(fp.main)}">${fmtWan(fp.main)}</div>
          <div class="fc-sub"><span>区间日均净占比 ${signed(fp.mainPct, "%")}</span><span>流入 ${fp.inflowDays}/${activeDay} 日</span></div>
        </div>
        <div class="flow-card">
          <div class="fc-k"><span>超大单净流入</span><span style="color:var(--faint)">≥100万/50万股</span></div>
          <div class="fc-v ${signCls(fp.super)}">${fmtWan(fp.super)}</div>
          <div class="fc-sub"><span>净占比 ${signed(fp.superPct, "%")}</span><span>机构/大资金</span></div>
        </div>
        <div class="flow-card">
          <div class="fc-k"><span>大单净流入</span><span style="color:var(--faint)">20–100万</span></div>
          <div class="fc-v ${signCls(fp.big)}">${fmtWan(fp.big)}</div>
          <div class="fc-sub"><span>净占比 ${signed(fp.bigPct, "%")}</span><span>主力构成项</span></div>
        </div>
        <div class="flow-card">
          <div class="fc-k"><span>中单净流入</span><span style="color:var(--faint)">${esc(midThreshold)}</span></div>
          <div class="fc-v ${signCls(fp.mid)}">${fmtWan(fp.mid)}</div>
          <div class="fc-sub"><span>净占比 ${signed(fp.midPct, "%")}</span><span>中户资金</span></div>
        </div>
        <div class="flow-card">
          <div class="fc-k"><span>小单净流入</span><span style="color:var(--faint)">${esc(smallThreshold)}</span></div>
          <div class="fc-v ${signCls(fp.small)}">${fmtWan(fp.small)}</div>
          <div class="fc-sub"><span>净占比 ${signed(fp.smallPct, "%")}</span><span>散户资金</span></div>
        </div>
      </div>
      ${mixedBanner}
      <div class="battle-strip">
        <div class="battle-labels">
          <span><b>主力资金（超大单+大单）：</b><span class="${signCls(fp.main)}">${fmtWan(fp.main)}</span></span>
          <span style="color:var(--faint)">${esc(residualTxt)}</span>
          <span><b>中小散户（中单+小单）：</b><span class="${signCls(retailNet)}">${fmtWan(retailNet)}</span></span>
        </div>
        <div class="battle-bar">
          <div class="b-main" style="width:${mainShare.toFixed(1)}%"></div>
          <div class="b-retail" style="width:${(100 - mainShare).toFixed(1)}%"></div>
        </div>
      </div>
      ${(f.daily || []).length ? `
        <div class="daily-chart-box">
          <div class="chart-head">
            <span><b>已归档近 ${f.daily.length} 个交易日逐日主力净流入</b>（浅绿底色为当前选中 ${activeDay} 日统计窗口，悬浮柱体看当日五档）</span>
            <span>单位：万元 · 红柱净流入 / 绿柱净流出</span>
          </div>
          <div class="bar-chart" style="grid-template-columns:repeat(${Math.max(1, f.daily.length)},minmax(0,1fr))">
            ${f.daily.map((d, idx) => {
              const inWin = idx >= f.daily.length - winN
              const h = Math.max(4, Math.round(Math.abs(d.main) / maxAbsDaily * 44))
              const chgLabel = Number.isFinite(d.chg) ? `涨跌 ${signed(d.chg, "%")}` : "涨跌 缺失"
              const srcTxt = d.flowSource === "tushare_mf_5w" ? "Tushare 补源（小单<5万）" : "东方财富（小单<4万）"
              const dTip = [
                `${d.date}（${chgLabel}）`,
                `来源：${srcTxt}`,
                `主力净流入：${fmtWan(d.main)}（${signed(d.mainPct, "%")}）`,
                `超大单：${fmtWan(d.super)}  |  大单：${fmtWan(d.big)}`,
                `中单：${fmtWan(d.mid)}  |  小单：${fmtWan(d.small)}`,
              ].join("\n")
              return `<div class="bc-col${inWin ? " in-window" : ""}" data-tip="${esc(dTip)}">
                <div class="bc-half-pos">${d.main >= 0 ? `<div class="bc-bar pos" style="height:${h}px"></div>` : ""}</div>
                <div class="bc-half-neg">${d.main < 0 ? `<div class="bc-bar neg" style="height:${h}px"></div>` : ""}</div>
                <span class="bc-date">${idx % 2 === 1 || idx === f.daily.length - 1 ? esc(d.date.slice(5)) : ""}</span>
              </div>`
            }).join("")}
          </div>
        </div>` : ""}`
  })() : `<div class="empty-box" style="margin-top:14px">当前 ${activeDay} 日周期资金历史正在补采中（已归档连续 ${f.historyDays || 0} 个交易日；每个交易日 15:50 自动追加归档）。请切换「当日」查看或点击上方「刷新分析」。</div>`

  const bannerNotice = !s.analyzed
    ? `<div class="warn-note" style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <span>当前展示基础量化快照（尚未纳入分析历史 Top 100）。点击右侧按钮执行免费完整量化分析（实时五档资金、F10题材板块与仓账比，不消耗 AI 额度）。</span>
        <button type="button" class="hero-btn secondary" id="triggerFullAnalyzeBtn">执行免费完整分析</button>
      </div>`
    : (s.reviewDelayed
      ? `<div class="warn-note" style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <span>${esc(s.reviewSkipMessage || "最近一次 AI 核验未完成。")}${s.reviewedAt ? " 已保留有效历史核验结果。" : " 当前展示完整免费定量数据。"}</span>
          <button type="button" class="hero-btn secondary" id="retryAiReviewBtn">执行 AI 核验</button>
        </div>`
      : "")

  return bannerNotice + `
    <!-- ===== 2.1 基本信息 + 总体评分 + ≤100字分析逻辑 ===== -->
    <section class="panel stock-hero">
      <div class="sh-left">
        <div class="sh-title-row">
          <span class="sh-name">${esc(s.name)}</span>
          <span class="sh-code">${esc(s.secucode || s.code)}</span>
          <span class="tier-badge ${esc(o.tierCls)}">${esc(o.tier)} · ${Number(o.total).toFixed(1)} 分</span>
          ${o.excludedRule ? `<span class="mtag high">规则排除：${esc(o.excludedRule)}</span>` : ""}
          <div class="sh-price-wrap">
            <span class="sh-price">${fmt(s.price)}</span>
            <span class="sh-chg ${signCls(s.changePct)}">${signed(s.changePct, "%")}</span>
          </div>
        </div>

        <div class="sh-meta-chips">
          <span class="chip blue">主行业：${esc(ind.name)}${ind.id ? " (" + esc(ind.id) + ")" : ""}</span>
          <span class="chip">流通市值 ${fmt(s.mcapYi, " 亿", 1)}</span>
          ${Number.isFinite(s.dailyBasic?.dvTtm) && s.dailyBasic.dvTtm > 0 ? `<span class="chip" data-tip="来源：Tushare Pro daily_basic（${esc(s.dailyBasic.tradeDate || "")}）">股息率 ${fmt(s.dailyBasic.dvTtm, "%")}</span>` : ""}
          ${Number.isFinite(s.dailyBasic?.turnoverRateF) ? `<span class="chip" data-tip="自由流通股本换手率（剔除大股东锁定筹码），来源：Tushare Pro">自由换手 ${fmt(s.dailyBasic.turnoverRateF, "%")}</span>` : ""}
          <span class="chip">行情日期 ${esc(s.asOfDate)}</span>
          <span class="chip">财报口径 ${esc(s.reportPeriod)}</span>
          ${s.analyzedAt ? `<span class="chip">分析时间 ${esc(String(s.analyzedAt).slice(5, 16).replace("T", " "))}</span>` : ""}
          ${s.reviewedAt ? `<span class="chip">核验时间 ${esc(String(s.reviewedAt).slice(5, 16).replace("T", " "))}</span>` : ""}
          <button type="button" class="qchip" id="refreshAnalyzeBtn" title="仅刷新免费实时五档资金与筹码，不触发 DeepSeek 付费调用">刷新分析（免费）</button>
        </div>

        <div class="theme-box">
          <div class="tk">2.1 核心题材与主营驱动 <span style="color:var(--faint);font-weight:400">· 东方财富 F10 ${s.themeAsOf ? esc(String(s.themeAsOf).slice(0,10)) : ""}</span></div>
          <div>${esc(s.theme)}</div>
        </div>

        <!-- 概念板块默认收纳在主行业后面，界面清爽，手动点开 -->
        <div class="boards-section">
          <div class="boards-head">
            <span><b>所属东财行业与板块</b>（概念板块默认收纳，按需点击展开）</span>
            <button type="button" class="pseudo-audit-btn" id="togglePseudoBtn" aria-expanded="false">已剔除 ${removedCount} 个伪概念 ▾</button>
          </div>
          <div class="board-chips">
            <span class="bk-chip primary" data-tip="东方财富主行业板块：${esc(ind.name)} (${esc(ind.id || "—")})\n• 当日净流入：${signed(ind.periods?.["1"]?.netYi, " 亿")}\n• 3日净流入：${signed(ind.periods?.["3"]?.netYi, " 亿")}\n• 5日净流入：${signed(ind5, " 亿")}\n• 10日净流入：${signed(ind.periods?.["10"]?.netYi, " 亿")}">
              <span class="board-tag ind">主行业</span>
              <span>${esc(ind.name)}</span>
              ${ind.id ? `<span class="bk-code">${esc(ind.id)}</span>` : ""}
              ${Number.isFinite(ind5) ? `<span class="${signCls(ind5)}" style="font-size:11px">5日${signed(ind5, "亿", 1)}</span>` : ""}
            </span>
            ${concepts.length ? `<button type="button" class="concept-toggle-btn" id="toggleConceptsBtn" aria-expanded="false">展开概念板块 (${concepts.length}) ▾</button>` : `<span style="font-size:12px;color:var(--faint)">暂无额外精准概念板块</span>`}
          </div>
          ${concepts.length ? `<div class="concept-drawer-box" id="conceptsDrawerBox">
            ${concepts.map(c => {
              const cp5 = c.periods?.["5"]?.netYi
              const cTip = [
                `概念板块：${c.name} (${c.id})`,
                c.reason ? `F10 精准入选理由：${c.reason}` : "来源：东方财富核心概念分类（已去重校验）",
                c.periods ? `当日 ${signed(c.periods["1"]?.netYi, "亿")} · 5日 ${signed(cp5, "亿")} · 10日 ${signed(c.periods["10"]?.netYi, "亿")}` : "板块资金流暂未入榜",
              ].join("\n")
              return `<span class="bk-chip" data-tip="${esc(cTip)}">
                <span class="board-tag con">概</span>
                <span>${esc(c.name)}</span>
                <span class="bk-code">${esc(c.id)}</span>
              </span>`
            }).join("")}
          </div>` : ""}
          <div class="pseudo-box" id="pseudoAuditBox">
            <b>已自动剔除的系统标签/风格/区域伪概念（${removedCount} 项）：</b>
            ${removedPseudo.length ? esc(removedPseudo.join(" · ")) : "无"}
          </div>
        </div>
      </div>

      <div class="sh-right">
        <div class="score-top">
          <div class="ring-wrap" tabindex="0" data-tip="${esc(buildOverallWeightTip(s))}">
            <svg viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="42" fill="none" stroke="#ffffff12" stroke-width="8"/>
              <circle cx="50" cy="50" r="42" fill="none" stroke="${ringColor}" stroke-width="8" stroke-linecap="round"
                stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"/>
            </svg>
            <div class="ring-center">
              <span class="ring-val">${Number(o.total).toFixed(1)}</span>
              <span class="ring-lbl">总体评分 ⓘ</span>
            </div>
          </div>
          <div class="score-meta">
            <div class="sm-head">
              <span style="font-size:15px;font-weight:650;color:#fff">综合评估总分</span>
              <span class="tier-badge ${esc(o.tierCls)}">${esc(o.tier)}</span>
              <i class="tip-icon" tabindex="0" data-tip="${esc(buildOverallWeightTip(s))}">?</i>
            </div>
            ${o.reweighted
              ? `<div style="font-size:11px;color:var(--gold)">注：存在缺省/次新保护维度，当前按有效维度归一化动态重权</div>`
              : `<div style="font-size:11px;color:var(--faint)">一期生效权重：基本面 50% + 资金面 30% + 仓账比 20%</div>`}
            <div class="dim-bars">
              <div class="dim-row">
                <span>基本面 ${(o.weights.fundamental * 100).toFixed(0)}%</span>
                <div class="dim-track"><i style="width:${c1.totalScore}%;background:#79dfbf"></i></div>
                <span class="num">${c1.totalScore}分</span>
              </div>
              <div class="dim-row">
                <span>资金面 ${(o.weights.capital * 100).toFixed(0)}%</span>
                <div class="dim-track"><i style="width:${f.valid ? f.score : 0}%;background:#7aa7ff"></i></div>
                <span class="num">${f.valid ? f.score + "分" : "重权"}</span>
              </div>
              <div class="dim-row">
                <span>仓账比 ${(o.weights.cangzhangbi * 100).toFixed(0)}%</span>
                <div class="dim-track"><i style="width:${cz.valid ? cz.score : 0}%;background:#eac17a"></i></div>
                <span class="num">${cz.valid ? cz.score + "分" : "重权"}</span>
              </div>
              <div class="dim-row" style="opacity:.55">
                <span>比价/五问 0%</span>
                <div class="dim-track"><i style="width:0%"></i></div>
                <span class="num">二期待定</span>
              </div>
            </div>
          </div>
        </div>

        <div class="logic-box">
          <div class="logic-head">
            <span>综合分析逻辑（严格 ≤ 100 字）</span>
            <span style="font-variant-numeric:tabular-nums;color:var(--muted)">${(s.summary100 || "").length} / 100 字</span>
          </div>
          <p class="logic-text">${esc(s.summary100)}</p>
        </div>
      </div>
    </section>

    <!-- ===== 2.2 资金面 ===== -->
    <section class="panel">
      <div class="heading">
        <div>
          <h2 class="sec-h">
            2.2 资金面 · 五档资金流向与量价强度
            <span class="ver-pill blue">${f.valid ? `资金面子分 ${f.score} / 100` : "资金待补采"}</span>
            ${f.quadrant && f.quadrant.code && f.quadrant.code !== "partial" ? `<span class="quadrant-pill ${esc(f.quadrant.severity || "mid")}" tabindex="0" data-tip="${esc(f.quadrant.detail || "")}">${esc(f.quadrant.label)} ⓘ</span>` : ""}
            <span class="ver-pill gold has-tip-plain" tabindex="0" data-tip="${esc(FLOW_DEF_TIP)}">口径：主力 = 超大单+大单 ⓘ</span>
            ${f.hasTushareFallback ? `<span class="ver-pill violet has-tip-plain" tabindex="0" data-tip="部分历史日线由 Tushare Pro moneyflow 补源（小单阈值 <5万，略宽于东财 <4万；东财已归档收盘日保持优先不被覆盖）。">含 Tushare 补源 ⓘ</span>` : ""}
          </h2>
          <p class="sub">资金截至 ${esc(f.tradingDate || s.asOfDate)} · 缺失周期不计分 · 所在主行业「${esc(ind.name)}」5日 ${signed(ind5, " 亿")}</p>
        </div>
        <div class="switch" id="stockFlowSwitch" role="group" aria-label="个股资金周期">
          ${[["1", "当日"], ["3", "3日"], ["5", "5日"], ["10", "10日"], ["20", "20日"]].map(([v, l]) =>
            `<button value="${v}" aria-pressed="${activeDay === v}">${l}</button>`
          ).join("")}
        </div>
      </div>
      ${flowBody}
      ${renderVpsCard(f.vps, f.fusion, f.quadrant)}
    </section>

    <!-- ===== 2.3 基本面 + 2.6 仓账比 ===== -->
    <div class="two-col-grid">
      <section class="panel">
        <div class="heading">
          <div>
            <h2 class="sec-h">
              2.3 基本面 · 五维评分卡与巴菲特六关
              <span class="ver-pill">${esc(c1.grade)} · ${c1.totalScore} / 100</span>
            </h2>
            <p class="sub">沿用原有护城希尔概率化框架与 DeepSeek 核验逻辑，原算法零改动。</p>
          </div>
          <button type="button" class="qchip" id="runAiReviewBtn" title="优先命中 30 天统一缓存免口令；首次或到期重评需输入 AI 访问口令">✦ AI 核验</button>
        </div>

        <div class="quote-banner">
          <div class="ql">巴菲特口吻一句话 · AI 模拟价值视角</div>
          <div class="qt${hasQuote ? "" : " muted-quote"}">${hasQuote ? "“" + esc(c1.buffettQuote) + "”" : "暂未生成独立巴菲特风格短评（不复制 DeepSeek 观察）"}</div>
          <div class="ds-obs"><b>DeepSeek 观察：</b>${esc(dsComment || "尚未完成 AI 定性核验")}</div>
        </div>

        ${(c1.mismatchTags || []).length ? `
          <details ${c1.mismatchTags.length <= 2 ? "open" : ""} style="margin:0 0 12px;padding:9px 12px;border-radius:11px;background:#efb44d0e;border:1px solid #efb44d35;font-size:12.5px;color:#ffd996">
            <summary style="cursor:pointer;font-weight:600">不符合项与待核验提示（${c1.mismatchTags.length} 项）</summary>
            <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px">
              ${c1.mismatchTags.map(t => `<span class="mtag ${esc(t.severity)}">${esc(t.gate)} · ${esc(t.short)}</span>`).join("")}
            </div>
          </details>` : `<div style="margin:0 0 12px;padding:8px 12px;border-radius:11px;background:#38b68116;border:1px solid #38b68142;font-size:12.5px;color:#8ef0ce">✓ 六关全部通过且零警告（符合正式组合单股准入标准）</div>`}

        <div class="detail-block">
          <h3>五维评分卡 · ${c1.totalScore} / 100 <small>估值20 · 盈利30 · 现金流25 · 成长15 · 护城河10</small></h3>
          ${[
            ["估值保护", c1.scores.valuation, 20],
            ["盈利确定性", c1.scores.roe, 30],
            ["现金流质量", c1.scores.cashflow, 25],
            ["成长可见性", c1.scores.growth, 15],
            ["护城河", c1.scores.moat, 10],
          ].map(([nm, val, mx]) => {
            const ratio = val / mx
            const bCls = ratio >= 0.8 ? "" : ratio >= 0.5 ? "mid" : "low"
            return `<div class="scorecard-row">
              <span>${nm}</span>
              <div class="sc-bar ${bCls}"><i style="width:${(100 * val / mx).toFixed(0)}%"></i></div>
              <span class="num"><b>${val}</b> / ${mx}</span>
            </div>`
          }).join("")}
        </div>

        <div class="gates-grid">
          ${Object.values(c1.gates).map((g, i) => {
            const [cls, lbl] = gateBadge(g)
            const kvs = Object.entries(g)
              .filter(([k]) => FIELD_LABELS[k])
              .map(([k, v]) => {
                const txt = k === "fcfByYear" && v && typeof v === "object"
                  ? Object.entries(v).slice(-3).map(([y, z]) => `${y}:${z}`).join(" / ")
                  : typeof v === "boolean" ? (v ? "是" : "否") : v
                return `<div class="gate-kv">${FIELD_LABELS[k]}：<b>${esc(txt)}</b></div>`
              }).join("")
            return `<div class="gate-card">
              <div class="gate-head">
                <b class="has-tip" tabindex="0" data-tip="${esc(GATE_RULES[i])}">第 ${i} 关 · ${GATE_NAMES[i]}</b>
                <span class="mtag ${cls}">${lbl}</span>
              </div>
              ${kvs}
              <div class="gate-src">${esc(g.source)}${g.pePctSource ? " · " + esc(g.pePctSource) : ""}</div>
            </div>`
          }).join("")}
        </div>
      </section>

      <section class="panel">
        <div class="heading">
          <div>
            <h2 class="sec-h">
              2.6 仓账比 · 聪明钱筹码集中度
              <span class="czb-pill ${esc(cz.status)}">${esc(cz.statusLabel)}</span>
              ${cz.source === "tushare.stk_holdernumber" ? `<span class="ver-pill violet">Tushare 补源</span>` : ""}
              <i class="tip-icon" tabindex="0" data-tip="${esc(CZB_TIP)}">?</i>
            </h2>
            <p class="sub">量化「仓（单户持仓）÷ 账（股东户数）」变化：持仓人变少且去价户均持股上升，印证大资金吸筹。</p>
          </div>
          <span class="ver-pill gold">${cz.valid ? `仓账比 ${cz.score} / 100` : "动态重权"}</span>
        </div>

        ${cz.valid ? `
          <div class="czb-kpi-grid">
            <div class="czb-kpi">
              <div class="k"><span>最新股东户数</span><span>${esc(cz.latestDate)}</span></div>
              <div class="v">${Number(cz.holderNum).toLocaleString()} 户</div>
              <div class="d">环比 <b class="${cz.holderRatio < 0 ? "up" : "down"}">${signed(cz.holderRatio, "%")}</b> · 近3期 ${signed(cz.cum3Ratio, "%")}</div>
            </div>
            <div class="czb-kpi">
              <div class="k"><span>户均持股金额${cz.avgHoldAmtEstimated ? "（当前市值估算）" : ""}</span><span>${esc(cz.holdFocus)}</span></div>
              <div class="v">${Number.isFinite(cz.avgHoldAmtWan) ? `${cz.avgHoldAmtWan} 万元` : "缺失"}</div>
              <div class="d">${Number.isFinite(cz.avgHoldAmtChg) ? `较上期 <b class="${signCls(cz.avgHoldAmtChg)}">${signed(cz.avgHoldAmtChg, "%")}</b>` : "补源无历史实值（不重复计分）"}</div>
            </div>
            <div class="czb-kpi" data-tip="核心防踩坑指标：采用东方财富 AVG_FREESHARES_RATIO（户均流通股数增速），剥离股价涨跌带来的户均金额虚胖。Tushare 补源无历史实值时留空并动态重权，避免把同一户数变化重复计分。">
              <div class="k"><span>去价户均股数增速 ⓘ</span><span>${cz.avgHoldAmtEstimated ? "补源无历史实值" : "真实集中度"}</span></div>
              <div class="v ${signCls(cz.avgFreeSharesRatio)}">${Number.isFinite(cz.avgFreeSharesRatio) ? signed(cz.avgFreeSharesRatio, "%") : "缺失"}</div>
              <div class="d">${Number.isFinite(cz.avgFreeShares) ? `户均流通股 ${Number(cz.avgFreeShares).toLocaleString()} 股${cz.avgHoldAmtEstimated ? "（估）" : ""}` : "无历史流通股本实值"}</div>
            </div>
            <div class="czb-kpi">
              <div class="k"><span>连续集中趋势</span><span>前十大流通占比</span></div>
              <div class="v">连降 ${cz.consecDec} 期</div>
              <div class="d">十大流通股东占比 <b>${cz.top10FreeRatio ? cz.top10FreeRatio + "%" : "旬度未披露"}</b></div>
            </div>
          </div>

          <div class="czb-chart-wrap">
            <div class="czb-legend">
              <span><i class="lg-dot" style="background:#58d5a0"></i>股东户数（减少=绿 / 增加=红）</span>
              ${cz.avgHoldAmtEstimated ? `<span style="color:var(--faint)">Tushare 补源仅展示历史户数实值，不推算历史户均折线</span>` : `<span><i class="lg-dot" style="background:#eac17a"></i>户均持股金额（万元 · 折线）</span>`}
            </div>
            ${renderCzbSvg(cz.series)}
          </div>

          <div class="detail-block" style="margin-top:12px">
            <h3>仓账比四因子拆解 <small>总分 ${cz.score} / 100${cz.reweighted ? " · 缺历史实值已按 3 因子动态重权" : ""}</small></h3>
            ${[
              ["户数缩减动量", cz.subScores.holder, 35],
              ["去价户均增持", cz.subScores.avg, 30],
              ["连续集中趋势", cz.subScores.trend, 20],
              ["机构控盘底座", cz.subScores.base, 15],
            ].map(([nm, v, mx]) => Number.isFinite(v) ? `
              <div class="scorecard-row">
                <span>${nm}</span>
                <div class="sc-bar ${v / mx >= 0.65 ? "" : v / mx >= 0.4 ? "mid" : "low"}"><i style="width:${(100 * v / mx).toFixed(0)}%"></i></div>
                <span class="num"><b>${v}</b> / ${mx}</span>
              </div>
            ` : `
              <div class="scorecard-row" style="opacity:.65">
                <span>${nm}</span>
                <div class="sc-bar"><i style="width:0%"></i></div>
                <span class="num">缺实值·已重权</span>
              </div>
            `).join("")}
          </div>
          ${cz.trapWarn ? `<div class="warn-note">⚠ 风险防陷阱提示：${esc(cz.trapWarn)}</div>` : ""}
        ` : `
          <div class="warn-note" style="margin-top:14px">
            <b>${esc(cz.statusLabel)}</b><br>${esc(cz.reason || "暂无足够历史数据")}
          </div>
          ${(cz.series || []).length >= 2 ? `
            <div class="czb-chart-wrap">
              <div class="czb-legend"><span>历史原始户数记录（仅供核验，不计分）</span></div>
              ${renderCzbSvg(cz.series)}
            </div>` : ""}
        `}
      </section>
    </div>

    <!-- ===== 2.4 比价面 & 2.5 五问六有（待定留空位） ===== -->
    <div class="tbd-grid">
      <section class="tbd-panel">
        <div class="heading">
          <h2 class="sec-h">2.4 比价面 <span class="ver-pill violet">二期待定 · 权重 0%</span></h2>
          <span style="font-size:11.5px;color:var(--faint)">预留权重 15%</span>
        </div>
        <p class="sub" style="margin-top:0">待确定基准分母与窗口后接入，当前不参与综合评分。</p>
        <div class="tbd-slots">
          <div class="tbd-slot"><b>日线比价下轨上抬</b>等待二期公式定义</div>
          <div class="tbd-slot"><b>比价背离信号</b>等待背离周期与阈值确认</div>
          <div class="tbd-slot"><b>相对行业强弱分位</b>预留 60/120/250 日窗口</div>
          <div class="tbd-slot"><b>比价趋势曲线槽位</b>接入后自动渲染对比</div>
        </div>
      </section>

      <section class="tbd-panel">
        <div class="heading">
          <h2 class="sec-h">2.5 五问六有 <span class="ver-pill violet">二期待定 · 权重 0%</span></h2>
          <span style="font-size:11.5px;color:var(--faint)">预留权重 15%</span>
        </div>
        <p class="sub" style="margin-top:0">预留「五问」定性逻辑自查与「六有」财务/筹码硬指标清单，待明确条款后实装。</p>
        <div class="tbd-slots">
          <div class="tbd-slot"><b>五问 · 逻辑自查清单</b>预留 5 条交互式核验</div>
          <div class="tbd-slot"><b>六有 · 达标项计分</b>预留 6 项状态点阵</div>
        </div>
      </section>
    </div>
  `
}

let currentStock = null
let currentFlowDays = "5"
let busy = false

function showStock(stock) {
  currentStock = stock
  currentFlowDays = stock.flow?.periods?.["5"] ? "5" : "1"
  paint()
}

function paint() {
  if (!currentStock) return
  if ($("subnavStockTag")) $("subnavStockTag").textContent = `${currentStock.name} ${currentStock.code}`
  document.title = `${currentStock.name} (${currentStock.code}) · 个股分析 · 大A`
  $("stockDetailRoot").innerHTML = renderStockMarkup(currentStock, currentFlowDays)

  const cBtn = $("toggleConceptsBtn")
  if (cBtn) {
    cBtn.addEventListener("click", () => {
      const open = $("conceptsDrawerBox").classList.toggle("open")
      cBtn.setAttribute("aria-expanded", String(open))
      const n = (currentStock.concepts || []).length
      cBtn.textContent = open ? `收起概念板块 (${n}) ▴` : `展开概念板块 (${n}) ▾`
    })
  }
  const pBtn = $("togglePseudoBtn")
  if (pBtn) {
    pBtn.addEventListener("click", () => {
      const open = $("pseudoAuditBox").classList.toggle("open")
      pBtn.setAttribute("aria-expanded", String(open))
      const n = currentStock.removedPseudoCount ?? (currentStock.removedPseudo || []).length
      pBtn.textContent = open ? "收起伪概念清单 ▴" : `已剔除 ${n} 个伪概念 ▾`
    })
  }
  const fsw = $("stockFlowSwitch")
  if (fsw) {
    fsw.addEventListener("click", e => {
      const b = e.target.closest("button")
      if (!b) return
      currentFlowDays = b.value
      paint()
    })
  }
  const rBtn = $("refreshAnalyzeBtn")
  if (rBtn) rBtn.addEventListener("click", () => postAnalyze(currentStock.code))
  const tBtn = $("triggerFullAnalyzeBtn")
  if (tBtn) tBtn.addEventListener("click", () => postAnalyze(currentStock.code))
  const aiBtn = $("runAiReviewBtn")
  if (aiBtn) aiBtn.addEventListener("click", () => postAiReview(currentStock.code))
  const retryAiBtn = $("retryAiReviewBtn")
  if (retryAiBtn) retryAiBtn.addEventListener("click", () => postAiReview(currentStock.code))
}

async function postAnalyze(query) {
  if (busy) return
  const msg = $("stockPageMsg")
  busy = true
  if ($("stockSwitchBtn")) $("stockSwitchBtn").disabled = true
  if (msg) { msg.className = "entry-msg"; msg.textContent = "正在执行免费量化分析（五档资金 + 基本面 + 仓账比，不消耗 AI 额度）…" }
  try {
    const res = await fetch(BASE + "/api/a-share/stock/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, includeAi: false }),
      signal: AbortSignal.timeout(28000),
    })
    if (!res.ok) {
      if (res.status === 404) throw Error("未匹配到股票，请输入 6 位代码或完整简称")
      if (res.status === 429) throw Error("请求频率较高，请稍后重试")
      throw Error("服务暂不可用（HTTP " + res.status + "）")
    }
    const result = await res.json()
    showStock(result)
    try {
      sessionStorage.setItem("ashare-v4-stock-" + currentStock.code, JSON.stringify({ ts: Date.now(), data: currentStock }))
    } catch {}
    const nextUrl = `./stock.html?code=${encodeURIComponent(currentStock.code)}`
    if (window.history?.replaceState) window.history.replaceState(null, "", nextUrl)
    if (msg) { msg.className = "entry-msg"; msg.textContent = `已完成 ${currentStock.name} (${currentStock.code}) 免费量化刷新并收录至分析历史` }
  } catch (err) {
    if (msg) {
      msg.className = "entry-msg err"
      msg.textContent = err.name === "TimeoutError" ? "请求超时，请点击重试" : (err.message || "请求失败")
    }
  } finally {
    busy = false
    if ($("stockSwitchBtn")) $("stockSwitchBtn").disabled = false
  }
}

async function postAiReview(code) {
  if (busy || !code) return
  const msg = $("stockPageMsg")
  const aiBtn = $("runAiReviewBtn")
  busy = true
  if (aiBtn) { aiBtn.disabled = true; aiBtn.textContent = "AI 核验中…" }
  if (msg) { msg.className = "entry-msg"; msg.textContent = `正在为 ${code} 执行 DeepSeek 基本面核验（优先命中统一缓存）…` }
  try {
    const res = await postExplicitAi(
      BASE + "/api/a-share/stock/analyze",
      { query: code, includeAi: true, aiOnly: true },
      { timeoutMs: 28000 },
    )
    if (!res.ok) {
      let errDoc = {}
      try { errDoc = await res.json() } catch {}
      throw Error(errDoc.message || `AI 核验暂不可用（HTTP ${res.status}）`)
    }
    const result = await res.json()
    showStock(result)
    refreshBudgetBadge(BASE)
    if (msg) {
      msg.className = result.reviewDelayed ? "entry-msg err" : "entry-msg"
      msg.textContent = result.reviewDelayed
        ? (result.reviewSkipMessage || "AI 核验暂未完成，已保留定量与有效历史缓存")
        : `✓ 已完成 ${currentStock.name} (${currentStock.code}) DeepSeek 核验`
    }
  } catch (err) {
    if (msg) {
      msg.className = "entry-msg err"
      msg.textContent = err.name === "TimeoutError" ? "AI 核验超时，请稍后再试" : (err.message || "AI 核验失败")
    }
  } finally {
    busy = false
    if ($("runAiReviewBtn")) { $("runAiReviewBtn").disabled = false; $("runAiReviewBtn").textContent = "✦ AI 核验" }
  }
}

async function initStockPage() {
  initAiGuardUi(BASE)
  const params = new URLSearchParams(window.location.search)
  const code = (params.get("code") || "").trim()
  const query = (params.get("query") || "").trim()

  if (!code && !query) {
    $("stockDetailRoot").innerHTML = `<div class="empty-box">请在上方输入 6 位股票代码或完整简称开始分析，或前往 <a href="./history.html" style="color:var(--mint)">分析历史 Top 100</a> 选择标的。</div>`
    return
  }

  if (code) {
    // Check fresh sessionStorage handoff from homepage POST
    try {
      const cached = JSON.parse(sessionStorage.getItem("ashare-v4-stock-" + code) || "null")
      if (cached && Date.now() - cached.ts < 60000 && cached.data?.code === code) {
        sessionStorage.removeItem("ashare-v4-stock-" + code)
        showStock(cached.data)
        return
      }
    } catch {}
    try {
      const res = await fetch(BASE + "/api/a-share/stock/" + encodeURIComponent(code), { signal: AbortSignal.timeout(15000), cache: "no-store" })
      if (!res.ok) throw Error("HTTP " + res.status)
      showStock(await res.json())
    } catch {
      $("stockDetailRoot").innerHTML = `<div class="empty-box">暂未能加载 ${esc(code)} 的详情，请检查代码或在上方重新发起分析。</div>`
    }
  } else if (query) {
    $("stockSwitchInput").value = query
    $("stockDetailRoot").textContent = "请确认股票后点击分析切换。"
  }
}

// Tooltip & form bindings
if (typeof document !== "undefined") {
  document.addEventListener("submit", async e => {
    if (e.target?.id === "stockSwitchForm") {
      e.preventDefault()
      const inp = $("stockSwitchInput")
      const v = validateQuery(inp?.value)
      if (!v.ok) {
        const msg = $("stockPageMsg")
        if (msg) { msg.className = "entry-msg err"; msg.textContent = v.msg }
        return
      }
      await postAnalyze(v.value)
      if (inp) inp.value = ""
    }
  })

  const box = $("floatingTip")
  const hide = () => { if (box) { box.classList.remove("show"); box.setAttribute("aria-hidden", "true") } }
  for (const ev of ["pointerover", "focusin"]) {
    document.addEventListener(ev, e => {
      const t = e.target.closest("[data-tip]")
      if (!t || !box) return hide()
      const r = t.getBoundingClientRect()
      box.textContent = t.dataset.tip
      box.classList.add("show")
      box.setAttribute("aria-hidden", "false")
      box.style.left = Math.max(8, Math.min(window.innerWidth - box.offsetWidth - 8, r.left)) + "px"
      box.style.top = Math.max(8, r.top > box.offsetHeight + 14 ? r.top - box.offsetHeight - 10 : Math.min(window.innerHeight - box.offsetHeight - 8, r.bottom + 8)) + "px"
    })
  }
  if (typeof window !== "undefined") {
    for (const k of ["scroll", "focusout", "pointerout", "resize"]) window.addEventListener(k, hide, true)
    if (!window.__ASHARE_NO_AUTO_INIT__) initStockPage()
  }
}
