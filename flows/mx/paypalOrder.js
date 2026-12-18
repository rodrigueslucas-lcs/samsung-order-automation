import desktopViewport from '../../utils/desktopViewport.cjs';
import { test, expect } from '@playwright/test';
import { reachMxGuestStandardPayment } from './guestStandardPayment';
import PaymentPage from '../../pages/PaymentPage';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import paypalAttempt from '../../utils/mxPaypalOrderAttempt.cjs';
import sandboxAuth from '../../utils/paypalSandboxAuth.cjs';

export async function completeMxPaypalOrder(browser, config, testInfo) {
  paypalAttempt.assertAvailable(config);
  const hold = require('../../utils/qstSubmissionHold.cjs').submissionHold('MX', config.environment, 'SAM-25004');
  hold.assertClear();
  await test.step('Verify the sandbox buyer in an isolated credential-safe process',()=>sandboxAuth.ensurePaypalSandboxBuyer());
  const context = await browser.newContext({storageState:paypalAttempt.loadBuyerState(),...desktopViewport.desktopOptions({width:1440,height:900})});
  const page = await context.newPage();
  let cart;
  const reads = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.request().method() === 'GET' && response.ok() &&
        url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
        url.pathname === '/tokocommercewebservices/v2/mx/users/current/carts/current') {
      reads.push(response.json().then(value => {cart = value;}).catch(() => {}));
    }
  });
  try {
    await test.step('Prepare one guest product and acknowledge native Standard delivery', async () => {
      await reachMxGuestStandardPayment(page,config,'mx.qst.sam-25004@example.com',{acceptProductConditions:true});
    });

    const payment = new PaymentPage(page);
    await test.step('Select the native PayPal sandbox Smart Button', async () => {
      await payment.validateControlledPaymentPanel(await payment.selectPaymentMode(/Billeteras digitales/i,'PayPal wallets'),'wallet');
      await payment.validateControlledPaymentPanel(await payment.selectPaymentMode(/^PayPal\b/i,'PayPal',{within:payment.selectedPaymentPanel}),'PayPal');
    });
    await Promise.all(reads);
    expect(cart?.entries?.map(entry => ({sku:entry.product?.code,quantity:entry.quantity})))
      .toEqual([{sku:config.sku,quantity:1}]);
    expect(cart.totalPrice.currencyIso).toBe('MXN');
    expect(cart.totalPrice.value).toBeGreaterThan(0);

    let frame;
    await expect.poll(() => {
      frame = page.frames().find(candidate => {
        try {const url=new URL(candidate.url());return url.origin==='https://www.sandbox.paypal.com'&&url.pathname==='/smart/buttons';}
        catch {return false;}
      });
      return Boolean(frame);
    },{timeout:30000}).toBe(true);
    const smartButton = frame.getByRole('link',{name:'PayPal',exact:true});
    await expect(smartButton).toBeVisible();
    if (process.env.SAM_PAUSE_BEFORE_PAYMENT) await require('../../utils/samRunnerPause.cjs').beforePayment(page);
    const attempt = paypalAttempt.begin(page,config);
    hold.begin();
    const opened = page.waitForEvent('popup');
    await smartButton.click();
    const popup = await opened;
    await popup.waitForURL(url => url.protocol==='https:' && ['sandbox.paypal.com','www.sandbox.paypal.com'].includes(url.hostname),
      {waitUntil:'domcontentloaded',timeout:30000});
    paypalAttempt.requireSandboxPage(popup.url());
    attempt.provider(popup.url());

    await test.step('Reuse the independently verified sandbox buyer session', async () => {
      const planButton = popup.getByRole('button',{name:/^(Elija un plan|Cambiar de plan)$/});
      // Credentials are never passed to APIs instrumented by Test reporters.
      // An unexpected login gate must be reconciled rather than leaking input
      // values into API-step titles or blindly reopening another purchase.
      const phase=async()=>paypalAttempt.checkoutPhase(popup.url(),{
        emailVisible:await popup.locator('#email').isVisible(),planVisible:await planButton.isVisible(),
      });
      await expect.poll(phase,{timeout:30000}).not.toBe('WAIT');
      const current=await phase();
      if(current==='PROVIDER_ERROR')throw Error('PAYPAL_SANDBOX_GENERIC_ERROR_RECONCILE_UNAPPROVED_ATTEMPT');
      if(current==='LOGIN_REQUIRED')throw Error('PAYPAL_BUYER_SESSION_NOT_ACCEPTED_RECONCILE_BEFORE_RETRY');
      expect(current).toBe('READY');
    });

    const quote = await test.step('Validate MXN and choose the quoted single-payment plan', async () => {
      paypalAttempt.requireSandboxPage(popup.url());
      await expect(popup.locator('body')).toContainText('MXN');
      await popup.getByRole('button',{name:/^(Elija un plan|Cambiar de plan)$/}).click();
      const single = popup.getByRole('button').filter({hasText:/^1x/});
      await expect(single).toHaveCount(1);
      const result = paypalAttempt.singlePaymentPlan(await single.innerText(),cart.totalPrice.value);
      await single.click();
      await expect(popup.getByRole('button',{name:'Completar compra',exact:true})).toBeVisible();
      return result;
    });
    await testInfo.attach('PayPal verified quote',{body:Buffer.from(JSON.stringify(quote)),contentType:'application/json'});

    await test.step('Approve once and validate the new Samsung order confirmation', async () => {
      paypalAttempt.requireSandboxPage(popup.url());
      attempt.approval();
      await popup.getByRole('button',{name:'Completar compra',exact:true}).click();
      // Wait starts after approval, not while an operator/debugger is still
      // selecting the plan. Page load is not the receipt's acceptance signal.
      await page.waitForURL(url => url.origin==='https://stg2.shop.samsung.com'&&url.pathname.startsWith('/mx/orderConfirmation'),
        {waitUntil:'domcontentloaded',timeout:60000});
    });
    const url = new URL(page.url());
    const orderCode = url.searchParams.get('orderCode') || decodeURIComponent(url.pathname).match(/;orderCode=([^;&]+)/i)?.[1];
    attempt.observe(orderCode);
    const confirmation = await new MarketPaymentPage(page,{market:'MX'}).validateMxOrderConfirmation(orderCode);
    attempt.confirm(orderCode);
    hold.confirmed(orderCode);
    await page.screenshot({path:testInfo.outputPath('paypal-confirmation.png'),fullPage:true});
    return {orderCode,paymentMode:'mx-paypal',sku:config.sku,quantity:1,quote,...confirmation};
  } finally {
    try {await paypalAttempt.saveBuyerState(context);} finally {await context.close();}
  }
}
