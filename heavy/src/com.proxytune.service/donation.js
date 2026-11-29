(function () {
  "use strict";

  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  function formatCard(value) {
    return String(value || "").replace(/(.{4})/g, "$1 ").trim();
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var field = document.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      field.setSelectionRange(0, field.value.length);
      var copied = false;
      try { copied = document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(field);
      if (copied) resolve();
      else reject(new Error("copy unavailable"));
    });
  }

  function copyText(text) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      function finish(ok, error) {
        if (settled) return;
        settled = true;
        if (ok) resolve();
        else reject(error || new Error("copy unavailable"));
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { finish(true); }).catch(function () {
          legacyCopy(text).then(function () { finish(true); }).catch(function (error) { finish(false, error); });
        });
        setTimeout(function () {
          if (!settled) legacyCopy(text).then(function () { finish(true); }).catch(function (error) { finish(false, error); });
        }, 700);
      } else {
        legacyCopy(text).then(function () { finish(true); }).catch(function (error) { finish(false, error); });
      }
    });
  }

  function selectCard(el) {
    var range = document.createRange();
    range.selectNodeContents(el);
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function init() {
    var root = document.querySelector("[data-donation-root]");
    if (!root) return;
    var config = window.DONATION_CONFIG || {};
    var cardEl = root.querySelector("[data-donation-card]");
    var bankEl = root.querySelector("[data-donation-bank]");
    var qrEl = root.querySelector("[data-donation-qr]");
    var copyBtn = root.querySelector("[data-donation-copy]");
    var stateEl = root.querySelector("[data-donation-state]");
    var digits = String(config.card || "").replace(/\D/g, "");
    var display = formatCard(digits);

    if (bankEl) bankEl.textContent = config.bank || "Банк не указан";
    if (cardEl) {
      cardEl.textContent = display || "Реквизиты не настроены";
      cardEl.title = display;
    }
    if (copyBtn) copyBtn.disabled = digits.length !== 16;
    if (stateEl) stateEl.textContent = "";

    if (qrEl) {
      if (digits.length === 16 && window.QRCode) {
        qrEl.innerHTML = "";
        new QRCode(qrEl, {
          text: (config.bank || "Банк") + "\nПеревод по номеру карты\n" + display,
          width: 220,
          height: 220,
          colorDark: "#07111f",
          colorLight: "#ffffff",
          correctLevel: QRCode.CorrectLevel.M
        });
      } else {
        qrEl.textContent = "QR-код недоступен";
      }
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        copyText(digits).then(function () {
          if (stateEl) stateEl.textContent = "Номер карты скопирован";
        }).catch(function () {
          if (cardEl) selectCard(cardEl);
          if (stateEl) stateEl.textContent = "Номер выделен — скопируйте его вручную";
        });
      });
    }
  }

  ready(init);
})();
