const fs = require("fs");
const http = require("http");
const path = require("path");
const vm = require("vm");

let playwright;
try {
  playwright = require("playwright");
} catch (error) {
  console.error("Playwright is required for QA surface checks.");
  console.error("Install it locally or run with NODE_PATH pointing at a Playwright node_modules directory.");
  console.error(error.message);
  process.exit(2);
}

const root = path.resolve(__dirname, "..");
const port = Number(process.env.MINI4WD_QA_PORT || 4174);

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function readBuildMeta() {
  const sandbox = { window: {}, console };
  vm.runInNewContext(read("src/core/build.js"), sandbox, { filename: "src/core/build.js" });
  return sandbox.window.MINI4WD_BUILD_META || {};
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".webp": "image/webp"
  }[ext] || "application/octet-stream";
}

function startServer() {
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, `http://127.0.0.1:${port}`);
      let pathname = decodeURIComponent(url.pathname || "/");
      if (pathname === "/favicon.ico") {
        res.writeHead(204, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (pathname === "/") pathname = "/index.html";
      const filePath = path.resolve(root, `.${pathname}`);
      const relativePath = path.relative(root, filePath);
      if (relativePath === ".." || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
        res.writeHead(403);
        res.end("forbidden");
        return;
      }
      fs.readFile(filePath, (error, data) => {
        if (error) {
          res.writeHead(404);
          res.end("not found");
          return;
        }
        res.writeHead(200, {
          "Content-Type": contentType(filePath),
          "Cache-Control": "no-store"
        });
        res.end(data);
      });
    } catch (error) {
      res.writeHead(500);
      res.end(String(error && error.message || error));
    }
  });

  return new Promise(resolve => {
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

function firstExisting(paths) {
  return paths.find(item => item && fs.existsSync(item)) || "";
}

function browserPath() {
  return process.env.MINI4WD_BROWSER_PATH || firstExisting([
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
  ]);
}

const xlsxStub = `
window.XLSX = {
  utils: {
    book_new: () => ({}),
    aoa_to_sheet: rows => ({ rows }),
    book_append_sheet: () => {}
  },
  writeFile: () => {}
};
`;

const firebaseStub = `
(function(){
  if (window.__qaSurfaceFirebaseInstalled) return;
  window.__qaSurfaceFirebaseInstalled = true;
  const lobbyFixtureEnabled = /(?:^|[#&])view=(?:live-lobby|lobby)(?:&|$)/.test(String(location.hash || ""));
  const qaFixtureNow = Date.now();
  const store = {
    publicLive: lobbyFixtureEnabled ? {
      "qa-live-tournament": {
        updatedAt: qaFixtureNow,
        state: {
          updatedAt: qaFixtureNow,
          tournament: {
            venueId: "qa-live",
            venue: "QA LIVE",
            name: "QA 진행 대회",
            raceClass: "오픈",
            status: "running"
          }
        }
      }
    } : {},
    publicHistory: lobbyFixtureEnabled ? {
      "qa-recent-result": {
        venueId: "qa-recent",
        venueName: "QA RECENT",
        tournamentName: "QA 최근 대회",
        raceClass: "오픈",
        createdAt: qaFixtureNow - 1000,
        rows: [{ "결과": "최종우승", "선수명": "QA 우승" }]
      }
    } : {},
    publicVenues: lobbyFixtureEnabled ? {
      "qa-live": { venueId: "qa-live", venueName: "QA LIVE", source: "qa-fixture", updatedAt: qaFixtureNow },
      "qa-recent": { venueId: "qa-recent", venueName: "QA RECENT", source: "qa-fixture", updatedAt: qaFixtureNow - 1000 },
      "qa-waiting": { venueId: "qa-waiting", venueName: "QA WAITING", source: "qa-fixture", updatedAt: qaFixtureNow - 2000 }
    } : {},
    publicVenueDirectory: {},
    userProfiles: {},
    users: {},
    privateResultLogs: {},
    activeTournaments: {},
    operationLocks: {},
    tournaments: {},
    actionLogs: {},
    venues: {}
  };
  const listeners = [];
  function split(value) { return String(value || "").split("/").filter(Boolean); }
  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function getAt(refPath) {
    return split(refPath).reduce((node, key) => node && Object.prototype.hasOwnProperty.call(node, key) ? node[key] : undefined, store);
  }
  function setAt(refPath, value) {
    const parts = split(refPath);
    if (!parts.length) return;
    let node = store;
    while (parts.length > 1) {
      const key = parts.shift();
      node[key] = node[key] && typeof node[key] === "object" ? node[key] : {};
      node = node[key];
    }
    if (value === null) delete node[parts[0]];
    else node[parts[0]] = clone(value);
  }
  function snapshot(value) {
    const clean = clone(value);
    return {
      val: () => clone(clean),
      exists: () => clean !== undefined && clean !== null,
      forEach(callback) {
        Object.entries(clean || {}).forEach(([key, child]) => callback({ key, val: () => clone(child) }));
      }
    };
  }
  function ref(refPath) {
    const api = {
      path: String(refPath || ""),
      child(childPath) { return ref([this.path, childPath].filter(Boolean).join("/")); },
      get() { return Promise.resolve(snapshot(getAt(this.path))); },
      once(_event, callback) {
        const value = snapshot(getAt(this.path));
        if (callback) setTimeout(() => callback(value), 0);
        return Promise.resolve(value);
      },
      on(_event, callback) {
        listeners.push({ path: this.path, callback });
        setTimeout(() => callback(snapshot(getAt(this.path))), 0);
        return callback;
      },
      off(_event, callback) {
        for (let index = listeners.length - 1; index >= 0; index -= 1) {
          if (listeners[index].path === this.path && (!callback || listeners[index].callback === callback)) listeners.splice(index, 1);
        }
      },
      set(value) { setAt(this.path, value); return Promise.resolve(); },
      update(value) {
        const current = getAt(this.path);
        setAt(this.path, current && typeof current === "object" ? { ...current, ...clone(value) } : value);
        return Promise.resolve();
      },
      remove() { setAt(this.path, null); return Promise.resolve(); },
      orderByChild() { return this; },
      startAt() { return this; },
      endAt() { return this; },
      limitToLast() { return this; },
      limitToFirst() { return this; },
      equalTo() { return this; },
      transaction(updateFn) {
        const next = updateFn(clone(getAt(this.path)));
        if (next === undefined) return Promise.resolve({ committed: false, snapshot: snapshot(getAt(this.path)) });
        setAt(this.path, next);
        return Promise.resolve({ committed: true, snapshot: snapshot(next) });
      },
      onDisconnect() { return { remove: () => Promise.resolve() }; }
    };
    return api;
  }
  const apps = [];
  const database = () => ({ ref });
  database.ServerValue = { TIMESTAMP: Date.now() };
  const auth = () => ({
    currentUser: null,
    onAuthStateChanged(callback) { setTimeout(() => callback(null), 0); return function(){}; },
    signInWithEmailAndPassword: () => Promise.reject(new Error("QA surface auth is disabled")),
    createUserWithEmailAndPassword: () => Promise.reject(new Error("QA surface auth is disabled")),
    signOut: () => Promise.resolve()
  });
  window.__qaSurfaceFirebaseStore = store;
  window.firebase = {
    apps,
    initializeApp() { const app = { name: "qa-surface" }; apps.push(app); return app; },
    app() { return apps[0]; },
    database,
    auth
  };
})();
`;

async function installLocalRouteStubs(page) {
  // v326: skip the once-per-tab home menu so the operator screen loads first, as these checks expect.
  await page.addInitScript(() => { try { sessionStorage.setItem("mini4wdHomeSeenV326", "1"); } catch (error) {} });
  await page.route("**/*", route => {
    const url = route.request().url();
    if (/cdn\.jsdelivr\.net\/npm\/xlsx/.test(url)) {
      route.fulfill({ status: 200, contentType: "application/javascript; charset=utf-8", body: xlsxStub });
      return;
    }
    if (/gstatic\.com\/firebasejs/.test(url)) {
      route.fulfill({ status: 200, contentType: "application/javascript; charset=utf-8", body: firebaseStub });
      return;
    }
    // v370: viewer HTTPS fallback reads the same public paths over REST; the stub has no such data.
    if (/firebasedatabase\.app\/.*\.json/.test(url)) {
      route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: "null" });
      return;
    }
    if (url.startsWith(`http://127.0.0.1:${port}/`)) {
      route.continue();
      return;
    }
    route.abort("blockedbyclient");
  });
}

function expectedFor(routeName) {
  if (routeName === "mobile-live-missing-id") return { surface: "live-lobby", liveCards: 0, totalSlots: 20, compactEmptySlots: 20, liveNav: true };
  if (routeName === "tv-live-missing-id" || routeName === "tv-live-missing-record") return { surface: "tv-live", tvWrap: true, textIncludes: "LIVE 대기중" };
  if (routeName === "live-lobby" || routeName === "lobby-alias") return { surface: "live-lobby", liveCards: 3, totalSlots: 20, compactEmptySlots: 17, liveNav: true };
  if (routeName.includes("live") || routeName.includes("lobby")) return { surface: "live-lobby", liveCards: 0, totalSlots: 20, compactEmptySlots: 20, liveNav: true };
  if (routeName === "print-route") return { surface: "login", loginInputs: true };
  return { surface: "login", loginInputs: true };
}

async function inspectRoute(browser, meta, route, viewport) {
  const page = await browser.newPage({ viewport });
  await installLocalRouteStubs(page);
  const errors = [];
  const warnings = [];
  const failedRequests = [];
  page.on("console", msg => {
    if (msg.type() === "error") errors.push(msg.text());
    if (msg.type() === "warning") warnings.push(msg.text());
  });
  page.on("pageerror", error => errors.push(`pageerror: ${error.message}`));
  page.on("requestfailed", request => {
    const url = request.url();
    if (/favicon/.test(url)) return;
    failedRequests.push(`${url} ${request.failure()?.errorText || ""}`.trim());
  });

  const url = `http://127.0.0.1:${port}/index.html${route.hash}`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
  const expected = expectedFor(route.name);
  await page.waitForFunction(target => {
    const surface = document.documentElement.getAttribute("data-ui-surface") || "";
    const text = String(document.getElementById("app")?.innerText || "");
    if (target.surface && surface !== target.surface) return false;
    if (target.loginInputs && document.querySelectorAll("input[type='email'],input[type='password']").length < 2) return false;
    if (Number.isInteger(target.liveCards) && document.querySelectorAll(".live-card-v89").length !== target.liveCards) return false;
    if (Number.isInteger(target.totalSlots) && Number(document.querySelector("[data-v283-total-slots]")?.dataset.v283TotalSlots || -1) !== target.totalSlots) return false;
    if (Number.isInteger(target.compactEmptySlots) && document.querySelectorAll("[data-v283-empty-slot]").length !== target.compactEmptySlots) return false;
    if (target.liveNav) {
      const labels = new Set([...document.querySelectorAll(".live-lobby-header-v89 button")].map(button => String(button.textContent || "").trim()));
      if (!["뒤로가기", "홈", "기록", "새로고침"].every(label => labels.has(label))) return false;
    }
    if (target.tvWrap && !document.querySelector(".tv-wrap")) return false;
    if (target.textIncludes && !text.includes(target.textIncludes)) return false;
    return Boolean(document.getElementById("app")?.children.length);
  }, expected, { timeout: route.name === "tv-live-missing-record" ? 7000 : 4000 });

  const info = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const app = document.getElementById("app");
    const firstHeader = document.querySelector(".unified-titlebar-v173, .live-lobby-header-v89, .header");
    const headerRect = firstHeader ? firstHeader.getBoundingClientRect() : null;
    const visibleControls = [...document.querySelectorAll("button,input,select,textarea,.card,.unified-titlebar-v173,.live-card-v89,.toolbar")]
      .filter(el => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      });
    const offscreen = visibleControls
      .map(el => {
        const rect = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          className: String(el.className || ""),
          text: String(el.innerText || el.value || "").replace(/\s+/g, " ").trim().slice(0, 60),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width)
        };
      })
      .filter(item => item.left < -2 || item.right > window.innerWidth + 2);
    const text = String(app?.innerText || "").replace(/\s+/g, " ");
    const suspiciousQuestionCount = (text.match(/\?/g) || []).length;
    const liveButtons = [...document.querySelectorAll(".live-lobby-shell-v89 button")].filter(button => {
      const rect = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
    });
    const liveMetadataFonts = [...document.querySelectorAll(".live-card-v89 :is(.live-status-v89, .live-venue-v89, .live-meta-v89, .live-result-v89 span, .live-result-v89 small)")]
      .map(node => Number(String(getComputedStyle(node).fontSize || "0").replace("px", "")))
      .filter(Number.isFinite);
    const liveSummary = document.querySelector(".live-summary-panel-v212 small");
    const liveNavButtonNodes = [...document.querySelectorAll(".live-lobby-header-v89 button")];
    const liveNavButtons = liveNavButtonNodes.map(button => String(button.textContent || "").trim());
    const liveButtonHeights = liveNavButtonNodes.map(button => button.getBoundingClientRect().height);
    return {
      hash: location.hash,
      surface: doc.getAttribute("data-ui-surface") || "",
      build: doc.getAttribute("data-build-version") || "",
      release: doc.getAttribute("data-release-version") || "",
      bodyClass: body.className,
      appChildren: app ? app.children.length : 0,
      headerTop: headerRect ? Math.round(headerRect.top) : null,
      textSample: text.slice(0, 220),
      hasReplacementChar: text.includes("\uFFFD"),
      suspiciousQuestionCount,
      overflowX: Math.max(doc.scrollWidth, body.scrollWidth) - Math.max(doc.clientWidth, body.clientWidth),
      offscreen: offscreen.slice(0, 8),
      buttons: [...document.querySelectorAll("button")].slice(0, 12).map(button => String(button.innerText || button.textContent || "").trim()),
      liveCards: document.querySelectorAll(".live-card-v89").length,
      totalSlots: Number(document.querySelector("[data-v283-total-slots]")?.dataset.v283TotalSlots || 0),
      compactEmptySlots: document.querySelectorAll("[data-v283-empty-slot]").length,
      emptySlotsExpanded: Boolean(document.querySelector(".live-empty-slots-v283")?.open),
      liveNavButtons,
      liveNavRowCount: new Set(liveNavButtonNodes.map(button => Math.round(button.getBoundingClientRect().top))).size,
      liveButtonMinHeight: liveButtonHeights.length ? Math.min(...liveButtonHeights) : 0,
      liveButtonMaxHeight: liveButtonHeights.length ? Math.max(...liveButtonHeights) : 0,
      liveMetadataMinFont: liveMetadataFonts.length ? Math.min(...liveMetadataFonts) : 0,
      liveSummaryClipped: Boolean(liveSummary && (liveSummary.scrollWidth > liveSummary.clientWidth + 1 || liveSummary.scrollHeight > liveSummary.clientHeight + 1)),
      loginInputs: document.querySelectorAll("input[type='email'],input[type='password']").length,
      tvWrap: document.querySelectorAll(".tv-wrap").length
    };
  });

  await page.close();

  const failures = [];
  if (errors.length) failures.push(`console errors: ${errors.join(" | ")}`);
  if (failedRequests.length) failures.push(`failed requests: ${failedRequests.join(" | ")}`);
  if (String(info.build) !== String(meta.version)) failures.push(`build ${info.build} !== ${meta.version}`);
  if (String(info.release) !== String(meta.version)) failures.push(`release ${info.release} !== ${meta.version}`);
  if (info.appChildren < 1) failures.push("empty app root");
  if (info.overflowX > 2) failures.push(`horizontal overflow ${info.overflowX}px`);
  if (info.offscreen.length) failures.push(`offscreen controls ${JSON.stringify(info.offscreen)}`);
  if ((route.name === "live-lobby" || route.name === "lobby-alias") && Number.isFinite(info.headerTop) && info.headerTop > (viewport.width <= 760 ? 10 : 16)) failures.push(`header top gap too large ${info.headerTop}px`);
  if (info.hasReplacementChar || info.suspiciousQuestionCount > 8) failures.push(`text encoding suspect: ${info.textSample}`);
  if (expected.surface && info.surface !== expected.surface) failures.push(`surface ${info.surface} !== ${expected.surface}`);
  if (expected.loginInputs && info.loginInputs < 2) failures.push("missing login inputs");
  if (Number.isInteger(expected.liveCards) && info.liveCards !== expected.liveCards) failures.push(`live cards ${info.liveCards} !== ${expected.liveCards}`);
  if (Number.isInteger(expected.totalSlots) && info.totalSlots !== expected.totalSlots) failures.push(`total slots ${info.totalSlots} !== ${expected.totalSlots}`);
  if (Number.isInteger(expected.compactEmptySlots) && info.compactEmptySlots !== expected.compactEmptySlots) failures.push(`compact empty slots ${info.compactEmptySlots} !== ${expected.compactEmptySlots}`);
  if (expected.compactEmptySlots && info.emptySlotsExpanded) failures.push("compact empty slots must start collapsed");
  if (expected.liveNav && !["뒤로가기", "홈", "기록", "새로고침"].every(label => info.liveNavButtons.includes(label))) failures.push(`missing live navigation ${JSON.stringify(info.liveNavButtons)}`);
  if (expected.liveNav && viewport.width <= 760 && (info.liveButtonMinHeight < 39.5 || info.liveButtonMaxHeight > 40.5)) failures.push(`mobile live buttons must be compact 40px targets ${info.liveButtonMinHeight}-${info.liveButtonMaxHeight}px`);
  if (expected.liveNav && viewport.width <= 760 && info.liveNavRowCount !== 1) failures.push(`mobile live navigation must share one row, got ${info.liveNavRowCount}`);
  if (expected.liveNav && viewport.width <= 760 && expected.liveCards > 0 && info.liveMetadataMinFont < 12) failures.push(`mobile live metadata font ${info.liveMetadataMinFont}px < 12px`);
  if (expected.liveNav && viewport.width <= 760 && info.liveSummaryClipped) failures.push("mobile live summary is clipped");
  if (expected.tvWrap && !info.tvWrap) failures.push("missing tv fallback wrap");
  if (expected.textIncludes && !info.textSample.includes(expected.textIncludes)) failures.push(`missing expected text: ${expected.textIncludes}`);

  return {
    route: route.name,
    viewport,
    ok: failures.length === 0,
    failures,
    warnings: warnings.slice(0, 5),
    info
  };
}

async function inspectStaleFallback(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await installLocalRouteStubs(page);
  const errors = [];
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", error => errors.push(`pageerror: ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/index.html#view=tv-live&t=qa-stale-route`, { waitUntil: "domcontentloaded", timeout: 25000 });
  await page.waitForTimeout(200);
  await page.evaluate(() => { location.hash = "view=live-lobby"; });
  await page.waitForTimeout(5400);
  const info = await page.evaluate(() => ({
    hash: location.hash,
    surface: document.documentElement.getAttribute("data-ui-surface") || "",
    bodyClass: document.body.className,
    liveCards: document.querySelectorAll(".live-card-v89").length,
    totalSlots: Number(document.querySelector("[data-v283-total-slots]")?.dataset.v283TotalSlots || 0),
    compactEmptySlots: document.querySelectorAll("[data-v283-empty-slot]").length,
    liveNavButtons: [...document.querySelectorAll(".live-lobby-header-v89 button")].map(button => String(button.textContent || "").trim()),
    tvWrap: document.querySelectorAll(".tv-wrap").length,
    overflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - Math.max(document.documentElement.clientWidth, document.body.clientWidth)
  }));
  await page.close();
  const failures = [];
  if (errors.length) failures.push(`console errors: ${errors.join(" | ")}`);
  if (info.hash !== "#view=live-lobby") failures.push(`hash changed to ${info.hash}`);
  if (info.surface !== "live-lobby") failures.push(`surface ${info.surface} !== live-lobby`);
  if (info.tvWrap) failures.push("stale TV fallback rendered over lobby");
  if (info.liveCards !== 0) failures.push(`live cards ${info.liveCards} !== 0`);
  if (info.totalSlots !== 20) failures.push(`total slots ${info.totalSlots} !== 20`);
  if (info.compactEmptySlots !== 20) failures.push(`compact empty slots ${info.compactEmptySlots} !== 20`);
  if (!["뒤로가기", "홈", "기록", "새로고침"].every(label => info.liveNavButtons.includes(label))) failures.push(`missing live navigation ${JSON.stringify(info.liveNavButtons)}`);
  if (info.overflowX > 2) failures.push(`horizontal overflow ${info.overflowX}px`);
  return { route: "same-tab-stale-tv-fallback", viewport: { width: 390, height: 844 }, ok: failures.length === 0, failures, info };
}

async function inspectTvGroups(browser, viewport, laneCount) {
  const page = await browser.newPage({ viewport });
  await installLocalRouteStubs(page);
  await page.goto(`http://127.0.0.1:${port}/index.html#view=login`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("input[type='email']");
  await page.evaluate(lanes => {
    const names = ["김민수", "박지훈", "이서준", "최하늘", "정우진"];
    window.__qaTvPayload = {
      tournament: { name: "GGP 최종전", venue: "QA 경기장", status: "running" },
      settings: { laneCount: lanes, matchMode: lanes === 5 ? "ggp" : "normal" },
      broadcast: { mode: "stage", roundIndex: 0, stageIndex: 0 },
      qualifierRounds: [{ title: "1라운드", stages: [{ name: "예선", type: "normal", groups:
        Array.from({ length: 9 }, (_, i) => ({
          id: `tv-group-${i}`, name: `${i + 1}조`, advanceIds: [],
          slots: Array.from({ length: lanes }, (_, j) => ({ id: `tv-${i}-${j}`, lane: j + 1, name: names[j], team: "미니카 레이싱" }))
        }))
      }] }]
    };
    renderTvSnapshot(window.__qaTvPayload);
  }, laneCount);
  const info = await page.evaluate(() => {
    const rect = el => {
      const { x, y, width, height, right, bottom } = el.getBoundingClientRect();
      return { x, y, width, height, right, bottom };
    };
    const groups = [...document.querySelectorAll(".tv90-group")];
    return {
      titles: groups.map(el => el.querySelector(".tv90-group-title").textContent),
      cards: groups.map(rect),
      lanesPerGroup: groups.map(el => el.querySelectorAll(".tv90-lane").length),
      lanesClipped: groups.some(group => [...group.querySelectorAll(".tv90-lane")].some(lane => rect(lane).bottom > rect(group).bottom + 1)),
      grid: rect(document.querySelector(".tv90-grid")),
      overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      overflowY: Math.max(0, document.documentElement.scrollHeight - innerHeight),
      mode: document.querySelector(".tv90-mode-pill").textContent
    };
  });
  await page.screenshot({ path: path.join(require("os").tmpdir(), `mtm-tv-four-${viewport.width}-${laneCount}.png`) });
  const progression = await page.evaluate(() => {
    const payload = window.__qaTvPayload;
    const groups = payload.qualifierRounds[0].stages[0].groups;
    const titles = () => [...document.querySelectorAll(".tv90-group:not(.tv90-placeholder) .tv90-group-title")].map(el => el.textContent);
    tvPage = 1;
    renderTvSnapshot(payload);
    const secondPage = titles();
    groups[8].advanceIds = [groups[8].slots[0].id];
    renderTvSnapshot(payload);
    const lastWindow = titles();
    const selected = document.querySelectorAll(".tv90-lane.is-selected").length;
    payload.qualifierRounds[0].stages[0].groups = groups.slice(0, 2);
    tvPage = 0;
    renderTvSnapshot(payload);
    return { secondPage, lastWindow, selected, shortWindow: titles(), placeholders: document.querySelectorAll(".tv90-placeholder").length };
  });
  const failures = [];
  if (info.titles.join() !== "1조,2조,3조,4조" || !info.mode.includes("1-4조")) failures.push("TV must show the first four groups and matching range");
  if (info.lanesPerGroup.some(count => count !== laneCount) || info.lanesClipped) failures.push("TV lanes are missing or clipped");
  if (info.overflowX > 1) failures.push("TV page overflows horizontally");
  if (viewport.width > 1100) {
    if (info.cards.some(card => Math.abs(card.y - info.cards[0].y) > 1 || card.right > viewport.width || card.bottom > viewport.height)) failures.push("four TV groups must fit in one row within the screen");
    if (info.grid.x > 13 || viewport.width - info.grid.right > 13 || info.cards[3].right < info.grid.right - 1) failures.push("TV groups leave unused width");
    if (info.overflowY > 1 || info.grid.height < viewport.height * 0.7) failures.push("TV groups must fill the available screen height");
  }
  if (progression.secondPage.join() !== "5조,6조,7조,8조" || progression.lastWindow.join() !== "6조,7조,8조,9조" || progression.selected !== 1) failures.push("TV page/focus progression lost groups or results");
  if (progression.shortWindow.join() !== "1조,2조" || progression.placeholders !== 2) failures.push("short TV stage must preserve four slots without duplicating groups");
  const resultChecks = await page.evaluate(() => {
    const payload = window.__qaTvPayload;
    const stage = payload.qualifierRounds[0].stages[0];
    const group = stage.groups[0];
    const [first, second] = group.slots;
    for (const player of group.slots) {
      player.h2hMetrics = group.slots.filter(opponent => opponent.id !== player.id).map(opponent =>
        ({ opponentId: opponent.id, name: opponent.name, matches: 3, wins: 2, losses: 1 }));
    }
    stage.type = "points";
    group.points = { [first.id]: 3 };
    payload.qualifierRounds[0].stages.push({ ...stage, groups: [{ ...group, points: { [first.id]: 0 } }] });
    payload.broadcast.stageIndex = 1;
    renderTvSnapshot(payload);
    const scoreBadges = [...document.querySelectorAll(".tv90-result.is-point-v143")];
    const heatScores = scoreBadges.map(el => el.textContent);
    const scoresFit = scoreBadges.every(el =>
      el.getBoundingClientRect().bottom <= el.closest(".tv90-lane").querySelector(".tv90-h2h").getBoundingClientRect().top + 1);
    payload.broadcast = { mode: "final" };
    group.advanceIds = [second.id];
    payload.finalRace = { type: "ggpSemiFinal", groupSize: group.slots.length, groups: [group] };
    group.ggpResultConfirmed = true;
    renderTvSnapshot(payload);
    const semi = document.querySelector(".tv90-lane.is-selected .tv90-result")?.textContent;
    payload.finalRace = { type: "ggpFinal", groupSize: group.slots.length, group };
    group.ggpResultConfirmed = false;
    renderTvSnapshot(payload);
    const provisional = document.querySelector(".tv-final-result")?.textContent;
    group.ggpResultConfirmed = true;
    renderTvSnapshot(payload);
    const board = document.querySelector(".tv-final-board");
    const rows = [...document.querySelectorAll(".tv-final-lane")];
    const rect = board?.getBoundingClientRect();
    const fits = rect && rect.right <= innerWidth + 1 && rows.every(row => {
      const history = row.querySelector(".tv-final-history");
      return row.getBoundingClientRect().bottom <= innerHeight + 1 && history.offsetHeight > 0 && history.textContent.includes("2승 1패");
    });
    const final = document.querySelector(".tv-final-result")?.textContent;
    const placeholders = document.querySelectorAll(".tv90-placeholder").length;
    renderMobileSnapshot(payload);
    const mobile = document.querySelector(".mobile-advance-result-v175")?.textContent;
    delete payload.finalRace.type;
    group.advanceIds.push(first.id);
    renderTvSnapshot(payload);
    const joint = [...document.querySelectorAll(".tv-final-result")].map(el => el.textContent);
    group.advanceIds = [first.id];
    delete payload.finalRace;
    payload.settings.matchMode = "revival";
    payload.broadcast = { mode: "stage", roundIndex: 0, stageIndex: 1 };
    payload.qualifierRounds[0].stages = [{ name: "예선" }, { name: "결승", groups: [group] }];
    renderTvSnapshot(payload);
    const revivalPending = document.querySelector(".tv-final-result")?.textContent;
    payload.qualifierRounds[0].finalist = first;
    renderMobileSnapshot(payload);
    const revival = document.querySelector(".mobile-advance-result-v175")?.textContent;
    delete group.slots;
    delete group.advanceIds;
    renderMobileSnapshot(payload);
    renderTvSnapshot(payload);
    const emptyLanes = document.querySelectorAll(".tv-final-lane.is-empty").length;
    return { heatScores, scoresFit, semi, provisional, final, mobile, joint, fits, placeholders, revivalPending, revival, emptyLanes, lanes: rows.length };
  });
  if (resultChecks.heatScores[0] !== "0P오늘 3P" || resultChecks.heatScores[1] !== "미입력") failures.push("TV heat score, total or unentered score is ambiguous");
  if (!resultChecks.scoresFit) failures.push("TV score overlaps match history");
  if (resultChecks.semi !== "결승 진출" || resultChecks.provisional !== "우승 선택 중" || resultChecks.final !== "우승" || resultChecks.mobile !== "우승" || resultChecks.joint.join() !== "공동 우승,공동 우승") failures.push("LIVE result labels do not match the tournament stage");
  if (!resultChecks.fits || resultChecks.placeholders || resultChecks.lanes !== laneCount) failures.push("single TV final must show every lane within the viewport");
  if (resultChecks.revivalPending !== "우승 선택 중" || resultChecks.revival !== "우승" || resultChecks.emptyLanes !== laneCount) failures.push("revival final or sparse LIVE payload rendered incorrectly");
  await page.close();
  return { route: `tv-four-groups-${laneCount}-lanes`, viewport, ok: !failures.length, failures, info, progression };
}

async function main() {
  const meta = readBuildMeta();
  const server = await startServer();
  const executablePath = browserPath();
  if (!executablePath) throw new Error("No Chrome or Edge executable was found. Set MINI4WD_BROWSER_PATH.");

  const browser = await playwright.chromium.launch({ headless: true, executablePath });
  const routes = [
    { name: "login-root", hash: "" },
    { name: "login-explicit", hash: "#view=login" },
    { name: "live-lobby", hash: "#view=live-lobby" },
    { name: "lobby-alias", hash: "#view=lobby" },
    { name: "mobile-live-missing-id", hash: "#view=mobile-live" },
    { name: "tv-live-missing-id", hash: "#view=tv-live" },
    { name: "tv-live-missing-record", hash: "#view=tv-live&t=qa-missing-record" },
    { name: "db-guard", hash: "#view=db" },
    { name: "dashboard-guard", hash: "#view=dashboard" },
    { name: "admin-guard", hash: "#view=admin" },
    { name: "admin-matches-guard", hash: "#view=admin-matches" },
    { name: "print-route", hash: "#view=print" }
  ];
  const viewports = [
    { width: 1365, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 720 }
  ];
  const results = [];
  for (const viewport of [{ width: 1920, height: 1080 }, ...viewports]) {
    for (const laneCount of [3, 5]) results.push(await inspectTvGroups(browser, viewport, laneCount));
  }
  if (!process.env.MINI4WD_QA_TV_ONLY) {
  for (const viewport of viewports) {
    for (const route of routes) results.push(await inspectRoute(browser, meta, route, viewport));
  }
  results.push(await inspectStaleFallback(browser));
  }
  await browser.close();
  await new Promise(resolve => server.close(resolve));

  const failed = results.filter(result => !result.ok);
  console.log(JSON.stringify({
    version: meta.version,
    label: meta.label,
    checked: results.length,
    failed: failed.length,
    results
  }, null, 2));
  if (failed.length) process.exit(1);
}

main().catch(error => {
  console.error(error.stack || error.message || String(error));
  process.exit(1);
});
