import { expect } from '@playwright/test';
import mx from '../../utils/mxConfig';
import auth from '../../utils/mxAuthState';
import { runBaseProfile, chooseProfileOption } from '../smb/dstBaseProfile';

export async function fillMxAddress(page, dialog) {
  await dialog.locator('input[formcontrolname="phone"]').fill('5512345678');
  await dialog.locator('input[formcontrolname="postalCode"]').fill('01000');
  await expect(dialog.locator('input[formcontrolname="district"]')).toHaveValue(/\S/, { timeout:30000 });
  await expect(dialog.locator('input[formcontrolname="region"]')).toHaveValue(/\S/);
  await chooseProfileOption(page, dialog, 'ward', /^San\s+[ÁA]ngel$/i);
}

export async function runMxProfile(page, info) {
  return runBaseProfile(page, info, mx.getMxConfig(), auth, auth.AUTH_SLOT, fillMxAddress);
}
