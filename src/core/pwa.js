/* v325 installable app: registers the network-first service worker.
   The broadcast overlay (#view=overlay) runs inside OBS / PRISM browser sources, so it is left exactly as before. */
(function(){
  "use strict";
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  var hash = String(location.hash || "").replace(/^#/, "");
  var view = "";
  try { view = new URLSearchParams(hash).get("view") || ""; } catch (_) {}
  if (view === "overlay") return;
  window.addEventListener("load", function(){
    navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }).catch(function(){});
  });
})();
