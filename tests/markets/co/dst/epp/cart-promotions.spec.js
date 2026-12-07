import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24934 @dst @co @epp @p2 - bogo cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24934", "market": "CO", "store": "EPP", "kind": "cart-promotion"});
});
