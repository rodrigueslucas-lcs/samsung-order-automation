import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-25074 @dst @pe @base-store @p1 - SC+ on cart page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25074", "market": "PE", "store": "BASE_STORE", "kind": "services"});
});

test("SAM-25075 @dst @pe @base-store @p1 - Verfiy Trade-in on cart page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25075", "market": "PE", "store": "BASE_STORE", "kind": "services"});
});
