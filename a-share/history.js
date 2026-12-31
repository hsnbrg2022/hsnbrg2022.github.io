const BASE = window.__ASHARE_API_BASE__ || "https://43.156.93.132"
const $ = id => document.getElementById(id)
const esc = s => String(s ?? "缺失-未核验").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";")
const cleanZero = n => (Number.isFinite(n) && Math.abs(n) < 0.005) ? 0 : n
const fmt = (n, suf = "", dec = 2) => Number.isFinite(n) ? cleanZero(n).toFixed(dec) + suf : "—"
const signed = (n, suf = "", dec = 2) => {
  if (!Number.isFinite(n)) return "—"
  const v = cleanZero(n)
  return (v > 0 ? "+" : "") + v.toFixed(dec) + suf
}
const signCls = n => (!Number.isFinite(n) || Math.abs(n) < 0.005) ? "flat" : n > 0 ? "up" : "down"
const fmtWan = wan => {
  if (!Number.isFinite(wan)) return "待补采"
  const v = cleanZero(wan)
  const s = v > 0 ? "+" : ""
  return Math.abs(v) >= 10000 ? s + (v / 10000).toFixed(2) + " 亿" : s + v.toFixed(0) + " 万"
}

const HISTORY_TIPS = {
  historyPolicy: [
    "分析历史 Top 100 榜单规则与分层更新策略：",
    "• 底层 SQLite 全量持久化所有分析记录，列表按综合评分降序截取前 100 只。",
    "• 所在板块净流入：默认绑定东方财富主行业板块（零额外外网请求，复用 30m 板块快照）。",
    "• Top 100 个股五档资金：盘中每 30 分钟错峰刷新，工作日 15:50 归档收盘日线。",
    "• 基本面估值：工作日 16:05 的日更任务完成后同步最新收盘价与五维评分。",
    "• 仓账比（股东户数）：每日盘后 18:30 低频刷新。",
    "• AI 定性核验：绝不随定时刷新自动重跑，严控模型费用。",
  ].join("\n"),
}

function holderConcentration(s) {
  return Number.isFinite(s.holderRatio) && s.holderRatio < 0
    && Number.isFinite(s.avgHoldAmtChg) && s.avgHoldAmtChg > 0
    && !["ipo_distorted", "missing"].includes(s.cangzhangbiStatus)
}

/**
 * Pure deterministic Top-100 capping, filtering, and multi-dimensional sorting.
 * Exported for unit testing.
 */
export function sortAndFilterHistory(items, {
  metric = "score",
  period = "5",
  desc = true,
  tier = "all",
  query = "",
  smartOnly = false,
  limit = 100,
} = {}) {
  const topPool = [...(items || [])]
    .sort((a, b) => (b.overall?.total ?? 0) - (a.overall?.total ?? 0) || (b.fundamentalScore ?? 0) - (a.fundamentalScore ?? 0) || String(a.code).localeCompare(String(b.code)))
    .slice(0, limit)

  const q = String(query || "").trim().toLowerCase()
  const filtered = topPool.filter(s => {
    if (tier !== "all" && s.overall?.tierCls !== tier) return false
    if (smartOnly && !holderConcentration(s)) {
      return false
    }
    if (q) {
      const hit = String(s.code || "").includes(q)
        || String(s.name || "").toLowerCase().includes(q)
        || String(s.primaryIndustry?.name || "").toLowerCase().includes(q)
        || (s.concepts || []).some(c => String(c.name || "").toLowerCase().includes(q))
      if (!hit) return false
    }
    return true
  })

  const getVal = s => {
    if (metric === "score") return Number.isFinite(s.overall?.total) ? s.overall.total : null
    if (metric === "stockFlow") {
      const v = s.stockFlow?.[period]
      return Number.isFinite(v) ? v : null
    }
    if (metric === "sectorFlow") {
      const v = s.primaryIndustry?.periods?.[period]?.netYi
      return Number.isFinite(v) ? v : null
    }
    return null
  }

  filtered.sort((a, b) => {
    const va = getVal(a), vb = getVal(b)
    // Always push missing/null values to the bottom regardless of sort direction
    if (va === null && vb === null) return (b.overall?.total ?? 0) - (a.overall?.total ?? 0)
    if (va === null) return 1
    if (vb === null) return -1
    const diff = desc ? (vb - va) : (va - vb)
    return diff !== 0 ? diff : (b.overall?.total ?? 0) - (a.overall?.total ?? 0) || String(a.code).localeCompare(String(b.code))
  })
  return { topPool, rows: filtered }
}

let payload = null
let metric = "score", period = "5", desc = true, tier = "all", query = "", smartOnly = false

function setPressed(containerId, val) {
  const el = $(containerId)
  if (!el) return
  for (const b of el.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.value === val))
}

function render() {
  if (!payload) return
  const { topPool, rows } = sortAndFilterHistory(payload.items || [], { metric, period, desc, tier, query, smartOnly, limit: 100 })
  if ($("subnavHistCount")) $("subnavHistCount").textContent = String(topPool.length)

  const tierACnt = topPool.filter(s => (s.overall?.total ?? 0) >= 80).length
  const smartCnt = topPool.filter(holderConcentration).length
  const avgScore = topPool.length ? (topPool.reduce((a, b) => a + (b.overall?.total ?? 0), 0) / topPool.length).toFixed(1) : "0.0"
  const genTime = payload.meta?.generatedAt ? String(payload.meta.generatedAt).slice(5, 16).replace("T", " ") : "—"

  $("histKpis").innerHTML = `
    <div class="hk-box"><div class="k">分析历史池（Top 100 上限）</div><div class="v">${topPool.length} <small style="font-size:13px;color:var(--faint)">/ 100 只</small></div><div class="d">底层累计已分析 ${payload.meta?.totalAnalyzed ?? topPool.length} 只</div></div>
    <div class="hk-box"><div class="k">优选标的（≥ 80 分）</div><div class="v" style="color:var(--mint)">${tierACnt} 只</div><div class="d">榜单平均综合评分 ${avgScore} 分</div></div>
    <div class="hk-box"><div class="k">聪明钱筹码集中（户减额增）</div><div class="v" style="color:var(--gold)">${smartCnt} 只</div><div class="d">股东户数下降且户均金额上升</div></div>
    <div class="hk-box" data-tip="historyPolicy"><div class="k">分层数据同步策略 ⓘ</div><div class="v" style="font-size:16px;margin-top:6px">盘中 30m · 盘后归档</div><div class="d">资金日 ${esc(payload.meta?.tradingDate || "—")} · 发布 ${esc(genTime)}</div></div>
  `

  $("histSortPeriod").style.display = metric === "score" ? "none" : "inline-flex"
  $("histSortDirBtn").textContent = desc ? "降序 ↓" : "升序 ↑"

  const pLbl = period === "1" ? "今日" : period + "日"
  const sfActive = metric === "stockFlow"
  const bfActive = metric === "sectorFlow"

  $("histTableWrap").innerHTML = `
    <table class="hist-table">
      <thead>
        <tr>
          <th style="width:46px">#</th>
          <th>股票 / 代码</th>
          <th class="num ${metric === "score" ? "sorted" : ""}" data-th-sort="score">综合评分 ${metric === "score" ? (desc ? "↓" : "↑") : ""}</th>
          <th>三维度结构<br><small style="font-weight:400;color:var(--faint)">基本 / 资金 / 仓账</small></th>
          <th class="num">现价 / 涨跌</th>
          <th class="num ${sfActive ? "sorted" : ""}" data-th-sort="stockFlow">个股净流入 (${pLbl}) ${sfActive ? (desc ? "↓" : "↑") : ""}</th>
          <th>所属主行业</th>
          <th class="num ${bfActive ? "sorted" : ""}" data-th-sort="sectorFlow">所在板块净流入 (${pLbl}) ${bfActive ? (desc ? "↓" : "↑") : ""}</th>
          <th>仓账比信号</th>
          <th>分析时间</th>
          <th style="text-align:right">操作</th>
        </tr>
      </thead>
      <tbody>
        ${rows.length ? rows.map((s, idx) => {
          const sFlow = s.stockFlow?.[period]
          const bFlow = s.primaryIndustry?.periods?.[period]?.netYi
          const sFlowTip = [
            "个股主力净流入全周期：",
            `• 当日：${fmtWan(s.stockFlow?.["1"])}`,
            `• 3日：${fmtWan(s.stockFlow?.["3"])}`,
            `• 5日：${fmtWan(s.stockFlow?.["5"])}`,
            `• 10日：${fmtWan(s.stockFlow?.["10"])}`,
            `• 20日：${fmtWan(s.stockFlow?.["20"])}`,
          ].join("\n")
          const bFlowTip = [
            `主行业「${s.primaryIndustry?.name || "—"} (${s.primaryIndustry?.id || "—"})」净流入：`,
            `• 当日：${signed(s.primaryIndustry?.periods?.["1"]?.netYi, " 亿")}`,
            `• 3日：${signed(s.primaryIndustry?.periods?.["3"]?.netYi, " 亿")}`,
            `• 5日：${signed(s.primaryIndustry?.periods?.["5"]?.netYi, " 亿")}`,
            `• 10日：${signed(s.primaryIndustry?.periods?.["10"]?.netYi, " 亿")}`,
          ].join("\n")
          const czTxt = s.cangzhangbiStatus === "ipo_distorted" || s.cangzhangbiStatus === "missing"
            ? (s.cangzhangbiLabel || "动态重权").split(" · ")[0]
            : `${s.holderRatio < 0 ? "户" : "户+"}${Number(s.holderRatio ?? 0).toFixed(1)}% · ${s.avgHoldAmtWan ?? "—"}万`
          return `<tr data-href="./stock.html?code=${encodeURIComponent(s.code)}">
            <td style="color:var(--faint)">${idx + 1}</td>
            <td>
              <div class="st-cell"><div>
                <div class="st-name">${esc(s.name)}</div>
                <div class="st-code">${esc(s.secucode || s.code)}</div>
              </div></div>
            </td>
            <td class="num ${metric === "score" ? "sorted-col" : ""}" data-tip="${esc(s.summary100 || "")}">
              <span class="tier-badge ${esc(s.overall?.tierCls || "tier-c")}">${Number(s.overall?.total ?? 0).toFixed(1)} · ${esc(s.overall?.tier || "—")}</span>
            </td>
            <td data-tip="基本面 ${s.fundamentalScore ?? "—"} 分 | 资金面 ${s.capitalScore ?? "重权"} 分${Number.isFinite(s.vpsScore) ? `（量价 VPS ${s.vpsScore} 分）` : ""} | 仓账比 ${s.cangzhangbiScore ?? "重权"} 分">
              <div class="mini-bars">
                <span><i style="width:${s.fundamentalScore || 0}%;background:#79dfbf"></i></span>
                <span><i style="width:${s.capitalScore || 0}%;background:#7aa7ff"></i></span>
                <span><i style="width:${s.cangzhangbiScore || 0}%;background:#eac17a"></i></span>
              </div>
              <div style="font-size:10.5px;color:var(--faint);margin-top:2px">${s.fundamentalScore ?? "—"} / ${Number.isFinite(s.capitalScore) ? s.capitalScore.toFixed(0) : "—"} / ${Number.isFinite(s.cangzhangbiScore) ? s.cangzhangbiScore.toFixed(0) : "—"}</div>
            </td>
            <td class="num">
              <div>${fmt(s.price)}</div>
              <div class="${signCls(s.changePct)}" style="font-size:11.5px">${signed(s.changePct, "%")}</div>
            </td>
            <td class="num ${sfActive ? "sorted-col" : ""}" data-tip="${esc(sFlowTip + (Number.isFinite(s.vpsScore) ? `\n• 量价强度 VPS：${s.vpsScore} 分（${s.quadrantLabel || s.vpsGrade || "—"}）` : ""))}">
              <strong class="${signCls(sFlow)}">${fmtWan(sFlow)}</strong>
              ${s.quadrantCode === "stealth_accum" ? `<div><span class="hist-q-tag ok">似拆单吸筹</span></div>` : s.quadrantCode === "fake_inflow" ? `<div><span class="hist-q-tag high">防假流入</span></div>` : ""}
            </td>
            <td>
              <span class="board-tag ind">${esc(s.primaryIndustry?.name || "—")}</span>
              <div style="font-size:10.5px;color:var(--faint);margin-top:2px">${esc(s.primaryIndustry?.id || "")}</div>
            </td>
            <td class="num ${bfActive ? "sorted-col" : ""}" data-tip="${esc(bFlowTip)}">
              <strong class="${signCls(bFlow)}">${signed(bFlow, " 亿")}</strong>
            </td>
            <td><span class="czb-pill ${esc(s.cangzhangbiStatus || "neutral")}">${esc(czTxt)}</span></td>
            <td style="font-size:11.5px;color:var(--faint);white-space:nowrap">${esc(String(s.analyzedAt || "").slice(5, 16).replace("T", " "))}</td>
            <td style="text-align:right"><a class="action-btn" style="text-decoration:none" href="./stock.html?code=${encodeURIComponent(s.code)}">详情 ›</a></td>
          </tr>`
        }).join("") : `<tr><td colspan="11" style="text-align:center;padding:30px;color:var(--muted)">暂无符合条件的分析历史记录；请返回大A首页输入股票代码发起分析。</td></tr>`}
      </tbody>
    </table>`
}

async function loadHistory() {
  const btn = $("histRefreshBtn")
  if (btn) btn.disabled = true
  try {
    const res = await fetch(BASE + "/a-share-data/stock_history.json", { signal: AbortSignal.timeout(20000), cache: "no-store" })
    if (!res.ok) throw Error("HTTP " + res.status)
    payload = await res.json()
    if ($("histRefreshLabel")) $("histRefreshLabel").textContent = "已同步 · " + String(payload.meta?.generatedAt || "").slice(11, 16)
    render()
  } catch {
    if ($("histRefreshLabel")) $("histRefreshLabel").textContent = "加载失败 · 点击重试"
    if (!payload) $("histTableWrap").innerHTML = `<div class="empty-box">暂未能读取分析历史快照，请点击右上角重试。</div>`
  } finally {
    if (btn) btn.disabled = false
  }
}

if (typeof document !== "undefined") {
  $("histSearch")?.addEventListener("input", e => { query = e.target.value; render() })
  $("histSmartOnly")?.addEventListener("change", e => { smartOnly = e.target.checked; render() })
  $("histSortDirBtn")?.addEventListener("click", () => { desc = !desc; render() })
  $("histRefreshBtn")?.addEventListener("click", loadHistory)

  document.addEventListener("click", e => {
    const th = e.target.closest("[data-th-sort]")
    if (th) {
      const m = th.dataset.thSort
      if (metric === m) desc = !desc
      else { metric = m; desc = true }
      setPressed("histSortMetric", metric)
      render()
      return
    }
    const btn = e.target.closest(".switch button")
    if (btn) {
      const pid = btn.parentElement?.id
      if (pid === "histSortMetric") { metric = btn.value; setPressed(pid, btn.value); render() }
      else if (pid === "histSortPeriod") { period = btn.value; setPressed(pid, btn.value); render() }
      else if (pid === "histTierFilter") { tier = btn.value; setPressed(pid, btn.value); render() }
      return
    }
    const tr = e.target.closest("tr[data-href]")
    if (tr && !e.target.closest("a,button")) {
      window.location.href = tr.dataset.href
    }
  })

  const box = $("floatingTip")
  const hide = () => { if (box) { box.classList.remove("show"); box.setAttribute("aria-hidden", "true") } }
  for (const ev of ["pointerover", "focusin"]) {
    document.addEventListener(ev, e => {
      const t = e.target.closest("[data-tip]")
      if (!t || !box) return hide()
      const r = t.getBoundingClientRect()
      box.textContent = HISTORY_TIPS[t.dataset.tip] || t.dataset.tip
      box.classList.add("show")
      box.setAttribute("aria-hidden", "false")
      box.style.left = Math.max(8, Math.min(window.innerWidth - box.offsetWidth - 8, r.left)) + "px"
      box.style.top = Math.max(8, r.top > box.offsetHeight + 14 ? r.top - box.offsetHeight - 10 : Math.min(window.innerHeight - box.offsetHeight - 8, r.bottom + 8)) + "px"
    })
  }
  if (typeof window !== "undefined") {
    for (const k of ["scroll", "focusout", "pointerout", "resize"]) window.addEventListener(k, hide, true)
    if (!window.__ASHARE_NO_AUTO_INIT__) loadHistory()
  }
}
