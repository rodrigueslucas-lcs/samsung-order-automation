const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('pages/GuestOrderTrackingPage.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace('export default class', 'class');
const Tracking = vm.runInNewContext(source+'\nGuestOrderTrackingPage;', {URL, BasePage:class {}});
const path='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/guest/trackOrderAuthenticate';

async function outcome({urls=[path], reason='net::ERR_CONNECTION_CLOSED', outcome='TimeoutError'}={}) {
  const page = new EventEmitter();
  page.url=()=> 'https://stg2.shop.samsung.com/co/mypage/orders';
  const tracking = Object.create(Tracking.prototype);
  let clicks=0;
  Object.assign(tracking, {
    page, market:'co', environment:'S2', verificationCode:{async fill(){}},
    searchButton:{async waitFor(){}, async isEnabled(){return true;}, async click(){
      clicks++;
      for(const url of urls){
        const request={method:()=> 'POST',url:()=>url,failure:()=>({errorText:reason})};
        page.emit('request',request);
        page.emit('requestfailed',request);
      }
    }},
    async waitForTrackedOrder(){if(outcome)throw Object.assign(Error('original'),{name:outcome});}
  });
  try { await tracking.submitVerificationCode('0'.repeat(6),'test-order'); }
  finally {assert.equal(clicks,1);assert.equal(page.eventNames().length,0);}
}
test('only one closed CO S2 tracking transport and a missing UI outcome allow fresh verification', async()=>{
  await assert.rejects(outcome(),{code:'CO_TRACKING_CONNECTION_CLOSED'});
  for(const options of [{urls:[]},{urls:[path,path]},{urls:[path.replace('/co/','/mx/')]},
    {urls:[path.replace('s2-','s1-')]},{urls:[path.replace('trackOrderAuthenticate','submitOrder')]},
    {reason:'net::ERR_ABORTED'},{outcome:'Error'}]) await assert.rejects(outcome(options),/original/);
  await outcome({outcome:null});
});
