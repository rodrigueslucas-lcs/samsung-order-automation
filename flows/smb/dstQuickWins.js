import desktopViewport from '../../utils/desktopViewport.cjs';
import { expect, devices } from '@playwright/test';
import mxConfig from '../../utils/mxConfig';
import peConfig from '../../config/markets/pe';
import coConfig from '../../config/markets/co';
import clConfig from '../../config/markets/cl';
import mxAuth from '../../utils/mxAuthState';
import peAuth from '../../utils/peAuthState';
import coAuth from '../../utils/coAuthState';
import clAuth from '../../utils/clAuthState';
import pilot from '../../utils/dstPilot.cjs';
import evidence from '../../reporting/evidence/evidenceContext';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import CheckoutPage from '../../pages/CheckoutPage';
import { testData } from '../../utils/testData';
import { prepareMxQstCart } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import { addConfiguredProductToPeCart } from '../pe/storefrontCheckout';
import { addConfiguredProductToCoCart } from '../../tests/markets/co/qst/base-store/coQstFlows';
import { addConfiguredProductToClCart } from '../cl/qstFlows';
import { observeCart } from './dstQuickWinAssertions';
import coReminder from '../co/notificationReminder.cjs';

const markets = {
  MX: { config: mxConfig.getMxConfig, auth: () => mxAuth, add: prepareMxQstCart },
  PE: { config: peConfig.getPeQstConfig, auth: peAuth.getPeAuthState, add: addConfiguredProductToPeCart },
  CO: { config: coConfig.getCoQstConfig, auth: coAuth.getCoAuthState, add: addConfiguredProductToCoCart },
  CL: { config: clConfig.getClQstConfig, auth: clAuth.getClAuthState, add: addConfiguredProductToClCart },
};

// Independent context using the existing QST identity and recovery contract.
// This wrapper neither registers QST tests nor changes the QST fixtures.
export function dstContextOptions({ mobile = false } = {}) {
  return mobile
    ? { ...devices['Pixel 5'], viewport: { width: 390, height: 844 } }
    : desktopViewport.desktopOptions({ width: 1440, height: 1000 });
}

export async function validateDstRegisteredIdentity(page, auth, { mobile = false } = {}) {
  if (!mobile) return auth.validateAuthenticatedSession(page);
  // The existing identity contract uses the desktop profile/logout menu.
  // Keep the mobile UA/touch/context, exposing that menu only for bootstrap;
  // all scenario actions and sticky assertions run at the original viewport.
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 1440, height: 1000 });
  try { return await auth.validateAuthenticatedSession(page); }
  finally { await page.setViewportSize(viewport); }
}

export async function assertDstCommerceAvailable(config, { request = fetch } = {}) {
  const storefront = new URL(config.baseUrl);
  const market = storefront.pathname.split('/').filter(Boolean)[0];
  const host = { S1: 'stg.shop.samsung.com', S2: 'stg2.shop.samsung.com' }[config.environment];
  if (storefront.protocol !== 'https:' || storefront.hostname !== host || !['mx','pe','co','cl'].includes(market)) {
    throw new Error('DST_COMMERCE_PREFLIGHT_REQUIRES_STAGING');
  }
  // A public, read-only probe distinguishes the captured SAP maintenance page
  // from a rejected identity. 401/403 never prove session expiry here: the
  // existing browser identity check remains authoritative once API is up.
  const url = `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/${market}/users/current`;
  let response;
  try { response = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) }); }
  catch { throw Object.assign(new Error('DST_COMMERCE_PREFLIGHT_UNPROVEN: API reachability was not confirmed; no session refresh was requested.'), { code: 'DST_COMMERCE_PREFLIGHT_UNPROVEN' }); }
  if (response.status >= 500 && response.status <= 599) {
    const text = (await response.text()).slice(0, 65536);
    const maintenance = response.status === 503 && /<title[^>]*>\s*SAP Commerce Cloud - Maintenance\s*<\/title>/i.test(text);
    throw Object.assign(new Error(`DST_ENVIRONMENT_BLOCKED: ${config.environment} ${market.toUpperCase()} Commerce API HTTP ${response.status}${maintenance ? ' SAP Commerce Cloud - Maintenance' : ''}; identity is unproven, not expired; no login or refresh started.`), { code: 'DST_ENVIRONMENT_BLOCKED' });
  }
}

export async function withDstRegistered(browser, testInfo, market, id, run, options = {}) {
  if (options.allowClPreorder !== undefined && (typeof options.allowClPreorder !== 'boolean' || options.allowClPreorder && market !== 'CL')) throw new Error('DST_PREORDER_SCOPE_NOT_REVIEWED');
  const selected = markets[market];
  const config = selected.config();
  const url = new URL(config.baseUrl);
  if (!['stg.shop.samsung.com', 'stg2.shop.samsung.com'].includes(url.hostname) ||
      url.pathname.split('/').filter(Boolean)[0] !== market.toLowerCase()) {
    throw new Error('DST_QUICK_WINS_REQUIRE_CONFIGURED_BASE_STORE_STAGING');
  }
  await assertDstCommerceAvailable(config);
  const auth = selected.auth();
  if (!auth.hasAuthState()) throw new Error(`DST_AUTH_REQUIRED: ${market}; use the existing auth refresh mechanism.`);
  const context = await browser.newContext({ ...dstContextOptions(options), storageState: auth.requireAuthState() });
  const prohibited = [];
  await context.route('**/*', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (pilot.isFinancialSubmission(request.method(), request.url()) ||
        (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && /cronjobs?|backoffice/i.test(path))) {
      prohibited.push('financial-or-backoffice-write');
      return route.abort('blockedbyclient');
    }
    return route.fallback();
  });
  let observer;
  try {
    await auth.applyAuthSessionStorage(context, { guardFuturePages: false });
    const page = await context.newPage();
    if (market === 'CO') await coReminder.installCoNotificationReminder(page, { mobile: options.mobile === true });
    await validateDstRegisteredIdentity(page, auth, options);
    await page.keyboard.press('Escape');
    await page.mouse.move(0, 0);
    observer = observeCart(page, market, config.environment);
    evidence.recordBusinessEvidence(testInfo, {
      suite: 'DST', market, store: 'BASE_STORE', environment: config.environment,
      zephyrId: id, definitionSource: 'docs/dst/dst-official-scope.csv',
    });
    await run({ page, config, addCart: () => prepareDstCart(page, () => options.allowClPreorder === true && config.environment === 'S2'
      ? selected.add(page, config, { allowPreorder: true }) : selected.add(page, config), { market, mobile: options.mobile === true }), readback: observer });
    expect(prohibited, 'No financial/BackOffice write attempted').toEqual([]);
  } finally {
    observer?.stop();
    await context.close();
  }
}

async function fillAndAssert(field, value) {
  await expect(field).toBeVisible();
  await field.fill(value);
  await expect(field).toHaveValue(value);
}

export async function contact(page, market) {
  if (market === 'CO') await coReminder.installCoNotificationReminder(page);
  if (market === 'CL' && /CHECKOUT_STEP_DELIVERY/.test(page.url())) {
    // Captured CL registered checkout resumes Delivery with saved Contact.
    // Reopen through that step's native Edit, never the unrelated cart Edit.
    const saved = page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"]');
    const edit = saved.locator('a.actions__edit').filter({ hasText: /Editar/i, visible: true });
    await expect(edit).toHaveCount(1);
    await edit.click();
  }
  await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/, { timeout: 30000 });
  const field = name => page.getByRole('textbox', { name, exact: true }).filter({ visible: true });
  const email = field('email');
  // CO's dynamic Contact schema can arrive after the route already changes.
  // The captured response completed only 200 ms before the old 5 s deadline.
  // Wait for the actual native field; do not reload, skip Contact or renew auth.
  await expect(email).toBeVisible({ timeout: market === 'CO' ? 30000 : 5000 });
  await expect(email, 'Registered email must already be populated').toHaveValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  if (market === 'PE') {
    await expect(field('firstName'), 'Registered first name is prefilled').not.toHaveValue('');
    await expect(field('lastName'), 'Registered last name is prefilled').not.toHaveValue('');
    // Existing PO owns document-type selection, value readback, acknowledgement
    // and transition. Preserve the name/email snapshots before it fills fields.
    const names = await Promise.all(['firstName', 'lastName'].map(n => field(n).inputValue()));
    await new CheckoutPage(page).fillCustomerData({ ...testData.customer, firstName: names[0], lastName: names[1] });
    return;
  }
  for (const [name, value] of [['firstName', 'Cliente'], ['lastName', 'Prueba'], ['phone', market === 'MX' ? '5512345678' : market === 'CO' ? '3001234567' : '987654321']]) {
    await fillAndAssert(field(name), value);
  }
  if (market === 'MX') {
    await new MxCheckoutPage(page).fillRegisteredContact({ firstName: 'Cliente', lastName: 'Prueba', phone: '5512345678' });
  } else if (market === 'CL') {
    await fillAndAssert(field('vatNumber'), '12357399-4'); // Zephyr's explicit valid RUT.
    await page.getByRole('button', { name: /Continuar a despacho/i }).filter({ visible: true }).click();
  } else {
    // Native CO company controls/data already used by the current QST flow.
    const documentType = page.locator('mat-select[name="identificationType"]');
    await documentType.click();
    await page.getByRole('option').filter({ hasText: /Pasaporte/i }).first().click();
    await expect(documentType).toContainText(/Pasaporte/i);
    await fillAndAssert(field('vatNumber'), 'AB1234567');
    const natural = page.getByRole('checkbox', { name: 'Persona Natural', exact: true });
    await natural.check();
    const company = page.locator('input[name="purchaseCompany"]');
    await company.check();
    await expect(company).toBeChecked();
    for (const [name, value] of [['companyEmail', 'co-qst-company@mailinator.com'], ['companyName', 'QA Automation'], ['companyId', '9001234567'], ['companyPhone', '3001234567']]) {
      await fillAndAssert(field(name), value);
    }
    const next = page.getByRole('button', { name: /Continuar con el m[eé]todo de env[ií]o/i });
    await expect(next).toBeEnabled();
    await next.click();
  }
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/, { timeout: 60000 });
}

export async function reachDelivery(page, cart, market) {
  await cart.proceedToAuthenticatedCheckout();
  await expect(page).toHaveURL(/CHECKOUT_STEP_(CONTACT_INFO|DELIVERY)/, { timeout: 60000 });
  if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) await contact(page, market);
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/, { timeout: 60000 });
}

export async function prepareDstCart(page, add, { market, mobile = false } = {}) {
  if (market !== 'CL' || !mobile) return add();
  // CL's existing QST product preparation bootstraps a desktop-only profile
  // control. Sticky's official action starts on Cart, so prepare that fixture
  // at desktop width and restore the real mobile viewport before its proof.
  // UA, touch and device context remain mobile throughout; QST is unchanged.
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 1440, height: 1000 });
  try { return await add(); }
  finally { await page.setViewportSize(viewport); }
}

