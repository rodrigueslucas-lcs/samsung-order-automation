import { expect } from '@playwright/test';
import ProfilePage from '../../pages/ProfilePage';
import { runEppProfile } from '../smb/dstEppProfile';
import contract from '../../utils/clDstEppProfile.cjs';

const route = contract.root + 'mypage/profile-setting';

class AlianzasProfile extends ProfilePage {
  async openAddressManagement() {
    // Never use the Base Store navigation fallback.
    await expect(this.page).toHaveURL(route);
    await expect(this.page.locator('button[data-an-la="address:add"]')).toBeVisible({ timeout: 30000 });
  }

  async saveClQaAddress(save, dialog) {
    const [response] = await Promise.all([
      this.page.waitForResponse(r => {
        const target = r.url().split('?')[0];
        return ['POST', 'PATCH', 'PUT'].includes(r.request().method()) &&
          (target === this.addressApiUrl || target.startsWith(this.addressApiUrl + '/'));
      }, { timeout: 30000 }),
      save.click(),
    ]);
    if (!response.ok() || await response.finished()) throw Error('CL_EPP_PROFILE_SAVE_UNCONFIRMED');
    await expect(dialog).toBeHidden({ timeout: 30000 });
  }
}

export async function runClEppProfile(browser, info) {
  await runEppProfile(browser, info, contract, AlianzasProfile, {
    phone: '987654321', rut: '12.345.678-5',
    region: 'Metropolitana de Santiago', commune: 'Alhué',
  }, '123', '124');
}
