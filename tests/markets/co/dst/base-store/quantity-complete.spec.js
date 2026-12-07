import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24883 @dst @co @base-store @p1 - Increase decrease and native deletion', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24883", "market": "CO", "store": "BASE_STORE", "kind": "complete-quantity"});
});
