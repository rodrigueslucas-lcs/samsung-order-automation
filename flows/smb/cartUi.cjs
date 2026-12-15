const {expect}=require('@playwright/test');
const presentation=require('./cartPresentation');

async function cartInformationIcons(page, entry = {}) {
  if (entry.market === 'CL' && ['BASE_STORE','EPP'].includes(entry.store)) {
    // SAM-24791/24841 native evidence: the summary uses a focusable tooltip with a
    // decorative inline SVG. A service-specific accessible image is absent.
    const summary = page.getByRole('main').locator('.cart-totals__wrapper');
    const triggers = summary.locator('.summary-rewards-benefit app-tooltip .delivery-info-tooltip');
    await expect(triggers.first(), 'Native CL summary information trigger').toBeVisible();
    let count = 0;
    for (const trigger of await triggers.all()) {
      await expect(trigger).toHaveAttribute('tabindex', '0');
      const icon = trigger.locator('mat-icon[data-mat-icon-name="icon-info"]');
      await expect(icon, 'Native CL information icon').toBeVisible();
      const svg = icon.locator('svg');
      await expect(svg, 'Information SVG must actually render').toBeVisible();
      await expect.poll(() => svg.evaluate(element => {
        const bounds = element.getBoundingClientRect();
        return bounds.width > 0 && bounds.height > 0 && element.querySelectorAll('path,circle').length > 0;
      })).toBe(true);
      count++;
    }
    expect(count, 'CL cart information icons remain mandatory').toBeGreaterThan(0);
    return count;
  }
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
