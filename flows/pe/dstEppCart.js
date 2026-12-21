import { expect, test } from '@playwright/test';
import { dstEppConfiguration, withDstEpp } from '../smb/dstEppContext';
import { verifyPreparedCartAddon } from '../smb/dstCartAddons';
import { verifyPeEppTradeUp } from './tradeUp';
import { verifyPeEppTradeIn } from './dstEppTradeIn';
import care from './cartCare.cjs';
import reads from '../../utils/dstAddressContracts.cjs';
import vip from '../../utils/peDstEppCart.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runPeEppCart(browser, info, id) {
  vip.assertScope(dstEppConfiguration('PE'), info, id);
  await withDstEpp(browser, info, 'PE', id, async ({ page, config, addCart }) => {
    vip.assertScope(config, info, id);
    const entry = { id, market: 'PE', store: 'EPP' };
    const observer = reads.watchAddressReads(page, config, entry);
    let code;
    const readCart = async () => {
      await expect(page).toHaveURL(config.cartUrl.href);
      const cart = await observer.read('cart');
      if (code && cart.code !== code) throw Error('PE_EPP_CART_CHANGED');
      return cart;
    };
    const openCart = async () => {
      await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      return readCart();
    };
    try {
      const { source, cart } = await test.step('Verify an empty VIP cart and add the approved PE product once', async () => {
        code = vip.checkEmpty(await openCart());
        const cart = await addCart();
        await cart.validateProductInCart();
        const before = await openCart();
        vip.checkSource(before, config.sku, code);
        return { source: before, cart };
      });
      if (id === 'SAM-25118') {
        await verifyPreparedCartAddon(page, config, info, entry, openCart, source);
        return;
      }
      if (id === 'SAM-25119') {
        const proof = await verifyPeEppTradeIn(page, config, info, cart, source, openCart);
        evidence.recordBusinessEvidence(info, { ...entry, suite: 'DST', zephyrId: id, serviceCartProof: proof });
        return;
      }
      const proof = id === 'SAM-25120'
        ? await test.step('Add Care+ and check plan linkage, PEN total and removal icon after reload', () =>
          care.addPeEppCare(page, config, info, source, openCart))
        : await verifyPeEppTradeUp(page, config, info, source, readCart);
      await expect(page).toHaveURL(config.cartUrl.href);
      const main = page.getByRole('main');
      await info.attach('PE VIP applied service and removal control', {
        body: await main.screenshot({ animations: 'disabled', mask: [main.locator('input,iframe')] }),
        contentType: 'image/png',
      });
      evidence.recordBusinessEvidence(info, { ...entry, suite: 'DST', zephyrId: id,
        serviceCartProof: { ...proof, serviceDeleteIcon: true } });
    } finally {
      observer.stop();
    }
  }, { preservePromotionalCart: true });
}
