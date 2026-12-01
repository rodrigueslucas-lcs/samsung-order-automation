import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-25023 @dst @mx @epp @p2 - Increase/decrease/delete the quantity', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, { id: 'SAM-25023', market: 'MX', store: 'EPP', kind: 'quantity' });
});
