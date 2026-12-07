import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-25078 @dst @pe @base-store @p2 - vat cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-25078", "market": "PE", "store": "BASE_STORE", "kind": "cart-promotion"});
});

test('SAM-25067 @dst @pe @base-store @p2 - voucher cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-25067", "market": "PE", "store": "BASE_STORE", "kind": "cart-promotion"});
});
