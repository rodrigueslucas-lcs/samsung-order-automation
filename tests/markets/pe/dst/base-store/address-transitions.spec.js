import { test } from '@playwright/test';
import { verifyPeAddressSwitch } from '../../../../../flows/pe/dstAddressSwitch';

test("SAM-25093 @dst @pe @base-store @p2 - Validate switching between delivery modes or saved/new address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await verifyPeAddressSwitch(browser, info);
});

