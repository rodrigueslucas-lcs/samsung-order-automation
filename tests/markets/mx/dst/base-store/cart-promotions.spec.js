import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24976 @dst @mx @base-store @p2 - voucher cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24976", "market": "MX", "store": "BASE_STORE", "kind": "cart-promotion"});
});

test('SAM-24977 @dst @mx @base-store @p2 - bogo cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24977", "market": "MX", "store": "BASE_STORE", "kind": "cart-promotion"});
});
