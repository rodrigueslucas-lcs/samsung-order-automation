import { expect } from '@playwright/test';
import ProfilePage from '../../pages/ProfilePage';
import { runEppProfile } from './dstEppProfile';
import { writeDialog } from './dstBaseProfile';

// MX and CO share the same address dialog and profile cards. Keep the
// locality fields and optional storefront preparation in the market adapter.
export async function runEppProfileDialog(browser, info, contract, fillAddress, preparePage) {
  class EppProfileDialog extends ProfilePage {
    async openAddressManagement() {
      if (preparePage) await preparePage(this.page);
      await expect(this.page).toHaveURL(contract.root + 'mypage/profile-setting');
      const profile = this.page.locator('app-address-profile:visible');
      this.add = profile.locator('button[data-an-la="address:add"]:visible');
      this.cards = profile.locator('app-address-cards:visible');
      await expect(this.add).toBeVisible({ timeout: 60000 });
      await this.page.route(/\/addresses(?:\/|[?]|$)/, route => {
        const request = route.request();
        if (['GET', 'HEAD', 'OPTIONS', 'DELETE'].includes(request.method())) return route.fallback();
        let body;
        try { body = request.postDataJSON(); } catch { return route.abort('blockedbyclient'); }
        if (!contract.matchesWrite(request.method(), this.addressApiUrl, request.url(), body, this.pending)) {
          return route.abort('blockedbyclient');
        }
        return route.fallback();
      });
    }

    async saveAddress(item, previous) {
      try {
        await writeDialog(this.page, item, previous, fillAddress, async () => { this.pending = item; });
      } finally {
        this.pending = null;
      }
      const card = this.cards.locator('li.address__card:visible').filter({ hasText: item.street });
      const more = this.cards.locator('button[data-an-la="address:view more"]:visible');
      await expect(card.or(more).first()).toBeVisible({ timeout: 30000 });
      if (!await card.isVisible() && await more.isVisible()) await more.click();
      await expect(card).toBeVisible({ timeout: 30000 });
      this.saved = { card, item };
    }

    async createQaAddress(item) {
      await this.add.click();
      await this.saveAddress(item, null);
    }

    async editQaAddress(marker, updated) {
      if (this.saved?.item.street !== marker) throw Error(contract.entry.market + '_EPP_PROFILE_EDIT_MARKER_MISMATCH');
      await this.saved.card.locator('button[data-an-la="address:edit"]').click();
      await this.saveAddress(updated, this.saved.item);
    }

    async deleteQaAddress(marker) {
      if (this.saved?.item.street !== marker) throw Error(contract.entry.market + '_EPP_PROFILE_DELETE_MARKER_MISMATCH');
      await this.saved.card.locator('button[data-an-la="address:delete"]').click();
      const confirm = this.page.getByRole('dialog').locator('button[data-an-la="delete address:delete"]:visible');
      await expect(confirm).toBeEnabled();
      await confirm.click();
      await expect(this.saved.card).toHaveCount(0, { timeout: 30000 });
    }
  }

  await runEppProfile(browser, info, contract, EppProfileDialog, {}, '1000', '1001');
}
