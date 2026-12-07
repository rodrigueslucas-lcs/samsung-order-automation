import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-25063 @dst @pe @base-store @p2 - Increase decrease and native deletion', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-25063", "market": "PE", "store": "BASE_STORE", "kind": "complete-quantity"});
});
