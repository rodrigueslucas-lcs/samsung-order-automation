import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-25043 @dst @mx @epp @p2 - Validate switching between delivery modes or saved/new address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, { id: 'SAM-25043', market: 'MX', store: 'EPP', kind: 'address-roundtrip' });
});

