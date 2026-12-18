import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';
import { runPeEppCart } from '../../../../../flows/pe/dstEppCart';

test("SAM-25120 @dst @pe @epp @p2 - SC+ on cart page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runPeEppCart(browser, info, 'SAM-25120');
});

test("SAM-25119 @dst @pe @epp @p2 - Verfiy Trade-in on cart page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25119", "market": "PE", "store": "EPP", "kind": "services"});
});
