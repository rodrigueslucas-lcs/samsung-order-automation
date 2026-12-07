import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24887 @dst @co @base-store @p2 - voucher cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24887", "market": "CO", "store": "BASE_STORE", "kind": "cart-promotion"});
});

test('SAM-24888 @dst @co @base-store @p2 - bogo cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24888", "market": "CO", "store": "BASE_STORE", "kind": "cart-promotion"});
});
