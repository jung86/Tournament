const fs = require("fs");
const http = require("http");
const path = require("path");
const vm = require("vm");

let playwright;
try {
  playwright = require("playwright");
} catch (error) {
  console.error("Playwright is required for admin flow QA.");
  console.error("Install it locally or run with NODE_PATH pointing at a Playwright node_modules directory.");
  console.error(error.message);
  process.exit(2);
}

const root = path.resolve(__dirname, "..");
const port = Number(process.env.MINI4WD_QA_ADMIN_PORT || 4176);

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
      if (!filePath.startsWith(root)) {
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

const firebaseStub = `
(function(){
  const now = Date.now();
  const sampleRows = [
    { "선수명": "박태진", "팀명": "Brilliant", "결과": "최종우승", "차수": "최종 결승", "단계": "FINAL", "조": "FINAL", "레인": "1LANE" },
    { "선수명": "김민수", "팀명": "GEEKS", "결과": "탈락", "차수": "최종 결승", "단계": "FINAL", "조": "FINAL", "레인": "2LANE" }
  ];
  const maliciousRecordId = "qa-record-');__qaXssMarker='record';('";
  const maliciousLiveId = "qa-live-');__qaXssMarker='live';('";
  const store = {
    userProfiles: {
      "qa-admin": { uid: "qa-admin", email: "j66348572@gmail.com", role: "admin", venueId: "all", venueName: "전체", approved: true, permissions: { operate: true, dashboard: true } },
      "qa-athens": { uid: "qa-athens", email: "athens@example.com", role: "venue", venueId: "athens-world", venueName: "아테네월드", approved: true, permissions: { operate: true, dashboard: true } },
      "qa-pending": { uid: "qa-pending", email: "pending@example.com", role: "pending", venueId: "pending-track", venueName: "승인대기점", approved: false, permissions: { operate: false, dashboard: false } },
      "qa-suspended": { uid: "qa-suspended", email: "stopped@example.com", role: "suspended", venueId: "stopped-track", venueName: "중지점", approved: false, permissions: { operate: false, dashboard: false } }
    },
    publicVenues: {},
    publicVenueDirectory: {},
    publicLive: {},
    publicHistory: {
      "qa-public-1": { id: "qa-public-1", venueId: "athens-world", venueName: "아테네월드", raceClass: "오픈", tournamentName: "QA 공개 기록", createdAt: new Date(now - 3600000).toISOString(), endedAtISO: new Date(now - 3500000).toISOString(), rows: sampleRows },
      [maliciousRecordId]: { id: maliciousRecordId, venueId: "qa-xss-venue", venueName: "QA XSS Venue", raceClass: "오픈", tournamentName: "QA XSS 기록", createdAt: new Date(now - 1800000).toISOString(), endedAtISO: new Date(now - 1700000).toISOString(), rows: sampleRows }
    },
    privateResultLogs: {
      "athens-world": {
        "qa-private-1": { id: "qa-private-1", venueId: "athens-world", venueName: "아테네월드", raceClass: "스톡", tournamentName: "QA 비공개 기록", createdAt: new Date(now - 7200000).toISOString(), endedAtISO: new Date(now - 7100000).toISOString(), rows: sampleRows },
        "qa-private-2": { id: "qa-private-2", venueId: "athens-world", venueName: "아테네월드", raceClass: "어드&비맥스", tournamentName: "QA 장문 대회 기록 이름 확인용", createdAt: new Date(now - 10800000).toISOString(), endedAtISO: new Date(now - 10700000).toISOString(), rows: sampleRows.concat(sampleRows) }
      }
    },
    activeTournaments: {},
    operationLocks: {},
    tournaments: {},
    actionLogs: {}
  };
  function split(path) { return String(path || "").split("/").filter(Boolean); }
  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function getAt(path) {
    return split(path).reduce((node, key) => node && Object.prototype.hasOwnProperty.call(node, key) ? node[key] : undefined, store);
  }
  function setAt(path, value) {
    const parts = split(path);
    let node = store;
    while (parts.length > 1) {
      const key = parts.shift();
      node[key] = node[key] && typeof node[key] === "object" ? node[key] : {};
      node = node[key];
    }
    if (!parts.length) return;
    if (value === null) delete node[parts[0]];
    else node[parts[0]] = clone(value);
  }
  function mergeAt(path, value) {
    if (value && typeof value === "object" && Object.keys(value).some(key => key.includes("/"))) {
      Object.entries(value).forEach(([key, child]) => setAt([path, key].filter(Boolean).join("/"), child));
      return;
    }
    const current = getAt(path);
    if (current && typeof current === "object" && value && typeof value === "object") setAt(path, { ...current, ...clone(value) });
    else setAt(path, value);
  }
  function snapshot(value) {
    return { val: () => clone(value), exists: () => value !== undefined && value !== null };
  }
  function ref(path) {
    const api = {
      path: String(path || ""),
      child(childPath) { return ref([this.path, childPath].filter(Boolean).join("/")); },
      get() { return Promise.resolve(snapshot(getAt(this.path))); },
      set(value) { setAt(this.path, value); return Promise.resolve(); },
      update(value) { mergeAt(this.path, value); return Promise.resolve(); },
      remove() {
        window.__qaFirebaseRemovePaths.push(this.path);
        if (Array.isArray(window.__qaRejectFirebaseRemovePaths) && window.__qaRejectFirebaseRemovePaths.includes(this.path)) {
          return Promise.reject(new Error("QA rejected Firebase remove: " + this.path));
        }
        setAt(this.path, null);
        return Promise.resolve();
      },
      once(_event, cb) { const snap = snapshot(getAt(this.path)); if (cb) setTimeout(() => cb(snap), 0); return Promise.resolve(snap); },
      on(_event, cb) { setTimeout(() => cb(snapshot(getAt(this.path))), 0); return cb; },
      off() {},
      orderByChild() { return this; },
      startAt() { return this; },
      endAt() { return this; },
      limitToLast() { return this; },
      limitToFirst() { return this; },
      equalTo() { return this; },
      push(value) {
        const key = "qa-" + Math.random().toString(36).slice(2, 10);
        const next = this.child(key);
        if (arguments.length) next.set(value);
        return { key, set: next.set.bind(next), update: next.update.bind(next), remove: next.remove.bind(next) };
      },
      transaction(updateFn) {
        const current = getAt(this.path);
        const next = updateFn(clone(current));
        if (next === undefined) return Promise.resolve({ committed: false, snapshot: snapshot(current) });
        setAt(this.path, next);
        return Promise.resolve({ committed: true, snapshot: snapshot(next) });
      }
    };
    return api;
  }
  const fakeUser = { uid: "qa-admin", email: "j66348572@gmail.com" };
  window.__qaFirebaseStore = store;
  window.__qaFirebaseRemovePaths = [];
  window.__qaRejectFirebaseRemovePaths = [];
  window.__qaMaliciousRecordId = maliciousRecordId;
  window.__qaMaliciousLiveId = maliciousLiveId;
  window.firebase = {
    initializeApp: () => ({ name: "qa-app" }),
    apps: [],
    database: () => ({ ref }),
    auth: () => ({
      currentUser: fakeUser,
      onAuthStateChanged(cb) { setTimeout(() => cb(fakeUser), 0); return function(){}; },
      signInWithEmailAndPassword: () => Promise.resolve({ user: fakeUser }),
      createUserWithEmailAndPassword: () => Promise.resolve({ user: fakeUser }),
      signOut: () => Promise.resolve()
    })
  };
  window.firebase.database.ServerValue = { TIMESTAMP: Date.now() };
})();
`;

const xlsxStub = `window.XLSX = { utils: { book_new: () => ({}), aoa_to_sheet: rows => ({ rows }), book_append_sheet: () => {} }, writeFile: () => {} };`;

async function installNetworkStubs(page) {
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
    route.continue();
  });
}

async function inspectAdminRoute(page, meta, hash, expectedSurface, failures) {
  await page.goto(`http://127.0.0.1:${port}/index.html${hash}`, { waitUntil: "domcontentloaded", timeout: 25000 });
  await page.waitForFunction(surface => document.documentElement.getAttribute("data-ui-surface") === surface, expectedSurface, { timeout: 10000 });
  await page.waitForTimeout(600);
  const info = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const app = document.getElementById("app");
    const firstHeader = document.querySelector(".admin-titlebar-v177, .unified-titlebar-v173, .header");
    const headerRect = firstHeader ? firstHeader.getBoundingClientRect() : null;
    const text = String(app?.innerText || "").replace(/\s+/g, " ");
    const inHorizontalScroller = el => {
      for (let node = el.parentElement; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        const scrollable = /(auto|scroll)/.test(style.overflowX || "");
        if (scrollable && node.scrollWidth > node.clientWidth + 2) return true;
      }
      return false;
    };
    const visible = [...document.querySelectorAll("button,input,select,textarea,.card,.admin-overview-item-v186,.admin-table-v186 tr")]
      .filter(el => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      })
      .map(el => {
        const rect = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          className: String(el.className || ""),
          text: String(el.innerText || el.value || "").replace(/\s+/g, " ").trim().slice(0, 70),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          inHorizontalScroller: inHorizontalScroller(el)
        };
      });
    const table = document.querySelector(".admin-table-v186");
    const tableWrap = document.querySelector(".admin-table-wrap-v177");
    const rowHeights = [...document.querySelectorAll(".admin-table-v186 tbody tr")]
      .slice(0, 6)
      .map(row => Math.round(row.getBoundingClientRect().height));
    const permissionRows = [...document.querySelectorAll(".admin-account-row-v186 .permission-flags-v204")].map(flags => {
      const buttonRects = [...flags.querySelectorAll(".permission-toggle-v204:not(.permission-delete-v327)")].map(button => button.getBoundingClientRect());
      const deleteButtons = flags.querySelectorAll(".permission-delete-v327").length;
      const columns = getComputedStyle(flags).gridTemplateColumns.split(" ").filter(Boolean).length;
      const widths = buttonRects.map(rect => Math.round(rect.width));
      const heights = buttonRects.map(rect => Math.round(rect.height));
      return {
        columns,
        buttons: buttonRects.length,
        deleteButtons,
        topCount: new Set(buttonRects.map(rect => Math.round(rect.top))).size,
        widthSpread: widths.length ? Math.max(...widths) - Math.min(...widths) : 0,
        heightSpread: heights.length ? Math.max(...heights) - Math.min(...heights) : 0
      };
    });
    const toolbarRect = document.querySelector(".admin-unified-toolbar-v145")?.getBoundingClientRect();
    const toolbarButtonsRect = document.querySelector(".admin-toolbar-buttons-v204")?.getBoundingClientRect();
    const toolbarRowRects = [...document.querySelectorAll(".admin-toolbar-row-v204")].map(row => row.getBoundingClientRect());
    const accountPillRect = document.querySelector(".admin-account-pill-v204")?.getBoundingClientRect();
    const accountHeaders = [...document.querySelectorAll(".admin-account-table-v204 thead th")].map(cell => (cell.textContent || "").trim());
    return {
      innerWidth: window.innerWidth,
      hash: location.hash,
      surface: doc.getAttribute("data-ui-surface") || "",
      build: doc.getAttribute("data-build-version") || "",
      release: doc.getAttribute("data-release-version") || "",
      bodyClass: body.className,
      appChildren: app ? app.children.length : 0,
      headerTop: headerRect ? Math.round(headerRect.top) : null,
      textSample: text.slice(0, 260),
      replacement: text.includes("\uFFFD"),
      questionCount: (text.match(/\?/g) || []).length,
      overflowX: Math.max(doc.scrollWidth, body.scrollWidth) - Math.max(doc.clientWidth, body.clientWidth),
      offscreen: visible.filter(item => !item.inHorizontalScroller && (item.left < -2 || item.right > window.innerWidth + 2)).slice(0, 8),
      overviewItems: document.querySelectorAll(".admin-overview-item-v186").length,
      accountRows: document.querySelectorAll(".admin-account-row-v186").length,
      recordRows: document.querySelectorAll(".admin-record-row-v186").length,
      tableDisplay: table ? getComputedStyle(table).display : "",
      tableWrapScrollable: tableWrap ? tableWrap.scrollWidth > tableWrap.clientWidth + 2 : false,
      maxRowHeight: rowHeights.length ? Math.max(...rowHeights) : 0,
      actionButtons: document.querySelectorAll(".permission-toggle-v204, .admin-action-cell-v177 button").length,
      accountActionCells: document.querySelectorAll(".admin-account-row-v186 .admin-action-cell-v177").length,
      accountVenueLines: document.querySelectorAll(".admin-account-row-v186 .admin-account-main-v205 .admin-account-venue-v205").length,
      permissionBadges: document.querySelectorAll(".admin-account-row-v186 .permission-badge").length,
      permissionDetails: document.querySelectorAll(".admin-account-row-v186 .permission-detail").length,
      recordSubtexts: document.querySelectorAll(".admin-record-row-v186 .admin-record-main-v186 span").length,
      recordSourceBadges: document.querySelectorAll(".admin-record-row-v186 .admin-record-main-v186 em").length,
      permissionRows,
      toolbarWidth: toolbarRect ? Math.round(toolbarRect.width) : 0,
      toolbarButtonsWidth: toolbarButtonsRect ? Math.round(toolbarButtonsRect.width) : 0,
      toolbarRows: toolbarRowRects.length,
      accountPillBelowToolbar: accountPillRect && toolbarRowRects.length ? Math.round(accountPillRect.top) >= Math.round(Math.max(...toolbarRowRects.map(rect => rect.bottom))) : false,
      accountHeaders
    };
  });
  if (String(info.build) !== String(meta.version) || String(info.release) !== String(meta.version)) failures.push(`${hash}: build/release mismatch ${info.build}/${info.release}`);
  if (info.surface !== expectedSurface) failures.push(`${hash}: surface ${info.surface} !== ${expectedSurface}`);
  if (info.appChildren < 1) failures.push(`${hash}: empty app root`);
  if (Number.isFinite(info.headerTop) && info.headerTop > (info.innerWidth <= 760 ? 10 : 16)) failures.push(`${hash}: header top gap too large ${info.headerTop}px`);
  if (info.replacement || info.questionCount > 12) failures.push(`${hash}: text encoding suspect ${info.textSample}`);
  if (info.overflowX > 2) failures.push(`${hash}: horizontal overflow ${info.overflowX}px`);
  if (info.offscreen.length) failures.push(`${hash}: offscreen controls ${JSON.stringify(info.offscreen)}`);
  if (info.overviewItems !== 4) failures.push(`${hash}: overview items ${info.overviewItems} !== 4`);
  if (expectedSurface === "admin-accounts" && info.accountRows < 4) failures.push(`${hash}: account rows too few ${info.accountRows}`);
  if (expectedSurface === "admin-accounts" && info.accountVenueLines !== info.accountRows) failures.push(`${hash}: venue label should sit above every account ${info.accountVenueLines}/${info.accountRows}`);
  if (expectedSurface === "admin-accounts" && (info.permissionBadges || info.permissionDetails)) failures.push(`${hash}: redundant account permission copy remains ${JSON.stringify({ permissionBadges: info.permissionBadges, permissionDetails: info.permissionDetails })}`);
  if (expectedSurface === "admin-accounts" && info.accountActionCells) failures.push(`${hash}: account management column remains ${info.accountActionCells}`);
  if (expectedSurface === "admin-accounts" && info.permissionRows.length !== info.accountRows) failures.push(`${hash}: permission toggle rows mismatch ${info.permissionRows.length}/${info.accountRows}`);
  if (expectedSurface === "admin-accounts" && info.permissionRows.some(row => row.deleteButtons !== 1)) failures.push(`${hash}: each account row needs one delete chip ${JSON.stringify(info.permissionRows)}`);
  if (expectedSurface === "admin-accounts" && info.permissionRows.some(row => row.buttons !== 4)) failures.push(`${hash}: permission toggles should replace account action buttons ${JSON.stringify(info.permissionRows)}`);
  if (expectedSurface === "admin-accounts" && info.permissionRows.some(row => row.widthSpread > 2 || row.heightSpread > 1)) failures.push(`${hash}: permission toggle sizes diverged ${JSON.stringify(info.permissionRows)}`);
  if (expectedSurface === "admin-accounts" && info.accountHeaders.join("|") !== "계정|상태|권한") failures.push(`${hash}: account header order changed ${JSON.stringify(info.accountHeaders)}`);
  if (expectedSurface === "admin-accounts" && info.tableWrapScrollable) failures.push(`${hash}: account table should not scroll horizontally`);
  if (expectedSurface === "admin-accounts" && (info.toolbarRows !== 3 || !info.accountPillBelowToolbar)) failures.push(`${hash}: admin toolbar should be 3 button rows with account info at bottom`);
  if (expectedSurface === "admin-accounts" && info.innerWidth <= 760 && info.toolbarWidth && info.toolbarButtonsWidth < info.toolbarWidth - 16) failures.push(`${hash}: admin toolbar buttons do not fill the mobile toolbar ${info.toolbarButtonsWidth}/${info.toolbarWidth}`);
  if (expectedSurface === "admin-matches" && info.recordRows < 3) failures.push(`${hash}: record rows too few ${info.recordRows}`);
  if (expectedSurface === "admin-matches" && (info.recordSubtexts || info.recordSourceBadges)) failures.push(`${hash}: redundant record source copy remains ${JSON.stringify({ recordSubtexts: info.recordSubtexts, recordSourceBadges: info.recordSourceBadges })}`);
  if (info.innerWidth <= 760 && info.tableDisplay !== "table") failures.push(`${hash}: admin mobile list should stay as compact table, got ${info.tableDisplay}`);
  if (expectedSurface === "admin-matches" && info.innerWidth <= 760 && !info.tableWrapScrollable) failures.push(`${hash}: admin match table wrapper is not horizontally scrollable`);
  if (info.innerWidth <= 760 && info.maxRowHeight > (expectedSurface === "admin-accounts" ? 100 : 52)) failures.push(`${hash}: admin mobile row too tall ${info.maxRowHeight}px`);
  if (info.actionButtons < 1) failures.push(`${hash}: missing admin action buttons`);
  return info;
}

async function inspectDelegatedXssActions(page, failures) {
  const recordSetup = await page.evaluate(() => {
    window.__qaXssMarker = "";
    const id = window.__qaMaliciousRecordId;
    const button = [...document.querySelectorAll('[data-app-action="delete-admin-tournament-record"]')]
      .find(item => item.dataset.recordId === id);
    return {
      id,
      exists: Boolean(button),
      hasInlineOnclick: Boolean(button?.hasAttribute("onclick")),
      datasetId: button?.dataset.recordId || "",
      datasetVenueId: button?.dataset.venueId || ""
    };
  });
  if (!recordSetup.exists) failures.push(`delegated XSS record button missing ${JSON.stringify(recordSetup)}`);
  if (recordSetup.hasInlineOnclick) failures.push("delegated XSS record button still has inline onclick");
  if (recordSetup.datasetId !== recordSetup.id || recordSetup.datasetVenueId !== "qa-xss-venue") {
    failures.push(`delegated XSS record dataset mismatch ${JSON.stringify(recordSetup)}`);
  }

  if (recordSetup.exists) {
    await page.evaluate(id => {
      const button = [...document.querySelectorAll('[data-app-action="delete-admin-tournament-record"]')]
        .find(item => item.dataset.recordId === id);
      button?.click();
    }, recordSetup.id);
    await page.waitForFunction(id => !Object.prototype.hasOwnProperty.call(window.__qaFirebaseStore?.publicHistory || {}, id), recordSetup.id);
  }
  const recordResult = await page.evaluate(id => ({
    marker: window.__qaXssMarker,
    removedPaths: [...(window.__qaFirebaseRemovePaths || [])],
    stillPresent: Object.prototype.hasOwnProperty.call(window.__qaFirebaseStore?.publicHistory || {}, id)
  }), recordSetup.id);
  const expectedPublicPath = `publicHistory/${recordSetup.id}`;
  if (recordResult.marker) failures.push(`delegated XSS record marker executed: ${recordResult.marker}`);
  if (!recordResult.removedPaths.includes(expectedPublicPath) || recordResult.stillPresent) {
    failures.push(`delegated XSS record id was not deleted exactly ${JSON.stringify({ expectedPublicPath, recordResult })}`);
  }

  const removeFailureResult = await page.evaluate(async () => {
    const id = "qa-remove-failure-v278";
    const venueId = "qa-remove-failure-venue";
    const priorLocal = localStorage.getItem(LOCAL_RESULT_LOGS_KEY);
    window.__qaFirebaseStore.publicHistory[id] = { id, venueId, tournamentName: "QA remove failure" };
    window.__qaFirebaseStore.privateResultLogs[venueId] = {
      [id]: { id, venueId, tournamentName: "QA remove failure" }
    };
    localStorage.setItem(LOCAL_RESULT_LOGS_KEY, JSON.stringify([{ id, venueId, tournamentName: "QA remove failure" }]));
    window.__qaRejectFirebaseRemovePaths = [`publicHistory/${id}`];
    try {
      const result = await deleteAdminTournamentRecord(id, venueId);
      return {
        marker: "remove-failure-not-success-v278",
        result,
        publicStillPresent: Object.prototype.hasOwnProperty.call(window.__qaFirebaseStore.publicHistory || {}, id),
        localStillPresent: (loadLocalResultLogs() || []).some(item => item?.id === id)
      };
    } finally {
      window.__qaRejectFirebaseRemovePaths = [];
      delete window.__qaFirebaseStore.publicHistory[id];
      delete window.__qaFirebaseStore.privateResultLogs[venueId];
      if (priorLocal == null) localStorage.removeItem(LOCAL_RESULT_LOGS_KEY);
      else localStorage.setItem(LOCAL_RESULT_LOGS_KEY, priorLocal);
    }
  });
  if (removeFailureResult.result !== false || !removeFailureResult.publicStillPresent || !removeFailureResult.localStillPresent) {
    failures.push(`admin remove failure was reported as success ${JSON.stringify(removeFailureResult)}`);
  }

  const liveResult = await page.evaluate(() => {
    const id = window.__qaMaliciousLiveId;
    const originalOpen = window.open;
    window.__qaOpenedLiveUrl = "";
    window.open = url => {
      window.__qaOpenedLiveUrl = String(url || "");
      return { opener: null };
    };
    try {
      renderLiveLobbyWithData([{
        id,
        venueId: "qa-xss-venue",
        venueName: "QA XSS Venue",
        tournamentName: "QA XSS LIVE",
        raceClass: "오픈",
        status: "running",
        live: true,
        updatedAt: Date.now(),
        state: { tournament: { status: "running" } }
      }], [], [{ venueId: "qa-xss-venue", venueName: "QA XSS Venue" }]);
      const buttons = [...document.querySelectorAll('[data-app-action="open-live-viewer"]')];
      const tvButton = buttons.find(button => button.dataset.liveView === "tv-live" && button.dataset.liveId === id);
      tvButton?.click();
      return {
        id,
        buttonCount: buttons.length,
        hasInlineOnclick: buttons.some(button => button.hasAttribute("onclick")),
        datasetIds: buttons.map(button => button.dataset.liveId || ""),
        views: buttons.map(button => button.dataset.liveView || ""),
        marker: window.__qaXssMarker,
        openedUrl: window.__qaOpenedLiveUrl,
        expectedUrl: `${location.origin}${location.pathname}#view=tv-live&t=${encodeURIComponent(id)}`
      };
    } finally {
      window.open = originalOpen;
    }
  });
  if (liveResult.buttonCount !== 3) failures.push(`delegated XSS live buttons missing ${JSON.stringify(liveResult)}`);
  if (liveResult.hasInlineOnclick) failures.push("delegated XSS live button still has inline onclick");
  if (liveResult.datasetIds.some(id => id !== liveResult.id) || liveResult.views.join("|") !== "tv-live|mobile-live|tv2") {
    failures.push(`delegated XSS live dataset mismatch ${JSON.stringify(liveResult)}`);
  }
  if (liveResult.marker) failures.push(`delegated XSS live marker executed: ${liveResult.marker}`);
  if (liveResult.openedUrl !== liveResult.expectedUrl || !liveResult.openedUrl.includes("%3B")) {
    failures.push(`delegated XSS live id was not URL encoded exactly ${JSON.stringify(liveResult)}`);
  }

  return { record: { ...recordSetup, ...recordResult }, removeFailureResult, live: liveResult };
}

async function inspectAccountDeleteV327(page, failures) {
  const chipState = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".admin-account-row-v186")];
    return rows.map(row => {
      const chip = row.querySelector(".permission-delete-v327");
      return { email: row.querySelector(".admin-account-main-v205 strong")?.textContent || "", disabled: Boolean(chip?.disabled) };
    });
  });
  const ownerChip = chipState.find(item => item.email === "j66348572@gmail.com");
  const pendingChip = chipState.find(item => item.email === "pending@example.com");
  if (!ownerChip || !ownerChip.disabled) failures.push(`self/owner delete chip must be disabled ${JSON.stringify(chipState)}`);
  if (!pendingChip || pendingChip.disabled) failures.push(`pending delete chip must be enabled ${JSON.stringify(chipState)}`);
  const blocked = await page.evaluate(() => ({
    self: accountDeleteBlockReasonV327({ email: "x@example.com", role: "admin", approved: true }, currentAuthUser.uid, 3),
    lastAdmin: accountDeleteBlockReasonV327({ email: "x@example.com", role: "admin", approved: true }, "other-admin", 1),
    secondAdmin: accountDeleteBlockReasonV327({ email: "x@example.com", role: "admin", approved: true }, "other-admin", 2)
  }));
  if (!blocked.self || !blocked.lastAdmin || blocked.secondAdmin) failures.push(`delete guards wrong ${JSON.stringify(blocked)}`);
  await page.evaluate(() => deleteUserAccountV327("qa-pending"));
  await page.waitForFunction(() => document.querySelectorAll(".admin-account-row-v186").length > 0 && !document.body.innerText.includes("pending@example.com"), null, { timeout: 5000 }).catch(() => failures.push("deleted account still listed"));
  const rowsAfter = await page.evaluate(() => document.querySelectorAll(".admin-account-row-v186").length);
  return { chipState, blocked, rowsAfter };
}

async function inspectPlayerNumbersV329(page, failures, viewport) {
  const info = await page.evaluate(() => {
    const out = {};
    const venueId = "qa-v329";
    const stamp = index => new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString();
    localStorage.removeItem(`mini4wdPlayerSeq_${venueId}`);
    const base = ["알파", "브라보", "찰리"].map((nickname, index) => ({ id: `qa-v329-${index}`, nickname, team: index === 1 ? "QA팀" : "", venueId, venueName: "QA V329", createdAt: stamp(index), active: true }));
    saveRoster(base);
    const ours = () => loadRoster().filter(player => player.venueId === venueId);
    out.first = ours().map(player => `${player.nickname}:${player.no}`).join(",");
    const third = ours().find(player => player.nickname === "찰리");
    saveRoster(loadRoster().filter(player => player.id !== third.id));
    const next = { id: "qa-v329-new", nickname: "델타", venueId, venueName: "QA V329", createdAt: stamp(9), active: true };
    saveRoster([...loadRoster(), next]);
    out.afterDelete = ours().map(player => `${player.nickname}:${player.no}`).join(",");
    const dupe = { id: "qa-v329-dupe", nickname: "에코", no: 1, venueId, venueName: "QA V329", createdAt: stamp(10), active: true };
    saveRoster([...loadRoster(), dupe]);
    out.dupeNo = ours().find(player => player.id === "qa-v329-dupe")?.no;
    const quick = parseQuickLineV315("#2 오늘닉");
    out.quick = quick ? `${quick.no}|${quick.name}|${quick.team}|${quick.line}` : "";
    const bare = parseQuickLineV315("1");
    out.bare = bare ? `${bare.no}|${bare.name}` : "";
    const missing = parseQuickLineV315("#999 누구");
    out.missing = missing ? `${missing.no}|${missing.unknownNo}|${missing.name}` : "";
    const list = parseQuickListV315("#2 오늘닉\n#2 또다른닉\n1. 홍길동").entries.map(entry => entry.line).join(",");
    out.list = list;
    const parsed = parseParticipants("#2 오늘닉\n#1");
    out.parsed = parsed.map(player => `${player.id}|${player.name}|${player.team}`).join(",");
    const rec = (day, name) => ({ venueId, venueName: "QA V329", endedAtISO: `${day}T03:00:00.000Z`, rows: [{ 선수명: name, 팀명: "QA팀", 선수번호: 2, 결과: "최종우승" }, { 선수명: "무번호", 팀명: "", 결과: "탈락" }] });
    const ranking = computeSeasonRankingV306([rec("2026-03-01", "브라보"), rec("2026-04-01", "오늘닉")], normalizeSeasonSettingsV306(null));
    const top = ranking[0];
    out.season = `${top.no}|${top.name}|${top.points}|${top.events}|${(top.names || []).join("/")}|${ranking.length}`;
    return out;
  });
  const expect = {
    first: "알파:1,브라보:2,찰리:3",
    afterDelete: "알파:1,브라보:2,델타:4",
    dupeNo: 5,
    quick: "2|오늘닉|QA팀|#2 오늘닉/QA팀",
    bare: "1|알파",
    missing: "999|true|누구",
    list: "#2 오늘닉/QA팀,홍길동",
    parsed: "qa-v329-1|오늘닉|QA팀,qa-v329-0|알파|",
    season: "2|오늘닉|20|2|브라보/오늘닉|2"
  };
  Object.entries(expect).forEach(([key, value]) => { if (info[key] !== value) failures.push(`v329 ${key}: expected ${value} got ${info[key]}`); });
  await page.evaluate(() => { dbSearchText = ""; dbTeamFilter = "전체"; dbStatusFilter = "전체"; dbSelectedIds = new Set(); renderDbPage(); });
  const ui = await page.evaluate(() => ({
    badges: document.querySelectorAll(".roster-table .player-no-v329").length,
    deletes: document.querySelectorAll(".roster-table .roster-delete-v329").length,
    rows: document.querySelectorAll(".roster-table tbody tr").length,
    selectHasDelete: [...document.querySelectorAll(".roster-action-select-v121 option")].some(option => option.value === "delete"),
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1
  }));
  if (!ui.badges || ui.badges !== ui.deletes || ui.badges !== ui.rows) failures.push(`v329 roster badges/deletes ${JSON.stringify(ui)}`);
  if (ui.selectHasDelete) failures.push("v329 delete must be a visible button, not a select option");
  if (ui.overflow) failures.push(`v329 roster page overflows at ${viewport.width}`);
  await page.evaluate(() => { dbSearchText = "#4"; renderDbPage(); });
  const searchRows = await page.evaluate(() => [...document.querySelectorAll(".roster-table tbody tr .player-no-v329")].map(el => el.textContent).join(","));
  if (searchRows !== "#4") failures.push(`v329 number search: ${searchRows}`);
  await page.evaluate(() => { dbSearchText = ""; dbSelectedIds = new Set(loadRoster().filter(player => player.venueId === "qa-v329" && ["델타", "에코"].includes(player.nickname)).map(rosterRecordKey)); renderDbPage(); });
  const bulkLabel = await page.locator(".roster-bulk-delete-v329").textContent();
  if (process.env.MINI4WD_QA_SHOT_DIR) { await page.locator(".roster-table").scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(process.env.MINI4WD_QA_SHOT_DIR, `v329-roster-${viewport.width}.png`), fullPage: false }); }
  await page.locator(".roster-bulk-delete-v329").click();
  const remaining = await page.evaluate(() => loadRoster().filter(player => player.venueId === "qa-v329").map(player => player.nickname).join(","));
  if (bulkLabel !== "선택 2명 삭제" || remaining !== "알파,브라보") failures.push(`v329 bulk delete: ${bulkLabel} -> ${remaining}`);
  await page.locator(".roster-delete-v329").first().click();
  const afterSingle = await page.evaluate(() => loadRoster().filter(player => player.venueId === "qa-v329").length);
  if (afterSingle !== 1) failures.push(`v329 single delete left ${afterSingle}`);
  // v330: an admin registers a player into a chosen venue and gets that venue's next number.
  const venueOption = await page.evaluate(() => [...document.querySelectorAll("#dbAdminVenue option")].map(option => option.value).find(value => value.startsWith("qa-v329||")) || "");
  if (!venueOption) failures.push("v330 admin venue select is missing the qa venue");
  else {
    await page.selectOption("#dbAdminVenue", venueOption);
    await page.fill("#dbNickname", "관리자등록");
    await page.click(".db-primary-action-v121");
  }
  const adminAdded = await page.evaluate(() => { const hit = loadRoster().find(player => player.nickname === "관리자등록"); return hit ? `${hit.venueId}|${hit.no}` : ""; });
  if (adminAdded !== "qa-v329|6") failures.push(`v330 admin register: ${adminAdded}`);
  const keptChoice = await page.evaluate(() => document.getElementById("dbAdminVenue")?.value || "");
  if (keptChoice !== venueOption) failures.push(`v330 admin venue choice not kept: ${keptChoice}`);
  return { info, ui, bulkLabel, remaining, afterSingle, adminAdded };
}

// v331: sign-up members (shared numbers 1001+), today's check-in gate, admin-only real names, PIN reset codes.
async function inspectMembersV331(page, failures, viewport) {
  const info = await page.evaluate(() => {
    const store = window.__qaFirebaseStore;
    const venueId = currentVenueId();
    const day = memberTodayKeyV331();
    store.members = {
      1001: { nickname: "번개", ownerUid: "u1", children: { 1002: true } },
      1002: { nickname: "꼬마", ownerUid: "u1", parentNo: "1001" },
      1003: { nickname: "코너킹", ownerUid: "u2", team: "A팀" }
    };
    store.memberPrivate = { 1001: { realName: "김보호" }, 1002: { realName: "김꼬마" }, 1003: { realName: "박코너" } };
    store.memberLogin = { 1001: { email: "p1@members.mtm-join.invalid" }, 1003: { email: "p3@members.mtm-join.invalid" } };
    store.checkins = { [venueId]: { [day]: { 1001: { ownerUid: "u1", nickname: "번개", at: 1 }, 1003: { ownerUid: "u2", nickname: "오늘코너", at: 2 } } } };
    state.tournament.status = "draft";
    stopMemberSyncV331();
    ensureMemberSyncV331();
    return venueId;
  });
  await page.waitForFunction(() => memberLoadedV331 && Object.keys(memberCheckinsV331).length === 2, null, { timeout: 5000 });
  // v382: checking in alone does not add anyone; "검차 OK · 경기 참가" adds the member and marks the car inspected.
  const join = await page.evaluate(async () => {
    const venueId = currentVenueId();
    const day = memberTodayKeyV331();
    state.inputText = "";
    await new Promise(resolve => setTimeout(resolve, 50));
    const untouched = state.inputText;
    await joinMemberV382(1001);
    await joinMemberV382(1003);
    const joined = state.inputText;
    const inspected = window.__qaFirebaseStore.checkins[venueId][day][1001].inspected;
    await leaveMemberV382(1003);
    const afterLeave = state.inputText;
    const cleared = window.__qaFirebaseStore.checkins[venueId][day][1003].inspected;
    return { untouched, joined, inspected, afterLeave, cleared: cleared === undefined || cleared === null };
  });
  if (join.untouched !== "") failures.push(`v382 check-in added players by itself: ${join.untouched}`);
  if (!/#1001 번개/.test(join.joined) || !/#1003 오늘코너\/A팀/.test(join.joined) || join.inspected !== true) failures.push(`v382 join member ${JSON.stringify(join)}`);
  if (/#1003/.test(join.afterLeave) || !/#1001/.test(join.afterLeave) || !join.cleared) failures.push(`v382 leave member ${JSON.stringify(join)}`);
  const logic = await page.evaluate(() => {
    const keep = state.inputText;
    state.inputText = "#1001\n#1002 오늘닉";
    const absentError = memberStartErrorV331();
    state.inputText = "#1001\n홍길동";
    const okError = memberStartErrorV331();
    state.inputText = "#1009";
    const unknownError = memberStartErrorV331();
    state.inputText = "#1001";
    const panel = renderMemberCheckinPanelV331();
    state.inputText = keep;
    return {
      absent: [parseQuickLineV315("#1001").absent, parseQuickLineV315("#1002").absent].join(","),
      absentError, okError, unknownError,
      found: findRosterByNoV329(1001)?.id || "",
      family: [familyScoreV334([[{ id: "m1001" }, { id: "m1002" }]]), familyScoreV334([[{ id: "m1001" }, { id: "m1003" }], [{ id: "m1002" }]])].join(","),
      familySplit: (() => {
        const keepLanes = state.settings.laneCount;
        const keepAvoid = state.settings.avoidance;
        state.settings.laneCount = 3;
        state.settings.avoidance = "none";
        let together = 0;
        for (let run = 0; run < 20; run += 1) {
          const players = [{ id: "m1001", name: "번개" }, { id: "m1002", name: "꼬마" }, { id: "x1", name: "가" }, { id: "x2", name: "나" }, { id: "x3", name: "다" }, { id: "x4", name: "라" }];
          const stage = generateStage(players, 0, 0, "예선");
          if (stage.groups.some(group => { const ids = group.slots.map(slot => slot && slot.id); return ids.includes("m1001") && ids.includes("m1002"); })) together += 1;
        }
        state.settings.laneCount = keepLanes;
        state.settings.avoidance = keepAvoid;
        return together;
      })(),
      team: parseQuickLineV315("#1003").line,
      teamParsed: (() => { const keep2 = state.inputText; state.inputText = "#1003"; const p = parseParticipants()[0]; state.inputText = keep2; return `${p.id}|${p.team}`; })(),
      ident: resolvePlayerIdentity({ id: "m1001", name: "번개" }).no,
      season: seasonPlayerKeyV306({ 선수명: "번개", 선수번호: 1001, 회원: true }, { venueId: "a" }),
      venueSeason: seasonPlayerKeyV306({ 선수명: "번개", 선수번호: 3 }, { venueId: "a" }),
      panelCount: /오늘 참석 2명/.test(panel),
      panelIn: /#1001 번개 ✓/.test(panel),
      panelAdd: /joinMemberV382\(1003\)/.test(panel)
    };
  });
  if (logic.absent !== "false,true") failures.push(`v331 absent flags ${logic.absent}`);
  if (!/#1002/.test(logic.absentError) || /#1001/.test(logic.absentError)) failures.push(`v331 absent start error: ${logic.absentError}`);
  if (logic.okError) failures.push(`v331 checked-in member blocked: ${logic.okError}`);
  if (!/#1009/.test(logic.unknownError)) failures.push(`v331 unknown member: ${logic.unknownError}`);
  if (logic.team !== "#1003 오늘코너/A팀" || logic.teamParsed !== "m1003|A팀") failures.push(`v334 member team ${logic.team} ${logic.teamParsed}`);
  if (logic.family !== "250,0" || logic.familySplit !== 0) failures.push(`v334 family apart ${logic.family} together ${logic.familySplit}/20`);
  if (logic.found !== "m1001" || logic.ident !== 1001) failures.push(`v331 member link ${logic.found} ${logic.ident}`);
  if (logic.season !== "member#1001" || logic.venueSeason !== "no:a#3") failures.push(`v331 season keys ${logic.season} ${logic.venueSeason}`);
  if (!logic.panelCount || !logic.panelIn || !logic.panelAdd) failures.push(`v331 check-in panel ${JSON.stringify(logic)}`);
  // v338: operator scans a member card QR.
  const scan = await page.evaluate(async () => {
    const parsed = [memberNoFromQrTextV338("https://jung86.github.io/Tournament/join/#m=1002"), memberNoFromQrTextV338("MTM-MEMBER:1003"), memberNoFromQrTextV338("https://example.com/#m=12"), memberNoFromQrTextV338("hello")].join(",");
    const result = await checkInMemberByOperatorV338(1002);
    const again = await checkInMemberByOperatorV338(1002);
    const missing = await checkInMemberByOperatorV338(1099);
    const saved = window.__qaFirebaseStore.checkins[currentVenueId()][memberTodayKeyV331()][1002];
    const nickParsed = [memberQrNickV339("https://x/join/#m=1003&n=" + encodeURIComponent("오늘 코너")), memberQrNickV339("https://x/join/#m=1003")].join("|");
    const withNick = await checkInMemberByOperatorV338(1003, "오늘코너");
    const nickSaved = window.__qaFirebaseStore.checkins[currentVenueId()][memberTodayKeyV331()][1003]?.nickname;
    return { parsed, nickParsed, nickSaved, nickOk: withNick.ok, ok: result.ok, again: again.message, missing: missing.ok, by: saved?.by, owner: saved?.ownerUid, button: /openMemberScanV338/.test(renderMemberCheckinPanelV331()) };
  });
  if (scan.nickParsed !== "오늘 코너|" || !scan.nickOk || scan.nickSaved !== "오늘코너") failures.push(`v339 QR nickname ${JSON.stringify(scan)}`);
  if (scan.parsed !== "1002,1003,0,0" || !scan.ok || scan.missing || scan.by !== "operator" || scan.owner !== "u1" || !scan.button) failures.push(`v338 member scan ${JSON.stringify(scan)}`);
  await page.evaluate(() => { delete window.__qaFirebaseStore.checkins[currentVenueId()][memberTodayKeyV331()][1002]; });
  await page.evaluate(() => { dbSearchText = ""; renderDbPage(); });
  const card = await page.evaluate(() => ({
    rows: document.querySelectorAll("#memberCardV331 tbody tr").length,
    realName: /김보호/.test(document.getElementById("memberCardV331")?.innerText || ""),
    resets: document.querySelectorAll("#memberCardV331 button[onclick^='resetMemberPinV331']").length,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1
  }));
  if (!/A팀/.test(await page.evaluate(() => document.getElementById("memberCardV331")?.innerText || ""))) failures.push("v334 member card team column");
  if (card.rows !== 3 || !card.realName || card.resets !== 2) failures.push(`v331 member card ${JSON.stringify(card)}`);
  if (card.overflow) failures.push(`v331 member card overflows at ${viewport.width}`);
  if (process.env.MINI4WD_QA_SHOT_DIR) { await page.locator("#memberCardV331").scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(process.env.MINI4WD_QA_SHOT_DIR, `v331-members-${viewport.width}.png`), fullPage: false }); }
  // v404: 합치기 finds the other person by nickname (member or venue-registered player) as well as by number.
  const mergeFind = await page.evaluate(() => ({
    byNick: mergeTargetsV404("번개", 1003).map(item => `${item.type}:${item.no || ""}`).join(","),
    byNo: mergeTargetsV404("#1002", 1003).map(item => `${item.type}:${item.no || ""}`).join(","),
    none: mergeTargetsV404("없는사람", 1003).length,
    roster: mergeTargetsV404("알파", 1003).map(item => item.type).join(",")
  }));
  if (mergeFind.byNick !== "member:1001" || mergeFind.byNo !== "member:1002" || mergeFind.none !== 0) failures.push(`v404 merge by nickname ${JSON.stringify(mergeFind)}`);
  // v405: admins force-link a podium finisher who raced as a venue-registered player.
  const podiumLink = await page.evaluate(async () => {
    const keep = { prompt: window.prompt, confirm: window.confirm, rerender: window.rerenderDashboardKeepOpenV345 };
    window.rerenderDashboardKeepOpenV345 = () => {};
    seasonLinksV405 = { links: {}, merges: {} };
    const record = { id: "qa-podium", venueId: "qa-venue", venueName: "QA", rows: [
      { 선수명: "번개", 선수번호: 1001, 회원: true, 결과: "최종우승" },
      { 선수명: "야멍", 선수번호: 19, 결과: "준우승" },
      { 선수명: "무번호", 결과: "3위" }
    ] };
    const before = renderPodiumLinksV405(record);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const until = async test => { for (let i = 0; i < 40 && !test(); i += 1) await wait(50); };
    // v411: the button opens a member list; typing filters it and tapping a row links.
    await linkPodiumV405("qa-venue", 19, "야멍");
    const picker = document.getElementById("podiumLinkV411");
    const rowsBefore = picker ? picker.querySelectorAll("[data-no]").length : 0;
    const search = picker?.querySelector("input");
    if (search) { search.value = "코너"; search.dispatchEvent(new Event("input")); }
    const filtered = picker ? Array.from(picker.querySelectorAll("[data-no]")).map(row => row.dataset.no).join(",") : "";
    picker?.querySelector('[data-no="1003"]')?.click();
    await until(() => !document.getElementById("podiumLinkV411"));
    const saved = window.__qaFirebaseStore.seasonSettings?.links?.["qa-venue__19"];
    const after = renderPodiumLinksV405(record);
    await linkPodiumV405("qa-venue", 19, "야멍");
    const marked = !!document.querySelector('#podiumLinkV411 [data-no="1003"].is-on');
    document.querySelector("#podiumLinkV411 [data-unlink]")?.click();
    await until(() => !document.getElementById("podiumLinkV411"));
    const cleared = window.__qaFirebaseStore.seasonSettings?.links?.["qa-venue__19"];
    window.prompt = keep.prompt; window.confirm = keep.confirm; window.rerenderDashboardKeepOpenV345 = keep.rerender;
    return { button: /야멍 회원 연결/.test(before), noNumber: /무번호 · 번호 없음/.test(before), memberHidden: /번개 ✓ 회원 #1001/.test(before), saved, linked: /→ #1003/.test(after), cleared: cleared == null, rowsBefore, filtered, marked };
  });
  if (!podiumLink.button || !podiumLink.noNumber || !podiumLink.memberHidden || podiumLink.saved !== 1003 || !podiumLink.linked || !podiumLink.cleared || podiumLink.rowsBefore < 3 || podiumLink.filtered !== "1003" || !podiumLink.marked) failures.push(`v405/v411 podium link ${JSON.stringify(podiumLink)}`);
  // v415: the 짤 승인 page lists only member-sent 짤 and approves them.
  const zzal = await page.evaluate(async () => {
    const store = window.__qaFirebaseStore;
    const keepHash = location.hash;
    const keepPage = app.innerHTML;
    const gif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    store.memberAccounts = store.memberAccounts || {};
    store.memberAccounts.u2 = { ...(store.memberAccounts.u2 || {}), entranceV405: { 1003: { images: [gif], status: "pending", at: 5 } } };
    store.members[1003] = { ...store.members[1003], entranceAtV405: 5 };
    memberCacheV331[1003] = { ...memberCacheV331[1003], entranceAtV405: 5 };
    memberLoadedV331 = true;
    history.replaceState(null, "", "#view=zzal-approve");
    renderZzalApprovalPageV415();
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    for (let i = 0; i < 40 && !document.querySelector("#entrancePageV401 img.ent-thumb-v399"); i += 1) await wait(50);
    const listed = document.querySelectorAll("#entrancePageV401 .ent-req-v405").length;
    const thumb = !!document.querySelector("#entrancePageV401 img.ent-thumb-v399");
    await approveEntranceRequestV405(1003);
    const after = { flag: store.members[1003]?.entranceAtV405 ?? null, status: store.memberAccounts.u2.entranceV405[1003]?.status, live: (store.seasonSettings?.entranceV399?.[1003]?.images || []).length };
    const empty = /승인 기다리는 짤 · 음악이 없어요/.test(document.getElementById("entrancePageV401")?.innerText || "");
    renderHomeMenuV326();
    const tile = /짤 승인/.test(app.innerText);
    history.replaceState(null, "", keepHash || "#");
    app.innerHTML = keepPage;
    return { listed, thumb, after, empty, tile };
  });
  if (zzal.listed !== 1 || !zzal.thumb || zzal.after.flag !== null || zzal.after.status !== "approved" || zzal.after.live !== 1 || !zzal.empty || !zzal.tile) failures.push(`v415 zzal approval page ${JSON.stringify(zzal)}`);
  // v345: admins fix a member's team name from the member table.
  const teamEdit = await page.evaluate(async () => {
    const keepPrompt = window.prompt;
    const buttons = document.querySelectorAll("#memberCardV331 button[onclick^='editMemberTeamV345']").length;
    // v418: the team is typed in a small dialog (with team suggestions), not prompt().
    const answerTeam = async value => {
      const done = editMemberTeamV345(1003);
      await new Promise(resolve => setTimeout(resolve, 30));
      const form = document.querySelector("#askTeamV418 form");
      form.team.value = value;
      form.requestSubmit();
      await done;
    };
    await answerTeam("  B팀  ");
    const set = window.__qaFirebaseStore.members[1003].team;
    await answerTeam("");
    const cleared = window.__qaFirebaseStore.members[1003].team;
    await answerTeam("A팀");
    // A name that only differs by spaces or letter case snaps to the spelling already in use.
    document.getElementById("teamSuggestV418")?.remove();
    const probe = document.createElement("input");
    probe.setAttribute("data-team-suggest", "");
    document.body.appendChild(probe);
    probe.focus();
    probe.value = "a";
    probe.dispatchEvent(new Event("input", { bubbles: true }));
    const suggested = Array.from(document.querySelectorAll("#teamSuggestV418 [data-team-pick]")).map(button => button.dataset.teamPick);
    probe.value = " a 팀 ";
    probe.dispatchEvent(new Event("change", { bubbles: true }));
    const snapped = probe.value;
    probe.remove();
    document.getElementById("teamSuggestV418")?.remove();
    const keepAlert = window.alert;
    window.alert = () => {};
    window.prompt = () => "  새번개  ";
    await editMemberNickV359(1001);
    const nick = window.__qaFirebaseStore.members[1001].nickname;
    window.prompt = () => "   ";
    await editMemberNickV359(1001);
    const nickKept = window.__qaFirebaseStore.members[1001].nickname;
    window.prompt = () => "번개";
    await editMemberNickV359(1001);
    // v426: admin edits the real name; the 본명 login entry moves to the new name.
    await syncMemberNameLoginsV426();
    const oldKey = await memberNameLoginKeyV426("김 보호");
    const synced = window.__qaFirebaseStore.memberNameLogin?.[oldKey]?.[1001]?.email || "";
    window.prompt = () => "  김  새보호 ";
    await editMemberRealNameV426(1001);
    const newKey = await memberNameLoginKeyV426("김새보호");
    const realEdit = {
      synced,
      real: window.__qaFirebaseStore.memberPrivate[1001]?.realName,
      moved: window.__qaFirebaseStore.memberNameLogin?.[newKey]?.[1001]?.email || "",
      oldGone: !window.__qaFirebaseStore.memberNameLogin?.[oldKey]?.[1001],
      childSkipped: !Object.values(window.__qaFirebaseStore.memberNameLogin || {}).some(entry => entry && entry[1002]),
      buttons: document.querySelectorAll("#memberCardV331 button[onclick^='editMemberRealNameV426']").length
    };
    window.prompt = () => "김보호";
    await editMemberRealNameV426(1001);
    window.alert = keepAlert;
    const nickButtons = document.querySelectorAll("#memberCardV331 button[onclick^='editMemberNickV359']").length;
    window.prompt = keepPrompt;
    return { realEdit, nick, nickKept, nickButtons, buttons, set, cleared: cleared === undefined || cleared === null, back: window.__qaFirebaseStore.members[1003].team, suggested, snapped, shown: /A팀/.test(document.getElementById("memberCardV331")?.innerText || "") };
  });
  if (teamEdit.realEdit.synced !== "p1@members.mtm-join.invalid" || teamEdit.realEdit.real !== "김 새보호" || teamEdit.realEdit.moved !== "p1@members.mtm-join.invalid" || !teamEdit.realEdit.oldGone || !teamEdit.realEdit.childSkipped || teamEdit.realEdit.buttons !== 3) failures.push(`v426 member real name edit ${JSON.stringify(teamEdit.realEdit)}`);
  if (teamEdit.nick !== "새번개" || teamEdit.nickKept !== "새번개" || teamEdit.nickButtons !== 3) failures.push(`v359 member nickname edit ${JSON.stringify(teamEdit)}`);
  if (teamEdit.buttons !== 3 || teamEdit.set !== "B팀" || !teamEdit.cleared || teamEdit.back !== "A팀" || !teamEdit.suggested.includes("A팀") || teamEdit.snapped !== "A팀" || !teamEdit.shown) failures.push(`v345 member team edit ${JSON.stringify(teamEdit)}`);
  if (process.env.MINI4WD_QA_SHOT_DIR) { await page.locator("#memberCardV331").scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(process.env.MINI4WD_QA_SHOT_DIR, `v345-members-${viewport.width}.png`), fullPage: false }); }
  // v382: the 회원관리 page searches members and shows today's participants.
  const membersPage = await page.evaluate(async () => {
    state.inputText = "#1001 번개";
    renderMembersPageV382();
    setMembersTabV383("members");
    const all = document.querySelectorAll("#mpListV382 .mp-card-v382").length;
    setMembersSearchV382("코너");
    const found = [...document.querySelectorAll("#mpListV382 .mp-no-v382")].map(el => el.textContent).join(",");
    setMembersSearchV382("김꼬마");
    const byRealName = [...document.querySelectorAll("#mpListV382 .mp-no-v382")].map(el => el.textContent).join(",");
    setMembersSearchV382("");
    const today = /오늘 경기 참가 1명/.test(document.getElementById("mpTodayV382")?.innerText || "");
    const joinButtons = document.querySelectorAll("#mpListV382 button[onclick^='joinMemberV382']").length;
    return { all, found, byRealName, today, joinButtons, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  if (membersPage.all !== 3 || membersPage.found !== "#1003" || membersPage.byRealName !== "#1002" || !membersPage.today || membersPage.joinButtons !== 2) failures.push(`v382 members page ${JSON.stringify(membersPage)}`);
  if (membersPage.overflow) failures.push(`v382 members page overflows at ${viewport.width}`);
  // v383: 가입 회원 / 등록 선수 tabs share the search box.
  const tabs = await page.evaluate(() => {
    const keepRoster = loadRoster();
    saveRoster(keepRoster.concat([{ id: "qa-roster-v383", nickname: "탭선수", realName: "탭실명", team: "C팀", venueId: currentVenueId(), active: true }]));
    setMembersTabV383("roster");
    setMembersSearchV382("탭실명");
    const on = document.querySelector(".mp-tab-v383.is-on")?.innerText || "";
    const rosterCards = document.querySelectorAll("#mpListV382 .mp-card-v382").length;
    const memberTab = document.querySelectorAll(".mp-tab-v383")[1]?.innerText || "";
    const keyButton = document.querySelector("#mpListV382 button[onclick^='joinRosterV383']");
    const keepText = state.inputText;
    keyButton?.click();
    const joined = /탭선수\/C팀/.test(state.inputText);
    state.inputText = keepText;
    // 전체 shows members and registered players together; a registered "번개" duplicates member #1001 and is shown once.
    saveRoster(loadRoster().concat([{ id: "qa-roster-dup-v383", nickname: "번개", venueId: currentVenueId(), active: true }]));
    setMembersSearchV382("");
    setMembersTabV383("all");
    const allText = document.getElementById("mpListV382")?.innerText || "";
    const allHas = /탭선수/.test(allText) && /코너킹|오늘코너/.test(allText);
    const lightning = (allText.match(/번개/g) || []).length;
    saveRoster(keepRoster);
    setMembersTabV383("members");
    return { on, rosterCards, memberTab, joined, allHas, lightning, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  // v384: linking a registered player to a member makes their past records count as the member.
  const link = await page.evaluate(async () => {
    const keepRoster = loadRoster();
    const keepPrompt = window.prompt;
    const keepConfirm = window.confirm;
    const keepSettings = window.__qaFirebaseStore.seasonSettings;
    window.__qaFirebaseStore.seasonSettings = { points: { champion: 10, runnerUp: 7, third: 5, finalist: 3, participant: 1 }, updatedAt: 1 };
    const venueId = currentVenueId();
    saveRoster(keepRoster.concat([{ id: "qa-link-v384", no: 77, nickname: "코너킹", team: "A팀", venueId, active: true }]));
    const player = loadRoster().find(item => item.id === "qa-link-v384");
    const rosterNo = playerNoOfV329(player);
    window.prompt = () => "1003";
    await linkRosterV384(rosterRecordKey(player));
    const stored = window.__qaFirebaseStore.seasonSettings?.links?.[`${venueId}__${rosterNo}`];
    const linkedNo = loadRoster().find(item => item.id === "qa-link-v384")?.memberNo;
    // v414: the 등록 선수 list hides a linked player and offers to show it again.
    rosterShowLinkedV414 = false;
    const hiddenHtml = renderRosterListV383();
    const hidden = !/#77</.test(hiddenHtml) && /연결된 등록 선수 1명/.test(hiddenHtml);
    rosterShowLinkedV414 = true;
    const shownAgain = /#77</.test(renderRosterListV383());
    rosterShowLinkedV414 = false;
    const settings = normalizeSeasonSettingsV306(window.__qaFirebaseStore.seasonSettings);
    const key = seasonPlayerKeyV306({ 선수명: "코너킹", 선수번호: rosterNo }, { venueId }, settings.links);
    const ranking = computeSeasonRankingV306([
      { venueId, endedAtISO: "2026-03-01T10:00:00Z", rows: [{ 선수명: "코너킹", 선수번호: rosterNo, 결과: "최종우승" }] },
      { venueId, endedAtISO: "2026-04-01T10:00:00Z", rows: [{ 선수명: "코너킹", 선수번호: 1003, 회원: true, 결과: "결승진출" }] }
    ], settings);
    window.confirm = () => true;
    await unlinkRosterV384(rosterRecordKey(loadRoster().find(item => item.id === "qa-link-v384")));
    const afterUnlink = window.__qaFirebaseStore.seasonSettings?.links?.[`${venueId}__${rosterNo}`];
    window.prompt = keepPrompt;
    window.confirm = keepConfirm;
    window.__qaFirebaseStore.seasonSettings = keepSettings;
    saveRoster(keepRoster);
    const rows = Array.isArray(ranking) ? ranking : (ranking?.rows || ranking?.players || []);
    return { hidden, shownAgain, rosterNo, stored, linkedNo, key, people: rows.length, first: rows[0] ? { key: rows[0].key, events: rows[0].events } : null, afterUnlink: afterUnlink === undefined || afterUnlink === null };
  });
  // v387: two member numbers of one person merge; the removed number's records count as the kept number.
  const merge = await page.evaluate(async () => {
    const store = window.__qaFirebaseStore;
    const keepSettings = store.seasonSettings;
    store.seasonSettings = { points: { champion: 10, runnerUp: 7, third: 5, finalist: 3, participant: 1 }, updatedAt: 1, links: { "qa__9": 1102 } };
    store.members[1101] = { nickname: "합칠닉", ownerUid: "u1101" };
    store.members[1102] = { nickname: "꼬마차", ownerUid: "u1102", team: "합칠팀" };
    store.memberPrivate = store.memberPrivate || {};
    store.memberPrivate[1101] = { realName: "합칠 사람" };
    store.memberPrivate[1102] = { realName: "합칠사람" };
    memberCacheV331[1101] = { ...store.members[1101] };
    memberCacheV331[1102] = { ...store.members[1102] };
    memberRealNamesV331[1101] = { realName: "합칠 사람" };
    memberRealNamesV331[1102] = { realName: "합칠사람" };
    const twins = memberTwinsV387(1102);
    const ok = await mergeMembersV387(1102, 1101, { skipConfirm: true });
    const settings = normalizeSeasonSettingsV306(store.seasonSettings);
    const ranking = computeSeasonRankingV306([
      { venueId: "qa", endedAtISO: "2026-03-01T10:00:00Z", rows: [{ 선수명: "꼬마차", 선수번호: 1102, 회원: true, 결과: "최종우승" }] },
      { venueId: "qa", endedAtISO: "2026-04-01T10:00:00Z", rows: [{ 선수명: "합칠닉", 선수번호: 1101, 회원: true, 결과: "결승진출" }, { 선수명: "등록", 선수번호: 9, 결과: "참가" }] }
    ], settings);
    const rows = Array.isArray(ranking) ? ranking : (ranking?.rows || ranking?.players || []);
    const result = { twins: twins.join(","), ok, merges: JSON.stringify(store.seasonSettings.merges || {}), link: store.seasonSettings.links?.qa__9, gone: !store.members[1102], team: store.members[1101]?.team || "", people: rows.length, events: rows[0]?.events, key: rows[0]?.key };
    delete store.members[1101]; delete store.memberPrivate[1101]; delete memberCacheV331[1101]; delete memberCacheV331[1102]; delete memberRealNamesV331[1101]; delete memberRealNamesV331[1102];
    store.seasonSettings = keepSettings;
    return result;
  });
  // v431: a removed number that has a child moves the child under the kept number and its login.
  const mergeKids = await page.evaluate(async () => {
    const store = window.__qaFirebaseStore;
    const keepSettings = store.seasonSettings;
    store.seasonSettings = { points: { champion: 10, runnerUp: 7, third: 5, finalist: 3, participant: 1 }, updatedAt: 1 };
    store.members[1201] = { nickname: "남길부모", ownerUid: "u1201" };
    store.members[1202] = { nickname: "없앨부모", ownerUid: "u1202", children: { 1203: true } };
    store.members[1203] = { nickname: "아이", ownerUid: "u1202", parentNo: "1202", relation: "자녀" };
    store.memberAccounts = store.memberAccounts || {};
    store.memberAccounts.u1201 = { primaryNo: 1201, nos: { 1201: true } };
    store.memberAccounts.u1202 = { primaryNo: 1202, nos: { 1202: true, 1203: true } };
    [1201, 1202, 1203].forEach(no => { memberCacheV331[no] = JSON.parse(JSON.stringify(store.members[no])); });
    let error = "";
    let ok = false;
    try { ok = await mergeMembersV387(1202, 1201, { skipConfirm: true }); } catch (e) { error = e.message; }
    const child = store.members[1203] || {};
    const result = { ok, error, gone: !store.members[1202], parentNo: child.parentNo, owner: child.ownerUid, kids: Object.keys(store.members[1201]?.children || {}).join(","), keepNos: Object.keys(store.memberAccounts.u1201?.nos || {}).join(","), dropNos: Object.keys(store.memberAccounts.u1202?.nos || {}).join(",") };
    [1201, 1202, 1203].forEach(no => { delete store.members[no]; delete memberCacheV331[no]; });
    delete store.memberAccounts.u1201; delete store.memberAccounts.u1202;
    store.seasonSettings = keepSettings;
    return result;
  });
  if (!mergeKids.ok || !mergeKids.gone || mergeKids.parentNo !== "1201" || mergeKids.owner !== "u1201" || mergeKids.kids !== "1203" || mergeKids.keepNos !== "1201,1203" || mergeKids.dropNos !== "1202") failures.push(`v431 merge moves children ${JSON.stringify(mergeKids)}`);
  if (merge.twins !== "1101" || !merge.ok || merge.merges !== '{"1102":1101}' || merge.link !== 1101 || !merge.gone || merge.team !== "합칠팀" || merge.people !== 1 || merge.events !== 2) failures.push(`v387 member merge ${JSON.stringify(merge)}`);
  if (link.stored !== 1003 || link.linkedNo !== 1003 || link.key !== "member#1003" || link.people !== 1 || link.first?.events !== 2 || !link.afterUnlink || !link.hidden || !link.shownAgain) failures.push(`v384 roster member link ${JSON.stringify(link)}`);
  if (!/등록 선수/.test(tabs.on) || tabs.rosterCards !== 1 || !/가입 회원\s*0/.test(tabs.memberTab) || !tabs.joined || !tabs.allHas || tabs.lightning !== 1 || tabs.overflow) failures.push(`v383 member tabs ${JSON.stringify(tabs)}`);
  if (process.env.MINI4WD_QA_SHOT_DIR) await page.screenshot({ path: path.join(process.env.MINI4WD_QA_SHOT_DIR, `v382-members-${viewport.width}.png`), fullPage: false });
  await page.evaluate(() => { dbSearchText = ""; renderDbPage(); });
  // v398: 종목 pick on quick setup, name guess, and admin class fix on a saved record.
  const classFix = await page.evaluate(async () => {
    const keepTournament = JSON.parse(JSON.stringify(state.tournament));
    const keepRecords = window.__dashboardRecords;
    const guesses = ["261213 비맥스 상패전", "스톡 1차", "OPEN 2", "연습"].map(guessRaceClassV398).join("|");
    state.tournament.status = "draft";
    state.tournament.raceClass = "오픈";
    setTournamentField("name", "261213 비맥스 상패전");
    const auto = state.tournament.raceClass;
    setTournamentField("name", "261213 스톡 상패전");
    const autoAgain = state.tournament.raceClass;
    const pick = renderRaceClassPickV398();
    const keepRenderOperator = window.renderOperator;
    window.renderOperator = () => {};
    setRaceClassV398("오픈");
    window.renderOperator = keepRenderOperator;
    setTournamentField("name", "비맥스 연습");
    const afterManual = state.tournament.raceClass;
    const store = window.__qaFirebaseStore;
    store.publicHistory = store.publicHistory || {};
    store.publicHistory["qa-class-v398"] = { id: "qa-class-v398", tournamentName: "비맥스", raceClass: "오픈", rows: [] };
    window.__dashboardRecords = [{ id: "qa-class-v398", tournamentName: "비맥스", raceClass: "오픈", venueId: "", rows: [] }];
    const row = renderDashboardResultRowV345(window.__dashboardRecords[0]);
    const keepRerender = window.rerenderDashboardKeepOpenV345;
    window.rerenderDashboardKeepOpenV345 = () => {};
    const saved = await setRecordClassV398("qa-class-v398", "", "어드&비맥스");
    window.rerenderDashboardKeepOpenV345 = keepRerender;
    const stored = store.publicHistory["qa-class-v398"].raceClass;
    delete store.publicHistory["qa-class-v398"];
    window.__dashboardRecords = keepRecords;
    state.tournament = keepTournament;
    return { guesses, auto, autoAgain, buttons: (pick.match(/setRaceClassV398\(/g) || []).length, afterManual, rowButtons: (row.match(/set-dashboard-record-class/g) || []).length, saved, stored };
  });
  if (process.env.MINI4WD_QA_SHOT_DIR) {
    await page.evaluate(() => {
      const holder = document.createElement("div");
      holder.id = "qaClassV398";
      holder.style.cssText = "position:fixed;left:0;top:0;right:0;z-index:99999;background:#fff;padding:12px";
      const keep = state.tournament.raceClass;
      state.tournament.raceClass = "어드&비맥스";
      holder.innerHTML = `<div class="op-quick-step-v314">${renderRaceClassPickV398()}${renderTrophyToggleV345()}</div><div style="height:12px"></div>${renderDashboardResultRowV345({ id: "qa-shot", tournamentName: "261213 비맥스 상패전", raceClass: "오픈", trophy: true, venueName: "아테네월드", rows: [] }).replace("<details", "<details open")}`;
      state.tournament.raceClass = keep;
      document.getElementById("app").appendChild(holder);
    });
    await page.locator("#qaClassV398").screenshot({ path: path.join(process.env.MINI4WD_QA_SHOT_DIR, `v398-class-${viewport.width}.png`) });
    await page.evaluate(() => document.getElementById("qaClassV398")?.remove());
  }
  if (classFix.guesses !== "어드&비맥스|스톡|오픈|" || classFix.auto !== "어드&비맥스" || classFix.autoAgain !== "스톡" || classFix.buttons !== 4 || classFix.afterManual !== "오픈" || classFix.rowButtons !== 4 || !classFix.saved || classFix.stored !== "어드&비맥스") failures.push(`v398 class fix ${JSON.stringify(classFix)}`);
  // v368: admins open a "회원 추가" form from the member card.
  const addForm = await page.evaluate(() => {
    const button = document.querySelector("#memberCardV331 button[onclick^='openAddMemberV368']");
    if (button) button.click();
    const box = document.getElementById("addMemberV368");
    return { button: !!button, fields: box ? ["realName", "nickname", "team", "pin"].filter(name => box.querySelector(`[name=${name}]`)).length : 0 };
  });
  if (!addForm.button || addForm.fields !== 4) failures.push(`v368 add member form ${JSON.stringify(addForm)}`);
  if (process.env.MINI4WD_QA_SHOT_DIR) await page.screenshot({ path: path.join(process.env.MINI4WD_QA_SHOT_DIR, `v368-add-member-${viewport.width}.png`), fullPage: false });
  await page.evaluate(() => document.querySelector("#addMemberV368 [data-close]")?.click());
  if (await page.evaluate(() => !!document.getElementById("addMemberV368"))) failures.push("v368 add member form did not close");
  await page.evaluate(() => resetMemberPinV331(1001));
  await page.waitForTimeout(100);
  const resets = await page.evaluate(() => Object.keys(window.__qaFirebaseStore.memberResets || {}).sort().join(","));
  if (resets !== "1001,1002") failures.push(`v331 reset codes for ${resets}`);
  await page.evaluate(() => deleteMemberV331(1001));
  await page.evaluate(() => deleteMemberV331(1002));
  await page.waitForTimeout(100);
  const left = await page.evaluate(() => [Object.keys(window.__qaFirebaseStore.members).sort().join(","), Object.keys(window.__qaFirebaseStore.members[1001].children || {}).length].join("|"));
  if (left !== "1001,1003|0") failures.push(`v331 member delete left ${left}`);
  return { logic, card, teamEdit, resets, left };
}

async function runViewport(browser, meta, viewport) {
  const failures = [];
  const logs = [];
  const page = await browser.newPage({ viewport });
  await installNetworkStubs(page);
  page.on("console", msg => { if (msg.type() === "error") failures.push(`console error: ${msg.text()}`); });
  page.on("pageerror", error => failures.push(`pageerror: ${error.message}`));
  page.on("dialog", dialog => dialog.accept());
  logs.push({ step: "admin-accounts", info: await inspectAdminRoute(page, meta, "#view=admin", "admin-accounts", failures) });
  logs.push({ step: "account-delete", info: await inspectAccountDeleteV327(page, failures) });
  logs.push({ step: "admin-matches", info: await inspectAdminRoute(page, meta, "#view=admin-matches", "admin-matches", failures) });
  logs.push({ step: "delegated-xss-actions", info: await inspectDelegatedXssActions(page, failures) });
  await page.evaluate(() => renderDbPage());
  const draft = page.locator("#dbNickname");
  await draft.fill("작성 중");
  const rosterSearch = page.getByRole("textbox", { name: "선수 명단 검색" });
  await rosterSearch.pressSequentially("race");
  if (await rosterSearch.inputValue() !== "race" || await draft.inputValue() !== "작성 중") failures.push("roster filtering lost input focus or registration draft");
  logs.push({ step: "player-numbers-v329", info: await inspectPlayerNumbersV329(page, failures, viewport) });
  logs.push({ step: "members-v331", info: await inspectMembersV331(page, failures, viewport) });
  if (process.env.MINI4WD_QA_SHOT_DIR) {
    await page.evaluate(() => {
      seasonLinksV405 = { links: { "athens-world__19": 1003 }, merges: {} };
      window.__dashboardRecords = [{ id: "qa-podium-shot", tournamentName: "261211 스톡상패전", venueId: "athens-world", venueName: "아테네월드", raceClass: "스톡", createdAt: new Date().toISOString(), rows: [
        { 선수명: "번개", 선수번호: 1001, 회원: true, 결과: "최종우승" }, { 선수명: "야멍", 선수번호: 19, 결과: "준우승" }, { 선수명: "대노", 선수번호: 7, 결과: "3위" }] }];
      renderDashboardWithRecords(window.__dashboardRecords);
      document.querySelector(".dr-row-v345")?.setAttribute("open", "");
      document.querySelector(".dr-podium-link-v405")?.scrollIntoView({ block: "center" });
    });
    await page.screenshot({ path: path.join(process.env.MINI4WD_QA_SHOT_DIR, `v405-podium-${viewport.width}.png`), fullPage: false });
  }
  await page.evaluate(() => {
    window.__dashboardRecords = [{ id: "qa-search", tournamentName: "race", venueName: "QA", raceClass: "오픈", rows: [] }];
    renderDashboardWithRecords(window.__dashboardRecords);
  });
  const recordSearch = page.getByPlaceholder("대회명/경기장/클래스");
  await recordSearch.pressSequentially("rae");
  await recordSearch.press("ArrowLeft");
  await recordSearch.press("c");
  const stats = page.locator(".dashboard-page-v132 .dashboard-titlebar-v132 .unified-header-stat-v173 strong").first();
  if (await recordSearch.inputValue() !== "race" || await stats.textContent() !== "1건") failures.push("dashboard search lost the caret or the matching record");
  await recordSearch.fill("검색 결과 없음");
  if (await stats.textContent() !== "0건" || await page.locator(".dashboard-class-summary-v146").count() !== 1) failures.push("dashboard retained stale search results");
  if (await page.locator(".dashboard-empty-v353").count() !== 1 || !(await page.locator(".dashboard-empty-v353").textContent()).includes("고른 조건에 맞는 기록이 없어요")) failures.push("v353 dashboard filtered-empty notice missing");
  if (await page.locator(".dashboard-account-strip-v207 button").count() !== 4 || await page.getByRole("button", { name: "새로고침" }).count() || await page.getByRole("button", { name: "전체 경기장" }).count()) failures.push("v353 dashboard menu must be one row of 뒤로/홈/시즌 랭킹/관리자");
  await page.evaluate(() => { window.__dashboardRecords = []; renderDashboardWithRecords([]); });
  if (!(await page.locator(".dashboard-empty-v353").textContent()).includes("아직 저장된 대회 기록이 없어요") || await page.locator(".dashboard-results-v345").count()) failures.push("v353 dashboard no-records notice missing");
  await page.evaluate(() => {
    renderLoginPage();
    window.__qaLoginSubmits = 0;
    document.querySelector(".auth-card").addEventListener("submit", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.__qaLoginSubmits += 1;
    }, true);
  });
  await page.getByLabel("이메일", { exact: true }).fill("qa@example.test");
  await page.getByLabel("비밀번호", { exact: true }).press("Enter");
  if (await page.evaluate(() => window.__qaLoginSubmits) !== 1) failures.push("keyboard login did not submit once");
  await page.close();
  return { viewport, ok: failures.length === 0, failures, logs };
}

async function main() {
  const meta = readBuildMeta();
  const server = await startServer();
  const executablePath = browserPath();
  if (!executablePath) throw new Error("No Chrome or Edge executable was found. Set MINI4WD_BROWSER_PATH.");
  const browser = await playwright.chromium.launch({ headless: true, executablePath });
  const viewports = [
    { width: 1365, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 720 }
  ];
  const results = [];
  for (const viewport of viewports) results.push(await runViewport(browser, meta, viewport));
  await browser.close();
  await new Promise(resolve => server.close(resolve));
  const failed = results.filter(result => !result.ok);
  console.log(JSON.stringify({ version: meta.version, label: meta.label, checked: results.length, failed: failed.length, results }, null, 2));
  if (failed.length) process.exit(1);
}

main().catch(error => {
  console.error(error.stack || error.message || String(error));
  process.exit(1);
});
