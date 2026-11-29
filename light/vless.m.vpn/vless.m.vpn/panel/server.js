'use strict';

var http = require('http');
var https = require('https');
var fs = require('fs');
var path = require('path');
var cp = require('child_process');
var dns = require('dns');
var net = require('net');
var urlModule = require('url');
var zlib = require('zlib');
var crypto = require('crypto');

var APP_DIR = path.resolve(__dirname, '..');
var CORE = path.join(APP_DIR, 'xray-core');
var PANEL_DIR = __dirname;
var CFG = path.join(CORE, 'Sss.json');
var SAVE = path.join(APP_DIR, 'save_data');
var RUNTIME = '/tmp/vless_m_vpn';
var PORT = 8099;
var XRAY = path.join(CORE, 'xray');
var TUN2SOCKS = path.join(CORE, 'tun2socks');
var LINK_FILE = path.join(SAVE, 'current_link.txt');
var HISTORY_FILE = path.join(SAVE, 'history.json');
var SUB_FILE = path.join(SAVE, 'subscription.json');
var HWID_FILE = path.join(SAVE, 'hwid.txt');
var AUTOSTART_FLAG = path.join(SAVE, 'autostart_enabled.txt');
var MODE_FILE = path.join(SAVE, 'mode.txt');
var PID_FILE = path.join(CORE, 'xray.pid');
var TUN_PID_FILE = path.join(CORE, 'tun2socks.pid');
var INIT_D_SCRIPT = '/var/lib/webosbrew/init.d/97-vless';
var PROXYTUNE_SAVE = '/media/developer/apps/usr/palm/services/com.proxytune.service/save_data';
var INTERVAL_MS = 6 * 60 * 60 * 1000;
var VERSION = '3.0.69';
var SPLIT_NETS = [
  '64.233.160.0/19', '66.102.0.0/20', '66.249.80.0/20',
  '72.14.192.0/18', '74.125.0.0/16', '108.177.0.0/16',
  '142.250.0.0/15', '172.217.0.0/16', '173.194.0.0/16',
  '192.178.0.0/15', '207.126.144.0/20', '208.65.152.0/22',
  '208.117.224.0/19', '209.85.128.0/17', '216.58.192.0/19',
  '216.239.32.0/19'
];

var currentLink = '';
var history = [];
var subscription = { url: '', links: [] };
var mode = 'split';
var isBusy = false;
var refreshing = false;
var lastUpdate = 0;
var nextUpdate = 0;
var lastResult = '';
var lastError = '';
var tvIp = '';

function mkdirp(dir) {
  try { fs.mkdirSync(dir, 493); } catch (e) { if (e.code !== 'EEXIST') throw e; }
}

function readText(file, fallback) {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { return fallback || ''; }
}

function writeText(file, text) {
  mkdirp(path.dirname(file));
  fs.writeFileSync(file, String(text));
}

function copyFile(src, dst) {
  try { writeText(dst, fs.readFileSync(src)); } catch (e) {}
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function sendJson(res, code, obj) {
  var body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function run(cmd, args, cb, timeout) {
  cp.execFile(cmd, args || [], { timeout: timeout || 45000, maxBuffer: 4 * 1024 * 1024 }, function (err, stdout, stderr) {
    if (err) {
      var msg = String(stderr || stdout || err.message || 'command failed').trim();
      return cb(new Error(msg || err.message));
    }
    cb(null, String(stdout || ''));
  });
}

function b64decode(value) {
  try {
    var s = String(value || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
    while (s.length % 4) s += '=';
    return Buffer.from(s, 'base64').toString('utf8');
  } catch (e) { return ''; }
}

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function qparams(query) {
  var out = {};
  String(query || '').split('&').forEach(function (kv) {
    if (!kv) return;
    var i = kv.indexOf('=');
    var k = i < 0 ? kv : kv.slice(0, i);
    var v = i < 0 ? '' : kv.slice(i + 1);
    try { v = decodeURIComponent(v); } catch (e) {}
    out[k.toLowerCase()] = v;
  });
  return out;
}

function nameOf(fragment, host) {
  var name = '';
  try { name = decodeURIComponent(String(fragment || '').replace(/^#/, '')); } catch (e) { name = String(fragment || '').replace(/^#/, ''); }
  return String(name || host || 'VPN').trim();
}

function isProxyOutbound(ob) {
  if (!ob || typeof ob !== 'object' || !ob.settings) return false;
  return ['vless', 'trojan', 'vmess', 'shadowsocks', 'socks'].indexOf(String(ob.protocol || '').toLowerCase()) >= 0;
}

function parseVless(link) {
  try {
    var s = urlModule.parse(link, true);
    if (!s.hostname) return null;
    var p = s.query || {};
    var host = s.hostname;
    var port = parseInt(s.port, 10) || 443;
    var uuid = '';
    try { uuid = decodeURIComponent(s.auth || ''); } catch (e) { uuid = s.auth || ''; }
    var sni = String(first(p.sni) || first(p.host) || host).split(',')[0].trim();
    var type = String(first(p.type) || 'tcp').toLowerCase();
    var flow = String(first(p.flow) || '');
    var user = { id: uuid, encryption: String(first(p.encryption) || 'none') };
    if (flow) user.flow = flow;
    var ob = {
      tag: 'n1',
      protocol: 'vless',
      settings: { vnext: [{ address: host, port: port, users: [user] }] },
      streamSettings: { network: type }
    };
    var st = ob.streamSettings;
    if (type === 'ws') {
      st.wsSettings = { path: String(first(p.path) || '/'), headers: { Host: String(first(p.host) || sni) } };
    } else if (type === 'grpc') {
      st.grpcSettings = { serviceName: String(first(p.serviceName) || first(p.path) || ''), multiMode: false };
    } else if (type === 'xhttp') {
      st.xhttpSettings = { path: String(first(p.path) || '/'), host: [String(first(p.host) || sni)] };
    } else if (type === 'httpupgrade') {
      st.httpUpgradeSettings = { path: String(first(p.path) || '/'), host: [String(first(p.host) || sni)] };
    } else {
      st.tcpSettings = { header: { type: String(first(p.headerType) || 'none') } };
    }
    var security = String(first(p.security) || 'none').toLowerCase();
    if (security === 'reality') {
      st.security = 'reality';
      st.realitySettings = {
        serverName: sni,
        fingerprint: String(first(p.fp) || 'chrome'),
        publicKey: String(first(p.pbk) || ''),
        shortId: String(first(p.sid) || ''),
        spiderX: String(first(p.spx) || '/')
      };
    } else if (security === 'tls') {
      st.security = 'tls';
      st.tlsSettings = { serverName: sni, fingerprint: String(first(p.fp) || 'chrome'), allowInsecure: false };
      if (first(p.alpn)) st.tlsSettings.alpn = String(first(p.alpn)).split(',');
    } else {
      st.security = 'none';
    }
    return { name: nameOf(s.hash, host), link: link, ob: ob };
  } catch (e) { return null; }
}

function parseTrojan(link) {
  try {
    var s = urlModule.parse(link, true);
    if (!s.hostname) return null;
    var p = s.query || {};
    var host = s.hostname;
    var port = parseInt(s.port, 10) || 443;
    var password = '';
    try { password = decodeURIComponent(s.auth || ''); } catch (e) { password = s.auth || ''; }
    var sni = String(first(p.sni) || first(p.host) || host).split(',')[0].trim();
    var type = String(first(p.type) || 'tcp').toLowerCase();
    var security = String(first(p.security) || 'tls').toLowerCase();
    var st = { network: type, security: security };
    if (type === 'ws') st.wsSettings = { path: String(first(p.path) || '/'), headers: { Host: String(first(p.host) || sni) } };
    else if (type === 'grpc') st.grpcSettings = { serviceName: String(first(p.serviceName) || first(p.path) || ''), multiMode: false };
    else st.tcpSettings = { header: { type: 'none' } };
    if (security === 'tls') st.tlsSettings = { serverName: sni, fingerprint: String(first(p.fp) || 'chrome'), allowInsecure: false };
    var ob = {
      tag: 'n1', protocol: 'trojan',
      settings: { servers: [{ address: host, port: port, password: password }] },
      streamSettings: st
    };
    return { name: nameOf(s.hash, host), link: link, ob: ob };
  } catch (e) { return null; }
}

function parseVmess(link) {
  try {
    var j = JSON.parse(b64decode(link.slice(8)));
    if (!j || (!j.add && !j.address) || !j.id) return null;
    var host = String(j.add || j.address);
    var port = parseInt(j.port, 10) || 443;
    var type = String(j.net || j.type || 'tcp').toLowerCase();
    var tls = String(j.tls || j.security || '').toLowerCase();
    var sni = String(j.sni || j.host || host);
    var ob = {
      tag: 'n1', protocol: 'vmess',
      settings: { vnext: [{ address: host, port: port, users: [{ id: String(j.id), alterId: parseInt(j.aid || j.alterId || 0, 10) || 0, security: String(j.scy || 'auto') }] }] },
      streamSettings: { network: type }
    };
    var st = ob.streamSettings;
    if (type === 'ws') {
      st.wsSettings = { path: String(j.path || '/') };
      if (j.host) st.wsSettings.headers = { Host: String(j.host) };
    } else if (type === 'grpc') {
      st.grpcSettings = { serviceName: String(j.path || j.serviceName || ''), multiMode: false };
    } else if (type === 'xhttp') {
      st.xhttpSettings = { path: String(j.path || '/'), host: [String(j.host || sni)] };
    } else if (type === 'httpupgrade') {
      st.httpUpgradeSettings = { path: String(j.path || '/'), host: [String(j.host || sni)] };
    } else {
      st.tcpSettings = { header: { type: 'none' } };
    }
    if (tls === 'tls') {
      st.security = 'tls';
      st.tlsSettings = { serverName: sni };
    }
    return { name: nameOf(j.ps, host), link: link, ob: ob };
  } catch (e) { return null; }
}

function parseSs(link) {
  try {
    var s = link.slice(5);
    var hash = s.indexOf('#');
    var fragment = '';
    if (hash >= 0) { fragment = s.slice(hash + 1); s = s.slice(0, hash); }
    var hp = s;
    var cred = '';
    var at = s.lastIndexOf('@');
    if (at >= 0) {
      cred = s.slice(0, at);
      hp = s.slice(at + 1);
      if (cred.indexOf(':') < 0) cred = b64decode(cred);
    } else {
      var decoded = b64decode(s);
      at = decoded.lastIndexOf('@');
      if (at < 0) return null;
      cred = decoded.slice(0, at);
      hp = decoded.slice(at + 1);
    }
    var col = hp.lastIndexOf(':');
    if (col < 1) return null;
    var host = hp.slice(0, col);
    var port = parseInt(hp.slice(col + 1), 10) || 443;
    var k = cred.indexOf(':');
    if (k < 1) return null;
    var method = cred.slice(0, k);
    var password = cred.slice(k + 1);
    var ob = {
      tag: 'n1', protocol: 'shadowsocks',
      settings: { servers: [{ address: host, port: port, method: method, password: password }] },
      streamSettings: { network: 'tcp', tcpSettings: { header: { type: 'none' } } }
    };
    return { name: nameOf(fragment, host), link: link, ob: ob };
  } catch (e) { return null; }
}

function parseSocks(link) {
  try {
    var s = urlModule.parse(link);
    if (!s.hostname) return null;
    var users = [];
    if (s.auth) {
      var parts = s.auth.split(':');
      users.push({ user: decodeURIComponent(parts[0] || ''), pass: decodeURIComponent(parts.slice(1).join(':') || '') });
    }
    var ob = {
      tag: 'n1', protocol: 'socks',
      settings: { servers: [{ address: s.hostname, port: parseInt(s.port, 10) || 1080, users: users }] },
      streamSettings: { network: 'tcp' }
    };
    return { name: nameOf(s.hash, s.hostname), link: link, ob: ob };
  } catch (e) { return null; }
}

function parseLink(link) {
  link = String(link || '').trim();
  if (!link) return null;
  if (link.charAt(0) === '{') {
    try {
      var ob = JSON.parse(link);
      if (isProxyOutbound(ob)) return { name: String(ob.tag || 'JSON'), link: link, ob: ob };
    } catch (e) {}
  }
  if (/^vless:\/\//i.test(link)) return parseVless(link);
  if (/^trojan:\/\//i.test(link)) return parseTrojan(link);
  if (/^vmess:\/\//i.test(link)) return parseVmess(link);
  if (/^ss:\/\//i.test(link)) return parseSs(link);
  if (/^socks5?:\/\//i.test(link)) return parseSocks(link);
  return null;
}

function extractLinksFromText(text) {
  var n = String(text || '').trim();
  var out = [];
  var seen = {};
  function add(link, name) {
    link = String(link || '').trim();
    if (!link || seen[link]) return;
    var jsonOk = link.charAt(0) === '{';
    if (!/^(vless|trojan|vmess|ss|socks5):\/\//i.test(link) && !jsonOk) return;
    if (jsonOk) {
      try { if (!isProxyOutbound(JSON.parse(link))) return; } catch (e) { return; }
    }
    seen[link] = 1;
    out.push({ name: name || '', link: link });
  }
  function addOutbounds(cfg) {
    if (!cfg || !Array.isArray(cfg.outbounds)) return;
    cfg.outbounds.forEach(function (ob) { if (isProxyOutbound(ob)) add(JSON.stringify(ob), ob.tag); });
  }
  if (!n) return out;
  if (n.charAt(0) === '{' || n.charAt(0) === '[') {
    try {
      var j = JSON.parse(n);
      if (Array.isArray(j)) {
        j.forEach(function (x) {
          if (typeof x === 'string') add(x);
          else if (x && x.link) add(x.link, x.name);
          else if (x && x.protocol) add(JSON.stringify(x), x.tag);
          else if (x) addOutbounds(x);
        });
      } else if (j && Array.isArray(j.links)) {
        j.links.forEach(function (x) {
          if (typeof x === 'string') add(x);
          else if (x && x.link) add(x.link, x.name);
        });
      } else if (j) {
        addOutbounds(j);
      }
      if (out.length) return out;
    } catch (e) {}
  }
  var re = /(vless|trojan|vmess|ss|socks5):\/\/[^\r\n"'<>\s]+/gi;
  var m;
  while ((m = re.exec(n))) add(m[0]);
  if (out.length) return out;
  if (n.indexOf('://') < 0 && n.indexOf('{') < 0 && n.length > 20) {
    var decoded = b64decode(n);
    if (decoded && decoded !== n) return extractLinksFromText(decoded);
  }
  return out;
}

function parseTextToNodes(text) {
  var links = extractLinksFromText(text);
  var nodes = [];
  var seen = {};
  links.forEach(function (item) {
    var node = parseLink(item.link);
    if (!node || seen[node.link]) return;
    if (item.name) node.name = item.name;
    seen[node.link] = 1;
    nodes.push(node);
  });
  return nodes;
}

function normalizeLinks(links) {
  var out = [];
  var seen = {};
  (Array.isArray(links) ? links : []).forEach(function (item) {
    var link = typeof item === 'string' ? item : item && item.link;
    var name = typeof item === 'string' ? '' : item && item.name;
    link = String(link || '').trim();
    if (!link || seen[link]) return;
    seen[link] = 1;
    out.push({ name: name || '', link: link });
  });
  return out;
}

function loadState() {
  currentLink = readText(LINK_FILE, '').trim();
  try { history = JSON.parse(readText(HISTORY_FILE, '[]')); } catch (e) { history = []; }
  if (!Array.isArray(history)) history = [];
  history = history.map(function (h) {
    if (typeof h === 'string') return { link: h, name: getNodeName(h), fav: false, at: 0 };
    return { link: String(h && h.link || ''), name: String(h && h.name || ''), fav: !!(h && h.fav), at: Number(h && h.at || 0) };
  }).filter(function (h) { return !!h.link; });
  try { subscription = JSON.parse(readText(SUB_FILE, '{}')); } catch (e) { subscription = { url: '', links: [] }; }
  if (!subscription || typeof subscription !== 'object') subscription = { url: '', links: [] };
  subscription.url = String(subscription.url || '');
  subscription.links = normalizeLinks(subscription.links);
  lastUpdate = Number(subscription.updated || 0);
  nextUpdate = lastUpdate ? lastUpdate + INTERVAL_MS : 0;
  mode = readText(MODE_FILE, 'split').trim() === 'all' ? 'all' : 'split';
}

function migrateFromProxyTune() {
  if (!fs.existsSync(HWID_FILE) && fs.existsSync(path.join(PROXYTUNE_SAVE, 'hwid.txt'))) {
    copyFile(path.join(PROXYTUNE_SAVE, 'hwid.txt'), HWID_FILE);
  }
  if (!fs.existsSync(SUB_FILE) && fs.existsSync(path.join(PROXYTUNE_SAVE, 'subscription.json'))) {
    copyFile(path.join(PROXYTUNE_SAVE, 'subscription.json'), SUB_FILE);
  }
  if (!currentLink && fs.existsSync(path.join(PROXYTUNE_SAVE, 'current_link.txt'))) {
    copyFile(path.join(PROXYTUNE_SAVE, 'current_link.txt'), LINK_FILE);
  }
  if (!history.length && fs.existsSync(path.join(PROXYTUNE_SAVE, 'history.json'))) {
    copyFile(path.join(PROXYTUNE_SAVE, 'history.json'), HISTORY_FILE);
  }
}

function getHwid() {
  var hwid = readText(HWID_FILE, '').trim();
  if (!hwid) {
    var raw = crypto.randomBytes(16).toString('hex');
    hwid = raw.slice(0, 8) + '-' + raw.slice(8, 12) + '-' + raw.slice(12, 16) + '-' + raw.slice(16, 20) + '-' + raw.slice(20);
    writeText(HWID_FILE, hwid);
  }
  return hwid;
}

function downloadText(target, cb) {
  var done = false;
  function finish(err, text) {
    if (done) return;
    done = true;
    cb(err, text || '');
  }
  function get(current, depth, cookie) {
    if (depth > 6) return finish(new Error('Слишком много перенаправлений'));
    var parsed;
    try { parsed = urlModule.parse(current); } catch (e) { return finish(new Error('Неверный URL подписки')); }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return finish(new Error('Подписка должна начинаться с http:// или https://'));
    var lib = parsed.protocol === 'https:' ? https : http;
    var headers = {
      'User-Agent': 'Happ/3.26.2',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
      'Accept-Encoding': 'gzip, deflate',
      'X-HWID': getHwid(),
      'X-Device-OS': 'Windows',
      'X-Ver-OS': '10',
      'X-Device-model': 'PC',
      'X-Device-Locale': 'ru-RU'
    };
    if (cookie) headers.Cookie = cookie;
    var req = lib.request({
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.path || '/',
      method: 'GET',
      headers: headers,
      rejectUnauthorized: false
    }, function (res) {
      var status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        var loc = res.headers.location;
        res.resume();
        if (!/^https?:\/\//i.test(loc)) loc = urlModule.resolve(current, loc);
        return get(loc, depth + 1, cookie);
      }
      if (status !== 200) { res.resume(); return finish(new Error('Ошибка HTTP ' + status)); }
      var stream = res;
      if (res.headers['content-encoding'] === 'gzip') stream = res.pipe(zlib.createGunzip());
      else if (res.headers['content-encoding'] === 'deflate') stream = res.pipe(zlib.createInflate());
      var body = '';
      var tooBig = false;
      stream.on('data', function (chunk) {
        if (tooBig) return;
        body += chunk;
        if (body.length > 2 * 1024 * 1024) {
          tooBig = true;
          req.abort();
          finish(new Error('Ответ подписки слишком большой'));
        }
      });
      stream.on('error', function (e) { finish(new Error('Ошибка чтения подписки: ' + e.message)); });
      stream.on('end', function () { if (!tooBig) finish(null, body); });
    });
    req.on('error', function (e) { finish(new Error('Сбой сети: ' + e.message)); });
    req.setTimeout(15000, function () { req.abort(); finish(new Error('Таймаут загрузки подписки')); });
    req.end();
  }
  get(target, 0, '');
}

function buildConfig(nodes) {
  var tags = [];
  var outs = nodes.map(function (node, index) {
    var ob = clone(node.ob);
    ob.tag = 'n' + (index + 1);
    tags.push(ob.tag);
    return ob;
  });
  outs.push({ tag: 'direct', protocol: 'freedom' }, { tag: 'block', protocol: 'blackhole' });
  var cfg = {
    log: { loglevel: 'warning' },
    inbounds: [{ port: 10801, listen: '127.0.0.1', protocol: 'socks', settings: { udp: true } }],
    outbounds: outs,
    routing: { domainStrategy: 'AsIs' }
  };
  if (tags.length > 1) {
    cfg.observatory = {
      subjectSelector: tags,
      probeUrl: 'https://www.gstatic.com/generate_204',
      probeInterval: '30s',
      enableConcurrency: true
    };
    cfg.routing.balancers = [{ tag: 'auto', selector: tags, strategy: { type: 'leastPing' } }];
    cfg.routing.rules = [{ type: 'field', network: 'tcp,udp', balancerTag: 'auto' }];
  } else if (tags.length === 1) {
    cfg.routing.rules = [{ type: 'field', network: 'tcp,udp', outboundTag: tags[0] }];
  }
  return cfg;
}

function writeConfig(nodes) {
  var cfg = buildConfig(nodes);
  try { copyFile(CFG, CFG + '.bak.panel'); } catch (e) {}
  var tmp = CFG + '.tmp';
  writeText(tmp, JSON.stringify(cfg, null, 2));
  fs.renameSync(tmp, CFG);
  return cfg;
}

function saveSubscription(url, links) {
  subscription = { url: String(url || ''), links: normalizeLinks(links), updated: Date.now() };
  writeText(SUB_FILE, JSON.stringify(subscription, null, 2));
  lastUpdate = Date.now();
  nextUpdate = lastUpdate + INTERVAL_MS;
  lastResult = 'обновлено ' + new Date(lastUpdate).toISOString();
}

function saveHistory(link) {
  link = String(link || '');
  if (!link) return;
  var node = parseLink(link);
  var name = node ? node.name : 'VPN';
  var existing = -1;
  for (var i = 0; i < history.length; i++) if (history[i] && history[i].link === link) { existing = i; break; }
  var fav = false;
  if (existing >= 0) fav = !!history[existing].fav;
  if (existing >= 0) history.splice(existing, 1);
  history.unshift({ link: link, name: name, fav: fav, at: Date.now() });
  while (history.length > 8) {
    var removed = false;
    for (var j = history.length - 1; j >= 0; j--) {
      if (!history[j].fav) { history.splice(j, 1); removed = true; break; }
    }
    if (!removed) break;
  }
  writeText(HISTORY_FILE, JSON.stringify(history, null, 2));
}

function setCurrentLink(link) {
  currentLink = String(link || '');
  writeText(LINK_FILE, currentLink);
  if (currentLink) saveHistory(currentLink);
}

function getNodeName(link) {
  var node = parseLink(link);
  return node ? node.name : '';
}

function getNodesForStart() {
  if (currentLink) {
    var selected = parseLink(currentLink);
    if (selected) return [selected];
  }
  for (var i = 0; i < subscription.links.length; i++) {
    var node = parseLink(subscription.links[i].link);
    if (!node) continue;
    if (subscription.links[i].name) node.name = subscription.links[i].name;
    return [node];
  }
  return [];
}

function freePort(cb) {
  var srv = net.createServer();
  srv.on('error', function () { cb(0); });
  srv.listen(0, '127.0.0.1', function () {
    var port = srv.address().port;
    srv.close(function () { cb(port); });
  });
}

function probeNode(node, cb) {
  if (!node || !node.ob) return cb({ ok: false, error: 'parse' });
  var started = Date.now();
  var finished = false;
  var child = null;
  var file = '';
  var poll = null;
  var timeout = null;
  function cleanup() {
    if (poll) clearInterval(poll);
    if (timeout) clearTimeout(timeout);
    if (child) { try { child.kill('SIGKILL'); } catch (e) {} }
    if (file) { try { fs.unlinkSync(file); } catch (e) {} }
  }
  function finish(result) {
    if (finished) return;
    finished = true;
    cleanup();
    result.latency = result.latency || (Date.now() - started);
    cb(result);
  }
  freePort(function (port) {
    if (!port) return finish({ ok: false, error: 'port' });
    mkdirp(RUNTIME);
    file = path.join(RUNTIME, 'probe-' + process.pid + '-' + port + '.json');
    var cfg = {
      log: { loglevel: 'none' },
      inbounds: [{ tag: 'socks-in', listen: '127.0.0.1', port: port, protocol: 'socks', settings: { udp: false } }],
      outbounds: [clone(node.ob)]
    };
    try { writeText(file, JSON.stringify(cfg)); } catch (e) { return finish({ ok: false, error: 'config' }); }
    try { fs.chmodSync(XRAY, 493); } catch (e) {}
    try {
      child = cp.spawn(XRAY, ['run', '-config', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (e) { return finish({ ok: false, error: 'spawn' }); }
    var stderr = '';
    child.stderr.on('data', function (d) { if (stderr.length < 800) stderr += d; });
    child.on('error', function () { finish({ ok: false, error: 'spawn' }); });
    child.on('exit', function () { if (!finished) finish({ ok: false, error: 'xray-exit', detail: stderr.slice(-300) }); });
    var ready = false;
    poll = setInterval(function () {
      var c = net.connect(port, '127.0.0.1');
      c.on('connect', function () {
        c.destroy();
        if (ready) return;
        ready = true;
        clearInterval(poll);
        runCurl();
      });
      c.on('error', function () {
        if (Date.now() - started > 3500 && !ready) finish({ ok: false, error: 'start-timeout', detail: stderr.slice(-300) });
      });
      c.setTimeout(300, function () { c.destroy(); });
    }, 150);
    timeout = setTimeout(function () { if (!ready) finish({ ok: false, error: 'probe-timeout', detail: stderr.slice(-300) }); }, 8000);
    function runCurl() {
      dns.lookup('www.gstatic.com', 4, function (err, ip) {
        if (err || !ip) return finish({ ok: false, error: 'dns-target' });
        var args = [
          '-4', '-sS', '-k', '--socks5', '127.0.0.1:' + port,
          '--resolve', 'www.gstatic.com:443:' + ip,
          '--connect-timeout', '4', '--max-time', '6',
          '-o', '/dev/null', '-w', '%{http_code}',
          'https://www.gstatic.com/generate_204'
        ];
        cp.execFile('/usr/bin/curl', args, { timeout: 8000 }, function (e, out) {
          var code = String(out || '').trim();
          if (e) return finish({ ok: false, error: 'curl' });
          finish({ ok: code === '204', error: code === '204' ? null : 'http-' + code, latency: Date.now() - started });
        });
      });
    }
  });
}

function autoSelectBest(nodes, cb) {
  var queue = nodes.slice(0, 12);
  var results = [];
  var index = 0;
  var active = 0;
  var best = null;
  if (!queue.length) return cb(null, []);
  function next() {
    while (active < 3 && index < queue.length) {
      var node = queue[index++];
      active++;
      probeNode(node, function (res) {
        active--;
        var item = { name: node.name, link: node.link, ok: !!(res && res.ok), latency: res && res.latency || 0, error: res && res.error || null };
        results.push(item);
        if (item.ok && (!best || item.latency < best.latency)) best = item;
        if (index >= queue.length && active === 0) return cb(best, results);
        next();
      });
    }
  }
  next();
}

function isRunning() {
  try {
    var pid = parseInt(readText(PID_FILE, ''), 10);
    var tpid = parseInt(readText(TUN_PID_FILE, ''), 10);
    if (!pid || !tpid) return false;
    process.kill(pid, 0);
    process.kill(tpid, 0);
    return fs.existsSync('/sys/class/net/tun0');
  } catch (e) { return false; }
}

function verifyVpn(cb) {
  var tries = 0;
  var last = { ok: false, error: 'verify' };
  function plainAttempt() {
    tries++;
    var args = [
      '-4', '-sS', '-k', '-o', '/dev/null', '--connect-timeout', '3', '--max-time', '6',
      '--interface', 'tun0', '-w', '%{http_code}', 'https://www.gstatic.com/generate_204'
    ];
    cp.execFile('/usr/bin/curl', args, { timeout: 8000 }, function (e, out) {
      var code = String(out || '').trim();
      last = { ok: !e && code === '204', httpCode: code, error: e ? e.message : (code === '204' ? null : 'http-' + code) };
      if (last.ok) return cb(last);
      if (tries < 2) return setTimeout(plainAttempt, 1000);
      resolvedAttempt();
    });
  }
  function resolvedAttempt() {
    dns.lookup('www.gstatic.com', 4, function (err, ip) {
      if (err || !ip) return cb(last);
      var args = [
        '-4', '-sS', '-k', '-o', '/dev/null', '--connect-timeout', '3', '--max-time', '6',
        '--interface', 'tun0', '--resolve', 'www.gstatic.com:443:' + ip,
        '-w', '%{http_code}', 'https://www.gstatic.com/generate_204'
      ];
      cp.execFile('/usr/bin/curl', args, { timeout: 8000 }, function (e, out) {
        var code = String(out || '').trim();
        cb({ ok: !e && code === '204', httpCode: code, error: e ? e.message : (code === '204' ? null : 'http-' + code) });
      });
    });
  }
  plainAttempt();
}

function startVpn(cb) {
  if (isBusy) return cb(new Error('Уже выполняется другое действие'));
  var nodes = getNodesForStart();
  if (!nodes.length) return cb(new Error('Нет сохранённых серверов. Добавьте подписку или ключ.'));
  if (!currentLink) setCurrentLink(nodes[0].link);
  isBusy = true;
  lastError = '';
  try { writeConfig(nodes); } catch (e) { isBusy = false; return cb(e); }
  run('/bin/sh', [path.join(CORE, 'start_vpn.sh'), mode], function (err, out) {
    if (err) { isBusy = false; lastError = err.message; return cb(err); }
    setTimeout(function () {
      verifyVpn(function (v) {
        isBusy = false;
        lastError = v.ok ? '' : (v.error || 'verify');
        cb(null, { running: isRunning(), verify: v, count: nodes.length, output: out });
      });
    }, 1200);
  }, 45000);
}

function stopVpn(cb) {
  run('/bin/sh', [path.join(CORE, 'stop_vpn.sh')], function (err, out) {
    if (!err) lastError = '';
    cb(err, { running: false, output: out });
  }, 30000);
}

function applyText(text, autoStart, cb) {
  text = String(text || '').trim();
  if (!text) return cb(new Error('Вставьте подписку или ключ'));
  var subUrl = '';
  function processNodes(nodes, url) {
    if (!nodes.length) return cb(new Error('Серверы не найдены. Проверьте ключ или подписку.'));
    saveSubscription(url || '', nodes.map(function (n) { return { name: n.name, link: n.link }; }));
    autoSelectBest(nodes, function (best, results) {
      if (best) setCurrentLink(best.link);
      var payload = {
        links: nodes.map(function (n) { return { name: n.name, link: n.link }; }),
        autoSelected: best ? best.link : null,
        results: results,
        running: false
      };
      if (!autoStart) return cb(null, payload);
      if (!best) return cb(new Error('Не найдено рабочих узлов. Проверьте ключ или лимит устройств провайдера.'));
      startVpn(function (err, info) {
        if (err) return cb(err, payload);
        payload.running = !!info.running;
        if (!info.running) payload.warning = 'Ядро запущено, но проверка VPN не прошла.';
        cb(null, payload);
      });
    });
  }
  if (/^https?:\/\//i.test(text)) {
    subUrl = text;
    return downloadText(text, function (err, body) {
      if (err) return cb(err);
      processNodes(parseTextToNodes(body), subUrl);
    });
  }
  processNodes(parseTextToNodes(text), '');
}

function refreshSubscription(cb) {
  if (refreshing) return cb(new Error('Подписка уже обновляется'));
  if (!subscription.url) return cb(new Error('Нет сохранённой ссылки на подписку'));
  refreshing = true;
  downloadText(subscription.url, function (err, body) {
    if (err) { refreshing = false; lastResult = 'ошибка: ' + err.message; nextUpdate = Date.now() + INTERVAL_MS; return cb(err); }
    var nodes = parseTextToNodes(body);
    if (!nodes.length) { refreshing = false; lastResult = 'подписка не распознана'; nextUpdate = Date.now() + INTERVAL_MS; return cb(new Error('Подписка не распознана')); }
    saveSubscription(subscription.url, nodes.map(function (n) { return { name: n.name, link: n.link }; }));
    autoSelectBest(nodes, function (best, results) {
      refreshing = false;
      if (best) setCurrentLink(best.link);
      var wasRunning = isRunning();
      if (wasRunning) {
        startVpn(function (err, info) {
          if (err) return cb(err);
          cb(null, { running: !!info.running, autoSelected: best ? best.link : null, results: results, count: nodes.length });
        });
      } else {
        cb(null, { running: false, autoSelected: best ? best.link : null, results: results, count: nodes.length });
      }
    });
  });
}

function sendLink(link, autoStart, cb) {
  link = String(link || '').trim();
  var node = parseLink(link);
  if (!node) return cb(new Error('Не удалось разобрать ключ'));
  setCurrentLink(link);
  if (!autoStart) {
    try { writeConfig(getNodesForStart()); } catch (e) {}
    return cb(null, { running: isRunning(), name: node.name });
  }
  startVpn(function (err, info) {
    if (err) return cb(err);
    cb(null, { running: !!info.running, name: node.name, warning: info.running ? null : 'Ядро запущено, но проверка VPN не прошла.' });
  });
}

function getTvIp(cb) {
  run('/sbin/ip', ['route'], function (err, out) {
    var m = String(out || '').match(/\bsrc\s+(\d+\.\d+\.\d+\.\d+)/);
    tvIp = m ? m[1] : '';
    cb(tvIp);
  }, 5000);
}

function statusObject() {
  return {
    success: true,
    version: VERSION,
    running: isRunning(),
    mode: mode,
    currentLink: currentLink,
    nodeName: getNodeName(currentLink),
    subscription: {
      url: subscription.url,
      count: subscription.links.length,
      lastUpdate: lastUpdate,
      nextUpdate: nextUpdate,
      lastResult: lastResult
    },
    history: history.map(function (h) { return { name: h.name || getNodeName(h.link), link: h.link, fav: !!h.fav, at: h.at || 0 }; }),
    autoStart: fs.existsSync(AUTOSTART_FLAG),
    tvIp: tvIp,
    panelUrl: tvIp ? 'http://' + tvIp + ':' + PORT : 'http://<IP-телевизора>:' + PORT,
    busy: isBusy,
    lastError: lastError
  };
}

function setAutostart(enable, cb) {
  if (enable) {
    writeText(AUTOSTART_FLAG, '1');
    var script = '#!/bin/sh\n(\n' +
      '  i=0\n' +
      '  while [ $i -lt 60 ]; do\n' +
      '    ip route | grep -q "^default" && break\n' +
      '    sleep 2\n' +
      '    i=$((i+1))\n' +
      '  done\n' +
      '  if curl -fsS --max-time 1 http://127.0.0.1:8888/status 2>/dev/null | grep -q \'"running":true\'; then\n' +
      '    echo "$(date) ProxyTune active, skip" >> /tmp/vless_boot.log\n' +
      '    exit 0\n' +
      '  fi\n' +
      '  cd ' + PANEL_DIR + ' || exit 0\n' +
      '  if ! curl -fsS --max-time 1 http://127.0.0.1:' + PORT + '/status >/dev/null 2>&1; then\n' +
      '    nohup /usr/bin/node server.js >>/tmp/vless_panel.log 2>&1 </dev/null &\n' +
      '  fi\n' +
      '  i=0\n' +
      '  while [ $i -lt 10 ]; do\n' +
      '    curl -fsS --max-time 1 http://127.0.0.1:' + PORT + '/status >/dev/null 2>&1 && break\n' +
      '    sleep 1\n' +
      '    i=$((i+1))\n' +
      '  done\n' +
      '  if [ -f ' + AUTOSTART_FLAG + ' ] && [ -s ' + LINK_FILE + ' ]; then\n' +
      '    curl -sS --max-time 30 -X POST http://127.0.0.1:' + PORT + '/start-vpn >/dev/null 2>&1 || true\n' +
      '  fi\n' +
      ') &\n';
    try {
      mkdirp(path.dirname(INIT_D_SCRIPT));
      fs.writeFileSync(INIT_D_SCRIPT, script);
      fs.chmodSync(INIT_D_SCRIPT, 493);
    } catch (e) { return cb(e); }
  } else {
    try { if (fs.existsSync(AUTOSTART_FLAG)) fs.unlinkSync(AUTOSTART_FLAG); } catch (e) {}
    try { if (fs.existsSync(INIT_D_SCRIPT)) fs.unlinkSync(INIT_D_SCRIPT); } catch (e) {}
  }
  cb(null, { enabled: !!enable });
}

function setMode(nextMode, cb) {
  if (nextMode !== 'split' && nextMode !== 'all') return cb(new Error('Режим должен быть split или all'));
  mode = nextMode;
  writeText(MODE_FILE, mode);
  if (isRunning()) return startVpn(function (err, info) { cb(err, { mode: mode, running: info && info.running }); });
  cb(null, { mode: mode, running: false });
}

function readBody(req, cb) {
  var body = '';
  req.on('data', function (chunk) {
    body += chunk;
    if (body.length > 4 * 1024 * 1024) req.destroy();
  });
  req.on('end', function () { cb(body); });
}

function serveFile(res, file, type) {
  fs.readFile(file, function (err, buf) {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

var server = http.createServer(function (req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) return serveFile(res, path.join(PANEL_DIR, 'index.html'), 'text/html; charset=utf-8');
  if (req.method === 'GET' && req.url === '/tv') return serveFile(res, path.join(APP_DIR, 'index.html'), 'text/html; charset=utf-8');
  if (req.method === 'GET' && req.url === '/styles.css') return serveFile(res, path.join(APP_DIR, 'styles.css'), 'text/css; charset=utf-8');
  if (req.method === 'GET' && req.url === '/js/app.js') return serveFile(res, path.join(APP_DIR, 'js', 'app.js'), 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && req.url === '/qr.png') return serveFile(res, path.join(PANEL_DIR, 'qr.png'), 'image/png');
  if (req.method === 'GET' && req.url === '/donation-qr.png') return serveFile(res, path.join(PANEL_DIR, 'donation-qr.png'), 'image/png');
  if (req.method === 'GET' && req.url === '/donation.js') return serveFile(res, path.join(PANEL_DIR, 'donation.js'), 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && req.url === '/feedback.js') return serveFile(res, path.join(PANEL_DIR, 'feedback.js'), 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && req.url === '/qrcode.min.js') return serveFile(res, path.join(PANEL_DIR, 'qrcode.min.js'), 'application/javascript; charset=utf-8');

  if (req.method === 'GET' && req.url === '/status') return sendJson(res, 200, statusObject());
  if (req.method === 'GET' && req.url === '/subscription') return sendJson(res, 200, { success: true, url: subscription.url, links: subscription.links });
  if (req.method === 'GET' && req.url === '/autostart') return sendJson(res, 200, { success: true, enabled: fs.existsSync(AUTOSTART_FLAG) });

  if (req.method === 'POST' && req.url === '/parse-sub') {
    return readBody(req, function (body) {
      var data;
      try { data = JSON.parse(body); } catch (e) { return sendJson(res, 400, { success: false, error: 'Некорректный JSON' }); }
      applyText(data.text || '', !!data.autoStart, function (err, payload) {
        if (err) return sendJson(res, 400, { success: false, error: err.message, results: payload && payload.results || [] });
        sendJson(res, 200, Object.assign({ success: true }, payload));
      });
    });
  }

  if (req.method === 'POST' && req.url === '/start-vpn') {
    return readBody(req, function (body) {
      var data = {};
      try { data = body ? JSON.parse(body) : {}; } catch (e) {}
      if (data.link) return sendLink(data.link, true, function (err, payload) {
        if (err) return sendJson(res, 400, { success: false, error: err.message });
        sendJson(res, 200, Object.assign({ success: true }, payload));
      });
      startVpn(function (err, info) {
        if (err) return sendJson(res, 400, { success: false, error: err.message });
        sendJson(res, 200, Object.assign({ success: true }, info));
      });
    });
  }

  if (req.method === 'POST' && req.url === '/stop-vpn') {
    return readBody(req, function () {
      stopVpn(function (err, info) {
        if (err) return sendJson(res, 400, { success: false, error: err.message });
        sendJson(res, 200, Object.assign({ success: true }, info));
      });
    });
  }

  if (req.method === 'POST' && req.url === '/send-link') {
    return readBody(req, function (body) {
      var data;
      try { data = JSON.parse(body); } catch (e) { return sendJson(res, 400, { success: false, error: 'Некорректный JSON' }); }
      sendLink(data.link || '', !!data.autoStart, function (err, payload) {
        if (err) return sendJson(res, 400, { success: false, error: err.message });
        sendJson(res, 200, Object.assign({ success: true }, payload));
      });
    });
  }

  if (req.method === 'POST' && req.url === '/refresh-sub') {
    return readBody(req, function () {
      refreshSubscription(function (err, payload) {
        if (err) return sendJson(res, 400, { success: false, error: err.message });
        sendJson(res, 200, Object.assign({ success: true }, payload));
      });
    });
  }

  if (req.method === 'POST' && req.url === '/autostart') {
    return readBody(req, function (body) {
      var data;
      try { data = JSON.parse(body); } catch (e) { return sendJson(res, 400, { success: false, error: 'Некорректный JSON' }); }
      setAutostart(!!data.enable, function (err, payload) {
        if (err) return sendJson(res, 400, { success: false, error: err.message });
        sendJson(res, 200, Object.assign({ success: true }, payload));
      });
    });
  }

  if (req.method === 'POST' && req.url === '/mode') {
    return readBody(req, function (body) {
      var data;
      try { data = JSON.parse(body); } catch (e) { return sendJson(res, 400, { success: false, error: 'Некорректный JSON' }); }
      setMode(data.mode, function (err, payload) {
        if (err) return sendJson(res, 400, { success: false, error: err.message });
        sendJson(res, 200, Object.assign({ success: true }, payload));
      });
    });
  }

  sendJson(res, 404, { success: false, error: 'not found' });
});

server.on('error', function (err) {
  console.log('panel server error: ' + err.message);
});

function init() {
  mkdirp(SAVE);
  mkdirp(RUNTIME);
  loadState();
  migrateFromProxyTune();
  loadState();
  try { fs.chmodSync(XRAY, 493); } catch (e) {}
  try { fs.chmodSync(TUN2SOCKS, 493); } catch (e) {}
  getTvIp(function () {});
  setInterval(function () { getTvIp(function () {}); }, 60000);
  server.listen(PORT, '0.0.0.0', function () {
    console.log('Jarvis VPN panel listening on ' + PORT);
  });
  setInterval(function () {
    if (!subscription.url || refreshing) return;
    if (Date.now() < nextUpdate) return;
    refreshSubscription(function (err) {
      if (err) console.log('subscription refresh: ' + err.message);
    });
  }, 60000);
  if (fs.existsSync(AUTOSTART_FLAG) && currentLink && !isRunning()) {
    setTimeout(function () {
      cp.execFile('/usr/bin/curl', ['-fsS', '--max-time', '1', 'http://127.0.0.1:8888/status'], function (err) {
        if (!err) return;
        startVpn(function (e) { if (e) console.log('autostart: ' + e.message); });
      });
    }, 5000);
  }
}

init();
