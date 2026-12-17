const { expect } = require('@playwright/test');
const journal = require('../../utils/rewardsOrderAttempt.cjs');
const { prepareRewardsPayment } = require('../smb/rewardsPayment.cjs');
const rewardsReadback = require('../smb/rewardsReadback.cjs');
const cartPath = '/users/current/carts/current';

function checkCart(cart, sku) {
  const entries = cart.entries;
  if (entries?.length !== 1 || entries[0].product?.code !== sku || entries[0].quantity !== 1 ||
      !Number.isSafeInteger(cart.totalPrice?.value) || cart.totalPrice.value <= 1 ||
      cart.totalPrice.currencyIso !== 'COP') throw Error('CO_REWARDS_SINGLE_CART_REQUIRED');
}
function initialProof(mode, cart) {
  if (mode.code !== 'co-rewardsPaymentMode' || !Array.isArray(mode.params))
    throw Error('CO_REWARDS_DETAILS_REQUIRED');
  const param = name => {
    const matched = mode.params.filter(p => p.key === name);
    return matched.length === 1 ? Number(matched[0].value?.value) : NaN;
  };
  const balance = param('redeemPoints');
  if (param('minRewardAmount') !== 1 || param('exchangeRate') !== 1 ||
      !Number.isSafeInteger(balance) || balance <= 1 || !cart.code)
    throw Error('CO_REWARDS_BASELINE_MISMATCH');
  return {balance, remaining:cart.totalPrice.value};
}
function splitProof(data) {
  const balance = Number(data.redeemPoints);
  const remaining = Number(data.splitRemainingAmountInt);
  if (data.redeemPoints == null || data.splitRemainingAmountInt == null ||
      !Number.isSafeInteger(balance) || balance <= 0 || !Number.isSafeInteger(remaining) || remaining <= 0)
    throw Error('CO_REWARDS_SPLIT_UNPROVEN');
  return {balance, remaining};
}
function validateRemainder(proof, split, total) {
  if (!Number.isSafeInteger(total) || total <= 1 || total > proof.remainingBefore ||
      proof.balanceBefore - proof.balanceAfter !== 1 || proof.remainingBefore - proof.remainingAfter !== 1 ||
      split.balance !== proof.balanceAfter || split.remaining !== total - 1)
    throw Error('CO_REWARDS_QUOTE_RECONCILIATION_REQUIRED');
  return split.remaining;
}
function observeCheckout(page) { return rewardsReadback.observeCheckout(page, 'CO'); }

async function completeCoRewards({page, observer, sku, payment, card, info}) {
  const { priorCode,record } = journal.coFollowup();
  const prepared = record ? null : await prepareRewardsPayment(page, 'CO');
  const { read } = observer;
  const readCart = () => read(cartPath+'?fields=FULL');
  const cart = await readCart();
  checkCart(cart, sku);
  // Before redemption the split endpoint only advertises the maximum.
  const split = () => read(cartPath+'/rewards/getSplitPaymentRemainingAmount?lang=es_CO&curr=COP');
  const readSplit = async () => {
    let latest;
    await expect.poll(async () => {
      const data = await split();
      if (data.redeemPoints == null || data.splitRemainingAmountInt == null) return false;
      latest = splitProof(data);
      return true;
    },{timeout:30000}).toBe(true);
    return latest;
  };
  let attempt,proof,after;
  const redeemed = page.getByText(/Puntos canjeados/i).filter({visible:true});
  const displayed = async () => {
    if (await redeemed.count() !== 1) return null;
    const label = await redeemed.innerText();
    const match = /Te queda\s*\$\s*([\d.]+)\s+por pagar/i.exec(label);
    return match ? Number(match[1].replaceAll('.','')) : null;
  };
  // The storefront reapplies the card promotion after checkout loads.
  // Poll all three sources together so an earlier cart total is never paired
  // with a newer split. No card action can run inside this loop.
  async function agreedQuote(proof) {
    let amount;
    await expect.poll(async () => {
      const current = await readCart();
      checkCart(current,sku);
      if (!cart.code || current.code !== cart.code) throw Error('CO_REWARDS_CART_CHANGED');
      const data = await split();
      if (data.redeemPoints == null || data.splitRemainingAmountInt == null) return false;
      const state = splitProof(data);
      if (state.balance !== proof.balanceAfter) throw Error('CO_REWARDS_BALANCE_CHANGED');
      if (current.totalPrice.value > proof.remainingBefore ||
          state.remaining !== current.totalPrice.value - 1 ||
          await displayed() !== state.remaining) return false;
      amount = validateRemainder(proof,state,current.totalPrice.value);
      return true;
    },{timeout:60000,intervals:[1000,2000,3000], message:'CO_REWARDS_QUOTE_RECONCILIATION_REQUIRED'}).toBe(true);
    return amount;
  }
  if (record) {
    await expect(redeemed).toHaveCount(1,{timeout:30000});
    proof = record.proof;
    await agreedQuote(proof);
    if (!cart.code || record.sku !== sku || record.cartCode !== cart.code) throw Error('CO_REWARDS_CART_CHANGED');
    attempt = journal.beginCoFollowup(page,{resume:proof});
  } else {
    const previous = await split();
    if (previous.splitRemainingAmountInt != null || previous.redeemPoints != null)
      throw Error('CO_REWARDS_PRIOR_SPLIT_RECONCILE');
    const mode = await read(cartPath+'/paymentmodes/co-rewardsPaymentMode/details?lang=es_CO&curr=COP');
    const before = initialProof(mode,cart);
    const active = page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"] app-payment-mode-rewards')
      .filter({ has: page.locator('#rewards-input-field').filter({visible:true}) });
    await expect(active.locator('#rewards-input-field')).toHaveValue('1');
    const maximum = active.locator('mat-checkbox.useRewards input');
    if (await maximum.count()) await expect(maximum).not.toBeChecked();
    const action = active.getByRole('button', {name:prepared.action, exact:true});
    await expect(action).toBeEnabled();
    attempt = journal.beginCoFollowup(page,{before,sku,cartCode:cart.code});
    await action.click();
    await expect(redeemed).toHaveCount(1,{timeout:60000});
    after = await readSplit();
    proof = {balanceBefore:before.balance, balanceAfter:after.balance,
      remainingBefore:before.remaining, remainingAfter:after.remaining};
    attempt.redeemed(proof);
  }
  await info.attach('CO Rewards redemption', {body:JSON.stringify(proof),contentType:'application/json'});
  await payment.selectCreditCard();
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  const cardAmount = await agreedQuote(proof);
  const reader = rewardsReadback.createRewardsReader({market:'CO',read,sku,cardAmount});
  const baseline = await reader.beforeSubmit();
  const finalCart = await readCart();
  checkCart(finalCart,sku);
  if(finalCart.code !== cart.code || validateRemainder(proof,await readSplit(),finalCart.totalPrice.value) !== cardAmount ||
      await displayed() !== cardAmount)
    throw Error('CO_REWARDS_CART_CHANGED');
  await info.attach('CO card amount after Rewards',{body:JSON.stringify({
    total:finalCart.totalPrice.value,cardAmount,points:1,currency:'COP',
  }),contentType:'application/json'});
  attempt.submitting();
  let result, responseProof;
  // Capture only the card business outcome, never request data, redirect
  // URLs or provider payloads. An HTTP 200 alone cannot release a hold.
  const onSubmit = response => {
    const url = new URL(response.url());
    if (response.request().method() !== 'POST' ||
        url.origin !== 'https://s2-smb-api-cdn.ecom-stg.samsung.com' ||
        !/^\/tokocommercewebservices\/v2\/co\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/co-(?:UPP)?mercadoCC\/submitOrder$/i.test(url.pathname)) return;
    responseProof = response.json().then(data=>({
      status:response.status(),
      code:data.type==='submitOrderDataWsDto' && /^[0-9]{1,4}$/.test(String(data.code)) ? String(data.code) : null,
      genericError:data.details==='payment generic error',
      iframe:data.openPaymentPageInIframe===true,
    })).catch(()=>({status:response.status(),unreadable:true}));
  };
  page.on('response',onSubmit);
  try {
    result = await payment.placeOrderAndCapture({
      orderResponsePathPattern:/^\/tokocommercewebservices\/v2\/co\/users\/[^/]+\/orders\/[^/]+$/i,
    });
  } finally {
    page.off('response',onSubmit);
    if (responseProof) await info.attach('CO Rewards card submit outcome',{
      body:JSON.stringify(await responseProof),contentType:'application/json',
    });
  }
  const orderCode = result.orderCode;
  if (!/^CO\d{6}-\d{8}(?:_\d+)?$/.test(orderCode) || orderCode.split('_')[0] === priorCode)
    throw Error('CO_REWARDS_NEW_ORDER_REQUIRED');
  attempt.observe(orderCode);
  await expect(page).toHaveURL(/\/co\/orderConfirmation|\/co\/checkout\/order/i,{timeout:90000});
  await expect(page.getByText(orderCode.split('_')[0],{exact:false}).filter({visible:true}).first())
    .toBeVisible({timeout:60000});
  await rewardsReadback.confirmRewardsOrder({market:'CO',reader,baseline,observed:orderCode,priorCode});
  attempt.confirm(orderCode);
  return {orderCode,sku,quantity:1,cardAmount,...proof,rewardsSubmitted:true,paymentSubmitted:true,orderSubmitted:true};
}
module.exports = {validateRemainder,initialProof,checkCart,splitProof,observeCheckout,completeCoRewards};
