const { expect } = require('@playwright/test');
const { assertStoreRoute, chooseConfiguredPdpFromPlp } = require('./eppBusinessAssertions.cjs');

function listing(config, value) {
  if (!value) throw new Error(`BLOCKED: ${config.market} requires a configured PLP for the product selection step.`);
  const url = assertStoreRoute(value, config);
  const relative = url.pathname.slice(config.rootUrl.pathname.length);
  if (url.username || url.password || !relative || /^(?:p|cart|checkout|multistore|login)(?:\/|$)/i.test(relative)) {
    throw new Error('QST_PLP_ROUTE_REQUIRED');
  }
  return url;
}

async function chooseListedVariant(page, config) {
  const expected = listing(config, config.plpUrl);
  const actual = listing(config, page.url());
  if (actual.pathname.replace(/\/$/, '') !== expected.pathname.replace(/\/$/, '')) {
    throw new Error('QST_PLP_REDIRECT');
  }
  assertStoreRoute(config.pdpUrl, config, /^p\//);
  await expect(page.locator('a[href]').filter({ visible: true }).first()).toBeVisible();
  await chooseConfiguredPdpFromPlp(page, config);
  // The step says choose a variant. Re-selecting the listed variant is valid.
  // Only use the product's own option controls, never a carousel or an Add CTA.
  const selected = page.locator('main .product-variant button.bttn.selected:enabled, main .product-variant [role="radio"][aria-checked="true"]:not([aria-disabled="true"])')
    .filter({ visible: true }).first();
  await expect(selected).toBeVisible();
  const code = await selected.getAttribute('data-modelcode');
  if (code && code !== config.sku) throw new Error('QST_PDP_VARIANT_SKU_MISMATCH');
  const label = (await selected.innerText()).trim();
  if (!code && !label) throw new Error('QST_PDP_VARIANT_IDENTITY_MISSING');
  await selected.click();
  if (code) await expect(selected).toHaveAttribute('data-modelcode', config.sku);
  else await expect(selected).toHaveText(label);
  await expect(page.getByRole('main').getByText(config.sku, { exact: true }).first()).toBeVisible();
  const pdp = assertStoreRoute(page.url(), config, /^p\//);
  if (pdp.pathname !== config.pdpUrl.pathname) throw new Error('QST_PDP_VARIANT_ROUTE_MISMATCH');
  return pdp;
}

module.exports = { listing, chooseListedVariant };
