import { expect, test } from '@playwright/test';
import evidence from '../../reporting/evidence/evidenceContext';

// Zephyr requires visibility only. Do not open a survey or submit feedback.
const opinionLabel = /^(?:Give us your opinion|Danos tu opini[oó]n|D[eé]janos tu opini[oó]n|Comparte tu opini[oó]n|Cu[eé]ntanos tu opini[oó]n)[.!]?$/i;

export function verifyClGuestOpinion(page, info, orderCode) {
  return test.step('Verify the opinion action on the same confirmed CL order', async () => {
    expect(orderCode).toMatch(/^CL\d{6}-\d{8}$/);
    const receipt = url => url.origin === 'https://stg2.shop.samsung.com' &&
      /^\/cl\/.*(?:confirmation|confirmacion|checkout\/order|success)/i.test(url.pathname);
    expect(receipt(new URL(page.url()))).toBe(true);
    const order = page.getByText(orderCode, { exact:false }).first();
    await expect(order).toBeVisible();
    const main = page.getByRole('main');
    const action = main.getByRole('button', { name:opinionLabel })
      .or(main.getByRole('link', { name:opinionLabel })).filter({ visible:true });
    try {
      await expect(action, 'The CL receipt must offer Give us your opinion').toBeVisible({ timeout:30000 });
    } catch (error) {
      // Retain only public controls, never a full receipt or customer data.
      if (receipt(new URL(page.url())) && await order.isVisible()) {
        const actions = main.locator('button:visible, [role=button]:visible, a:visible');
        const body = await actions.evaluateAll(nodes => nodes.map(node => {
          const label = (node.getAttribute('aria-label') || node.innerText || '').trim();
          return { tag:node.tagName, action:/^(Ver mi pedido|Cont[aá]ctanos|Saber m[aá]s|Mis productos)$/i.test(label)
            ? label : '[redacted]' };
        }));
        await info.attach('CL visible confirmation actions', { body:JSON.stringify(body), contentType:'application/json' });
      }
      throw error;
    }
    await expect(page).toHaveURL(receipt);
    await expect(order).toBeVisible();
    await info.attach('CL opinion action', { body:await action.screenshot({ animations:'disabled' }), contentType:'image/png' });
    evidence.recordBusinessEvidence(info, { suite:'DST', market:'CL', environment:'S2', store:'BASE_STORE',
      zephyrId:'SAM-24828', orderCode, opinionActionVisible:true });
  });
}
