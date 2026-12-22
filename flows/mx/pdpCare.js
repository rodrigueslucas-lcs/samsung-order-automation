import { chromium, expect, test } from '@playwright/test';
import care from '../../utils/mxPdpCare.cjs';
import pilot from '../../utils/dstPilot.cjs';
import lanes from '../../utils/preqa2MarketLanes.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';
import { verifyLinkedMxCare } from './dstCartCare';

async function readCart(page, config) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return r.request().method() === 'GET' && r.request().frame() === page.mainFrame() && page.url() === config.cartUrl.href &&
        [care.api, 'https://s2-smb-api-cdn.ecom-stg.samsung.com'].includes(url.origin) &&
        url.pathname === care.site + 'users/current/carts/current';
    }, { timeout: 45000 }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' }),
  ]);
  await expect(page).toHaveURL(config.cartUrl.href);
  expect(response.status()).toBe(200);
  return response.json();
}

async function selectPlan(page) {
  const response = await page.goto(care.pdp, { waitUntil: 'load', timeout: 60000 });
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(care.pdp);
  const add = page.locator('a.add-to-cart-btn:visible');
  const storage = page.locator('.s-option-storage:visible').getByText(/^512GB/);
  await expect(storage).toBeVisible({ timeout: 30000 });
  // The buying tool remembers the previous guest's storage and colour.
  if (await add.getAttribute('data-modelcode') !== care.sku) {
    await storage.click();
    const black = page.locator('[class*="color"] label:visible').filter({ hasText: /Negro Azulado/i });
    await black.click();
  }
  await expect(add).toHaveAttribute('data-modelcode', care.sku, { timeout: 30000 });
  const panel = page.locator('.s-option-care:visible');
  const choice = panel.locator('label[an-la="samsung care:Daño Accidental"]:visible');
  await choice.click({ timeout: 30000 });
  await expect(choice.locator('..')).toHaveClass(/\bis-checked\b/);
  const plan = panel.locator('.btn-depth-two:visible').filter({
    hasText: /Daño accidental 2 años \+ Garantía extendida - PREMIUM/i,
  });
  await plan.locator('label').click();
  const modal = page.locator('#hubble-care-layer:visible');
  await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(plan).toHaveClass(/\bis-checked\b/);
  await expect(add).toHaveAttribute('data-modelcode', care.sku + ',' + care.planSku);
  await expect(add).toBeEnabled();
  return { add, quote: care.quote(await plan.innerText()) };
}

async function restoreEmptyCart(page, config, model, armRemoval) {
  const phone = model.entries.find(entry => !entry.isServiceEntry);
  const main = page.getByRole('main');
  const remove = main.getByRole('button', { name: 'Remove', exact: true });
  await expect(remove).toHaveCount(1);
  await remove.click();
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'))
    .filter({ hasText: /Eliminar producto del carrito/i, visible: true });
  const yes = dialog.getByRole('button', { name: /^S[ií]$/i });
  await expect(yes).toBeVisible();
  const matches = armRemoval(phone.entryNumber);
  const [deleted] = await Promise.all([
    page.waitForResponse(r => matches(r.request()), { timeout: 30000 }),
    yes.click(),
  ]);
  if (!deleted.ok()) throw Error('MX_PDP_CARE_CLEANUP_NOT_CONFIRMED');
  await expect(dialog).toBeHidden({ timeout: 15000 });
  await expect(remove).toHaveCount(0, { timeout: 20000 });
  care.emptyCart(await readCart(page, config));
}

export async function verifyMxPdpCare(config, info) {
  care.assertScope(config, info);
  const browser = await chromium.connectOverCDP(process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223', { timeout: 40000 });
  let page, armed = false, removal;
  try {
    const context = browser.contexts()[0];
    const lane = await lanes.findMarketLane(context, 'mx');
    if (lane?.url() !== care.home) throw Error('BLOCKED: MX_PREQA2_IDLE_NAMED_TAB_REQUIRED');
    page = await context.newPage();
    const allowed = [care.pdp, config.bootstrapUrl.href, config.baseUrl.href, config.cartUrl.href];
    await page.route('**/*', route => {
      const req = route.request(), url = new URL(req.url());
      if ((req.isNavigationRequest() && req.frame() === page.mainFrame() && !allowed.includes(url.origin + url.pathname)) ||
          pilot.isFinancialSubmission(req.method(), req.url()) || /account\.samsung\.com|storedomain\/setdata/i.test(req.url())) {
        return route.abort();
      }
      if (url.pathname.includes('/tokocommercewebservices/') && !['GET','HEAD','OPTIONS'].includes(req.method())) {
        if (armed && care.isAdd(req)) armed = false;
        else if (removal?.(req)) removal = undefined;
        else return route.abort();
      }
      return route.fallback();
    });
    const code = await test.step('Verify MX S2 guest and empty cart before selecting the phone', async () => {
      await verifyDstGuestIdentity(page, config, 'MX');
      return care.emptyCart(await readCart(page, config));
    });
    const selected = await test.step('Configure Galaxy S25+ and Samsung Care+ on the MX buying tool', async () => {
      const { add, quote } = await selectPlan(page);
      await info.attach('MX PDP Care selection', { contentType: 'image/png', body: await page.screenshot() });
      armed = true;
      const [ack] = await Promise.all([
        page.waitForResponse(r => care.isAdd(r.request()), { timeout: 45000 }),
        add.click(),
      ]);
      if (armed || !ack.ok() || await ack.finished()) throw Error('MX_PDP_CARE_ADD_UNPROVEN');
      return quote;
    });
    await test.step('Validate the linked plan, quote and totals in the same MX guest cart', async () => {
      const model = await readCart(page, config);
      if (model.code !== code) throw Error('MX_PDP_CARE_CART_CHANGED');
      await verifyLinkedMxCare(page, model, info, selected);
      await test.step('Remove only the anonymous phone and plan created by this run', async () => {
        await restoreEmptyCart(page, config, model, entry => {
          removal = care.matchRemoval(entry);
          return removal;
        });
      });
    });
  } catch (error) {
    if (page && !page.isClosed() && page.url() === care.pdp) {
      const image = await page.screenshot({ timeout: 5000 }).catch(() => null);
      if (image) await info.attach('MX PDP failure', { contentType: 'image/png', body: image });
    }
    throw error;
  } finally {
    await page?.close().catch(() => {});
    await browser.close();
  }
}
