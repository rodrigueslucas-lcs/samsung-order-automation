const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('@playwright/test');
const rewards=require('../../flows/smb/rewardsPayment.cjs');
test('Rewards preflight rejects other markets, environments, stores and checkout stages',()=>{
 for(const url of ['https://www.samsung.com/co/checkout/one?step=CHECKOUT_STEP_PAYMENT','https://stg.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_PAYMENT','https://stg2.shop.samsung.com/co/cart','https://stg2.shop.samsung.com/co/multistore/program/checkout/one?step=CHECKOUT_STEP_PAYMENT','https://stg2.shop.samsung.com/pe/checkout/one?step=CHECKOUT_STEP_PAYMENT'])assert.throws(()=>rewards.rewardsPaymentScope({url:()=>url},'CO'),/APPROVED_S2/);
});
for(const market of ['CO','CL'])test(market+' prepares the approved minimum, disables maximum balance and never clicks financial action',async()=>{
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();
 await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({contentType:'text/html',body:`<section data-activestepname="CHECKOUT_STEP_PAYMENT"><button onclick="document.querySelector('app-payment-mode-rewards').hidden=false">Samsung Rewards</button><app-payment-mode-rewards hidden><mat-checkbox class="useRewards"><input type="checkbox" checked></mat-checkbox><input id="rewards-input-field" aria-invalid="false"><input type="checkbox" name="rewards-tnc"><button onclick="window.financial=(window.financial||0)+1">${market==='CO'?'Redime tus puntos &amp; Paga':'Canjear Puntos Rewards'}</button></app-payment-mode-rewards></section>`}));
 await page.goto(`https://stg2.shop.samsung.com/${market.toLowerCase()}/checkout/one?step=CHECKOUT_STEP_PAYMENT`);
 const proof=await rewards.prepareRewardsPayment(page,market);assert.equal(proof.amount,market==='CO'?1:50);assert.equal(proof.rewardsSubmitted,false);assert.equal(await page.evaluate(()=>window.financial),undefined);assert.equal(await page.locator('#rewards-input-field').inputValue(),String(proof.amount));
 await page.locator('#rewards-input-field').evaluate(n=>n.onblur=()=>n.value='1000');await assert.rejects(rewards.prepareRewardsPayment(page,market));assert.equal(await page.evaluate(()=>window.financial),undefined);
 }finally{await browser.close();}
});
