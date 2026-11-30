'use strict';

const childProcess = require('child_process');
const dns = require('dns');
const net = require('net');
const path = require('path');
const tls = require('tls');
const strategy = require('./strategy');

const BINARY = path.join(__dirname, 'ciadpi-armv7l');
const PORT = 19080;

function resolveTarget(servers, callback) {
  const resolver = new dns.Resolver();
  resolver.setServers(servers);
  let done = false;
  const timer = setTimeout(function () {
    if (done) return;
    done = true;
    callback(new Error('Upstream DNS timeout'));
  }, 4000);
  resolver.resolve4('www.youtube.com', function (error, addresses) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (error || !addresses || !addresses.length) callback(error || new Error('YouTube DNS returned no A record'));
    else callback(null, addresses[0]);
  });
}

function tlsProbe(address, callback) {
  const started = Date.now();
  let socket;
  let secure;
  let stage = 0;
  let buffer = Buffer.alloc(0);
  let response = '';
  let finished = false;
  let deadline;

  function finish(result) {
    if (finished) return;
    finished = true;
    clearTimeout(deadline);
    if (secure) {
      try { secure.destroy(); } catch (ignore) {}
    }
    if (socket) {
      try { socket.destroy(); } catch (ignore) {}
    }
    callback(result);
  }

  deadline = setTimeout(function () {
    finish({ ok: false, http: 0, latency: Date.now() - started, error: 'TLS probe timeout' });
  }, 9000);

  try {
    socket = net.connect(PORT, '127.0.0.1');
  } catch (error) {
    finish({ ok: false, http: 0, latency: Date.now() - started, error: error.message });
    return;
  }

  socket.on('error', function (error) {
    finish({ ok: false, http: 0, latency: Date.now() - started, error: error.message });
  });
  socket.on('connect', function () { socket.write(Buffer.from([5, 1, 0])); });
  socket.on('data', function onData(chunk) {
    if (finished) return;
    buffer = Buffer.concat([buffer, chunk]);
    if (stage === 0) {
      if (buffer.length < 2) return;
      if (buffer[0] !== 5 || buffer[1] !== 0) {
        finish({ ok: false, http: 0, latency: Date.now() - started, error: 'SOCKS5 greeting failed' });
        return;
      }
      buffer = buffer.subarray(2);
      stage = 1;
      const request = Buffer.alloc(10);
      request[0] = 5;
      request[1] = 1;
      request[3] = 1;
      address.split('.').forEach(function (part, index) { request[4 + index] = parseInt(part, 10); });
      request.writeUInt16BE(443, 8);
      socket.write(request);
      return;
    }
    if (stage === 1) {
      if (buffer.length < 4) return;
      if (buffer[0] !== 5 || buffer[1] !== 0) {
        finish({ ok: false, http: 0, latency: Date.now() - started, error: 'SOCKS5 CONNECT failed' });
        return;
      }
      let needed = 10;
      if (buffer[3] === 4) needed = 22;
      if (buffer[3] === 3) {
        if (buffer.length < 5) return;
        needed = 7 + buffer[4];
      }
      if (buffer.length < needed) return;
      buffer = buffer.subarray(needed);
      stage = 2;
      try {
        secure = tls.connect({ socket: socket, servername: 'www.youtube.com', rejectUnauthorized: false }, function () {
          secure.write('GET / HTTP/1.1\r\nHost: www.youtube.com\r\nConnection: close\r\n\r\n');
        });
      } catch (error) {
        finish({ ok: false, http: 0, latency: Date.now() - started, error: error.message });
        return;
      }
      secure.on('data', function (data) {
        if (finished) return;
        response += data.toString('latin1');
        if (response.indexOf('\r\n') < 0) return;
        const status = /^HTTP\/1\.[01] (\d+)/.exec(response);
        const http = status ? Number(status[1]) : 0;
        finish({ ok: http >= 200 && http < 400, http: http, latency: Date.now() - started, error: '' });
      });
      secure.on('error', function (error) {
        finish({ ok: false, http: 0, latency: Date.now() - started, error: error.message });
      });
    }
  });
}

function runProbe(command, options, callback) {
  let args;
  try {
    args = strategy.runnableArgs(command);
  } catch (error) {
    callback({ ok: false, strategy: command, error: error.message, latency: null, http: 0 });
    return;
  }
  const servers = options && Array.isArray(options.upstreamDns) && options.upstreamDns.length ? options.upstreamDns : ['192.168.3.1'];
  resolveTarget(servers, function (dnsError, address) {
    if (dnsError) {
      callback({ ok: false, strategy: command, error: dnsError.message, latency: null, http: 0 });
      return;
    }
    startProxy(address);
  });

  function startProxy(address) {
    const proxyArgs = ['-i', '127.0.0.1', '-p', String(PORT)].concat(args, ['-x', '1']);
    let proxy;
    let output = '';
    let finished = false;
    let startTimer = null;
    let deadline = null;

    function finish(result) {
      if (finished) return;
      finished = true;
      clearTimeout(startTimer);
      clearTimeout(deadline);
      if (proxy) {
        try { proxy.kill('SIGTERM'); } catch (ignore) {}
      }
      setTimeout(function () {
        if (proxy) {
          try { proxy.kill('SIGKILL'); } catch (ignore) {}
        }
        callback(result);
      }, 120);
    }

    try {
      proxy = childProcess.spawn(BINARY, proxyArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      finish({ ok: false, strategy: command, error: error.message, latency: null, http: 0 });
      return;
    }
    proxy.stdout.on('data', function (chunk) { if (output.length < 8192) output += chunk.toString(); });
    proxy.stderr.on('data', function (chunk) { if (output.length < 8192) output += chunk.toString(); });
    proxy.on('error', function (error) {
      finish({ ok: false, strategy: command, error: error.message, latency: null, http: 0 });
    });

    startTimer = setTimeout(function () {
      tlsProbe(address, function (result) {
        if (!result.ok && !result.error) result.error = output.trim() || 'YouTube TLS probe failed';
        result.strategy = command;
        finish(result);
      });
    }, 450);
    deadline = setTimeout(function () {
      finish({ ok: false, strategy: command, error: 'Probe timeout', latency: null, http: 0 });
    }, 12000);
  }
}

module.exports = {
  runProbe: runProbe
};
