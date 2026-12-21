const {expect}=require('@playwright/test');

function rewardsPaymentScope(page,market){
 const url=new URL(page.url());
 if(!['CO','CL','PE'].includes(market)||url.username||url.password||url.origin!=='https://stg2.shop.samsung.com'||url.pathname!==`/${market.toLowerCase()}/checkout/one`||url.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('REWARDS_APPROVED_S2_PAYMENT_REQUIRED');
 if(market==='PE')return {market,amount:10,unit:'POINT'};
 return {market,amount:market==='CO'?1:50,unit:market==='CO'?'POINT':'CLP'};
}
function activeRewardsForm(page,market){
 const payment=page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]');
 const visibleInput=page.locator('#rewards-input-field').filter({visible:true});
 const forms=payment.locator('app-payment-mode-rewards').filter({has:visibleInput});
 if(market!=='CL'&&market!=='PE')return forms;
 // CL #30 and PE SAM-25098 rendered two expanded forms with identical inputs and actions.
 // The stale copy had a blank balance and a NaN cap. Resolve this live
 // locator again at redemption and require uniqueness at both boundaries.
 const amounts=page.locator('.rewards-amount .bold-text');
 return forms.filter({has:amounts,hasNot:amounts.filter({hasText:/^\D*$|NaN/i})});
}
function redemptionReceipt(root,market){
 const text=market==='PE'
  ? /Puntos canjeados|Canje exitoso\.\s+Tiene S\/\s*[\d,]+\.\d{2} pendiente de pago\./i
  : /Puntos canjeados/i;
 return root.getByText(text).filter({visible:true});
}
async function prepareRewardsPayment(page,market){
 const scope=rewardsPaymentScope(page,market);
 const payment=page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]');
 const rewards=activeRewardsForm(page,market);
 const input=rewards.locator('#rewards-input-field');
 const toggle=payment.getByRole('button',{name:/^Samsung Rewards/i}).filter({visible:true});
 // Payment route changes before the native paymentmodes GET finishes.
 const applied=redemptionReceipt(payment,market);
 await expect.poll(async()=>{
  if(market!=='CO' && await applied.count())return true;
  return await payment.locator('#rewards-input-field').filter({visible:true}).count()>0 || await toggle.count()>0;
 },{timeout:30000,message:'Native Rewards payment controls must render before form selection'}).toBe(true);
 if(market!=='CO' && await applied.count())
  throw Error(market+'_REWARDS_PRIOR_SPLIT_RECONCILE: A redemption receipt is still visible. No new redemption or payment was submitted.');
 if(!await payment.locator('#rewards-input-field').filter({visible:true}).count()){
  await expect(toggle).toHaveCount(1);await toggle.click();
 }
 await expect(rewards).toHaveCount(1,{timeout:30000});await expect(rewards).toBeVisible({timeout:30000});await expect(input).toHaveCount(1);await expect(input).toBeVisible({timeout:30000});
 // CL #26 displayed NaN in the active form while the informational panel
 // was loading. CO also replaces the pristine form when its balance arrives.
 const amounts=rewards.locator('.rewards-amount .bold-text');
 // CL and PE expose both the account balance and the redemption cap. Both must
 // settle before the form is edited, even if one is available first.
 await expect.poll(async()=>{
  const values=await amounts.allTextContents();
  return values.length>0&&values.every(value=>/\d/.test(value)&&!/NaN/i.test(value));
 },{timeout:30000,message:'Wait for all native Rewards amounts in the active form'}).toBe(true);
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
 const peConfirm=market==='PE'&&/^Confirmar puntos$/i.test(action);
 if(!peConfirm&&!/^(?:Redime tus puntos\s*&\s*Paga|Canjear Puntos Rewards)$/i.test(action))throw Error('REWARDS_FINANCIAL_ACTION_UNREVIEWED');
 // This button emits trySubmitPayload with submitOrderEnabled in the native
 // component. Preparing it is safe; clicking it requires separate approval.
 return {...scope,action,amountEntered:true,nativeFormValid:true,financialActionEnabled:true,rewardsSubmitted:false,paymentSubmitted:false,orderSubmitted:false};
}
module.exports={rewardsPaymentScope,activeRewardsForm,redemptionReceipt,prepareRewardsPayment};
