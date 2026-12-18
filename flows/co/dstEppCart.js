import { expect, test } from '@playwright/test';
import { dstEppConfiguration, withDstEpp } from '../smb/dstEppContext';
import { verifyPreparedCartAddon } from '../smb/dstCartAddons';
import reads from '../../utils/dstAddressContracts.cjs';
import contract from '../../utils/coDstEppCart.cjs';
import receipt from './dstEppReceipt.cjs';
import { verifyPreparedCoTradeUp } from './tradeUp';
import { verifyCoEppCare } from './dstEppCare';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runCoEppCart(browser, info, id) {
  contract.assertScope(dstEppConfiguration('CO'), info, id);
  await withDstEpp(browser, info, 'CO', id, async ({ page, config, addCart }) => {
    contract.assertScope(config, info, id);
    const entry = { id, market: 'CO', store: 'EPP' };
    const { api } = reads.addressScope(config, entry);
    const readCart = async () => {
      const [response] = await Promise.all([
        page.waitForResponse(r => {
          const url = new URL(r.url());
          return r.request().method() === 'GET' && url.origin + url.pathname === api + 'carts/current';
        }, { timeout: 60000 }),
        page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
      ]);
      await expect(page).toHaveURL(config.cartUrl.href);
      if (!response.ok()) throw Error('CO_EPP_CART_READ_FAILED');
      return response.json();
    };
    const source = await test.step('Start from an empty CO EPP cart and verify a single paid SKU', async () => {
      const empty = await readCart();
      receipt.assertEmptyCart(empty);
      if (!empty.code) throw Error('BLOCKED: CO_EPP_CART_ID_REQUIRED');
      const cart = await addCart();
      await cart.validateProductInCart();
      const before = await readCart();
      contract.assertSource(before, config.sku, empty);
      return before;
    });
    if (id === 'SAM-24938') {
      await verifyCoEppCare(page, config, info, source, readCart);
    } else if (id === 'SAM-24936') {
      const proof = await verifyPreparedCoTradeUp(page, config, info, source, readCart, contract);
      evidence.recordBusinessEvidence(info, { ...entry, suite:'DST', zephyrId:id, serviceCartProof:proof });
    } else {
      await verifyPreparedCartAddon(page, config, info, entry, readCart, source);
    }
  }, { preservePromotionalCart: true });
}
