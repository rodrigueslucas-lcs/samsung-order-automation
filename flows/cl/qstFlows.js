import { test, expect } from "@playwright/test";
import ProductPage from "../../pages/ProductPage";
import CartPage from "../../pages/CartPage";
import clAuthStateModule from "../../utils/clAuthState";
import clStorefrontOverlays from "../../utils/clStorefrontOverlays";
import { attachNetworkEvidence } from "../../utils/networkEvidence";
import { installBusinessNetworkEvidence } from "../../utils/businessNetworkEvidence";
import evidenceContext from "../../reporting/evidence/evidenceContext";

const { CL_AUTH_STATE_PATH, getClAuthState, hasClAuthState } = clAuthStateModule;
const { recordBusinessEvidence } = evidenceContext;

export async function selectClCheckoutOption(page, control, name) {
  await expect(control).toBeEnabled({ timeout: 30000 });
  for (let attempt = 0; attempt < 2; attempt++) {
    await control.click();
    const option = page.locator(".cdk-overlay-pane:visible")
      .getByRole("option", { name, exact: typeof name === "string" }).filter({ visible: true }).first();
    try {
      await option.waitFor({ state: "visible", timeout: 15000 });
    } catch (error) {
      if (attempt) throw error;
      // Dependent town options can hydrate after an empty panel was opened.
      // Reopen only this reversible selector; never select a different town.
      await page.keyboard.press("Escape");
      await expect(control).toBeEnabled({ timeout: 30000 });
      continue;
    }
    await option.press("Enter");
    await expect(control).toContainText(name);
    return;
  }
}

export async function bootstrapClStorefront(page, config) {
  await test.step("Bootstrap the CL storefront and wait for the header to become interactive", async () => {
    await clStorefrontOverlays.installClChatNoticeDismissal(page);
    if (config.setupUrl) {
      await page.goto(config.setupUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.getByText(/you can access pages now/i)
        .waitFor({ state: "visible", timeout: 8000 })
        .catch(() => {});
    }
    await page.goto(config.baseUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
    const profile = page.getByRole("button", { name: "My Profile", exact: true })
      .or(page.locator('button[data-an-la="L0_13_login"], button.nv00-gnb-v4__utility-user'))
      .filter({ visible: true }).first();
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await profile.waitFor({ state: "visible", timeout: 60000 });
        return;
      } catch (error) {
        const current = new URL(page.url());
        const main = page.getByRole("main");
        const banner = page.getByRole("banner");
        const empty = async locator => await locator.count() === 1 &&
          !(await locator.innerText()).trim();
        const body = await page.locator("body").innerText().catch(() => "unavailable");
        const blankShell = current.origin === config.baseUrl.origin &&
          /^stg2?\.shop\.samsung\.com$/.test(current.hostname) &&
          current.pathname.replace(/\/+$/, "") === config.baseUrl.pathname.replace(/\/+$/, "") &&
          await empty(main) && await empty(banner) &&
          !body.replace(/Skip to (?:Header|Main Content|Footer)/g, "").trim();
        if (attempt || !blankShell) throw error;
        await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
      }
    }
  });
}

export function hasClRegisteredSession() {
  return hasClAuthState();
}

export async function openAuthenticatedClPage(browser, config) {
  if (!hasClAuthState()) {
    throw new Error(`CL registered auth state is missing: ${CL_AUTH_STATE_PATH}`);
  }

  return test.step("Open and validate an authenticated CL storefront session", async () => {
    const context = await browser.newContext({ storageState: CL_AUTH_STATE_PATH });
    const auth = getClAuthState();
    await auth.applyAuthSessionStorage(context);
    const page = await context.newPage();
    await bootstrapClStorefront(page, config);
    await auth.validateAuthenticatedSession(page);
    return { context, page, auth };
  });
}

async function resolveProduct(page, config) {
  if (config.pdpUrl && config.sku) return { pdpUrl: config.pdpUrl, sku: config.sku };
  await bootstrapClStorefront(page, config);
  const href = await page.locator('a[href*="/cl/p/"]').evaluateAll((links) =>
    links.map((a) => a.href).find(Boolean) || null
  );
  if (!href) {
    throw new Error("No CL PDP link was discoverable. Set CL_QST_PDP_URL and CL_QST_SKU to a verified Chile product.");
  }
  const pdpUrl = new URL(href);
  const match = pdpUrl.pathname.match(/\/cl\/p\/([^/?#]+)/i);
  if (!match) throw new Error("Discovered CL PDP did not expose a /cl/p/<sku> route.");
  return { pdpUrl, sku: decodeURIComponent(match[1]) };
}

async function waitForClPdpHydration(page, { sku, addButtonName = /Agregar al (?:carro|carrito)|Add to cart|Add to basket/i, initialTimeout = 90000, retryTimeout = 75000 } = {}) {
  const addButton = page
    .getByRole("main")
    .getByRole("button", { name: addButtonName })
    .filter({ visible: true })
    .first();

  const waitUntilReady = async (timeout) => {
    // A fully rendered, sold-out S2 product will never hydrate a buy button.
    // Scope the stock notice to this PDP, excluding recommendations and other SKUs.
    const product = sku && page.url().split(/[?#]/)[0] === `https://stg2.shop.samsung.com/cl/p/${sku}`;
    if (!product) return addButton.waitFor({ state: "visible", timeout }).then(() => true).catch(() => false);
    const deadline = Date.now() + timeout;
    const stockNotice = async () => {
      const main = await page.getByRole("main").innerText({ timeout: 3000 }).catch(() => "");
      const header = main.replace(/\s+/g, " ").slice(0, 700);
      return header.includes("Obtenga alertas de stock " + sku + " ") &&
        header.includes("Agotado. Obtenga alerta de existencias para recibir notificación cuando vuelva a estar en stock.");
    };
    const waitForAdd = ms => addButton.waitFor({ state: "visible", timeout: ms }).then(() => true).catch(() => false);
    if (await waitForAdd(Math.min(timeout, 12000))) return true;
    if (await stockNotice()) {
      if (await waitForAdd(Math.max(1, Math.min(3000, deadline - Date.now())))) return true;
      if (await stockNotice()) throw Error(`CL_PDP_OUT_OF_STOCK: ${sku} (Agotado)`);
    }
    const remaining = deadline - Date.now();
    return remaining > 0 && waitForAdd(remaining);
  };

  if (await waitUntilReady(initialTimeout)) return;

  console.log(`[cl-pdp] ${sku || "configured SKU"} did not expose Add to Cart within ${initialTimeout}ms; refreshing once before the final hydration wait.`);
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});

  if (await waitUntilReady(retryTimeout)) return;

  const mainText = await page.getByRole("main").innerText({ timeout: 5000 }).catch(() => "");
  throw new Error(
    `AUTOMATION_RECOVERY_EXHAUSTED: CL PDP ${sku || "configured SKU"} did not finish hydrating after one bounded refresh. ` +
    `url=${page.url()} main=${String(mainText || "").replace(/\s+/g, " ").trim().slice(0, 500) || "<empty>"}`
  );
}

export async function addConfiguredProductToClCart(page, config, { allowPreorder = false, observeDesktop } = {}) {
  if (typeof allowPreorder !== 'boolean') throw new Error('CL_PREORDER_POLICY_MUST_BE_EXPLICIT');
  if (allowPreorder && (config.environment !== 'S2' || config.baseUrl.origin !== 'https://stg2.shop.samsung.com' ||
      config.pdpUrl.origin !== config.baseUrl.origin || !config.pdpUrl.pathname.startsWith('/cl/p/'))) throw new Error('CL_PREORDER_SCOPE_NOT_APPROVED');
  // The reviewed DST address case permits any product. The same configured
  // S2 SKU exposes one enabled PREVENTA button; this is not a SKU fallback.
  // Existing QST callers retain the normal-sale contract by default.
  const addButtonName = allowPreorder ? /Agregar al (?:carro|carrito)|Add to cart|Add to basket|^PREVENTA$/i : /Agregar al (?:carro|carrito)|Add to cart|Add to basket/i;
  return test.step("Add the configured CL product to cart and wait for the cart mutation", async () => {
    const resolved = await resolveProduct(page, config);
    const testInfo = test.info();
    installBusinessNetworkEvidence(page, testInfo, "CL");
    recordBusinessEvidence(testInfo, {
      market: "CL",
      environment: config.environment,
      sku: resolved.sku,
      pdpUrl: resolved.pdpUrl.href,
    });
    await testInfo.attach("CL Product Context", {
      body: Buffer.from(JSON.stringify({
        market: "CL",
        environment: config.environment,
        sku: resolved.sku,
        pdpUrl: `${resolved.pdpUrl.origin}${resolved.pdpUrl.pathname}`,
      }, null, 2)),
      contentType: "application/json",
    });
    // A prepared S2 cart can remain on Cart after a second bootstrap, and
    // mobile Home does not expose the desktop profile button. Reuse only
    // these rendered CL routes. The normal bootstrap remains the fallback.
    const current = new URL(page.url());
    const reuse = current.origin === 'https://stg2.shop.samsung.com' && current.origin === config.baseUrl.origin &&
      ((current.pathname === '/cl/cart' && await page.getByRole('main').isVisible()) ||
       (observeDesktop && current.pathname === '/cl/' && await page.getByRole('banner').filter({ visible: true }).first().isVisible()));
    if (!reuse) await bootstrapClStorefront(page, config);
    const product = new ProductPage(page, {
      setupUrl: config.setupUrl?.href || null,
      sku: resolved.sku,
      pdpUrl: resolved.pdpUrl.href,
      cartUrl: config.cartUrl.href,
    });
    const addResponse = page.waitForResponse((response) => {
      const request = response.request();
      const url = new URL(response.url());
      return request.method() === "POST" && /\/cl\/users\/[^/]+\/carts\/[^/]+\/entries(?:\/|$)/i.test(url.pathname);
    }, { timeout: 60000 }).catch(() => null);
    await product.addConfiguredPdpToCart({
      waitForCartMutation: true,
      addButtonName,
      configureProduct: async () => {
        await waitForClPdpHydration(page, { sku: resolved.sku, addButtonName });
        await observeDesktop?.('pdp');
      },
    });
    const response = await addResponse;
    if (response) await attachNetworkEvidence(testInfo, "Add to Cart", { response });
    return new CartPage(page, {
      cartUrl: config.cartUrl.href,
      sku: resolved.sku,
      productNamePattern: null,
      currencyPattern: /\$\s*[\d.,]+/,
      cartPageTitlePattern: /Tienes\s+\d+\s+producto(?:s)?\s+en\s+tu\s+carro/i,
      orderSummaryPattern: /Resumen/i,
      summaryProductPattern: null,
      checkoutButtonPattern: /^Continuar$/i,
      guestEmailPattern: /Ingresa tu correo|correo electr[oó]nico|email/i,
      footerAccountPattern: /Account|Cuenta/i,
    });
  });
}
