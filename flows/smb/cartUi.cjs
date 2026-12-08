const {expect}=require('@playwright/test');
const presentation=require('./cartPresentation');

async function cartInformationIcons(page, entry = {}) {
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

async function cartUi(page, cart, entry) {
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

module.exports={cartUi,cartInformationIcons};
