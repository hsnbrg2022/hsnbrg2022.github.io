import { buildCurrentChanges, btcChangeReading, formatMoney } from "./model.js?v=20261204-server-data";
import { btcObservationTimestamp } from "./data-quality.js?v=20261114-mnav-score";

export const LANGUAGE_STORAGE_KEY = "crypto-signal-tracker:language-v1";

export function fearGreedNote(market, language = "zh", now = new Date()) {
  const en = language === "en";
  const policy = en ? "Primary: Alternative.me BTC index" : "主指标：Alternative.me BTC指数";
  const failed = market.fngReadStatus === "failed" ? (en ? " · Primary read failed; previous value retained" : " · 主源读取失败，保留旧值") : "";
  const legacy = market.fngSource === "CoinMarketCap" || market.fngIndicator === "cmc-market"
    ? (en ? " · Legacy CMC value is not the primary index" : " · 旧CMC值不是主指标") : "";
  const aux = market.fngAux;
  if (!aux) return policy + failed + legacy;
  const time = btcObservationTimestamp(aux.observedAt);
  const valid = Number.isFinite(aux.value) && aux.value >= 0 && aux.value <= 100 && Number.isFinite(time) && time <= now.getTime();
  if (!valid) return policy + failed + legacy + (en ? " · CMC auxiliary unavailable; excluded from main judgment" : " · CMC辅助暂无可核验读数，不参与主判断");
  const date = new Date(time).toISOString().replace("T", " ").replace(".000Z", " UTC");
  const state = now.getTime() - time > 36 * 3600000 ? (en ? "historical" : "旧值") : (en ? "current" : "时效内");
  const read = aux.readStatus === "failed" ? (en ? "; read failed, retained" : "；读取失败保留") : "";
  return policy + failed + legacy + (en
    ? " · CMC auxiliary (different index): " + aux.value + " · " + date + " · " + state + read + "; excluded from main judgment"
    : " · CMC辅助（不同指数）：" + aux.value + " · " + date + " · " + state + read + "；不参与主判断");
}

const MESSAGES = {
  zh: {
    dailyBaselineReady: "本浏览器昨日基线：{time}（UTC+8）。仅比较保存时有效的历史读数与当前有效读数；非滚动 24h 涨幅。",
    dailyBaselineMissing: "暂无昨日对比：本浏览器未保存昨日刷新快照；不使用更早数据替代。",
    dailyHistoryUnavailable: "本浏览器历史不可读取或格式异常，暂停昨日比较；原记录未覆盖。",
    dailyHistorySaveFailed: "今日基线未能保存；当前数据仍可查看。请检查浏览器存储权限或空间。",
    refreshing: "正在刷新…", refreshProgress: "已完成检查 {completed}/{total} 项。",
    refreshWaiting: "正在等待本地刷新结果。", refreshLastCheck: " 最近：{name} · {status}。",
    refreshCheckOk: "检查成功", refreshCheckFailed: "失败，保留旧值", refreshCheckPending: "等待检查，保留原值",
    refreshIncremental: "已完成项即时显示；未完成项保留原值。检查成功不代表数据仍在时效内。",
    refreshLocalChecks: "本次本地检查进度；卡片保留原值，服务保存完成后统一显示结果。",
    sourceMissing: "未填写来源", quoteObservedTime: "来源观测时间：{date}",
    refreshAtomic: "当前显示保留，全部检查结束后统一更新；检查成功不代表数据仍在时效内。",
    readTimeout: "读取超过 10 秒，请稍后重试",
    freshnessUnknown: "日期待核验", trueMarketMeanDatePending: "TMM 尚无可核验的完整 UTC 日，保留旧值，暂停当前参考位判断。",
    writeBusy: "正在发布或保存，本次未写入数据，请稍后重试。",
    requestFailed: "请求未能确认成功。若为保存操作，请先核对当前数据再重试，避免重复写入。",
    storageUnavailable: "浏览器存储不可用或空间不足；个人修改未保存，请保留输入并检查存储权限。",
    browserCacheUnavailable: "个人多空比记录不可读取或格式异常，暂用发布值；原记录未删除。请检查浏览器存储权限或备份记录。",
    languageSessionOnly: "语言已切换，但浏览器存储不可用，本次选择未持久保存。",
    snapshotSaved: "快照已保存（共 {count} 份）", snapshotAction: "保存快照",
    btcTime: "来源观测时间 {time}（UTC+8）；15 分钟内有效，不使用获取时间判断。",
    btcCurrencyUnknown: "币种待核验",
    btcChangeRolling: "24h", btcChangeUtcOpen: "较 UTC 开盘", btcChangePreviousClose: "较前收盘", btcChangeHistorical: "历史样本对比", btcChangeUnknown: "涨幅口径待核验",
    stablecoinUnverified: "七日口径待核验 · 旧值不计入当期", stablecoinAux: "辅助观察 · CoinGecko 24h {change} · 总市值 {total} · 数据时间 {date}。样本与七日主源不同，不参与评分。",
    stablecoinSevenDayFailed: "七日源更新失败 · 保留主读数",
    marketFresh: "时效内", marketStale: "旧值", marketUnknown: "待核验", marketTime: "来源观测时间 {time}（UTC+8）；BTC 15 分钟、F&G 36 小时有效，刷新失败不会重置此时间。", marketTimeUnknown: "读数时间待核验", marketPending: "待更新/核验", pricePending: "BTC 报价待更新或核验，暂停当前偏离判断。",
    wmaVerified: "200 个完整周 · UTC 周一边界", wmaRetained: "更新失败 · 保留上次完整周值", wmaUnverified: "保留旧值 · 周样本口径待核验",
    mnavBasisUnknown: "资本资料日期待核验", mnavBasisStale: "资本资料超过 7 个自然日", mnavBasisIncomplete: "资本资料不完整", mnavClassificationUnknown: "资本转换分类待核验",
    mnavCapitalSourceMissing: "缺少官方持仓及美元资产披露",
    mnavCapitalSharesMissing: "缺少官方完全摊薄股数",
    mnavCapitalClaimsMissing: "缺少同日债务和优先股余额明细",
    mnavCapitalMismatch: "资本披露日期或数据不一致",
    mnavCapitalConversionMissing: "转换分类与完全摊薄股数待核验",
    mnavCapitalPending: "资本资料待核验", mnavCapitalVerified: "资本资料已核验", mnavQuoteUnverified: "官方行情待更新或核验 · 不计入当期",
    mnavBadgePending: "待更新／核验", mnavMarketObserved: "官方行情时间（UTC+8）",
    mnavBadgeScore: "{score} 分", mnavNetBps: "每股净 BTC 价值 {value}", mnavOfficialQuoteTime: "官方行情 {time}（美东）",
    mnavPremium: "MSTR 股价比每股净 BTC 价值高约 {percent}%。", mnavDiscount: "MSTR 股价比每股净 BTC 价值低约 {percent}%。", mnavParity: "MSTR 股价与每股净 BTC 价值大致相当。",
    mnavDetails: "查看采集状态", mnavNetBtcDetail: "净 BTC（估值口径）", mnavBtcPriceDetail: "BTC 价格",
    qualityFresh: "时效内 · 参与当期确认", qualityStale: "数据过期 · 仅供历史参考", qualityUnknown: "日期待核验 · 不计入当期确认", qualityPending: "未计入当期", qualityIncomplete: "覆盖不完整 · 不作全局确认",
    healthTitle: "查看更新状态", healthMode: "模式", healthSnapshotMode: "后台采集 · 前端读取快照", healthMarketDate: "MSTR 行情日期", healthSnapshotCreated: "快照生成（UTC+8）", healthReadCheck: "最近快照检查（UTC+8）", healthReadStatus: "快照读取结果", healthReadOk: "读取成功", healthReadFailed: "读取失败 · 保留原读数", healthReadError: "本次读取失败原因", healthBackendCheck: "后台记录检查时间（UTC+8）", healthBackendSuccess: "最近成功采集（UTC+8）", healthBackendError: "该次后台记录错误", healthUnknown: "暂无可核验记录", healthReadOnlyNote: "后台状态仅反映最近读到的已发布记录，不保证此刻仍正常。读取快照不等于重新采集；检查时间不代表行情日期或资本资料已确认。",
    healthBackendExecution: "记录执行环境", healthCloud: "GitHub 后台", healthLocal: "本地采集", healthBackendStatus: "该次后台记录结果", healthCollectionFailed: "采集失败 · 保留旧行情", healthCollected: "采集成功 · 快照已更新", healthUnchanged: "检查成功 · 行情无变化", healthNoError: "该次记录无错误", healthUpstreamFailed: "官方接口请求失败", healthQuoteInvalid: "官方行情字段或时间无效", healthValidationFailed: "行情校验未通过", healthCollectorFailed: "采集器或存储异常",
    etfHealthMarketDate: "ETF 记录交易日期", etfHealthReadFailed: "读取失败 · 保留原资金流", etfHealthCollectionFailed: "采集失败 · 保留旧资金流", etfHealthUnchanged: "检查成功 · 资金流无变化", etfHealthUpstreamFailed: "免费资金流来源不可用", etfHealthCompleteness: "后台记录区间完整性", etfHealthComplete: "已记录区间无缺日", etfHealthMissing: "采集成功但存在缺日", etfHealthMissingDates: "缺少交易日", etfHealthReadOnlyNote: "后台状态仅反映最近读到的已发布记录；读取快照不等于重新采集。无缺日仅指后台已记录区间，不保证最新交易日已公布，也不验证本浏览器的手工覆盖。",
    qualityCoverage: "有效覆盖 {count}/{total} · 待更新/核验 {pending} 项",
    sharedQualityRules: "ETF 按已校验交易日；mNAV 按 fuckbtc.com；多空比按同档的 15 分钟有效期；美元按 ECB 参考日；黄金按已确认 UTC 日终计入覆盖，0 分。",
    qualityRules: "ETF/mNAV 行情 2 个交易日；mNAV 按合格官方行情评分，资本资料另按 7 个自然日核验；稳定币/DXY/黄金 3 天；MVRV/Puell 最近完整 UTC 日值 3 天；多空比 24 小时；Fed 45 天。缺日期不计入当期；交易日历已核对 2026–2028 年 NYSE 休市安排。",
    etfEditsCount: "本浏览器覆盖 {count} 个日期", etfLegacyTitle: "旧版 ETF 缓存存档（可选择迁移）",
    etfLegacyNote: "旧副本永久保留在本浏览器。系统无法识别哪些日期曾被修改，请仅勾选要保留的日期；所选日期以个人值为准，其他日期跟随发布数据。关闭窗口不会迁移。",
    etfMigrate: "保留所选日期", etfSkipLegacy: "使用发布值，保留存档", etfSelectDates: "请先选择要保留的日期",
    etfMigrationNotice: "发现旧版 ETF 手工缓存，原副本已保留。目前使用发布数据；请在 ETF 手动维护中选择需要保留的旧记录。",
    etfMigrationSaved: "迁移选择已保存；旧副本仍保留", etfCacheError: "ETF 浏览器缓存无法解析，未删除原文，暂用发布数据。可在手动维护中恢复发布值并备份旧缓存。",
    etfConflicts: "发布数据也修改了这些日期：{dates}。当前保留你的个人值；恢复发布值可取消个人覆盖。",
    brand: "看板追踪器", backTop: "回到顶部", switchLanguage: "Switch to English", languageButton: "EN",
    heroTitle: "先看信号，<br><em>再做决定。</em>", heroCopy: "将资金、宏观、链上估值与仓位结构压缩成一张每日决策面板。",
    refresh: "刷新最新数据", refreshTitle: "更新 ETF、mNAV、BTC、F&G、稳定币、Fed、True Market Mean、DXY、黄金、MVRV、Puell 与 200WMA", copy: "复制全文",
    todayStatus: "今日状态", calculating: "正在计算信号…", briefing: "近期研判", summary: "摘要", changes: "基线对比与当前信号", risks: "风险提示", watch: "宏观观察",
    updateBriefing: "更新研判", briefingUnavailable: "AI 研判服务暂未开放。",
    refreshSharedSnapshot: "正在读取服务器统一数据。", serverDataLoaded: "已读取服务器最新行情。",
    serverDataUnavailable: "服务器行情暂不可用，可稍后刷新重试。",
    serverDataRetained: "服务器暂未返回新数据，当前显示上次收到的数据及原时间。",
    briefingRefreshing: "正在检查各栏目的最新数据…", briefingGenerating: "DeepSeek 正在生成研判…",
    briefingFailed: "研判暂未更新，请稍后重试。", briefingBusy: "另一项研判正在生成，请稍后重试。",
    briefingAuth: "DeepSeek 认证失败，请检查本地服务配置。", briefingBalance: "DeepSeek 余额不足，请检查账户。",
    briefingRateLimit: "DeepSeek 请求过于频繁，请稍后重试。", briefingTimeout: "DeepSeek 响应超时，请稍后重试。",
    briefingTitle: "DeepSeek · 未来 7–14 天", briefingTime: "数据检查 {checked} · 生成 {generated} · 有效至 {expires}（北京时间）",
    briefingOffline: "暂时无法连接研判服务。", briefingExpired: "已过期 · 仅供回顾", briefingReused: "现有研判仍在有效期内。",
    briefingQuota: "今日 10 次调用额度已用完。", briefingCooldown: "请求过于频繁，请稍后再试。",
    briefingRemaining: "今日剩余 {count}/10 次",
    briefing_outlook: "趋势判断", briefing_macro: "宏观面", briefing_flows: "资金面", briefing_sentiment: "情绪与仓位",
    briefing_onchain: "链上估值", briefing_watch: "什么会改变判断",
    footer: "页面与近期研判共用服务器行情。仅供研究与信息整理，不构成投资建议。", footerLocal: "本地维护会同步生成公开版数据文件。仅供研究与信息整理，不构成投资建议。",
    lastUpdated: "快照时间 {time}（UTC+8）", syncing: "正在同步最新数据…", cached: "最近缓存",
    aboveWma: "价格位于长期成本线上方", belowWma: "价格位于长期成本线下方",
    bullishNoRed: "偏多主导 · 无红灯", redSignals: "出现 {count} 项风险信号", mixedSignals: "信号分化 · 保持观察",
    onchainFreeDirect: "免费公开日值 · 自动查询", onchainDirect: "官方日值 · 自动查询", onchainSnapshot: "日频自动快照", onchainPending: "等待自动数据",
    maintain: "手动维护", manual: "手动口径", publishedRefresh: "发布时已刷新", visitorRefresh: "访客刚刚刷新", refreshFailed: "刷新失败 · 保留最近值", mnavAuto: "交易日自动更新",
    etfSharedAsOf: "服务器历史 · 截至 {date}",
    etfSharedAwaiting: "截至 {date} · 下一交易日待齐报",
    etfSharedPending: "等待服务器已校验的 ETF 历史",
    etfBadgePending: "待齐报",
    etfBadgeDisputed: "待核验",
    etfCarryForward: "{date} 待齐报，沿用上一交易日已确认数据计分。",
    etfDisclosurePending: "{date} 数据待齐报，暂不计分。以上为已确认历史。",
    etfSourcesDisputed: "{date} 来源差异待核验，暂不计分。以上为已确认历史。",
    etfHistoryStale: "保留已确认历史，数据待更新，暂不计分。",
    positioningAutoRefresh: "5 分钟档 · {time} 北京时间",
    positioningAutoWaiting: "等待币安更新",
    positioningAutoContext: "币安大户同档数据 · 参与评分",
    positioningAutoPending: "未取得 15 分钟内的完整配对",
    positioningChartTitle: "仓帐比走势",
    positioningChartRangeAria: "仓帐比走势时间范围",
    positioningChartAria: "仓帐比折线图",
    positioningChartRangeSummary: "区间 {min}–{max}",
    positioningChartThresholdHint: "S+阈值 ≥1.40",
    positioningChartRatioShort: "仓帐比",
    positioningChartAccountShort: "账户",
    positioningChartPositionShort: "仓位",
    positioningChartPending: "历史点位积累中，至少需要 2 个 5 分钟档记录。",
    positioningTitle: "手动维护多空比", positioningNote: "只需填写账户比与仓位比；仓帐比、信号等级和解读将自动计算。数据仅保存在当前浏览器，不会影响其他访客。",
    positioningLocalNote: "只需填写账户比与仓位比；仓帐比、信号等级和解读将自动计算。保存会同步更新 GitHub Pages 发布快照。",
    accountRatio: "账户比", positionRatio: "仓位比", bookAccountRatio: "仓帐比（自动计算）", ratioHelp: "仓位比 ÷ 账户比，仅展示、不可编辑",
    reset: "恢复发布值", cancel: "取消", saveBrowser: "保存到本浏览器", saveAndSync: "保存并同步", close: "关闭",
    savedPositioning: "多空比已保存到当前浏览器", savedPositioningLocal: "多空比已保存，公开版快照已同步", resetPositioning: "已恢复发布时的多空比", invalidRatio: "账户比必须大于 0，且仓位比必须为有效数字", saveFailed: "保存失败",
    loadingDashboard: "看板数据仍在加载，请稍后重试", languageChanged: "已切换为中文",
    indicatorHelpLabel: "查看{indicator}说明", indicatorGuide: "指标说明", confluenceTitle: "组合信号",
    trueMarketMeanEyebrow: "活跃投资者成本基础", trueMarketMeanSupport: "BTC 高于成本线 {distance}% · 下方成本支撑", trueMarketMeanResistance: "BTC 低于成本线 {distance}% · 上方成本阻力", trueMarketMeanTesting: "BTC 距成本线 {distance}% · 正在测试",
    trueMarketMeanAsOf: "数据截至 {date}", trueMarketMeanManual: "手工维护", trueMarketMeanAuto: "每日自动更新", trueMarketMeanPublished: "公开日值 · 来源直接读数", trueMarketMeanFailed: "自动更新失败 · 保留最近值", freshnessFresh: "数据正常", freshnessAging: "数据可能滞后", freshnessStale: "数据已过期",
    etfLiveAsOf: "交易日数据 · 截至 {date}", etfSnapshotAsOf: "发布快照 · 截至 {date}", etfStaleAsOf: "ETF 数据可能滞后 · 截至 {date}", etfFailedAsOf: "刷新失败 · 保留 {date} 数据",
    etfMaintenanceTitle: "维护 BTC ETF 资金流", etfMaintenanceNote: "只需填写交易日期和当日总净流量，系统将自动计算连续天数、累计金额和信号状态。", etfTradeDate: "交易日期", etfNetFlow: "当日总净流量（百万美元）", etfNetFlowHelp: "正数表示净流入，负数表示净流出", etfManualSource: "人工核对来源", etfRecentHistory: "最近记录", etfRecentHistoryHint: "点击任一记录可载入并修改", etfEditAction: "修改", etfEditingRecord: "正在修改 {date} 的记录；保存后将覆盖原值。", etfUpdateAndSync: "保存修改并同步", etfUpdateBrowser: "保存修改到本浏览器", etfPublishHint: "保存后将同步公开版快照；上传 etf-flows.json 和 dashboard.json 即可发布给访客。", etfSave: "保存并同步", etfSaved: "ETF 数据已保存，公开版快照已同步", etfUpdated: "ETF 最近记录已修改，公开版快照已同步", etfLoading: "正在读取 ETF 历史…",
    etfLocalNote: "填写交易日期和当日总净流量；点击最近记录可回填并修改，保存会更新本地看板和 GitHub Pages 发布数据。", etfBrowserNote: "填写交易日期和当日总净流量；点击最近记录可回填并修改。公开版修改只保存在当前浏览器。", etfLocalPolicy: "全局发布方式：本地保存后，上传 dashboard.json 与 etf-flows.json 到 GitHub 根目录。", etfBrowserPolicy: "浏览器本地数据：不会写回 GitHub，不会同步到其他设备或访客。", etfSavedBrowser: "ETF 数据已保存到当前浏览器，不影响其他访客", etfUpdatedBrowser: "ETF 最近记录已修改并保存到当前浏览器", etfResetBrowser: "已恢复 GitHub 发布的 ETF 数据", etfLoadFailed: "无法读取 ETF 历史", browserOnlyShort: "当前浏览器手工数据",
    capital: "资金面", capitalSub: "资本是否在入场", macro: "宏观", macroSub: "流动性环境是否友好", onchain: "链上估值", onchainSub: "周期位置", positioning: "仓位情绪", positioningSub: "衍生品结构",
    statusGreen: "触发", statusYellow: "观察", statusRed: "风险", statusOff: "未触发"
  },
  en: {
    dailyBaselineReady: "Yesterday's browser-local baseline: {time} (UTC+8). Only readings valid at capture and valid current readings are compared; this is not a rolling 24h change.",
    dailyBaselineMissing: "No comparison for yesterday: this browser has no saved refresh snapshot from yesterday. Older data is not substituted.",
    dailyHistoryUnavailable: "Browser history is unreadable or invalid. Yesterday's comparison is paused; original records were not overwritten.",
    dailyHistorySaveFailed: "Today's baseline could not be saved; current data remains available. Check browser storage access or space.",
    refreshing: "Refreshing…", refreshProgress: "Checks completed: {completed}/{total}.",
    refreshWaiting: "Waiting for local refresh results.", refreshLastCheck: " Latest: {name} · {status}.",
    refreshCheckOk: "Check succeeded", refreshCheckFailed: "Failed; previous value retained", refreshCheckPending: "Waiting; previous value retained",
    refreshIncremental: "Completed items appear immediately; pending items keep previous values. A successful check does not establish freshness.",
    refreshLocalChecks: "Current local checks; cards retain previous values until the service finishes saving the result.",
    sourceMissing: "Source not specified", quoteObservedTime: "Source observation: {date}",
    refreshAtomic: "Current values stay visible until all checks finish. A successful check does not guarantee freshness.",
    readTimeout: "Read timed out after 10 seconds. Please try again.",
    freshnessUnknown: "Date unverified", trueMarketMeanDatePending: "TMM has no verified completed UTC day. The previous value is retained; reference-level analysis is paused.",
    writeBusy: "Another save or publication is in progress. Nothing was written; please retry shortly.",
    requestFailed: "Request success could not be confirmed. For a save, check current data before retrying to avoid a duplicate write.",
    storageUnavailable: "Browser storage is unavailable or full. Personal changes were not saved; keep your input and check storage access.",
    browserCacheUnavailable: "Personal long/short data is unreadable or invalid; published values are shown. Original records were not deleted. Check storage access or back up the records.",
    languageSessionOnly: "Language switched, but browser storage is unavailable. This preference was not saved.",
    snapshotSaved: "Snapshot saved ({count} total)", snapshotAction: "Save snapshot",
    btcTime: "Source observation time {time} (UTC+8); valid for 15 minutes, not based on retrieval time.",
    btcCurrencyUnknown: "Currency unverified",
    btcChangeRolling: "24h", btcChangeUtcOpen: "vs UTC open", btcChangePreviousClose: "vs previous close", btcChangeHistorical: "vs historical sample", btcChangeUnknown: "Change basis unverified",
    stablecoinUnverified: "Seven-day basis unverified · Historical value excluded", stablecoinAux: "Context only · CoinGecko 24h {change} · Market cap {total} · As of {date}. Different universe from the seven-day source; excluded from scoring.",
    stablecoinSevenDayFailed: "Seven-day update failed · Main reading retained",
    marketFresh: "Current", marketStale: "Historical", marketUnknown: "Unverified", marketTime: "Source observation time {time} (UTC+8); valid for 15 minutes (BTC) / 36 hours (F&G). Failed refreshes do not reset this time.", marketTimeUnknown: "Reading time unverified", marketPending: "Update/verification needed", pricePending: "BTC awaits an update or verification; current deviation analysis is paused.",
    wmaVerified: "200 completed weeks · UTC Monday", wmaRetained: "Update failed · Previous weekly value retained", wmaUnverified: "Previous value · Weekly basis unverified",
    mnavBasisUnknown: "Capital disclosure date unverified", mnavBasisStale: "Capital disclosures older than 7 calendar days", mnavBasisIncomplete: "Capital disclosures incomplete", mnavClassificationUnknown: "Capital conversion classification unverified",
    mnavCapitalSourceMissing: "Official BTC holdings and USD asset disclosures missing",
    mnavCapitalSharesMissing: "Official fully diluted share count missing",
    mnavCapitalClaimsMissing: "Same-date debt and preferred stock balances missing",
    mnavCapitalMismatch: "Capital disclosure dates or values disagree",
    mnavCapitalConversionMissing: "Conversion classification and diluted shares need verification",
    mnavCapitalPending: "Capital disclosures unverified", mnavCapitalVerified: "Capital disclosures verified", mnavQuoteUnverified: "Official quote needs an update or verification · Excluded from scoring",
    mnavBadgePending: "Update or verification needed", mnavMarketObserved: "Official quote observation (UTC+8)",
    mnavBadgeScore: "{score} pt", mnavNetBps: "Net BTC value per share {value}", mnavOfficialQuoteTime: "Official quote {time} ET",
    mnavPremium: "MSTR trades about {percent}% above its net BTC value per share.", mnavDiscount: "MSTR trades about {percent}% below its net BTC value per share.", mnavParity: "MSTR trades near its net BTC value per share.",
    mnavDetails: "View collection status", mnavNetBtcDetail: "Net BTC (valuation basis)", mnavBtcPriceDetail: "BTC price",
    qualityFresh: "Within freshness window · Included", qualityStale: "Stale · Historical reference only", qualityUnknown: "Date unverified · Not counted", qualityPending: "Not counted", qualityIncomplete: "Incomplete coverage · No overall confirmation",
    healthTitle: "View update status", healthMode: "Mode", healthSnapshotMode: "Background collection · Snapshot read", healthMarketDate: "MSTR market date", healthSnapshotCreated: "Snapshot created (UTC+8)", healthReadCheck: "Latest snapshot check (UTC+8)", healthReadStatus: "Snapshot read result", healthReadOk: "Read succeeded", healthReadFailed: "Read failed · Previous reading retained", healthReadError: "Snapshot read failure", healthBackendCheck: "Recorded backend check (UTC+8)", healthBackendSuccess: "Latest successful collection (UTC+8)", healthBackendError: "Error in that backend record", healthUnknown: "No verified record", healthReadOnlyNote: "Backend status reflects the latest published record read, not guaranteed current health. Reading is not recollection; check time does not confirm the market date or capital information.",
    healthBackendExecution: "Record execution environment", healthCloud: "GitHub background job", healthLocal: "Local collector", healthBackendStatus: "Recorded backend result", healthCollectionFailed: "Collection failed · Previous quote retained", healthCollected: "Collection succeeded · Snapshot updated", healthUnchanged: "Check succeeded · Quote unchanged", healthNoError: "No error in that record", healthUpstreamFailed: "Official API request failed", healthQuoteInvalid: "Invalid official quote fields or time", healthValidationFailed: "Quote validation failed", healthCollectorFailed: "Collector or storage error",
    etfHealthMarketDate: "ETF recorded trading date", etfHealthReadFailed: "Read failed · Previous flows retained", etfHealthCollectionFailed: "Collection failed · Previous flows retained", etfHealthUnchanged: "Check succeeded · Flows unchanged", etfHealthUpstreamFailed: "Free flow sources unavailable", etfHealthCompleteness: "Recorded backend interval coverage", etfHealthComplete: "No missing days within recorded interval", etfHealthMissing: "Collection succeeded but trading days missing", etfHealthMissingDates: "Missing trading days", etfHealthReadOnlyNote: "Backend status reflects the latest published record read; reading is not recollection. Coverage only refers to the backend recorded interval, not availability of the latest trading day or verification of this browser's manual overrides.",
    qualityCoverage: "Valid coverage {count}/{total} · {pending} pending update/verification",
    sharedQualityRules: "ETF uses verified sessions. mNAV uses fuckbtc.com. Positioning requires a matched reading within 15 minutes. The dollar proxy uses ECB reference dates. A confirmed UTC gold close counts towards coverage and earns 0 points.",
    qualityRules: "ETF/mNAV quotes: 2 trading days. mNAV scoring uses validated official quotes. Capital disclosures are checked separately within 7 calendar days; stablecoins/DXY/gold: 3 days; MVRV/Puell: latest completed UTC day within 3 days; positioning: 24 hours; Fed: 45 days. Undated data is excluded. NYSE full-day closures are verified for 2026–2028.",
    etfEditsCount: "Browser overrides on {count} date(s)", etfLegacyTitle: "Legacy ETF cache archive (select records to migrate)",
    etfLegacyNote: "The original copy stays in this browser. We cannot infer which dates you edited. Select only records you want to keep; other dates follow published data. Closing this window does not migrate anything.",
    etfMigrate: "Keep selected dates", etfSkipLegacy: "Use published data; keep archive", etfSelectDates: "Select the dates to keep first",
    etfMigrationNotice: "Legacy ETF cache found and preserved. Published data is shown for now. Open ETF maintenance to select old records you want to keep.",
    etfMigrationSaved: "Migration choice saved; original archive retained", etfCacheError: "ETF browser cache could not be read. Its original text is preserved; published data is shown. Reset in ETF maintenance to back up and replace the invalid cache.",
    etfConflicts: "Published data also changed these dates: {dates}. Your personal values take precedence. Reset to published data to remove your overrides.",
    brand: "Dashboard Tracker", backTop: "Back to top", switchLanguage: "切换到中文", languageButton: "中文",
    heroTitle: "Read the signals.<br><em>Then decide.</em>", heroCopy: "A daily decision dashboard spanning capital flows, macro liquidity, on-chain valuation and positioning.",
    refresh: "Refresh latest data", refreshTitle: "Update ETF flows, mNAV, BTC, F&G, stablecoins, Fed, True Market Mean, DXY, gold, MVRV, Puell and 200WMA", copy: "Copy report",
    todayStatus: "Today's status", calculating: "Calculating signals…", briefing: "Market outlook", summary: "Summary", changes: "Baseline comparison & current signals", risks: "Risk alerts", watch: "Macro watch",
    updateBriefing: "Update outlook", briefingUnavailable: "AI outlook updates are not available yet.",
    refreshSharedSnapshot: "Reading the shared server data.", serverDataLoaded: "Latest server data loaded.",
    serverDataUnavailable: "Server data is temporarily unavailable. Refresh to try again.",
    serverDataRetained: "The server is unavailable. Showing the previous data with its original timestamp.",
    briefingRefreshing: "Checking the latest dashboard data…", briefingGenerating: "DeepSeek is generating the outlook…",
    briefingFailed: "The outlook could not be updated. Try again shortly.", briefingBusy: "Another outlook is being generated. Try again shortly.",
    briefingAuth: "DeepSeek authentication failed. Check the local service configuration.", briefingBalance: "The DeepSeek account has insufficient balance.",
    briefingRateLimit: "DeepSeek rate limit reached. Try again shortly.", briefingTimeout: "DeepSeek timed out. Try again shortly.",
    briefingTitle: "DeepSeek · Next 7–14 days", briefingTime: "Data checked {checked} · Generated {generated} · Valid until {expires} (Beijing time)",
    briefingOffline: "The outlook service is temporarily unreachable.", briefingExpired: "Expired · For reference", briefingReused: "The current outlook is still valid.",
    briefingQuota: "Today's 10 calls have been used.", briefingCooldown: "Too many requests. Try again shortly.",
    briefingRemaining: "{count}/10 calls left today",
    briefing_outlook: "Outlook", briefing_macro: "Macro", briefing_flows: "Capital flows", briefing_sentiment: "Sentiment and positioning",
    briefing_onchain: "On-chain valuation", briefing_watch: "What would change the outlook",
    footer: "The dashboard and AI outlook use the same server data. For research only; not financial advice.", footerLocal: "Local maintenance generates the public data files for publishing. For research only; not financial advice.",
    lastUpdated: "Snapshot time {time} (UTC+8)", syncing: "Syncing latest data…", cached: "cached",
    aboveWma: "Price is above the long-term cost basis", belowWma: "Price is below the long-term cost basis",
    bullishNoRed: "Bullish bias · No red flags", redSignals: "{count} risk signal(s)", mixedSignals: "Mixed signals · Stay selective",
    onchainFreeDirect: "Free public daily data · Auto query", onchainDirect: "Official daily data · Auto query", onchainSnapshot: "Automatic daily snapshot", onchainPending: "Awaiting automatic data",
    maintain: "Maintain", manual: "Manual", publishedRefresh: "Refreshed at publish", visitorRefresh: "Just refreshed", refreshFailed: "Refresh failed · Using last value", mnavAuto: "Updated automatically each trading day",
    etfSharedAsOf: "Server history through {date}",
    etfSharedAwaiting: "Through {date} · Next session pending",
    etfSharedPending: "Awaiting validated ETF history",
    etfBadgePending: "Pending reports",
    etfBadgeDisputed: "Under review",
    etfCarryForward: "{date} pending. Scoring uses the previous confirmed session.",
    etfDisclosurePending: "{date} reports pending. Excluded from scoring. Confirmed history shown above.",
    etfSourcesDisputed: "{date} sources disagree. Excluded from scoring. Confirmed history shown above.",
    etfHistoryStale: "Confirmed history retained; awaiting an update and excluded from scoring.",
    positioningAutoRefresh: "5-min observation · {time} UTC+8",
    positioningAutoWaiting: "Awaiting Binance data",
    positioningAutoContext: "Matched Binance top trader data · Scoring eligible",
    positioningAutoPending: "No matched pair within the last 15 minutes",
    positioningChartTitle: "Position/account trend",
    positioningChartRangeAria: "Position/account chart timeframe",
    positioningChartAria: "Position/account ratio line chart",
    positioningChartRangeSummary: "Range {min}–{max}",
    positioningChartThresholdHint: "S+ ≥ 1.40",
    positioningChartRatioShort: "P/A",
    positioningChartAccountShort: "Acct",
    positioningChartPositionShort: "Pos",
    positioningChartPending: "Collecting history; at least two 5-minute observations are needed.",
    positioningTitle: "Maintain long/short ratios", positioningNote: "Enter the account ratio and position ratio. The position/account ratio, signal tier and interpretation are calculated automatically. Values are stored only in this browser.",
    positioningLocalNote: "Enter the account and position ratios. The derived ratio and signal are calculated automatically, then synced to the GitHub Pages snapshot.",
    accountRatio: "Account ratio", positionRatio: "Position ratio", bookAccountRatio: "Position / account (calculated)", ratioHelp: "Position ratio ÷ account ratio. Display only; not editable.",
    reset: "Restore published", cancel: "Cancel", saveBrowser: "Save in this browser", saveAndSync: "Save and sync", close: "Close",
    savedPositioning: "Long/short ratios saved in this browser", savedPositioningLocal: "Long/short ratios saved and the public snapshot is synced", resetPositioning: "Published long/short ratios restored", invalidRatio: "Account ratio must be above 0 and position ratio must be valid", saveFailed: "Save failed",
    loadingDashboard: "Dashboard is still loading. Please try again shortly.", languageChanged: "Switched to English",
    indicatorHelpLabel: "About {indicator}", indicatorGuide: "Indicator guide", confluenceTitle: "Confluence signal",
    trueMarketMeanEyebrow: "Active-investor cost basis", trueMarketMeanSupport: "BTC is {distance}% above · Cost-basis support below", trueMarketMeanResistance: "BTC is {distance}% below · Cost-basis resistance above", trueMarketMeanTesting: "BTC is {distance}% from the cost basis · Testing the level",
    trueMarketMeanAsOf: "Data as of {date}", trueMarketMeanManual: "Manually maintained", trueMarketMeanAuto: "Updated automatically each day", trueMarketMeanPublished: "Public daily value · Published reading", trueMarketMeanFailed: "Auto-update failed · Keeping last value", freshnessFresh: "Current", freshnessAging: "May be stale", freshnessStale: "Stale data",
    etfLiveAsOf: "Trading-day data · As of {date}", etfSnapshotAsOf: "Published snapshot · As of {date}", etfStaleAsOf: "ETF data may be stale · As of {date}", etfFailedAsOf: "Refresh failed · Keeping {date} data",
    etfMaintenanceTitle: "Maintain BTC ETF flows", etfMaintenanceNote: "Enter the trading date and daily total net flow. Streaks, cumulative flow and signal status are calculated automatically.", etfTradeDate: "Trading date", etfNetFlow: "Daily total net flow (USD millions)", etfNetFlowHelp: "Positive means net inflow; negative means net outflow", etfManualSource: "Manual verification source", etfRecentHistory: "Recent records", etfRecentHistoryHint: "Select any record to load and edit it", etfEditAction: "Edit", etfEditingRecord: "Editing the {date} record. Saving will replace its previous value.", etfUpdateAndSync: "Save changes and sync", etfUpdateBrowser: "Save changes in this browser", etfPublishHint: "Saving syncs the public snapshot. Upload etf-flows.json and dashboard.json to publish it for visitors.", etfSave: "Save and sync", etfSaved: "ETF flow saved and the public snapshot is synced", etfUpdated: "Recent ETF record updated and the public snapshot is synced", etfLoading: "Loading ETF history…",
    etfLocalNote: "Enter the trading date and daily total net flow. Select a recent record to load and edit it; saving updates the local dashboard and GitHub Pages data.", etfBrowserNote: "Enter the trading date and daily total net flow. Select a recent record to edit it. Public-site changes stay only in this browser.", etfLocalPolicy: "Global publishing: after saving locally, upload dashboard.json and etf-flows.json to the GitHub repository root.", etfBrowserPolicy: "Browser-local data: it is not written back to GitHub and does not sync to other devices or visitors.", etfSavedBrowser: "ETF flows saved in this browser only; other visitors are unaffected", etfUpdatedBrowser: "Recent ETF record updated in this browser", etfResetBrowser: "Published ETF data restored", etfLoadFailed: "Unable to load ETF history", browserOnlyShort: "Browser-local manual data",
    capital: "Capital flows", capitalSub: "Is capital entering?", macro: "Macro", macroSub: "Is liquidity supportive?", onchain: "On-chain valuation", onchainSub: "Where are we in the cycle?", positioning: "Positioning", positioningSub: "Derivatives structure",
    statusGreen: "Active", statusYellow: "Watch", statusRed: "Risk", statusOff: "Inactive"
  }
};

const INDICATOR_HELP = {
  zh: {
    topTraderPositioning: {
      title: "币安大户多空比",
      summary: "账户比看做多与做空的大户账户数。持仓比看两边的持仓量。仓帐比等于持仓比除以账户比。",
      points: [
        "S+（绿灯，加 1 分）：账户比 ≤ 1.15、持仓比 ≥ 1.50、仓帐比 ≥ 1.40，三项同时满足。",
        "账户比和持仓比都 ≥ 1.50，显示「多头拥挤」，得 0 分。其余组合显示「结构中性」，得 0 分。",
        "自动数据来自币安 BTCUSDT 永续同一档 5 分钟快照。配对不完整或超过 15 分钟时，显示待更新，退出当期评分。"
      ]
    },
    btcEtfFlows: {
      title: "BTC ETF 资金流",
      summary: "汇总美国现货比特币 ETF 每个交易日的净申购与净赎回，用于观察机构配置资金方向。",
      points: ["正值代表当日净流入，负值代表当日净流出；单位为百万美元。", "数据只在美股交易日产生，通常在美国晚间陆续更新；周末停留在周五属于正常情况。", "连续净流入反映配置需求增强，但它不是 BTC 当日价格涨跌的直接保证。"]
    },
    strategyMnav: {
      title: "Strategy mNAV（最新口径）",
      summary: "衡量 MSTR 股价相对每股净比特币美元价值的溢价或折价。Strategy 自 2026-07-23 起采用此口径。",
      points: ["计算方式：MSTR 股价 ÷ Net Bitcoin Per Share ($)。", "Net BPS 会扣除债务与优先股等高级索偿，并计入 USD Assets，再除以完全摊薄股数。", "使用两交易日内且通过校验的官方行情。达到 1.00x 加 1 分，0.90x 至低于 1.00x 为观察，低于 0.90x 为风险。资本资料单独核验。"]
    },
    fedOfficialStance: {
      title: "Fed 官方立场",
      summary: "跟踪 FOMC 集体利率决策，并用美联储主席最新货币政策讲话补充语气判断。",
      points: ["状态灯只由 FOMC 实际行动决定：降息为绿色、维持为黄色、加息为红色。", "主席讲话属于辅助信息，只显示偏鹰、偏鸽或中性，不能覆盖 FOMC 集体决策。", "数据来自 Federal Reserve 官方 RSS、公告原文和 FOMC 会议日历；不代表市场降息概率。"]
    },
    fearGreed: {
      title: "恐惧贪婪指数",
      summary: "范围为 0–100，数值越低代表市场越恐慌。",
      points: ["<25：极度恐惧，通常对应抛售与潜在低位机会。", ">75：极度贪婪，市场偏热，应避免盲目追高。"]
    },
    wma200: {
      title: "200 周均线（200 WMA）",
      summary: "比特币的长期成本锚。历史上持续跌破该均线的情况很少。",
      points: ["取最近 200 个完整周的 BTC/USD 收盘价，算术平均；UTC 周一 00:00 为周边界，不含当前周。", "缺周、时间不对齐或源不可用时保留旧值并标记，不用 190 周冒充 200 周。", "页面显示的倍数 = BTC 价格 ÷ 200 WMA；越接近 1.0x，价格越靠近均线。"]
    },
    mvrv: {
      title: "MVRV Z-Score",
      summary: "（市值 − 已实现市值）÷ 市值自起始至今的标准差，用于观察周期估值位置；不是对 MVRV 比值直接标准化。",
      points: ["Z-Score <0：历史级低估区；>7：历史泡沫高位区。", "MVRV = 市值 ÷ 已实现市值。<1 通常表示多数持币者处于亏损；>3.5 表示整体盈利丰厚、估值偏热。"],
      confluence: "MVRV <1、Puell <0.5、恐惧指数处于极度恐惧且价格接近 200 WMA 时，四项共振才构成历史级抄底窗口。"
    },
    balancedPrice: {
      title: "Balanced Price（均衡价格）",
      summary: "已实现价格减去链上转移价格得到的公允价值参考。",
      points: ["历史周期底部经常落在该价格附近。", "页面中的“价 / BP”表示 BTC 价格相对 Balanced Price 的倍数。"]
    },
    puell: {
      title: "Puell Multiple",
      summary: "矿工每日新增 BTC 的美元价值 ÷ 过去 365 天平均值，用于衡量矿工收入压力。",
      points: ["<0.5：矿工收入严重承压，历史上常见于大周期底部。", ">4：矿工收入异常高，顶部风险升温。"],
      confluence: "MVRV <1、Puell <0.5、恐惧指数处于极度恐惧且价格接近 200 WMA 时，四项共振才构成历史级抄底窗口。"
    },
    sopr: {
      title: "SOPR（卖出盈亏比）",
      summary: "衡量链上每一笔卖出相对买入成本的整体盈亏。",
      points: ["<1：市场整体在亏损卖出，常见于投降阶段；>1：市场整体在获利卖出。", "长期低于 1 后重新回升，常被视为底部修复信号。"]
    },
    ahr999: {
      title: "ahr999 定投指数",
      summary: "综合 BTC 当前价格与 200 日定投成本，用于判断定投性价比。",
      points: ["<0.45：抄底区；0.45–1.2：适合定投区。", ">1.2：价格偏贵，应谨慎追高。"]
    },
    trueMarketMean: {
      title: "True Market Mean（真实市场均值）",
      summary: "面向活跃投资者的链上平均成本基础，也称 Active-Investor Price。",
      points: ["计算方式：Investor Cap（投资者资本）÷ Active Supply（活跃供应量）。", "当前直接读取 Checkonchain 公布的完整 UTC 日值，每4小时检查快照；不是实时 BTC 行情推算值。不同数据源的实现可能存在差异。", "BTC 位于其上方时，该水平通常作为潜在成本支撑；位于其下方时，通常作为潜在成本阻力。", "这是链上估值参考，不是保证价格反转的单一交易信号。"]
    }
  },
  en: {
    topTraderPositioning: {
      title: "Binance Top Trader Long/Short Ratios",
      summary: "The account ratio compares the number of long and short accounts. The position ratio compares the size of their positions. Position/account divides the position ratio by the account ratio.",
      points: [
        "S+ (green, +1 point) requires all three: account ratio ≤ 1.15, position ratio ≥ 1.50, and position/account ≥ 1.40.",
        "When both the account and position ratios are ≥ 1.50, the card shows crowded longs and scores 0. Other combinations are neutral and score 0.",
        "Automatic readings use the same five-minute Binance BTCUSDT perpetual observation. An incomplete pair or a reading more than 15 minutes old is excluded from scoring."
      ]
    },
    btcEtfFlows: {
      title: "BTC ETF Flows",
      summary: "Aggregates daily net subscriptions and redemptions across U.S. spot Bitcoin ETFs to track institutional allocation demand.",
      points: ["Positive values are net inflows and negative values are net outflows; figures are in USD millions.", "Data is produced only on U.S. trading days and is typically finalized during the U.S. evening; a Friday date over the weekend is normal.", "A sustained inflow streak signals stronger allocation demand, but does not guarantee BTC’s daily price direction."]
    },
    strategyMnav: {
      title: "Strategy mNAV (current methodology)",
      summary: "Measures the premium or discount of MSTR's share price to its net Bitcoin value per share. Strategy has used this definition since July 23, 2026.",
      points: ["Formula: MSTR share price ÷ Net Bitcoin Per Share ($).", "Net BPS deducts senior debt and preferred claims, adds USD Assets, then divides by fully diluted shares.", "Scoring uses validated official quotes within two trading days. At or above 1.00x earns one point, 0.90x to below 1.00x is watch, and below 0.90x is risk. Capital disclosures are verified separately."]
    },
    fedOfficialStance: {
      title: "Official Fed Stance",
      summary: "Tracks collective FOMC rate decisions, with the Fed Chair’s latest monetary-policy remarks as a secondary tone signal.",
      points: ["Only actual FOMC action sets the status: a cut is green, a hold is yellow, and a hike is red.", "Chair remarks are secondary and can be labeled hawkish, dovish or neutral, but never override the collective decision.", "Data comes from official Federal Reserve RSS feeds, source pages and the FOMC calendar; it is not a market-implied rate probability."]
    },
    fearGreed: {
      title: "Fear & Greed Index",
      summary: "Ranges from 0 to 100. Lower readings indicate greater market fear.",
      points: ["<25: Extreme Fear, often associated with capitulation and potential value opportunities.", ">75: Extreme Greed; the market is running hot, so avoid chasing price blindly."]
    },
    wma200: {
      title: "200-Week Moving Average (200 WMA)",
      summary: "Bitcoin’s long-term cost anchor. Sustained trades below it have historically been rare.",
      points: ["Arithmetic mean of the latest 200 completed BTC/USD weekly closes, bounded by Monday 00:00 UTC. The current week is excluded.", "Missing or misaligned weeks and unavailable sources retain the prior value with a warning; 190 weeks never substitute for 200.", "The displayed multiple equals BTC price ÷ 200 WMA; the closer it is to 1.0x, the closer price is to the average."]
    },
    mvrv: {
      title: "MVRV Z-Score",
      summary: "(Market cap − realized cap) ÷ the cumulative standard deviation of market cap. This is not a direct standardization of the MVRV ratio.",
      points: ["Z-Score <0: historically undervalued; >7: historical bubble territory.", "MVRV = market cap ÷ realized cap. Below 1 usually means most holders are underwater; above 3.5 suggests broad profits and overheated valuation."],
      confluence: "A historical accumulation window requires four-way confirmation: MVRV <1, Puell <0.5, Extreme Fear, and price near the 200 WMA."
    },
    balancedPrice: {
      title: "Balanced Price",
      summary: "A fair-value reference calculated as realized price minus transferred price.",
      points: ["Historical cycle bottoms have often formed near this level.", "The dashboard’s Price / BP value shows BTC price as a multiple of Balanced Price."]
    },
    puell: {
      title: "Puell Multiple",
      summary: "The USD value of daily BTC issuance divided by its 365-day average, used to measure miner revenue stress.",
      points: ["<0.5: severe miner stress, historically common near major cycle bottoms.", ">4: unusually high miner income and rising top risk."],
      confluence: "A historical accumulation window requires four-way confirmation: MVRV <1, Puell <0.5, Extreme Fear, and price near the 200 WMA."
    },
    sopr: {
      title: "SOPR (Spent Output Profit Ratio)",
      summary: "Measures the aggregate profit or loss realized by coins sold on-chain relative to their acquisition cost.",
      points: ["Below 1: aggregate selling at a loss, often associated with capitulation; above 1: aggregate selling in profit.", "A recovery after a prolonged period below 1 can signal bottom repair."]
    },
    ahr999: {
      title: "ahr999 DCA Index",
      summary: "Combines BTC’s current price with its 200-day dollar-cost-averaging basis to assess accumulation value.",
      points: ["<0.45: deep-value zone; 0.45–1.2: regular accumulation zone.", ">1.2: price is relatively expensive, so chasing requires caution."]
    },
    trueMarketMean: {
      title: "True Market Mean",
      summary: "The aggregate on-chain cost basis of active investors, also known as the Active-Investor Price.",
      points: ["Formula: Investor Cap ÷ Active Supply.", "Uses Checkonchain’s published completed UTC daily value, checked every 4 hours; not an estimate from live BTC quotes. Implementations may differ between sources.", "When BTC trades above it, the level may act as cost-basis support; when BTC trades below it, it may act as cost-basis resistance.", "It is an on-chain valuation reference, not a standalone guarantee of price reversal."]
    }
  }
};

const CARD_HELP_KEYS = { 1: "btcEtfFlows", 2: "strategyMnav", 4: "fedOfficialStance", 7: "mvrv", 8: "puell", 9: "topTraderPositioning" };

export function indicatorHelp(language, key) {
  return INDICATOR_HELP[language]?.[key] ?? INDICATOR_HELP.zh[key] ?? null;
}

export function indicatorHelpKeyForCard(cardId) {
  return CARD_HELP_KEYS[Number(cardId)] ?? null;
}

export function indicatorHelpKeyForFact(cardId, text) {
  const value = String(text);
  if (Number(cardId) === 7 && /(?:价\s*\/\s*BP|Price\s*\/\s*BP)/i.test(value)) return "balancedPrice";
  if (Number(cardId) === 8 && /ahr999/i.test(value)) return "ahr999";
  return null;
}

const CARD_NAMES = {
  1: ["BTC ETF Flows", "ETF"], 2: ["Strategy mNAV", "mNAV"], 3: ["Stablecoin Market Cap", "Stablecoins"],
  4: ["Official Fed Stance", "Fed"], 5: ["DXY Dollar Index", "DXY"], 6: ["Gold", "Gold"],
  7: ["MVRV Z-Score", "MVRV"], 8: ["Puell Multiple", "Puell"], 9: ["Long/Short Ratio", "L/S Ratio"]
};

const EXACT_EN = new Map([
  ["等待服务器 ETF 历史", "Awaiting server ETF history"],
  ["收到已校验的交易日数据后更新。", "Updates when validated trading-session data arrives."],
  ["等待同一档币安大户数据", "Awaiting matched Binance top trader data"],
  ["账户比和持仓比需来自同一个 5 分钟档。", "Both ratios need to be from the same five-minute observation."],
  ["ExchangeRate-API 推导", "ExchangeRate-API derived"],
  ["美元指数行情", "Observed dollar index"], ["ECB 六币日终近似", "ECB six-currency daily approximation"],
  ["六币汇率快照近似", "Six-currency FX snapshot approximation"],
  ["来源口径已切换，未拼接旧源涨幅", "Source basis changed; prior-source change was not carried over"],
  ["黄金标的待核验", "Gold instrument unverified"],
  ["ETF 资金连续净流入，机构配置需求保持强势。", "ETF flows remain net positive, signaling resilient institutional allocation demand."],
  ["ETF 资金连续净流入，机构配置需求保持支撑。", "ETF flows remain net positive, supporting institutional allocation demand."],
  ["ETF 资金连续净流出，机构配置需求转弱。", "ETF flows remain net negative, signaling weaker institutional allocation demand."],
  ["最新交易日 ETF 资金净流量持平。", "ETF net flows were flat on the latest trading day."],
  ["ETF 发布快照", "ETF published snapshot"], ["ETF 数据可能滞后", "ETF data may be stale"],
  ["采用 Strategy 2026-07-23 起最新口径：MSTR 股价 ÷ Net BTC Per Share ($)；数值来自官方看板。", "Uses Strategy's current methodology effective July 23, 2026: MSTR share price ÷ Net BTC Per Share ($). Values come directly from the official dashboard."],
  ["距 1.0 触发仅 2%，BTC 拉升带动回升，现金跑道健康。", "Only 2% below the 1.0 trigger; BTC strength is lifting mNAV and the cash runway remains healthy."],
  ["稳定币供给扩张", "Stablecoin supply expanding"], ["稳定币供给收缩", "Stablecoin supply contracting"],
  ["USD 锚定样本 · 同源七日比较", "USD-pegged universe · Same-source seven-day comparison"],
  ["稳定币供给保持扩张，链上可用流动性改善。", "Stablecoin supply is expanding, improving deployable on-chain liquidity."],
  ["稳定币供给出现收缩，需关注链上流动性压力。", "Stablecoin supply is contracting; monitor on-chain liquidity pressure."],
  ["降息预期升温 · 宽松预期延续", "Rate-cut expectations rising · Easing outlook intact"],
  ["关注 FOMC 与 CME FedWatch", "Watch the FOMC and CME FedWatch"],
  ["市场定价指向更友好的流动性环境，但需跟踪官方表态。", "Market pricing points to a friendlier liquidity backdrop, subject to official guidance."],
  ["FOMC 集体决策决定状态灯；主席讲话仅作语气辅助，不能覆盖实际利率行动。", "The collective FOMC decision sets the status; Chair remarks are secondary tone context and cannot override the actual rate action."],
  ["守在 100 下方", "Holding below 100"], ["升至 100 上方", "Above 100"], ["风险资产顺风", "Tailwind for risk assets"], ["美元走强施压", "Dollar strength pressures risk assets"],
  ["美元指数维持弱势，为风险资产提供宏观顺风。", "A softer dollar remains a macro tailwind for risk assets."],
  ["美元指数走强，风险资产的流动性环境承压。", "A stronger dollar is tightening the liquidity backdrop for risk assets."],
  ["日内走强", "Stronger on the day"], ["日内回落", "Lower on the day"], ["较发布值走强", "Stronger vs published"], ["较发布值回落", "Lower vs published"],
  ["同步观察实际利率", "Watch real yields alongside"], ["黄金用于交叉验证美元、实际利率与避险需求的变化。", "Gold cross-checks moves in the dollar, real yields and safe-haven demand."],
  ["价 / BP 1.94x", "Price / BP 1.94x"], ["低估累积区", "Undervalued accumulation zone"],
  ["估值仍在偏低区域，但尚未进入 Z-Score < 0 的历史极值区。", "Valuation remains low, but has not reached the historical extreme of Z-Score < 0."],
  ["获利主导", "Profit-taking dominant"], ["算力 920.8 EH/s", "Hashrate 920.8 EH/s"],
  ["矿工承压偏底部，SOPR 转强，仍处定投友好区。", "Miner stress remains near cycle lows, SOPR is firming, and the zone remains DCA-friendly."],
  ["机构锁仓做多（S+级）", "Institutional locked-long structure (S+)"], ["多头拥挤", "Crowded longs"], ["结构中性", "Neutral structure"],
  ["账户比偏低而大户仓位比偏高，落入机构锁仓象限。", "A low account ratio and high whale position ratio place the market in the institutional locked-long quadrant."],
  ["账户比下降而仓位比上升，大户重仓、散户冷静，落入机构锁仓象限。", "The account ratio is lower while the position ratio is higher: whales are heavily positioned and retail remains restrained."],
  ["账户与仓位同步偏多，需警惕杠杆拥挤。", "Accounts and positions are both long-biased; watch for leverage crowding."],
  ["账户与仓位差异不显著，暂无强结构信号。", "The account/position divergence is limited, with no strong structural signal."],
  ["财政部回购安排 → 关注对市场流动性的边际影响", "Treasury buybacks → watch the marginal liquidity impact"],
  ["CLARITY 法案进度 → 关注监管确定性", "CLARITY Act progress → watch regulatory certainty"],
  ["Puell 仍在观察区，矿工端压力尚未完全解除", "Puell remains in the watch zone; miner-side pressure has not fully eased."],
  ["Puell 低于 0.5，矿工发行收入相对年均值承压", "Puell is below 0.5; miner issuance revenue is low relative to its annual average."],
  ["辅助指标暂无同日数据", "No same-day auxiliary data available"],
  ["Coin Metrics 公开输入计算 · CC BY-NC 4.0", "Calculated from Coin Metrics public inputs · CC BY-NC 4.0"],
  ["Z-Score 低于 0，处于历史低估参考区；不代表价格已见底。", "Z-Score is below 0, a historical undervaluation reference zone; this does not confirm a price bottom."],
  ["Z-Score 高于 7，估值偏热，需注意周期风险。", "Z-Score is above 7; valuations are elevated and cycle risk warrants attention."],
  ["Z-Score 处于中间区间，未触及历史低估或过热阈值。", "Z-Score is in the middle range, outside the historical undervaluation and overheating thresholds."],
  ["Puell 低于 0.5，矿工发行收入相对年均值承压；不代表价格已见底。", "Puell is below 0.5; miner issuance revenue is low relative to its annual average. This does not confirm a price bottom."],
  ["Puell 高于 4，矿工发行收入相对年均值偏高，注意周期风险。", "Puell is above 4; miner issuance revenue is high relative to its annual average. Watch cycle risk."],
  ["Puell 处于 0.5 至 4 区间，未触及极端阈值。", "Puell is between 0.5 and 4, outside the extreme thresholds."],
  ["Strategy mNAV 低于 1.0，市场价格低于 Net BPS 参考线", "Strategy mNAV is below 1.0, so the market price is below the Net BPS reference."],
  ["保留上次读数供历史参考；资本基准或转换分类未通过当前校验，停止估算，不计入当期确认。", "Previous reading retained for historical reference. The capital basis or conversion classification has not passed current checks; estimates are stopped and the value is not counted."],
  ["本浏览器覆盖", "Browser overrides"], ["访客手工维护", "Visitor-maintained"], ["ECB 推导", "ECB-derived"], ["黄金", "Gold"], ["稳定币", "Stablecoins"], ["多空比", "L/S Ratio"], ["SOPR强", "SOPR strong"]
  , ["极度贪婪", "Extreme greed"], ["贪婪", "Greed"], ["中性", "Neutral"], ["恐惧", "Fear"], ["极度恐惧", "Extreme fear"]
]);

export function getInitialLanguage(storage) {
  try { return (storage === undefined ? globalThis.localStorage : storage)?.getItem(LANGUAGE_STORAGE_KEY) === "en" ? "en" : "zh"; } catch { return "zh"; }
}

export function t(language, key, variables = {}) {
  let value = MESSAGES[language]?.[key] ?? MESSAGES.zh[key] ?? key;
  for (const [name, replacement] of Object.entries(variables)) value = value.replaceAll(`{${name}}`, replacement);
  return value;
}

export function btcPricePresentation(market, language = "zh") {
  const usd = market.btcCurrency === "USD";
  const text = !Number.isFinite(market.btcPrice) || market.btcPrice <= 0 ? "—"
    : usd ? formatMoney(market.btcPrice, 0) : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(market.btcPrice);
  return { text, currency: usd ? "USD" : market.btcCurrency === "USDT" ? "USDT" : t(language, "btcCurrencyUnknown") };
}

export function btcChangePresentation(data, language = "zh") {
  if (!data.marketQuality?.btc.eligible) return { text: t(language, "marketPending"), tone: "" };
  const reading = btcChangeReading(data.market);
  if (!reading) return { text: t(language, "btcChangeUnknown"), tone: "" };
  const key = { rolling24h: "btcChangeRolling", "utc-open": "btcChangeUtcOpen", "previous-close": "btcChangePreviousClose", historical: "btcChangeHistorical" }[reading.basis];
  return { text: `${t(language, key)} ${reading.value >= 0 ? "↑" : "↓"}${Math.abs(reading.value).toFixed(2)}%`, tone: reading.value >= 0 ? "positive" : "negative" };
}

export function statusLabel(language, status) {
  return t(language, { green: "statusGreen", yellow: "statusYellow", red: "statusRed", off: "statusOff" }[status]);
}

export function translateText(value, language) {
  if (language !== "en" || value == null) return value;
  const source = String(value);
  if (EXACT_EN.has(source)) return EXACT_EN.get(source);
  let text = source
    .replace(/ETF 资金连续净流入，机构配置需求保持支撑。/g, "ETF net inflows support institutional allocation demand. ")
    .replace(/ETF 资金连续净流出，机构配置需求转弱。/g, "ETF net outflows indicate weaker institutional allocation demand. ")
    .replace(/最新交易日 ETF 资金净流量持平。/g, "ETF net flow was flat on the latest trading day. ")
    .replace(/交易日历待核验，连续性未确认。/g, "Trading calendar unverified; continuity is not confirmed. ")
    .replace(/检测到缺少交易日记录，连续天数仅统计缺口之后。/g, "Trading-day records are missing; the streak counts only dates after the gap. ")
    .replace(/本浏览器覆盖/g, "Browser overrides")
    .replace(/涨跌基准暂不可用/g, "Comparison baseline unavailable")
    .replace(/较前收/g, "vs previous close")
    .replace(/较上个日终/g, "vs prior daily reference")
    .replace(/较基准走强/g, "Stronger vs reference")
    .replace(/较基准回落/g, "Lower vs reference")
    .replace(/黄金期货/g, "Gold futures")
    .replace(/黄金现货/g, "Spot gold")
    .replace(/报价 (.*?) 北京时间（延迟约 15 分钟）/g, "Quote $1 Beijing time (about 15 min delayed)")
    .replace(/日终基准 (\d{4}-\d{2}-\d{2}) UTC/g, "Daily reference $1 UTC")
    .replace(/\$([\d,.]+)\s*亿/g, (_, number) => `$${(Number(number.replaceAll(",", "")) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 })}B`)
    .replace(/连续\s*(\d+)\s*日净流入/g, "$1 consecutive days of net inflows")
    .replace(/连续\s*(\d+)\s*日净流出/g, "$1 consecutive days of net outflows")
    .replace(/最新交易日净流量持平/g, "Latest trading-day net flow was flat")
    .replace(/ETF 发布快照/g, "ETF published snapshot")
    .replace(/ETF 数据可能滞后/g, "ETF data may be stale")
    .replace(/Fed 官方数据可能滞后/g, "Official Fed data may be stale")
    .replace(/FOMC 决议/g, "FOMC decision")
    .replace(/主席表态待核验/g, "Chair remarks awaiting verification")
    .replace(/主席表态/g, "Chair remarks")
    .replace(/记者会/g, "Press conference")
    .replace(/通胀仍高，强调物价稳定/g, "Inflation remains elevated, with emphasis on price stability")
    .replace(/基调待判定/g, "Tone undetermined")
    .replace(/站内解读/g, "Our interpretation")
    .replace(/状态灯依据 FOMC 集体决议。主席表态为辅助参考。/g, "The FOMC decision determines the signal. Chair remarks provide context.")
    .replace(/维持利率/g, "Held rates")
    .replace(/降息/g, "Rate cut")
    .replace(/加息/g, "Rate hike")
    .replace(/目标区间/g, "Target range")
    .replace(/主席基调偏鹰/g, "Chair tone hawkish")
    .replace(/主席基调偏鸽/g, "Chair tone dovish")
    .replace(/主席基调中性/g, "Chair tone neutral")
    .replace(/主席偏鹰/g, "Chair hawkish")
    .replace(/主席偏鸽/g, "Chair dovish")
    .replace(/主席中性/g, "Chair neutral")
    .replace(/主席\s+/g, "Chair ")
    .replace(/基调偏鹰/g, "Hawkish tone")
    .replace(/基调偏鸽/g, "Dovish tone")
    .replace(/基调中性/g, "Neutral tone")
    .replace(/下次会议/g, "Next meeting")
    .replace(/按 Strategy 2026-07-23 起最新口径估算：MSTR 股价 ÷ Net BTC Per Share \(\$\)；资本结构采用 (\d{4}-\d{2}-\d{2}) 官方披露，行情自动更新。/g, "Estimated using Strategy's current methodology effective July 23, 2026: MSTR share price ÷ Net BTC Per Share ($). Capital structure uses the official $1 disclosure; market prices update automatically.")
    .replace(/Strategy 官方看板/g, "Strategy official dashboard")
    .replace(/Strategy 官方口径/g, "Strategy official methodology")
    .replace(/行情截至/g, "Market as of")
    .replace(/资本结构截至/g, "Capital structure as of")
    .replace(/已核实部分资本资料日期/g, "Partially verified capital data as of")
    .replace(/官方行情日期/g, "Official market data as of")
    .replace(/资本资料日期待核验/g, "Capital information date unverified")
    .replace(/资本资料日期/g, "Capital information as of")
    .replace(/资本资料未确认 · 不计入当期确认/g, "Capital information unverified · Not counted as a current confirmation")
    .replace(/数据日期 (\d{4}-\d{2}-\d{2}) · UTC 日频/g, "Data as of $1 · UTC daily")
    .replace(/净 BTC/g, "Net BTC")
    .replace(/最新口径/g, "Current methodology")
    .replace(/累计/g, "total")
    .replace(/连续(\d+)日/g, "$1-day streak")
    .replace(/飞轮/g, "Flywheel")
    .replace(/现金/g, "Cash")
    .replace(/单券 Runway ([\d.]+)月/g, "Single-security runway $1 mo")
    .replace(/全局 Runway ([\d.]+)月/g, "Overall runway $1 mo")
    .replace(/最近数据/g, "Latest data")
    .replace(/较发布值/g, "vs published")
    .replace(/较上次/g, "vs previous")
    .replace(/ECB 日终/g, "ECB daily reference")
    .replace(/大户账户多空比/g, "Top trader account L/S")
    .replace(/大户持仓多空比/g, "Top trader position L/S")
    .replace(/账户比/g, "Account ratio")
    .replace(/仓位比/g, "Position ratio")
    .replace(/仓帐比/g, "Position/account")
    .replace(/获利主导/g, "Profit-taking dominant")
    .replace(/算力/g, "Hashrate")
    .replace(/低估累积区/g, "Undervalued accumulation zone")
    .replace(/距 1\.0 触发仅 2%/g, "Only 2% below the 1.0 trigger")
    .replace(/BTC 拉升带动回升/g, "BTC strength is lifting the ratio")
    .replace(/现金跑道健康/g, "cash runway is healthy")
    .replace(/跑道健康/g, "runway is healthy")
    .replace(/飞轮效应仍待确认/g, "the flywheel effect is not yet confirmed")
    .replace(/仍在观察区，矿工端压力尚未完全解除/g, "remains in the watch zone; miner-side pressure has not fully eased")
    .replace(/极度贪婪——情绪进入偏热区，注意追高风险/g, "Extreme greed — sentiment is hot; avoid chasing strength")
    .replace(/贪婪——情绪进入偏热区，注意追高风险/g, "Greed — sentiment is hot; avoid chasing strength")
    .replace(/24h 上涨 ([\d.]+)%/g, "rose $1% in 24h")
    .replace(/短线波动放大，需留意获利盘承接/g, "short-term volatility is elevated; watch absorption of profit-taking")
    .replace(/黄金/g, "Gold")
    .replace(/稳定币/g, "Stablecoins")
    .replace(/机构锁仓做多（S\+级）/g, "Institutional locked-long structure (S+)")
    .replace(/Cashrunway/g, "Cash runway").replace(/Position\/account(?=\d)/g, "Position/account ")
    .replaceAll("——", " — ").replaceAll("，", ", ").replaceAll("：", ": ").replaceAll("（", " (").replaceAll("）", ")").replaceAll("。", ".");
  return text;
}

function englishSummary(data) {
  const counts = data.counts;
  const capital = data.cards.filter((item) => item.section === "capital" && item.quality?.eligible);
  const capitalGreen = capital.filter((item) => item.status === "green").length;
  const positioning = data.cards.find(item => item.id === 9 && (item.quality?.eligible || item.publicPositioning && item.positioning));
  const direction = counts.red === 0 && counts.green >= 5 ? "a bullish bias" : counts.red >= 3 ? "a risk-dominant regime" : "a mixed regime";
  const mood = !data.marketQuality?.fng.eligible ? "awaiting an update or verification; no current sentiment conclusion is made" : data.market.fng >= 70 ? "hot, reducing the reward-to-risk of chasing strength" : "not yet at an extreme";
  const structure = !positioning ? "Positioning awaits an update or verification; no structural conclusion is made." : positioning.publicPositioning
    ? `Binance top trader context: ${positioning.headline}.` : positioning.status === "green"
    ? `Derivatives positioning is bullish (${translateText(positioning.headline, "en")}), while concentrated leverage can amplify reversals.`
    : "Derivatives positioning has not formed a clear directional signal.";
  return `The dashboard currently confirms ${counts.green}/${data.total} active signals; valid coverage ${data.coverage}/${data.total}, ${data.pending} pending update or verification. ${data.pending ? "Coverage is incomplete; no overall direction is confirmed." : `${counts.red} current red flags indicate ${direction}.`} Capital indicators have ${capitalGreen}/${capital.length} active signals among eligible readings; assess ETF flows, stablecoin supply and mNAV separately. Sentiment is ${mood}. ${structure}`;
}

export function localizeDashboard(data, language) {
  if (language !== "en") return data;
  const cards = data.cards.map((card) => ({
    ...card,
    title: card.id === 5 && data.dashboardSnapshot ? "US Dollar Index Proxy (ECB)" : CARD_NAMES[card.id]?.[0] || translateText(card.title, language),
    shortName: CARD_NAMES[card.id]?.[1] || translateText(card.shortName, language),
    headline: translateText(card.headline, language), facts: card.facts.map((item) => translateText(item, language)),
    detail: translateText(card.detail, language), change: translateText(card.change, language),
    source: { ...card.source, label: translateText(card.source?.label, language) }
  }));
  const localized = { ...data, cards, dataMode: translateMode(data.dataMode, language), heat: { ...data.heat, label: data.marketQuality?.fng.eligible ? translateText(data.heat.label, language) : t(language, "marketPending") } };
  localized.summary = englishSummary({ ...localized, cards });
  localized.risks = data.risks.map((item) => {
    const cardIndex = data.cards.findIndex((card) => item.startsWith(`${card.title}亮红灯：`));
    if (cardIndex < 0) return translateText(item, language);
    const detail = item.slice(`${data.cards[cardIndex].title}亮红灯：`.length);
    return `${cards[cardIndex].title} risk alert: ${translateText(detail, language).trim()}`;
  });
  localized.macroNotes = data.macroNotes.map((item) => translateText(item, language));
  localized.previous = { ...data.previous, changes: buildCurrentChanges(localized, "en").map((item) => translateText(item, language)) };
  return localized;
}

export function translateMode(mode, language) {
  if (language !== "en") return mode;
  return String(mode)
    .replace("本地维护 + 实时数据", "Local override + live data")
    .replace("本地维护 + 混合数据", "Local override + mixed data")
    .replace("本地维护 + 公开快照", "Local override + public snapshot")
    .replace("公开实时数据", "Public live data").replace("公开混合数据", "Public mixed data").replace("公开快照", "Public snapshot")
    .replace("实时数据", "Live data").replace("混合数据", "Mixed data");
}
