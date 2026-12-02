import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24974 @dst @mx @base-store @p2 - Verify rewards as a rewards user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24974", "market": "MX", "store": "BASE_STORE", "kind": "registered-rewards"});
});
