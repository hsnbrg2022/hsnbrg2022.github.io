export const BRIEFING_FIELDS = ["outlook", "macro", "flows", "sentiment", "onchain", "watch"];
export const BRIEFING_TTL_MS = 2 * 60 * 60_000;
const SNAPSHOT_SOURCES = new Set([
  "PANews / SoSoValue","Daily Market Report","CryptoETF.today","SoSoValue","Farside","Binance USDⓈ-M","fuckbtc.com","Strategy","ECB / Frankfurter"
]);

export function isSnapshotTime(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function marketSnapshotReference(value) {
  return Number.isSafeInteger(value?.version) && value.version > 0 && isSnapshotTime(value.generatedAt)
    ? {version:value.version, generatedAt:value.generatedAt} : null;
}

export const DASHBOARD_SNAPSHOT_MAX_AGE_MS = 10 * 60_000;

export function dashboardSnapshotView(input, now = Date.now()) {
  const ref = marketSnapshotReference(input?.dashboardSnapshot);
  const age = now - Date.parse(ref?.generatedAt);
  return ref && age >= -60_000 && age < DASHBOARD_SNAPSHOT_MAX_AGE_MS
    && Array.isArray(input.cards) && input.cards.length === 9 && input.market
    && input.publicEtf === true && input.publicPositioning === true ? input : null;
}

export function validateBriefingReport(report) {
  if (!["zh", "en"].includes(report?.language)) return null;
  if (typeof report.checkedAt !== "string" || typeof report.generatedAt !== "string") return null;
  const checked = Date.parse(report.checkedAt);
  const generated = Date.parse(report.generatedAt);
  const expires = new Date(generated + BRIEFING_TTL_MS);
  if (!Number.isFinite(checked) || !Number.isFinite(expires.getTime()) || checked > generated) return null;
  const sections = {};
  for (const field of BRIEFING_FIELDS) {
    const value = report.sections?.[field];
    if (typeof value !== "string" || !value.trim() || value.length > 1500) return null;
    sections[field] = value.trim();
  }
  const marketSnapshot = marketSnapshotReference(report.marketSnapshot);
  const dashboardSnapshot = marketSnapshotReference(report.dashboardSnapshot);
  const rawSources = report.marketSnapshot?.sources;
  if (marketSnapshot && Array.isArray(rawSources)) {
    marketSnapshot.sources = [...new Set(rawSources.filter(source => SNAPSHOT_SOURCES.has(source)))];
  }
  return {
    language: report.language, sections,
    ...(report.fedPolicyVersion === 2 && {fedPolicyVersion:2}),
    checkedAt: new Date(checked).toISOString(), generatedAt: new Date(generated).toISOString(),
    expiresAt: expires.toISOString(),
    ...(dashboardSnapshot && Date.parse(dashboardSnapshot.generatedAt) <= checked && {dashboardSnapshot}),
    ...(marketSnapshot && Date.parse(marketSnapshot.generatedAt) <= checked && {marketSnapshot})
  };
}

export function briefingApiOrigin(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value ? value : null;
  } catch { return null; }
}
