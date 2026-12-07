import { withDstGuestScenario } from './dstGuestRewards';
import { prepareMxQstCart } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import { addConfiguredProductToPeCart } from '../pe/storefrontCheckout';

export async function withDstGuestCart(browser, info, market, id, run) {
  const ids = { MX: ['SAM-24976','SAM-24977'], PE: ['SAM-25067','SAM-25078'] };
  if (!ids[market]?.includes(id)) throw new Error('DST_GUEST_CART_SCOPE_NOT_REVIEWED');
  return withDstGuestScenario(browser, info, market, id, (page, config) => run({ page, config,
    addCart: () => market === 'MX' ? prepareMxQstCart(page, config) : addConfiguredProductToPeCart(page, config),
  }));
}
