import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-25123 @dst @pe @epp @p2 - vat cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-25123", "market": "PE", "store": "EPP", "kind": "cart-promotion"});
});

test('SAM-25117 @dst @pe @epp @p2 - bogo cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-25117", "market": "PE", "store": "EPP", "kind": "cart-promotion"});
});
