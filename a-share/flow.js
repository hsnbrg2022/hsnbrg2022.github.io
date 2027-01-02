import { initAiGuardUi } from "./ai-auth.js?v=20270102-aiguard1"

const BASE = window.__ASHARE_API_BASE__ || "https://43.156.93.132"
const $ = id => document.getElementById(id)
const esc = s => String(s ?? "缺失-未核验").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";")
export const cleanZero = n => (Number.isFinite(n) && Math.abs(n) < 0.005) ? 0 : n
export const fmt = (n, s = "") => Number.isFinite(n) ? cleanZero(n).toFixed(2) + s : "缺失-未核验"
export const signed = (n, s = "") => {
  if (!Number.isFinite(n)) return "缺失-未核验"
  const v = cleanZero(n)
  return (v > 0 ? "+" : "") + v.toFixed(2) + s
}
const signCls = n => {
  const v = cleanZero(n)
  return v > 0 ? "up" : v < 0 ? "down" : "flat"
}
const fmtWan = wan => {
  if (!Number.isFinite(wan)) return "待补采"
  const v = cleanZero(wan)
  const s = v > 0 ? "+" : ""
  return Math.abs(v) >= 10000 ? s + (v / 10000).toFixed(2) + "亿" : s + v.toFixed(0) + "万"
}

const tips = {
  stockAnalyzeEntry: "V4 独立个股分析入口：\n• 已从板块成分股抽屉移除股票代码输入表单，首页提供一级显著入口。\n• 输入 6 位股票代码或完整简称，触发五档资金、基本面六关/AI、仓账比（筹码集中度）与东财清洗板块全量分析，并跳转独立个股分析页。\n• 分析完成后自动收录至「分析历史 Top 100」排行榜。",
  dataSource: "数据来源：东方财富公开板块资金流与 F10 财报估值。\n• 资金口径：主力净额（f62 = 超大单 + 大单，单位亿元），已废止四档残差。\n• 周期来源：今日取 f62，5日/10日直取 f164/f174，3/20/60日由日频主力历史累计。\n• 概念清洗：已过滤融资融券、HS300_、昨日首板、微利股、大盘股、深成500等系统标签型伪概念。",
  refreshPolicy: "交易日盘中每半小时刷新（09:35 起、午后 13:05 起），15:05/15:45 归档收盘数据。分析历史 Top 100 个股资金错峰 5 分钟刷新（09:40 起、15:50 归档），不自动触发付费 AI 调用。",
  boardSystem: "按东方财富行业和概念分类，全部按板块代码去重，并剔除系统标签型伪概念。板块之间可能共享成分股。",
  compositeFormula: "先在同分类、同周期的全量资金流向池（净流入全量 / 净流出全量）内按 Min-Max 归一到 0–100，再按连续天数 45%、净额 35%、涨跌幅 20% 加权。切换排序方式不改变同一板块综合分。历史回填期间连续天数按已知下限计算。",
  streakRule: "按每日主力净额沿可信交易日历从最新交易日向前连续回溯：流入严格大于 1 亿元，流出严格小于 −1 亿元，等于阈值或遇交易日缺口即中断。≥ 表示受历史长度或日历缺口限制的已知下限。",
  netFlowDef: "东方财富主力净额 = 超大单净额 + 大单净额（单位：亿元）。今日取 f62，5 日和 10 日取 f164 和 f174，其他周期按交易日累加。",
  cond1: "满分 100，80 分起为核心，60 分起为观察。仅作研究参考，分数不代表收益概率。",
  cond2: "二期待定，当前未参与筛选。",
  divergenceSort: "二期指标「日线比价下轨上抬 / 比价背离」尚未启用，当前按概率总分排序。",
  buffettFramework: "从估值、盈利、现金流、护城河、成长及非对称风险收益六方面核验。正式组合严格要求六关全部通过且无警告，高分打标候选单独列示不赋权重。",
  universeRule: "ST、退市风险警示及银行、保险、证券、多元金融不纳入候选，仍可在顶部独立入口手动查询。",
  sourcePriority: "东方财富公开报表、估值和板块归属。最新三季报按 4/3 年化（若为年报则直接使用实际值），未核验或证据不足项不授予相应通过状态。",
  scoreConflictRule: "候选评级与正式组合分离：总分 ≥ 80 且存在单项未过或待核验时，保留「核心」评级并完整打标提示；正式组合必须六关全部通过且零警告，并满足 4–10 只、≥3 行业、单股 ≤25%、单行业 ≤40% 分散约束。",
}
const tip = s => `tabindex="0" data-tip="${esc(s)}"`

let flow, screen, historyData, sector
let filter = "all", dSort = "score", tab = "portfolio", days = 5, sort = "flow", type = "all"
let previous, analyzing = false

const snapRecords = () => screen?.stocks || {}
const reportLabel = () => screen?.meta?.reportLabel || "最新可用财报口径"
const empty = s => `<div class="empty-box">${esc(s)}</div>`

function select(id, value) {
  const host = $(id)
  if (!host) return
  for (const b of host.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.value == value))
}

function bjParts(ms) {
  const d = new Date(ms + 8 * 3600000)
  return {
    ymd: d.toISOString().slice(0, 10),
    day: d.getUTCDay(),
    hm: d.getUTCHours() * 60 + d.getUTCMinutes(),
    dateUtcMs: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  }
}

function shiftYmd(dateUtcMs, deltaDays) {
  return new Date(dateUtcMs + deltaDays * 86400000).toISOString().slice(0, 10)
}

function previousWeekdayYmd(parts) {
  const back = parts.day === 1 ? 3 : parts.day === 0 ? 2 : 1
  return shiftYmd(parts.dateUtcMs, -back)
}

function latestFridayYmd(parts) {
  const back = parts.day === 6 ? 1 : parts.day === 0 ? 2 : 0
  return shiftYmd(parts.dateUtcMs, -back)
}

export function computeRefreshStatus(flowObj, screenObj, nowMs = Date.now()) {
  const asOfStr = flowObj?.meta?.asOf
  const shortTime = asOfStr ? asOfStr.slice(5, 16).replace("T", " ") : "重试"
  if (!flowObj || !screenObj || flowObj.delayed || screenObj.delayed || !asOfStr) {
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }
  const asOfMs = Date.parse(asOfStr)
  if (!Number.isFinite(asOfMs)) {
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }

  const nowBj = bjParts(nowMs)
  const asOfBj = bjParts(asOfMs)
  const isWeekend = nowBj.day === 0 || nowBj.day === 6
  const isArchiveClosed = asOfBj.hm >= 15 * 60
  const knownHolidays = new Set(flowObj.meta.knownHolidays || [])

  const expectedClosedOnOrBefore = ymd => {
    let curMs = Date.parse(ymd + "T00:00:00Z")
    let dow = new Date(curMs).getUTCDay()
    for (let i = 0; i < 14; i++) {
      const s = new Date(curMs).toISOString().slice(0, 10)
      if (dow !== 0 && dow !== 6 && !knownHolidays.has(s)) return s
      curMs -= 86400000
      dow = (dow + 6) % 7
    }
    return ymd
  }

  if (isWeekend) {
    const exp = expectedClosedOnOrBefore(latestFridayYmd(nowBj))
    if (asOfBj.ymd >= exp && isArchiveClosed) return { label: "已收盘 · " + shortTime, delayed: false }
    return { label: "数据陈旧 · " + shortTime, delayed: true }
  }
  if (knownHolidays.has(nowBj.ymd)) {
    const exp = expectedClosedOnOrBefore(previousWeekdayYmd(nowBj))
    if (asOfBj.ymd >= exp && isArchiveClosed) return { label: "休市 · " + shortTime, delayed: false }
    return { label: "数据陈旧 · " + shortTime, delayed: true }
  }
  if (nowBj.hm < 9 * 60 + 45) {
    if (asOfBj.ymd === nowBj.ymd && nowMs - asOfMs <= 45 * 60000) return { label: "盘中 30m · " + shortTime, delayed: false }
    const exp = expectedClosedOnOrBefore(previousWeekdayYmd(nowBj))
    if (asOfBj.ymd >= exp && isArchiveClosed) return { label: "已收盘 · " + shortTime, delayed: false }
    return { label: "数据陈旧 · " + shortTime, delayed: true }
  }
  if (nowBj.hm >= 15 * 60) {
    if (asOfBj.ymd === nowBj.ymd && isArchiveClosed) return { label: "已收盘 · " + shortTime, delayed: false }
    if (nowBj.hm < 15 * 60 + 15 && asOfBj.ymd === nowBj.ymd && asOfBj.hm >= 14 * 60 + 25) {
      return { label: "盘中 30m · " + shortTime, delayed: false }
    }
    if (asOfBj.ymd < nowBj.ymd) return { label: "数据陈旧 · " + shortTime, delayed: true }
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }
  if (nowBj.hm >= 11 * 60 + 30 && nowBj.hm < 13 * 60) {
    if (asOfBj.ymd === nowBj.ymd && asOfBj.hm >= 11 * 60 + 20) return { label: "午间休市 · " + shortTime, delayed: false }
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }
  if (nowBj.hm >= 13 * 60 && nowBj.hm < 13 * 60 + 15) {
    if (asOfBj.ymd === nowBj.ymd && asOfBj.hm >= 11 * 60 + 20) return { label: "盘中 30m · " + shortTime, delayed: false }
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }
  if (asOfBj.ymd !== nowBj.ymd || nowMs - asOfMs > 45 * 60000) {
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }
  return { label: "盘中 30m · " + shortTime, delayed: false }
}

export function computeScores(rows) {
  const scored = new Map()
  for (const d of [1, -1]) {
    const up = d > 0
    const pool = rows.filter(r => d * r.n > 0)
    if (!pool.length) continue
    const metrics = pool.map(r => [up ? r.inflowStreak : r.outflowStreak, Math.max(0, d * r.n), d * r.c])
    const ranges = [0, 1, 2].map(i => [
      Math.min(...metrics.map(m => m[i])),
      Math.max(...metrics.map(m => m[i])),
    ])
    pool.forEach((r, j) => {
      const parts = metrics[j].map((x, i) => {
        const [a, b] = ranges[i]
        return (a === b ? (b > 0 ? 100 : 0) : (100 * (x - a)) / (b - a)) * [0.45, 0.35, 0.2][i]
      })
      scored.set(r.id, {
        dir: d,
        t: metrics[j][0],
        parts,
        score: +parts.reduce((a, b) => a + b, 0).toFixed(1),
      })
    })
  }
  return scored
}

export function validateQuery(raw) {
  const q = String(raw || "").trim()
  if (!q) return { ok: false, msg: "请输入 6 位股票代码或完整简称" }
  if (/^\d+$/.test(q) && q.length !== 6) return { ok: false, msg: "股票代码须为 6 位数字" }
  if (q.length > 24) return { ok: false, msg: "输入过长，请输入 6 位代码或简称" }
  return { ok: true, value: q }
}

function renderMiniHistory() {
  const items = historyData?.items || []
  const count = items.length
  if ($("subnavHistCount")) $("subnavHistCount").textContent = String(count)
  if ($("erCountPill")) $("erCountPill").textContent = `${count} / 100`
  const host = $("homeMiniHistory")
  if (!host) return
  if (!count) {
    host.innerHTML = `<div class="empty-mini">暂无已分析股票 · 在左侧输入代码即可生成首份深度分析</div>`
    return
  }
  if ($("subnavStockLink") && items[0]?.code) {
    $("subnavStockLink").href = `./stock.html?code=${encodeURIComponent(items[0].code)}`
  }
  host.innerHTML = items.slice(0, 3).map((s, idx) => {
    const f5 = s.stockFlow?.["5"]
    const czLabel = s.cangzhangbiStatus === "ipo_distorted" || s.cangzhangbiStatus === "missing"
      ? "动态重权"
      : Number.isFinite(s.holderRatio)
        ? (s.holderRatio < 0 ? `户减${Math.abs(s.holderRatio).toFixed(1)}%` : `户增${s.holderRatio.toFixed(1)}%`)
        : "筹码待查"
    return `<a class="mini-hist-row" href="./stock.html?code=${encodeURIComponent(s.code)}">
      <div class="mh-l">
        <span class="mh-rk">#${idx + 1}</span>
        <span class="mh-nm">${esc(s.name)}</span>
        <span class="mh-cd">${esc(s.code)}</span>
        <span class="czb-pill ${esc(s.cangzhangbiStatus || "neutral")}">${esc(czLabel)}</span>
      </div>
      <div class="mh-r">
        <span class="${signCls(f5)}" style="font-size:12px">5日 ${fmtWan(f5)}</span>
        <span class="tier-badge ${esc(s.overall?.tierCls || "tier-c")}">${Number(s.overall?.total ?? 0).toFixed(1)}分</span>
      </div>
    </a>`
  }).join("")
}

function rank() {
  if (!flow) return
  const scope = flow.sectors.filter(s => type === "all" || s.boardType === type)
  const rows = scope
    .filter(s => s.periods && s.periods[days])
    .map(s => ({ ...s, n: s.periods[days].netYi, c: s.periods[days].changePct }))
  const exactCnt = rows.filter(r => r.streakExact ?? (Math.max(r.inflowStreak, r.outflowStreak) === 0 || Math.max(r.inflowStreak, r.outflowStreak) < r.historyDays)).length
  const partialNote = rows.length < scope.length ? "，历史回填中，仅在已覆盖范围排名" : ""
  const lowerBoundNote = exactCnt < rows.length ? "（历史不全时综合分按连续天数已知下限计算）" : ""
  const calWarn = flow.meta.calendarStatus && flow.meta.calendarStatus !== "verified" ? " · 日历未验证，连续天数按保守下限截断" : ""
  $("description").textContent = `${flow.meta.tradingDate} · ${days === 1 ? "当日" : days + " 日累计"} · 主力净额（亿元） · 覆盖 ${rows.length}/${scope.length} 个板块${partialNote} · 可确认连续天数 ${exactCnt}/${rows.length}${lowerBoundNote}${calWarn} · 点击板块查看成分股`

  const scoreMap = computeScores(rows)

  $("rankings").innerHTML = [1, -1].map(d => {
    const up = d > 0
    const side = up ? "流入" : "流出"
    const list = rows.filter(r => d * (sort === "change" ? r.c : r.n) > 0)
    const max = Math.max(0.0001, ...list.map(r => Math.abs(sort === "change" ? r.c : r.n)))

    const ranked = list.map(r => {
      const sc = scoreMap.get(r.id) || { dir: d, t: up ? r.inflowStreak : r.outflowStreak, parts: [0, 0, 0], score: 0 }
      const streakSide = sort === "change" ? (sc.dir > 0 ? "流入" : "流出") : side
      const streakVal = sort === "change" ? sc.t : (up ? r.inflowStreak : r.outflowStreak)
      const isBound = streakVal > 0 && streakVal >= r.historyDays
      return { ...r, t: streakVal, streakSide, streakDir: sc.dir, isBound, parts: sc.parts, score: sc.score }
    })

    const key = r => ({ flow: d * r.n, change: d * r.c, streak: r.t, composite: r.score })[sort]
    ranked.sort((a, b) => key(b) - key(a) || Math.abs(b.n) - Math.abs(a.n) || a.name.localeCompare(b.name, "zh"))

    const colTitle = sort === "change" ? (up ? "涨幅榜" : "跌幅榜") : "资金净" + side
    const emptyMsg = rows.length === 0
      ? `当前 ${days} 日周期暂无可排名板块（历史回填覆盖 0/${scope.length}，每日 15:45 自动增量追加）`
      : `当前 ${days} 日周期暂无${colTitle}上榜板块（已覆盖 ${rows.length}/${scope.length} 个板块）`

    return `<div class="${up ? "up" : "down"}"><h2 class="col-title">${colTitle}<small>TOP ${Math.min(10, list.length)}</small></h2>
      <div class="col-header"><span>板块</span><span>涨跌幅</span><span>强度</span><span ${tip("netFlowDef")}>主力净额</span><span ${tip("streakRule")}>连续天数</span><span ${tip("compositeFormula")}>综合分</span></div>
      <ol class="flow-list">${ranked.slice(0, 10).map(r => {
        const ind = r.boardType === "industry"
        const streakHotCls = r.t ? (r.streakDir > 0 ? "in-hot" : "out-cold") : "zero"
        const scoreTip = [
          "天数 45%  " + r.parts[0].toFixed(1),
          "净额 35%  " + r.parts[1].toFixed(1),
          "涨跌 20%  " + r.parts[2].toFixed(1),
          r.isBound ? "注：连续天数为已知下限（≥），随历史回填补全自动更新" : "注：同周期全量池固定归一，切排序不跳分",
        ].join("\n")
        return `<li><button class="sector-btn" data-sector="${esc(r.id)}" data-tip="${esc(r.name)} · ${ind ? "行业" : "概念"}"><span class="board-tag ${ind ? "ind" : "con"}">${ind ? "行" : "概"}</span><span>${esc(r.name)}</span></button>
          <span class="${signCls(r.c)}">${signed(r.c, "%")}</span>
          <span class="track"><i style="width:${Math.max(3, (100 * Math.abs(sort === "change" ? r.c : r.n)) / max)}%"></i></span>
          <strong class="${signCls(r.n)}">${signed(r.n, "亿")}</strong>
          <span class="streak-pill ${streakHotCls}" ${tip(tips.streakRule + "\n" + (r.dailyNet || []).map(v => v.date + "  " + signed(v.netYi, " 亿")).join("\n"))}>连${r.streakSide} ${r.isBound ? "≥" : ""}${r.t} 天</span>
          <span class="score-cell${r.score >= 70 ? " hi" : ""}" ${tip(scoreTip)}>${r.score.toFixed(1)}分</span></li>`
      }).join("")}</ol>${list.length ? "" : empty(emptyMsg)}</div>`
  }).join("")
}

const gates = ["估值保护", "盈利确定性", "现金流质量", "护城河", "成长可见性", "非对称结构"]
function gateBadgeText(g) {
  if (g.pass === true) return "通过"
  if (g.pass === false) return "未过"
  return g.evidenceStatus === "insufficient_evidence" ? "证据不足" : "待核验"
}

function cards(items, { metaByCode = null } = {}) {
  return items.length
    ? `<div class="stock-card-list">${items.map(s => {
        const c = s.condition1
        const t = c.mismatchTags
        const pm = metaByCode?.[s.code]
        const badgeRow = pm
          ? `<div class="portfolio-meta"><span class="role-badge core">${esc(pm.tier || "六关全过")}</span><span class="role-badge">${esc(pm.role || "核心等权配置")}</span><strong class="pf-weight">${fmt(pm.weight, "%")}</strong></div>`
          : ""
        return `<article class="stock-item">${badgeRow}<a class="si-top" style="text-decoration:none" href="./stock.html?code=${encodeURIComponent(s.code)}"><span class="si-name">${esc(s.name)} <small>${s.code} · ${esc(s.industry)}</small></span><strong>${c.grade} · ${c.totalScore} 分 ›</strong></a>
          <div class="si-mid"><span>收盘 ${fmt(s.price)}</span><span class="${signCls(s.changePct)}">${signed(s.changePct, "%")}</span><span>PE ${fmt(c.gates.g0.peTtm)}</span><span>ROE ${fmt(c.gates.g1.roeMean5y, "%")}</span></div>
          <div class="mismatch-bar"><span class="gate-dots">${Object.values(c.gates).map((g, i) => `<span class="gate-dot ${g.pass ? "ok" : g.pass === false ? "fail" : "warn"}" ${tip(gates[i] + "：" + gateBadgeText(g))}>${i}</span>`).join("")}</span>
          <span class="mtag-wrap">${t.map((x, i) => `<span class="mtag ${x.severity} ${i > 1 ? "extra" : ""}">${esc(x.short)}</span>`).join("")}
          ${t.length > 2 ? `<button class="mtag-more" data-fold="${t.length - 2}" data-tip="${esc(t.map(x => x.short).join("\n"))}">+${t.length - 2} 项提示 ▾</button>` : ""}</span></div></article>`
      }).join("")}</div>`
    : empty("暂无符合条件的记录")
}

function renderPortfolio() {
  const pf = screen.portfolio || {}
  const items = pf.items || []
  const sum = pf.summary
  const ruleTip = pf.rule || "严格正式组合准入：规则内、总分≥80、六关全过且无警告；4–10 只、至少 3 行业、每行业 ≤2 只、单股 ≤25%、单行业 ≤40%、等权合计 100%。"
  const kpiHtml = sum
    ? `<div class="kpi-grid">
        <div class="kpi-box"><div class="k">正式持仓</div><div class="v">${sum.count} 只</div></div>
        <div class="kpi-box"><div class="k">覆盖行业</div><div class="v">${sum.industryCount} 个</div></div>
        <div class="kpi-box"><div class="k">准入标准</div><div class="v">六关全过</div></div>
        <div class="kpi-box"><div class="k">权重合计</div><div class="v">${fmt(sum.totalWeight, "%")}</div></div>
        <div class="kpi-box"><div class="k">平均评分</div><div class="v">${sum.avgScore} 分</div></div>
        <div class="kpi-box"><div class="k">平均 PE</div><div class="v">${fmt(sum.avgPe)}</div></div>
        <div class="kpi-box"><div class="k">平均5年ROE</div><div class="v">${fmt(sum.avgRoe5y, "%")}</div></div>
      </div>`
    : ""
  const metaByCode = Object.fromEntries(items.map(x => [x.code, x]))
  const officialStocks = items.map(x => snapRecords()[x.code]).filter(Boolean)
  const officialHtml = officialStocks.length
    ? cards(officialStocks, { metaByCode })
    : empty(pf.emptyReason || "已核验且六关全部通过、无警告的候选不足以组成分散组合，正式组合暂不配置。")

  const refCodes = screen.highScoreCandidates || []
  const refStocks = refCodes.map(k => snapRecords()[k]).filter(Boolean)
  const refHtml = refStocks.length
    ? `<details class="ref-candidates"><summary>高分打标 / 待核验研究候选（${refStocks.length} 只 · 不纳入正式组合、无配置权重）</summary><p class="sub">以下标的量化总分 ≥ 80 分，但存在未过门槛或待核验/证据不足项，点击任意标的进入独立个股分析页。</p>${cards(refStocks)}</details>`
    : ""

  return `<p class="sub" ${tip(ruleTip)}>正式组合（六关全过 · 无警告 · 等权分散 4–10 只） ⓘ</p>` +
    kpiHtml + officialHtml + refHtml
}

function overview() {
  if (!screen) return
  select("buffettTab", tab)
  const f = screen.funnel
  const market = `<div class="funnel-grid">${["初始股票池", "规则内", ...gates, "评分达 80"].map((k, i) => `<div class="funnel-step${i === 8 ? " final" : ""}"><div class="k">${k}</div><div class="v">${Object.values(f)[i]}</div></div>`).join("")}</div><p class="sub">六关逐项累计通过，最后一项独立统计规则内总分 ≥ 80 分的股票。未核验或证据不足均不计通过。</p>`
  $("buffettView").innerHTML =
    `<p class="sub">估值与收盘价截至 ${esc(screen.meta.asOfDate)} · ${esc(reportLabel())} · 正式组合严格要求六关全过且无警告。点击任意股票前往独立个股分析页。</p>` +
    ({
      funnel: () => market,
      rejected: () => cards((screen.rejectedCases || []).map(k => snapRecords()[k]).filter(Boolean)),
      portfolio: () => renderPortfolio(),
    })[tab]()
}

/**
 * V4 Sector Drawer: stock code analysis input form has been REMOVED per Req 1.
 * Clicking any constituent stock navigates directly to standalone ./stock.html?code=XXXXXX.
 */
function drawer() {
  const el = $("drawer")
  if (!sector) {
    el.inert = true
    el.setAttribute("aria-hidden", "true")
    el.classList.remove("on")
    $("mask").classList.remove("on")
    $("dBody").replaceChildren()
    $("dFilterBar").replaceChildren()
    document.body.style.overflow = ""
    previous?.focus()
    return
  }
  if (el.inert) previous = document.activeElement
  el.inert = false
  el.classList.add("on")
  el.setAttribute("aria-hidden", "false")
  $("mask").classList.add("on")
  document.body.style.overflow = "hidden"

  const ind = sector.boardType === "industry"
  const p5 = sector.periods?.["5"]
  $("dHead").innerHTML = `
    <div class="d-top">
      <span class="board-tag ${ind ? "ind" : "con"}">${ind ? "行业" : "概念"}</span>
      <strong class="d-title">${esc(sector.name)} <small style="font-size:13px;color:var(--faint);font-weight:400">${esc(sector.id)}</small></strong>
      <button class="d-close" id="close" aria-label="关闭">×</button>
    </div>
    <div class="chip-row">
      ${p5 ? `<span class="chip ${p5.netYi >= 0 ? "mint" : ""}">5日主力净额 ${signed(p5.netYi, " 亿")}</span><span class="chip">5日涨跌 ${signed(p5.changePct, "%")}</span>` : ""}
      <span class="chip">连流入 ${sector.inflowStreak} 天 / 连流出 ${sector.outflowStreak} 天</span>
    </div>`
  $("dBody").scrollTop = 0
  $("dFoot").textContent = `东方财富 · 估值截至 ${screen.meta.asOfDate} · ${reportLabel()} · 点击成分股前往独立个股分析页`

  const ids = [...new Set(screen.sectorToStocks[sector.id] || [])]
  const list = ids.map(k => snapRecords()[k]).filter(Boolean).sort((a, b) => b.condition1.totalScore - a.condition1.totalScore || a.code.localeCompare(b.code))
  const group = k => list.filter(s => k === "all" || s.condition1.status === k || (k === "fail" && s.condition1.excludedRule))
  $("dFilterBar").innerHTML = `
    <div class="drawer-controls">
      <div class="switch">${Object.entries({ all: "全部", core: "核心", watch: "观察", fail: "未达标" }).map(([k, l]) => `<button data-group="${k}" aria-pressed="${k === filter}">${l} (${group(k).length})</button>`).join("")}</div>
      <div class="switch" role="group" aria-label="成分股排序">
        <button data-dsort="score" aria-pressed="${dSort === "score"}">概率总分 ↓</button>
        <button data-dsort="divergence" aria-pressed="${dSort === "divergence"}" ${tip("divergenceSort")}>比价背离 ↓（待定）</button>
      </div>
    </div>`
  const sortNotice = dSort === "divergence"
    ? `<p class="sub warn-note">二期指标「日线比价下轨上抬 / 比价背离」暂未启用，当前仍按概率总分展示。</p>`
    : `<p class="sub">流通市值前 20 只可匹配 A 股（按基本面概率总分降序）。点击任意股票进入独立个股分析页；如需直接输入代码查股请使用首页顶部入口。</p>`
  $("dBody").innerHTML = sortNotice + cards(group(filter))
  $("close").focus()
}

async function runStockAnalyze(rawQuery) {
  if (analyzing) return
  const inp = $("homeSearchInput")
  const msg = $("homeSearchMsg")
  const btn = $("homeSearchSubmit")
  const v = validateQuery(rawQuery)
  if (!v.ok) {
    if (msg) { msg.className = "entry-msg err"; msg.textContent = v.msg }
    inp?.focus()
    return
  }
  analyzing = true
  if (inp) inp.disabled = true
  if (btn) { btn.disabled = true; btn.textContent = "分析中…" }
  if (msg) { msg.className = "entry-msg"; msg.textContent = "正在拉取免费五档资金、基本面与筹码仓账比（不消耗 AI 额度）…" }
  try {
    const res = await fetch(BASE + "/api/a-share/stock/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: v.value, includeAi: false }),
      signal: AbortSignal.timeout(28000),
    })
    if (!res.ok) {
      if (res.status === 404) throw Error("未匹配到股票，请输入 6 位代码或完整简称")
      if (res.status === 429) throw Error("并发分析繁忙，请稍后重试")
      throw Error("分析服务暂不可用（HTTP " + res.status + "），请稍后重试")
    }
    const payload = await res.json()
    try {
      sessionStorage.setItem("ashare-v4-stock-" + payload.code, JSON.stringify({ ts: Date.now(), data: payload }))
    } catch {}
    window.location.href = `./stock.html?code=${encodeURIComponent(payload.code)}`
  } catch (err) {
    if (msg) {
      msg.className = "entry-msg err"
      msg.textContent = err.name === "TimeoutError" ? "分析请求超时，请稍后重试" : (err.message || "网络异常，请重试")
    }
  } finally {
    analyzing = false
    if (inp) inp.disabled = false
    if (btn) { btn.disabled = false; btn.textContent = "开始分析 ›" }
  }
}

document.addEventListener("submit", async e => {
  if (e.target?.id === "homeSearchForm") {
    e.preventDefault()
    await runStockAnalyze($("homeSearchInput")?.value)
  }
})

document.addEventListener("click", async e => {
  const b = e.target.closest("button,#mask")
  if (!b) return
  const a = b.dataset
  const group = b.parentElement?.id
  if (b.id === "refreshBtn") return refresh()
  if (a.quickAnalyze) {
    if ($("homeSearchInput")) $("homeSearchInput").value = a.quickAnalyze
    await runStockAnalyze(a.quickAnalyze)
    return
  }
  if (["period", "boardType", "sort"].includes(group)) {
    select(group, b.value)
    if (group === "period") days = +b.value
    if (group === "boardType") type = b.value
    if (group === "sort") sort = b.value
    return rank()
  }
  if (group === "buffettTab") {
    tab = b.value
    return overview()
  }
  if (a.fold) {
    const open = b.closest(".mismatch-bar").classList.toggle("expanded")
    b.textContent = open ? "收起 ▴" : "+" + a.fold + " 项提示 ▾"
    return
  }
  if (!screen) {
    if (a.sector) $("description").textContent = "成分股数据尚未载入，请稍后重试"
    return
  }
  if (a.sector) {
    sector = flow.sectors.find(s => s.id === a.sector)
    filter = "all"
    dSort = "score"
  } else if (a.group) {
    filter = a.group
  } else if (a.dsort) {
    dSort = a.dsort
  } else if (b.id === "mask" || b.id === "close") {
    sector = null
  } else {
    return
  }
  drawer()
})

document.addEventListener("keydown", e => {
  if ($("drawer")?.inert) return
  if (e.key === "Escape") {
    sector = null
    drawer()
  }
})

const box = $("floatingTip")
function hide() {
  if (!box) return
  box.classList.remove("show")
  box.setAttribute("aria-hidden", "true")
}
for (const event of ["pointerover", "focusin"]) {
  document.addEventListener(event, e => {
    const t = e.target.closest("[data-tip]")
    if (!t || !box) return hide()
    const r = t.getBoundingClientRect()
    box.textContent = tips[t.dataset.tip] || t.dataset.tip
    box.classList.add("show")
    box.setAttribute("aria-hidden", "false")
    box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, r.left)) + "px"
    box.style.top = Math.max(8, r.top > box.offsetHeight + 14 ? r.top - box.offsetHeight - 10 : Math.min(innerHeight - box.offsetHeight - 8, r.bottom + 8)) + "px"
  })
}
for (const k of ["scroll", "focusout", "pointerout", "resize"]) window.addEventListener(k, hide, true)

async function load(name, attempt = 0) {
  const url = BASE + "/a-share-data/" + name + ".json" + (name === "sector_flow" ? "?basis=main_f62" : "")
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000), cache: "no-store" })
    if (!res.ok) throw Error()
    const obj = await res.clone().json()
    if (!obj.meta || (name === "sector_flow" && obj.meta.netDefinition !== "main_net_f62")) throw Error()
    try {
      await (await caches.open("ashare-v1")).put(url, res)
    } catch {}
    return obj
  } catch {
    if (attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 900 * (attempt + 1)))
      return load(name, attempt + 1)
    }
    try {
      const old = await (await caches.open("ashare-v1")).match(url)
      if (old) {
        const data = await old.json()
        if (name !== "sector_flow" || data.meta?.netDefinition === "main_net_f62") return { ...data, delayed: true }
      }
    } catch {}
    throw Error()
  }
}

async function refresh() {
  const btn = $("refreshBtn")
  if (btn) btn.disabled = true
  try {
    await Promise.all([
      load("sector_flow")
        .then(x => { flow = x; rank() })
        .catch(() => {
          if (flow) flow.delayed = true
          else $("rankings").innerHTML = empty("板块数据暂不可用，请刷新")
        }),
      load("buffett_screen")
        .then(x => { screen = x; overview() })
        .catch(() => {
          if (screen) screen.delayed = true
          else $("buffettView").innerHTML = empty("选股数据暂不可用，请刷新")
        }),
      load("stock_history")
        .then(x => { historyData = x; renderMiniHistory() })
        .catch(() => {
          if (!historyData) renderMiniHistory()
        }),
    ])
    const st = computeRefreshStatus(flow, screen)
    $("refreshLabel").textContent = st.label
    const dot = $("refreshDot")
    if (dot) dot.classList.toggle("warn", st.delayed)
    if (btn) btn.classList.toggle("delayed", st.delayed)
  } finally {
    if (btn) btn.disabled = false
  }
}

if (typeof window !== "undefined" && !window.__ASHARE_NO_AUTO_INIT__) {
  initAiGuardUi(BASE)
  refresh()
  setInterval(refresh, 1800000)
}
