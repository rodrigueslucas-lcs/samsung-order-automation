import { expect, test } from '@playwright/test';
import { withDstGuestScenario } from '../smb/dstGuestRewards';
import { proveSticky } from '../smb/qstMobileCheckout';
import { reachClGuestDelivery, fillClGuestShippingAddress } from './qstGuestDesktop';
import { continueClRegisteredDeliveryToPayment } from './paymentFlows';

export async function verifyClGuestSticky(browser, info) {
  await withDstGuestScenario(browser, info, 'CL', 'SAM-24835', async (page, config) => {
    expect(page.viewportSize()).toEqual({width:390,height:844});
    expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(true);
    const checked = [];
    const inspect = async (locator, stage) => test.step('Verify the mobile ' + stage + ' CTA during scroll', async () => {
      const button = locator.filter({visible:true});
      await expect(button).toHaveCount(1, {timeout:30000});
      await expect(button).toBeEnabled({timeout:30000});
      const positions = await button.evaluate(el => {
        const ancestors = [];
        for (let node=el; node && node !== document.body; node=node.parentElement) {
          ancestors.push({tag:node.tagName, position:getComputedStyle(node).position});
        }
        return ancestors;
      });
      await info.attach('CL mobile ' + stage + ' positioning', {body:JSON.stringify(positions), contentType:'application/json'});
      // Capture all three viewport positions before asserting. Scrolling the
      // button into view first can hide an inline CTA at the bottom of Delivery.
      await proveSticky(page, button, 'CL ' + stage, info, 'CL');
      checked.push(stage);
    });
    await reachClGuestDelivery(page, config, async stage => {
      if (stage === 'cart') await inspect(page.getByRole('button',{name:/^Continuar$/i}), 'cart');
    });
    await fillClGuestShippingAddress(page);
    await continueClRegisteredDeliveryToPayment(page, {
      addressReady:true,
      inspectPaymentButton: button => inspect(button, 'checkout'),
    });
    expect(checked).toEqual(['cart','checkout']);
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  });
}
