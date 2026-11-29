(function () {
  'use strict';

  var API = 'http://127.0.0.1:8099';
  var START_PANEL = '/media/developer/apps/usr/palm/applications/vless.m.vpn/panel/start.sh';
  var state = { running: false, busy: false, ready: false };
  var els = {};

  function $(id) { return document.getElementById(id); }
  function cacheElements() {
    ['powerBtn', 'powerBtnText', 'powerTitle', 'powerSub', 'keyInput',
      'refreshBtn', 'autostartToggle', 'message', 'nodeName', 'nodeCount', 'modeText',
      'updatedText', 'panelUrl', 'panelQr', 'tvIp'].forEach(function (id) { els[id] = $(id); });
  }

  function executeCommand(command) {
    return new Promise(function (resolve, reject) {
      if (typeof PalmServiceBridge === 'undefined') return reject(new Error('PalmServiceBridge недоступен'));
      var bridge = new PalmServiceBridge();
      bridge.onservicecallback = function (response) {
        try {
          var data = JSON.parse(response);
          if (data.returnValue === false) return reject(new Error(data.errorText || 'Команда отклонена'));
          resolve(data);
        } catch (e) { reject(e); }
      };
      bridge.call('luna://org.webosbrew.hbchannel.service/exec', JSON.stringify({ command: command }));
    });
  }

  function api(url, data) {
    var options = { method: data === undefined ? 'GET' : 'POST', cache: 'no-store', headers: {} };
    if (data !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(data);
    }
    return fetch(API + url, options).then(function (response) {
      return response.json().catch(function () { return { success: false, error: 'HTTP ' + response.status }; });
    }).then(function (json) {
      if (!json || json.success === false) throw new Error(json && json.error || 'Ошибка запроса');
      return json;
    });
  }

  function setMessage(text, kind) {
    els.message.textContent = text || '';
    els.message.className = 'message' + (kind ? ' ' + kind : '');
  }

  function setBusy(value) {
    state.busy = value;
    els.refreshBtn.disabled = value;
    els.autostartToggle.disabled = value;
    els.powerBtn.disabled = value;
  }

  function render(status) {
    state.running = !!status.running;
    els.powerBtn.className = 'power-btn' + (status.running ? ' on' : '');
    els.powerTitle.textContent = status.running ? 'VPN включён' : 'VPN выключен';
    els.powerSub.textContent = status.running ? 'Нажмите, чтобы отключить' : 'Нажмите, чтобы подключиться';
    els.powerBtnText.textContent = status.running ? 'Отключить VPN' : 'Включить VPN';
    els.powerBtn.setAttribute('aria-label', status.running ? 'Отключить VPN' : 'Включить VPN');
    els.autostartToggle.checked = !!status.autoStart;
    els.nodeName.textContent = status.nodeName || '—';
    els.nodeName.title = status.nodeName || '';
    els.nodeCount.textContent = String(status.subscription && status.subscription.count || 0);
    els.modeText.textContent = status.mode === 'all' ? 'Весь трафик' : 'YouTube / Google';
    if (status.subscription && status.subscription.lastUpdate) {
      els.updatedText.textContent = new Date(status.subscription.lastUpdate).toLocaleString();
    } else {
      els.updatedText.textContent = '—';
    }
    els.panelUrl.textContent = status.panelUrl || ('http://' + location.host);
    els.tvIp.textContent = status.tvIp || '—';
    if (status.tvIp) els.panelQr.src = API + '/qr.png';
  }

  function refreshStatus(silent) {
    return api('/status').then(function (status) {
      state.ready = true;
      render(status);
      if (!silent) setMessage(status.running ? 'VPN работает.' : 'Готово к подключению.', status.running ? 'ok' : '');
      return status;
    }).catch(function (error) {
      if (!silent) setMessage(error.message, 'err');
      throw error;
    });
  }

  function ensureService() {
    return api('/status').then(function (status) {
      state.ready = true;
      render(status);
      return status;
    }).catch(function () {
      setMessage('Запускаю панель управления…');
      return executeCommand(START_PANEL).then(function () {
        return new Promise(function (resolve, reject) {
          var attempts = 0;
          var timer = setInterval(function () {
            attempts++;
            api('/status').then(function (status) {
              clearInterval(timer);
              state.ready = true;
              render(status);
              resolve(status);
            }).catch(function () {
              if (attempts >= 10) {
                clearInterval(timer);
                reject(new Error('Панель управления не запустилась'));
              }
            });
          }, 500);
        });
      });
    });
  }

  function connect() {
    if (state.busy) return;
    var text = els.keyInput.value.trim();
    setBusy(true);
    setMessage(text ? 'Загружаю подписку и подбираю рабочий сервер…' : 'Запускаю VPN…');
    var request = text ? api('/parse-sub', { text: text, autoStart: true }) : api('/start-vpn', {});
    request.then(function (result) {
      if (result.warning) {
        setMessage('Ядро запущено, но проверка VPN не прошла. Попробуйте другой сервер.', 'err');
      } else {
        setMessage(result.running ? 'VPN подключён.' : 'Сервер сохранён. Нажмите «Включить VPN».', result.running ? 'ok' : '');
      }
      if (text) els.keyInput.value = '';
      return refreshStatus(true);
    }).catch(function (error) {
      setMessage(error.message, 'err');
    }).then(function () { setBusy(false); });
  }

  function disconnect() {
    if (state.busy) return;
    setBusy(true);
    setMessage('Отключаю VPN…');
    api('/stop-vpn', {}).then(function () {
      setMessage('VPN выключен.', 'ok');
      return refreshStatus(true);
    }).catch(function (error) {
      setMessage(error.message, 'err');
    }).then(function () { setBusy(false); });
  }

  function refreshSubscription() {
    if (state.busy) return;
    setBusy(true);
    setMessage('Обновляю подписку…');
    api('/refresh-sub', {}).then(function (result) {
      setMessage('Подписка обновлена. Серверов: ' + (result.count || 0) + '.', 'ok');
      return refreshStatus(true);
    }).catch(function (error) {
      setMessage(error.message, 'err');
    }).then(function () { setBusy(false); });
  }

  function setAutostart(enabled) {
    if (state.busy) {
      els.autostartToggle.checked = !enabled;
      return;
    }
    setBusy(true);
    setMessage(enabled ? 'Включаю автозапуск…' : 'Выключаю автозапуск…');
    api('/autostart', { enable: !!enabled }).then(function () {
      setMessage(enabled ? 'Автозапуск включён.' : 'Автозапуск выключен.', 'ok');
      return refreshStatus(true);
    }).catch(function (error) {
      els.autostartToggle.checked = !enabled;
      setMessage(error.message, 'err');
    }).then(function () { setBusy(false); });
  }

  function bindControls() {
    els.refreshBtn.onclick = refreshSubscription;
    els.autostartToggle.onchange = function () { setAutostart(this.checked); };
    els.powerBtn.onclick = function () { state.running ? disconnect() : connect(); };
    els.keyInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); connect(); }
    });
  }

  function bindRemoteNavigation() {
    var items = [document.querySelector('.feedback-link'), els.powerBtn, els.keyInput, els.refreshBtn, els.autostartToggle];
    document.addEventListener('keydown', function (event) {
      if (event.target === els.keyInput) return;
      var index = items.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
        event.preventDefault();
        items[(index + 1 + items.length) % items.length].focus();
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
        event.preventDefault();
        items[(index - 1 + items.length) % items.length].focus();
      } else if (event.key === 'Enter' && document.activeElement && document.activeElement.tagName === 'BUTTON') {
        event.preventDefault();
        document.activeElement.click();
      }
    });
  }

  function init() {
    cacheElements();
    bindControls();
    bindRemoteNavigation();
    ensureService().then(function () {
      setMessage('Готово к подключению.', '');
      els.powerBtn.focus();
    }).catch(function (error) {
      setMessage(error.message, 'err');
    });
    setInterval(function () { refreshStatus(true).catch(function () {}); }, 5000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
