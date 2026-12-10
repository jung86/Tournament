/* BUILD v342 WEB INSTALL - shows a small "앱 설치" button when Chrome says the page can be installed. */
(function () {
  "use strict";
  var deferred = null;
  var btn = null;
  function standalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function hide() { if (btn) { btn.remove(); btn = null; } }
  function show() {
    if (btn || standalone() || !document.body) return;
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "app-install-v342";
    btn.textContent = "📲 앱 설치";
    btn.setAttribute("aria-label", "이 사이트를 앱으로 설치");
    btn.style.cssText = "position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:2147483000;" +
      "padding:10px 16px;border:0;border-radius:999px;background:#1c2440;color:#fff;font:700 15px/1.2 system-ui,sans-serif;" +
      "box-shadow:0 4px 14px rgba(0,0,0,.28);cursor:pointer;";
    btn.addEventListener("click", function () {
      if (!deferred) { hide(); return; }
      var p = deferred; deferred = null;
      p.prompt();
      Promise.resolve(p.userChoice).catch(function () {}).then(hide);
    });
    document.body.appendChild(btn);
  }
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (document.body) show(); else document.addEventListener("DOMContentLoaded", show, { once: true });
  });
  window.addEventListener("appinstalled", function () { deferred = null; hide(); });
})();
