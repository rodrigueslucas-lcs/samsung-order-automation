import { expect, test } from "@playwright/test";
import CartPage from "../../../../../pages/CartPage";
import ProductPage from "../../../../../pages/ProductPage";
import cartPresentation from "../../../../../flows/smb/cartPresentation";
import mxStagingGuard from "../../../../../utils/mxStagingGuard";
import mxCartReadback from "../../../../../utils/mxCartReadback.cjs";
import cartIsolation from "../../../../../utils/mxQstCartIsolation.cjs";

const { validateCartItemPresentation, validateStickyControl } = cartPresentation;
const { assertMxStagingPage } = mxStagingGuard;

async function bootstrapMx(page, config) {
  await test.step(`Bootstrap MX ${config.environment || "staging"} storefront session`, async () => {
    const currentUrl = new URL(page.url());
    const alreadyReady =
      currentUrl.hostname === config.hostname &&
      (currentUrl.pathname === "/mx" || currentUrl.pathname.startsWith("/mx/"));

    if (!alreadyReady) {
      await page.goto(config.bootstrapUrl.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.goto(config.baseUrl.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
    }
    await assertMxStagingPage(page, "MX QST flow bootstrap");
  });
}

export function mxQstCart(page, config) {
  return new CartPage(page, {
    cartUrl: config.cartUrl.toString(),
    sku: config.sku,
    productNamePattern: null,
    orderSummaryPattern: /Resumen de tu pedido/i,
    totalPattern: /Total con IVA/i,
    checkoutButtonPattern: /Finalizar Compra/i,
    currencyPattern: /\$\s*[\d,.]+/,
    cartPageTitlePattern: /Tienes\s+[1-9]\d*\s+productos? en tu carrito/i,
    allowPromotionalGifts: true,
  });
}

async function readMxCartUiState(page) {
  const main = page.getByRole("main");
  const emptyCart = main
    .getByText(/(?:Su|Tu) carrito est[aá] vac[ií]o|carrito.*vac[ií]o/i)
    .filter({ visible: true });
  if (await emptyCart.first().isVisible().catch(() => false)) {
    return { kind: "empty", removeCount: 0 };
  }

  const removeButtons = main
    .locator('button[aria-label="Remove"]:enabled')
    .filter({ visible: true });
  const removeCount = await removeButtons.count();
  if (removeCount > 0) {
    return { kind: "removable", removeCount, removeButtons };
  }

  const loadingCount = await page
    .locator('[aria-busy="true"], [class*="skeleton" i], [class*="loading" i], [class*="spinner" i]')
    .filter({ visible: true })
    .count()
    .catch(() => 0);

  return { kind: "pending", removeCount: 0, loadingCount };
}

async function waitForMxCartUiState(page, timeout = 45000) {
  const deadline = Date.now() + timeout;
  let lastState = { kind: "pending", removeCount: 0, loadingCount: 0 };

  while (Date.now() < deadline) {
    lastState = await readMxCartUiState(page);
    if (lastState.kind !== "pending") return lastState;
    await page.waitForTimeout(500);
  }

  return lastState;
}

async function cartDiagnostic(page) {
  const mainText = await page
    .getByRole("main")
    .innerText({ timeout: 5000 })
    .catch(() => "");
  return {
    url: page.url(),
    title: await page.title().catch(() => ""),
    main: String(mainText || "").replace(/\s+/g, " ").trim().slice(0, 500),
  };
}

export async function resetMxCartViaUi(page, config) {
  // Do not act on an old/optimistic row while the initial current-cart GET is pending.
  await mxQstCart(page, config).loadMxCartState();
  const main = page.getByRole("main");
  await main.waitFor({ state: "attached", timeout: 30000 });

  let recoveryReloads = 0;

  for (let removed = 0; removed < 20; removed += 1) {
    const state = await waitForMxCartUiState(page, 30000);
    if (state.kind === "empty") {
      // Empty UI can be optimistic while an entry deletion is still pending.
      const { productEntries } = await mxQstCart(page, config).loadMxCartState();
      if (!productEntries.length) return;
      continue;
    }

    if (state.kind === "pending") {
      if (recoveryReloads < 1) {
        recoveryReloads += 1;
        await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
        await main.waitFor({ state: "attached", timeout: 30000 });
        continue;
      }

      const diagnostic = await cartDiagnostic(page);
      throw new Error(
        `MX cart reset remained in an indeterminate UI state after controlled recovery. ` +
        `url=${diagnostic.url} title=${diagnostic.title} loading=${state.loadingCount || 0} main=${diagnostic.main || "<empty>"}`
      );
    }

    recoveryReloads = 0;
    const removeButton = state.removeButtons.first();
    try {
      await removeButton.click();
    } catch (error) {
      if ((await readMxCartUiState(page)).kind === "empty") continue;
      throw error;
    }

    const dialog = page
      .getByRole("dialog")
      .or(page.getByRole("alertdialog"))
      .filter({ hasText: /Eliminar producto del carrito/i })
      .filter({ visible: true })
      .first();
    await dialog.waitFor({ state: "visible", timeout: 30000 });

    const confirm = dialog
      .getByRole("button", { name: /^S[ií]$/i })
      .filter({ visible: true })
      .first();
    await confirm.waitFor({ state: "visible", timeout: 30000 });

    const removal = page.waitForResponse(response => {
      return response.request().method() === "DELETE" &&
        /\/v2\/mx\/users\/current\/carts\/[^/]+\/entries(?:\/|$)/.test(new URL(response.url()).pathname);
    }, { timeout: 120000 });
    const [response] = await Promise.all([
      removal,
      dialog.waitFor({ state: "hidden", timeout: 30000 }),
      confirm.click(),
    ]);
    expect(response.ok(), "MX cart entry deletion must succeed before another navigation.").toBe(true);
    const failure = await response.finished();
    if (failure) throw new Error("MX cart deletion response was interrupted; do not repeat the mutation.");
    // Read back committed state before selecting another row or navigating away.
    await mxQstCart(page, config).loadMxCartState();
  }

  throw new Error("MX cart reset exceeded the 20-item safety limit.");
}

async function normalizeControlledQuantity(page, item, quantity) {
  let current = Number(await quantity.inputValue());
  if (!Number.isInteger(current) || current < 1) {
    throw new Error(`Controlled MX cart rendered invalid quantity: ${await quantity.inputValue()}.`);
  }

  if (current === 1) return false;

  const minus = item.getByRole("button", { name: "-", exact: true });
  await expect(minus).toBeVisible({ timeout: 30000 });

  while (current > 1) {
    await expect(minus).toBeEnabled({ timeout: 30000 });
    const expected = String(current - 1);
    const update = page.waitForResponse(response => {
      const request = response.request();
      return ["POST", "PUT", "PATCH"].includes(request.method()) &&
        /\/v2\/mx\/users\/current\/carts\/[^/]+\/entries(?:\/|$)/.test(new URL(response.url()).pathname);
    }, { timeout: 30000 });
    const [response] = await Promise.all([update, minus.click()]);
    expect(response.ok(), "MX cart quantity update must succeed before continuing.").toBe(true);
    await expect(quantity).toHaveValue(expected, { timeout: 30000 });
    current -= 1;
  }
  return true;
}

async function validateControlledCartUi(page, config) {
  const main = page.getByRole("main");
  const sku = main.getByText(config.sku, { exact: true }).filter({ visible: true });
  await expect(sku).toHaveCount(1, { timeout: 30000 });

  const item = sku.first().locator(
    "xpath=ancestor::*[.//input[@aria-label='Quantity'] and .//button[@aria-label='Remove']][1]"
  );
  const quantity = item.getByRole("textbox", { name: "Quantity" });
  await expect(quantity).toBeVisible({ timeout: 30000 });
  const normalized = await normalizeControlledQuantity(page, item, quantity);
  if (normalized) {
    // The input updates optimistically. Confirm the server retained quantity 1
    // before another navigation can restore an earlier quantity.
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  }
  await expect(quantity).toHaveValue("1", { timeout: 30000 });
  await expect(main.getByRole("button", { name: /^Remove$/i })).toHaveCount(1, { timeout: 30000 });
}

export async function openMxQstPdp(page, config) {
  await bootstrapMx(page, config);
  await test.step("Open controlled MX product detail page", async () => {
    // S2 product responses can exceed 60s. A DOM-only 30s check followed by
    // reload cancels the still-pending request and starts the same race again.
    const productResponse = page.waitForResponse(response =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === `/tokocommercewebservices/v2/mx/products/${config.sku}`,
    { timeout: 90000 });
    const [response] = await Promise.all([
      productResponse,
      page.goto(config.pdpUrl.toString(), { waitUntil: "domcontentloaded", timeout: 60000 }),
    ]);
    expect(response.status(), "The configured MX product service must succeed before validating its PDP.").toBe(200);
    await expect(page).toHaveURL(new RegExp(`/mx/p/${config.sku}`, "i"));
    const sku = page.getByText(config.sku, { exact: true }).first();
    await expect(sku).toBeVisible({ timeout: 60000 });
  });
}

export async function prepareMxQstCart(page, config) {
  if (config.environment !== "S2" || !/^SAM-24993\b/.test(test.info().title)) {
    return prepareControlledCart(page, config);
  }
  const creation = cartIsolation.watchCartCreation(page, config);
  try {
    return await prepareControlledCart(page, config, creation);
  } finally {
    creation?.stop();
  }
}

async function removeRestoredEntry(page, cart, config, creation) {
  const main = page.getByRole("main");
  await expect(main.getByText(config.sku, { exact: true })).toBeVisible({ timeout: 30000 });
  const target = await creation.target();
  if (!target) return;
  await test.step("Remove only the Flip6 restored by the staging cart creation response", async () => {
    const row = main.getByText(target.sku, { exact: true }).locator(
      "xpath=ancestor::*[.//input[@aria-label='Quantity'] and .//button[@aria-label='Remove']][1]"
    );
    await expect(main.getByRole("button", {name: /^Remove$/i})).toHaveCount(2);
    await expect(row.getByRole("textbox", {name: "Quantity"})).toHaveValue("1");
    await row.getByRole("button", {name: /^Remove$/i}).click();
    const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog"))
      .filter({ hasText: /Eliminar producto del carrito/i, visible: true });
    await expect(dialog).toHaveCount(1);
    await cart.confirmMxCartRemoval(dialog.getByRole("button", { name: /^S[ií]$/i }), dialog, target.entryNumber);
    const { productEntries } = await cart.loadMxCartState();
    expect(productEntries.map(entry => [entry.product.code, entry.quantity])).toEqual([[config.sku, 1]]);
  });
}

async function prepareControlledCart(page, config, creation) {
  const cart = mxQstCart(page, config);
  await bootstrapMx(page, config);
  await test.step("Reset cart to a controlled state", async () => {
    await resetMxCartViaUi(page, config);
  });
  await openMxQstPdp(page, config);

  const product = new ProductPage(page, {
    cartReadback: mxCartReadback.readMxCartSku,
    reuseLoadedPdp: true,
    setupUrl: config.bootstrapUrl.toString(),
    sku: config.sku,
    pdpUrl: config.pdpUrl.toString(),
    cartUrl: config.cartUrl.toString(),
  });
  await test.step("Add configured product to cart", async () => {
    await product.addConfiguredPdpToCart({
      waitForCartMutation: true,
      // S2 opens the exact configured variant. Selecting a different capacity
      // would change its SKU before the cart assertion.
      configureProduct: config.environment === "S2" ? undefined : async (pdp) => {
        const storage = pdp.getByRole("button", { name: "512GB", exact: true });
        await expect(storage).toBeVisible({ timeout: 30000 });
        if (!/\bselected\b/.test((await storage.getAttribute("class")) || "")) {
          await storage.click();
        }
      },
    });
  });
  await test.step("Validate controlled cart state", async () => {
    if (creation) await removeRestoredEntry(page, cart, config, creation);
    await validateControlledCartUi(page, config);
  });
  return cart;
}

export async function validateMxCartProductPresentation(page, config) {
  return validateCartItemPresentation(page, {
    sku: config.sku,
    currencyPattern: /\$\s*[\d,.]+/,
  });
}

export async function validateMxExternalServicesPresentation(page) {
  const main = page.getByRole("main");
  const serviceLabels = ["Galaxy Canje", "Samsung Care+"];

  for (const serviceName of serviceLabels) {
    await expect(
      main.getByText(serviceName, { exact: true }).filter({ visible: true }).first()
    ).toBeVisible({ timeout: 30000 });
  }

  const addActions = main
    .getByText(/^Agregar ahora$/i, { exact: true })
    .filter({ visible: true });
  expect(await addActions.count()).toBeGreaterThanOrEqual(serviceLabels.length);
}

function parseMxCurrency(text) {
  const match = String(text || "").match(/\$\s*([\d,.]+)/);
  if (!match) return null;
  return Number(match[1].replace(/,/g, ""));
}

export async function validateMxCheckoutSummaryPresentation(page) {
  return test.step("Validate checkout order summary", async () => {
    const summaryHeading = page.getByRole("heading", {
      name: "Resumen de tu pedido",
      level: 2,
    });
    const totalHeading = page.getByRole("heading", {
      name: "Total con IVA",
      level: 3,
    });

    await expect(summaryHeading).toBeVisible({ timeout: 30000 });
    await expect(totalHeading).toBeVisible({ timeout: 30000 });

    const summaryBlock = summaryHeading.locator(
      "xpath=ancestor::*[.//*[normalize-space()='Subtotal'] and .//*[normalize-space()='IVA']][1]"
    );
    await expect(summaryBlock).toBeVisible({ timeout: 30000 });

    const summaryText = await summaryBlock.innerText();
    const totalText = await totalHeading.locator("..").innerText();

    expect(summaryText).toMatch(/Subtotal/i);
    expect(summaryText).toMatch(/\bIVA\b/i);

    const subtotalMatch = summaryText.match(/Subtotal\s*\$\s*([\d,.]+)/i);
    const ivaMatch = summaryText.match(/\bIVA\s*\$\s*([\d,.]+)/i);
    const subtotal = parseMxCurrency(subtotalMatch ? `$${subtotalMatch[1]}` : "");
    const iva = parseMxCurrency(ivaMatch ? `$${ivaMatch[1]}` : "");
    const total = parseMxCurrency(totalText);

    expect(subtotal).not.toBeNull();
    expect(iva).not.toBeNull();
    expect(total).not.toBeNull();
    expect(subtotal).toBeGreaterThan(0);
    expect(iva).toBeGreaterThan(0);
    expect(total).toBeGreaterThan(0);

    return {
      subtotal,
      iva,
      total,
      voucherVisible: (await page.getByText(/Voucher|Cup[oó]n/i).filter({ visible: true }).count()) > 0,
      promoVisible: (await page.getByText(/Promoci[oó]n|Promo/i).filter({ visible: true }).count()) > 0,
    };
  });
}

export { validateStickyControl };

export async function openMxService(page, name) {
  return test.step(`Open ${name.replace(/\\\\/g, "")} service configuration`, async () => {
    const button = page.getByRole("button", {
      name: new RegExp(`Agregar ahora\\s*${name}`, "i"),
    });
    await expect(button).toBeVisible({ timeout: 30000 });
    await button.scrollIntoViewIfNeeded();
    await button.click();
    const surface = page.getByRole("dialog").filter({ visible: true }).or(
      page.locator("[role='presentation']:visible").filter({ hasText: new RegExp(name, "i") })
    ).first();
    await expect(page.getByText(new RegExp(name, "i")).filter({ visible: true }).last()).toBeVisible({
      timeout: 30000,
    });
    return surface;
  });
}
