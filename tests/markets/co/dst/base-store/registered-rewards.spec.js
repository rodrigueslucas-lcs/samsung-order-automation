import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24885 @dst @co @base-store @p2 - Verify rewards as a rewards user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24885", "market": "CO", "store": "BASE_STORE", "kind": "registered-rewards"});
});
