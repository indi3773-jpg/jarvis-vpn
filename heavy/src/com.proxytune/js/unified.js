(function () {
  "use strict";

  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  function setEngine(name, silent) {
    var xray = document.getElementById("engineXray");
    var awg = document.getElementById("engineAwg");
    var hint = document.getElementById("engineHint");
    var awgMode = name === "awg";
    if (xray) xray.classList.toggle("active", !awgMode);
    if (awg) awg.classList.toggle("active", awgMode);
    if (hint) hint.textContent = awgMode
      ? "Дополнительный режим. Выберите AWG-конфиг из Telegram."
      : "Основной режим. VLESS, Trojan, VMess и Shadowsocks.";
    try { localStorage.setItem("jarvis_engine", awgMode ? "awg" : "xray"); } catch (e) {}
    if (!silent && typeof showToast === "function") showToast(awgMode ? "AmneziaWG: дополнительный режим" : "Xray: основной режим", "info");
  }

  var lastDetectedLink = null;
  function detectEngine(force) {
    var link = currentLink || "";
    if (force || link !== lastDetectedLink) {
      lastDetectedLink = link;
      setEngine(String(link).indexOf("[Interface]") >= 0 ? "awg" : "xray", true);
    }
  }

  function runDiagnosticsCard() {
    var text = document.getElementById("diagCardText");
    var internetEl = document.getElementById("diagCardInternet");
    var vpnEl = document.getElementById("diagCardVpn");
    var keyEl = document.getElementById("diagCardKey");
    var helpEl = document.getElementById("diagCardHelp");
    var logEl = document.getElementById("diagCardLog");
    var button = document.getElementById("diagCardBtn");
    function state(el, value, kind) {
      if (!el) return;
      el.textContent = value;
      el.className = kind || "";
    }
    if (button) button.disabled = true;
    state(text, "Проверяем интернет и VPN…", "wait");
    state(internetEl, "Проверяем…", "wait");
    state(vpnEl, "Проверяем…", "wait");
    state(keyEl, "Проверяем…", "wait");
    if (helpEl) helpEl.textContent = "Это займёт несколько секунд.";
    if (logEl) logEl.value = "Журнал появится после проверки…";
    Promise.all([
      apiCall("/status").catch(function () { return null; }),
      apiCall("/run-diagnostics").catch(function (error) { return { log: "Ошибка: " + error.message }; })
    ]).then(function (results) {
      var status = results[0];
      var log = results[1] && results[1].log || "";
      if (logEl) logEl.value = log;
      var internet = /Connect OK/.test(log);
      state(internetEl, internet ? "Работает" : "Не отвечает", internet ? "ok" : "err");
      state(vpnEl, status ? (status.running ? "Включён" : "Выключен") : "Нет связи", status && status.running ? "ok" : "warn");
      state(keyEl, status ? (status.hasLink ? "Добавлен" : "Не добавлен") : "Нет связи", status && status.hasLink ? "ok" : "warn");
      if (!internet) {
        state(text, "Нет связи с интернетом", "err");
        if (helpEl) helpEl.textContent = "Проверьте Wi-Fi и маршрутизатор. Если VPN включён, попробуйте отключить его.";
      } else if (status && status.running) {
        state(text, "Интернет работает • VPN включён", "ok");
        if (helpEl) helpEl.textContent = "Всё работает. Можно пользоваться Jarvis VPN.";
      } else {
        state(text, "Интернет работает • VPN выключен", "warn");
        if (helpEl) helpEl.textContent = "Интернет работает. Нажмите большую кнопку, чтобы включить VPN.";
      }
    }).then(function () {
      if (button) button.disabled = false;
    });
  }

  window.runDiagnosticsCard = runDiagnosticsCard;

  function init() {
    var saved = "xray";
    try { saved = localStorage.getItem("jarvis_engine") || "xray"; } catch (e) {}
    setEngine(saved, true);
    detectEngine(true);

    var xray = document.getElementById("engineXray");
    var awg = document.getElementById("engineAwg");
    var check = document.getElementById("diagCardBtn");
    if (xray) xray.addEventListener("click", function () { setEngine("xray"); });
    if (awg) awg.addEventListener("click", function () { setEngine("awg"); });
    if (check) check.addEventListener("click", runDiagnosticsCard);

    setTimeout(runDiagnosticsCard, 1200);
    setInterval(function () { detectEngine(false); }, 2000);
    setInterval(runDiagnosticsCard, 30000);
  }

  ready(init);
})();
