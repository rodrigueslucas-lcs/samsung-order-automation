import { expect, test } from '@playwright/test';
import { dstEppConfiguration, withDstEpp } from '../smb/dstEppContext';
import { prepareEcoRenueva, prepareGalaxyCanje } from './cartTrade';
import { openMxService } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import contract from '../../utils/mxDstEppTrade.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runMxEppTrade(browser, info, id) {
  contract.assertScope(dstEppConfiguration('MX'), info.title, id);
  await withDstEpp(browser, info, 'MX', id, async ({ page, config, addCart, scope }) => {
    contract.assertScope(config, info.title, id);
    const tv = id === 'SAM-25027';
    const main = page.getByRole('main');
    const dialog = page.getByRole('dialog').filter({ visible: true });
    const remove = main.getByRole('button', {
      name: tv ? /^(?:Remove|Eliminar) Eco Renueva$/i : /^(?:Remove|Eliminar) Galaxy Canje$/i,
    });
    // mxCartScope accepts only an empty cart and restores its owned product.
    // Both services are external entries linked to that single product.
    await addCart();
    const before = await scope.readCart();
    await expect(page).toHaveURL(config.cartUrl.href);
    await expect(main.getByText(config.sku, { exact: true })).toBeVisible();
    const target = contract.serviceTarget(config, before, id);
    await expect(remove).toHaveCount(0);
    let submit;
    if (tv) {
      await main.locator('button[data-an-la="add service:trade-up"]').click();
      submit = await prepareEcoRenueva(dialog);
    } else {
      await openMxService(page, 'Galaxy Canje');
      submit = dialog.getByRole('button', { name: 'Continuar', exact: true });
      await prepareGalaxyCanje(dialog, submit);
    }
    await test.step('Apply the offer once on the original programme cart line', async () => {
      await expect(page).toHaveURL(config.cartUrl.href);
      const [response] = await Promise.all([
        page.waitForResponse(r => target(r.request()), { timeout: 30000 }),
        submit.click(),
      ]);
      await info.attach('MX EPP trade service acknowledgement', {
        body: JSON.stringify({ status: response.status() }), contentType: 'application/json',
      });
      await expect(dialog).toBeHidden({ timeout: 30000 });
      if (!response.ok()) {
        await info.attach('MX EPP trade rejected on cart', {
          body: await main.screenshot({ mask: [main.locator('input, iframe')], animations: 'disabled' }),
          contentType: 'image/png',
        });
        throw Error('MX EPP trade rejected with HTTP ' + response.status());
      }
      await expect(remove).toBeVisible({ timeout: 30000 });
    });
    const proof = contract.verifyLinkedService(before, await scope.readCart(), config.sku, id);
    await expect(page).toHaveURL(config.cartUrl.href);
    await expect(main.getByText(config.sku, { exact: true })).toBeVisible();
    await expect(remove).toBeVisible();
    await expect(remove).toBeEnabled();
    await info.attach('MX EPP applied service removal control after reload', {
      body: await remove.screenshot({ animations: 'disabled' }), contentType: 'image/png',
    });
    evidence.recordBusinessEvidence(info, { market: 'MX', suite: 'DST', store: 'EPP',
      zephyrId: id, ...proof, removeControlVisible: true });
  });
}
