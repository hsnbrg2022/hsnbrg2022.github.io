/**
 * 功能 2：主流题材 · 五问六有框架前端模块（独立 ES Module，零修改 flow.js）
 * - 读取 GET /a-share-data/theme_screen.json（极速静态快照，零等待渲染）
 * - 支持 POST /api/a-share/themes/analyze 交互式 DeepSeek 实时五问研判
 * - 复用全局 #floatingTip 悬浮说明气泡与 ./stock.html?code= 独立个股跳转
 */

import { initAiGuardUi, postExplicitAi, refreshBudgetBadge } from "./ai-auth.js?v=20270102-aiguard1"

const BASE = window.__ASHARE_API_BASE__ || "https://43.156.93.132"
const $ = id => document.getElementById(id)
const esc = s => String(s ?? "缺失-未核验").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";")
const numOk = n => typeof n === "number" && Number.isFinite(n)
const fmt = (n, s = "", d = 2) => numOk(n) ? n.toFixed(d) + s : "缺失-未核验"
const signed = (n, s = "", d = 2) => numOk(n) ? (n > 0 ? "+" : "") + n.toFixed(d) + s : "缺失-未核验"
const signCls = n => numOk(n) ? (n > 0 ? "up" : n < 0 ? "down" : "") : ""
const tip = s => `tabindex="0" data-tip="${esc(s)}"`

let themeData = null
let viewTab = "cards"
let verdictFilter = "all"
let aiBusy = false

const FIVE_Q_META = [
  ["catalyst", "1 催化"],
  ["magnitude", "2 量级"],
  ["space", "3 空间"],
  ["expectation", "4 预期"],
  ["sentiment", "5 情绪"],
]

const SIX_H_META = [
  ["width", "宽度"],
  ["strength", "强度"],
  ["capacity", "容量"],
  ["elasticity", "弹性"],
  ["height", "高度"],
  ["turnover", "换手"],
]

function selectSwitch(id, value) {
  const host = $(id)
  if (!host) return
  for (const b of host.querySelectorAll("button")) {
    b.setAttribute("aria-pressed", String(b.value === value))
  }
}

function sixStatusCls(st) {
  if (st === "达标") return "pass"
  if (st === "部分达标") return "weak"
  if (st === "未达标") return "fail"
  return "miss"
}

function fiveVerdictCls(v) {
  if (v === "pass") return "pass"
  if (v === "weak") return "weak"
  if (v === "fail") return "fail"
  return "miss"
}

function fiveVerdictLabel(v) {
  if (v === "pass") return "通过 (1.0)"
  if (v === "weak") return "弱 (0.5)"
  if (v === "fail") return "不通过 (0)"
  return "证据不足 (0)"
}

function sixPillarTip(key, obj) {
  if (!obj) return "缺失-未核验"
  switch (key) {
    case "width":
      return `有宽度 [${obj.status}]\nT日涨停 ${obj.ztCount} 只（占全市场 ${fmt(obj.ztSharePct, "%")}）\n当前档位门槛：≥${obj.thresholdCount ?? "?"}只 或 占比≥${obj.thresholdSharePct ?? "?"}%`
    case "strength":
      return `有强度 [${obj.status}]\n竞价一字 ${obj.auctionOneWordCount} 只（全天一字 ${obj.fullDayOneWordCount} 只，要求≥${obj.requiredOneWord}）\n最大封单 ${fmt(obj.maxSealYi, "亿")}（${obj.maxSealStock || "无"}）\n来源：${obj.maxSealSource || "缺失-未核验"}`
    case "capacity": {
      const q = (obj.qualifiedStocks || []).slice(0, 3).map(x => `${x.name}(自由流通${fmt(x.freeCircMvYi, "亿", 1)},${signed(x.changePct, "%")})`).join("、") || "无达标容量票"
      const inst = (obj.lhbInstStocks || []).slice(0, 3).map(x => `${x.name}(机构+${fmt(x.netBuyYi, "亿")})`).join("、") || "无龙虎榜机构净买"
      return `有容量 [${obj.status}]\n自由流通市值门槛 ≥${obj.thresholdFreeMvYi ?? "?"}亿\n达标中军：${q}\n龙虎榜机构：${inst}`
    }
    case "elasticity":
      return `有弹性 [${obj.status}]\n有效载体：${(obj.carriers || []).join(" + ") || "无共振"}\n主板连板 ${obj.mainboardLbcCount} 只｜20cm涨停 ${obj.cm20ZtCount} 只｜30cm大涨 ${obj.cm30StrongCount} 只｜可转债≥10% ${(obj.cbStrong || []).length} 只`
    case "height": {
      const r5 = obj.bestRank5d ? `第${obj.bestRank5d.rank}名 ${obj.bestRank5d.name}(+${obj.bestRank5d.gainPct}%)` : "无"
      const r10 = obj.bestRank10d ? `第${obj.bestRank10d.rank}名 ${obj.bestRank10d.name}(+${obj.bestRank10d.gainPct}%)` : "无"
      const db = (obj.rapidDoublers || []).map(x => `${x.name}(${x.tradingDays}日+${x.gainPct}%)`).join("、") || "无"
      return `有高度 [${obj.status}]\n板块最高连板：${obj.maxLbc} 板（突破市场压制：${obj.brokeMarketCeiling ? "是" : "否"}）\n快速翻倍股：${db}\n5日最佳：${r5}\n10日最佳：${r10}`
    }
    case "turnover": {
      const b = (obj.buyableLeaders || []).slice(0, 3).map(x => `${x.name}(${x.lbc}板,换手${fmt(x.turnoverRateF, "%")})`).join("、") || (obj.allFrontOneWord ? "前排全一字无买点" : "无")
      return `有换手 [${obj.status}]\n可买换手高标：${b}`
    }
    default:
      return String(obj.status || "缺失-未核验")
  }
}

function renderKpis() {
  const host = $("themeKpiBar")
  if (!host) return
  const mkt = themeData?.marketSnapshot
  const bf = themeData?.brokenBoardFeedback
  if (!mkt) {
    host.innerHTML = ""
    return
  }
  const tier = mkt.turnoverTier || {}
  const topLbcStr = (mkt.topLbcStocks || []).slice(0, 3).map(s => s.name).join(" / ") || "无连板"
  const rebounds = (bf?.reboundStocks || []).map(x => x.name).join("、")
  const bfShort = bf?.downgradeTriggered
    ? "负向核杀 · 降权"
    : String(bf?.summarySignal || "").startsWith("正向")
      ? "正向承接"
      : String(bf?.summarySignal || "").startsWith("中性")
        ? "中性分歧"
        : "缺失-未核验"
  const bfCls = bf?.downgradeTriggered ? "neg" : bfShort === "正向承接" ? "pos" : "warn"

  host.innerHTML = `
    <div class="kpi-box" ${tip("近5日沪深两市成交额：\n" + (mkt.dailyTurnovers || []).map(x => `${x.date}：${fmt(x.shSzAmountYi, "亿")}`).join("\n"))}>
      <div class="k">沪深两市成交额</div>
      <div class="v">${numOk(mkt.targetShSzAmountYi) ? mkt.targetShSzAmountYi.toLocaleString("zh-CN", { maximumFractionDigits: 1 }) + "亿" : "缺失-未核验"}</div>
      <div class="s">${esc(tier.label || "档位待定")}</div>
    </div>
    <div class="kpi-box">
      <div class="k">非ST涨跌停 / 炸板率</div>
      <div class="v"><span class="up">${mkt.ztCountNonSt ?? 0}涨</span> / <span class="down">${mkt.dtCountNonSt ?? 0}跌</span></div>
      <div class="s">炸板 ${mkt.zbCountNonSt ?? 0} 只 · 炸板率 ${fmt(mkt.zbRatePct, "%")}</div>
    </div>
    <div class="kpi-box">
      <div class="k">市场最高连板</div>
      <div class="v">${mkt.maxLbc ?? 0} 板</div>
      <div class="s">${esc(topLbcStr)}</div>
    </div>
    <div class="kpi-box">
      <div class="k">昨涨停今日溢价</div>
      <div class="v ${signCls(mkt.prevZtAvgCloseChangePct)}">${signed(mkt.prevZtAvgOpenPremiumPct, "%")} / ${signed(mkt.prevZtAvgCloseChangePct, "%")}</div>
      <div class="s">开盘 / 收盘 · 晋级率 ${fmt(mkt.promotionRatePct, "%")}</div>
    </div>
    <div class="kpi-box" ${tip(bf?.summarySignal || "暂无断板高标样本")}>
      <div class="k">断板反馈校准</div>
      <div class="v ${bfCls}">${esc(bfShort)}</div>
      <div class="s">${rebounds ? "反包：" + esc(rebounds) : "高标断板 " + (bf?.brokenHighFlyers?.length ?? 0) + " 只"}</div>
    </div>
    <div class="kpi-box">
      <div class="k">情绪周期定性</div>
      <div class="v">${esc(mkt.emotionCycle || "缺失-未核验")}</div>
      <div class="s">5日均量 ${numOk(mkt.avg5dShSzAmountYi) ? mkt.avg5dShSzAmountYi.toLocaleString("zh-CN", { maximumFractionDigits: 0 }) + "亿" : "缺失-未核验"}</div>
    </div>
  `
}

function anomalyReasonFor(boardId) {
  const list = themeData?.themes?.pureCapitalAnomalies || []
  const hit = list.find(a => a.boardId === boardId)
  return hit ? hit.reason : ""
}

function filteredThemes() {
  const all = themeData?.themes?.candidateThemes || []
  if (verdictFilter === "all") return all
  if (verdictFilter === "anomaly") {
    const ids = new Set((themeData?.themes?.pureCapitalAnomalies || []).map(a => a.boardId))
    return all.filter(t => ids.has(t.boardId))
  }
  return all.filter(t => (t.finalVerdict?.code || "pending_ai") === verdictFilter)
}

function renderThemeCard(t, idx) {
  const fv = t.finalVerdict || { code: "pending_ai", label: "定量完成·待AI五问", action: "点击触发 DeepSeek 五问", badgeCls: "pending" }
  const ai = t.aiReview || {}
  const sh = t.sixHave || {}
  const sm = t.sixHaveSummary || {}
  const windowDates = themeData?.meta?.windowDates || []
  const spark = windowDates.map(d => t.ztDailyWindow?.[d] ?? 0).join("→")
  const anom = anomalyReasonFor(t.boardId)
  const stageCls = String(t.stage || "").includes("启动") ? "d12" : "d37"

  // 5-question pills
  const fqObj = ai.fiveQuestions || null
  const fqScoreStr = numOk(ai.fiveScore) ? `${ai.fiveScore.toFixed(1)}/5.0` : "待研判"
  const fqPills = FIVE_Q_META.map(([k, lbl]) => {
    const item = fqObj?.[k]
    if (!item) return `<span class="q-pill miss" ${tip(lbl + "：尚未调用 DeepSeek 五问研判，点击右侧按钮触发")}>${lbl}</span>`
    const tText = `${item.label}：${fiveVerdictLabel(item.verdict)}\n理由：${item.reason}\n来源：${item.source}`
    return `<span class="q-pill ${fiveVerdictCls(item.verdict)}" ${tip(tText)}>${lbl}</span>`
  }).join("")

  // 6-have pills
  const shPills = SIX_H_META.map(([k, lbl]) => {
    const obj = sh[k]
    return `<span class="q-pill ${sixStatusCls(obj?.status)}" ${tip(sixPillarTip(k, obj))}>${lbl}</span>`
  }).join("")

  // Leaders & Capacity clickable chips -> ./stock.html?code=...
  const leaderChips = (t.topLeaders || []).slice(0, 4).map(s =>
    `<a class="leader-link" href="./stock.html?code=${encodeURIComponent(s.code)}" ${tip(`${s.name}(${s.code}) · ${s.lbc}板 · 封单 ${fmt(s.sealYi, "亿")}${s.fullDayOneWord ? " · 全天一字" : ""}\n点击进入独立个股分析页`)}>${esc(s.name)}<small>${s.lbc}板${s.fullDayOneWord ? "·一字" : ""}</small></a>`
  ).join("")

  const capChips = (sh.capacity?.qualifiedStocks || []).slice(0, 3).map(s =>
    `<a class="leader-link cap" href="./stock.html?code=${encodeURIComponent(s.code)}" ${tip(`${s.name}(${s.code}) · 自由流通 ${fmt(s.freeCircMvYi, "亿", 1)} · 涨跌 ${signed(s.changePct, "%")}${numOk(s.lhbInstNetBuyYi) ? " · 机构净买 " + signed(s.lhbInstNetBuyYi, "亿") : ""}\n点击进入独立个股分析页`)}>${esc(s.name)}<small>${fmt(s.freeCircMvYi, "亿", 0)}</small></a>`
  ).join("")

  const subTags = (t.relatedSubBranches || []).slice(0, 4).map(s =>
    `<span class="sub-branch-tag">${esc(s.name)} ${s.ztCountT}只</span>`
  ).join("")

  // Watchlist & 5Q details
  const wc = ai.watchChecklist || t.defaultWatchChecklist || {}
  const fqDetailRows = fqObj
    ? FIVE_Q_META.map(([k]) => {
        const it = fqObj[k]
        if (!it) return ""
        return `<li><b>${esc(it.label)} · ${fiveVerdictLabel(it.verdict)}</b>：${esc(it.reason)}<span class="fq-src">[${esc(it.source)}]</span></li>`
      }).join("")
    : `<li>尚未触发 DeepSeek 五问研判，点击「DeepSeek 实时研判」基于基准日及之前东财新闻与交易所公告生成完整五问证据。</li>`

  const aiSummaryHtml = ai.summary
    ? esc(ai.summary)
    : `盘面6有预评：${esc(sm.grade || "未知")}（宽度 ${t.ztCountT} 只、板块成交 ${fmt(t.boardAmountYi, "亿", 0)}、断板反馈：${esc(t.brokenFeedback?.signal || "缺失")}）。点击右上按钮触发 DeepSeek 盘前五问研判。`

  const hasAi = ai.aiStatus === "complete" || ai.aiStatus === "partial_evidence"
  const isHistAi = ai.aiStatus === "historical_readonly"
  const aiMetaTag = ai.model
    ? `DeepSeek (${esc(ai.model)})${isHistAi ? " · 历史只读(" + esc(ai.historicalTargetDate || ai.targetDate || "") + ")" : (ai.cached ? " · 缓存命中" : "")}`
    : (ai.aiStatus === "expired_historical" ? "历史研判已过期（仅定量）" : (ai.aiStatus === "pending_budget" ? "预算受限（仅定量）" : "DeepSeek 盘前五问"))
  const aiActionHtml = (hasAi || isHistAi)
    ? `<span class="tc-ai-actions">
         <button type="button" class="tc-recalc-btn" data-analyze-board="${esc(t.boardId)}" data-cache-only="1" ${tip("仅读取当日已有缓存，免费免口令，不发起 DeepSeek 调用")}>同步缓存</button>
       </span>`
    : `<button type="button" class="tc-recalc-btn" data-analyze-board="${esc(t.boardId)}" data-cache-only="0" ${tip("优先命中当日缓存免口令；当前交易日首次研判需输入口令并计入预算")}>DeepSeek 五问研判 ›</button>`

  return `
    <article class="theme-card verdict-${esc(fv.badgeCls || "pending")}" data-board-id="${esc(t.boardId)}">
      <div class="tc-head">
        <div class="tc-title-wrap">
          <span class="tc-name">${idx + 1}. ${esc(t.name)}</span>
          <span class="tc-code">${esc(t.boardId)}</span>
          <span class="stage-pill ${stageCls}">${esc(t.stage)}</span>
          ${anom ? `<span class="anomaly-pill">★ ${esc(anom)}</span>` : ""}
        </div>
        <span class="verdict-badge ${esc(fv.badgeCls || "pending")}" ${tip((fv.reason || "") + "\n操作建议：" + (fv.action || ""))}>${esc(fv.label)} · ${esc(fv.action)}</span>
      </div>

      <div class="tc-metrics">
        <div class="tcm-cell"><span>T日涨停 / 占比</span><strong class="hot">${t.ztCountT} 只 (${fmt(t.ztSharePct, "%", 1)})</strong></div>
        <div class="tcm-cell"><span>板块成交 / 占比</span><strong>${fmt(t.boardAmountYi, "亿", 0)} (${fmt(t.boardAmountSharePct, "%", 1)})</strong></div>
        <div class="tcm-cell"><span>最高连板 / 封单</span><strong class="mint">${sh.height?.maxLbc ?? 0}板 · ${fmt(sh.strength?.maxSealYi, "亿", 1)}</strong></div>
        <div class="tcm-cell"><span>近5日涨停轨迹</span><strong class="spark-seq">${esc(spark)}</strong></div>
      </div>

      <div class="scorecard-stack">
        <div class="score-row">
          <span class="score-label">盘前5问 <b>${esc(fqScoreStr)}</b></span>
          <div class="pill-matrix">${fqPills}</div>
        </div>
        <div class="score-row">
          <span class="score-label">盘面6有 <b>${sm.passCount ?? 0}/6</b>${sm.missingCount ? ` (缺${sm.missingCount})` : ""}</span>
          <div class="pill-matrix">${shPills}</div>
        </div>
      </div>

      <div class="tc-stocks">
        ${leaderChips ? `<div class="tc-stock-line"><span class="lbl">核心梯队：</span>${leaderChips}</div>` : ""}
        ${capChips ? `<div class="tc-stock-line"><span class="lbl">容量中军：</span>${capChips}</div>` : ""}
        ${subTags ? `<div class="tc-stock-line"><span class="lbl">聚类分支：</span>${subTags}</div>` : ""}
      </div>

      <div class="tc-ai-box">
        <div class="tc-ai-head">
          <span>✦ ${aiMetaTag}</span>
          ${aiActionHtml}
        </div>
        <div>${aiSummaryHtml}</div>
      </div>

      <details class="tc-details">
        <summary><span>展开五问依据明细 &amp; 次日可执行盯盘清单</span><span>▾</span></summary>
        <div class="tc-detail-body">
          <ul class="fq-list">${fqDetailRows}</ul>
          <ul class="watch-list">
            <li><b>强度锚：</b>${esc(wc.strengthAnchor)}</li>
            <li><b>容量锚：</b>${esc(wc.capacityAnchor)}</li>
            <li><b>买点锚：</b>${esc(wc.entryAnchor)}</li>
            <li class="redline"><b>撤退红线：</b>${esc(wc.exitRedline)}</li>
          </ul>
        </div>
      </details>
    </article>
  `
}

function renderCardsView() {
  const list = filteredThemes()
  if (!list.length) {
    return `<div class="empty-box">当前筛选条件下暂无匹配题材，可切换「全部候选」或通过右侧输入框触发 DeepSeek 研判。</div>`
  }
  if (verdictFilter === "all" && list.length > 4) {
    const primary = list.slice(0, 4)
    const rest = list.slice(4)
    return `<div class="theme-card-grid">${primary.map((t, i) => renderThemeCard(t, i)).join("")}</div>` +
      `<details class="ref-candidates" style="margin-top:14px"><summary>展开其余 ${rest.length} 个候选题材（或切换右上「全量6有排行」一屏对比）</summary>` +
      `<div class="theme-card-grid" style="margin-top:12px">${rest.map((t, i) => renderThemeCard(t, i + 4)).join("")}</div></details>`
  }
  return `<div class="theme-card-grid">${list.map((t, i) => renderThemeCard(t, i)).join("")}</div>`
}

function renderTableView() {
  const list = filteredThemes()
  if (!list.length) return `<div class="empty-box">暂无可展示题材</div>`
  return `
    <div class="theme-table-wrap">
      <table class="theme-table">
        <thead>
          <tr>
            <th>#</th><th>题材</th><th>阶段</th><th>T日涨停(占比)</th><th>板块成交</th>
            <th>最大封单</th><th>最高连板</th><th>盘前5问</th><th>盘面6有</th><th>断板反馈</th><th>综合判定</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          ${list.map((t, i) => {
            const fv = t.finalVerdict || { label: "待AI五问", badgeCls: "pending" }
            const ai = t.aiReview || {}
            const sh = t.sixHave || {}
            const sm = t.sixHaveSummary || {}
            return `<tr>
              <td>${i + 1}</td>
              <td><b>${esc(t.name)}</b> <small style="color:var(--faint)">${esc(t.boardId)}</small></td>
              <td><span class="stage-pill ${String(t.stage).includes("启动") ? "d12" : "d37"}">${esc(t.stage)}</span></td>
              <td class="up"><b>${t.ztCountT}只</b> (${fmt(t.ztSharePct, "%", 1)})</td>
              <td>${fmt(t.boardAmountYi, "亿", 0)}</td>
              <td>${fmt(sh.strength?.maxSealYi, "亿", 1)}</td>
              <td>${sh.height?.maxLbc ?? 0}板</td>
              <td><b>${numOk(ai.fiveScore) ? ai.fiveScore.toFixed(1) + "/5.0" : "待研判"}</b></td>
              <td><b>${sm.passCount ?? 0}/6</b>${sm.partialCount ? ` (+${sm.partialCount}弱)` : ""}</td>
              <td class="${t.brokenFeedback?.downgradeTriggered ? "down" : ""}">${esc((t.brokenFeedback?.signal || "缺失").slice(0, 12))}</td>
              <td><span class="verdict-badge ${esc(fv.badgeCls)}">${esc(fv.label)}</span></td>
              <td><button type="button" class="tc-recalc-btn" data-analyze-board="${esc(t.boardId)}" data-cache-only="0" ${tip("优先复用当日 48 小时缓存免口令；当前交易日首次研判需输入口令")}>AI研判</button></td>
            </tr>`
          }).join("")}
        </tbody>
      </table>
    </div>
  `
}

function renderBrokenView() {
  const bf = themeData?.brokenBoardFeedback || {}
  const flyers = bf.brokenHighFlyers || []
  const rebounds = bf.reboundStocks || []
  const top2 = (themeData?.themes?.candidateThemes || []).slice(0, 2)

  const brokenRows = flyers.length
    ? `<div class="theme-table-wrap"><table class="theme-table">
        <thead><tr><th>断板高标</th><th>昨连板</th><th>开盘溢价</th><th>收盘涨跌</th><th>反馈定性</th></tr></thead>
        <tbody>${flyers.map(b => `<tr>
          <td><a class="leader-link" href="./stock.html?code=${encodeURIComponent(b.code)}">${esc(b.name)} <small style="color:var(--faint)">${esc(b.code)}</small></a></td>
          <td>${b.prevLbc}板</td>
          <td class="${signCls(b.openPremiumPct)}">${signed(b.openPremiumPct, "%")}</td>
          <td class="${signCls(b.closeChangePct)}">${signed(b.closeChangePct, "%")}</td>
          <td><span class="q-pill ${b.feedback === "正向反馈" ? "pass" : b.feedback === "负向核杀" ? "fail" : "weak"}">${esc(b.feedback)}</span></td>
        </tr>`).join("")}</tbody>
      </table></div>`
    : `<div class="empty-box">当日无连板高标断板样本。</div>`

  const reboundHtml = rebounds.length
    ? `<div class="tc-stock-line"><span class="lbl">反包高标：</span>${rebounds.map(r => `<a class="leader-link cap" href="./stock.html?code=${encodeURIComponent(r.code)}">${esc(r.name)}<small>前${r.prev2Lbc}板反包</small></a>`).join("")}</div>`
    : ""

  const watchCards = top2.map(t => {
    const wc = t.aiReview?.watchChecklist || t.defaultWatchChecklist || {}
    return `<div style="padding:10px 12px;border-radius:11px;background:#0d1018;border:1px solid #ffffff10">
      <div style="font-size:13px;font-weight:600;color:#eef2f9;margin-bottom:6px">${esc(t.name)}（${esc(t.finalVerdict?.label || t.sixHaveSummary?.grade)}）</div>
      <ul class="watch-list">
        <li><b>强度锚：</b>${esc(wc.strengthAnchor)}</li>
        <li><b>容量锚：</b>${esc(wc.capacityAnchor)}</li>
        <li><b>买点锚：</b>${esc(wc.entryAnchor)}</li>
        <li class="redline"><b>撤退红线：</b>${esc(wc.exitRedline)}</li>
      </ul>
    </div>`
  }).join("")

  return `
    <div class="broken-grid">
      <div class="broken-box">
        <h3><span>全市场断板高标反馈</span><span class="verdict-badge ${bf.downgradeTriggered ? "drop" : "main"}">${esc(bf.summarySignal || "缺失-未核验")}</span></h3>
        ${brokenRows}
        ${reboundHtml}
      </div>
      <div class="broken-box">
        <h3><span>下一交易日可执行盯盘清单（Top 2 主线）</span><span class="stage-pill d12">绑定核心龙头</span></h3>
        ${watchCards || `<div class="empty-box">暂无候选题材观察清单</div>`}
      </div>
    </div>
  `
}

export function renderThemeSection() {
  if (!themeData) return
  const meta = themeData.meta || {}
  const themes = themeData.themes || {}
  const aiMeta = themeData.aiMeta || {}
  const sub = $("themeSubtitle")
  if (sub) {
    const winStr = meta.windowStart && meta.targetDate ? `${meta.windowStart} 至 ${meta.targetDate}` : "暂无数据"
    const cands = themes.candidateThemes || []
    const activeAiCnt = cands.filter(t => t.aiReview?.aiStatus === "complete" || t.aiReview?.aiStatus === "partial_evidence").length
    const histAiCnt = cands.filter(t => t.aiReview?.aiStatus === "historical_readonly" || t.aiReview?.aiStatus === "expired_historical").length
    const aiSummaryHtml = (meta.isCurrentTradingDay === false || (activeAiCnt === 0 && histAiCnt > 0))
      ? `DeepSeek 当日已完成 <b>${activeAiCnt}</b> 个（历史只读 <b>${histAiCnt}</b> 个）`
      : `DeepSeek 已完成 <b>${activeAiCnt}</b> 个盘前五问研判`
    sub.innerHTML = `${esc(meta.targetDate || "待采集")} · 筛查窗口 <b>${esc(winStr)}</b>（${(meta.windowDates || []).length} 个交易日，${esc(meta.runMode || "实盘推演")}）· 已聚类 <b>${themes.totalClusteredThemes ?? 0}</b> 个有效题材，${aiSummaryHtml}`
  }

  selectSwitch("themeViewTab", viewTab)
  selectSwitch("themeVerdictFilter", verdictFilter)
  renderKpis()

  const host = $("themeContent")
  if (host) {
    if (viewTab === "table") host.innerHTML = renderTableView()
    else if (viewTab === "broken") host.innerHTML = renderBrokenView()
    else host.innerHTML = renderCardsView()
  }

  const foot = $("themeAuditFoot")
  if (foot && meta.sourcesAudit?.length) {
    foot.textContent = `核验链路：${meta.sourcesAudit.slice(0, 4).join(" · ")}（DeepSeek 缓存 ${aiMeta.cacheHits ?? 0} / 实时 ${aiMeta.liveCalls ?? 0}）`
  }
}

async function triggerDeepSeekAnalyze({ boardId = "", query = "", cacheOnly = false }) {
  if (aiBusy) return
  const msg = $("themeAnalyzeMsg")
  const btn = $("themeAnalyzeSubmit")
  const inp = $("themeAnalyzeInput")
  aiBusy = true
  if (btn) { btn.disabled = true; btn.textContent = cacheOnly ? "读取缓存中…" : "DeepSeek 研判中…" }
  if (msg) {
    msg.className = "theme-status-msg"
    msg.textContent = cacheOnly
      ? `正在同步「${query || boardId}」当日已有缓存（免口令、零费用）…`
      : `正在检索「${query || boardId}」最新东财资讯与交易所公告，并执行五问六有 V2 研判…`
  }
  try {
    const bodyObj = { boardId: boardId || null, query: query || null, cacheOnly: Boolean(cacheOnly), force: false }
    const res = cacheOnly
      ? await fetch(BASE + "/api/a-share/themes/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyObj),
          signal: AbortSignal.timeout(20000),
        })
      : await postExplicitAi(BASE + "/api/a-share/themes/analyze", bodyObj, { timeoutMs: 30000 })

    if (!res.ok) {
      let errDoc = {}
      try { errDoc = await res.json() } catch {}
      if (res.status === 404) throw Error(`未在当日候选题材中匹配到「${query || boardId}」，请核对题材名或板块代码`)
      throw Error(errDoc.message || `研判服务暂不可用（HTTP ${res.status}）`)
    }
    const payload = await res.json()
    const updated = payload.theme
    if (cacheOnly && payload.paidRequired) {
      if (msg) {
        msg.className = "theme-status-msg"
        msg.textContent = `「${updated?.name || query || boardId}」当日暂无缓存（未消耗 AI 额度），请点击「DeepSeek 五问研判 ›」发起实时研判。`
      }
      return
    }
    if (payload.snapshotUpdated !== false && payload.snapshot?.themes) {
      themeData = payload.snapshot
      renderThemeSection()
    } else if (payload.staleSnapshot || payload.snapshotUpdated !== false) {
      if (!(await loadThemeScreen())) {
        themeData = null
        const sub = $("themeSubtitle")
        const host = $("themeContent")
        if (sub) sub.textContent = "快照刷新失败，请刷新页面"
        if (host) host.innerHTML = '<div class="empty-box">研判已保存，但最新快照未能载入，请刷新页面。</div>'
        throw Error("研判已保存，但最新快照刷新失败，请刷新页面")
      }
    } else if (updated?.aiReview && themeData?.themes?.candidateThemes) {
      const idx = themeData.themes.candidateThemes.findIndex(x => x.boardId === updated.boardId)
      if (idx >= 0) {
        const st = updated.aiReview.aiStatus
        if (st === "complete" || st === "partial_evidence" || st === "historical_readonly" || st === "expired_historical") {
          themeData.themes.candidateThemes[idx] = updated
          if (payload.isCurrentTradingDay === false) {
            themeData.meta = { ...(themeData.meta || {}), isCurrentTradingDay: false }
          }
          const cands = themeData.themes.candidateThemes
          themeData.aiMeta = {
            ...(themeData.aiMeta || {}),
            availableReviews: cands.filter(t => t.aiReview?.aiStatus === "complete" || t.aiReview?.aiStatus === "partial_evidence").length,
            historicalReviews: cands.filter(t => t.aiReview?.aiStatus === "historical_readonly" || t.aiReview?.aiStatus === "expired_historical").length,
          }
          renderThemeSection()
        }
      }
    }
    if (payload.snapshotUpdated !== false && !updated?.aiReview?.summary)
      throw Error("此次研判已过期，未保留有效五问，请重新发起研判")
    refreshBudgetBadge(BASE)
    if (msg) {
      msg.className = "theme-status-msg"
      const isHist = updated?.aiReview?.aiStatus === "historical_readonly" || payload.aiStatus === "historical_readonly"
      const cacheNote = isHist
        ? "（历史交易日只读缓存，非当日最新，零费用）"
        : ((payload.cached || updated?.aiReview?.cached) ? "（命中当日缓存，零新增调用）" : "")
      msg.textContent = isHist
        ? `✓ 已同步「${updated?.name || query || boardId}」历史只读研判：${updated?.finalVerdict?.label || ""}（5问 ${fmt(updated?.aiReview?.fiveScore, "/5.0", 1)}）${cacheNote}`
        : `✓ DeepSeek 已完成「${updated?.name || query || boardId}」五问研判：${updated?.finalVerdict?.label || ""}（5问 ${fmt(updated?.aiReview?.fiveScore, "/5.0", 1)}）${cacheNote}`
    }
    if (inp && query) inp.value = ""
  } catch (err) {
    if (msg) {
      msg.className = "theme-status-msg err"
      msg.textContent = err.name === "TimeoutError" ? "DeepSeek 研判超时，请稍后重试" : (err.message || "研判失败")
    }
  } finally {
    aiBusy = false
    if (btn) { btn.disabled = false; btn.textContent = "DeepSeek 五问研判 ›" }
  }
}

document.addEventListener("submit", async e => {
  if (e.target?.id === "themeAnalyzeForm") {
    e.preventDefault()
    const q = String($("themeAnalyzeInput")?.value || "").trim()
    if (!q) {
      const msg = $("themeAnalyzeMsg")
      if (msg) { msg.className = "theme-status-msg err"; msg.textContent = "请输入候选题材名称或板块代码（如 信创、机器人、BK1104）" }
      return
    }
    await triggerDeepSeekAnalyze({ query: q, cacheOnly: false })
  }
})

document.addEventListener("click", async e => {
  const b = e.target.closest("button")
  if (!b) return
  const group = b.parentElement?.id
  if (group === "themeViewTab") {
    viewTab = b.value
    renderThemeSection()
    return
  }
  if (group === "themeVerdictFilter") {
    verdictFilter = b.value
    renderThemeSection()
    return
  }
  if (b.dataset.analyzeBoard) {
    await triggerDeepSeekAnalyze({
      boardId: b.dataset.analyzeBoard,
      cacheOnly: b.dataset.cacheOnly === "1",
    })
  }
})

async function loadThemeScreen() {
  const url = BASE + "/a-share-data/theme_screen.json"
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), cache: "no-store" })
    if (!res.ok) throw Error("HTTP " + res.status)
    const obj = await res.json()
    if (!obj || !obj.themes) throw Error("invalid theme_screen payload")
    themeData = obj
    renderThemeSection()
    return true
  } catch (err) {
    const host = $("themeContent")
    if (host && !themeData) {
      host.innerHTML = `<div class="empty-box">主流题材快照暂未载入（${esc(err.message || "网络异常")}），请稍后刷新重试。</div>`
    }
    return false
  }
}

// Listen to global refresh button too
document.addEventListener("click", e => {
  if (e.target.closest("#refreshBtn")) loadThemeScreen()
})

if (typeof window !== "undefined" && !window.__ASHARE_NO_AUTO_INIT__) {
  initAiGuardUi(BASE)
  loadThemeScreen()
  setInterval(loadThemeScreen, 1800000)
}
