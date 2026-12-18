import { expect, test } from '@playwright/test';
import care from '../smb/cartServices.cjs';
import reads from '../../utils/dstAddressContracts.cjs';
import contract from '../../utils/coDstEppCart.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function verifyCoEppCare(page, config, info, before, readCart) {
  const entry = { market:'CO', store:'EPP', id:'SAM-24938' };
  const { api } = reads.addressScope(config, entry);
  const service = care.coProgrammeCare(config, info);
  const [phone] = before.entries;
  if (!Number.isInteger(phone.entryNumber) || phone.selectedAddedServices?.length || before.externalServiceEntries?.length) {
    throw Error('CO_EPP_CARE_SINGLE_UNCOVERED_DEVICE_REQUIRED');
  }
  const { quote, confirm, dialog } = await test.step('Verify the approved Care+ plan, quote and consent', () => service.open(page));
  await test.step('Confirm the service once for the selected product', async () => {
    const [response] = await Promise.all([
      page.waitForResponse(r => {
        const url = new URL(r.url());
        const path = url.origin + url.pathname;
        if (r.request().method() !== 'POST' || !path.startsWith(api)) return false;
        const match = /^carts\/([^/]+)\/entries\/(\d+)\/services$/.exec(path.slice(api.length));
        return Boolean(match && contract.matchesService(match[1], match[2], before, phone));
      }, { timeout:60000 }),
      confirm.click(),
    ]);
    if (!response.ok() || await response.finished()) throw Error('CO_EPP_CARE_WRITE_NOT_CONFIRMED_NO_RETRY');
    await expect(dialog).toBeHidden();
  });
  await test.step('Reload the programme cart and verify the linked plan, total and delete control', async () => {
    const after = await readCart();
    if (after.code !== before.code) throw Error('CO_EPP_CARE_CART_CHANGED');
    const proof = service.verify(before, after, quote);
    const remove = care.coCareRemoveControl(page);
    await expect(remove).toHaveCount(1);
    await expect(remove).toBeVisible();
    await expect(remove).toBeEnabled();
    await info.attach('CO EPP Care+ removal control', {
      body:await remove.screenshot({ animations:'disabled' }), contentType:'image/png',
    });
    evidence.recordBusinessEvidence(info, { market:'CO', store:'EPP', suite:'DST', zephyrId:entry.id,
      serviceCartProof:{ ...proof, persisted:true, removeControlVisible:true } });
  });
}
