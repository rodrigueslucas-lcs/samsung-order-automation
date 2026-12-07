import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24950 @dst @co @epp @p2 - Invalid address field shows its native error', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24950", "market": "CO", "store": "EPP", "kind": "invalid-address"});
});
