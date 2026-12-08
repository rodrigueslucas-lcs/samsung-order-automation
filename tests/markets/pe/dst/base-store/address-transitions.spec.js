import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-25093 @dst @pe @base-store @p2 - Validate switching between delivery modes or saved/new address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, { id: 'SAM-25093', market: 'PE', store: 'BASE_STORE', kind: 'address-roundtrip' });
});

