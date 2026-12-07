import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-25042 @dst @mx @epp @p2 - Invalid address field shows its native error', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25042", "market": "MX", "store": "EPP", "kind": "invalid-address"});
});
