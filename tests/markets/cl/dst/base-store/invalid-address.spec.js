import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24820 @dst @cl @base-store @p2 - Invalid address field shows its native error', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24820", "market": "CL", "store": "BASE_STORE", "kind": "invalid-address"});
});
