import { expect } from '@playwright/test';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import debit from '../../utils/coDebit.cjs';

// UPP exposes one combined card panel. Cuotas mensuales remains visible
// for debit. Require the provider's own classification for this placement.
export default class CoDebitPayment extends MarketPaymentPage {
  async fillCardData(card) {
    this.quote = this.page.waitForResponse(async response => {
      const url = new URL(response.url());
      if (url.origin !== 'https://api.mercadopago.com' ||
          !url.pathname.endsWith('/payment_methods/installments') ||
          response.request().method() !== 'GET' || response.status() !== 200) return false;
      return debit.debitQuote(url.href, await response.json());
    }, { timeout: 60000 }).then(() => true, () => false);
    await super.fillCardData(card);
  }

  async selectInstallments() {
    if (!await this.quote) throw Error('CO_PAYMENT_NOT_PROVEN_DEBIT');
    const cuotas = this.page.getByRole('combobox', { name: /Cuotas mensuales/i });
    await expect(cuotas).toBeVisible();
    if (await cuotas.isEnabled()) await super.selectInstallments();
  }
}
