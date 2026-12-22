const assert = require('node:assert/strict');
const test = require('node:test');
const {
  findMarketLane,
  isMarketRoute,
  laneName,
  normalizeMarketList,
  probeMarketLane,
} = require('../../utils/preqa2MarketLanes.cjs');
const { checkExistingSession } = require('../../scripts/preqa2-bootstrap.cjs');

test('one fresh WMC gate invalidates every rendered tab until its next main navigation', async () => {
  const { EventEmitter } = require('node:events');
  const pages = ['cl','pe'].map(market => Object.assign(new EventEmitter(), {
    url: () => 'https://p6-pre-qa2.samsung.com/' + market + '/',
    mainFrame: () => market,
  }));
  const context = { pages: () => pages };
  let probes = 0;
  const session = await checkExistingSession(context, 'mx', async (ctx, market) => {
    assert.equal(ctx, context);
    assert.equal(market, 'mx');
    probes++;
    return { healthy: false, gate: true };
  });
  assert.equal(probes, 1);
  assert.equal(session.fresh, false);
  assert.ok(pages.every(page => session.stale.has(page)));
  pages[0].emit('framenavigated', 'iframe');
  assert.ok(session.stale.has(pages[0]));
  pages[0].emit('framenavigated', 'cl');
  assert.ok(!session.stale.has(pages[0]) && session.stale.has(pages[1]));
});

test('maintenance cannot launch SSO and only a healthy probe allows reuse', async () => {
  const ctx = { pages: () => [{ url: () => 'https://p6-pre-qa2.samsung.com/mx/' }] };
  await assert.rejects(checkExistingSession(ctx, 'mx', async () => ({ healthy: false, gate: false })), /No login attempted/);
  assert.equal((await checkExistingSession(ctx, 'mx', async () => ({ healthy: true }))).fresh, true);
  assert.equal((await checkExistingSession({ pages: () => [] }, 'mx', assert.fail)).fresh, false);
});

test('lane discovery leaves same-market search, health and user tabs alone', async () => {
  const page = (name, path = '') => ({
    url: () => 'https://p6-pre-qa2.samsung.com/cl/' + path,
    isClosed: () => false,
    evaluate: async () => name,
  });
  const pages = [page(''), page('', 'aisearch/'), page(laneName('pe'))];
  const context = { pages: () => pages };
  assert.equal(await findMarketLane(context, 'cl'), null);
  const named = page(laneName('cl'));
  pages.push(named);
  assert.equal(await findMarketLane(context, 'cl'), named);
  named.evaluate = async () => {
    named.isClosed = () => true;
    return laneName('cl');
  };
  assert.equal(await findMarketLane(context, 'cl'), null);
});

test('normalizes and deduplicates requested PreQA2 market lanes', () => {
  assert.deepEqual(normalizeMarketList('MX, pe;CO mx CL'), ['mx', 'pe', 'co', 'cl']);
});

test('assigns deterministic isolated lane names for every SMB market', () => {
  assert.equal(laneName('mx'), 'SAMSUNG_QA_PREQA2_MX');
  assert.equal(laneName('pe'), 'SAMSUNG_QA_PREQA2_PE');
  assert.equal(laneName('co'), 'SAMSUNG_QA_PREQA2_CO');
  assert.equal(laneName('cl'), 'SAMSUNG_QA_PREQA2_CL');
});

test('matches only the requested market route on the approved PreQA2 host', () => {
  assert.equal(isMarketRoute('https://p6-pre-qa2.samsung.com/mx/', 'mx'), true);
  assert.equal(isMarketRoute('https://p6-pre-qa2.samsung.com/mx/cart', 'mx'), true);
  assert.equal(isMarketRoute('https://p6-pre-qa2.samsung.com/pe/', 'mx'), false);
  assert.equal(isMarketRoute('https://example.com/mx/', 'mx'), false);
});

test('rejects unsupported market identities before a lane can be created', () => {
  assert.throws(() => laneName('us'), /must be one of/);
  assert.throws(() => normalizeMarketList('mx,us'), /must be one of/);
});

function probeFixture({ status=200, url='https://p6-pre-qa2.samsung.com/mx/', body='Samsung MX catalog', failure=false }={}) {
  const events=[];
  const page={goto:async target=>{events.push(target);if(failure)throw Error('synthetic navigation failure');return{status:()=>status};},url:()=>url,locator:()=>({innerText:async()=>body}),close:async()=>events.push('owned-page-closed')};
  return {context:{newPage:async()=>page},events};
}
test('health requires a fresh successful approved-market navigation and closes only its owned page',async()=>{
  const f=probeFixture();assert.deepEqual(await probeMarketLane(f.context,'mx'),{healthy:true,status:200,gate:false});
  assert.deepEqual(f.events,['https://p6-pre-qa2.samsung.com/mx/','owned-page-closed']);
});
test('cached lane cannot mask current WMC gate, maintenance, blank document or wrong market',async()=>{
  for(const options of [{url:'https://p6-pre-qa2.samsung.com/apps/samsung/login/content/login.html'}, {status:503}, {body:''}, {body:'SAP Commerce Cloud Maintenance'}, {url:'https://p6-pre-qa2.samsung.com/co/'}, {body:'Please login through WMC'}]){
    const f=probeFixture(options);assert.equal((await probeMarketLane(f.context,'mx')).healthy,false);assert.equal(f.events.at(-1),'owned-page-closed');
  }
});
test('failed health navigation still closes the owned page and never renews authentication',async()=>{
  const f=probeFixture({failure:true});await assert.rejects(probeMarketLane(f.context,'mx'),/synthetic navigation failure/);assert.deepEqual(f.events,['https://p6-pre-qa2.samsung.com/mx/','owned-page-closed']);
});
