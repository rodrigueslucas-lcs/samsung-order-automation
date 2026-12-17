// Scope TV formats and prices by storefront. All stores link the service
// to its parent entry as well as listing it among external services.
function tradeUpContract(market) {
  const stores = {
    CL: { currency:'CLP', pattern:/^(?:QN|UN)\d{2}[A-Z0-9]+XZS$/ },
    CO: { currency:'COP', pattern:/^(?:QN|UN)\d{2}[A-Z0-9]+XZL$/ },
    MX: { currency:'MXN', pattern:/^(?:QN|UN)\d{2}[A-Z0-9]+XZX$/ },
  };
  if (!Object.hasOwn(stores, market)) throw Error('UNSUPPORTED_TV_TRADE_UP_MARKET');
  const { currency, pattern } = stores[market];
  function verifyTv(cart, sku) {
    const [tv] = cart.entries || [];
    if (!pattern.test(sku) || cart.entries?.length !== 1 ||
        tv?.product?.code !== sku || tv.quantity !== 1 || tv.isServiceEntry || tv.giveAway ||
        !Number.isInteger(tv.entryNumber) || cart.totalPrice?.currencyIso !== currency ||
        !Number.isSafeInteger(cart.totalPrice.value) || cart.totalPrice.value <= 0) {
      throw Error(market + '_TRADE_UP_SINGLE_TV_REQUIRED');
    }
    return tv;
  }

  function verifyOffer(cart, sku) {
    const tv = verifyTv(cart, sku);
    if (tv.selectedAddedServices?.length || cart.externalServiceEntries?.length || cart.hasTradeUp) {
      throw Error(market + '_TRADE_UP_PREEXISTING_SERVICE');
    }
    if (!tv.availableServices?.some(service => service.serviceCategory?.code === 'tradeup')) {
      throw Error(market + '_TRADE_UP_OFFER_REQUIRED');
    }
    return tv;
  }

  function verifyService(before, after, sku) {
    const source = verifyOffer(before, sku);
    const tv = verifyTv(after, sku);
    const [service] = tv.selectedAddedServices || [];
    const [linked] = after.externalServiceEntries || [];
    const code = service?.serviceProduct?.code;
    if (tv.entryNumber !== source.entryNumber || tv.selectedAddedServices?.length !== 1 ||
        after.externalServiceEntries?.length !== 1 || after.hasTradeUp !== true ||
        service?.serviceType !== 'TRADE_UP' || linked?.serviceType !== 'TRADE_UP' ||
        service.quantity !== 1 || linked.quantity !== 1 || typeof code !== 'string' || !code.trim() ||
        code !== linked.serviceProduct?.code || linked.orderEntry?.entryNumber !== tv.entryNumber ||
        linked.orderEntry?.product?.code !== sku) {
      throw Error(market + '_TRADE_UP_LINKAGE_UNPROVEN');
    }
    return { sku, service: 'TRADE_UP', serviceSku: code, quantity: 1 };
  }
  return { verifyOffer, verifyService, isTvSku: sku => pattern.test(sku) };
}

module.exports = { tradeUpContract };
