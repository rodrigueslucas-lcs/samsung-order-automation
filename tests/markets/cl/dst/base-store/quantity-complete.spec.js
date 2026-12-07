import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24792 @dst @cl @base-store @p2 - Increase decrease and native deletion', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24792", "market": "CL", "store": "BASE_STORE", "kind": "complete-quantity"});
});
