import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deriveDashboard} from '../model.js';
import {marketSnapshotView} from '../shared-market-snapshot.js';
import {t} from '../i18n.js';

const fixture = JSON.parse(await readFile(new URL('../dashboard.json',import.meta.url),'utf8'));
const history = [{date:'2026-12-07',flowUsdMillions:214},{date:'2026-12-08',flowUsdMillions:418},{date:'2026-12-09',flowUsdMillions:177}];
function input(now, extra = {}) {
  return {...fixture,publicEtf:true,marketSnapshot:{schemaVersion:1,version:2,generatedAt:now.toISOString(),metrics:{btcEtf:{
    tradingDate:'2026-12-09',flowUsdMillions:177,history,source:'CryptoETF.today',disputedDates:['2026-12-10'],
    expectedTradingDayDue:true,pendingDate:'2026-12-10',disclosureState:'pending',eligible:false,latestConflict:true,...extra
  }}}};
}
test('later disputed session retains confirmed history, source and dated summary without score',()=>{
  const now=new Date('2026-12-11T15:25:00Z'), data=input(now);
  const reading=marketSnapshotView(data.marketSnapshot,{now}).metrics.btcEtf;
  assert.deepEqual(reading.history,history);
  assert.equal(reading.flowSummary.streak,3);
  assert.equal(reading.flowSummary.cumulativeUsdMillions,809);
  assert.equal(reading.scoreEligible,false);
  const card=deriveDashboard(data,now).cards.find(c=>c.id===1);
  assert.equal(card.dataAsOf,'2026-12-09');
  assert.equal(card.source.label,'CryptoETF.today');
  assert.match(card.headline,/809\.0M/);
  assert.equal(card.status,'off');
  assert.equal(card.quality.eligible,false);
  assert.equal(card.quality.reason,'etfDisclosurePending');
  assert.equal(card.etfPendingDate,'2026-12-10');
  // Public projection is read a second time by Pages and by DeepSeek.
  assert.deepEqual(marketSnapshotView(marketSnapshotView(data.marketSnapshot,{now}),{now}),marketSnapshotView(data.marketSnapshot,{now}));
});
test('persistent discrepancy retains history and has a distinct explanation',()=>{
  const now=new Date('2026-12-11T17:00:00Z');
  const card=deriveDashboard(input(now,{disclosureState:'disputed'}),now).cards.find(c=>c.id===1);
  assert.equal(card.quality.reason,'etfSourcesDisputed');
  assert.equal(card.status,'off');
  assert.equal(card.facts.length,3);
  assert.match(t('zh','etfSourcesDisputed',{date:card.etfPendingDate}),/2026-12-10/);
});
test('stale confirmed history is retained without becoming current or scoring',()=>{
  const now=new Date('2026-12-18T17:00:00Z');
  const card=deriveDashboard(input(now,{disputedDates:[],disclosureState:'confirmed',expectedTradingDayDue:false,pendingDate:null,latestConflict:false,eligible:true}),now).cards.find(c=>c.id===1);
  assert.equal(card.dataAsOf,'2026-12-09');
  assert.equal(card.quality.eligible,false);
  assert.equal(card.quality.reason,'etfHistoryStale');
});
test('resolved next date is included once and eligible score resumes',()=>{
  const now=new Date('2026-12-11T15:25:00Z');
  const rows=[...history,{date:'2026-12-10',flowUsdMillions:20}];
  const card=deriveDashboard(input(now,{history:rows,tradingDate:'2026-12-10',flowUsdMillions:20,disputedDates:[],disclosureState:'confirmed',expectedTradingDayDue:false,pendingDate:null,eligible:true,latestConflict:false}),now).cards.find(c=>c.id===1);
  assert.equal(card.status,'green');
  assert.equal(card.quality.eligible,true);
  assert.match(card.headline,/829\.0M/);
});
test('a disputed row inside history is still rejected, never silently accepted',()=>{
  const now=new Date('2026-12-11T15:25:00Z');
  const reading=marketSnapshotView(input(now,{disputedDates:['2026-12-08']}).marketSnapshot,{now});
  assert.equal(reading.metrics.btcEtf,undefined);
});

test('one pending session retains the prior score and never extends the confirmed streak',()=>{
  const now=new Date('2026-12-11T15:25:00Z');
  const data=input(now,{disputedDates:[],latestConflict:false,eligible:true,carryForward:true});
  data.cards=data.cards.filter(c=>c.id===1);
  data.marketSnapshot=marketSnapshotView(data.marketSnapshot,{now});
  const view=deriveDashboard(data,now);
  assert.equal(view.coverage,1);
  assert.equal(view.score,1);
  assert.equal(view.cards[0].quality.reason,'etfCarryForward');
  assert.equal(view.cards[0].dataAsOf,'2026-12-09');
  assert.match(view.cards[0].headline,/809\.0M/);
  data.marketSnapshot.metrics.btcEtf.disputedDates=['2026-12-10'];
  assert.equal(deriveDashboard(data,now).coverage,0);
});
