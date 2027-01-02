import { lstat } from "node:fs/promises";
import path from "node:path";

// New public resources must be added explicitly. Never discover uploads by glob.
export const PUBLICATION_FILES = Object.freeze([
  ".github/workflows/test.yml",
  ".github/workflows/update-etf-flows.yml",
  ".github/workflows/update-onchain.yml",
  ".github/workflows/update-strategy-mnav.yml",
  ".github/workflows/update-true-market-mean.yml",
  ".github/workflows/update-weekly-mean.yml",
  ".nojekyll", "channels.css",
  "a-share/index.html", "a-share/flow.css", "a-share/flow.js", "a-share/theme.js", "a-share/ai-auth.js",
  "a-share/stock.html", "a-share/stock.js",
  "a-share/history.html", "a-share/history.js",
  "cross-asset-energy/index.html", "cross-asset-energy/assessment-view.js",
  "app.js", "gold-card.js", "briefing-state.js", "briefing.json", "daily-baseline.js", "dashboard.json", "data-quality.js", "etf-core.js", "etf-health.js", "etf-flows.json", "etf-flows-health.json",
  "etf-overrides.js", "fed-signals.js", "fed-signals.json", "free-onchain-source.js", "i18n.js", "index.html",
  "macro-quote.js", "maintenance-mode.js", "mnav-source.js", "model.js", "mvrv.json", "og.png", "onchain-source.js",
  "shared-market-snapshot.js", "positioning-chart.js", "package.json", "public-refresh.js", "publish-github.command", "puell.json", "README.md",
  "scripts/etf-fund-source.mjs", "scripts/etf-media.mjs", "scripts/manual-etf-flow.mjs", "scripts/publish-files.mjs", "scripts/publish-github.mjs",
  "scripts/publish-merge.mjs", "scripts/push-snapshot.mjs", "scripts/update-etf-flows.mjs", "scripts/update-fed-signals.mjs",
  "scripts/update-onchain.mjs", "scripts/update-strategy-mnav.mjs", "scripts/update-true-market-mean.mjs",
  "scripts/update-weekly-mean.mjs", "scripts/write-lock.mjs", "stablecoin-source.js", "strategy-mnav.json", "strategy-mnav-capital.json", "strategy-mnav-health.json", "styles.css",
  "trading-calendar.js", "true-market-mean.js", "true-market-mean.json", "weekly-mean.js", "weekly-mean.json",
  "tests/etf-disclosure.test.mjs", "tests/gold-card.test.mjs", "tests/i18n.test.mjs", "tests/daily-baseline.test.mjs", "tests/etf-overrides.test.mjs", "tests/free-onchain.test.mjs", "tests/stablecoin-history.test.mjs", "tests/tmm-dates.test.mjs",
  "tests/calendar-weekly.test.mjs", "tests/macro-quote.test.mjs", "tests/mnav-source.test.mjs", "tests/refresh-progress.test.mjs",
  "tests/api-read-timeout.test.mjs", "tests/publish-files.test.mjs", "tests/positioning-chart.test.mjs", "tests/etf-media.test.mjs", "tests/maintenance-mode.test.mjs", "tests/btc-time.test.mjs", "tests/btc-change.test.mjs", "tests/btc-currency.test.mjs", "tests/btc-priority.test.mjs", "tests/data-quality.test.mjs", "tests/model.test.mjs", "tests/public-refresh.test.mjs"
]);

export async function collectPublicationFiles(root) {
  const rootStat = await lstat(root);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error("发布根目录必须为真实目录");
  const files = [];
  for (const relativePath of PUBLICATION_FILES) {
    const parts = relativePath.split("/");
    let absolutePath = root;
    for (let index = 0; index < parts.length; index++) {
      absolutePath = path.join(absolutePath, parts[index]);
      let stat;
      try { stat = await lstat(absolutePath); }
      catch (error) {
        if (error.code === "ENOENT") throw new Error(`发布清单文件缺失：${relativePath}`);
        throw error;
      }
      if (stat.isSymbolicLink()) throw new Error(`发布清单禁止符号链接：${relativePath}`);
      if (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) throw new Error(`发布清单文件类型无效：${relativePath}`);
    }
    files.push({ relativePath, absolutePath });
  }
  return files;
}
