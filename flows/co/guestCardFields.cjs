const { expect } = require('@playwright/test');

const fields = ['cardNumber', 'expirationDate', 'securityCode'];

// The expanded UPP panel can still display a temporary native number field.
// Only the three provider frames are valid for PaymentPage's guarded entry.
async function fieldReady(page, name) {
  const selector = 'iframe[name="' + name + '"]';
  const payment = page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]');
  if (await page.locator(selector).count() !== 1 || !await payment.locator(selector).isVisible()) return false;
  const input = payment.frameLocator(selector).locator('#' + name);
  return await input.isVisible() && await input.isEditable({ timeout: 1000 });
}

function watchPreparation() {
  let preparation = 'missing';
  let status = null;
  let ready = [];
  return {
    observe(request) {
      if (preparation !== 'missing') throw Error('CO_UPP_DUPLICATE_PREPARATION');
      preparation = 'pending';
      // The route must continue before the response can complete.
      request.response().then(async response => {
        status = response?.status() ?? null;
        preparation = status === 200 && !await response.finished() ? 'complete' : 'failed';
      }).catch(() => { preparation = 'failed'; });
    },
    async waitForFields(page, info, timeout = 60000) {
      try {
        // Start the frame deadline after UPP initialization, independently
        // of the time the payment panel spent awaiting the backend.
        await expect.poll(() => preparation, { timeout }).toMatch(/^(complete|failed)$/);
        if (preparation !== 'complete') throw Error('CO_UPP_PREPARATION_FAILED');
        await expect.poll(async () => {
          ready = await Promise.all(fields.map(name => fieldReady(page, name).catch(() => false)));
          return ready.every(Boolean);
        }, { timeout }).toBe(true);
      } catch {
        throw Error(preparation === 'complete' ? 'CO_UPP_HOSTED_FIELDS_NOT_READY' : 'CO_UPP_PREPARATION_NOT_CONFIRMED');
      } finally {
        // Record state only, never the response body, URL or input values.
        await info.attach('CO guest UPP readiness', {
          body: JSON.stringify({ preparation, status, editable: Object.fromEntries(fields.map((name, i) => [name, ready[i] === true])) }),
          contentType: 'application/json',
        });
      }
    },
  };
}

module.exports = { watchPreparation };
