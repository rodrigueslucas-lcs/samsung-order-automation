const {expect}=require('@playwright/test');

function rewardsPaymentScope(page,market){
 const url=new URL(page.url());
 if(!['CO','CL'].includes(market)||url.origin!=='https://stg2.shop.samsung.com'||url.pathname!==`/${market.toLowerCase()}/checkout/one`||url.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('REWARDS_APPROVED_S2_PAYMENT_REQUIRED');
 return {market,amount:market==='CO'?1:50,unit:market==='CO'?'POINT':'CLP'};
}
async function prepareRewardsPayment(page,market){
 const scope=rewardsPaymentScope(page,market);
 const payment=page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]');
 const visibleInput=page.locator('#rewards-input-field').filter({visible:true});
 const rewards=payment.locator('app-payment-mode-rewards').filter({has:visibleInput});
 const input=rewards.locator('#rewards-input-field');
 const toggle=payment.getByRole('button',{name:/^Samsung Rewards/i}).filter({visible:true});
 // Payment route changes before the native paymentmodes GET finishes.
 await expect.poll(async()=>await payment.locator('#rewards-input-field').filter({visible:true}).count()>0||await toggle.count()>0,{timeout:30000,message:'Native Rewards payment controls must render before form selection'}).toBe(true);
 if(!await payment.locator('#rewards-input-field').filter({visible:true}).count()){
  await expect(toggle).toHaveCount(1);await toggle.click();
 }
 // CL renders an informational Rewards component beside the actual form.
 // Bind only the component owning the visible native input, never an arbitrary first.
 await expect(rewards).toHaveCount(1,{timeout:30000});await expect(rewards).toBeVisible({timeout:30000});await expect(input).toHaveCount(1);await expect(input).toBeVisible({timeout:30000});
 // CO rebuilds the pristine form when the balance arrives. A visible input
 // alone can still lose the entered point and reset the maximum checkbox.
 if(market==='CO')await expect(rewards.locator('.rewards-amount .bold-text')).toContainText(/\d/,{timeout:30000});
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
 await expect.poll(async()=>Number((await input.inputValue()).replace(/[^\d]/g,''))).toBe(scope.amount);
 if(await maximum.count())await expect(maximum).not.toBeChecked();
 const action=(await submit.innerText()).replace(/\s+/g,' ').trim();
 if(!/^(?:Redime tus puntos\s*&\s*Paga|Canjear Puntos Rewards)$/i.test(action))throw Error('REWARDS_FINANCIAL_ACTION_UNREVIEWED');
 // This button emits trySubmitPayload with submitOrderEnabled in the native
 // component. Preparing it is safe; clicking it requires separate approval.
 return {...scope,action,amountEntered:true,nativeFormValid:true,financialActionEnabled:true,rewardsSubmitted:false,paymentSubmitted:false,orderSubmitted:false};
}
module.exports={rewardsPaymentScope,prepareRewardsPayment};
