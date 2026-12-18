import { expect } from '@playwright/test';
import ProfilePage from '../../pages/ProfilePage';
import { runEppProfile } from '../smb/dstEppProfile';
import contract from '../../utils/peDstEppProfile.cjs';
import address from '../../fixtures/pe/address.json';

class VipProfile extends ProfilePage {
  async openAddressManagement() {
    // ProfilePage normally navigates to Base Store. Stay inside VIP for every write.
    await expect(this.page).toHaveURL(contract.root + 'mypage/profile-setting');
    await expect(this.page.getByRole('heading', { name: /Configuraci[oó]n de Perfil/i })).toBeVisible({ timeout: 60000 });
    await expect(this.page.getByRole('heading', { name: 'Direcciones' })).toBeVisible({ timeout: 30000 });
  }
}

export async function runPeEppProfile(browser, info) {
  await runEppProfile(browser, info, contract, VipProfile, address, '297', '298');
}
