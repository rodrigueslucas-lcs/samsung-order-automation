import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';
import { verifyClGuestVoucher } from '../../../../../flows/cl/dstGuestPromotion';

test('SAM-24796 @dst @cl @base-store @p2 @guest - voucher cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await verifyClGuestVoucher(browser, info);
});

test('SAM-24797 @dst @cl @base-store @p1 - bogo cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24797", "market": "CL", "store": "BASE_STORE", "kind": "cart-promotion"});
});
