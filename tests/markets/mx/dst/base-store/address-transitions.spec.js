import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-25000 @dst @mx @base-store @p1 - Validate switching between delivery modes or saved/new address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, { id: 'SAM-25000', market: 'MX', store: 'BASE_STORE', kind: 'address-roundtrip' });
});

