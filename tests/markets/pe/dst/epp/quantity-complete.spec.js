import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-25115 @dst @pe @epp @p2 - Increase decrease and native deletion', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-25115", "market": "PE", "store": "EPP", "kind": "complete-quantity"});
});
