const BASE="https://43.156.93.132", $=id=>document.getElementById(id)
const esc=s=>String(s??"缺失-未核验").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";")
const fmt=(n,s="")=>Number.isFinite(n)?n.toFixed(2)+s:"缺失-未核验"
const signed=(n,s)=> (n>0?"+":"")+fmt(n,s)
const tips={
refreshPolicy:"北京时间每半小时更新，点击重新同步。显示行情源时间。",
boardSystem:"按东方财富行业和概念分类，全部按板块代码去重。板块之间可能共享成分股。",
compositeFormula:"同方向按最小值和最大值归一到 0–100，再按连续天数 45%、净额 35%、涨跌幅 20% 加权。流出榜反向计算。",
streakRule:"按每日主力净额从最新交易日回溯，流入严格大于 1 亿元，流出严格小于 −1 亿元。≥ 表示仅能确认的下限。",
netFlowDef:"东方财富主力净额 = 超大单净额 + 大单净额。今日取 f62，5 日和 10 日取 f164 和 f174，其他周期按交易日累加，单位亿元。",
cond1:"满分 100，80 分起为核心，60 分起为观察。仅作研究参考，分数不代表收益概率。",
cond2:"二期待定，当前未参与筛选。",divergenceSort:"二期指标尚未启用，当前按分数排序。",
buffettFramework:"从估值、盈利、现金流、护城河、成长及风险收益六方面核验。第 5 关仅作风险提示。",
universeRule:"ST、退市风险警示及银行、保险、证券、多元金融不纳入候选，仍可查询。",
sourcePriority:"东方财富公开报表、估值和板块归属。2026 年流量与加权 ROE 取前三季度 × 4/3，未核验项不授予相应分数。",
scoreConflictRule:"总分达标保留单项警告，规则排除优先。组合另要求六关全部通过。"}
const tip=s=>`tabindex="0" data-tip="${esc(s)}"`
let flow,screen,sector,stock,filter="all",tab="funnel",days=5,sort="flow",type="all",manual=[],previous
try{manual=JSON.parse(localStorage.getItem("ashare-picks-v1")||"[]").filter(x=>/^\d{6}$/.test(x.code))}catch{}
const records=()=>screen?.stocks||{}
const empty=s=>`<div class="empty-box">${esc(s)}</div>`
function select(id,value){for(const b of $(id).querySelectorAll("button"))b.setAttribute("aria-pressed",b.value==value)}
function rank(){
 if(!flow)return
 const scope=flow.sectors.filter(s=>type==="all"||s.boardType===type)
 const rows=scope.filter(s=>s.periods[days]).map(s=>({...s,n:s.periods[days].netYi,c:s.periods[days].changePct}))
 $("description").textContent=`${flow.meta.tradingDate} · ${days===1?"当日":days+" 日累计"} · 主力净额（亿元） · 覆盖 ${rows.length}/${scope.length} 个板块${rows.length<scope.length?"，历史回填中，仅在已覆盖范围排名":""} · 可确认连续天数 ${rows.filter(r=>Math.max(r.inflowStreak,r.outflowStreak)<r.historyDays).length}/${rows.length}，≥ 为已知下限 · 强度条按各榜独立缩放 · 点击板块查看成分股`
 $("rankings").innerHTML=[1,-1].map(d=>{
 const up=d>0, side=up?"流入":"流出", list=rows.filter(r=>d*(sort==="change"?r.c:r.n)>0)
 const max=Math.max(.0001,...list.map(r=>Math.abs(sort==="change"?r.c:r.n)))
 const metrics=list.map(r=>[up?r.inflowStreak:r.outflowStreak,Math.max(0,d*r.n),d*r.c])
 const ranges=[0,1,2].map(i=>[Math.min(...metrics.map(m=>m[i])),Math.max(...metrics.map(m=>m[i]))])
 const ranked=list.map((r,j)=>{
 const parts=metrics[j].map((x,i)=>{const [a,b]=ranges[i];return (a===b?(b>0?100:0):100*(x-a)/(b-a))*[.45,.35,.2][i]})
 return {...r,t:metrics[j][0],parts,score:+parts.reduce((a,b)=>a+b,0).toFixed(1)}
 })
 const key=r=>({flow:d*r.n,change:d*r.c,streak:r.t,composite:r.score})[sort]
 ranked.sort((a,b)=>key(b)-key(a)||Math.abs(b.n)-Math.abs(a.n)||a.name.localeCompare(b.name,"zh"))
 return `<div class="${up?"up":"down"}"><h2 class="col-title">${sort==="change"?(up?"涨幅榜":"跌幅榜"):"资金净"+side}<small>TOP ${Math.min(10,list.length)}</small></h2>
 <div class="col-header"><span>板块</span><span>涨跌幅</span><span>强度</span><span ${tip("netFlowDef")}>主力净额</span><span ${tip("streakRule")}>连续天数</span><span ${tip("compositeFormula")}>综合分</span></div>
 <ol class="flow-list">${ranked.slice(0,10).map(r=>{
 const ind=r.boardType==="industry"
 return `<li><button class="sector-btn" data-sector="${esc(r.id)}" data-tip="${esc(r.name)} · ${ind?"行业":"概念"}"><span class="board-tag ${ind?"ind":"con"}">${ind?"行":"概"}</span><span>${esc(r.name)}</span></button>
 <span class="${r.c>=0?"up":"down"}">${signed(r.c,"%")}</span><span class="track"><i style="width:${Math.max(3,100*Math.abs(sort==="change"?r.c:r.n)/max)}%"></i></span>
 <strong class="${r.n>=0?"up":"down"}">${signed(r.n,"")}</strong>
 <span class="streak-pill ${r.t?(up?"in-hot":"out-cold"):"zero"}" ${tip(tips.streakRule+"\n"+r.dailyNet.map(v=>v.date+"  "+signed(v.netYi," 亿")).join("\n"))}>连${side} ${r.t===r.historyDays?"≥":""}${r.t} 天</span>
 <span class="score-cell" ${tip(["天数 45%","净额 35%","涨跌 20%"].map((v,i)=>v+"  "+r.parts[i].toFixed(1)).join("\n"))}>${r.score.toFixed(1)}分</span></li>`
 }).join("")}</ol>${list.length?"":empty("暂无足够的交易日记录")}</div>`
 }).join("")
}
const form=()=>`<form class="add-stock-bar"><div class="add-row"><input class="add-input" required maxlength="24" aria-label="股票代码或简称" placeholder="6 位代码或完整简称"><button class="add-btn">添加分析</button></div><span class="add-msg" role="status"></span></form>`
const gates=["估值保护","盈利确定性","现金流质量","护城河","成长可见性","非对称结构"]
const rules=["正 PE ≤15 或五年分位 ≤30%，PE ≤20 可得 10 分。","五年 ROE 均值 ≥15%，标准差 ≤5。负债率低于 70%、扣非占比至少 80% 为辅助检查。","经营现金流 / 归母净利均值 ≥1，近三年自由现金流均正，应收增速未连续三年超营收。","核验品牌、成本、网络或特许壁垒。","营收、归母净利、机构预期增速达到 7% 或行业未衰退，至少满足两项。","比较下行风险与上行空间，不另计分。"]
function cards(items){
 return items.length?`<div class="stock-card-list">${items.map(s=>{
 const c=s.condition1,t=c.mismatchTags
 return `<article class="stock-item"><button class="si-top" data-stock="${s.code}"><span class="si-name">${esc(s.name)} <small>${s.code}</small></span><strong>${c.grade} · ${c.totalScore} 分 ›</strong></button>
 <div class="si-mid"><span>收盘 ${fmt(s.price)}</span><span>${signed(s.changePct,"%")}</span><span>PE ${fmt(c.gates.g0.peTtm)}</span><span>ROE ${fmt(c.gates.g1.roeMean5y,"%")}</span></div>
 <div class="mismatch-bar"><span class="gate-dots">${Object.values(c.gates).map((g,i)=>`<span class="gate-dot ${g.pass?"ok":g.pass===false?"fail":"warn"}" ${tip(gates[i]+(g.pass?"通过":g.pass===false?"未过":"待核验"))}>${i}</span>`).join("")}</span>
 <span class="mtag-wrap">${t.map((x,i)=>`<span class="mtag ${x.severity} ${i>1?"extra":""}">${esc(x.short)}</span>`).join("")}
 ${t.length>2?`<button class="mtag-more" data-fold="${t.length-2}" data-tip="${esc(t.map(x=>x.short).join("\n"))}">+${t.length-2} 项提示 ▾</button>`:""}</span></div>
 ${manual.some(x=>x.code===s.code)?`<button class="rm-manual-btn" data-remove="${s.code}">移除自选</button>`:""}</article>`
 }).join("")}</div>`:empty("暂无符合条件的记录")
}
function overview(){
 if(!screen)return
 select("buffettTab",tab)
 $("manualTabBtn").textContent="手动分析池 ("+manual.length+")"
 const f=screen.funnel,p=screen.portfolio.items
 const market=`<div class="funnel-grid">${["初始股票池","规则内",...gates,"评分达 80"].map((k,i)=>`<div class="funnel-step"><div class="k">${k}</div><div class="v">${Object.values(f)[i]}</div></div>`).join("")}</div><p class="sub">六关逐项累计通过，最后一项独立统计规则内总分达标的股票。未核验不计通过。</p>`
 $("buffettView").innerHTML=`<p class="sub">估值与收盘价截至 ${screen.meta.asOfDate} · 2026 预测值 · DeepSeek 仅复核部分候选，其余可在详情页按需核验。分数不代表获利概率。</p>`+
 ({manual:()=>form()+cards(manual.map(x=>records()[x.code]).filter(Boolean)),funnel:()=>market,rejected:()=>cards(screen.rejectedCases.map(k=>records()[k])),portfolio:()=>`<p class="sub" ${tip("最多 10 只，至少 3 个行业，单股 ≤25%，单行业 ≤40%，权重合计 100%")}>六关通过的核心候选 · 等权配置规则 ⓘ</p>`+(p.length?p.map(x=>`<p>${x.weight}% · ${esc(records()[x.code].name)}</p>`+cards([records()[x.code]])).join(""):empty("已核验的候选不足以组成分散组合，暂不配置。"))})[tab]()
}
function drawer(){
 const el=$("drawer")
 if(!stock&&!sector){
 el.inert=true;el.setAttribute("aria-hidden","true");el.classList.remove("on");$("mask").classList.remove("on")
 $("dBody").replaceChildren();$("dFilterBar").replaceChildren();document.body.style.overflow="";previous?.focus();return
 }
 if(el.inert)previous=document.activeElement
 el.inert=false;el.classList.add("on");el.setAttribute("aria-hidden","false");$("mask").classList.add("on");document.body.style.overflow="hidden"
 const s=records()[stock]
 $("dHead").innerHTML=`<div class="d-top">${stock&&sector?'<button class="d-back" id="back">‹ 返回</button>':""}<strong class="d-title">${esc(s?s.name+" "+s.code:sector?.name)}</strong><button class="d-close" id="close" aria-label="关闭">×</button></div>`
 $("dBody").scrollTop=0
 $("dFilterBar").innerHTML=""
 $("dFoot").textContent="东方财富 · 估值截至 "+screen.meta.asOfDate+" · 2026 预测值 · 比价背离待定"
 if(s){
 const c=s.condition1,g=Object.values(c.gates),t=c.mismatchTags
 const fields={peTtm:"PE (TTM)",pePct5y:"五年分位 %",industryAvgPe:"同行正 PE 均值",roeMean5y:"五年 ROE 均值 %",roeStd5y:"标准差",debt:"资产负债率 %",regular:"扣非占比 %",ocfToNpMean:"经营现金流 / 归母净利",fcfByYear:"自由现金流（亿元）",arOverRev3y:"应收增速连续三年超营收",description:"壁垒",revCagr:"营收复合增长 %",npCagr:"归母净利复合增长 %",consensusNpCagr2627:"机构预期增长 %",downside:"下行风险",upside:"上行空间"}
 $("dHead").innerHTML+=`<div class="chip-row"><span class="chip mint">${c.grade} · ${c.totalScore} 分</span><span class="chip">${esc(s.industry)} · 收盘 ${fmt(s.price)} 元</span><span class="chip">${t.length} 项提示</span></div>`
 $("dBody").innerHTML=(t.length?`<details ${t.length<=2?"open":""}><summary>不符合项与待核验项（${t.length}）</summary>${t.map(x=>`<p>${esc(x.gate)} · ${esc(x.detail)}</p>`).join("")}</details>`:"")+
 `<div class="detail-block"><h3 ${tip("cond1")}>五维评分卡 · ${c.totalScore} / 100</h3>${[0,1,2,4,3].map((j,i)=>{
 const a=Object.values(c.scores)[i],b=[20,30,25,15,10][i]
 return `<div class="scorecard-row"><span>${gates[j]}</span><div class="sc-bar"><i style="width:${100*a/b}%"></i></div><span>${a} / ${b}</span></div>`}).join("")}</div>
 <div class="detail-block">${g.map((v,i)=>`<div class="gate-item"><div class="gate-head"><b ${tip(rules[i])}>第 ${i} 关 · ${gates[i]} ⓘ</b><span class="mtag ${v.pass?"ok":v.pass===false?"high":"mid"}">${v.pass?"通过":v.pass===false?"未过":"待核验"}</span></div>
 ${Object.entries(v).filter(([k])=>fields[k]).map(([k,x])=>`<div class="gate-kv">${fields[k]}　<b>${esc(k==="fcfByYear"?Object.entries(x).map(([y,z])=>y+" 年 "+z).join(" / "):typeof x==="boolean"?(x?"是":"否"):x)}</b></div>`).join("")}
 <div class="gate-src">${esc(v.source)} ${v.is2026Estimate?"· 2026 预测值":""}</div></div>`).join("")}</div>
 <div class="quote-banner">${esc(c.verdict)}<p>DeepSeek 观察 · ${esc(c.buffettQuote)}</p>${g[3].source==="缺失-未核验"?`<button class="add-btn" data-ai="${s.code}">按需核验护城河与风险</button>`:""}</div>`
 }else{
 const ids=[...new Set([...manual.filter(x=>x.sector===sector.id).map(x=>x.code),...(screen.sectorToStocks[sector.id]||[])])]
 const list=ids.map(k=>records()[k]).filter(Boolean).sort((a,b)=>b.condition1.totalScore-a.condition1.totalScore)
 const group=k=>list.filter(s=>k==="all"||s.condition1.status===k||(k==="fail"&&s.condition1.excludedRule))
 $("dFilterBar").innerHTML=form()+`<div class="switch">${Object.entries({all:"全部",core:"核心",watch:"观察",fail:"未达标"}).map(([k,l])=>`<button data-group="${k}" aria-pressed="${k===filter}">${l} (${group(k).length})</button>`).join("")}</div>`
 $("dBody").innerHTML=`<p class="sub">流通市值前 20 只，按评分排序 · 仅收录可匹配 A 股。风险警示及高杠杆金融股标记排除。</p>`+cards(group(filter))
 }
 $("close").focus()
}
function save(){try{localStorage.setItem("ashare-picks-v1",JSON.stringify(manual))}catch{}}
async function analyze(query){
 const res=await fetch(BASE+"/api/a-share/buffett/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query,sectorId:sector?.id}),signal:AbortSignal.timeout(20000)})
 if(!res.ok)throw Error(res.status===404?"未匹配到股票，请输入完整简称或代码":"服务繁忙，请稍后重试")
 return res.json()
}
document.addEventListener("submit",async e=>{
 e.preventDefault()
 const f=e.target,b=f.querySelector("button"),m=f.querySelector(".add-msg")
 b.disabled=true;m.textContent="正在核验财报与经营资料…"
 const id=sector?.id
 try{
 const s=await analyze(f.querySelector("input").value.trim())
 records()[s.code]=s
 manual=[{code:s.code,sector:id},...manual.filter(x=>x.code!==s.code)];save();const connected=f.isConnected;overview()
 if(connected){stock=s.code;drawer()}
 }catch(err){m.textContent=err.name==="TimeoutError"?"已超时，请重试":err.message;b.disabled=false}
})
document.addEventListener("click",async e=>{
 const b=e.target.closest("button,#mask");if(!b)return
 const a=b.dataset,group=b.parentElement.id
 if(b.id==="refreshBtn")return refresh()
 if(["period","boardType","sort"].includes(group)){
 select(group,b.value)
 if(group==="period")days=+b.value
 if(group==="boardType")type=b.value
 if(group==="sort")sort=b.value
 return rank()
 }
 if(group==="buffettTab"){tab=b.value;return overview()}
 if(a.fold){const open=b.closest(".mismatch-bar").classList.toggle("expanded");b.textContent=open?"收起 ▴":"+"+a.fold+" 项提示 ▾";return}
 if(a.remove){manual=manual.filter(x=>x.code!==a.remove);save();overview();if(sector)drawer();return}
 if(a.ai){
 b.disabled=true;b.textContent="正在核验…"
 try{const s=await analyze(a.ai);if(s.reviewDelayed)throw Error();records()[s.code]=s;overview();if(stock===s.code)drawer()}
 catch{b.disabled=false;b.textContent="暂未取得资料，点击重试"}return
 }
 if(!screen){if(a.sector)$("description").textContent="成分股数据尚未载入，请稍后重试";return}
 if(a.sector){sector=flow.sectors.find(s=>s.id===a.sector);filter="all"}
 else if(a.group)filter=a.group
 else if(a.stock)stock=a.stock
 else if(b.id==="back")stock=null
 else if(b.id==="mask"||b.id==="close")stock=sector=null
 else return
 drawer()
})
document.addEventListener("keydown",e=>{
 if($("drawer").inert)return
 if(e.key==="Escape"){stock=sector=null;drawer()}
 if(e.key==="Tab"){
 const all=[...$("drawer").querySelectorAll("input,button:not(:disabled),[tabindex='0']")].filter(x=>x.getClientRects().length)
 if(document.activeElement===(e.shiftKey?all[0]:all.at(-1))){e.preventDefault();(e.shiftKey?all.at(-1):all[0]).focus()}
 }
})
const box=$("floatingTip")
function hide(){box.classList.remove("show");box.setAttribute("aria-hidden","true")}
for(const event of ["pointerover","focusin"])document.addEventListener(event,e=>{
 const t=e.target.closest("[data-tip]");if(!t)return hide()
 const r=t.getBoundingClientRect()
 box.textContent=tips[t.dataset.tip]||t.dataset.tip;box.classList.add("show");box.setAttribute("aria-hidden","false")
 box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,r.left))+"px"
 box.style.top=Math.max(8,r.top>box.offsetHeight+14?r.top-box.offsetHeight-10:Math.min(innerHeight-box.offsetHeight-8,r.bottom+8))+"px"
})
for(const k of ["scroll","focusout","pointerout","resize"])window.addEventListener(k,hide,true)
async function load(name,attempt=0){
 const url=BASE+"/a-share-data/"+name+".json"+(name==="sector_flow"?"?basis=main_f62":"")
 try{
 const res=await fetch(url,{signal:AbortSignal.timeout(30000),cache:"no-store"})
 if(!res.ok)throw Error()
 const obj=await res.clone().json()
 if(!obj.meta||(name==="sector_flow"&&obj.meta.netDefinition!=="main_net_f62"))throw Error()
 try{await (await caches.open("ashare-v1")).put(url,res)}catch{}
 return obj
 }catch{if(attempt<2){await new Promise(resolve=>setTimeout(resolve,900*(attempt+1)));return load(name,attempt+1)}const old=await (await caches.open("ashare-v1")).match(url);if(old){const data=await old.json();if(name!=="sector_flow"||data.meta?.netDefinition==="main_net_f62")return {...data,delayed:true}}throw Error()}
}
async function refresh(){
 $("refreshBtn").disabled=true
 const saved=Object.fromEntries(manual.map(x=>[x.code,records()[x.code]]).filter(x=>x[1]))
 await Promise.all([load("sector_flow").then(x=>{flow=x;rank()}).catch(()=>{if(flow)flow.delayed=true;else $("rankings").innerHTML=empty("板块数据暂不可用，请刷新")}),
 load("buffett_screen").then(x=>{screen=x;for(const [k,v] of Object.entries(saved)){
 if(!x.stocks[k]||(v.asOfDate===x.meta.asOfDate&&v.condition1.gates.g3.source!=="缺失-未核验"))x.stocks[k]=v
 }overview()}).catch(()=>{if(screen)screen.delayed=true;else $("buffettView").innerHTML=empty("选股数据暂不可用，请刷新")})])
 $("refreshLabel").textContent=(!flow||!screen||flow.delayed||screen.delayed||Date.now()-Date.parse(flow.meta.asOf)>45*60000?"数据延迟 · ":"30m · ")+(flow?.meta.asOf.slice(5,16).replace("T"," ")||"重试")
 $("refreshBtn").disabled=false
 if(screen)for(const x of manual)if(!records()[x.code]||records()[x.code].condition1.gates.g3.source==="缺失-未核验")try{records()[x.code]=await analyze(x.code);overview()}catch{}
}
refresh();setInterval(refresh,1800000)
