const test = require('node:test');
const assert = require('node:assert/strict');
const { assertHistoryScope, historyProof } = require('../../utils/dstEppHistory.cjs');

for (const [market, program, id] of [
  ['MX', 'pymesmx', 'SAM-25019'], ['PE', 'pe_membership_vip', 'SAM-25111'],
  ['CO', 'co_epp_agre', 'SAM-24928'], ['CL', 'alianzas', 'SAM-24838'],
]) {
  test(market + ' EPP My Orders requires its own S2 programme, SAM and FIRST', () => {
    const rootUrl = new URL('https://stg2.shop.samsung.com/' + market.toLowerCase() + '/multistore/' + program + '/' + program + '/');
    const cfg = { market, program, environment: 'S2', rootUrl, authSlot: 'primary' };
    const info = { title: id + ' @dst' };
    assertHistoryScope(cfg, info, rootUrl.href + 'mypage/orders');
    for (const url of ['../../orders', 'https://shop.samsung.com/', '/pe/mypage/orders', 'https://account.samsung.com/']) {
      assert.throws(() => assertHistoryScope(cfg, info, url), /PROGRAMME_REQUIRED/);
    }
    for (const change of [{ environment: 'S1' }, { authSlot: 'second' }, { apiSite: 'other' }, { program: 'other' }]) {
      assert.throws(() => assertHistoryScope({ ...cfg, ...change }, info, rootUrl), /PROGRAMME_REQUIRED/);
    }
    assert.throws(() => assertHistoryScope(cfg, { title: 'wrong' }, rootUrl), /PROGRAMME_REQUIRED/);
  });

  test(market + ' EPP My Orders proves two distinct purchases displayed together', () => {
    const old = market + '261216-00000001';
    const fresh = market + '261218-00000002';
    assert.equal(historyProof(market, [old], fresh + '_1', [fresh, old]), true);
    assert.equal(historyProof(market, [old], fresh, [fresh + '_2', old + '_1']), true);
    for (const [previous, current, visible] of [
      [[old], fresh, [fresh]], [[old], fresh, [old]], [[], fresh, [fresh, old]],
      [[old], fresh + '_1', [fresh + '_2', old]], [[old, fresh + '_2'], fresh, [fresh, old]],
      [['XX261216-00000001'], fresh, [fresh, old]], [[old], 'invalid', [fresh, old]],
    ]) assert.equal(historyProof(market, previous, current, visible), false);
  });
}
