(function () {
  "use strict";

  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  function openTelegram(event) {
    if (event) event.preventDefault();
    var url = "https://t.me/Meg_Di";
    if (window.PalmServiceBridge) {
      try {
        var bridge = new PalmServiceBridge();
        bridge.call("luna://com.webos.applicationManager/launch", JSON.stringify({
          id: "com.webos.app.browser",
          params: { target: url }
        }));
        return;
      } catch (e) {}
    }
    window.location.href = url;
  }

  function init() {
    var links = document.querySelectorAll('a[href="https://t.me/Meg_Di"]');
    Array.prototype.forEach.call(links, function (link) {
      link.addEventListener("click", openTelegram);
    });
    var buttons = document.querySelectorAll("[data-feedback]");
    Array.prototype.forEach.call(buttons, function (button) {
      button.addEventListener("click", openTelegram);
    });
  }

  ready(init);
})();
