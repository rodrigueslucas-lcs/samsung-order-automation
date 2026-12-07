import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24932 @dst @co @epp @p2 - Increase decrease and native deletion', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24932", "market": "CO", "store": "EPP", "kind": "complete-quantity"});
});
