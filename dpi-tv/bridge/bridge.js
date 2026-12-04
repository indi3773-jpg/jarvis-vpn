'use strict';
var http = require('http');
var cp = require('child_process');
var fs = require('fs');
var PORT = 18080;
var LOG = '/tmp/jarvis-bridge-requests.log';
var PID = '/tmp/jarvis-bridge.pid';
var BIN = __dirname;
var APP_ID = 'com.github.indi3773-jpg.jarvisdpi';
var SERVICE_ID = APP_ID + '.service';
var controlPath = '/services/' + SERVICE_ID + '/bin/control.js';

function logLine(text) {
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 200000) fs.unlinkSync(LOG);
    fs.appendFileSync(LOG, new Date().toISOString() + ' ' + text + '\n');
  } catch (ignore) {}
}

function send(res, code, obj) {
  var body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function allowed(command) {
  var escapedControl = controlPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  var escapedService = SERVICE_ID.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  var control = new RegExp('^(?:/usr/bin/)?node\\s+\\S*' + escapedControl + '\\s+[a-z][a-z0-9-]*(?:\\s+\'[^\']*\')?$');
  var scripts = new RegExp('^/bin/sh\\s+\\S*/services/' + escapedService + '/bin/(?:start|stop)\\.sh$');
  return control.test(command) || scripts.test(command);
}

function originAllowed(origin) {
  if (!origin || origin === 'null') return true;
  if (/^file:\/\//.test(origin)) return true;
  if (/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin)) return true;
  return false;
}

var server = http.createServer(function (req, res) {
  if (!originAllowed(req.headers.origin || '')) {
    send(res, 403, { returnValue: false, errorText: 'forbidden origin' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
    });
    res.end();
    return;
  }
  if (req.method === 'GET' && req.url === '/health') {
    send(res, 200, { returnValue: true, pid: process.pid });
    return;
  }
  var chunks = '';
  req.on('data', function (data) { chunks += data; });
  req.on('end', function () {
    var command = '';
    if (req.method === 'POST' && chunks) {
      try { command = JSON.parse(chunks).command || ''; } catch (ignore) {}
    }
    if (!command) {
      send(res, 400, { returnValue: false, errorText: 'no command', stdoutString: '', stderrString: 'no command' });
      return;
    }
    if (!allowed(command)) {
      logLine('DENIED ' + command.slice(0, 120));
      send(res, 403, { returnValue: false, errorText: 'command denied', stdoutString: '', stderrString: 'command denied' });
      return;
    }
    logLine(command.slice(0, 120));
    cp.execFile('/bin/sh', ['-c', command], { timeout: 120000, maxBuffer: 8388608 }, function (err, stdout, stderr) {
      if (err) {
        send(res, 200, {
          returnValue: false,
          errorText: 'Command failed: ' + command + '\n' + (stderr || err.message || ''),
          stdoutString: stdout || '',
          stderrString: stderr || String(err.message || err)
        });
      } else {
        send(res, 200, { returnValue: true, stdoutString: stdout || '', stderrString: stderr || '' });
      }
    });
  });
});

server.on('error', function (err) {
  if (err && err.code === 'EADDRINUSE') {
    console.log('jarvis bridge already running');
    process.exit(0);
  }
  console.error('jarvis bridge error: ' + err.message);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', function () {
  try { fs.writeFileSync(PID, String(process.pid)); } catch (ignore) {}
  console.log('jarvis bridge listening on ' + PORT + ' (' + BIN + ')');
});
