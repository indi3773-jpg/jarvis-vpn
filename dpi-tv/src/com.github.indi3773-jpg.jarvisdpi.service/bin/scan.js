'use strict';

const fs = require('fs');
const path = require('path');
const probe = require('./probe');

const DATA = '/tmp/jarvisdpi-tv';
const INPUT = path.join(DATA, 'scan-input.json');
const OUTPUT = path.join(DATA, 'scan.json');

function writeState(state) {
  const temporary = OUTPUT + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(state));
  fs.renameSync(temporary, OUTPUT);
}

function main() {
  const input = JSON.parse(fs.readFileSync(INPUT, 'utf8'));
  const strategies = input.strategies;
  const state = {
    running: true,
    startedAt: input.startedAt,
    updatedAt: new Date().toISOString(),
    total: strategies.length,
    completed: 0,
    results: [],
    ranked: []
  };
  writeState(state);

  function next(index) {
    if (index >= strategies.length) {
      state.running = false;
      state.completed = strategies.length;
      state.updatedAt = new Date().toISOString();
      state.ranked = state.results.filter(function (item) { return item.ok; }).sort(function (a, b) {
        if (a.latency === null) return 1;
        if (b.latency === null) return -1;
        return a.latency - b.latency;
      });
      writeState(state);
      process.exit(0);
      return;
    }
    probe.runProbe(strategies[index], input, function (result) {
      state.results.push(result);
      state.completed += 1;
      state.updatedAt = new Date().toISOString();
      writeState(state);
      next(index + 1);
    });
  }

  next(0);
}

try {
  main();
} catch (error) {
  writeState({ running: false, error: error.message, updatedAt: new Date().toISOString(), total: 0, completed: 0, results: [], ranked: [] });
  process.exit(1);
}
