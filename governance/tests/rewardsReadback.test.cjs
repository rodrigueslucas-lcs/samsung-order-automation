const {test} = require('node:test');
const assert = require('node:assert/strict');
const {matchReceipt, confirmRewardsOrder} = require('../../flows/smb/rewardsReadback.cjs');

// A receipt-only page exposes no navigation, history, submit or retry method.
function receipt(url, lines, finalUrl = url) {
  return {
    waitForURL:async test => {
      if (!test(new URL(url))) throw Error('WRONG_ROUTE');
    },
    url:() => finalUrl,
    getByText(pattern) {
      const visible = lines.filter(line => pattern.test(line));
      return {
        filter:condition => {
          assert.equal(condition.visible,true);
          return {
            allInnerTexts:async () => visible,
            filter:({hasText}) => ({first:() => ({waitFor:async ({state}) => {
              assert.equal(state,'visible');
              if (!visible.some(line => hasText.test(line))) throw Error('NOT_VISIBLE');
            }})}),
          };
        },
      };
    },
  };
}

const shop = 'https://stg2.shop.samsung.com';
const cl = {market:'CL', observed:'CL261210-12345678', priorCode:'CL261210-12345677_1'};
const co = {market:'CO', observed:'CO261210-12345678_7', priorCode:'CO261210-12345677'};
const clUrl = shop+'/cl/orderConfirmation;orderCode='+cl.observed+'_7';
const coUrl = shop+'/co/orderConfirmation;orderCode='+co.observed;

test('a visible native receipt identifies the new order without a history lookup',async()=>{
  assert.equal(await confirmRewardsOrder({...cl,page:receipt(clUrl,['Pedido '+cl.observed])}),cl.observed+'_7');
  assert.equal(await confirmRewardsOrder({...co,page:receipt(coUrl,[co.observed])}),co.observed);
  assert.equal(await confirmRewardsOrder({...co,page:receipt(shop+'/co/checkout/order',[co.observed.split('_')[0]])}),co.observed);
  assert.equal(matchReceipt('CL',cl.observed,cl.observed+'_7'),true);
  assert.equal(matchReceipt('CL',cl.observed+'_8',cl.observed+'_7'),false);
  assert.equal(matchReceipt('CO',co.observed.split('_')[0],co.observed),false);
});

test('missing or reused captures cannot initiate a receipt check even with a changed suffix',async()=>{
  for (const item of [cl,co]) {
    for (const observed of [undefined,null,'',item.priorCode.split('_')[0]+'_8','MX261210-12345678',item.observed+'0x'])
      await assert.rejects(confirmRewardsOrder({...item,observed}),/ID_MISMATCH_NO_RETRY/);
    await assert.rejects(confirmRewardsOrder({...item,priorCode:undefined}),/ID_MISMATCH_NO_RETRY/);
  }
});

test('receipt must stay on the S2 Base Store confirmation route for the same market',async()=>{
  for (const url of [shop+'/cl/checkout/one?next=orderConfirmation',shop+'/cl/mypage/orders',
    shop+'/cl/orderConfirmationFake',coUrl,clUrl.replace('stg2.', 'stg.')])
    await assert.rejects(confirmRewardsOrder({...cl,page:receipt(url,[cl.observed])}),/WRONG_ROUTE/);
  await assert.rejects(confirmRewardsOrder({...cl,page:receipt(clUrl,[cl.observed],coUrl)}),/ID_MISMATCH_NO_RETRY/);
});

test('a candidate or URL alone, mismatched suffix, and contradictory numbers are inconclusive',async()=>{
  for (const lines of [[],[cl.observed+'9'],[co.observed],[cl.observed+'_8'],[cl.observed,cl.priorCode]])
    await assert.rejects(confirmRewardsOrder({...cl,page:receipt(clUrl,lines)}),/NOT_VISIBLE|ID_MISMATCH_NO_RETRY/);
  for (const url of [coUrl.replace('_7','_1'),coUrl+'?orderCode='+co.observed,coUrl.replace(co.observed,co.priorCode)])
    await assert.rejects(confirmRewardsOrder({...co,page:receipt(url,[co.observed])}),/ID_MISMATCH_NO_RETRY/);
});
