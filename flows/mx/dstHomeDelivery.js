import { expect, test } from '@playwright/test';
import { reachMxGuestStandardPayment } from './guestStandardPayment';

const deliveryStep = '[data-activestepname="CHECKOUT_STEP_DELIVERY"]';

// Compare whole words and numbers, without retaining the address in the report.
export function matchesDestination(rendered, expected) {
  const words = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normalized = ' ' + words(rendered) + ' ';
  return ['postalCode', 'street', 'exteriorNumber', 'selectedColonia', 'district', 'region']
    .every(key => words(expected[key]) && normalized.includes(' ' + words(expected[key]) + ' '));
}

export async function verifyMxHomeDelivery(page, config, info) {
  const section = page.locator(deliveryStep);
  let proof;
  const { checkout, address, entered } = await reachMxGuestStandardPayment(page, config,
    'mx.dst.home.' + Date.now() + '@example.com', {
      delivery: 'STANDARD_OR_NEXT_DAY',
      acceptProductConditions: true,
      waitForGroupDefaults: config.sku === 'SM-S936BDBMLTM',
      verifyDelivery: ({delivery, choices, conditions}) => test.step('Check the selected home service and any delivery terms', async () => {
        expect(choices.length).toBeGreaterThan(0);
        for (const {radio} of choices) await expect(radio).toBeChecked();
        // A different recipient and the optional recycling service are unrelated
        // to product terms. Do not consent to or select either of them.
        const boxes = section.getByRole('checkbox').filter({visible:true});
        const extras = section.getByRole('checkbox', {name:/^(?:¿Alguien más recibe\?|Recycling GRATIS\b)/i}).filter({visible:true});
        const count = await conditions.count();
        await expect(boxes).toHaveCount(count + await extras.count());
        for (const extra of await extras.all()) await expect(extra).not.toBeChecked();
        for (const box of await conditions.all()) {
          await expect(box).toHaveAccessibleName(/^Reconozco y acepto que el producto puede incluir detalles estéticos.*Términos y condiciones/i);
          await expect(box).toBeChecked();
        }
        await expect(section.getByRole('link', {name:/^Términos y condiciones$/i}).filter({visible:true})).toHaveCount(count);
        proof = {homeDelivery: true, delivery, groupCount: choices.length, productConditionsChecked: count};
        await info.attach('MX home delivery mode', {
          body: await choices[0].label.screenshot({animations:'disabled'}), contentType:'image/png',
        });
      }),
    });
  return test.step('Compare the collapsed delivery address with all six selected fields before payment', async () => {
    expect(proof?.homeDelivery).toBe(true);
    await checkout.validatePaymentPage({postalCode:entered.postalCode});
    await expect(section.locator('input[name="line2"]:visible')).toHaveCount(0);
    const summary = section.locator('.address-details__delivery-address .address__formatted-address:visible');
    await expect(summary).toBeVisible({timeout:30000});
    await expect.poll(async () => matchesDestination(await summary.innerText(), {...entered, ...address}),
      {message:'MX collapsed home destination must match the completed address.'}).toBe(true);
    const verified = {...proof, collapsedAddressValidated:true};
    await info.attach('MX verified home destination', {body:JSON.stringify(verified),contentType:'application/json'});
    return verified;
  });
}
