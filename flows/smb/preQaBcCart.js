import { chromium, expect, test } from "@playwright/test";
import mxCartHeadroom from "../../utils/mxBcCartHeadroom.cjs";
import mxClassicPdp from "../../utils/mxClassicBcPdp.cjs";

const PREQA_ORIGIN = "https://p6-pre-qa2.samsung.com";
const SHOP_ORIGIN = "https://stg2.shop.samsung.com";
const COMMERCE_HOSTS = new Set(['s2-api-cdn.ecom-stg.samsung.com', 's2-smb-api-cdn.ecom-stg.samsung.com']);

export async function addProductFromPreQaBc({ market, sku, plpPath, testInfo, pdpBuyingTool = false, startTrace, preparePage }) {
  if (typeof pdpBuyingTool !== 'boolean' || pdpBuyingTool && market !== 'mx') throw new Error('Classic BC PDP mode requires MX.');
  if (!/^[a-z]{2}$/.test(market) || !/^[a-z0-9-]+$/i.test(sku)) throw new Error("Invalid BC market or model code.");
  const plp = new URL(plpPath, PREQA_ORIGIN);
  if (plp.origin !== PREQA_ORIGIN || !plp.pathname.startsWith(`/${market}/`)) {
    throw new Error("BC catalog must remain on the market's authenticated PreQA origin.");
  }
  const browser = await chromium.connectOverCDP(process.env.PREQA2_CDP_URL || "http://127.0.0.1:9223");
  let page;
  let finishTrace, disposePage, businessError;
  try {
    const context = browser.contexts()[0];
    if (!context) throw new Error("Keep the authenticated PreQA bootstrap browser open.");
    page = await context.newPage();
    finishTrace = await startTrace?.(context, testInfo);
    await page.bringToFront();
    await page.route("**/tokocommercewebservices/**", route => {
      const request = route.request();
      if (!['GET', 'HEAD'].includes(request.method()) && !COMMERCE_HOSTS.has(new URL(request.url()).hostname)) {
        return route.abort();
      }
      return route.continue();
    });
    // Page routes run newest first: the DST financial guard must wrap the
    // existing BC host rule, rather than being bypassed by its continue().
    disposePage = await preparePage?.(page);
    const cartUrl = `${SHOP_ORIGIN}/${market}/cart`;
    const main = page.getByRole("main");
    const quantity = () => main.locator('cx-cart-item-v2')
      .filter({ has: page.getByText(sku, { exact: true }) }).first()
      .getByRole("textbox", { name: "Quantity", exact: true });
    let before = 0;
    await test.step("Bootstrap the S2 destination and read the controlled SKU quantity", async () => {
      await page.goto(`${SHOP_ORIGIN}/getcookie.html`, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.getByText(/You can access pages now/i).waitFor({ timeout: 30000 });
      await page.goto(cartUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
      await expect(page).toHaveURL(cartUrl, { timeout: 30000 });
      await Promise.race([
        main.getByRole("textbox", { name: "Quantity", exact: true }).first().waitFor({ state: "visible", timeout: 60000 }),
        main.getByRole("heading", { name: /carrito.*vac[ií]o|no hay productos/i }).waitFor({ state: "visible", timeout: 60000 }),
      ]);
      if (pdpBuyingTool) {
        const preparation = await mxCartHeadroom.prepareMxBcCartHeadroom(page, sku);
        before = preparation.quantityBefore;
        await testInfo.attach('MX BC cart headroom', { body: Buffer.from(JSON.stringify(preparation)), contentType: 'application/json' });
      } else if (await quantity().count()) {
        before = Number(await quantity().inputValue());
        expect(Number.isInteger(before) && before > 0).toBe(true);
      }
    });
    const dismissBanner = async () => {
      const button = page.getByRole("button", { name: /^Continuar$/i }).filter({ visible: true }).first();
      const box = await button.boundingBox().catch(() => null);
      const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      // The country selector remains in the DOM translated outside the screen
      // after dismissal. Only operate its real, on-screen banner.
      if (box && box.x >= 0 && box.y >= 0 && box.x < viewport.width && box.y < viewport.height) {
        await button.click({ timeout: 5000 });
      }
    };
    let card;
    let pdpPath;
    let pdp;
    await test.step("Open the authenticated PreQA BC catalog and its controlled product", async () => {
      await page.goto(plp.href, { waitUntil: "domcontentloaded", timeout: 60000 });
      await dismissBanner();
      await expect(page).toHaveURL(plp.href, { timeout: 30000 });
      card = page.locator('[role="listitem"].pd21-product-card__item')
        .filter({ has: page.locator(`a.pd21-product-card__name[data-modelcode="${sku}"]`) }).first();
      await card.scrollIntoViewIfNeeded({ timeout: 60000 });
      await expect(card).toBeVisible({ timeout: 60000 });
      const product = card.locator(`a.pd21-product-card__name[data-modelcode="${sku}"]`).first();
      const destination = new URL(await product.getAttribute("href"), plp);
      expect(destination.origin, "BC PDP must not navigate to Production.").toBe(PREQA_ORIGIN);
      expect(destination.pathname).toMatch(new RegExp(`^/${market}/`));
      pdpPath = destination.pathname;
      if (pdpBuyingTool) {
        await page.goto(destination.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
        const buy = page.locator(`a[href="${destination.pathname}buy/"]`).filter({ visible: true }).first();
        await expect(buy, 'Use the buy URL actually offered for this catalog product.').toBeVisible({ timeout: 30000 });
        const buyingUrl = new URL(await buy.getAttribute('href'), PREQA_ORIGIN);
        expect(buyingUrl.origin).toBe(PREQA_ORIGIN);
        const response = await page.goto(buyingUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
        expect(response?.ok(), 'The observed native buying page must load successfully.').toBe(true);
        pdpPath = buyingUrl.pathname;
        pdp = sku === 'SM-S938BZBMLTM'
          ? await mxClassicPdp.prepareMxUltraBcPdp(page, sku)
          : await mxClassicPdp.prepareMxClassicBcPdp(page, sku);
      }
    });
    let mutation;
    await test.step(pdpBuyingTool ? "Add from the BC PDP and prove the intended SKU increases in the S2 cart" : "Add from the BC card and prove the intended SKU increases in the S2 cart", async () => {
      const add = pdpBuyingTool ? pdp.add : card.getByText("Agregar al carrito", { exact: true });
      await expect(add, "The controlled BC card must offer Add to Cart.").toBeVisible({ timeout: 30000 });
      const pending = page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === "POST" && COMMERCE_HOSTS.has(url.hostname) &&
          url.pathname === `/tokocommercewebservices/v2/${market}/addToCart/multi/`;
      }, { timeout: 30000 });
      await add.click();
      mutation = await pending;
      expect(mutation.ok(), "BC Add to Cart mutation must succeed.").toBe(true);
      if (pdp?.evidence?.modelCode === 'SM-S938BZBMLTM') {
        // This buying tool presents accessories after a successful cart
        // mutation. Continue once without selecting extras or repeating Add.
        const extras = page.getByRole('heading', { name: 'Increíbles complementos', exact: true });
        await expect(extras).toBeVisible();
        await expect(page).toHaveURL(PREQA_ORIGIN + pdpPath);
        await page.getByRole('link', { name: 'Continuar con la compra', exact: true }).click();
      }
      await expect(page, "BC Add to Cart must reach the real cart, not SystemParking.").toHaveURL(cartUrl, { timeout: 60000 });
      await expect(quantity(), "The selected BC SKU must increase by one in the cart.")
        .toHaveValue(String(before + 1), { timeout: 60000 });
    });
    await test.step("Reload the S2 cart and prove the added SKU quantity persists", async () => {
      await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
      await expect(page).toHaveURL(cartUrl, { timeout: 30000 });
      await expect(quantity()).toHaveValue(String(before + 1), { timeout: 60000 });
    });
    return { source: pdpBuyingTool ? "PreQA BC PLP -> PDP -> S2 storefront cart" : "PreQA BC card -> S2 storefront cart", market, modelCode: sku, plpPath: plp.pathname,
      ...(pdpBuyingTool ? { variantSelection: pdp.evidence } : {}),
      pdpPath, commerceOrigin: new URL(mutation.url()).origin, commerceEnvironment: "S2",
      skuQuantityBefore: before, skuQuantityAfter: before + 1, addToCartStatus: mutation.status() };
  } catch (error) {
    businessError = error;
    throw error;
  } finally {
    try {
      if (page) {
        const finalUrl = new URL(page.url());
        if ([PREQA_ORIGIN, SHOP_ORIGIN].includes(finalUrl.origin) && finalUrl.pathname.startsWith(`/${market}/`)) {
          await page.screenshot({ fullPage: false }).then(body => testInfo.attach("preqa-bc-screenshot", { body, contentType: "image/png" })).catch(() => {});
        }
      }
      try { await finishTrace?.(); }
      catch (traceError) {
        if (businessError) throw new AggregateError([businessError, traceError],
          `${businessError.message}; DST_CDP_TRACE_ARCHIVE_FAILED: ${traceError.message}`);
        throw traceError;
      }
    } finally {
      try { if (typeof disposePage === 'function') await disposePage(); }
      finally {
        try { await page?.close().catch(() => {}); }
        finally { await browser.close(); }
      }
    }
  }
}
