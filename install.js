/* BUILD v348 INSTALL BAR TOP - the 앱 설치 button is a top bar in normal flow (with ✕), never covering buttons.
   BUILD v342 WEB INSTALL - shows a small "앱 설치" button when Chrome says the page can be installed.
   BUILD v343 - exposes window.mtmInstallV342 so the sign-up done screen can show a big install card. */
(function () {
  "use strict";
  var deferred = null;
  var btn = null;
  function standalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function inApp() {
    return /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(navigator.userAgent || "");
  }
  function ios() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function changed() {
    try { window.dispatchEvent(new Event("mtm-install-change")); } catch (e) {}
  }
  function prompt() {
    if (!deferred) return Promise.resolve("unavailable");
    var p = deferred; deferred = null; hide(); changed();
    p.prompt();
    return Promise.resolve(p.userChoice).then(function (c) { return c && c.outcome; }, function () { return "dismissed"; });
  }
  window.mtmInstallV342 = {
    available: function () { return !!deferred; },
    standalone: standalone, inApp: inApp, ios: ios, prompt: prompt,
    openExternalUrl: function () {
      var url = location.href;
      if (/KAKAOTALK/i.test(navigator.userAgent || "")) return "kakaotalk://web/openExternal?url=" + encodeURIComponent(url);
      if (/Android/i.test(navigator.userAgent || "")) return "intent://" + url.replace(/^https?:\/\//, "") + "#Intent;scheme=https;package=com.android.chrome;end";
      return url;
    }
  };
  // v348: the install prompt is a thin bar at the very top of the page, in normal flow (not fixed),
  // so it never covers the operator dock or any button. × hides it for this browser session.
  var DISMISS_KEY = "mtmInstallBarHidden";
  function dismissed() { try { return sessionStorage.getItem(DISMISS_KEY) === "1"; } catch (e) { return false; } }
  function hide() { if (btn) { btn.remove(); btn = null; } }
  function css(el, rules) { Object.keys(rules).forEach(function (k) { el.style.setProperty(k, rules[k], "important"); }); }
  function show() {
    if (btn || standalone() || dismissed() || !document.body) return;
    btn = document.createElement("div");
    btn.className = "app-install-v342";
    btn.setAttribute("role", "region");
    btn.setAttribute("aria-label", "앱 설치 안내");
    css(btn, { display: "flex", "align-items": "center", "justify-content": "center", gap: "8px", position: "relative",
      margin: "0", padding: "6px 10px", background: "#1c2440", color: "#fff", "box-sizing": "border-box", width: "100%",
      font: "700 14px/1.2 system-ui,sans-serif", "z-index": "1" });
    var install = document.createElement("button");
    install.type = "button";
    install.textContent = "📲 앱 설치";
    install.setAttribute("aria-label", "이 사이트를 앱으로 설치");
    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "✕";
    close.setAttribute("aria-label", "앱 설치 안내 닫기");
    var btnCss = { display: "inline-flex", "align-items": "center", "justify-content": "center", width: "auto", height: "32px",
      "min-height": "32px", margin: "0", padding: "0 14px", border: "1px solid rgba(255,255,255,.35)", "border-radius": "999px",
      background: "#2f6fed", color: "#fff", font: "700 14px/1 system-ui,sans-serif", "box-shadow": "none", cursor: "pointer", flex: "0 0 auto" };
    css(install, btnCss);
    css(close, Object.assign({}, btnCss, { background: "transparent", padding: "0", width: "32px", border: "0" }));
    install.addEventListener("click", function () { if (!deferred) { hide(); return; } prompt(); });
    close.addEventListener("click", function () { try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch (e) {} hide(); });
    btn.appendChild(install);
    btn.appendChild(close);
    document.body.insertBefore(btn, document.body.firstChild);
  }
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    changed();
    if (document.body) show(); else document.addEventListener("DOMContentLoaded", show, { once: true });
  });
  window.addEventListener("appinstalled", function () { deferred = null; hide(); changed(); });
})();
