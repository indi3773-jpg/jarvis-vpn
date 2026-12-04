(function () {
  'use strict';

  window.__jarvisPatch = 'v4';

  var appId = 'com.github.indi3773-jpg.jarvisdpi';
  var serviceId = appId + '.service';
  var appPath = String(window.location.pathname || '').replace(/\/[^/]*$/, '/');
  var bin = appPath.replace('/applications/' + appId + '/', '/services/' + serviceId + '/') + 'bin/';
  if (bin.indexOf('/services/' + serviceId + '/') < 0) {
    bin = '/media/developer/apps/usr/palm/services/' + serviceId + '/bin/';
  }
  var hbcUri = 'luna://org.webosbrew.hbchannel.service/exec';
  var defaultStrategy = '-o1 -a1 -r-5+se';
  var donation = { bank: 'Т-Банк', card: '2200 7020 6125 5662' };
  var state = {
    page: 'home',
    settings: null,
    network: { key: 'unknown', gateway: '', name: 'Сеть не определена' },
    status: { running: false, network: stateNetwork() },
    strategies: [],
    visibleStrategies: [],
    filter: 'all',
    query: '',
    busy: false,
    busyAction: null,
    statusBusy: false,
    latency: null,
    dnsDirty: false,
    autostart: { supported: false, enabled: false },
    autostartBusy: false,
    scanTimer: null,
    scanHideTimer: null,
    pollTimer: null,
    latencyTimer: null,
    modalOpen: false,
    modalAction: null,
    lastFocus: null,
    toastTimer: null
  };

  function stateNetwork() {
    return { key: 'unknown', gateway: '', name: 'Сеть не определена' };
  }

  function byId(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function normalize(value) { return String(value || '').trim().replace(/\s+/g, ' '); }
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function validDnsAddress(value) {
    return /^[0-9.]+$/.test(value) || /^(?=.{4,253}$)([A-Za-z0-9-]{1,63}\.)+[A-Za-z]{2,63}$/.test(value);
  }
  function encode(value) {
    var text = encodeURIComponent(JSON.stringify(value)).replace(/%([0-9A-F]{2})/g, function (match, hex) {
      return String.fromCharCode(parseInt(hex, 16));
    });
    return btoa(text);
  }

  var bridgeUrl = 'http://127.0.0.1:18080/exec';

  function lunaBridge(uri, body, done) {
    if (window.webOS && window.webOS.service && window.webOS.service.request) {
      var options = {};
      Object.keys(body).forEach(function (key) { options[key] = body[key]; });
      options.onSuccess = function (response) { done(null, response); };
      options.onFailure = function (error) { done(error); };
      window.webOS.service.request(uri, options);
      return;
    }
    if (typeof PalmServiceBridge === 'undefined') {
      done(new Error('Luna bridge недоступен'));
      return;
    }
    var connection = new PalmServiceBridge();
    connection.onservicepermission = function () {};
    connection.ontimeout = function () { done(new Error('Luna timeout')); };
    connection.onservicecallback = function (data) {
      var response = {};
      try { response = typeof data === 'string' ? JSON.parse(data) : data; } catch (ignore) {}
      connection.cancel();
      setTimeout(function () {
        if (!response || response.returnValue === false) done(new Error(response && response.errorText || 'Luna error'));
        else done(null, response);
      }, 0);
    };
    connection.call(uri, JSON.stringify(body));
  }

  function bridge(uri, body, callback) {
    var called = false;
    function done(error, response) {
      if (called) return;
      called = true;
      callback(error, response);
    }
    var lunaStarted = false;
    function useLuna() {
      if (called || lunaStarted) return;
      lunaStarted = true;
      lunaBridge(uri, body, done);
    }
    if (uri === hbcUri && typeof XMLHttpRequest !== 'undefined') {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', bridgeUrl, true);
      xhr.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');
      xhr.timeout = 150000;
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (xhr.status === 0) { useLuna(); return; }
        var result = {};
        try { result = JSON.parse(xhr.responseText); } catch (ignore) { done(new Error('Локальный мост вернул некорректный ответ')); return; }
        if (!result || result.returnValue === false) done(new Error(result && result.errorText || 'Команда завершилась ошибкой'), result);
        else done(null, result);
      };
      xhr.onerror = function () { useLuna(); };
      xhr.ontimeout = function () { done(new Error('Локальный мост: таймаут')); };
      xhr.send(JSON.stringify({ command: body.command }));
      return;
    }
    useLuna();
  }

  function execCommand(command, callback) {
    bridge(hbcUri, { command: command }, function (error, response) {
      if (error) {
        callback(error);
        return;
      }
      var stdout = String(response && response.stdoutString || '');
      var stderr = String(response && response.stderrString || '');
      if (!stdout && stderr) {
        callback(new Error(stderr.trim() || 'Команда завершилась ошибкой'));
        return;
      }
      callback(null, stdout, stderr);
    });
  }

  function parseJson(text) {
    var value = String(text || '').trim();
    try { return JSON.parse(value); } catch (ignore) {}
    var start = value.indexOf('{');
    var end = value.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(value.slice(start, end + 1));
    throw new Error('Служба вернула некорректный JSON');
  }

  function control(action, payload, callback) {
    var command = 'node ' + bin + 'control.js ' + action;
    if (payload !== undefined && payload !== null && payload !== '') command += " '" + payload + "'";
    execCommand(command, function (error, stdout) {
      if (error) {
        callback(error);
        return;
      }
      try { callback(null, parseJson(stdout)); } catch (parseError) { callback(parseError); }
    });
  }

  function transport(action, callback) {
    if (state.busy) return;
    state.busy = true;
    state.busyAction = action;
    byId('powerButton').disabled = true;
    byId('reconnectButton').disabled = true;
    renderStatus();
    function finish(error) {
      state.busy = false;
      state.busyAction = null;
      byId('powerButton').disabled = false;
      byId('reconnectButton').disabled = false;
      if (error) toast(error.message || String(error), true);
      refreshStatus(function () { if (callback) callback(error); });
    }
    if (action === 'restart') {
      execCommand('/bin/sh ' + bin + 'stop.sh', function (stopError) {
        if (stopError) { finish(stopError); return; }
        execCommand('/bin/sh ' + bin + 'start.sh', finish);
      });
    } else {
      execCommand('/bin/sh ' + bin + action + '.sh', finish);
    }
  }

  function toast(message, isError) {
    var element = byId('toast');
    element.textContent = message;
    element.className = 'toast' + (isError ? ' error' : '');
    element.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { element.hidden = true; }, 4200);
  }

  function iconStar(filled) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.4 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6-4.4-4.3 6.1-.9z"/></svg>';
  }

  function allStrategies() {
    var builtins = state.strategies.map(function (item) {
      return { id: 'b:' + item.id, key: 'b:' + item.id, name: item.name, args: item.args, category: item.category, custom: false };
    });
    var custom = (state.settings && state.settings.customStrategies || []).map(function (item) {
      return { id: 'c:' + item.id, key: 'c:' + item.id, name: item.name, args: item.args, category: 'custom', custom: true };
    });
    return builtins.concat(custom);
  }

  function strategyName(args) {
    var found = allStrategies().filter(function (item) { return normalize(item.args) === normalize(args); })[0];
    return found ? found.name : 'Custom';
  }

  function activeArgs() {
    return state.settings ? state.settings.activeStrategy : defaultStrategy;
  }

  function renderStatus() {
    var status = state.status || {};
    var running = !!status.running;
    var stopping = state.busy && state.busyAction === 'stop';
    var connecting = state.busy && !stopping;
    var busy = state.busy;
    var failed = !!status.error;
    var power = byId('powerButton');
    power.className = 'orb-button' + (busy ? ' connecting' : running ? ' running' : failed ? ' error' : '');
    power.setAttribute('aria-label', stopping ? 'Останавливаем DPI' : running ? 'Отключить DPI' : 'Включить DPI');
    var reconnect = byId('reconnectButton');
    if (reconnect) reconnect.disabled = busy || (!running && !failed);
    byId('stateDot').className = 'state-dot' + (busy ? ' connecting' : running ? ' on' : failed ? ' error' : '');
    byId('railDot').className = 'rail-dot' + (busy ? ' connecting' : running ? ' on' : failed ? ' error' : '');
    byId('railState').textContent = stopping ? 'Остановка' : connecting ? 'Запуск' : running ? 'Активен' : failed ? 'Ошибка' : 'Выключен';
    byId('stateTitle').textContent = stopping ? 'Отключение…' : connecting ? 'Подключение…' : running ? 'DPI подключён' : failed ? 'Ошибка транспорта' : 'DPI выключен';
    var subtitle = stopping ? 'Возвращаем DNS и останавливаем ByeDPI' : connecting ? 'Проверяем DNS и соединение' : running ? 'YouTube и Google работают через обход' : 'Обычное подключение, обход выключен';
    if (!running && !busy && status.otherTransportRunning) subtitle = 'Сначала выключите другой DPI-транспорт';
    if (failed && status.error) subtitle = status.error;
    byId('stateSubtitle').textContent = subtitle;
    byId('orbTitle').textContent = stopping ? 'Отключаем' : connecting ? 'Подключаем' : running ? 'Отключить' : failed ? 'Повторить' : 'Включить';
    byId('orbSubtitle').textContent = stopping ? 'возвращаем DNS' : connecting ? 'проверяем DNS и SOCKS' : running ? 'нажмите, чтобы остановить' : failed ? 'проверьте журнал' : 'нажмите, чтобы начать';

    var network = status.network || state.network || stateNetwork();
    var networkName = network.name || (network.gateway ? 'Сеть ' + network.gateway : 'Сеть не определена');
    byId('networkLabel').textContent = networkName + (network.iface ? ' · ' + network.iface : '');
    byId('networkStat').textContent = network.gateway || '—';
    byId('latencyStat').textContent = state.latency && state.latency.ms !== null ? state.latency.ms + ' мс' : '—';
    var args = status.activeStrategy || activeArgs();
    byId('strategyStat').textContent = strategyName(args);
    byId('strategyArgs').textContent = args;
    byId('strategyArgs').title = args;
    var badge = byId('transportBadge');
    badge.className = 'status-badge' + (busy ? '' : running ? ' on' : failed ? ' error' : '');
    badge.textContent = stopping ? 'Остановка' : connecting ? 'Запуск' : running ? 'Активен' : failed ? 'Ошибка' : 'Выключен';
    renderDiagnostics(status);
  }

  function renderDiagnostics(status) {
    var summary = byId('diagnosticSummary');
    if (!summary) return;
    var systemDns = (status.routerDns || []).filter(function (value) {
      return value !== '::1' && value !== '127.0.0.1';
    });
    var items = [
      ['Сеть', (status.network && (status.network.gateway || '') || '—') + (status.network && status.network.iface ? ' · ' + status.network.iface : '')],
      ['Транспорт', status.running ? 'включён' : 'выключен'],
      ['DNS телевизора', status.dnsMounted ? 'через обход' : 'напрямую'],
      ['DNS YouTube', status.youtubeDnsMounted ? 'через обход' : 'напрямую'],
      ['DNS-сервер', status.upstreamDns || 'не выбран'],
      ['Родной DNS', systemDns.length ? systemDns.join(', ') : 'системный, автоматически'],
      ['Стратегия', strategyName(status.activeStrategy || activeArgs())],
      ['Автозапуск', state.autostart && state.autostart.enabled ? 'включён' : 'выключен']
    ];
    summary.innerHTML = items.map(function (item) {
      return '<div><span>' + esc(item[0]) + '</span><strong title="' + esc(item[1]) + '">' + esc(item[1]) + '</strong></div>';
    }).join('');
  }

  function refreshStatus(callback) {
    if (state.statusBusy) {
      if (callback) callback();
      return;
    }
    state.statusBusy = true;
    control('status', null, function (error, response) {
      state.statusBusy = false;
      if (error) {
        state.status = { running: false, network: state.network, error: error.message };
      } else {
        state.status = response;
        if (response.network) state.network = response.network;
        if (response.autostart) state.autostart = response.autostart;
      }
      renderStatus();
      if (state.page === 'strategies') renderStrategies();
      if (state.page === 'settings') renderSettings();
      if (callback) callback(error);
    });
  }

  function measureLatency() {
    control('latency', null, function (error, response) {
      state.latency = error ? { ok: false, ms: null } : response;
      renderStatus();
    });
  }

  function schedulePolling() {
    clearInterval(state.pollTimer);
    clearInterval(state.latencyTimer);
    var fast = !!(state.settings && state.settings.performanceMode);
    state.pollTimer = setInterval(function () { refreshStatus(); }, fast ? 5000 : 12000);
    state.latencyTimer = setInterval(measureLatency, 20000);
  }

  function persist(restart, callback, settingsOverride) {
    if (!state.settings && !settingsOverride) return;
    control('configure', encode(settingsOverride || state.settings), function (error, response) {
      if (error) {
        toast(error.message || String(error), true);
        if (callback) callback(error);
        return;
      }
      state.settings = response.settings;
      applyBodyMode();
      renderSettings();
      renderStrategies();
      if (restart && response.restartRequired) transport('restart', callback);
      else {
        refreshStatus(callback);
      }
    });
  }

  function applyBodyMode() {
    document.body.classList.toggle('lite', !!(state.settings && state.settings.liteAnimations));
    schedulePolling();
  }

  function navigate(page, focus) {
    if (['home', 'strategies', 'settings', 'info'].indexOf(page) < 0) return;
    state.page = page;
    if (page === 'strategies' && !state.settings) {
      settingsTries = 0;
      loadSettings();
    }
    Array.prototype.forEach.call(document.querySelectorAll('.rail-item'), function (item) {
      item.classList.toggle('selected', item.getAttribute('data-page') === page);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.page'), function (panel) {
      panel.classList.toggle('active', panel.getAttribute('data-page-panel') === page);
    });
    if (page === 'strategies') renderStrategies();
    if (page === 'settings') renderSettings();
    if (page === 'info') renderDiagnostics(state.status);
    var panel = document.querySelector('.page.active');
    panel.scrollTop = 0;
    if (focus !== false) {
      requestAnimationFrame(function () {
        var first = panel.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
        if (first) first.focus();
      });
    }
  }

  function renderStrategies() {
    if (!state.settings) return;
    var results = {};
    (state.settings.scanResults || []).forEach(function (item) { results[normalize(item.strategy)] = item; });
    var active = normalize(activeArgs());
    var list = allStrategies();
    if (state.filter === 'favorites') list = list.filter(function (item) { return state.settings.favorites.indexOf(item.key) >= 0; });
    if (state.filter === 'results') list = list.filter(function (item) { return !!results[normalize(item.args)]; });
    if (state.query) {
      var query = state.query.toLowerCase();
      list = list.filter(function (item) { return (item.name + ' ' + item.args).toLowerCase().indexOf(query) >= 0; });
    }
    list.sort(function (a, b) {
      var aa = normalize(a.args) === active ? 0 : 1;
      var bb = normalize(b.args) === active ? 0 : 1;
      if (aa !== bb) return aa - bb;
      var af = state.settings.favorites.indexOf(a.key) >= 0 ? 0 : 1;
      var bf = state.settings.favorites.indexOf(b.key) >= 0 ? 0 : 1;
      if (af !== bf) return af - bf;
      var ar = results[normalize(a.args)];
      var br = results[normalize(b.args)];
      if (ar && ar.ok && br && br.ok) return (ar.latency || 999999) - (br.latency || 999999);
      if (ar && ar.ok) return -1;
      if (br && br.ok) return 1;
      return 0;
    });
    state.visibleStrategies = list;
    var container = byId('strategyList');
    if (!list.length) {
      container.innerHTML = '<div class="empty-state">Ничего не найдено. Измените фильтр или добавьте custom-стратегию.</div>';
    } else {
      container.innerHTML = list.map(function (item, index) {
        var isActive = normalize(item.args) === active;
        var favorite = state.settings.favorites.indexOf(item.key) >= 0;
        var result = results[normalize(item.args)];
        var resultHtml = '';
        if (result) {
          resultHtml = result.ok
            ? '<span class="result-badge ok"><i></i>' + (result.latency === null ? 'OK' : result.latency + ' мс') + '</span>'
            : '<span class="result-badge fail"><i></i>ошибка</span>';
        }
        return '<article class="strategy-card' + (isActive ? ' active' : '') + '">' +
          '<button class="strategy-main" type="button" data-action="select" data-index="' + index + '">' +
            '<span class="strategy-number">' + String(index + 1).padStart(2, '0') + '</span>' +
            '<span class="strategy-copy"><strong>' + esc(item.name) + (isActive ? '<span class="active-mark">активна</span>' : '') + '</strong><code title="' + esc(item.args) + '">' + esc(item.args) + '</code></span>' +
            '<span class="strategy-result">' + resultHtml + '</span>' +
          '</button>' +
          '<button class="strategy-side' + (favorite ? ' favorite' : '') + '" type="button" data-action="favorite" data-index="' + index + '" aria-label="Избранное">' + iconStar(favorite) + '</button>' +
          (item.custom ? '<button class="strategy-side delete" type="button" data-action="delete" data-index="' + index + '" aria-label="Удалить"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' : '<button class="strategy-side" type="button" data-action="verify" data-index="' + index + '" aria-label="Проверить"><svg viewBox="0 0 24 24"><path d="M4 12.5 9 17.5 20 6.5"/></svg></button>') +
        '</article>';
      }).join('');
    }
    byId('strategyCount').textContent = list.length + ' из ' + allStrategies().length;
  }

  function selectStrategy(args) {
    state.settings.activeStrategy = args;
    persist(true);
    toast('Стратегия выбрана');
  }

  function toggleFavorite(key) {
    var index = state.settings.favorites.indexOf(key);
    if (index >= 0) state.settings.favorites.splice(index, 1);
    else state.settings.favorites.push(key);
    persist(false);
  }

  function mergeScanResults(results) {
    var merged = {};
    (state.settings.scanResults || []).forEach(function (item) { merged[normalize(item.strategy)] = item; });
    results.forEach(function (item) { merged[normalize(item.strategy)] = item; });
    state.settings.scanResults = Object.keys(merged).map(function (key) { return merged[key]; }).slice(-200);
  }

  function pollScan() {
    control('scan-status', null, function (error, scan) {
      if (error) {
        clearInterval(state.scanTimer);
        state.scanTimer = null;
        clearTimeout(state.scanHideTimer);
        state.scanHideTimer = null;
        byId('scanBanner').hidden = true;
        toast(error.message, true);
        return;
      }
      clearTimeout(state.scanHideTimer);
      state.scanHideTimer = null;
      byId('scanBanner').hidden = false;
      byId('scanTitle').textContent = scan.running ? 'Сканирование стратегий…' : 'Сканирование завершено';
      byId('scanDetail').textContent = scan.completed + ' / ' + scan.total + (scan.ranked && scan.ranked.length ? ' · успешно: ' + scan.ranked.length : '');
      byId('scanProgress').style.width = (scan.total ? Math.round(scan.completed * 100 / scan.total) : 0) + '%';
      byId('scanStopButton').hidden = !scan.running;
      if (!scan.running) {
        clearInterval(state.scanTimer);
        state.scanTimer = null;
        if (scan.results && scan.results.length) {
          mergeScanResults(scan.results);
          persist(false);
        }
        renderStrategies();
        if (scan.ranked && scan.ranked.length) toast('Лучший результат: ' + scan.ranked[0].latency + ' мс');
        else toast('Успешных стратегий не найдено', true);
        state.scanHideTimer = setTimeout(function () {
          state.scanHideTimer = null;
          byId('scanBanner').hidden = true;
        }, 6000);
      }
    });
  }

  function startScan(mode) {
    closeModal();
    clearTimeout(state.scanHideTimer);
    state.scanHideTimer = null;
    var list;
    if (mode === 'full') list = allStrategies().map(function (item) { return item.args; });
    else {
      list = (window.JARVIS_QUICK_SCAN || []).slice();
      if (list.indexOf(activeArgs()) < 0) list.unshift(activeArgs());
      (state.settings.customStrategies || []).forEach(function (item) { if (list.indexOf(item.args) < 0) list.push(item.args); });
    }
    control('scan-start', encode(list), function (error) {
      if (error) { toast(error.message, true); return; }
      clearInterval(state.scanTimer);
      pollScan();
      state.scanTimer = setInterval(pollScan, 1000);
    });
  }

  function showScanOptions() {
    showModal('Сканирование стратегий', '<p>Проверка идёт последовательно через отдельный SOCKS-порт. Активный транспорт не останавливается.</p><div class="modal-options"><button class="modal-option" type="button" data-scan-mode="quick"><strong>Быстрое</strong><span>12 проверенных кандидатов + активная и custom-стратегии. Обычно 1–2 минуты.</span></button><button class="modal-option" type="button" data-scan-mode="full"><strong>Полное</strong><span>Все встроенные стратегии. Дольше, но с полным рейтингом.</span></button></div>', []);
    Array.prototype.forEach.call(document.querySelectorAll('[data-scan-mode]'), function (button) {
      button.addEventListener('click', function () { startScan(button.getAttribute('data-scan-mode')); });
    });
  }

  function verifyStrategy(args) {
    var button = byId('verifyButton');
    button.disabled = true;
    control('verify', encode(args), function (error, result) {
      button.disabled = false;
      if (error) { toast(error.message, true); return; }
      mergeScanResults([result]);
      persist(false);
      renderStrategies();
      showModal('Результат проверки', '<div class="result-panel ' + (result.ok ? 'ok' : 'error') + '"><strong>' + (result.ok ? 'Стратегия работает' : 'Проверка не пройдена') + '</strong><p>' + esc(result.ok ? 'YouTube ответил HTTP ' + result.http + ' за ' + result.latency + ' мс.' : result.error) + '</p><p><code>' + esc(args) + '</code></p></div>', [{ label: 'Закрыть', action: closeModal }]);
    });
  }

  function showModal(title, bodyHtml, buttons, wide) {
    if (state.modalOpen) closeModal();
    state.lastFocus = document.activeElement;
    state.modalOpen = true;
    byId('modalTitle').textContent = title;
    byId('modalBody').innerHTML = bodyHtml;
    var modal = document.querySelector('.modal');
    modal.classList.toggle('wide', !!wide);
    var footer = byId('modalFooter');
    footer.innerHTML = '';
    (buttons || []).forEach(function (item) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'button ' + (item.primary ? 'primary' : item.danger ? 'danger' : 'secondary');
      button.textContent = item.label;
      button.addEventListener('click', item.action);
      footer.appendChild(button);
    });
    byId('modalBackdrop').hidden = false;
    requestAnimationFrame(function () {
      var first = byId('modalBody').querySelector('input, textarea, select, button');
      if (first) first.focus();
      else {
        var footerButton = footer.querySelector('button');
        if (footerButton) footerButton.focus();
        else byId('modalClose').focus();
      }
    });
  }

  function closeModal() {
    if (!state.modalOpen) return;
    state.modalOpen = false;
    state.modalAction = null;
    byId('modalBackdrop').hidden = true;
    if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus();
  }

  function confirmAction(title, message, label, action, danger) {
    showModal(title, '<p>' + esc(message) + '</p>', [
      { label: 'Отмена', action: closeModal },
      { label: label, primary: !danger, danger: !!danger, action: action }
    ]);
  }

  function openCustom() {
    showModal('Custom-стратегия', '<label class="modal-label" for="customName">Название</label><input class="modal-input" id="customName" type="text" maxlength="60" placeholder="Например, YouTube fast"><label class="modal-label" for="customArgs">Аргументы ByeDPI</label><textarea class="modal-input" id="customArgs" maxlength="2048" placeholder="-o1 -a1 -r-5+se"></textarea><div class="modal-error" id="customError"></div>', [
      { label: 'Отмена', action: closeModal },
      { label: 'Сохранить и выбрать', primary: true, action: function () {
        var name = byId('customName').value.trim();
        var args = byId('customArgs').value.trim();
        if (!args) { byId('customError').textContent = 'Введите аргументы стратегии.'; return; }
        if (args.length > 2048 || /[\r\n;|&`$<>\\]/.test(args) || /^-(i|p|c|h)(?:$|[0-9])/m.test(args)) {
          byId('customError').textContent = 'Недопустимые аргументы или служебные опции listener.';
          return;
        }
        var item = { id: 'custom-' + Date.now(), name: name || 'Custom', args: args };
        var next = copy(state.settings);
        next.customStrategies.push(item);
        next.activeStrategy = args;
        persist(true, function (error) {
          if (error) return;
          closeModal();
          toast('Custom-стратегия сохранена');
        }, next);
      } }
    ]);
  }

  function showDonation() {
    showModal('Отблагодарить разработчика', '<div class="donation-layout"><div class="donation-qr"><img src="images/donation-qr.png" alt="QR-код для поддержки Jarvis DPI TV"></div><div class="donation-copy"><p>Jarvis DPI TV — бесплатный проект. Если приложение снова вернуло вам YouTube, можно поддержать разработку и проверку новых стратегий.</p><div class="donation-bank">' + esc(donation.bank) + '</div><div class="donation-number">' + esc(donation.card) + '</div><div class="donation-hint">Сканируйте QR-код камерой телефона или введите номер карты в приложении банка.</div><div class="donation-thanks">Спасибо за поддержку — она помогает проекту оставаться бесплатным.</div></div></div>', [
      { label: 'Закрыть', primary: true, action: closeModal }
    ], true);
  }

  function setAutostart(enabled) {
    if (state.autostartBusy) return;
    state.autostartBusy = true;
    byId('autostartToggle').disabled = true;
    control(enabled ? 'autostart-enable' : 'autostart-disable', null, function (error, response) {
      state.autostartBusy = false;
      if (!error && response && response.autostart) state.autostart = response.autostart;
      if (error) toast(error.message || String(error), true);
      else toast(enabled ? 'Автозапуск включён' : 'Автозапуск выключен');
      renderSettings();
      renderDiagnostics(state.status);
    });
  }

  function populateDns() {
    var select = byId('dnsPreset');
    if (!select.options.length) {
      (window.JARVIS_DNS_PRESETS || []).forEach(function (item) {
        var option = document.createElement('option');
        option.value = item.id;
        option.textContent = item.name;
        select.appendChild(option);
      });
    }
  }

  function renderSettings() {
    if (!state.settings) return;
    populateDns();
    if (!state.dnsDirty) {
      byId('dnsPreset').value = state.settings.dns.preset;
      byId('customDns').value = state.settings.dns.custom;
    }
    byId('customDnsGroup').hidden = byId('dnsPreset').value !== 'custom';
    byId('animationToggle').checked = !!state.settings.liteAnimations;
    byId('performanceToggle').checked = !!state.settings.performanceMode;
    var autostart = state.autostart || {};
    byId('autostartToggle').checked = !!autostart.enabled;
    byId('autostartToggle').disabled = !autostart.supported || state.autostartBusy;
    byId('autostartNote').textContent = autostart.supported ? 'Запускать транспорт при включении ТВ' : 'Недоступно: нет Homebrew init.d';
  }

  function dnsDraft() {
    var preset = byId('dnsPreset').value;
    var custom = byId('customDns').value.trim();
    if (preset === 'custom' && !validDnsAddress(custom)) return null;
    return { preset: preset, custom: preset === 'custom' ? custom : '' };
  }

  function dnsCheck() {
    var draft = dnsDraft();
    var button = byId('dnsCheckButton');
    var result = byId('dnsResult');
    if (!draft) {
      result.className = 'inline-result error';
      result.textContent = 'Введите корректный IP или hostname.';
      byId('customDns').focus();
      return;
    }
    button.disabled = true;
    result.className = 'inline-result';
    result.textContent = 'Проверка DNS…';
    control('dns-check', encode(draft), function (error, response) {
      button.disabled = false;
      if (error) {
        result.className = 'inline-result error';
        result.textContent = error.message;
        return;
      }
      result.className = 'inline-result ' + (response.ok ? 'ok' : 'error');
      result.textContent = response.results.map(function (item) {
        return item.host + ': ' + (item.ok ? (item.addresses || item.address || []).join(', ') : item.error);
      }).join('\n') + '\nDNS: ' + response.dns + ' (' + response.server + ')';
    });
  }

  function exportSettings() {
    var payload = {
      app: 'Jarvis DPI TV',
      version: '1.2.1',
      exportedAt: new Date().toISOString(),
      settings: state.settings
    };
    var json = JSON.stringify(payload, null, 2);
    showModal('Экспорт настроек', '<p>Резервная копия настроек в формате JSON: стратегии, избранное, DNS и результаты проверок. На телевизоре нет сохранения файлов и буфера обмена, поэтому используйте этот экран для ручного переноса.</p><textarea class="modal-input" id="exportJson" readonly style="min-height:300px">' + esc(json) + '</textarea>', [
      { label: 'Закрыть', primary: true, action: closeModal }
    ], true);
  }

  function importSettings() {
    showModal('Импорт настроек', '<p>Вставьте текст резервной копии в поле ниже. Текущие настройки будут заменены после проверки.</p><label class="modal-label" for="importJson">JSON</label><textarea class="modal-input" id="importJson" placeholder="Вставьте JSON backup"></textarea><div class="modal-error" id="importError"></div>', [
      { label: 'Отмена', action: closeModal },
      { label: 'Импортировать', primary: true, action: function () {
        try {
          var parsed = JSON.parse(byId('importJson').value);
          var imported = parsed.settings || parsed;
          if (!imported || imported.schema !== 1 || typeof imported.activeStrategy !== 'string') throw new Error('Это не резервная копия Jarvis DPI TV');
          var next = Object.assign({}, state.settings, imported);
          next.dns = Object.assign({}, state.settings.dns, imported.dns || {});
          next.customStrategies = Array.isArray(imported.customStrategies) ? imported.customStrategies : [];
          next.favorites = Array.isArray(imported.favorites) ? imported.favorites : [];
          next.scanResults = Array.isArray(imported.scanResults) ? imported.scanResults : [];
          delete next.profiles;
          delete next.useProfiles;
          delete next.profileName;
          persist(false, function (error) {
            if (error) {
              byId('importError').textContent = error.message;
              return;
            }
            closeModal();
            toast('Настройки импортированы');
          }, next);
        } catch (error) {
          byId('importError').textContent = error.message;
        }
      } }
    ], true);
  }

  function showLogs() {
    control('diagnostics', null, function (error, response) {
      if (error) { toast(error.message, true); return; }
      var text = [
        'STATUS ' + JSON.stringify({ running: response.running, network: response.network, strategy: response.activeStrategy, dns: response.upstreamDns, routerDns: response.routerDns }),
        '',
        '--- PROXY ---', response.proxyLog || '',
        '', '--- BYEDPI ---', response.byedpiLog || '',
        '', '--- ERROR ---', response.errorLog || ''
      ].join('\n');
      showModal('Диагностика', '<pre class="log-view" id="logView"></pre>', [{ label: 'Закрыть', action: closeModal }], true);
      byId('logView').textContent = text;
    });
  }

  function launchYoutube() {
    control('launch-youtube', null, function (error) {
      if (error) toast(error.message, true);
      else toast('YouTube запущен');
    });
  }

  function requestYoutube() {
    if (state.status.running) { launchYoutube(); return; }
    confirmAction('Запустить YouTube?', 'Для проверки DPI сначала нужно включить транспорт. После запуска откроется официальное YouTube-приложение.', 'Включить и открыть', function () {
      closeModal();
      transport('start', function (error) { if (!error) launchYoutube(); });
    });
  }

  function resetSettings() {
    confirmAction('Сбросить настройки?', 'Транспорт будет остановлен. Custom-стратегии, DNS и результаты проверок удалятся. Настройки вернутся к значениям по умолчанию.', 'Сбросить', function () {
      closeModal();
      transport('stop', function (error) {
        if (error) return;
        control('reset', null, function (resetError) {
          if (resetError) { toast(resetError.message, true); return; }
          loadSettings();
          toast('Настройки сброшены');
        });
      });
    }, true);
  }

  var settingsTries = 0;

  function loadSettings() {
    control('get-settings', null, function (error, response) {
      if (error) {
        toast(error.message || String(error), true);
        byId('stateTitle').textContent = 'Ошибка связи';
        byId('stateSubtitle').textContent = (error.message || String(error)) + ' · попытка ' + settingsTries;
        if (settingsTries < 60) {
          settingsTries += 1;
          clearTimeout(state.settingsTimer);
          state.settingsTimer = setTimeout(loadSettings, 1500);
        }
        return;
      }
      settingsTries = 0;
      state.settings = response.settings;
      state.network = response.network || state.network;
      if (response.autostart) state.autostart = response.autostart;
      applyBodyMode();
      renderSettings();
      renderStrategies();
      refreshStatus(measureLatency);
    });
  }

  function loadStrategies() {
    state.strategies = Array.isArray(window.JARVIS_STRATEGIES) ? window.JARVIS_STRATEGIES : [];
    loadSettings();
  }

  function focusables(container) {
    return Array.prototype.filter.call(container.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'), function (element) {
      return !element.hidden && element.offsetParent !== null;
    });
  }

  function moveFocus(direction) {
    var container = state.modalOpen ? document.querySelector('.modal') : document.querySelector('.page.active');
    var items = focusables(container);
    if (!items.length) return;
    var current = document.activeElement;
    if (items.indexOf(current) < 0) {
      items[0].focus();
      return;
    }
    var rect = current.getBoundingClientRect();
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    var best = null;
    var bestScore = Infinity;
    items.forEach(function (item) {
      if (item === current) return;
      var box = item.getBoundingClientRect();
      var x = box.left + box.width / 2;
      var y = box.top + box.height / 2;
      var dx = x - cx;
      var dy = y - cy;
      var primary = direction === 'left' ? -dx : direction === 'right' ? dx : direction === 'up' ? -dy : dy;
      if (primary <= 4) return;
      var secondary = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
      var score = primary + secondary * 2.2;
      if (score < bestScore) { bestScore = score; best = item; }
    });
    if (best) {
      best.focus();
      try { best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (ignore) { best.scrollIntoView(false); }
    }
  }

  function onKeyDown(event) {
    var key = event.keyCode || event.which;
    if ((key === 461 || key === 27) && state.modalOpen) {
      event.preventDefault();
      closeModal();
      return;
    }
    if (key === 461) {
      event.preventDefault();
      if (state.page !== 'home') navigate('home');
      return;
    }
    var tag = document.activeElement ? document.activeElement.tagName : '';
    if ((tag === 'INPUT' && (document.activeElement.type === 'text' || document.activeElement.type === 'search')) || tag === 'TEXTAREA') {
      if (key === 37 || key === 39) return;
    }
    if (tag === 'SELECT') return;
    if (key === 37) { event.preventDefault(); moveFocus('left'); }
    else if (key === 38) { event.preventDefault(); moveFocus('up'); }
    else if (key === 39) { event.preventDefault(); moveFocus('right'); }
    else if (key === 40) { event.preventDefault(); moveFocus('down'); }
  }

  function bindEvents() {
    Array.prototype.forEach.call(document.querySelectorAll('.rail-item'), function (button) {
      button.addEventListener('click', function () { navigate(button.getAttribute('data-page')); });
    });
    byId('powerButton').addEventListener('click', function () { transport(state.status.running ? 'stop' : 'start'); });
    byId('reconnectButton').addEventListener('click', function () { transport('restart'); });
    byId('youtubeButton').addEventListener('click', requestYoutube);
    byId('scanButton').addEventListener('click', showScanOptions);
    byId('scanStopButton').addEventListener('click', function () {
      control('scan-stop', null, function (error) { if (error) toast(error.message, true); else pollScan(); });
    });
    byId('verifyButton').addEventListener('click', function () { verifyStrategy(activeArgs()); });
    byId('customButton').addEventListener('click', openCustom);
    byId('settingsCustomButton').addEventListener('click', openCustom);
    byId('strategySearch').addEventListener('input', function () { state.query = byId('strategySearch').value.trim(); renderStrategies(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'), function (button) {
      button.addEventListener('click', function () {
        state.filter = button.getAttribute('data-filter');
        Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'), function (item) { item.classList.toggle('selected', item === button); });
        renderStrategies();
      });
    });
    byId('strategyList').addEventListener('click', function (event) {
      var target = event.target.closest('[data-action]');
      if (!target) return;
      var item = state.visibleStrategies[Number(target.getAttribute('data-index'))];
      if (!item) return;
      var action = target.getAttribute('data-action');
      if (action === 'select') selectStrategy(item.args);
      else if (action === 'favorite') toggleFavorite(item.key);
      else if (action === 'verify') verifyStrategy(item.args);
      else if (action === 'delete') {
        confirmAction('Удалить стратегию?', item.name, 'Удалить', function () {
          state.settings.customStrategies = state.settings.customStrategies.filter(function (entry) { return 'c:' + entry.id !== item.id; });
          state.settings.favorites = state.settings.favorites.filter(function (entry) { return entry !== item.key; });
          if (normalize(state.settings.activeStrategy) === normalize(item.args)) state.settings.activeStrategy = defaultStrategy;
          closeModal();
          persist(true);
        }, true);
      }
    });

    byId('dnsPreset').addEventListener('change', function () {
      var preset = byId('dnsPreset').value;
      state.dnsDirty = true;
      byId('customDnsGroup').hidden = preset !== 'custom';
      if (preset === 'custom') byId('customDns').focus();
    });
    byId('customDns').addEventListener('input', function () { state.dnsDirty = true; });
    byId('dnsApplyButton').addEventListener('click', function () {
      var draft = dnsDraft();
      if (!draft) {
        toast('Введите корректный IP или hostname', true);
        byId('customDns').focus();
        return;
      }
      var next = copy(state.settings);
      next.dns = draft;
      state.dnsDirty = false;
      persist(true, function (error) {
        if (error) state.dnsDirty = true;
        else toast('DNS применён');
      }, next);
    });
    byId('dnsCheckButton').addEventListener('click', dnsCheck);
    byId('animationToggle').addEventListener('change', function () {
      state.settings.liteAnimations = byId('animationToggle').checked;
      applyBodyMode();
      persist(false);
    });
    byId('performanceToggle').addEventListener('change', function () {
      state.settings.performanceMode = byId('performanceToggle').checked;
      applyBodyMode();
      persist(false);
    });
    byId('autostartToggle').addEventListener('change', function () { setAutostart(byId('autostartToggle').checked); });
    byId('donateButton').addEventListener('click', showDonation);
    byId('settingsStatusButton').addEventListener('click', function () { refreshStatus(measureLatency); });
    byId('exportButton').addEventListener('click', exportSettings);
    byId('importButton').addEventListener('click', importSettings);
    byId('resetButton').addEventListener('click', resetSettings);
    byId('logsButton').addEventListener('click', showLogs);
    byId('modalClose').addEventListener('click', closeModal);
    byId('modalBackdrop').addEventListener('click', function (event) { if (event.target === byId('modalBackdrop')) closeModal(); });
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (!state.settings) { settingsTries = 0; loadSettings(); }
      refreshStatus();
    });
  }

  bindEvents();
  navigate('home', false);
  loadStrategies();
  setTimeout(function () {
    if (!state.busy && document.activeElement === document.body) byId('powerButton').focus();
  }, 2500);
}());
