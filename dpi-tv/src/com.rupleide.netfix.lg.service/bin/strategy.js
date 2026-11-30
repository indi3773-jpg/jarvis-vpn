'use strict';

function shellSplit(value) {
  const tokens = [];
  let current = '';
  let quote = '';
  let escaping = false;
  let started = false;

  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (escaping) {
      current += ch;
      escaping = false;
      started = true;
    } else if (ch === '\\' && quote === '"') {
      escaping = true;
      started = true;
    } else if (quote) {
      if (ch === quote) quote = '';
      else current += ch;
      started = true;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) {
        tokens.push(current);
        current = '';
        started = false;
      }
    } else {
      current += ch;
      started = true;
    }
  }

  if (quote || escaping) throw new Error('Unclosed quote in strategy');
  if (started) tokens.push(current);
  return tokens;
}

function validateStrategy(value) {
  if (typeof value !== 'string') throw new Error('Strategy must be a string');
  const strategy = value.trim();
  if (!strategy || strategy.length > 2048) throw new Error('Strategy length must be 1..2048');
  if (/[\r\n;|&`$<>\\]/.test(strategy)) throw new Error('Strategy contains forbidden characters');
  const tokens = shellSplit(strategy);
  if (!tokens.length || tokens.length > 160) throw new Error('Invalid strategy argument count');
  for (const token of tokens) {
    if (!/^[A-Za-z0-9_:\/\.,+*?={}\[\] -]+$/.test(token)) {
      throw new Error('Strategy contains an unsupported argument');
    }
    if (/^-(i|p|c|h)(?:$|[0-9])/.test(token) || /^--(ip|port|config|help|version)(?:=|$)/.test(token)) {
      throw new Error('Listener and service options are managed by Jarvis DPI TV');
    }
  }
  return strategy;
}

function runnableArgs(strategy) {
  return shellSplit(validateStrategy(strategy).replace(/\{sni\}/g, 'www.youtube.com'));
}

module.exports = {
  shellSplit: shellSplit,
  validateStrategy: validateStrategy,
  runnableArgs: runnableArgs
};
