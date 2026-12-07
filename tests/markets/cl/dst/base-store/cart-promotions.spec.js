import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24796 @dst @cl @base-store @p2 - voucher cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24796", "market": "CL", "store": "BASE_STORE", "kind": "cart-promotion"});
});

test('SAM-24797 @dst @cl @base-store @p1 - bogo cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24797", "market": "CL", "store": "BASE_STORE", "kind": "cart-promotion"});
});
