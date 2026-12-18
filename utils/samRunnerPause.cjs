const supported = new Set(['SAM-24914', 'SAM-24912', 'SAM-24919', 'SAM-25002', 'SAM-25004',
  'SAM-25090', 'SAM-25095', 'SAM-25096', 'SAM-25097', 'SAM-25099', 'SAM-25104', 'SAM-24786', 'SAM-24817', 'SAM-24818', 'SAM-24822', 'SAM-24823', 'SAM-24824', 'SAM-24826', 'SAM-24831']);
const supportsPause = id => supported.has(id);

async function beforePayment(page, env = process.env) {
  const id = env.SAM_PAUSE_BEFORE_PAYMENT;
  if (!id) return;
  if (!supportsPause(id) || env.BROWSER_MODE !== 'headed') throw Error('SAM_PAYMENT_PAUSE_INVALID');
  const url = new URL(page.url());
  if (!['https://stg2.shop.samsung.com', 'https://stg.shop.samsung.com'].includes(url.origin)
      || !url.pathname.includes('/checkout/')) throw Error('SAM_PAYMENT_PAUSE_OUTSIDE_CHECKOUT');
  let submitted = false;
  const track = request => {
    if (request.method() === 'POST' && /\/submitOrder(?:\?|$)/i.test(request.url())) submitted = true;
  };
  page.on('request', track);
  try {
    console.log('[sam] ' + id + ' paused before payment. Inspect only. Do not submit. Click Resume in Playwright Inspector.');
    await page.pause();
    if (submitted || page.url() !== url.href) throw Error('SAM_PAYMENT_CHANGED_DURING_PAUSE_RECONCILE_BEFORE_RETRY');
  } finally { page.off('request', track); }
}
module.exports = { beforePayment, supportsPause };
