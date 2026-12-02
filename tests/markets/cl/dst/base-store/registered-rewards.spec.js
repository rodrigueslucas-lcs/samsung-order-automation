import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24794 @dst @cl @base-store @p1 - Verify rewards as a rewards user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24794", "market": "CL", "store": "BASE_STORE", "kind": "registered-rewards"});
});
