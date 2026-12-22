import { test } from '@playwright/test';
import pe from '../../config/markets/pe';
import care from '../../utils/peDstPdpCare.cjs';
import { addConfiguredProductToPeCart } from './storefrontCheckout';
import cartCare from './cartCare.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';
import evidence from '../../reporting/evidence/evidenceContext';

export async function verifyPePdpCare(page, info) {
  const config = pe.getPeQstConfig();
  care.assertScope(info, config);
  await page.route('**/*', route => {
    const request = route.request();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame() &&
        !care.allowedPage(request.url(), config)) return route.abort('blockedbyclient');
    return route.fallback();
  });
  await test.step('Add the eligible product from the PE S2 PDP as a guest', async () => {
    await verifyDstGuestIdentity(page, config, 'PE');
    await addConfiguredProductToPeCart(page, config);
  });
  const proof = await test.step('Select Samsung Care+ in the S2 cart and verify the linked plan after reload',
    () => cartCare.addPeCare(page, config));
  const result = { market: 'PE', suite: 'DST', store: 'BASE_STORE', environment: 'S2',
    zephyrId: 'SAM-25071', productSource: 'PDP', serviceSource: 'CART', ...proof };
  evidence.recordBusinessEvidence(info, result);
  await info.attach('PE S2 Samsung Care+ added in cart', {
    body: JSON.stringify(result), contentType: 'application/json',
  });
}
