(() => {
  const URL = 'https://43.156.93.132/api/cross-asset-energy/v1/latest';
  const section = document.getElementById('ai-assessment');
  const status = document.getElementById('ai-assessment-status');
  const loadButton = document.getElementById('ai-load-parameters');
  const utcDate = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short',
  });
  let manualStarted = loaded;
  section.closest('main').addEventListener('input', () => { manualStarted = true; });
  section.closest('main').addEventListener('click', event => {
    if (event.target.closest('button') && event.target !== loadButton) manualStarted = true;
  });

  function textItem(parent, value) {
    const item = document.createElement('li');
    item.textContent = value;
    parent.append(item);
    return item;
  }

  function applyConfig(config) {
    current = 'month';
    configs.month = clone(config);
    all();
  }

  async function showAssessment() {
    const response = await fetch(URL, {signal: AbortSignal.timeout(7000), credentials: 'omit'});
    if (!response.ok) throw new Error('Assessment unavailable');
    const data = await response.json();
    const generatedAt = new Date(data.generatedAt);
    if (data.schemaVersion !== 1 || data.horizon !== 'month' || !Number.isFinite(+generatedAt) ||
        +generatedAt > Date.now() + 60000 || !Array.isArray(data.factors) || data.factors.length !== states.length) {
      throw new Error('Invalid assessment');
    }
    const config = empty();
    const factorList = document.getElementById('ai-assessment-factors');
    const evidenceList = document.getElementById('ai-assessment-evidence');
    const selected = [];
    data.factors.forEach((factor, index) => {
      if (factor === null) return;
      selected.push(factor);
      config.drivers[index] = {on:true, s:factor.strength, m:factor.marginal ?? 0, e:0};
    });
    config.prices = assets.map(([asset]) => data.prices[asset]);
    config.notes = selected.map(factor => states[factor.id].name + '：' + factor.reason).join('\n');
    if (!validConfig(config)) throw new Error('Unsupported assessment parameters');

    status.textContent = '最近评估 ' + utcDate.format(generatedAt) + '（北京时间）' +
      (Date.now() - +generatedAt > 36 * 3600000 ? ' · 超过 36 小时未更新' : '');
    for (const row of selected) {
      textItem(factorList, states[row.id].name + ' · 强度 ' + row.strength + ' · ' +
        (row.marginal === null ? '边际待核验' : '边际 ' + fmt(row.marginal)) + '。' + row.reason);
    }
    if (selected.length === 0) textItem(factorList, '本次证据不足，暂无可纳入评分的因素。');
    const scores = calc(config);
    const covered = selected.some(row => row.marginal !== null);
    scores.forEach((score, index) => {
      const item = document.createElement('span');
      item.className = 'ai-asset ' + (covered ? cls(score.m) : 'flat');
      item.textContent = assets[index][1] + ' ' + (covered ? desc(score.m) + ' ' + fmt(score.m) : '边际待核验');
      document.getElementById('ai-assessment-assets').append(item);
    });
    for (const row of Object.values(data.evidence)) {
      const item = textItem(evidenceList, row.label + ' · ' + row.value + ' · ' + row.asOf.slice(0, 10) + ' ');
      const source = document.createElement('a');
      if (typeof row.url === 'string' && row.url.startsWith('https://43.156.93.132/')) {
        source.href = row.url;
        source.textContent = '来源';
        source.target = '_blank';
        source.rel = 'noopener';
        item.append(source);
      }
    }
    loadButton.hidden = false;
    loadButton.addEventListener('click', () => {
      if (!manualStarted || confirm('将本次评估填入中期参数？已保存的历史记录保留。')) {
        applyConfig(config);
        manualStarted = true;
      }
    });
    if (!manualStarted && current === 'month') applyConfig(config);
  }
  showAssessment().catch(() => {
    status.textContent = '暂时读不到已发布的评估，仍可使用下方参数。';
  });
})();
