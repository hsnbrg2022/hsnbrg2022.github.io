/**
 * A-Share Lightweight Interactive AI Passcode & Local Conservative Budget Status Module.
 *
 * Security & UX guarantees (R2 + R2.1):
 * - Default storage is in-memory ONLY (cleared on refresh).
 * - User may explicitly opt in to sessionStorage (current tab) or localStorage (persistent),
 *   with explicit same-origin disclosure (`https://hsnbrg2022.github.io` shared origin).
 * - Passcode is ONLY attached via `X-AShare-AI-Key` header on explicit paid AI POST requests;
 *   NEVER placed in URL query strings, console logs, or cleartext echo.
 * - On HTTP 401 (`AI_PASSCODE_REQUIRED` / `AI_PASSCODE_INVALID`), prompts once and replays
 *   the explicit AI action AT MOST ONCE.
 * - Displays read-only local conservative budget occupancy from `/a-share-data/ai_budget.json`
 *   (clearly distinguished from vendor actual billing; shows `不可用`/`已冻结` when null/frozen).
 */

const STORAGE_KEY = "ashare_ai_passcode_v1"
let memoryPasscode = ""
let storageMode = "memory" // "memory" | "session" | "local"
let badgeBtn = null
let budgetPill = null
let modalEl = null
let currentBaseUrl = ""

function safeReadStorage(store) {
  try { return store?.getItem(STORAGE_KEY) || "" } catch { return "" }
}

function safeWriteStorage(store, value) {
  try {
    if (value) store?.setItem(STORAGE_KEY, value)
    else store?.removeItem(STORAGE_KEY)
  } catch {}
}

export function getSavedPasscode() {
  if (memoryPasscode) return memoryPasscode
  const s = safeReadStorage(typeof sessionStorage !== "undefined" ? sessionStorage : null)
  if (s) {
    memoryPasscode = s
    storageMode = "session"
    return s
  }
  const l = safeReadStorage(typeof localStorage !== "undefined" ? localStorage : null)
  if (l) {
    memoryPasscode = l
    storageMode = "local"
    return l
  }
  return ""
}

export function setPasscode(key, mode = "memory") {
  const clean = String(key || "").trim()
  memoryPasscode = clean
  storageMode = mode === "local" ? "local" : (mode === "session" ? "session" : "memory")
  safeWriteStorage(typeof sessionStorage !== "undefined" ? sessionStorage : null, storageMode === "session" ? clean : "")
  safeWriteStorage(typeof localStorage !== "undefined" ? localStorage : null, storageMode === "local" ? clean : "")
  refreshBadgeUi()
}

export function clearPasscode() {
  memoryPasscode = ""
  storageMode = "memory"
  safeWriteStorage(typeof sessionStorage !== "undefined" ? sessionStorage : null, "")
  safeWriteStorage(typeof localStorage !== "undefined" ? localStorage : null, "")
  refreshBadgeUi()
}

export function getAiHeaders(includePasscode = false) {
  const headers = { "Content-Type": "application/json" }
  if (includePasscode) {
    const key = getSavedPasscode()
    if (key) headers["X-AShare-AI-Key"] = key
  }
  return headers
}

function refreshBadgeUi() {
  if (!badgeBtn) return
  const hasKey = Boolean(getSavedPasscode())
  badgeBtn.textContent = hasKey ? "🔓 AI口令已填" : "🔒 AI口令"
  badgeBtn.title = hasKey
    ? `当前已设置 AI 访问口令（存储方式：${storageMode === "local" ? "本机记住" : storageMode === "session" ? "当前标签页" : "仅内存"}），点击修改或清除`
    : "免费看盘/搜股/刷新均免口令；点击可预先设置或清除付费 AI 核验口令"
}

function ensureModal() {
  if (typeof document === "undefined") return null
  if (modalEl) return modalEl
  const wrap = document.createElement("div")
  wrap.id = "aiPasscodeModal"
  wrap.setAttribute("role", "dialog")
  wrap.setAttribute("aria-modal", "true")
  wrap.setAttribute("aria-label", "AI 访问口令验证")
  wrap.style.cssText = [
    "position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center",
    "background:rgba(6,9,15,0.74);backdrop-filter:blur(4px);padding:16px",
  ].join(";")
  wrap.innerHTML = `
    <div style="width:100%;max-width:420px;background:#131722;border:1px solid #ffffff22;border-radius:14px;padding:18px 20px;color:#eef2f9;box-shadow:0 20px 50px rgba(0,0,0,.55);font-size:13px">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
        <strong style="font-size:15px">🔒 交互式 AI 访问口令</strong>
        <button type="button" data-ai-close style="background:none;border:none;color:#9aa5b8;cursor:pointer;font-size:18px;line-height:1">×</button>
      </div>
      <p data-ai-desc style="margin:0 0 10px;color:#b2bdd0;line-height:1.5">
        看盘、搜股、刷新与已缓存结果均完全免费免口令。首次触发 DeepSeek 付费研判需输入访问口令。
      </p>
      <div data-ai-err style="display:none;margin:0 0 10px;padding:8px 10px;border-radius:8px;background:#3a161c;color:#ff9aa8;font-size:12px"></div>
      <form data-ai-form autocomplete="off">
        <input type="password" data-ai-input placeholder="输入 AI 访问口令" autocomplete="off"
          style="width:100%;box-sizing:border-box;padding:9px 11px;border-radius:9px;border:1px solid #ffffff26;background:#0b0e15;color:#eef2f9;font-size:13px;margin-bottom:10px">
        <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:12px;font-size:12px;color:#b2bdd0">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
            <input type="radio" name="aiStoreMode" value="memory" checked> 仅本次页面内存（默认，刷新即清除）
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
            <input type="radio" name="aiStoreMode" value="session"> 仅当前标签页记住（关闭标签页即清除）
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
            <input type="radio" name="aiStoreMode" value="local"> 在本机浏览器记住（同源 https://hsnbrg2022.github.io 全部页面可读，公用设备勿选）
          </label>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <button type="button" data-ai-clear style="background:#23293a;border:1px solid #ffffff1c;color:#cfd6e6;border-radius:8px;padding:7px 10px;cursor:pointer;font-size:12px">清除已存口令</button>
          <div style="display:flex;gap:8px">
            <button type="button" data-ai-close style="background:none;border:1px solid #ffffff22;color:#b2bdd0;border-radius:8px;padding:7px 12px;cursor:pointer;font-size:12px">仅看免费数据</button>
            <button type="submit" style="background:#2563eb;border:none;color:#fff;border-radius:8px;padding:7px 14px;cursor:pointer;font-size:12px;font-weight:600">确认并继续</button>
          </div>
        </div>
      </form>
    </div>
  `
  document.body.appendChild(wrap)
  modalEl = wrap
  return wrap
}

export function promptPasscodeModal({ titleMessage = "", errorMessage = "" } = {}) {
  const wrap = ensureModal()
  if (!wrap) return Promise.resolve(null)
  return new Promise(resolve => {
    const input = wrap.querySelector("[data-ai-input]")
    const errBox = wrap.querySelector("[data-ai-err]")
    const descBox = wrap.querySelector("[data-ai-desc]")
    const form = wrap.querySelector("[data-ai-form]")
    const clearBtn = wrap.querySelector("[data-ai-clear]")
    const closeBtns = wrap.querySelectorAll("[data-ai-close]")

    if (descBox && titleMessage) descBox.textContent = titleMessage
    if (errBox) {
      if (errorMessage) {
        errBox.style.display = "block"
        errBox.textContent = errorMessage
      } else {
        errBox.style.display = "none"
        errBox.textContent = ""
      }
    }
    if (input) input.value = ""
    const modeRadio = wrap.querySelector(`input[name="aiStoreMode"][value="${storageMode}"]`) || wrap.querySelector('input[name="aiStoreMode"][value="memory"]')
    if (modeRadio) modeRadio.checked = true

    const cleanup = result => {
      wrap.style.display = "none"
      form.removeEventListener("submit", onSubmit)
      clearBtn.removeEventListener("click", onClear)
      closeBtns.forEach(b => b.removeEventListener("click", onCancel))
      resolve(result)
    }
    const onSubmit = e => {
      e.preventDefault()
      const val = String(input?.value || "").trim()
      if (!val) {
        if (errBox) { errBox.style.display = "block"; errBox.textContent = "请输入有效口令，或点击「仅看免费数据」取消" }
        return
      }
      const chosen = wrap.querySelector('input[name="aiStoreMode"]:checked')?.value || "memory"
      setPasscode(val, chosen)
      cleanup(val)
    }
    const onClear = () => {
      clearPasscode()
      if (input) input.value = ""
      if (errBox) { errBox.style.display = "block"; errBox.textContent = "已清除本机保存的口令" }
    }
    const onCancel = () => cleanup(null)

    form.addEventListener("submit", onSubmit)
    clearBtn.addEventListener("click", onClear)
    closeBtns.forEach(b => b.addEventListener("click", onCancel))
    wrap.style.display = "flex"
    input?.focus()
  })
}

/**
 * Execute an explicit paid AI POST request with single-replay 401 passcode prompt.
 * Never retries more than once; never exposes passcode in logs/URLs.
 */
export async function postExplicitAi(url, bodyObj, { timeoutMs = 30000 } = {}) {
  const send = () => fetch(url, {
    method: "POST",
    headers: getAiHeaders(true),
    body: JSON.stringify(bodyObj),
    signal: AbortSignal.timeout(timeoutMs),
  })

  let res = await send()
  if (res.status === 401) {
    let errBody = {}
    try { errBody = await res.json() } catch {}
    const code = errBody?.code || "AI_PASSCODE_REQUIRED"
    if (code === "AI_PASSCODE_INVALID") {
      clearPasscode()
    }
    const entered = await promptPasscodeModal({
      errorMessage: code === "AI_PASSCODE_INVALID" ? (errBody?.message || "口令错误，请重新输入") : "",
    })
    if (!entered) {
      const e = new Error(errBody?.message || "已取消付费 AI 研判")
      e.code = code
      e.status = 401
      throw e
    }
    // Replay AT MOST ONCE
    res = await send()
  }
  return res
}

export async function refreshBudgetBadge(baseUrl = currentBaseUrl) {
  if (!budgetPill || !baseUrl) return null
  try {
    const res = await fetch(baseUrl + "/a-share-data/ai_budget.json", {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    })
    if (!res.ok) throw new Error("HTTP " + res.status)
    const b = await res.json()
    if (b.status === "guard_unavailable" || b.dayTotalOccupiedCny === null) {
      budgetPill.textContent = "AI护栏不可用"
      budgetPill.title = "本地预算账本不可读，已暂停全部付费 AI 调用（免费数据正常）"
      return b
    }
    const dayStr = Number(b.dayTotalOccupiedCny).toFixed(2)
    const monStr = Number(b.monthTotalOccupiedCny).toFixed(2)
    if (b.frozen) {
      budgetPill.textContent = `AI已冻结 · 日¥${dayStr}`
      budgetPill.title = `检测到计费异常已持久冻结（${b.freezeReason || "anomaly"}），需人工对账解除；本地保守占用：日 ¥${dayStr}/¥${Number(b.dayLimitCny).toFixed(2)}，月 ¥${monStr}/¥${Number(b.monthLimitCny).toFixed(2)}`
    } else {
      budgetPill.textContent = `AI占用 ¥${dayStr}/¥${Number(b.dayLimitCny).toFixed(0)}`
      budgetPill.title = `${b.pricingNote || "本地保守预算占用（非厂商实扣）"}\n今日（${b.dayKey}）：¥${dayStr} / ¥${Number(b.dayLimitCny).toFixed(2)}（尝试 ${b.dayAttempts}/${b.dayMaxCalls}）\n本月（${b.monthKey}）：¥${monStr} / ¥${Number(b.monthLimitCny).toFixed(2)}\n统计起点：${b.coverageStartDate || "—"}`
    }
    return b
  } catch {
    budgetPill.textContent = "AI预算未知"
    budgetPill.title = "暂无法读取本地预算摘要"
    return null
  }
}

export function initAiGuardUi(baseUrl) {
  currentBaseUrl = baseUrl || ""
  if (typeof document === "undefined") return
  const host = document.getElementById("aiGuardToolbarSlot")
  if (!host || host.dataset.mounted === "1") return
  host.dataset.mounted = "1"
  host.style.cssText = "display:inline-flex;align-items:center;gap:6px"

  budgetPill = document.createElement("span")
  budgetPill.id = "aiBudgetBadge"
  budgetPill.className = "refresh-btn"
  budgetPill.style.cssText = "font-size:11.5px;padding:4px 9px;cursor:default;opacity:.92"
  budgetPill.textContent = "AI预算…"

  badgeBtn = document.createElement("button")
  badgeBtn.type = "button"
  badgeBtn.id = "aiPasscodeBtn"
  badgeBtn.className = "refresh-btn"
  badgeBtn.style.cssText = "font-size:11.5px;padding:4px 9px;cursor:pointer"
  badgeBtn.addEventListener("click", () => { promptPasscodeModal() })

  host.appendChild(budgetPill)
  host.appendChild(badgeBtn)
  refreshBadgeUi()
  refreshBudgetBadge(currentBaseUrl)
}
