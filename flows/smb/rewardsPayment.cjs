const {expect}=require('@playwright/test');

function rewardsPaymentScope(page,market){
 const url=new URL(page.url());
 if(!['CO','CL'].includes(market)||url.origin!=='https://stg2.shop.samsung.com'||url.pathname!==`/${market.toLowerCase()}/checkout/one`||url.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('REWARDS_APPROVED_S2_PAYMENT_REQUIRED');
 return {market,amount:market==='CO'?1:50,unit:market==='CO'?'POINT':'CLP'};
}
async function prepareRewardsPayment(page,market){
 const scope=rewardsPaymentScope(page,market);
 const payment=page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]');
 const rewards=payment.locator('app-payment-mode-rewards');
 const input=rewards.locator('#rewards-input-field');
 if(!await input.isVisible()){
  const toggle=payment.getByRole('button',{name:/^Samsung Rewards/i}).filter({visible:true});
  await expect(toggle).toHaveCount(1);await toggle.click();
 }
 await expect(rewards).toBeVisible({timeout:30000});await expect(input).toBeVisible({timeout:30000});await expect(input).toHaveCount(1);
 const maximum=rewards.locator('mat-checkbox.useRewards input[type="checkbox"]');
 if(await maximum.count()>1)throw Error('REWARDS_MAXIMUM_CONTROL_AMBIGUOUS');
 if(await maximum.count()&&await maximum.isChecked()){await maximum.uncheck();await expect(maximum).not.toBeChecked();}
 await input.fill(String(scope.amount));await input.blur();
 // The native blur handler may replace an invalid value with its configured
 // minimum. Do not silently redeem a different amount or the maximum balance.
 await expect.poll(async()=>Number((await input.inputValue()).replace(/[^\d]/g,''))).toBe(scope.amount);
 await expect(input).toHaveAttribute('aria-invalid','false');
 const terms=rewards.locator('input[name="rewards-tnc"]');
 if(await terms.count()>1)throw Error('REWARDS_TERMS_AMBIGUOUS');
 if(await terms.count()){await terms.check();await expect(terms).toBeChecked();}
 const submit=rewards.getByRole('button').filter({visible:true});
 await expect(submit).toHaveCount(1);await expect(submit).toBeEnabled();
 const action=(await submit.innerText()).replace(/\s+/g,' ').trim();
 if(!/^(?:Redime tus puntos\s*&\s*Paga|Canjear Puntos Rewards)$/i.test(action))throw Error('REWARDS_FINANCIAL_ACTION_UNREVIEWED');
 // This button emits trySubmitPayload with submitOrderEnabled in the native
 // component. Preparing it is safe; clicking it requires separate approval.
 return {...scope,action,amountEntered:true,nativeFormValid:true,financialActionEnabled:true,rewardsSubmitted:false,paymentSubmitted:false,orderSubmitted:false};
}
module.exports={rewardsPaymentScope,prepareRewardsPayment};
