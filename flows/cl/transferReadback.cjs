'use strict';

// Only the observed CL S2 Khipu rejection is diagnostic. No retry, no
// inference of order state and no promotion of a failure to a known defect.
function isKhipuRejection({ url, method, status }) {
  const endpoint = new URL(url);
  return status === 400 && method === 'POST' &&
    endpoint.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
    /^\/tokocommercewebservices\/v2\/cl\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/cl-flowKhipu\/submitOrder$/.test(endpoint.pathname);
}

function observeTransfer(page, info) {
  let rejection;
  const observe = response => {
    if (rejection || !isKhipuRejection({ url: response.url(), method: response.request().method(), status: response.status() })) return;
    rejection = response.json().then(async body => {
      if (body?.errors?.length !== 1 || body.errors[0]?.type !== 'JsonSyntaxError') return null;
      const failure = 'CL S2 cl-flowKhipu submitOrder HTTP 400 JsonSyntaxError. Order not confirmed. Submission hold retained.';
      await info.attach('cl-khipu-rejection', { body: failure, contentType: 'text/plain' }).catch(() => {});
      const alert = page.locator('[role=alert]:visible, [role=status]:visible, .alert-danger:visible')
        .filter({ hasText: /error|problema|reintenta|lo sentimos|transacci[oó]n/i }).first();
      // A service rejection may leave the page unchanged. Never label the
      // unchanged page as an error screenshot or disclose the checkout form.
      await alert.screenshot({ timeout: 5000, animations: 'disabled',
        mask: [page.locator('input,textarea,iframe,[data-sensitive]'), page.getByText(/[^\s@]+@[^\s@]+/)] })
        .then(image => info.attach('cl-khipu-alert', { body: image, contentType: 'image/png' }))
        .catch(() => {});
      return failure;
    }).catch(() => null);
  };
  page.on('response', observe);
  return async () => {
    page.off('response', observe);
    return rejection;
  };
}

module.exports = { isKhipuRejection, observeTransfer };
