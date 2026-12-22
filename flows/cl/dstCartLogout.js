import cl from '../../config/markets/cl';
import contract from '../../utils/clDstCartLogout.cjs';
import credentials from '../../utils/clSamsungCredentials';
import { runCartLogout } from '../smb/dstCartLogout';

export async function runClCartLogout(browser, info) {
  await runCartLogout(browser, info, contract, cl.getClQstConfig(), () => ({
    outgoing: credentials.readClSamsungCredentials('second'),
    incoming: credentials.readClSamsungCredentials('primary'),
  }));
}
