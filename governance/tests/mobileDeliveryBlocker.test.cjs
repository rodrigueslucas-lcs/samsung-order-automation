const test = require('node:test');
const assert = require('node:assert/strict');
const { knownInlineDelivery } = require('../../flows/smb/mobileDeliveryBlocker.cjs');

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
