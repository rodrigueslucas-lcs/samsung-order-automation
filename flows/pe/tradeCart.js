import { expect, test } from '@playwright/test';
import CartPage from '../../pages/CartPage';
import addressContracts from '../../utils/dstAddressContracts.cjs';
import { addConfiguredProductToPeCart } from './storefrontCheckout';

export async function withPeTradeCart(page, cfg, run) {
  const cartPage = new CartPage(page, { cartUrl: cfg.cartUrl.href });
  const reads = addressContracts.watchAddressReads(page, cfg, {market:'PE', store:'BASE_STORE'});
  const currentEntries = async () => {
    const {entries} = await reads.read('cart');
    if (!Array.isArray(entries)) throw Error('PE_TRADE_CART_READ_REQUIRED');
    return entries;
  };
  let added = false;
  let linkedServiceSku;
  let journeyError;
  try {
    await test.step('Confirm the QA cart is empty before adding a product', async () => {
      await cartPage.openCart();
      if ((await currentEntries()).length) throw Error('BLOCKED: PE_TRADE_EXISTING_CART_PRESERVED');
    });
    const cart = await addConfiguredProductToPeCart(page, cfg);
    added = true;
    return await run({cart, readCart: () => reads.read('cart'), registerService(sku) { linkedServiceSku = sku; }});
  } catch (error) {
    journeyError = error;
    // The automatic failure screenshot runs after cleanup and shows an empty cart.
    if (added && cfg.environment === 'S2' && !page.isClosed()) {
      try {
        const dialog = page.getByRole('dialog').filter({ visible: true });
        const target = await dialog.count() === 1 ? dialog : page.getByRole('main');
        const body = await target.screenshot({ timeout: 4000, animations: 'disabled' });
        await test.info().attach('PE Trade failure before cleanup', { body, contentType: 'image/png' });
      } catch {
        test.info().annotations.push({ type: 'evidence', description: 'PE Trade screenshot unavailable before cleanup' });
      }
    }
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
          (row.isServiceEntry ? !linkedServiceSku || row.product?.code !== linkedServiceSku : row.product?.code !== cfg.sku))) {
          throw Error('PE_TRADE_UNEXPECTED_CART_PRESERVED');
        }
        // The highest-index entry can be SC+, which cannot be deleted as a
        // standalone product. Remove its sole parent through the native UI.
        await main.getByRole('button',{name:'Remove',exact:true}).click({timeout:30000});
        const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
        const entry = entries.find(row => !row.isServiceEntry);
        const endpoint = reads.scope.api + 'carts/current/entries/' + entry.entryNumber;
        const [removed] = await Promise.all([
          page.waitForResponse(response => response.request().method()==='DELETE' &&
            response.url().split('?')[0] === endpoint, {timeout:60000}),
          dialog.getByRole('button',{name:/^S[ií]$/i}).click({timeout:15000})
        ]);
        if (!removed.ok() || await removed.finished()) throw Error('PE_TRADE_REMOVAL_NOT_ACKNOWLEDGED');
        await expect(main.getByText(/carrito.*vac[ií]o|no hay productos|cart.*empty/i).first()).toBeVisible({timeout:45000});
        if ((await currentEntries()).length) throw Error('PE_TRADE_CART_NOT_EMPTY_AFTER_REMOVAL');
      });
    } catch (cleanupError) {
      if (!journeyError) throw cleanupError;
      throw new AggregateError([journeyError, cleanupError], 'PE cart journey failed and cleanup was not confirmed. Inspect the cart before retrying.');
    } finally {
      reads.stop();
    }
  }
}
