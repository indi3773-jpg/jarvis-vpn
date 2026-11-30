'use strict';

const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');
const strategy = require('./strategy');

const DATA = '/tmp/jarvisdpi-tv';
const config = JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8'));
const args = ['-i', '127.0.0.1', '-p', '1080'].concat(strategy.runnableArgs(config.activeStrategy), ['-x', '1']);
const log = fs.openSync(path.join(DATA, 'byedpi.log'), 'a');
const child = childProcess.spawn(path.join(__dirname, 'ciadpi-armv7l'), args, {
  detached: true,
  stdio: ['ignore', log, log]
});
child.on('error', function (error) {
  fs.writeSync(2, error.message + '\n');
  process.exit(1);
});
child.unref();
fs.closeSync(log);
fs.writeFileSync(path.join(DATA, 'byedpi.pid'), String(child.pid) + '\n');
