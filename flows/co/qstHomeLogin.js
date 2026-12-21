import { verifyHomeLogin } from '../smb/qstHomeLogin';

export function verifyCoHomeLogin(browser, cfg) {
  return verifyHomeLogin(browser, cfg, 'CO');
}
