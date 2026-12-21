const test = require('node:test');
const assert = require('node:assert/strict');
const { knownInlineDelivery } = require('../../flows/smb/mobileDeliveryBlocker.cjs');
test('MX #45 changing delivery layout requires fresh measurements and cannot itself justify a blocker', () => {
  const { shiftedInlineDelivery } = require('../../flows/smb/mobileDeliveryBlocker.cjs');
  const rows = [[0,863.125,0],[1815,206.734375,1],[2604,-448.359375,0]].map(([scroll,top,ratio]) =>
    ({scroll,top,bottom:top+40,ratio,viewportHeight:844,position:null,anchorVisible:false}));
  assert.equal(knownInlineDelivery('MX','SAM-25016 @qst',
    'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_DELIVERY',rows),false);
  assert.equal(shiftedInlineDelivery('MX',rows),true);
  assert.equal(shiftedInlineDelivery('CO',rows),false);
  assert.equal(shiftedInlineDelivery('MX',rows.map(s=>({...s,position:'sticky'}))),false);
  assert.equal(shiftedInlineDelivery('MX',rows.map(s=>({...s,top:2156-s.scroll,bottom:2196-s.scroll}))),false);
});
test('MX #42 three offscreen samples never suffice to classify an inline CTA', () => {
  const { inlineProbeOffset } = require('../../flows/smb/mobileDeliveryBlocker.cjs');
  const rows = [0,1302,2604].map(scroll => ({scroll, viewportHeight:844,
    top:2155.640625-scroll,bottom:2195.640625-scroll,position:null,anchorVisible:false,ratio:0}));
  const matches = samples => knownInlineDelivery('MX','SAM-25016 @qst',
    'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_DELIVERY',samples);
  assert.equal(matches(rows),false);
  assert.equal(inlineProbeOffset('CO',rows),null);
  assert.equal(inlineProbeOffset('MX',rows),1754);
  assert.equal(inlineProbeOffset('MX',[rows[0],{...rows[1],position:'sticky'},rows[2]]),null);
  const probe={...rows[1],scroll:1754,top:401.640625,bottom:441.640625};
  assert.equal(matches([rows[0],probe,rows[2]]),false);
  assert.equal(matches([rows[0],{...probe,ratio:1},rows[2]]),true);
});

for (const [market,id,top,scroll] of [['CO','SAM-24925',920.125,1633],['MX','SAM-25016',2055.109375,2503]]) {
  test(market + ' only recognizes the S2 inline Delivery geometry seen after a working Cart', () => {
    const url = 'https://stg2.shop.samsung.com/' + market.toLowerCase() + '/checkout/one?step=CHECKOUT_STEP_DELIVERY';
    const samples = [0,Math.round(scroll/2),scroll].map((offset,index)=>({
      scroll:offset,top:top-offset,bottom:top-offset+40,position:null,anchorVisible:false,
      viewportHeight:844,ratio:index===1?1:0
    }));
    const matches = (rows,href=url,title=id+' @qst') => knownInlineDelivery(market,title,href,rows);
    assert.ok(matches(samples));
    assert.ok(!matches(samples,url.replace('stg2','stg')));
    assert.ok(!matches(samples,url.replace('DELIVERY','PAYMENT')));
    assert.ok(!matches(samples,url,'SAM-24803 @qst'));
    for (const change of [{ratio:0},{position:'sticky'},{anchorVisible:true},{top:2000},{scroll:0}]) {
      assert.ok(!matches([samples[0],{...samples[1],...change},samples[2]]));
    }
  });
}

test('MX #44 partial midpoint requires a separate unobstructed inline observation', () => {
  const {inlineProbeOffset} = require('../../flows/smb/mobileDeliveryBlocker.cjs');
  const samples = [0,1290,2579].map((scroll,i)=>({
    scroll,viewportHeight:844,top:2131.109375-scroll,bottom:2171.109375-scroll,
    position:null,anchorVisible:false,ratio:i===1 ? 0.072265625 : 0,
  }));
  const matches = rows => knownInlineDelivery('MX','SAM-25016 @qst',
    'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_DELIVERY',rows);
  assert.equal(matches(samples),false);
  assert.equal(inlineProbeOffset('MX',samples),1729);
  assert.equal(inlineProbeOffset('CO',samples),null);
  for(const change of [{ratio:0},{ratio:0.05},{position:'fixed'},{top:850},{anchorVisible:true}])
    assert.equal(inlineProbeOffset('MX',[samples[0],{...samples[1],...change},samples[2]]),null);
  const extra={...samples[1],scroll:1729,top:402.109375,bottom:442.109375,ratio:1};
  assert.equal(matches([samples[0],extra,samples[2]]),true);
  assert.equal(matches([samples[0],{...extra,ratio:0},samples[2]]),false);
});

test('MX probe does not replace the real midpoint in the blocker description', () => {
  const { describeVisibility } = require('../../flows/smb/mobileDeliveryBlocker.cjs');
  const samples = [0, 0, 0].map(ratio => ({ ratio }));
  const measured = describeVisibility(samples, { scroll:2099, ratio:1 });
  assert.match(measured, /0\/0\/0 at 0%, 50% and 100%/);
  assert.match(measured, /2099px had ratio 1/);
  assert.equal(describeVisibility([{ratio:0},{ratio:1},{ratio:0}]), 'viewport ratios 0/1/0 at 0%, 50% and 100% scroll');
});
