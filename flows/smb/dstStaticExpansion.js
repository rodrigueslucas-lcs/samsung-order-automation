import { expect } from '@playwright/test';
import presentation from './cartPresentation';
import business from '../../utils/eppBusinessAssertions.cjs';
import screenshotSafety from './dstPilotSafety';
import { withDstRegistered } from './dstQuickWins';
import { withDstEpp } from './dstEppContext';
import catalog from '../../governance/dst-static-expansion.json';
import { runCatalogCase } from './dstCatalog';
import { runSummaryCase } from './dstSummaryScenarios';
import { runMxEppQuantity } from './dstQuantity';
import { runPeAddressCase } from './dstPeAddresses';
import { runClAddressCase } from './dstClAddresses';
import { runServiceCase } from './dstServices';
import { runCoAddressCase } from './dstCoAddresses';
import { runRegisteredRewards } from './dstRewards';
import { runMxAddressPrefix } from './dstMxAddresses';
import { runCartPromotionCase } from './dstCartPromotions';
import { withDstGuestCart } from './dstGuestCart';
import { runCompleteQuantity } from './dstCartQuantity';
import { runInvalidAddressCase } from './dstAddressNegative';
import addressContracts from '../../utils/dstAddressContracts.cjs';
import { runDstAddressJourney } from './dstAddressJourney';
import { runDstSaveAddresses } from './dstSaveAddresses';

export async function cartInformationIcons(page, entry = {}) {
  if (entry.market === 'CO' && entry.store === 'EPP') {
    // Captured native CO programme layout: installment/delivery information
    // uses decorative images beside explanatory text, not service tooltips.
    const offers = page.getByRole('main').locator('.offers-wrapper');
    await expect(offers.first(), 'Native CO programme information rows').toBeVisible();
    let count = 0;
    for (const offer of await offers.all()) {
      const icon = offer.locator('img.offers-icon');
      await expect(icon).toBeVisible();
      await expect.poll(() => icon.evaluate(img => img.complete && img.naturalWidth > 0), { message: 'Information icon image must actually load' }).toBe(true);
      expect((await offer.innerText()).trim()).toMatch(/compra|cuotas|env[ií]o|entrega|TyC/i);
      count++;
    }
    expect(count, 'Rendered information icons remain mandatory').toBeGreaterThan(0);
    return count;
  }
  const icons = page.getByRole('main').getByRole('img', { name: 'service-item-title-tooltip', exact: true });
  await expect(icons.first(), 'Official cart information icons').toBeVisible();
  return icons.count();
}

export async function cartUi(page, cart, entry) {
  const target = new URL(cart.cartUrl);
  await expect(page).toHaveURL(url => url.origin === target.origin && url.pathname === target.pathname);
  await cart.validateProductInCart();
  const item = await presentation.findCartItemBySku(page, cart.sku);
  const name = item.getByRole('heading').first();
  await expect(name, 'Official cart product name').toBeVisible();
  expect((await name.innerText()).trim().length).toBeGreaterThan(0);
  await presentation.validateCartItemPresentation(page, { sku: cart.sku, currencyPattern: cart.currencyPattern });
  const image = item.locator('img:visible').first();
  await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0), { message: 'Product thumbnail must actually load' }).toBe(true);
  const services = await presentation.inspectAvailableServices(page);
  await expect(cart.orderSummaryTitle, 'Official order summary').toBeVisible();
  await expect(cart.totalTitle, 'Official summary total').toBeVisible();
  const infoIcons = await cartInformationIcons(page, entry);
  const footer = page.getByRole('contentinfo');
  await footer.scrollIntoViewIfNeeded();
  await expect(footer).toBeVisible();
  expect(await footer.getByRole('link').filter({ visible: true }).count(), 'Footer must contain rendered navigation').toBeGreaterThan(0);
  return { services, infoIcons, clauses: 7 };
}

export const accountOptions = [
  /My page|Mi p[aá]gina|My Account|Mi cuenta/i,
  /My Products|Mis productos/i,
  /My Rewards|Mis recompensas|Mis Rewards/i,
  /My Orders|Mis pedidos|Mis [oó]rdenes/i,
  /Wishlist|Wish List|Lista de deseos/i,
  /My sub(?:s)?criptions|Mis suscripciones/i,
  /Services|Servicios/i,
  /Logout|Cerrar Sesi[oó]n/i,
];

export async function accountMenu(page) {
  const profile = page.getByRole('button', { name: 'My Profile', exact: true });
  await page.mouse.move(0, 0);
  await profile.hover();
  const menu = page.locator('[role="menu"].profile-menu:not(.mat-menu-panel-exit-animation):not(.mat-menu-panel-animating)').filter({ visible: true }).last();
  await expect(menu).toBeVisible();
  for (const option of accountOptions) await expect(menu.getByText(option).first(), `Official account option ${option}`).toBeVisible();
}

export async function runDstStaticCase(browser, info, entry) {
  const reviewed = catalog.cases.find(item => ['id','market','store','kind'].every(key => item[key] === entry[key]));
  if (!reviewed) throw new Error('DST_UNREGISTERED_STATIC_SCENARIO');
  if (reviewed.writesProfile === true) addressContracts.requireProfileWrite();
  const run = async ({ page, config, addCart, readback }) => {
    const screenshot = page.screenshot.bind(page);
    page.screenshot = options => screenshot(screenshotSafety.pilotScreenshotOptions(options, info));
    if (['address-roundtrip','save-addresses'].includes(reviewed.kind)) {
      const reads = addressContracts.watchAddressReads(page, config, reviewed);
      try { return await (reviewed.kind === 'save-addresses' ? runDstSaveAddresses : runDstAddressJourney)(page, config, reviewed, reads, addCart); }
      finally { reads.stop(); }
    }
    if (entry.kind === 'account-menu') return accountMenu(page);
    if (['facets','pdp-add'].includes(entry.kind)) return runCatalogCase(page, config, entry);
    const cart = await addCart();
    if (entry.kind === 'invalid-address') return runInvalidAddressCase(page, cart, config, reviewed);
    if (entry.kind === 'complete-quantity') return runCompleteQuantity(page, cart, config, reviewed);
    if (entry.kind === 'cart-promotion') return runCartPromotionCase(page, cart, config, reviewed);
    if (entry.kind === 'pe-address') return runPeAddressCase(page, cart, config, catalog.cases.find(row => row.id === entry.id));
    if (entry.kind === 'cl-address') return runClAddressCase(page, cart, config, catalog.cases.find(row => row.id === entry.id));
    if (entry.kind === 'services') return runServiceCase(page, cart, config, catalog.cases.find(row => row.id === entry.id));
    if (entry.kind === 'co-address') return runCoAddressCase(page, cart, config, catalog.cases.find(row => row.id === entry.id));
    if (entry.kind === 'registered-rewards') return runRegisteredRewards(page, cart, config, entry, info);
    if (entry.kind === 'mx-address') return runMxAddressPrefix(page, cart, config, catalog.cases.find(row => row.id === entry.id));
    if (entry.kind === 'quantity') return runMxEppQuantity(page, cart, entry);
    if (entry.kind === 'cart-ui') return cartUi(page, cart, entry);
    if (entry.kind === 'back-to-top') return business.proveTooltipAboveBackToTop(page);
    if (['cart-summary','checkout-summary','checkout-cta','contact','promotion','sticky'].includes(entry.kind)) return runSummaryCase(page, cart, config, entry, readback);
    throw new Error(`DST_UNKNOWN_STATIC_SCENARIO: ${entry.kind}`);
  };
  if (reviewed.guestCart === true) return withDstGuestCart(browser, info, entry.market, entry.id, run);
  return entry.store === 'EPP'
    ? withDstEpp(browser, info, entry.market, entry.id, run, { preservePromotionalCart: reviewed.kind === 'cart-promotion' && reviewed.action === 'bogo' })
    : withDstRegistered(browser, info, entry.market, entry.id, run, { mobile: entry.kind === 'sticky', allowClPreorder: reviewed.allowClPreorder === true });
}
