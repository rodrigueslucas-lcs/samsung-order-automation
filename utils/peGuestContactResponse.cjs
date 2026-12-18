const cart = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts/current';
const interrupted = () => new Error('PE guest Contact update interrupted or unproven; Contact will not be resubmitted.');

function matches(contact, { guestEmail, customer }) {
  return contact?.email === guestEmail && contact.firstName === customer.firstName &&
    contact.lastName === customer.lastName && contact.vatNumber === customer.documentNumber &&
    contact.phone === customer.phone;
}

async function confirmGuestContact(page, response, guest, timeout = 8000) {
  const request = response.request();
  if (!/^pe-(?:qst-\d{13}|[a-f0-9]{20})@mailinator\.com$/.test(guest.guestEmail) ||
      response.url().split('?')[0] !== cart + '/checkout/update' || request.method() !== 'POST' ||
      !response.ok()) throw interrupted();

  // After the 200 headers Chromium can abort the response without ever
  // resolving finished(). Do not repeat the write or trust the heading alone.
  let timer;
  try {
    const failed = await Promise.race([
      response.finished().catch(() => true),
      new Promise(resolve => { timer = setTimeout(() => resolve(true), timeout); }),
    ]);
    if (!failed) return;
  } finally { clearTimeout(timer); }

  if (response.status() !== 200 || request.failure()?.errorText !== 'net::ERR_ABORTED' ||
      !matches(request.postDataJSON()?.customer, guest)) throw interrupted();
  await page.getByRole('tabpanel', { name: 'Envío', exact: true })
    .waitFor({ state: 'visible', timeout: 30000 });
  const url = new URL(page.url());
  if (url.origin !== 'https://stg2.shop.samsung.com' || url.pathname !== '/pe/checkout/one' ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_DELIVERY') throw interrupted();
  const result = await page.context().request.get(cart + '?fields=FULL&lang=es_PE&curr=PEN', {
    maxRedirects: 0, timeout: 20000, headers: { 'Cache-Control': 'no-cache' },
  });
  try {
    if (result.status() !== 200) throw interrupted();
    const current = await result.json();
    if (current?.type !== 'cartWsDTO' || !matches(current.deliveryAddress, guest)) throw interrupted();
  } finally { await result.dispose(); }
  console.log('PE guest Contact interrupted after HTTP 200. Confirmed saved contact and visible Delivery without resubmission.');
}

module.exports = { confirmGuestContact };
