import { runEppCartLogout } from '../smb/dstEppCartLogout';

export async function runCoEppCartLogout(browser, info) {
  await runEppCartLogout(browser, info, 'CO');
}
