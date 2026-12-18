const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { leaseDirectory } = require('../../utils/authMarketLease.cjs');

// Reviewed, checkout-only frames and time-aligned clips from the two original traces.
// A subsequent rejection with the same business code must never inherit these files.
const originals = {
  PE_S2_PAGO_EFECTIVO_601: {
    id: 'SAM-25096', source: 'PE17-business-601-no-confirmation', at: '2026-12-16T12:40:24.931Z',
    label: 'PE #17, 2026-12-16 01:11 UTC',
    jpg: '9dc5e3e09d07b530dfca239eb103ea109cae9052c69372fd08e8b891927e6fb5',
    webm: '0275a39a2e79985b61fbc702b1d71d7aa206bc9ea690ca38b68b1da10c045164',
  },
  PE_S2_SAFETYPAY_601: {
    id: 'SAM-25097', source: 'observed-order-unreconciled', at: '2026-12-16T12:40:24.929Z',
    label: 'PE S2 local, 2026-12-14 21:04 UTC',
    jpg: 'ad4153f809534e6c974cbd835bc146ad0c20dcfc2ed838ea5bd642352cc70c07',
    webm: '2e0a5910a55348c393e8031d77cd8400154106d66fd027c1d68bc7168db72c1e',
  },
};

async function checkRetainedPayment(hold, info, directory = path.resolve(leaseDirectory(), '..', 'QstPaymentEvidence')) {
  try { hold.assertNoKnownRejection(); }
  catch (error) {
    const retained = error.retained;
    const original = originals[retained?.signature];
    if (original && original.at === retained.registeredAt && original.source === retained.source &&
        info.title.startsWith(original.id + ' ')) {
      for (const [ext, kind, contentType] of [['jpg','screenshot','image/jpeg'], ['webm','video','video/webm']]) {
        try {
          const file = path.join(directory, original.id + '-601.' + ext);
          const bytes = fs.readFileSync(file);
          if (createHash('sha256').update(bytes).digest('hex') !== original[ext]) throw Error();
          const copy = info.outputPath('historical-' + original.id + '-601.' + ext);
          fs.writeFileSync(copy, bytes);
          await info.attach('Historical ' + kind + ' · ' + original.label, { path: copy, contentType });
        } catch {
          info.annotations.push({ type: 'evidence', description: 'Verified historical ' + kind + ' unavailable' });
        }
      }
    }
    throw error;
  }
}

function hasVisibleTextPixels(buffer) {
  const { PNG } = require('playwright-core/lib/utilsBundle');
  const { width, height, data } = PNG.sync.read(buffer);
  if (width < 75 || height < 8) return false;
  let dark = 0, light = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    if (data[i] < 140 && data[i+1] < 140 && data[i+2] < 140) dark++;
    if (data[i] > 200 && data[i+1] > 200 && data[i+2] > 200) light++;
    if (dark >= 40 && light >= 100) return true;
  }
  return false;
}

function paymentAlert(page) {
  return page.getByText(/Lo sentimos, la transacci[oó]n no se puede completar|Something went wrong|Your payment was unable to process|Error procesando el pago/i).filter({ visible: true }).first();
}

async function capturePaymentAlert(page, info) {
  const alert = paymentAlert(page);
  await alert.waitFor({ state: 'visible', timeout: 5000 });
  // Capture just the native message, without the customer's address or payment fields.
  for (let attempt = 0; attempt < 2; attempt++) {
    const image = await alert.screenshot({ timeout: 1800, scale: 'css' });
    if (!hasVisibleTextPixels(image)) continue;
    const file = info.outputPath('checkout-error.png');
    fs.writeFileSync(file, image);
    await info.attach('Checkout error screenshot', { path: file, contentType: 'image/png' });
    return;
  }
  throw Error('CHECKOUT_ALERT_NOT_RENDERED');
}

module.exports = { checkRetainedPayment, paymentAlert, capturePaymentAlert, hasVisibleTextPixels };
