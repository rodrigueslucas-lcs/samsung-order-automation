function addiButton(panel) {
  // S2 can render a second addipay component with Mercado Pago card instructions.
  const components = panel.locator('app-payment-mode-addi-pay');
  const pay = { name: /^Pagar ahora$/i };
  return components.filter({ hasText: /Compra hoy en cuotas|Requisitos:\s*DNI/i })
    .getByRole('button', pay).and(panel.locator('[data-an-la="payment:pay now:addipay"]:visible'));
}

function addiRequest(request) {
  const url = new URL(request.url());
  return request.method() === 'POST' && url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
    /^\/tokocommercewebservices\/v2\/co\/users\/current\/carts\/[^/]+\/paymentmodes\/co-addipay\/submitOrder$/i.test(url.pathname);
}

async function manualAddi(page, pay, info, hold) {
  // Never issue a click or resubmit when the operator takes control.
  let sent = false;
  await page.route(/\/submitOrder(?:[?#]|$)/i, async route => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    if (sent || !addiRequest(request)) return route.abort('blockedbyclient');
    sent = true;
    hold.begin();
    await route.fallback();
  });
  await pay.scrollIntoViewIfNeeded();
  info.setTimeout(0);
  const response = page.waitForResponse(r => addiRequest(r.request()), { timeout: 0 });
  await pay.evaluate(button => { button.style.outline = '4px solid #8b35f2'; });
  console.log('[sam] Addi manual. Clique uma vez em PAGAR AHORA destacado em roxo. Feche a janela quando terminar.');
  return response;
}

async function keepResultOpen(page) {
  if (page.isClosed()) return;
  console.log('[sam] Resposta recebida. Confira a tela e feche a janela para encerrar.');
  await page.waitForEvent('close', { timeout: 0 });
}

module.exports = { addiButton, addiRequest, manualAddi, keepResultOpen };
