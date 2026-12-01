import { expect } from '@playwright/test';
import clCare from '../cl/careFlows.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';

export async function readClProgrammeServiceCart(page, config) {
  business.assertStoreRoute(config.cartUrl.href, config, /^cart\/?$/);
  const site = config.apiSite || config.program;
  if (!/^[a-z0-9_]+$/.test(site)) throw new Error('DST_CL_SERVICE_PROGRAMME_REQUIRED');
  const response = page.waitForResponse(r => {
    const u = new URL(r.url());
    return r.request().method() === 'GET' && u.origin === `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`
      && u.pathname === `/tokocommercewebservices/v2/${site}/users/current/carts/current`;
  }, { timeout: 60000 });
  await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const result = await response;
  if (!result.ok()) throw new Error('DST_CL_SERVICE_CART_READBACK_FAILED');
  return result.json(); // Local proof only: never attach customer/cart DTO.
}

export async function addClProgrammeCare(page, config, planSku) {
  if (config.market !== 'CL' || !/^[A-Za-z0-9_-]+$/.test(planSku || '')) throw new Error('DST_APPROVED_CL_CARE_PLAN_REQUIRED');
  const before = await readClProgrammeServiceCart(page, config);
  const product = before.entries?.find(row => row.product?.code === config.sku && !row.isServiceEntry);
  if (product?.quantity !== 1 || product.selectedAddedServices?.length || before.entries?.some(row => row.isServiceEntry)) throw new Error('DST_CL_CARE_CLEAN_SOURCE_CART_REQUIRED');
  const site = config.apiSite || config.program;
  const origin = `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`;
  const available = page.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).origin === origin
    && new URL(r.url()).pathname === `/tokocommercewebservices/v2/${site}/servicesv2/externalService/${config.sku}`, { timeout: 60000 });
  const [offers] = await Promise.all([available, page.getByRole('main').locator('button[data-an-la="add service:samsung care"]').press('Enter')]);
  if (!offers.ok() || await offers.finished()) throw new Error('DST_CL_CARE_OFFERS_UNAVAILABLE');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Servicios Adicionales', exact: true })).toBeVisible();
  const plan = dialog.locator('mat-radio-button').filter({ hasText: planSku });
  await expect(plan).toHaveCount(1); await plan.click();
  await expect(plan.locator('input[type="radio"]')).toBeChecked();
  const add = dialog.getByRole('button', { name: 'Agregar al carro', exact: true });
  const terms = dialog.getByRole('checkbox', { name: /He leído y acepto/ });
  await expect(terms).not.toBeChecked(); await expect(add).toBeDisabled();
  await terms.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
  await expect(terms).toBeChecked(); await expect(add).toBeEnabled();
  const mutation = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).origin === origin
    && new URL(r.url()).pathname.startsWith(`/tokocommercewebservices/v2/${site}/users/current/carts/`)
    && /\/entries\/\d+\/services$/.test(new URL(r.url()).pathname), { timeout: 60000 });
  await add.click(); const result = await mutation;
  if (!result.ok() || await result.finished()) throw new Error('DST_CL_CARE_SAVE_FAILED: inspect cart; no retry.');
  await expect(dialog).toBeHidden();
  const remove = page.getByRole('button', { name: 'Eliminar Samsung Care+', exact: true });
  await expect(remove).toBeVisible();
  const after = await readClProgrammeServiceCart(page, config);
  const proof = clCare.clCareEvidence(after, { sku: config.sku, planSku });
  expect(proof.total).toBeCloseTo(before.totalPrice.value + proof.servicePrice, 2);
  await expect(remove).toBeVisible();
  return proof;
}

export async function runServiceCase(page, cart, config, entry) {
  if (entry.action === 'care' && entry.market === 'CL' && entry.store === 'EPP') {
    return addClProgrammeCare(page, config, config.scPlusPlanSku || process.env.CL_EPP_DST_CARE_PLAN_SKU);
  }
  if (entry.market === 'PE' && entry.action === 'care') {
    // Reuse the observed SC+ French Door plan and native terms gate. Do not
    // confuse the legacy Select AI cancellation-only journey with SC+ added.
    await cart.addFunctionalAdditionalService({ acceptTerms: true, submit: false });
    throw new Error('DST_OFFICIAL_GAP: native SC+ plan/terms/Add enablement proven; exact persisted plan/price linkage and dedicated delete-control contract still required. No service submit attempted.');
  }
  if (entry.market === 'PE' && entry.action === 'tradein') {
    await cart.openTradeInJourney();
    await cart.completeTradeInJourney(); // Existing PE model/capacity/valuation fixture.
    await cart.validateTradeInAdded();
    await cart.validateTradeInSummaryAmount();
    throw new Error('DST_OFFICIAL_GAP: native Trade-in fixture, applied message and valuation proven; dedicated delete icon and persisted service linkage remain unverified. No order/payment submitted.');
  }
  throw new Error('DST_SERVICE_SCOPE_NOT_REVIEWED');
}
