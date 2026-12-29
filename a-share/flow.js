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

const tips = {
  dataSource: "数据来源：东方财富公开板块资金流与 F10 财报估值。\n• 资金口径：主力净额（f62 = 超大单 + 大单，单位亿元），已废止四档残差。\n• 周期来源：今日取 f62，5日/10日直取 f164/f174，3/20/60日由日频主力历史累计。\n• 概念清洗：已过滤融资融券、HS300_、昨日首板、微利股、大盘股、深成500等系统标签型伪概念。",
  refreshPolicy: "交易日盘中每半小时刷新（09:35 起、午后 13:05 起），15:05/15:45 归档收盘数据。最新收盘完整显示「已收盘」，午休显示「午间休市」，盘中超 45 分钟未更新、缺失应有收盘或拉取失败时提示延迟/陈旧。",
  boardSystem: "按东方财富行业和概念分类，全部按板块代码去重，并剔除系统标签型伪概念。板块之间可能共享成分股。",
  compositeFormula: "先在同分类、同周期的全量资金流向池（净流入全量 / 净流出全量）内按 Min-Max 归一到 0–100，再按连续天数 45%、净额 35%、涨跌幅 20% 加权。切换排序方式不改变同一板块综合分。历史回填期间连续天数按已知下限计算。",
  streakRule: "按每日主力净额沿可信交易日历从最新交易日向前连续回溯：流入严格大于 1 亿元，流出严格小于 −1 亿元，等于阈值或遇交易日缺口即中断。≥ 表示受历史长度或日历缺口限制的已知下限。",
  netFlowDef: "东方财富主力净额 = 超大单净额 + 大单净额（单位：亿元）。今日取 f62，5 日和 10 日取 f164 和 f174，其他周期按交易日累加。",
  cond1: "满分 100，80 分起为核心，60 分起为观察。仅作研究参考，分数不代表收益概率。",
  cond2: "二期待定，当前未参与筛选。",
  divergenceSort: "二期指标「日线比价下轨上抬 / 比价背离」尚未启用，当前按概率总分排序。",
  buffettFramework: "从估值、盈利、现金流、护城河、成长及非对称风险收益六方面核验。正式组合严格要求六关全部通过且无警告，高分打标候选单独列示不赋权重。",
  universeRule: "ST、退市风险警示及银行、保险、证券、多元金融不纳入候选，仍可手动查询。",
  sourcePriority: "东方财富公开报表、估值和板块归属。最新三季报按 4/3 年化（若为年报则直接使用实际值），未核验或证据不足项不授予相应通过状态。",
  scoreConflictRule: "候选评级与正式组合分离：总分 ≥ 80 且存在单项未过或待核验时，保留「核心」评级并完整打标提示；正式组合必须六关全部通过且零警告，并满足 4–10 只、≥3 行业、单股 ≤25%、单行业 ≤40% 分散约束。",
}
const tip = s => `tabindex="0" data-tip="${esc(s)}"`

const QUICK_PICKS = [
  { code: "600519", label: "贵州茅台 600519" },
  { code: "300750", label: "宁德时代 300750" },
  { code: "000858", label: "五粮液 000858" },
]

// P1-6: Separate immutable published snapshot (screen.stocks) from live manual analyses (manualRecords)
let flow, screen, sector, stock, stockSource = "snapshot"
let filter = "all", dSort = "score", tab = "portfolio", days = 5, sort = "flow", type = "all"
let manual = [], manualRecords = {}, previous, analyzing = false

try {
  manual = JSON.parse(localStorage.getItem("ashare-picks-v1") || "[]").filter(x => /^\d{6}$/.test(x.code))
} catch {}

const snapRecords = () => screen?.stocks || {}
const getManualRecord = code => manualRecords[code] || snapRecords()[code] || null
const getActiveStock = () => {
  if (!stock) return null
  return stockSource === "manual" ? getManualRecord(stock) : (snapRecords()[stock] || manualRecords[stock] || null)
}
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
    day: d.getUTCDay(), // 0=Sun, 6=Sat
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

/**
 * P1-1: Strict Beijing-time trading-session & expected-close status classifier.
 * - Separates collector heartbeat from market holiday / session truth (never treats a heartbeat as holiday proof!).
 * - Exact 15:00 close boundary (14:58/14:59 is intraday!).
 * - Accounts for post-lunch 13:00–13:15 scheduled refresh window (13:05 cron) to avoid false alarms at 13:01.
 * - Flags missing expected closes (e.g. Dec 29 16:00 with Dec 25 data) as stale/delayed.
 */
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

  // 1. Weekend: expect Friday's closed archive (or last non-holiday weekday)
  if (isWeekend) {
    const exp = expectedClosedOnOrBefore(latestFridayYmd(nowBj))
    if (asOfBj.ymd >= exp && isArchiveClosed) {
      return { label: "已收盘 · " + shortTime, delayed: false }
    }
    return { label: "数据陈旧 · " + shortTime, delayed: true }
  }

  // 2. Explicit confirmed weekday exchange holiday
  if (knownHolidays.has(nowBj.ymd)) {
    const prevWd = previousWeekdayYmd(nowBj)
    const exp = expectedClosedOnOrBefore(prevWd)
    if (asOfBj.ymd >= exp && isArchiveClosed) {
      return { label: "休市 · " + shortTime, delayed: false }
    }
    return { label: "数据陈旧 · " + shortTime, delayed: true }
  }

  // 3. Weekday pre-open (< 09:30) or opening grace window (09:30–09:45 before 09:35 job finishes)
  if (nowBj.hm < 9 * 60 + 45) {
    if (asOfBj.ymd === nowBj.ymd && nowMs - asOfMs <= 45 * 60000) {
      return { label: "盘中 30m · " + shortTime, delayed: false }
    }
    const prevWd = previousWeekdayYmd(nowBj)
    const exp = expectedClosedOnOrBefore(prevWd)
    if (asOfBj.ymd >= exp && isArchiveClosed) {
      return { label: "已收盘 · " + shortTime, delayed: false }
    }
    return { label: "数据陈旧 · " + shortTime, delayed: true }
  }

  // 4. Weekday after market close (>= 15:00)
  if (nowBj.hm >= 15 * 60) {
    if (asOfBj.ymd === nowBj.ymd && isArchiveClosed) {
      return { label: "已收盘 · " + shortTime, delayed: false }
    }
    // 15:00–15:15 grace window while 15:05 closing run executes
    if (nowBj.hm < 15 * 60 + 15 && asOfBj.ymd === nowBj.ymd && asOfBj.hm >= 14 * 60 + 25) {
      return { label: "盘中 30m · " + shortTime, delayed: false }
    }
    if (asOfBj.ymd < nowBj.ymd) {
      return { label: "数据陈旧 · " + shortTime, delayed: true }
    }
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }

  // 5. Lunch break (11:30–13:00): normal only if we have today's late-morning snapshot (>= 11:20)
  if (nowBj.hm >= 11 * 60 + 30 && nowBj.hm < 13 * 60) {
    if (asOfBj.ymd === nowBj.ymd && asOfBj.hm >= 11 * 60 + 20) {
      return { label: "午间休市 · " + shortTime, delayed: false }
    }
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }

  // 6. Afternoon post-lunch grace window (13:00–13:15, scheduled 13:05 run)
  if (nowBj.hm >= 13 * 60 && nowBj.hm < 13 * 60 + 15) {
    if (asOfBj.ymd === nowBj.ymd && asOfBj.hm >= 11 * 60 + 20) {
      return { label: "盘中 30m · " + shortTime, delayed: false }
    }
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }

  // 7. Active intraday trading (09:45–11:30 or 13:15–15:00): MUST be today's data and <= 45 min old
  if (asOfBj.ymd !== nowBj.ymd || nowMs - asOfMs > 45 * 60000) {
    return { label: "数据延迟 · " + shortTime, delayed: true }
  }
  return { label: "盘中 30m · " + shortTime, delayed: false }
}

/**
 * P1.1: Precompute invariant compositeScore per sector over full flow-direction pools
 * BEFORE sort mode or TOP 10 slicing.
 */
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
  $("description").textContent = `${flow.meta.tradingDate} · ${days === 1 ? "当日" : days + " 日累计"} · 主力净额（亿元） · 覆盖 ${rows.length}/${scope.length} 个板块${partialNote} · 可确认连续天数 ${exactCnt}/${rows.length}${lowerBoundNote}${calWarn} · 强度条按各榜独立缩放 · 点击板块查看成分股`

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

const form = () => `<form class="add-stock-bar" novalidate>
  <div class="add-row">
    <input class="add-input" required maxlength="24" aria-label="股票代码或简称" placeholder="6 位代码或完整简称">
    <button type="submit" class="add-btn">添加分析</button>
  </div>
  <div class="quick-picks">
    <span>快捷试算：</span>
    ${QUICK_PICKS.map(p => `<button type="button" class="qpick" data-qpick="${p.code}">${esc(p.label)}</button>`).join("")}
  </div>
  <span class="add-msg" role="status"></span>
</form>`

const gates = ["估值保护", "盈利确定性", "现金流质量", "护城河", "成长可见性", "非对称结构"]
const rules = [
  "正 PE ≤15 或五年分位 ≤30%，PE ≤20 可得 10 分。",
  "五年 ROE 均值 ≥15%，标准差 ≤5。负债率低于 70%、扣非占比至少 80% 为辅助检查。",
  "经营现金流 / 归母净利均值 ≥1，近三年自由现金流均正，应收增速未连续三年超营收。",
  "核验品牌、成本、网络或特许壁垒。",
  "营收、归母净利、机构预期增速达到 7% 或行业未衰退，至少满足两项。",
  "比较下行风险与上行空间，区分通过 / 未过 / 证据不足 / 待核验，不另计分。",
]

function gateBadgeText(g) {
  if (g.pass === true) return "通过"
  if (g.pass === false) return "未过"
  return g.evidenceStatus === "insufficient_evidence" ? "证据不足" : "待核验"
}

function cards(items, { metaByCode = null, sourceKind = "snapshot" } = {}) {
  return items.length
    ? `<div class="stock-card-list">${items.map(s => {
        const c = s.condition1
        const t = c.mismatchTags
        const pm = metaByCode?.[s.code]
        const badgeRow = pm
          ? `<div class="portfolio-meta"><span class="role-badge core">${esc(pm.tier || "六关全过")}</span><span class="role-badge">${esc(pm.role || "核心等权配置")}</span><strong class="pf-weight">${fmt(pm.weight, "%")}</strong></div>`
          : (sourceKind === "manual" && s.reviewDelayed
            ? `<div class="portfolio-meta"><span class="role-badge watch">AI 核验失败 · 展示量化快照 (${esc(s.asOfDate)})</span><button type="button" class="qpick" data-retry-manual="${s.code}">重试核验</button></div>`
            : (sourceKind === "manual" && s.analyzedAt
              ? `<div class="portfolio-meta"><span class="role-badge core">手动实时核验 · ${esc(s.analyzedAt.slice(11, 16))}</span></div>`
              : ""))
        return `<article class="stock-item">${badgeRow}<button class="si-top" data-stock="${s.code}" data-src="${sourceKind}"><span class="si-name">${esc(s.name)} <small>${s.code} · ${esc(s.industry)}</small></span><strong>${c.grade} · ${c.totalScore} 分 ›</strong></button>
          <div class="si-mid"><span>收盘 ${fmt(s.price)}</span><span class="${signCls(s.changePct)}">${signed(s.changePct, "%")}</span><span>PE ${fmt(c.gates.g0.peTtm)}</span><span>ROE ${fmt(c.gates.g1.roeMean5y, "%")}</span></div>
          <div class="mismatch-bar"><span class="gate-dots">${Object.values(c.gates).map((g, i) => `<span class="gate-dot ${g.pass ? "ok" : g.pass === false ? "fail" : "warn"}" ${tip(gates[i] + "：" + gateBadgeText(g))}>${i}</span>`).join("")}</span>
          <span class="mtag-wrap">${t.map((x, i) => `<span class="mtag ${x.severity} ${i > 1 ? "extra" : ""}">${esc(x.short)}</span>`).join("")}
          ${t.length > 2 ? `<button class="mtag-more" data-fold="${t.length - 2}" data-tip="${esc(t.map(x => x.short).join("\n"))}">+${t.length - 2} 项提示 ▾</button>` : ""}</span></div>
          ${sourceKind === "manual" && manual.some(x => x.code === s.code) ? `<button class="rm-manual-btn" data-remove="${s.code}">移除自选</button>` : ""}</article>`
      }).join("")}</div>`
    : empty("暂无符合条件的记录")
}

/**
 * P0-1 & P1-6: Official portfolio strictly renders from immutable published snapshot (snapRecords).
 * High-score tagged candidates are separated visually with NO portfolio weights.
 */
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
    ? cards(officialStocks, { metaByCode, sourceKind: "snapshot" })
    : empty(pf.emptyReason || "已核验且六关全部通过、无警告的候选不足以组成分散组合，正式组合暂不配置。")

  const refCodes = screen.highScoreCandidates || []
  const refStocks = refCodes.map(k => snapRecords()[k]).filter(Boolean)
  const refHtml = refStocks.length
    ? `<details class="ref-candidates"><summary>高分打标 / 待核验研究候选（${refStocks.length} 只 · 不纳入正式组合、无配置权重）</summary><p class="sub">以下标的量化总分 ≥ 80 分，但存在未过门槛或待核验/证据不足项，仅作研究观察参考，不赋予正式组合权重。</p>${cards(refStocks, { sourceKind: "snapshot" })}</details>`
    : ""

  return `<p class="sub" ${tip(ruleTip)}>正式组合（六关全过 · 无警告 · 等权分散 4–10 只） ⓘ</p>` +
    kpiHtml + officialHtml + refHtml
}

function overview() {
  if (!screen) return
  select("buffettTab", tab)
  $("manualTabBtn").textContent = "手动分析池 (" + manual.length + ")"
  const f = screen.funnel
  const market = `<div class="funnel-grid">${["初始股票池", "规则内", ...gates, "评分达 80"].map((k, i) => `<div class="funnel-step${i === 8 ? " final" : ""}"><div class="k">${k}</div><div class="v">${Object.values(f)[i]}</div></div>`).join("")}</div><p class="sub">六关逐项累计通过，最后一项独立统计规则内总分 ≥ 80 分的股票。未核验或证据不足均不计通过。</p>`
  $("buffettView").innerHTML =
    `<p class="sub">估值与收盘价截至 ${esc(screen.meta.asOfDate)} · ${esc(reportLabel())} · 正式组合严格要求六关全过且无警告，高分打标候选与手动试算均单独隔离展示。分数不代表获利概率。</p>` +
    ({
      manual: () => form() + cards(manual.map(x => getManualRecord(x.code)).filter(Boolean), { sourceKind: "manual" }) +
        manual.filter(x => !getManualRecord(x.code)).map(x => `<p class="sub">${esc(x.code)} · 暂无快照 <button class="qpick" data-retry-manual="${esc(x.code)}">手动核验</button> <button class="qpick" data-remove="${esc(x.code)}">移除自选</button></p>`).join(""),
      funnel: () => market,
      rejected: () => cards((screen.rejectedCases || []).map(k => snapRecords()[k]).filter(Boolean), { sourceKind: "snapshot" }),
      portfolio: () => renderPortfolio(),
    })[tab]()
}

function drawer() {
  const el = $("drawer")
  if (!stock && !sector) {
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
  const s = getActiveStock()
  $("dHead").innerHTML = `<div class="d-top">${stock && sector ? '<button class="d-back" id="back">‹ 返回</button>' : ""}<strong class="d-title">${esc(s ? s.name + " " + s.code : sector?.name)}</strong><button class="d-close" id="close" aria-label="关闭">×</button></div>`
  $("dBody").scrollTop = 0
  $("dFilterBar").innerHTML = ""
  $("dFoot").textContent = `东方财富 · 估值截至 ${screen.meta.asOfDate} · ${reportLabel()} · 比价背离待定`

  if (s) {
    const c = s.condition1
    const g = Object.values(c.gates)
    const t = c.mismatchTags
    const fields = {
      peTtm: "PE (TTM)",
      pePct5y: "五年分位 %",
      industryAvgPe: "同行正 PE 均值",
      roeMean5y: "五年 ROE 均值 %",
      roeStd5y: "标准差",
      debt: "资产负债率 %",
      regular: "扣非占比 %",
      ocfToNpMean: "经营现金流 / 归母净利",
      fcfByYear: "自由现金流（亿元）",
      arOverRev3y: "应收增速连续三年超营收",
      description: "壁垒",
      revCagr: "营收复合增长 %",
      npCagr: "归母净利复合增长 %",
      consensusNpCagr2627: "机构预期增长 %",
      downside: "下行风险",
      upside: "上行空间",
    }
    // P2-1: Strictly separate buffettQuote and deepSeekComment — NEVER duplicate comment into quote!
    const dsComment = c.deepSeekComment && c.deepSeekComment !== "缺失-未核验" ? c.deepSeekComment : null
    const hasDistinctQuote = Boolean(
      c.buffettQuote &&
      c.buffettQuote !== "缺失-未核验" &&
      c.buffettQuote !== dsComment
    )
    const needsAi = s.reviewDelayed || g[3].source === "缺失-未核验" || g[5].pass === null || !hasDistinctQuote
    const versionChip = stockSource === "manual" && s.analyzedAt
      ? `<span class="chip tbd">手动实时核验 · ${esc(s.analyzedAt.slice(5, 16).replace("T", " "))}</span>`
      : `<span class="chip">公开快照 · ${esc(s.asOfDate)}</span>`

    const delayedNotice = s.reviewDelayed
      ? `<div class="warn-note">本次 AI 定性核验未成功（模型服务暂不可用），以下保留截至 ${esc(s.asOfDate)} 的可用量化财报数据，不改变正式组合快照。请点击下方按钮重试。</div>`
      : (stockSource === "manual" && s.analyzedAt
        ? `<div class="sub" style="margin:0 0 10px">注：当前为手动按需实时核验结果，独立于已发布的正式组合快照（截至 ${esc(screen.meta.asOfDate)}）。</div>`
        : "")

    $("dHead").innerHTML += `<div class="chip-row"><span class="chip mint">${c.grade} · ${c.totalScore} 分</span><span class="chip">${esc(s.industry)} · 收盘 ${fmt(s.price)} 元</span>${versionChip}<span class="chip">${t.length} 项提示</span></div>`
    $("dBody").innerHTML =
      delayedNotice +
      `<div class="quote-banner buffett-quote">
        <div class="ql">巴菲特口吻一句话 · AI 模拟价值视角</div>
        <div class="qt${hasDistinctQuote ? "" : " muted-quote"}">${hasDistinctQuote ? "“" + esc(c.buffettQuote) + "”" : "暂未生成独立巴菲特风格短评（不复制 DeepSeek 观察）"}</div>
        <div class="ds-obs"><b>DeepSeek 观察：</b>${esc(dsComment || "尚未完成 AI 定性核验")}</div>
        ${needsAi ? `<div style="margin-top:10px"><button class="add-btn" data-ai="${s.code}">${s.reviewDelayed ? "重试 AI 核验" : g[3].source === "缺失-未核验" ? "按需核验护城河与非对称风险" : "按需刷新定性核验"}</button></div>` : ""}
      </div>` +
      (t.length ? `<details ${t.length <= 2 ? "open" : ""}><summary>不符合项与待核验项（${t.length}）</summary>${t.map(x => `<p>${esc(x.gate)} · ${esc(x.detail)}</p>`).join("")}</details>` : "") +
      `<div class="detail-block"><h3 ${tip("cond1")}>五维评分卡 · ${c.totalScore} / 100</h3>${[0, 1, 2, 4, 3].map((j, i) => {
        const a = Object.values(c.scores)[i]
        const b = [20, 30, 25, 15, 10][i]
        return `<div class="scorecard-row"><span>${gates[j]}</span><div class="sc-bar"><i style="width:${(100 * a) / b}%"></i></div><span>${a} / ${b}</span></div>`
      }).join("")}</div>
      <div class="detail-block">${g.map((v, i) => `<div class="gate-item"><div class="gate-head"><b ${tip(rules[i])}>第 ${i} 关 · ${gates[i]} ⓘ</b><span class="mtag ${v.pass ? "ok" : v.pass === false ? "high" : "mid"}">${gateBadgeText(v)}</span></div>
      ${Object.entries(v).filter(([k]) => fields[k]).map(([k, x]) => `<div class="gate-kv">${fields[k]}　<b>${esc(k === "fcfByYear" ? Object.entries(x).map(([y, z]) => y + " 年 " + z).join(" / ") : typeof x === "boolean" ? (x ? "是" : "否") : x)}</b></div>`).join("")}
      <div class="gate-src">${esc(v.source)} ${v.isAnnualizedEstimate || v.is2026Estimate ? "· " + esc(v.estimateLabel || reportLabel()) : ""}</div></div>`).join("")}</div>`
  } else {
    const ids = [...new Set([...manual.filter(x => x.sector === sector.id).map(x => x.code), ...(screen.sectorToStocks[sector.id] || [])])]
    const list = ids.map(k => snapRecords()[k] || manualRecords[k]).filter(Boolean).sort((a, b) => b.condition1.totalScore - a.condition1.totalScore || a.code.localeCompare(b.code))
    const group = k => list.filter(s => k === "all" || s.condition1.status === k || (k === "fail" && s.condition1.excludedRule))
    $("dFilterBar").innerHTML =
      form() +
      `<div class="drawer-controls">
        <div class="switch">${Object.entries({ all: "全部", core: "核心", watch: "观察", fail: "未达标" }).map(([k, l]) => `<button data-group="${k}" aria-pressed="${k === filter}">${l} (${group(k).length})</button>`).join("")}</div>
        <div class="switch" role="group" aria-label="成分股排序">
          <button data-dsort="score" aria-pressed="${dSort === "score"}">概率总分 ↓</button>
          <button data-dsort="divergence" aria-pressed="${dSort === "divergence"}" ${tip("divergenceSort")}>比价背离 ↓（待定）</button>
        </div>
      </div>`
    const sortNotice = dSort === "divergence"
      ? `<p class="sub warn-note">二期指标「日线比价下轨上抬 / 比价背离」暂未启用，当前仍按概率总分展示（预留二期扩展位）。</p>`
      : `<p class="sub">流通市值前 20 只，当前按概率总分降序 · 仅收录可匹配 A 股。风险警示及高杠杆金融股标记排除。</p>`
    $("dBody").innerHTML = sortNotice + cards(group(filter), { sourceKind: "snapshot" })
  }
  $("close").focus()
}

function save() {
  try {
    localStorage.setItem("ashare-picks-v1", JSON.stringify(manual))
  } catch {}
}

export function validateQuery(raw) {
  const q = String(raw || "").trim()
  if (!q) return { ok: false, msg: "请输入 6 位股票代码或完整简称" }
  if (/^\d+$/.test(q) && q.length !== 6) return { ok: false, msg: "股票代码须为 6 位数字" }
  if (q.length > 24) return { ok: false, msg: "输入过长，请输入 6 位代码或简称" }
  return { ok: true, value: q }
}

async function analyze(query) {
  const res = await fetch(BASE + "/api/a-share/buffett/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, sectorId: sector?.id }),
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) {
    if (res.status === 404) throw Error("未匹配到股票，请输入 6 位代码或完整简称")
    if (res.status === 429) throw Error("并发核验繁忙，请稍后重试")
    throw Error("服务暂不可用（HTTP " + res.status + "），请稍后重试")
  }
  return res.json()
}

function setFormBusy(f, busy) {
  if (!f) return
  for (const el of f.querySelectorAll("button, input")) el.disabled = busy
}

/**
 * P2-2: Unified manual & quick-pick submission handler with in-flight guard,
 * input validation, HTTP 404/429/timeout handling, and reviewDelayed detection.
 */
async function runManualForm(f, overrideQuery = null) {
  if (analyzing) return
  const inp = f.querySelector("input")
  const m = f.querySelector(".add-msg")
  const raw = overrideQuery !== null ? overrideQuery : inp.value
  if (overrideQuery !== null) inp.value = overrideQuery
  const v = validateQuery(raw)
  if (!v.ok) {
    m.classList.add("err")
    m.textContent = v.msg
    inp.focus()
    return
  }
  analyzing = true
  setFormBusy(f, true)
  m.classList.remove("err")
  m.textContent = "正在核验财报与经营资料…"
  const id = sector?.id
  try {
    const s = await analyze(v.value)
    // P1-6: Store strictly in manualRecords (never mutating published screen.stocks!)
    manualRecords[s.code] = s
    manual = [{ code: s.code, sector: id }, ...manual.filter(x => x.code !== s.code)]
    save()
    const connected = f.isConnected
    if (s.reviewDelayed) {
      m.classList.add("err")
      m.textContent = `AI 定性核验未成功，已保留截至 ${s.asOfDate} 的量化数据，可在详情页重试。`
    } else {
      m.textContent = `已完成 ${s.name} (${s.code}) 核验`
    }
    overview()
    if (connected) {
      stock = s.code
      stockSource = "manual"
      drawer()
    }
  } catch (err) {
    m.classList.add("err")
    m.textContent = err.name === "TimeoutError" ? "核验超时，请点击重试" : (err.message || "网络异常，请重试")
  } finally {
    analyzing = false
    setFormBusy(f, false)
  }
}

document.addEventListener("submit", async e => {
  e.preventDefault()
  await runManualForm(e.target)
})

document.addEventListener("click", async e => {
  const b = e.target.closest("button,#mask")
  if (!b) return
  const a = b.dataset
  const group = b.parentElement?.id
  if (b.id === "refreshBtn") return refresh()
  if (a.qpick) {
    const f = b.closest("form")
    if (f) await runManualForm(f, a.qpick)
    return
  }
  if (a.retryManual) {
    if (analyzing) return
    analyzing = true
    b.disabled = true
    b.textContent = "正在重试…"
    try {
      const s = await analyze(a.retryManual)
      manualRecords[s.code] = s
      overview()
    } catch {
      b.disabled = false
      b.textContent = "重试失败，再试"
    } finally {
      analyzing = false
    }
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
  if (a.remove) {
    manual = manual.filter(x => x.code !== a.remove)
    delete manualRecords[a.remove]
    save()
    overview()
    if (sector) drawer()
    return
  }
  if (a.ai) {
    if (analyzing) return
    analyzing = true
    b.disabled = true
    b.textContent = "正在核验…"
    try {
      const s = await analyze(a.ai)
      manualRecords[s.code] = s
      overview()
      if (stock === s.code) { stockSource = "manual"; drawer() }
    } catch (err) {
      b.disabled = false
      b.textContent = err.name === "TimeoutError" ? "核验超时，点击重试" : (err.message || "暂未取得资料，点击重试")
    } finally {
      analyzing = false
    }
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
  } else if (a.stock) {
    stock = a.stock
    stockSource = a.src || "snapshot"
  } else if (b.id === "back") {
    stock = null
  } else if (b.id === "mask" || b.id === "close") {
    stock = sector = null
  } else {
    return
  }
  drawer()
})

document.addEventListener("keydown", e => {
  if ($("drawer").inert) return
  if (e.key === "Escape") {
    stock = sector = null
    drawer()
  }
  if (e.key === "Tab") {
    const all = [...$("drawer").querySelectorAll("input,button:not(:disabled),[tabindex='0']")].filter(x => x.getClientRects().length)
    if (document.activeElement === (e.shiftKey ? all[0] : all.at(-1))) {
      e.preventDefault()
      ;(e.shiftKey ? all.at(-1) : all[0]).focus()
    }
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
        .then(x => {
          flow = x
          rank()
        })
        .catch(() => {
          if (flow) flow.delayed = true
          else $("rankings").innerHTML = empty("板块数据暂不可用，请刷新")
        }),
      load("buffett_screen")
        .then(x => {
          // P1-6: Keep published snapshot clean and never overwrite screen.stocks with manualRecords
          screen = x
          overview()
        })
        .catch(() => {
          if (screen) screen.delayed = true
          else $("buffettView").innerHTML = empty("选股数据暂不可用，请刷新")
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
  // Background refresh must never initiate a paid analysis.
}

if (typeof window !== "undefined" && !window.__ASHARE_NO_AUTO_INIT__) {
  refresh()
  setInterval(refresh, 1800000)
}
