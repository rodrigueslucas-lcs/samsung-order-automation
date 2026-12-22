import { test as fresh } from '@playwright/test';
import { test as restored } from '../../utils/eppTestFixtures';
import config from '../../config/markets/epp';
import { validateEppLogin } from '../eppStorefront';
import { runEppLogin } from './dstEppLogin';
import policy from './dstEppLogin.cjs';

// Select the fixture at declaration time. The campaign's automatic fixtures
// would otherwise load and persist a saved session before the test body runs.
export function qstEppLoginTest(market) {
  if (process.env.QST_DIRECT_EPP_LOGIN_ID === policy.forQst(market).id) {
    return fresh.extend({
      runLogin: async ({ browser }, use, info) => {
        await use(() => runEppLogin(browser, info, market, 'QST'));
      },
    });
  }
  return restored.extend({
    runLogin: async ({ page }, use) => {
      await use(() => validateEppLogin(page, config.getEppConfig(market)));
    },
  });
}
