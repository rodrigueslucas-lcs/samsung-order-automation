import { expect } from '@playwright/test';
import co from '../../config/markets/co';
import auth from '../../utils/coAuthState';
import reminder from './notificationReminder.cjs';
import { runBaseProfile, chooseProfileOption } from '../smb/dstBaseProfile';

export async function fillCoAddress(page, dialog) {
  const values = { phone:'3001234567', vatNumber:'AB1234567', apartment:'607',
    recipientName:'Cliente Prueba', recipientNumber:'3001234567' };
  await chooseProfileOption(page, dialog, 'identificationType', /^Pasaporte$/i);
  for (const [key, value] of Object.entries(values)) {
    const field = dialog.locator('input[formcontrolname="' + key + '"]');
    await field.fill(value);
    await expect(field).toHaveValue(value);
  }
  await chooseProfileOption(page, dialog, 'regionIso', /^Bogot[aá],?\s*D\.?\s*C\.?$/i);
  await chooseProfileOption(page, dialog, 'townCity', /^Bogot[aá],?\s*D\.?\s*C\.?$/i);
}

export async function runCoProfile(page, info) {
  await reminder.installCoNotificationReminder(page);
  return runBaseProfile(page, info, co.getCoQstConfig(), auth.getCoAuthState(), auth.CO_AUTH_SLOT, fillCoAddress);
}
