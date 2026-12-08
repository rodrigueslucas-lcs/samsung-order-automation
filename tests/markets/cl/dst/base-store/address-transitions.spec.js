import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24819 @dst @cl @base-store @p1 - Validate switching between delivery modes or saved/new address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, { id: 'SAM-24819', market: 'CL', store: 'BASE_STORE', kind: 'address-roundtrip' });
});

