import { runEppProfileDialog } from '../smb/dstEppProfileDialog';
import { fillCoAddress } from './dstBaseProfile';
import reminder from './notificationReminder.cjs';
import contract from '../../utils/coDstEppProfile.cjs';

export async function runCoEppProfile(browser, info) {
  await runEppProfileDialog(browser, info, contract, fillCoAddress, page => reminder.installCoNotificationReminder(page));
}
