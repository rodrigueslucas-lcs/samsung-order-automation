const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function loadKibanaPassword({ env = process.env, platform = process.platform, decrypt, exists = fs.existsSync } = {}) {
  if (env.KIBANA_PASSWORD) return env.KIBANA_PASSWORD;
  if (platform !== 'win32') throw Error('KIBANA_CORPORATE_SECRET_REQUIRED');
  const file = path.resolve('playwright/.auth/kibana-credential.dpapi');
  if (!exists(file)) throw Error('KIBANA_CORPORATE_SECRET_REQUIRED');
  const command = `$s = Get-Content -Raw -LiteralPath '${file.replace(/'/g, "''")}' | ConvertTo-SecureString; $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p); $s.Dispose() }`;
  try {
    // A PowerShell 7 parent can pass its incompatible module path to Windows
    // PowerShell. Let that child resolve its own built-in Security module.
    const childEnv = { ...env }; delete childEnv.PSModulePath;
    const buffer = decrypt ? decrypt() : execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',command], { env: childEnv, windowsHide: true, timeout: 10000, stdio: ['ignore','pipe','pipe'] });
    const value = buffer.toString(); buffer.fill(0);
    if (!value) throw Error('empty');
    return value;
  } catch { throw Error('KIBANA_CORPORATE_SECRET_UNAVAILABLE'); }
}
module.exports = { loadKibanaPassword };
