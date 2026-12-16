const { defects } = require('./pePaymentDefects.cjs');

function paymentSubmitRejection(body, response) {
  if (body?.type === 'submitOrderDataWsDto' && body.openPaymentPageInIframe === false &&
      !body.orderCode && !body.paymentPageUrl && response?.status() === 200 &&
      response.request().method() === 'POST') {
    const url = new URL(response.url());
    const mode = url.pathname.match(/^\/tokocommercewebservices\/v2\/pe\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/([^/]+)\/submitOrder$/)?.[1];
    const defect = defects.find(d => d.mode === mode && d.code === body.code && d.reason === body.details);
    if (url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' && defect) {
      return { code: defect.code, reason: defect.reason, signature: defect.signature };
    }
  }
  if (body?.type === 'submitOrderDataWsDto' && Number(body.code) === 301 &&
      String(body.details || '').trim().toLowerCase() === 'checksum error') {
    return { code: 301, reason: 'checksum error' };
  }
  return null;
}

module.exports = { paymentSubmitRejection };
