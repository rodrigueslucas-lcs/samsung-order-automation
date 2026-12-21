const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os'); const crypto = require('node:crypto');
function leaseDirectory(env = process.env) { return path.resolve(env.AUTH_COORDINATION_DIR || path.join(env.ProgramData || env.PROGRAMDATA || os.tmpdir(), 'SamsungSMB', 'AuthLeases')); }
function windowsStartMs(pid) {
  if (process.platform !== 'win32' || pid === process.pid || !Number.isSafeInteger(pid) || pid <= 0) return null;
  const shell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const value = require('node:child_process').execFileSync(shell, [
    '-NoProfile', '-NonInteractive', '-Command',
    `$ErrorActionPreference='Stop'; $all=[Diagnostics.Process]::GetProcesses(); if ($all.Id -notcontains $PID) {exit 1}; if ($all.Id -notcontains ${pid}) {'ABSENT'} else { $p=Get-Process -Id ${pid}; if ($p.StartTime) { ([DateTimeOffset]$p.StartTime).ToUnixTimeMilliseconds() } }`
  ], { windowsHide: true, encoding: 'utf8', timeout: 12000, stdio: ['ignore', 'pipe', 'ignore'] });
  return value.trim() === 'ABSENT' ? 'ABSENT' : Number(value.trim()) || null;
}
function processAlive(pid, {probe = id => process.kill(id, 0), inspect = windowsStartMs} = {}) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return true;
  try { probe(pid); return true; }
  catch (error) {
    if (error.code === 'ESRCH') return false;
    // Windows can keep an exited process object open after the PID has
    // disappeared from the system process list. EPERM alone proves nothing.
    if (error.code !== 'EPERM') return true;
    try { return inspect(pid) !== 'ABSENT'; } catch { return true; }
  }
}
function memberAlive(file, token, alive, startedAt) {
  try {
    const member = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (member.token !== token || !Number.isSafeInteger(member.pid) || member.pid <= 0) return true;
    if (!alive(member.pid)) return false;
    // An unrelated Windows process can inherit a dead child's PID on the same boot.
    // Never infer death from the age of the lock or an inaccessible process.
    const registered = fs.statSync(file).mtimeMs;
    const start = startedAt(member.pid);
    return start !== 'ABSENT' && !(Number.isFinite(start) && start > registered + 5000);
  } catch { return true; }
}
function ownerAlive(folder, current, alive, bootStartedAt = Date.now() - os.uptime() * 1000, startedAt = windowsStartMs) {
  // PIDs are recycled after Windows reboot. A process with today's same PID
  // cannot own yesterday's lease. Require the owner AND every registration
  // to predate the actual OS boot; any post-boot member still blocks takeover.
  const members = path.join(folder, 'members');
  const beforeBoot = file => { try { return fs.statSync(file).mtimeMs < bootStartedAt - 5000; } catch { return false; } };
  if (Number.isFinite(bootStartedAt) && beforeBoot(path.join(folder, 'owner.json')) &&
      (!fs.existsSync(members) || fs.readdirSync(members).every(name => beforeBoot(path.join(members, name))))) return false;
  if (alive(current.pid)) return true;
  if (!fs.existsSync(members)) return false;
  return fs.readdirSync(members).some(name => memberAlive(path.join(members, name), current.token, alive, startedAt));
}
function busy(owner) {
  const error = new Error('Auth market/profile is occupied or its owner cannot be verified.');
  error.code = 'AUTH_BUSY';
  if (owner?.hostname === os.hostname() && owner.purpose === 'keepalive') error.keepAlive = true;
  return error;
}
function acquireMarketLease(market, environment, { purpose, env = process.env, directory = leaseDirectory(env), pid = process.pid, bootStartedAt = Date.now() - os.uptime() * 1000, startedAt = windowsStartMs, alive = processAlive } = {}) {
  if (!['mx','pe','co','cl'].includes(market) || !['S1','S2'].includes(environment)) throw new Error('Invalid auth market lease identity.');
  fs.mkdirSync(directory, { recursive: true });
  const folder = path.join(directory, `${environment.toLowerCase()}-${market}.lock`);
  const file = path.join(folder, 'owner.json');
  let current;
  if (fs.existsSync(folder)) {
    try { current = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw busy(); }
    if (env.AUTH_MARKET_LEASE === current.token && current.hostname === os.hostname() && ownerAlive(folder, current, alive, bootStartedAt)) {
      const release = () => {}; release.env = { AUTH_MARKET_LEASE: current.token, AUTH_COORDINATION_DIR: directory, AUTH_MARKET_LEASE_MARKET: market, AUTH_MARKET_LEASE_ENVIRONMENT: environment }; return release;
    }
    if (current.hostname !== os.hostname() || !Number.isInteger(current.pid)) throw busy();
    if (ownerAlive(folder, current, alive, bootStartedAt, startedAt)) throw busy(current);
    // Exclusive reaper prevents two contenders from deleting a newly acquired lease.
    const reaper = `${folder}.reap`;
    try { fs.mkdirSync(reaper); } catch { throw busy(); }
    try {
      const latest = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (latest.token !== current.token || ownerAlive(folder, latest, alive, bootStartedAt, startedAt)) throw busy();
      const members = path.join(folder, 'members');
      if (fs.existsSync(members)) { for (const name of fs.readdirSync(members)) fs.unlinkSync(path.join(members, name)); fs.rmdirSync(members); }
      fs.unlinkSync(file); fs.rmdirSync(folder);
    } finally { fs.rmdirSync(reaper); }
  }
  try { fs.mkdirSync(folder); } catch (e) { if (e.code === 'EEXIST') throw busy(); throw e; }
  fs.mkdirSync(path.join(folder, 'members'));
  const owner = { pid, hostname: os.hostname(), token: crypto.randomUUID() };
  if (purpose === 'keepalive' || purpose === 'refresh') owner.purpose = purpose;
  try { fs.writeFileSync(file, JSON.stringify(owner), { flag: 'wx', mode: 0o600 }); } catch (e) { fs.rmdirSync(path.join(folder, 'members')); fs.rmdirSync(folder); throw e; }
  const release = () => {
    try {
      const latest = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (latest.token !== owner.token) return;
      const members = path.join(folder, 'members');
      for (const name of fs.readdirSync(members)) {
        const memberFile = path.join(members, name);
        // Fatal process exits can skip JS exit listeners. Only proven-dead
        // children of this exact lease can be removed during release.
        if (memberAlive(memberFile, owner.token, alive, startedAt)) throw busy();
        fs.unlinkSync(memberFile);
      }
      fs.rmdirSync(members);
      fs.unlinkSync(file);
      fs.rmdirSync(folder);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  };

  release.env = { AUTH_MARKET_LEASE: owner.token, AUTH_COORDINATION_DIR: directory, AUTH_MARKET_LEASE_MARKET: market, AUTH_MARKET_LEASE_ENVIRONMENT: environment }; return release;
}
function registerLeaseProcess(env = process.env, pid = process.pid) {
  if (!env.AUTH_MARKET_LEASE) return () => {};
  if (!['mx','pe','co','cl'].includes(env.AUTH_MARKET_LEASE_MARKET) || !['S1','S2'].includes(env.AUTH_MARKET_LEASE_ENVIRONMENT)) throw busy();
  const folder = path.join(leaseDirectory(env), String(env.AUTH_MARKET_LEASE_ENVIRONMENT).toLowerCase() + '-' + env.AUTH_MARKET_LEASE_MARKET + '.lock');
  const owner = JSON.parse(fs.readFileSync(path.join(folder, 'owner.json'), 'utf8'));
  const alive = processAlive;
  if (owner.token !== env.AUTH_MARKET_LEASE || owner.hostname !== os.hostname() || !ownerAlive(folder, owner, alive)) throw busy();
  const member = path.join(folder, 'members', pid + '-' + crypto.randomUUID() + '.json');
  fs.writeFileSync(member, JSON.stringify({pid, token:owner.token}), {flag:'wx', mode:0o600});
  return () => { try { fs.unlinkSync(member); } catch (e) { if (e.code !== 'ENOENT') throw e; } };
}
module.exports = { acquireMarketLease, leaseDirectory, registerLeaseProcess, processAlive };
