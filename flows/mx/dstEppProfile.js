import { runEppProfileDialog } from '../smb/dstEppProfileDialog';
import { fillMxAddress } from './dstBaseProfile';
import contract from '../../utils/mxDstEppProfile.cjs';

export async function runMxEppProfile(browser, info) {
  await runEppProfileDialog(browser, info, contract, fillMxAddress);
}
