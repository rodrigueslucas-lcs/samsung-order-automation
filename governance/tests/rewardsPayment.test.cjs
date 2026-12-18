const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('@playwright/test');
const rewards=require('../../flows/smb/rewardsPayment.cjs');
for (const market of ['CO','CL']) test(market+' waits for the balance of the active form and never clicks redemption', async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage();
  await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({contentType:'text/html',body:`
   <section data-activestepname="CHECKOUT_STEP_PAYMENT">
   <app-payment-mode-rewards><span class="rewards-amount"><b class="bold-text">49.900</b></span></app-payment-mode-rewards>
   <app-payment-mode-rewards>
   <span class="rewards-amount"><b class="bold-text">49.900</b></span>
   <span class="rewards-amount"><b class="bold-text" id="active-balance">NaN</b></span>
   <input id="rewards-input-field" aria-invalid="false">
   <button disabled onclick="window.clicked=true">${market==='CO'?'Redime tus puntos &amp; Paga':'Canjear Puntos Rewards'}</button>
   </app-payment-mode-rewards></section>
   <script>
    const input=document.querySelector('input'), action=document.querySelector('button');
    input.oninput=()=>{action.disabled=input.value!=='${market==='CO'?1:50}'};
    setTimeout(()=>{window.early=input.value;input.value='';action.disabled=true;
      document.querySelector('#active-balance').textContent='14.840'},600);
   </script>`}));
  await page.goto('https://stg2.shop.samsung.com/'+market.toLowerCase()+'/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  assert.equal((await rewards.prepareRewardsPayment(page,market)).amount,market==='CL'?50:1);
  assert.deepEqual(await page.evaluate(()=>[window.early,window.clicked]),['',undefined]);
 } finally {await browser.close();}
});
test('Rewards preflight rejects other markets, environments, stores and checkout stages',()=>{
 for(const url of ['https://www.samsung.com/co/checkout/one?step=CHECKOUT_STEP_PAYMENT','https://stg.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_PAYMENT','https://stg2.shop.samsung.com/co/cart','https://stg2.shop.samsung.com/co/multistore/program/checkout/one?step=CHECKOUT_STEP_PAYMENT','https://stg2.shop.samsung.com/pe/checkout/one?step=CHECKOUT_STEP_PAYMENT'])assert.throws(()=>rewards.rewardsPaymentScope({url:()=>url},'CO'),/APPROVED_S2/);
});
for(const market of ['CO','CL'])test(market+' prepares the approved minimum, disables maximum balance and never clicks financial action',async()=>{
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();
 await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({contentType:'text/html',body:`<section data-activestepname="CHECKOUT_STEP_PAYMENT"><button onclick="document.querySelector('app-payment-mode-rewards').hidden=false">Samsung Rewards</button><app-payment-mode-rewards hidden><div class="rewards-amount"><span class="bold-text">100</span></div><mat-checkbox class="useRewards"><input type="checkbox" checked></mat-checkbox><input id="rewards-input-field" aria-invalid="false"><input type="checkbox" name="rewards-tnc"><button onclick="window.financial=(window.financial||0)+1">${market==='CO'?'Redime tus puntos &amp; Paga':'Canjear Puntos Rewards'}</button></app-payment-mode-rewards></section>`}));
 await page.goto(`https://stg2.shop.samsung.com/${market.toLowerCase()}/checkout/one?step=CHECKOUT_STEP_PAYMENT`);
 const proof=await rewards.prepareRewardsPayment(page,market);assert.equal(proof.amount,market==='CO'?1:50);assert.equal(proof.rewardsSubmitted,false);assert.equal(await page.evaluate(()=>window.financial),undefined);assert.equal(await page.locator('#rewards-input-field').inputValue(),String(proof.amount));
 await page.locator('#rewards-input-field').evaluate(n=>n.onblur=()=>n.value='1000');await assert.rejects(rewards.prepareRewardsPayment(page,market));assert.equal(await page.evaluate(()=>window.financial),undefined);
 }finally{await browser.close();}
});

for(const ambiguous of [false,true])test('CL informational component cannot substitute for the unique native redemption form; ambiguous='+ambiguous,async()=>{
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();
 const form='<app-payment-mode-rewards><div class="rewards-amount"><b class="bold-text">14.840</b></div><input id="rewards-input-field" aria-invalid="false"><button onclick="window.financial=1">Canjear Puntos Rewards</button></app-payment-mode-rewards>';
 await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({contentType:'text/html',body:'<section data-activestepname="CHECKOUT_STEP_PAYMENT"><app-payment-mode-rewards><p>Samsung Rewards totales ($ )</p></app-payment-mode-rewards>'+form+(ambiguous?form:'')+'</section>'}));await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');
 if(ambiguous){await assert.rejects(rewards.prepareRewardsPayment(page,'CL'));assert.deepEqual(await page.locator('input').evaluateAll(ns=>ns.map(n=>n.value)),['','']);}
 else{const proof=await rewards.prepareRewardsPayment(page,'CL');assert.equal(proof.amount,50);assert.equal(proof.rewardsSubmitted,false);assert.equal(await page.locator('#rewards-input-field').inputValue(),'50');}
 assert.equal(await page.evaluate(()=>window.financial),undefined);
 }finally{await browser.close();}
});

test('Payment URL alone is insufficient: await the native controls before choosing the Rewards form',async()=>{
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({contentType:'text/html',body:'<section data-activestepname="CHECKOUT_STEP_PAYMENT"></section><script>setTimeout(()=>{document.querySelector("section").innerHTML=\'<app-payment-mode-rewards><div class="rewards-amount"><b class="bold-text">14.840</b></div><input id="rewards-input-field" aria-invalid="false"><button onclick="window.financial=1">Canjear Puntos Rewards</button></app-payment-mode-rewards>\'},200)</script>'}));await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');assert.equal((await rewards.prepareRewardsPayment(page,'CL')).amount,50);assert.equal(await page.evaluate(()=>window.financial),undefined);}finally{await browser.close();}
});

test('CL #30 selects only the settled Rewards form, independently of DOM order',async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage();
  const form=(kind,balance,cap)=>`<app-payment-mode-rewards class="${kind}">
    <div class="rewards-amount"><p class="bold-text">${balance}</p></div>
    <div class="rewards-amount"><p class="bold-text">${cap}</p></div>
    <form><input id="rewards-input-field" aria-invalid="false" oninput="this.nextElementSibling.disabled=false">
    <button disabled type="button" onclick="window.financial=true">Canjear Puntos Rewards</button></form>
   </app-payment-mode-rewards>`;
  await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({contentType:'text/html',body:'<section data-activestepname="CHECKOUT_STEP_PAYMENT"></section>'}));
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  const ready=form('ready','14.840','1.000.000'), stale=form('stale',' ','NaN');
  for(const html of [ready+stale,stale+ready]){
   await page.locator('section').evaluate((el,s)=>el.innerHTML=s,html);
   const proof=await rewards.prepareRewardsPayment(page,'CL');
   assert.equal(proof.amount,50);
   assert.equal(await page.locator('.ready input').inputValue(),'50');
   assert.equal(await page.locator('.stale input').inputValue(),'');
   const active=rewards.activeRewardsForm(page,'CL');
   assert.equal(await active.getByRole('button',{name:proof.action,exact:true}).isEnabled(),true);
   // One unresolved amount still disqualifies the duplicate. If both settle,
   // the locator must expose the ambiguity before any financial action.
   await page.locator('.stale .bold-text').last().evaluate(el=>el.textContent='1.000.000');
   assert.equal(await active.count(),1);
   await page.locator('.stale .bold-text').first().evaluate(el=>el.textContent='14.840');
   assert.equal(await active.count(),2);
   assert.equal(await page.evaluate(()=>window.financial),undefined);
  }
 } finally {await browser.close();}
});

test('CL shows a prior redemption instead of a new form without reusing it',async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage();
  await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({contentType:'text/html',body:
   '<section data-activestepname="CHECKOUT_STEP_PAYMENT"><span>Puntos canjeados. Monto por pagar $1.411.430.</span><button onclick="window.clicked=true">Pagar ahora</button></section>'}));
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  await assert.rejects(rewards.prepareRewardsPayment(page,'CL'),/CL_REWARDS_PRIOR_SPLIT_RECONCILE/);
  assert.equal(await page.evaluate(()=>window.clicked),undefined);
 } finally {await browser.close();}
});
