function targetEnvironment(environment = process.env) {
  const value = String(environment.PE_QST_ENVIRONMENT || environment.ENVIRONMENT || "S1").toUpperCase();
  if (!["S1", "S2"].includes(value)) throw new Error(`Unsupported PE QST environment: ${value}.`);
  return value;
}

function requireHttpsUrl(value, name, envName) {
  if (!value) throw new Error(`${name} is required for PE ${envName} QST automation.`);
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error(`${name} must use https.`);
  return url;
}

function optionalHttpsUrl(value, name, envName) {
  if (!value) return null;
  return requireHttpsUrl(value, name, envName);
}

function assertPeRoute(url, name) {
  const normalized = url.pathname.replace(/\/+$/, "");
  if (normalized !== "/pe") throw new Error(`${name} must point to the PE storefront root (/pe/).`);
  return url;
}

function assertAddressApi(url) {
  if (!url) return null;
  if (!/\/users\/current\/addresses$/.test(url.pathname)) {
    throw new Error("PE_ADDRESS_API_URL must end in /users/current/addresses.");
  }
  return url;
}

const PROVEN_PE_QST_ST2_SKU = "SM-F741BLBKPEO";

function getPeQstConfig(environment = process.env) {
  const envName = targetEnvironment(environment);
  const confirmationMethod = environment.PE_QST_CONFIRMATION_METHOD || (envName === "S1" ? "card" : "internet-banking");
  if (!["card", "internet-banking"].includes(confirmationMethod)) throw new Error("Unsupported PE_QST_CONFIRMATION_METHOD.");
  const guestDeliveryModeCode = environment.PE_QST_GUEST_DELIVERY_MODE || null;
  if (guestDeliveryModeCode && !/^[A-Za-z0-9_-]{1,80}$/.test(guestDeliveryModeCode)) throw new Error("Invalid PE_QST_GUEST_DELIVERY_MODE.");
  const defaultBase = envName === "S2"
    ? "https://stg2.shop.samsung.com/pe/"
    : "https://stg.shop.samsung.com/pe/";
  const baseUrl = assertPeRoute(
    requireHttpsUrl(environment.PE_STOREFRONT_URL || defaultBase, "PE_STOREFRONT_URL", envName),
    "PE_STOREFRONT_URL"
  );
  const defaultSetupUrl = new URL("/getcookie.html", baseUrl.origin).href;
  const setupUrl = optionalHttpsUrl(
    environment.PE_SETUP_URL || defaultSetupUrl,
    "PE_SETUP_URL",
    envName
  );
  if (setupUrl && setupUrl.hostname !== baseUrl.hostname) {
    throw new Error("PE_SETUP_URL must use the same host as PE_STOREFRONT_URL.");
  }

  const sku = String(environment.PE_QST_SKU || PROVEN_PE_QST_ST2_SKU).trim();
  const pdpUrl =
    optionalHttpsUrl(environment.PE_QST_PDP_URL, "PE_QST_PDP_URL", envName) ||
    new URL(`/pe/p/${sku}`, baseUrl.origin);

  if (pdpUrl.hostname !== baseUrl.hostname) {
    throw new Error("PE_QST_PDP_URL must use the same host as PE_STOREFRONT_URL.");
  }
  if (!pdpUrl.pathname.startsWith("/pe/")) {
    throw new Error("PE_QST_PDP_URL must stay inside the /pe/ storefront route.");
  }

  const defaultAddressApiUrl =
    `https://${envName.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/addresses`;
  const addressApiUrl = assertAddressApi(
    optionalHttpsUrl(environment.PE_ADDRESS_API_URL || defaultAddressApiUrl, "PE_ADDRESS_API_URL", envName)
  );

  return Object.freeze({
    market: "PE",
    environment: envName,
    confirmationMethod,
    guestDeliveryModeCode,
    environmentLabel: envName === "S2" ? "S2/STG2" : "S1/STG",
    locale: "es-PE",
    currency: "PEN",
    baseUrl,
    setupUrl,
    sku,
    pdpUrl,
    cartUrl: new URL("/pe/cart", baseUrl),
    addressApiUrl,
  });
}

// SAM-25099 accepts any successful method. Keep the validated S2 card and
// delivery pair local to this case. SAM-25097 still exercises Internet Banking.
function getPeConfirmationConfig(environment = process.env) {
  const config = getPeQstConfig(environment);
  if (config.environment !== "S2") return config;
  const method = environment.PE_QST_CONFIRMATION_METHOD || "card";
  const preferred = method === "card" && config.sku === PROVEN_PE_QST_ST2_SKU &&
    !environment.PE_QST_PDP_URL ? "pe-NORMAL2-0to1KG" : null;
  return Object.freeze({
    ...config,
    confirmationMethod: method,
    guestDeliveryModeCode: config.guestDeliveryModeCode || preferred,
  });
}

// SAM-25064 requires a real Savings row. Only this guest cart uses the
// discounted S2 variant verified on the native PDP and cart.
function getPeSummaryConfig(environment = process.env) {
  if (targetEnvironment(environment) !== "S2" || environment.PE_QST_SKU || environment.PE_QST_PDP_URL) {
    return getPeQstConfig(environment);
  }
  return getPeQstConfig({ ...environment, PE_QST_SKU: "SM-S931BDBMLTP" });
}

module.exports = { PROVEN_PE_QST_ST2_SKU, getPeQstConfig, getPeConfirmationConfig, getPeSummaryConfig, targetEnvironment };
