import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24848 @dst @cl @epp @p2 - SC+ on cart page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24848", "market": "CL", "store": "EPP", "kind": "services"});
});
