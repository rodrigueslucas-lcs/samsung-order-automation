import { expect, test } from '@playwright/test';
import { withDstEpp, dstEppConfiguration } from '../smb/dstEppContext';
import { verifyPreparedCartAddon } from '../smb/dstCartAddons';
import { readClProgrammeServiceCart } from '../smb/dstServices';
import { verifyPreparedClTradeUp } from './dstTradeUp';
import contract from '../../utils/clDstEppCart.cjs';
import receipt from '../../utils/clDstEppReceipt.cjs';
import recycle from './recycleFlows.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runClEppCart(browser, info, id) {
  contract.assertScope(dstEppConfiguration('CL'), info, id);
  await withDstEpp(browser, info, 'CL', id, async ({ page, config, addCart }) => {
    contract.assertScope(config, info, id);
    const readCart = async () => {
      const cart = await readClProgrammeServiceCart(page, config);
      await expect(page).toHaveURL(config.cartUrl.href);
      return cart;
    };
    const code = await test.step('Add one configured product to an empty Alianzas cart', async () => {
      const emptyCode = receipt.assertCart(await readCart());
      const cart = await addCart();
      await cart.validateProductInCart();
      return emptyCode;
    });
    const readSource = async () => {
      const model = await readCart();
      receipt.assertCart(model, config.sku, code);
      return model;
    };
    if (id === 'SAM-24846') {
      await verifyPreparedClTradeUp(page, config, info, await readSource(), readCart, id);
    } else if (id === 'SAM-24847') {
      const before = await readSource();
      const proof = await recycle.applyAlianzasTradeIn(page, config, before, readCart);
      const remove = page.getByRole('main').getByRole('button', { name: 'Eliminar Recicla y Ahorra', exact: true });
      await expect(remove).toBeEnabled();
      await info.attach('CL EPP persisted Trade-in removal control', {
        body: await remove.screenshot({ animations: 'disabled' }), contentType: 'image/png',
      });
      evidence.recordBusinessEvidence(info, { market: 'CL', store: 'EPP', suite: 'DST', zephyrId: id, ...proof });
    } else {
      const entry = { id, market: 'CL', store: 'EPP' };
      const source = await readSource();
      await verifyPreparedCartAddon(page, config, info, entry, readCart, source);
    }
  }, { preservePromotionalCart: true });
}
