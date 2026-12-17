import { addConfiguredProductToCoCart } from '../../tests/markets/co/qst/base-store/coQstFlows';
import { withDstGuestScenario } from './dstGuestRewards';
import { prepareMxQstCart } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import { addConfiguredProductToPeCart } from '../pe/storefrontCheckout';

export async function withDstGuestCart(browser, info, market, id, run) {
  const ids = { CO: ['SAM-24887','SAM-24888'], MX: ['SAM-24976','SAM-24977'], PE: ['SAM-25067','SAM-25078'] };
  if (!ids[market]?.includes(id)) throw new Error('DST_GUEST_CART_SCOPE_NOT_REVIEWED');
  return withDstGuestScenario(browser, info, market, id, async (page, base) => {
    const config = id === 'SAM-24977' && base.environment === 'S2' &&
      !process.env.MX_QST_SKU && !process.env.MX_SMOKE_SKU && !process.env.MX_SMOKE_PDP_URL
      ? { ...base, sku: 'SM-S936BDBMLTM', pdpUrl: new URL('/mx/p/SM-S936BDBMLTM', base.baseUrl) } : base;
    try {
      const add = { MX: prepareMxQstCart, PE: addConfiguredProductToPeCart, CO: addConfiguredProductToCoCart }[market];
      return await run({ page, config, addCart: () => add(page, config) });
    } finally {
      if (['SAM-24977','SAM-24888'].includes(id) && !page.isClosed() && page.url().split('?')[0] === config.cartUrl.href) {
        const main = page.getByRole('main');
        if (await main.getByText(config.sku, { exact: true }).first().isVisible().catch(() => false)) {
          const image = await main.screenshot({ mask: [main.locator('input,iframe')], animations: 'disabled', timeout: 7000 }).catch(() => null);
          if (image) await info.attach(market + ' BOGO cart', { body: image, contentType: 'image/png' });
        }
      }
    }
  });
}
