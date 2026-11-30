'use strict';

const fs = require('fs');
const net = require('net');
const dgram = require('dgram');
const dns = require('dns');
const path = require('path');

const config = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const host = '127.0.0.1';
const dnsHost = config.dnsHost || '127.0.0.2';
const resolver = new dns.Resolver();
resolver.setServers(config.upstreamDns);
const pendingDns = Object.create(null);
const startedAt = new Date().toISOString();
let shuttingDown = false;

function log(message) {
  process.stdout.write(new Date().toISOString() + ' ' + message + '\n');
}

function writeStatus(value) {
  value.updatedAt = new Date().toISOString();
  const target = config.statusFile;
  const temporary = target + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify(value));
    fs.renameSync(temporary, target);
  } catch (error) {
    process.stderr.write(String(error) + '\n');
  }
}

function fail(message, error) {
  const detail = error ? ': ' + error.message : '';
  log(message + detail);
  writeStatus({ running: false, version: config.version, transport: config.transport, mode: config.mode, error: message + detail });
  process.exit(1);
}

function readName(buffer, offset) {
  let position = offset;
  let end = -1;
  let jumps = 0;
  const labels = [];
  let total = 0;
  while (position < buffer.length && jumps < 128) {
    const length = buffer[position];
    if ((length & 0xc0) === 0xc0) {
      if (position + 1 >= buffer.length) return null;
      if (end < 0) end = position + 2;
      position = ((length & 0x3f) << 8) | buffer[position + 1];
      jumps += 1;
      continue;
    }
    if ((length & 0xc0) !== 0) return null;
    position += 1;
    if (length === 0) {
      if (end < 0) end = position;
      return { name: labels.join('.').toLowerCase(), end: end };
    }
    if (position + length > buffer.length || total + length > 253) return null;
    labels.push(buffer.toString('ascii', position, position + length));
    total += length + 1;
    position += length;
  }
  return null;
}

function parseQuestion(buffer) {
  if (buffer.length < 12) return null;
  const question = readName(buffer, 12);
  if (!question || question.end + 4 > buffer.length) return null;
  return {
    name: question.name,
    type: buffer.readUInt16BE(question.end),
    end: question.end + 4
  };
}

function shouldHijack(name) {
  if (!name || name === 'localhost' || name.endsWith('.local')) return false;
  if (config.mode === 'all') return true;
  return config.domains.some(function (suffix) {
    return name === suffix || name.endsWith('.' + suffix);
  });
}

function buildDnsReply(query, flags, answer) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(query.id, 0);
  header.writeUInt16BE(flags, 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(answer ? 1 : 0, 6);
  return Buffer.concat([header, query.raw.subarray(12, query.parsed.end), answer || Buffer.alloc(0)]);
}

function localAnswer(query) {
  if (query.parsed.type === 28) return buildDnsReply(query, 0x8180, null);
  if (query.parsed.type !== 1) return null;
  const answer = Buffer.alloc(16);
  answer.writeUInt16BE(0xc00c, 0);
  answer.writeUInt16BE(1, 2);
  answer.writeUInt16BE(1, 4);
  answer.writeUInt32BE(30, 6);
  answer.writeUInt16BE(4, 10);
  answer[12] = 127;
  answer[13] = 0;
  answer[14] = 0;
  answer[15] = 1;
  return buildDnsReply(query, 0x8180, answer);
}

const udpDns = dgram.createSocket('udp4');
const upstreamUdp = dgram.createSocket('udp4');
udpDns.on('message', function (message, remote) {
  const parsed = parseQuestion(message);
  if (!parsed) return;
  const query = { id: message.readUInt16BE(0), raw: message, parsed: parsed };
  if (shouldHijack(parsed.name)) {
    const answer = localAnswer(query);
    if (answer) {
      udpDns.send(answer, 0, answer.length, remote.port, remote.address);
      return;
    }
  }
  const key = String(query.id);
  const previous = pendingDns[key];
  if (previous) clearTimeout(previous.timer);
  const entry = { remote: remote, timer: null };
  entry.timer = setTimeout(function () {
    delete pendingDns[key];
    const failure = buildDnsReply(query, 0x8182, null);
    udpDns.send(failure, 0, failure.length, remote.port, remote.address);
  }, 3000);
  pendingDns[key] = entry;
  const upstreamAddress = config.upstreamDns[0];
  upstreamUdp.send(message, 0, message.length, 53, upstreamAddress, function (error) {
    if (!error) return;
    clearTimeout(entry.timer);
    delete pendingDns[key];
    const failure = buildDnsReply(query, 0x8182, null);
    udpDns.send(failure, 0, failure.length, remote.port, remote.address);
  });
});

upstreamUdp.on('message', function (message, remote) {
  if (remote.address !== config.upstreamDns[0] || remote.port !== 53) return;
  const id = message.readUInt16BE(0);
  const entry = pendingDns[String(id)];
  if (!entry) return;
  clearTimeout(entry.timer);
  delete pendingDns[String(id)];
  udpDns.send(message, 0, message.length, entry.remote.port, entry.remote.address);
});

function forwardDnsTcp(socket) {
  let buffer = Buffer.alloc(0);
  let forwarded = false;
  socket.on('data', function (chunk) {
    if (forwarded) return;
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length < 2) return;
    const length = buffer.readUInt16BE(0);
    if (buffer.length < length + 2) return;
    forwarded = true;
    socket.pause();
    const upstream = net.connect(53, config.upstreamDns[0]);
    const timer = setTimeout(function () { upstream.destroy(); socket.destroy(); }, 3000);
    let upstreamBuffer = Buffer.alloc(0);
    upstream.on('connect', function () { upstream.write(buffer.subarray(0, length + 2)); });
    upstream.on('data', function (response) {
      upstreamBuffer = Buffer.concat([upstreamBuffer, response]);
      if (upstreamBuffer.length < 2) return;
      const responseLength = upstreamBuffer.readUInt16BE(0) + 2;
      if (upstreamBuffer.length < responseLength) return;
      clearTimeout(timer);
      socket.write(upstreamBuffer.subarray(0, responseLength));
      upstream.end();
      socket.end();
    });
    upstream.on('error', function () { clearTimeout(timer); socket.destroy(); });
  });
  socket.on('error', function () {});
}

const tcpDns = net.createServer(forwardDnsTcp);

function extractSni(buffer) {
  if (buffer.length < 9 || buffer[0] !== 22) return null;
  const handshakeLength = buffer.readUIntBE(5, 3);
  let position = 9;
  const limit = Math.min(buffer.length, 9 + handshakeLength);
  function take(length) {
    if (position + length > limit) throw new Error('short ClientHello');
    const value = buffer.subarray(position, position + length);
    position += length;
    return value;
  }
  try {
    take(34);
    const sessionLength = take(1)[0];
    take(sessionLength);
    const cipherLength = take(2).readUInt16BE(0);
    take(cipherLength);
    const compressionLength = take(1)[0];
    take(compressionLength);
    if (position + 2 > limit) return null;
    const extensionsLength = take(2).readUInt16BE(0);
    const extensionsEnd = Math.min(limit, position + extensionsLength);
    while (position + 4 <= extensionsEnd) {
      const type = take(2).readUInt16BE(0);
      const length = take(2).readUInt16BE(0);
      if (position + length > extensionsEnd) return null;
      const extension = take(length);
      if (type !== 0 || extension.length < 5) continue;
      const listLength = extension.readUInt16BE(0);
      let offset = 2;
      const listEnd = Math.min(extension.length, 2 + listLength);
      while (offset + 3 <= listEnd) {
        const nameType = extension[offset];
        const nameLength = extension.readUInt16BE(offset + 1);
        offset += 3;
        if (offset + nameLength > listEnd) return null;
        if (nameType === 0) return extension.toString('ascii', offset, offset + nameLength).toLowerCase().replace(/\.$/, '');
        offset += nameLength;
      }
    }
  } catch (ignore) {
    return null;
  }
  return null;
}

function extractHttpHost(buffer) {
  const text = buffer.toString('latin1');
  const match = /\r?\nhost:\s*([^\r\n]+)/i.exec(text);
  if (!match) return null;
  return match[1].trim().split(':')[0].toLowerCase().replace(/\.$/, '');
}

function socksConnect(address, port, callback) {
  const socket = net.connect(config.proxyPort, config.proxyHost);
  let stage = 0;
  let buffer = Buffer.alloc(0);
  let finished = false;
  function done(error) {
    if (finished) return;
    finished = true;
    socket.removeListener('data', onData);
    socket.setTimeout(0);
    if (error) {
      socket.destroy();
      callback(error);
    } else {
      callback(null, socket);
    }
  }
  function onData(chunk) {
    buffer = Buffer.concat([buffer, chunk]);
    if (stage === 0) {
      if (buffer.length < 2) return;
      if (buffer[0] !== 5 || buffer[1] !== 0) return done(new Error('SOCKS5 greeting failed'));
      stage = 1;
      buffer = buffer.subarray(2);
      const request = Buffer.alloc(10);
      request[0] = 5;
      request[1] = 1;
      request[3] = 1;
      const parts = address.split('.');
      for (let i = 0; i < 4; i += 1) request[4 + i] = parseInt(parts[i], 10);
      request.writeUInt16BE(port, 8);
      socket.write(request);
      return;
    }
    if (buffer.length < 4) return;
    if (buffer[0] !== 5 || buffer[1] !== 0) return done(new Error('SOCKS5 CONNECT failed'));
    const type = buffer[3];
    let needed = 10;
    if (type === 4) needed = 22;
    if (type === 3) {
      if (buffer.length < 5) return;
      needed = 7 + buffer[4];
    }
    if (type !== 1 && type !== 3 && type !== 4) return done(new Error('SOCKS5 address type failed'));
    if (buffer.length < needed) return;
    done(null);
  }
  socket.on('connect', function () { socket.write(Buffer.from([5, 1, 0])); });
  socket.on('data', onData);
  socket.on('error', done);
  socket.setTimeout(15000, function () { done(new Error('SOCKS5 timeout')); });
}

function resolveTarget(hostname, callback) {
  resolver.resolve4(hostname, function (error, addresses) {
    if (error || !addresses || !addresses.length) {
      callback(error || new Error('DNS returned no IPv4 address'));
      return;
    }
    callback(null, addresses[0]);
  });
}

function handleConnection(client, tls) {
  let initial = Buffer.alloc(0);
  let completed = false;
  client.setTimeout(10000, function () { client.destroy(); });
  client.on('error', function () {});
  client.on('data', function onData(chunk) {
    initial = Buffer.concat([initial, chunk]);
    if (initial.length > 131072) {
      client.destroy();
      return;
    }
    let hostname = null;
    if (tls && initial.length >= 5 && initial[0] === 22) {
      hostname = extractSni(initial);
      if (!hostname) {
        const recordLength = initial.readUInt16BE(3);
        if (initial.length < recordLength + 5) return;
      }
    } else {
      const headerEnd = initial.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      hostname = extractHttpHost(initial);
    }
    if (!hostname) {
      log('missing SNI or Host');
      client.destroy();
      return;
    }
    if (completed) return;
    completed = true;
    client.removeListener('data', onData);
    client.setTimeout(0);
    client.pause();
    const port = tls ? 443 : 80;
    log('route ' + hostname + ':' + port);
    resolveTarget(hostname, function (error, address) {
      if (error) {
        log('resolve failed ' + hostname + ': ' + error.message);
        client.destroy();
        return;
      }
      socksConnect(address, port, function (socksError, upstream) {
        if (socksError) {
          log('SOCKS failed ' + hostname + ': ' + socksError.message);
          client.destroy();
          return;
        }
        upstream.on('error', function () { client.destroy(); });
        upstream.on('close', function () { client.destroy(); });
        client.on('close', function () { upstream.destroy(); });
        upstream.write(initial);
        client.pipe(upstream);
        upstream.pipe(client);
        client.resume();
      });
    });
  });
}

const httpProxy = net.createServer(function (socket) { handleConnection(socket, false); });
const httpsProxy = net.createServer(function (socket) { handleConnection(socket, true); });
const servers = [udpDns, upstreamUdp, tcpDns, httpProxy, httpsProxy];

function listen(server, port, name, next, datagram) {
  const bindHost = server === udpDns || server === tcpDns ? dnsHost : host;
  function ready() {
    log(name + ' listening on ' + bindHost + ':' + port);
    if (next) next();
  }
  server.on('error', function (error) { fail(name + ' listen failed', error); });
  if (datagram || (typeof server.bind === 'function' && typeof server.listen !== 'function')) server.bind(port, bindHost, ready);
  else server.listen(port, bindHost, ready);
}

listen(udpDns, config.dnsPort, 'DNS/UDP', function () {
  listen(tcpDns, config.dnsPort, 'DNS/TCP', function () {
    listen(httpProxy, config.httpPort, 'HTTP', function () {
      listen(httpsProxy, config.httpsPort, 'HTTPS', function () {
        writeStatus({
          running: true,
          version: config.version,
          transport: config.transport,
          mode: config.mode,
          domainsCount: config.domains.length,
          upstreamDns: config.upstreamDns,
          proxyPort: config.proxyPort,
          pid: process.pid,
          startedAt: startedAt
        });
        log('ready');
      });
    });
  });
});

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  servers.forEach(function (server) {
    try { server.close(); } catch (ignore) {}
  });
  writeStatus({ running: false, version: config.version, transport: config.transport, mode: config.mode });
  setTimeout(function () { process.exit(0); }, 250);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('uncaughtException', function (error) { fail('uncaught exception', error); });
