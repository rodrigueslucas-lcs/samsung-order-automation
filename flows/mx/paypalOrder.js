import { test, expect } from '@playwright/test';
import { reachMxGuestDelivery } from '../../tests/markets/mx/dst/base-store/mxFlows';
import PaymentPage from '../../pages/PaymentPage';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import paypalAttempt from '../../utils/mxPaypalOrderAttempt.cjs';

export async function completeMxPaypalOrder(browser, config, testInfo) {
  paypalAttempt.assertAvailable(config);
  const buyer = paypalAttempt.loadBuyer();
  const context = await browser.newContext({storageState:paypalAttempt.loadBuyerState(),viewport:{width:1440,height:900}});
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
      const {checkout} = await reachMxGuestDelivery(page,config,'mx.qst.sam-25004@example.com');
      await checkout.fillDelivery({postalCode:'01000',street:'Avenida Revolucion',exteriorNumber:'1000'});
      // The phone exposes Standard and Scheduled. Scheduled alone does not
      // imply that the appliance-only One Stop Service exists.
      const label = page.locator('label').filter({hasText:/Entrega Estándar/}).filter({visible:true});
      await expect(label).toHaveCount(1);
      const radio = label.locator('input[type="radio"]');
      await expect(radio).toHaveCount(1);
      if (!await radio.isChecked()) {
        const updated = page.waitForResponse(response => {
          const url = new URL(response.url());
          return response.request().method() === 'POST' &&
            url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
            url.pathname === '/tokocommercewebservices/v2/mx/users/current/carts/current/deliverymodes/update';
        });
        await label.click();
        expect((await updated).ok()).toBe(true);
      }
      await expect(radio).toBeChecked();
      await checkout.selectNoInvoice();
      await Promise.all([
        page.waitForURL(/CHECKOUT_STEP_PAYMENT/,{waitUntil:'domcontentloaded',timeout:60000}),
        page.getByRole('button',{name:'Continuar',exact:true}).click(),
      ]);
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
    const attempt = paypalAttempt.begin(page,config);
    const opened = page.waitForEvent('popup');
    await smartButton.click();
    const popup = await opened;
    await popup.waitForURL(url => url.protocol==='https:' && ['sandbox.paypal.com','www.sandbox.paypal.com'].includes(url.hostname),
      {waitUntil:'domcontentloaded',timeout:30000});
    paypalAttempt.requireSandboxPage(popup.url());
    attempt.provider(popup.url());

    await test.step('Reuse the approved sandbox buyer or sign in without credential tracing', async () => {
      const email = popup.locator('#email');
      const planButton = popup.getByRole('button',{name:/^(Elija un plan|Cambiar de plan)$/});
      await expect.poll(async () => await email.isVisible() || await planButton.isVisible(),{timeout:30000}).toBe(true);
      if (await email.isVisible()) {
        const cookieClose=popup.getByRole('button',{name:'Close',exact:true});
        if(await cookieClose.isVisible())await cookieClose.click();
        await email.fill(buyer.email);
        await popup.getByRole('button',{name:'Avançar',exact:true}).click();
        const password=popup.locator('#password');
        await expect(password).toBeVisible();
        paypalAttempt.requireSandboxPage(popup.url());
        await password.fill(buyer.password);
        await popup.getByRole('button',{name:'Log in',exact:true}).click();
      }
      await expect(planButton).toBeVisible({timeout:30000});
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
    await page.screenshot({path:testInfo.outputPath('paypal-confirmation.png'),fullPage:true});
    return {orderCode,paymentMode:'mx-paypal',sku:config.sku,quantity:1,quote,...confirmation};
  } finally {
    try {await paypalAttempt.saveBuyerState(context);} finally {await context.close();}
  }
}
