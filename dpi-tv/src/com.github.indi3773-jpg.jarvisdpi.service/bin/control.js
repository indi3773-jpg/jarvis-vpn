'use strict';

const childProcess = require('child_process');
const dns = require('dns');
const fs = require('fs');
const net = require('net');
const path = require('path');
const strategy = require('./strategy');
const probe = require('./probe');

const DATA = '/tmp/jarvisdpi-tv';
const PREFS = '/var/prefs/com.github.indi3773-jpg.jarvisdpi';
const SETTINGS_FILE = path.join(PREFS, 'settings.json');
const DEFAULTS_FILE = path.join(__dirname, '..', 'defaults.json');
const RUNTIME_FILE = path.join(DATA, 'config.json');
const STATUS_FILE = path.join(DATA, 'status.json');
const SCAN_FILE = path.join(DATA, 'scan.json');
const HOST_RESOLV = '/var/lib/misc/resolv.conf';
const YOUTUBE_RESOLV = '/var/palm/jail/youtube.leanback.v4/etc/resolv.conf';
const JARVIS_STATUS = '/tmp/jarvis-dpi/status.json';
const AUTOSTART_DIR = '/var/lib/webosbrew/init.d';
const AUTOSTART_FILE = path.join(AUTOSTART_DIR, '99-jarvisdpi-tv');
const AUTOSTART_MARKER = 'Jarvis DPI TV autostart';

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    return fallback;
  }
}

function ensureDir(directory) {
  if (fs.existsSync(directory)) return;
  const parent = path.dirname(directory);
  if (parent && parent !== directory) ensureDir(parent);
  fs.mkdirSync(directory);
}

function writeJson(file, value) {
  ensureDir(path.dirname(file));
  const temporary = file + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(value, null, 2));
  fs.renameSync(temporary, file);
}

function defaultSettings() {
  return readJson(DEFAULTS_FILE, {});
}

function validDnsAddress(value) {
  return !!net.isIP(value) || /^(?=.{4,253}$)([A-Za-z0-9-]{1,63}\.)+[A-Za-z]{2,63}$/.test(value);
}

function normalizeSettings(input) {
  const defaults = defaultSettings();
  const value = input || {};
  if (value.schema !== undefined && value.schema !== 1) throw new Error('Unsupported settings schema');
  const settings = {
    schema: 1,
    activeStrategy: strategy.validateStrategy(value.activeStrategy === undefined ? defaults.activeStrategy : value.activeStrategy),
    customStrategies: [],
    favorites: Array.isArray(value.favorites) ? value.favorites.filter(function (item) { return typeof item === 'string'; }).slice(0, 200) : [],
    dns: {
      preset: typeof value.dns && typeof value.dns.preset === 'string' ? value.dns.preset.slice(0, 60) : defaults.dns.preset,
      custom: typeof value.dns && typeof value.dns.custom === 'string' ? value.dns.custom.trim().slice(0, 253) : ''
    },
    performanceMode: value.performanceMode === undefined ? defaults.performanceMode : !!value.performanceMode,
    liteAnimations: value.liteAnimations === undefined ? defaults.liteAnimations : !!value.liteAnimations,
    scanResults: []
  };

  if (settings.dns.preset === 'custom' && !validDnsAddress(settings.dns.custom)) {
    throw new Error('Invalid custom DNS address');
  }

  if (Array.isArray(value.customStrategies)) {
    value.customStrategies.slice(0, 50).forEach(function (item) {
      if (!item || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(item.id)) throw new Error('Invalid custom strategy id');
      settings.customStrategies.push({
        id: item.id,
        name: typeof item.name === 'string' ? item.name.trim().slice(0, 60) || 'Custom' : 'Custom',
        args: strategy.validateStrategy(item.args)
      });
    });
  }

  if (Array.isArray(value.scanResults)) {
    settings.scanResults = value.scanResults.slice(0, 200).map(function (item) {
      return {
        strategy: typeof item.strategy === 'string' ? item.strategy.slice(0, 2048) : '',
        ok: !!item.ok,
        latency: typeof item.latency === 'number' ? item.latency : null,
        http: typeof item.http === 'number' ? item.http : 0,
        error: typeof item.error === 'string' ? item.error.slice(0, 500) : '',
        checkedAt: typeof item.checkedAt === 'string' ? item.checkedAt : ''
      };
    });
  }
  return settings;
}

function ensureSettings() {
  if (!fs.existsSync(SETTINGS_FILE)) {
    const fresh = defaultSettings();
    writeJson(SETTINGS_FILE, fresh);
    return normalizeSettings(fresh);
  }
  const raw = readJson(SETTINGS_FILE, null);
  const settings = normalizeSettings(raw);
  if (JSON.stringify(settings) !== JSON.stringify(raw)) writeJson(SETTINGS_FILE, settings);
  return settings;
}

function decodePayload(payload) {
  if (!payload || payload.length > 250000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) throw new Error('Invalid payload');
  return JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
}

function pidAlive(pid) {
  if (!pid || isNaN(Number(pid))) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch (error) {
    return false;
  }
}

function pidMatches(file, marker) {
  try {
    const pid = fs.readFileSync(file, 'utf8').trim();
    if (!pidAlive(pid)) return false;
    const command = fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').replace(/\0/g, ' ');
    return command.indexOf(marker) >= 0;
  } catch (error) {
    return false;
  }
}

function otherTransportRunning() {
  const state = readJson(JARVIS_STATUS, null);
  if (state && state.running && pidAlive(state.pid)) return true;
  return pidMatches('/tmp/jarvis-dpi/node.pid', 'com.jarvis.dpi.service/bin/node-proxy.js');
}

function shellQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

function autostartInfo() {
  let supported = false;
  let enabled = false;
  try {
    supported = fs.statSync(AUTOSTART_DIR).isDirectory();
    fs.accessSync(AUTOSTART_DIR, fs.constants.W_OK);
  } catch (error) {
    supported = false;
  }
  try {
    enabled = supported && fs.readFileSync(AUTOSTART_FILE, 'utf8').indexOf(AUTOSTART_MARKER) >= 0;
  } catch (error) {}
  return { supported: supported, enabled: enabled, path: AUTOSTART_FILE };
}

function autostartScript() {
  const start = path.join(__dirname, 'start.sh');
  return [
    '#!/bin/sh',
    '# ' + AUTOSTART_MARKER,
    'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    'export PATH',
    'mkdir -p /tmp/jarvisdpi-tv',
    '(',
    '  i=0',
    '  while [ "$i" -lt 60 ]; do',
    '    ip route 2>/dev/null | grep -q "^default" && break',
    '    sleep 2',
    '    i=$((i+1))',
    '  done',
    '  if ! ip route 2>/dev/null | grep -q "^default"; then',
    '    echo "$(date) Network unavailable, skip"',
    '    exit 0',
    '  fi',
    '  if [ -f /tmp/jarvis-dpi/status.json ] && grep -q \'"running":true\' /tmp/jarvis-dpi/status.json 2>/dev/null; then',
    '    echo "$(date) Other DPI transport active, skip"',
    '    exit 0',
    '  fi',
    '  if [ -f /tmp/jarvisdpi-tv/status.json ] && grep -q \'"running":true\' /tmp/jarvisdpi-tv/status.json 2>/dev/null; then',
    '    exit 0',
    '  fi',
    '  if [ -x ' + shellQuote(start) + ' ]; then',
    '    /bin/sh ' + shellQuote(start),
    '  fi',
    ') >> /tmp/jarvisdpi-tv/autostart.log 2>&1 &',
    'exit 0',
    ''
  ].join('\n');
}

function enableAutostart() {
  const info = autostartInfo();
  if (!info.supported) throw new Error('Автозапуск недоступен: нет Homebrew init.d');
  if (fs.existsSync(AUTOSTART_FILE)) {
    const current = fs.readFileSync(AUTOSTART_FILE, 'utf8');
    if (current.indexOf(AUTOSTART_MARKER) < 0) throw new Error('Файл автозапуска занят другим приложением');
  }
  const temporary = AUTOSTART_FILE + '.tmp';
  try {
    fs.writeFileSync(temporary, autostartScript(), { mode: 0o755 });
    fs.chmodSync(temporary, 0o755);
    fs.renameSync(temporary, AUTOSTART_FILE);
    fs.chmodSync(AUTOSTART_FILE, 0o755);
  } catch (error) {
    try { fs.unlinkSync(temporary); } catch (ignore) {}
    throw new Error('Не удалось включить автозапуск: ' + error.message);
  }
  return { ok: true, autostart: autostartInfo() };
}

function disableAutostart() {
  if (fs.existsSync(AUTOSTART_FILE)) {
    const current = fs.readFileSync(AUTOSTART_FILE, 'utf8');
    if (current.indexOf(AUTOSTART_MARKER) < 0) throw new Error('Файл автозапуска занят другим приложением');
    fs.unlinkSync(AUTOSTART_FILE);
  }
  return { ok: true, autostart: autostartInfo() };
}

function hexIp(value) {
  if (!/^[0-9A-Fa-f]{8}$/.test(value)) return '';
  const bytes = [6, 4, 2, 0].map(function (offset) { return parseInt(value.substr(offset, 2), 16); });
  return bytes.join('.');
}

function networkInfo() {
  let gateway = '';
  let iface = '';
  let bestMetric = Infinity;
  try {
    const lines = fs.readFileSync('/proc/net/route', 'utf8').trim().split(/\r?\n/).slice(1);
    lines.forEach(function (line) {
      const fields = line.trim().split(/\s+/);
      if (fields.length < 8 || fields[1] !== '00000000') return;
      const metric = parseInt(fields[6], 10) || 0;
      if (metric < bestMetric) {
        bestMetric = metric;
        gateway = hexIp(fields[2]);
        iface = fields[0];
      }
    });
  } catch (error) {}
  return { gateway: gateway, iface: iface, key: gateway || 'unknown', name: gateway ? 'Сеть ' + gateway : 'Сеть не определена' };
}

function nameservers(file) {
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).map(function (line) {
      const match = /^\s*nameserver\s+([^\s#]+)/.exec(line);
      return match ? match[1] : '';
    }).filter(Boolean);
  } catch (error) {
    return [];
  }
}

function cleanNameservers(list) {
  return list.filter(function (address) { return address !== '127.0.0.2'; });
}

function originalDns() {
  const saved = cleanNameservers(nameservers(path.join(DATA, 'original.resolv.conf')));
  if (saved.length) return saved;
  const host = cleanNameservers(nameservers(HOST_RESOLV));
  if (host.length) return host;
  const network = networkInfo();
  return network.gateway ? [network.gateway] : [];
}

function mounts() {
  try {
    return fs.readFileSync('/proc/mounts', 'utf8').split(/\r?\n/).map(function (line) {
      const fields = line.split(/\s+/);
      return { source: fields[0], target: fields[1] };
    }).filter(function (item) { return item.target; });
  } catch (error) {
    return [];
  }
}

function mountPresent(target) {
  return mounts().some(function (item) { return item.target === target; });
}

function ownMount(target) {
  return fs.existsSync(path.join(DATA, 'dns.bind.active')) && mountPresent(target);
}

function dnsSelection(value, network) {
  if (value.preset === 'router') {
    const address = network.gateway || originalDns()[0];
    if (!address) throw new Error('Router DNS is unavailable');
    return { preset: 'router', label: 'Роутер ' + address, address: address };
  }
  if (value.preset === 'custom') {
    if (!validDnsAddress(value.custom)) throw new Error('Invalid custom DNS address');
    return { preset: 'custom', label: value.custom, address: value.custom };
  }
  return { preset: value.preset, label: value.preset, address: value.preset };
}

function selectedDns(settings, network) {
  return dnsSelection(settings.dns, network);
}

function resolveDnsAddress(address) {
  return new Promise(function (resolve, reject) {
    if (net.isIP(address)) {
      resolve(address);
      return;
    }
    dns.lookup(address, { family: 4 }, function (error, found) {
      if (error || !found) reject(error || new Error('DNS address did not resolve'));
      else resolve(found);
    });
  });
}

async function prepare() {
  const settings = ensureSettings();
  const network = networkInfo();
  if (otherTransportRunning()) throw new Error('Сначала выключите другой DPI-транспорт');
  const activeMounts = mounts();
  [HOST_RESOLV, YOUTUBE_RESOLV].forEach(function (target) {
    if (activeMounts.some(function (item) { return item.target === target; }) && !ownMount(target)) {
      throw new Error('DNS уже изменён другим транспортом');
    }
  });

  const activeStrategy = settings.activeStrategy;
  const dnsSelection = selectedDns(settings, network);
  const dnsAddress = await resolveDnsAddress(dnsSelection.address);
  const savedDnsPath = path.join(DATA, 'original.resolv.conf');
  const currentNameservers = cleanNameservers(nameservers(HOST_RESOLV));
  const savedNameservers = cleanNameservers(nameservers(savedDnsPath));
  if (!savedNameservers.length && currentNameservers.length) {
    fs.writeFileSync(savedDnsPath, currentNameservers.map(function (address) { return 'nameserver ' + address; }).join('\n') + '\n');
  }

  const config = {
    version: '1.2.1',
    transport: 'dns-sni',
    mode: 'youtube',
    dnsHost: '127.0.0.2',
    dnsPort: 53,
    httpPort: 80,
    httpsPort: 443,
    upstreamDns: [dnsAddress],
    upstreamDnsLabel: dnsSelection.label,
    proxyHost: '127.0.0.1',
    proxyPort: 1080,
    statusFile: STATUS_FILE,
    activeStrategy: strategy.validateStrategy(activeStrategy),
    network: network,
    domains: [
      'youtube.com', 'youtu.be', 'youtube-nocookie.com', 'googlevideo.com', 'ytimg.com',
      'ggpht.com', 'gstatic.com', 'google.com', 'googleapis.com', 'googleusercontent.com',
      'googlesyndication.com', 'googleadservices.com', 'gvt1.com', 'gvt2.com'
    ]
  };
  writeJson(RUNTIME_FILE, config);
  writeJson(path.join(DATA, 'selected.json'), {
    network: network,
    strategy: config.activeStrategy,
    dns: dnsSelection.label
  });
  return { ok: true, network: network, strategy: config.activeStrategy, dns: dnsSelection.label };
}

async function status() {
  const settings = ensureSettings();
  const network = networkInfo();
  const runtime = readJson(RUNTIME_FILE, null);
  const state = readJson(STATUS_FILE, null);
  const nodeAlive = !!(state && state.running && pidAlive(state.pid));
  const byeAlive = pidMatches(path.join(DATA, 'byedpi.pid'), 'com.github.indi3773-jpg.jarvisdpi.service/bin/ciadpi-armv7l');
  const hostMounted = ownMount(HOST_RESOLV);
  const youtubeRequired = fs.existsSync(YOUTUBE_RESOLV);
  const youtubeMounted = ownMount(YOUTUBE_RESOLV);
  const running = nodeAlive && byeAlive && hostMounted && (!youtubeRequired || youtubeMounted);
  return {
    running: running,
    version: '1.2.1',
    transport: 'dns-sni',
    mode: 'youtube',
    network: network,
    activeStrategy: runtime ? runtime.activeStrategy : settings.activeStrategy,
    upstreamDns: runtime ? runtime.upstreamDnsLabel : selectedDns(settings, network).label,
    routerDns: originalDns(),
    dnsMounted: hostMounted,
    youtubeDnsMounted: youtubeMounted,
    nodePid: state ? state.pid : null,
    startedAt: state ? state.startedAt : null,
    error: state && state.error ? state.error : '',
    otherTransportRunning: otherTransportRunning(),
    autostart: autostartInfo()
  };
}

function readTail(file, lines) {
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(-lines).join('\n');
  } catch (error) {
    return '';
  }
}

async function diagnostics() {
  const current = await status();
  current.proxyLog = readTail(path.join(DATA, 'proxy.log'), 80);
  current.byedpiLog = readTail(path.join(DATA, 'byedpi.log'), 80);
  current.errorLog = readTail(path.join(DATA, 'error.log'), 40);
  current.scan = readJson(SCAN_FILE, null);
  return current;
}

function latency() {
  return new Promise(function (resolve) {
    const network = networkInfo();
    if (!network.gateway) {
      resolve({ ok: false, ms: null, error: 'Gateway is unavailable' });
      return;
    }
    const result = childProcess.spawnSync('ping', ['-c', '1', '-W', '1', network.gateway], { encoding: 'utf8', timeout: 2500 });
    const output = String(result.stdout || '') + String(result.stderr || '');
    const match = /time[=<]([0-9.]+)\s*ms/.exec(output);
    if (!result.error && result.status === 0 && match) resolve({ ok: true, ms: Math.round(parseFloat(match[1]) * 10) / 10 });
    else resolve({ ok: false, ms: null, error: 'Ping unavailable' });
  });
}

async function dnsCheck(draft) {
  const network = networkInfo();
  let value;
  if (draft) {
    if (typeof draft.preset !== 'string' || !draft.preset) throw new Error('Invalid DNS preset');
    value = {
      preset: draft.preset.slice(0, 60),
      custom: typeof draft.custom === 'string' ? draft.custom.trim().slice(0, 253) : ''
    };
  } else {
    const settings = ensureSettings();
    value = settings.dns;
  }
  const selection = dnsSelection(value, network);
  const address = await resolveDnsAddress(selection.address);
  const resolver = new dns.Resolver();
  resolver.setServers([address]);
  const hosts = ['www.youtube.com', 'kinopoisk.ru'];
  const results = [];
  for (const host of hosts) {
    const value = await new Promise(function (resolve) {
      let done = false;
      const timer = setTimeout(function () {
        if (done) return;
        done = true;
        resolve({ ok: false, error: 'DNS timeout' });
      }, 4000);
      resolver.resolve4(host, function (error, addresses) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (error || !addresses || !addresses.length) resolve({ ok: false, error: error ? error.message : 'No A record' });
        else resolve({ ok: true, addresses: addresses });
      });
    });
    results.push({ host: host, address: value.addresses, ok: value.ok, error: value.error || '' });
  }
  return { ok: results.every(function (item) { return item.ok; }), dns: selection.label, server: address, results: results };
}

async function probeOptions() {
  const settings = ensureSettings();
  const network = networkInfo();
  const selection = selectedDns(settings, network);
  const address = await resolveDnsAddress(selection.address);
  return { upstreamDns: [address] };
}

async function verifyOne(command) {
  const options = await probeOptions();
  return new Promise(function (resolve) {
    probe.runProbe(strategy.validateStrategy(command), options, function (result) {
      result.checkedAt = new Date().toISOString();
      resolve(result);
    });
  });
}

async function startScan(list) {
  if (!Array.isArray(list) || !list.length || list.length > 100) throw new Error('Scan accepts 1..100 strategies');
  const unique = [];
  list.forEach(function (item) {
    const value = strategy.validateStrategy(item);
    if (unique.indexOf(value) < 0) unique.push(value);
  });
  const options = await probeOptions();
  ensureDir(DATA);
  writeJson(path.join(DATA, 'scan-input.json'), { strategies: unique, upstreamDns: options.upstreamDns, startedAt: new Date().toISOString() });
  writeJson(SCAN_FILE, { running: true, startedAt: new Date().toISOString(), total: unique.length, completed: 0, results: [], ranked: [] });
  const log = fs.openSync(path.join(DATA, 'scan.log'), 'a');
  const child = childProcess.spawn(process.execPath, [path.join(__dirname, 'scan.js')], {
    detached: true,
    stdio: ['ignore', log, log]
  });
  child.unref();
  fs.closeSync(log);
  fs.writeFileSync(path.join(DATA, 'scan.pid'), String(child.pid) + '\n');
  return { ok: true, pid: child.pid, total: unique.length };
}

function stopScan() {
  let pid = '';
  try { pid = fs.readFileSync(path.join(DATA, 'scan.pid'), 'utf8').trim(); } catch (ignore) {}
  if (pid && pidMatches(path.join(DATA, 'scan.pid'), path.join(__dirname, 'scan.js'))) process.kill(Number(pid), 'SIGTERM');
  try { fs.unlinkSync(path.join(DATA, 'scan.pid')); } catch (ignore) {}
  const state = readJson(SCAN_FILE, { running: false, results: [], ranked: [] });
  state.running = false;
  state.updatedAt = new Date().toISOString();
  writeJson(SCAN_FILE, state);
  return { ok: true };
}

function reset() {
  try { fs.unlinkSync(SETTINGS_FILE); } catch (ignore) {}
  const settings = ensureSettings();
  return { ok: true, settings: settings };
}

function launchYoutube() {
  const payload = JSON.stringify({ id: 'youtube.leanback.v4' });
  const result = childProcess.spawnSync('luna-send', ['-n', '1', 'luna://com.webos.applicationManager/launch', payload], { encoding: 'utf8', timeout: 10000 });
  const output = String(result.stdout || '') + String(result.stderr || '');
  if (result.error || result.status !== 0 || output.indexOf('"returnValue":true') < 0) {
    throw new Error(result.error ? result.error.message : 'YouTube launch failed: ' + output.trim());
  }
  return { ok: true, output: output.trim() };
}

async function main() {
  const action = process.argv[2] || 'status';
  const payload = process.argv[3] || '';
  let result;
  if (action === 'prepare') result = await prepare();
  else if (action === 'status') result = await status();
  else if (action === 'diagnostics') result = await diagnostics();
  else if (action === 'get-settings') {
    const settings = ensureSettings();
    result = { settings: settings, network: networkInfo(), autostart: autostartInfo() };
  } else if (action === 'configure') {
    const settings = normalizeSettings(decodePayload(payload));
    writeJson(SETTINGS_FILE, settings);
    const current = await status();
    result = { ok: true, settings: settings, restartRequired: current.running };
  } else if (action === 'latency') result = await latency();
  else if (action === 'dns-check') result = await dnsCheck(payload ? decodePayload(payload) : null);
  else if (action === 'verify') result = await verifyOne(decodePayload(payload));
  else if (action === 'scan-start') result = await startScan(decodePayload(payload));
  else if (action === 'scan-status') result = readJson(SCAN_FILE, { running: false, total: 0, completed: 0, results: [], ranked: [] });
  else if (action === 'scan-stop') result = stopScan();
  else if (action === 'reset') result = reset();
  else if (action === 'autostart-enable') result = enableAutostart();
  else if (action === 'autostart-disable') result = disableAutostart();
  else if (action === 'launch-youtube') result = launchYoutube();
  else throw new Error('Unknown action: ' + action);
  process.stdout.write(JSON.stringify(result));
}

main().catch(function (error) {
  process.stderr.write(error.message + '\n');
  process.exit(1);
});
