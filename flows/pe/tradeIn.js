import { expect, test } from '@playwright/test';
import CartPage from '../../pages/CartPage';
import addressContracts from '../../utils/dstAddressContracts.cjs';
import peCare from './cartCare.cjs';
import { addConfiguredProductToPeCart } from './storefrontCheckout';

export async function verifyPeTradeIn(page, cfg) {
  const cartPage = new CartPage(page, { cartUrl: cfg.cartUrl.href });
  const reads = addressContracts.watchAddressReads(page, cfg, {market:'PE', store:'BASE_STORE'});
  const currentEntries = async () => {
    const {entries} = await reads.read('cart');
    if (!Array.isArray(entries)) throw Error('PE_TRADE_IN_CART_READ_REQUIRED');
    return entries;
  };
  let added = false;
  let care;
  let journeyError;
  try {
    await test.step('Confirm the registered QA cart is empty before adding a phone', async () => {
      await cartPage.openCart();
      if ((await currentEntries()).length) throw Error('BLOCKED: PE_TRADE_IN_EXISTING_CART_PRESERVED');
    });
    const cart = await addConfiguredProductToPeCart(page, cfg);
    added = true;
    // Zephyr 3300683 explicitly asks for the delete icon after adding SC+.
    care = await test.step('Add SC+ and verify its linked plan and remove icon after reload', () =>
      peCare.addPeCare(page, cfg));
    await test.step('Complete Plan Canje Galaxy for the same phone once', async () => {
      await cart.openTradeInJourney();
      await cart.completeTradeInJourney(cfg.environment === 'S1'
        ? {modelName:'GALAXY S24 ULTRA 5G', capacity:'Otros', valuation:'S/ 2,200.00'}
        : {});
    });
    await test.step('Verify the applied device and valuation, cart discount and SC+ removal control', async () => {
      await cart.validateTradeInAdded();
      await cart.validateTradeInSummaryAmount();
      const remove = page.getByRole('main').getByRole('button', { name:'Remove Servicios Adicionales', exact:true });
      await expect(remove).toBeEnabled();
      await expect(remove.locator('mat-icon[svgicon="icon-regular-action-remove"]')).toBeVisible();
    });
    return {care, tradeIn:cart.tradeInFixture, applied:true, summaryValidated:true};
  } catch (error) {
    journeyError = error;
    throw error;
  } finally {
    try {
      if (added) await test.step('Restore only the initially empty QA cart', async () => {
        await page.goto(cfg.cartUrl.href, {waitUntil:'domcontentloaded'});
        const main = page.getByRole('main');
        await expect(main.getByText(cfg.sku,{exact:true})).toBeVisible({timeout:30000});
        const entries = await currentEntries();
        if (entries.length > 2 || entries.filter(row=>!row.isServiceEntry).length !== 1 ||
          entries.some(row => row.quantity !== 1 || row.giveAway ||
          (row.isServiceEntry ? !care || row.product?.code !== care.planSku : row.product?.code !== cfg.sku))) {
          throw Error('PE_TRADE_IN_UNEXPECTED_CART_PRESERVED');
        }
        // The highest-index entry can be SC+, which cannot be deleted as a
        // standalone product. Remove its sole parent through the native UI.
        await main.getByRole('button',{name:'Remove',exact:true}).click({timeout:30000});
        const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
        await dialog.getByRole('button',{name:/^S[ií]$/i}).click({timeout:15000});
        await expect(main.getByText(/carrito.*vac[ií]o|no hay productos|cart.*empty/i).first()).toBeVisible({timeout:30000});
        if ((await currentEntries()).length) throw Error('PE_TRADE_IN_CART_NOT_EMPTY_AFTER_REMOVAL');
      });
    } catch (cleanupError) {
      if (!journeyError) throw cleanupError;
      throw new AggregateError([journeyError, cleanupError], 'PE Trade-in failed and cleanup was not confirmed. Inspect the cart before retrying.');
    } finally {
      reads.stop();
    }
  }
}
