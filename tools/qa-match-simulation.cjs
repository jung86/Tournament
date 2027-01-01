const fs = require("fs");
const http = require("http");
const path = require("path");
const vm = require("vm");

let playwright;
try {
  playwright = require("playwright");
} catch (error) {
  console.error("Playwright is required for full match simulation QA.");
  console.error("Install it locally or run with NODE_PATH pointing at a Playwright node_modules directory.");
  console.error(error.message);
  process.exit(2);
}

const root = path.resolve(__dirname, "..");
const port = Number(process.env.MINI4WD_QA_MATCH_PORT || 4179);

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
  const store = {
    userProfiles: {
      "qa-uid": {
        uid: "qa-uid",
        email: "qa-venue@example.com",
        role: "admin",
        venueId: "qa-venue",
        venueName: "QA Venue",
        approved: true,
        permissions: { operate: true, dashboard: true }
      }
    },
    publicVenues: {
      "qa-venue": { venueId: "qa-venue", venueName: "QA Venue", approved: true, updatedAt: Date.now() }
    },
    publicVenueDirectory: {
      "qa-venue": { venueId: "qa-venue", venueName: "QA Venue", approved: true, updatedAt: Date.now() }
    },
    publicLive: {},
    publicHistory: {},
    activeTournaments: {},
    operationLocks: {},
    tournaments: {},
    privateResultLogs: {},
    actionLogs: {}
  };
  const listeners = [];
  function split(path) { return String(path || "").split("/").filter(Boolean); }
  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function joinPath(base, child) { return [base, child].filter(Boolean).join("/"); }
  function pathsIntersect(a, b) {
    const left = split(a).join("/");
    const right = split(b).join("/");
    if (!left || !right) return true;
    return left === right || left.startsWith(right + "/") || right.startsWith(left + "/");
  }
  function notifyFirebaseListeners(path) {
    const changedPath = split(path).join("/");
    listeners.slice().forEach(item => {
      if (!pathsIntersect(item.path, changedPath)) return;
      setTimeout(() => item.cb(snapshot(getAt(item.path))), 0);
    });
  }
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
      set(value) { setAt(this.path, value); notifyFirebaseListeners(this.path); return Promise.resolve(); },
      update(value) {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          Object.entries(value).forEach(([key, nextValue]) => {
            const targetPath = joinPath(this.path, key);
            setAt(targetPath, nextValue);
            notifyFirebaseListeners(targetPath);
          });
        } else {
          mergeAt(this.path, value);
          notifyFirebaseListeners(this.path);
        }
        return Promise.resolve();
      },
      remove() { setAt(this.path, null); notifyFirebaseListeners(this.path); return Promise.resolve(); },
      once(_event, cb) { const snap = snapshot(getAt(this.path)); if (cb) setTimeout(() => cb(snap), 0); return Promise.resolve(snap); },
      on(_event, cb) {
        listeners.push({ path: this.path, cb });
        setTimeout(() => cb(snapshot(getAt(this.path))), 0);
        return cb;
      },
      off(_event, cb) {
        for (let index = listeners.length - 1; index >= 0; index -= 1) {
          if (listeners[index].path === this.path && (!cb || listeners[index].cb === cb)) listeners.splice(index, 1);
        }
      },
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
        notifyFirebaseListeners(this.path);
        return Promise.resolve({ committed: true, snapshot: snapshot(next) });
      }
    };
    return api;
  }
  const fakeUser = { uid: "qa-uid", email: "qa-venue@example.com" };
  window.__qaFirebaseStore = store;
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

async function runViewport(browser, viewport) {
  const page = await browser.newPage({ viewport });
  const failures = [];
  await installNetworkStubs(page);
  page.on("console", msg => {
    if (msg.type() === "error") failures.push(`console error: ${msg.text()}`);
  });
  page.on("pageerror", error => failures.push(`pageerror: ${error.message}`));
  page.on("dialog", dialog => dialog.accept());
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: "domcontentloaded", timeout: 25000 });
  await page.waitForFunction(() => document.documentElement.getAttribute("data-ui-surface") === "operator", null, { timeout: 10000 });

  const result = await page.evaluate(async () => {
    const summaries = [];
    const alerts = [];
    const algorithmChecks = {};
    const originalAlert = window.alert;
    const originalConfirm = window.confirm;
    window.alert = message => alerts.push(String(message || ""));
    window.confirm = () => true;

    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const assert = (condition, message) => {
      if (!condition) throw new Error(message);
    };
    const actualSlots = group => (group.slots || []).filter(player => player && !player.isEmptyLane);
    const lastStage = roundIndex => {
      const round = state.qualifierRounds[roundIndex];
      return round?.stages?.[round.stages.length - 1] || null;
    };
    const tournamentId = () => getCurrentTournamentId();
    const liveRecord = () => window.__qaFirebaseStore?.publicLive?.[tournamentId()] || null;
    const historyCount = () => Object.keys(window.__qaFirebaseStore?.publicHistory || {}).length;
    const latestHistoryRecord = () => {
      const values = Object.values(window.__qaFirebaseStore?.publicHistory || {});
      return values[values.length - 1] || null;
    };
    const reset = async (mode, laneCount, playerCount, settings = {}) => {
      state = makeInitialState(laneCount);
      activeRoundIndex = 0;
      state.settings.matchMode = mode;
      state.settings.laneCount = laneCount;
      state.settings.excludeFinalists = settings.excludeFinalists ?? mode !== "crow";
      state.settings.forcedGroupCount = settings.forcedGroupCount ?? "";
      state.settings.nextGroupSize = settings.nextGroupSize ?? "";
      state.settings.avoidance = settings.avoidance ?? state.settings.avoidance;
      state.settings.sameLanePrevention = settings.sameLanePrevention ?? state.settings.sameLanePrevention;
      state.tournament.name = `QA ${mode} full match`;
      state.tournament.venue = "QA Venue";
      state.tournament.raceClass = "QA";
      state.tournament.id = `qa-${mode}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      state.tournament.recordId = state.tournament.id;
      state.inputText = Array.from({ length: playerCount }, (_, index) => `QA${mode}${index + 1}/T${(index % 3) + 1}`).join("\n");
      if (settings.ggpSeeds) {
        const player = parseParticipants()[0];
        state.tournament.ggpSeeds = Array.from({ length: 9 }, (_, index) => ({ name: player.name, team: player.team, group: index % 5 + 1, lane: Math.floor(index / 5) + 1 }));
      }
      state.qualifierRounds = makeQualifierRounds(laneCount, mode);
      state.finalRace = null;
      state.tournament.status = "draft";
      firebaseTournamentId = buildAutoTournamentId();
      safeSetItem("mini4wdTournamentId", firebaseTournamentId);
      localStorage.removeItem("mini4wdActiveLiveId");
      localStorage.removeItem("mini4wdActiveLiveSignature");
      renderOperator();
      const started = await startTournamentAsync();
      assert(
        started !== false && state.tournament.status === "running",
        `${mode} tournament did not start through the guarded v278 flow ${JSON.stringify({
          started,
          status: state.tournament.status,
          liveId: state.tournament.liveId || "",
          active: window.__qaFirebaseStore?.activeTournaments || {},
          leases: window.__qaFirebaseStore?.operationLocks?.leases || {},
          recentAlerts: alerts.slice(-4)
        })}`
      );
      await wait(80);
    };
    const ensureLease = async reason => {
      if (typeof claimOperationLeaseV178 === "function") await claimOperationLeaseV178(reason, true);
      await wait(40);
    };
    const selectFirstInEachGroup = async (roundIndex, stageIndex = null) => {
      const stage = stageIndex == null ? lastStage(roundIndex) : state.qualifierRounds[roundIndex].stages[stageIndex];
      const orderedIds = [];
      [...stage.groups].reverse().forEach(group => {
        const first = actualSlots(group)[0];
        if (first && !(group.advanceIds || []).includes(first.id)) toggleAdvance(roundIndex, state.qualifierRounds[roundIndex].stages.indexOf(stage), group.id, first.id);
        if (first) orderedIds.push(first.id);
      });
      await wait(80);
      return orderedIds;
    };
    // Compare the actual draw to the published stage, including every opponent and lane.
    const advanceAndCheckDraw = (roundIndex, priority) => {
      let originalGroups;
      const previousStage = lastStage(roundIndex);
      const draw = generateStage;
      try {
        generateStage = (...args) => {
          const stage = draw(...args);
          originalGroups = JSON.parse(JSON.stringify(stage.groups));
          return stage;
        };
        createNextStage(roundIndex);
      } finally { generateStage = draw; }
      assert(originalGroups, "next stage was not drawn");
      const earliest = group => Math.min(priority.length, ...actualSlots(group)
        .map(p => priority.indexOf(p.id)).filter(i => i >= 0));
      const expected = originalGroups.sort((a,b) => earliest(a) - earliest(b));
      // v308 rest rule: whoever raced the previous stage's last heat may not open the new stage.
      const lastHeatIds = new Set(actualSlots([...previousStage.groups].filter(g => actualSlots(g).length).at(-1) || { slots: [] }).map(p => String(p.id)));
      const rests = group => actualSlots(group).some(p => lastHeatIds.has(String(p.id)));
      if (expected.length > 1 && rests(expected[0])) {
        const free = expected.findIndex(group => !rests(group));
        if (free > 0) expected.unshift(...expected.splice(free, 1));
      }
      assert(expected.length < 2 || !rests(lastStage(roundIndex).groups[0]) || expected.every(rests), "last-heat racers opened the next stage");
      const contents = groups => JSON.stringify(groups.map(g => [g.id, g.slots]));
      const result = lastStage(roundIndex);
      assert(contents(result.groups) === contents(expected), `${state.settings.matchMode} changed drawn opponents, lanes or advancement order`);
      const liveStage = makePublicStatePayload(exportState()).qualifierRounds[roundIndex].stages.at(-1);
      assert(JSON.stringify(liveStage.groups.map(g => g.id)) === JSON.stringify(expected.map(g => g.id)), "LIVE heat order diverged");
    };
    const selectFirstNInFinalStage = async (roundIndex, count) => {
      const stage = lastStage(roundIndex);
      let selected = 0;
      stage.groups.forEach(group => {
        actualSlots(group).forEach(player => {
          if (selected >= count) return;
          if (!(group.advanceIds || []).includes(player.id)) {
            toggleAdvance(roundIndex, state.qualifierRounds[roundIndex].stages.indexOf(stage), group.id, player.id);
            selected += 1;
          }
        });
      });
      await wait(80);
      assert(selected === count, `round ${roundIndex} selected ${selected}/${count}`);
    };
    const runNormalRound = async roundIndex => {
      startQualifierRound(roundIndex);
      await ensureLease(`qa-round-${roundIndex}`);
      assert(lastStage(roundIndex), `round ${roundIndex} did not start`);
      let guard = 0;
      while (guard++ < 8) {
        const stage = lastStage(roundIndex);
        if (isConfirmableRoundFinalStageV228(stage)) {
          await selectFirstNInFinalStage(roundIndex, 1);
          confirmRoundFinalist(roundIndex);
          await wait(180);
          assert(state.qualifierRounds[roundIndex].finalist, `round ${roundIndex} finalist missing`);
          // v347: moving on to the next round must also keep the last heat's racers out of its 1조.
          const nextRound = state.qualifierRounds[roundIndex + 1];
          if (nextRound && !nextRound.finalist && activateNextRoundAfterFinalist(roundIndex, true)) {
            const restIds = new Set(actualSlots(stage.groups.filter(g => actualSlots(g).length).at(-1)).map(p => String(p.id)));
            const nextGroups = nextRound.stages[0]?.groups || [];
            const rests = group => actualSlots(group).some(p => restIds.has(String(p.id)));
            assert(nextGroups.length < 2 || nextGroups.every(rests) || !rests(nextGroups[0]), `round ${roundIndex + 1} 1조 has racers from round ${roundIndex}'s last heat`);
            assert(nextGroups.every((g, i) => g.name === `${i + 1}조`), "next round heats were not renumbered");
          }
          return;
        }
        const order = await selectFirstInEachGroup(roundIndex);
        advanceAndCheckDraw(roundIndex, order);
        await wait(160);
      }
      throw new Error(`round ${roundIndex} did not finish`);
    };
    const finishStandardFinal = async expectedHistoryBefore => {
      createFinalRace();
      await wait(180);
      assert(state.finalRace, "final race missing");
      const groups = getFinalGroups();
      const group = groups[0];
      const winner = actualSlots(group)[0];
      assert(winner, "final winner candidate missing");
      // v352: the final also has 재경기 — it clears the pick and counts the rerun.
      toggleFinalWinner(actualSlots(group).at(-1).id, group.id);
      await wait(60);
      assert(document.querySelector(".group-rerun-v352 button"), "final rerun button not rendered");
      assert(rerunGroupV352(-1, 0, group.id, { skipConfirm: true }) === true, "final rerun refused");
      assert(!(group.advanceIds || []).length && group.rerunCount === 1, "final rerun did not clear the pick");
      toggleFinalWinner(winner.id, group.id);
      await wait(120);
      // v310: 2nd and 3rd place are recorded separately and score distinct season points.
      const others = actualSlots(group).filter(player => player.id !== winner.id);
      if (others[0]) setFinalPlaceV310(group.id, others[0].id, 2);
      if (others[1]) setFinalPlaceV310(group.id, others[1].id, 3);
      await wait(80);
      assert(isTournamentFinalResultReady(), "final result not ready");
      finishTournament();
      await wait(900);
      assert(historyCount() > expectedHistoryBefore, "public history did not save");
      const record = latestHistoryRecord();
      const finalResults = (record?.rows || []).filter(row => ["최종우승", "준우승", "3위"].includes(row.결과)).map(row => row.결과).sort().join(",");
      const expectedResults = ["최종우승", others[0] ? "준우승" : "", others[1] ? "3위" : ""].filter(Boolean).sort().join(",");
      assert(finalResults === expectedResults, `final 2nd/3rd not recorded: ${finalResults}`);
      if (others[1]) {
        const ranking = computeSeasonRankingV306([record], normalizeSeasonSettingsV306(null));
        const pts = ranking.map(item => item.points).slice(0, 3).join(",");
        assert(pts === "10,7,5", `season points for 1st-3rd should be 10,7,5: ${pts}`);
      }
      return {
        winner: winner.name,
        statusAfterFinish: state.tournament.status,
        historySaved: true,
        recordRows: Array.isArray(record?.rows) ? record.rows.length : 0,
        recordWinnerCount: Array.isArray(record?.winners) ? record.winners.length : 0
      };
    };
    const summarize = async (mode, extra = {}) => {
      await wait(900);
      const live = liveRecord();
      summaries.push({
        mode,
        status: state.tournament.status,
        activeRoundIndex,
        finalistCount: (state.qualifierRounds || []).filter(round => round.finalist).length,
        roundStageCounts: (state.qualifierRounds || []).map(round => round.stages.length),
        finalRaceType: state.finalRace?.type || "standard",
        publicLiveStatus: live?.state?.tournament?.status || live?.status || "",
        publicLiveRound: live?.state?.broadcast?.roundIndex ?? null,
        historyCount: historyCount(),
        rows: getStageResultRows().length,
        alerts: alerts.slice(),
        ...extra
      });
    };

    try {
      const modes = ["basic", "points3", "points5Tree", "revival", "crow"];

      state = makeInitialState(5);
      state.settings.laneCount = 5;
      state.settings.forcedGroupCount = "4";
      state.inputText = Array.from({ length: 5 }, (_, index) => `QAforced${index + 1}/T${index + 1}`).join("\n");
      renderOperator();
      const forcedValidationInput = document.querySelector(".forced-group-count-input-v265");
      if (forcedValidationInput) forcedValidationInput.value = "4";
      state.settings.forcedGroupCount = "4";
      const forcedGroupError = validateStart(parseParticipants(), "예선");
      assert(/최대 2조/.test(forcedGroupError), `forced grouping allowed singleton groups: ${forcedGroupError}`);

      const planningCases = [];
      for (const laneCount of [3, 5]) {
        for (let targetSize = 2; targetSize <= laneCount; targetSize += 1) {
          state = makeInitialState(laneCount);
          state.settings.laneCount = laneCount;
          state.settings.nextGroupSize = targetSize;
          state.settings.forcedGroupCount = "";
          const forcedInput = document.querySelector(".forced-group-count-input-v265");
          if (forcedInput) forcedInput.value = "";
          for (let playerCount = 2; playerCount <= 30; playerCount += 1) {
            const players = Array.from({ length: playerCount }, (_, index) => ({ id: `plan-${laneCount}-${targetSize}-${index}`, name: `P${index}`, team: "" }));
            const plan = makeStagePlan(playerCount, laneCount);
            const stage = generateStage(players, 1, 1, plan[0]);
            const actualGroups = stage.groups.filter(group => actualSlots(group).length > 0);
            const isFinalName = plan[0] === "라운드 결승";
            assert(isFinalName === (actualGroups.length === 1), `stage plan/group mismatch lanes=${laneCount} target=${targetSize} players=${playerCount} plan=${plan[0]} groups=${actualGroups.length}`);
            assert(actualGroups.every(group => actualSlots(group).length >= 2 && actualSlots(group).length <= laneCount), `invalid group size lanes=${laneCount} target=${targetSize} players=${playerCount}`);
            planningCases.push(`${laneCount}/${targetSize}/${playerCount}`);
          }
        }
      }

      state = makeInitialState(5);
      activeRoundIndex = 0;
      state.settings.matchMode = "basic";
      state.settings.laneCount = 5;
      state.settings.nextGroupSize = 2;
      state.settings.forcedGroupCount = "";
      state.inputText = Array.from({ length: 4 }, (_, index) => `QAboundary${index + 1}/T${index + 1}`).join("\n");
      state.qualifierRounds = makeQualifierRounds(5, "basic");
      const boundaryRound = state.qualifierRounds[0];
      boundaryRound.stagePlan = makeStagePlan(4, 5);
      boundaryRound.stages = [generateStage(parseParticipants(), boundaryRound.index, 1, boundaryRound.stagePlan[0])];
      renderOperator();
      const boundaryStage = lastStage(0);
      assert(boundaryStage.name === "준결승", `4-player 2-person grouping was mislabeled ${boundaryStage.name}`);
      assert(boundaryStage.groups.length === 2, `4-player 2-person grouping created ${boundaryStage.groups.length} groups`);
      const firstBoundaryGroup = boundaryStage.groups[0];
      const secondBoundaryGroup = boundaryStage.groups[1];
      const firstBoundaryPlayers = actualSlots(firstBoundaryGroup);
      const secondBoundaryPlayers = actualSlots(secondBoundaryGroup);
      firstBoundaryPlayers.forEach(player => toggleAdvance(0, 0, firstBoundaryGroup.id, player.id));
      const boundaryStageCount = boundaryRound.stages.length;
      createNextStage(0);
      await wait(120);
      const incompleteMessage = document.getElementById("error")?.textContent || "";
      assert(boundaryRound.stages.length === boundaryStageCount, "incomplete groups advanced and dropped racers");
      assert(incompleteMessage.includes(secondBoundaryGroup.name), `missing-group error did not identify ${secondBoundaryGroup.name}: ${incompleteMessage}`);
      toggleAdvance(0, 0, firstBoundaryGroup.id, firstBoundaryPlayers[1].id);
      toggleAdvance(0, 0, secondBoundaryGroup.id, secondBoundaryPlayers[0].id);
      // Removing and reselecting a result gives it a new place in the queue.
      toggleAdvance(0, 0, firstBoundaryGroup.id, firstBoundaryPlayers[0].id);
      toggleAdvance(0, 0, firstBoundaryGroup.id, firstBoundaryPlayers[0].id);
      const entryIds = [secondBoundaryPlayers[0].id, firstBoundaryPlayers[0].id];
      const restored = normalizeImportedState(JSON.parse(JSON.stringify(exportState())));
      assert(JSON.stringify(restored.qualifierRounds[0].stages[0].resultEntryIds) === JSON.stringify(entryIds), "advance order lost on restore or reselection");
      const published = makePublicStatePayload(restored);
      const aliases = new Map(restored.tournament.publicParticipantAliases.map(a => [a.privateId, a.publicId]));
      assert(JSON.stringify(published.qualifierRounds[0].stages[0].resultEntryIds) === JSON.stringify(entryIds.map(id => aliases.get(id))), "LIVE must use public aliases for result order");
      const expectedBoundaryIds = new Set([String(firstBoundaryPlayers[0].id), String(secondBoundaryPlayers[0].id)]);
      createNextStage(0);
      await wait(160);
      const boundaryFinal = lastStage(0);
      const actualBoundaryIds = new Set(actualSlots(boundaryFinal.groups[0]).map(player => String(player.id)));
      assert(boundaryFinal.name === "라운드 결승" && boundaryFinal.groups.length === 1, `boundary finalists were not consolidated into one final: ${boundaryFinal.name}/${boundaryFinal.groups.length}`);
      assert(expectedBoundaryIds.size === actualBoundaryIds.size && [...expectedBoundaryIds].every(id => actualBoundaryIds.has(id)), "selected qualifiers changed while creating the next bracket");
      algorithmChecks.planningCases = planningCases.length;
      algorithmChecks.incompleteGroupBlocked = true;
      algorithmChecks.customGroupFinal = `${boundaryStage.groups.length}->${boundaryFinal.groups.length}`;
      algorithmChecks.forcedSingletonBlocked = true;

      await reset("basic", 3, 21);
      let historyBefore = historyCount();
      for (const index of [0, 1, 2]) await runNormalRound(index);
      const basicFinal = await finishStandardFinal(historyBefore);
      await summarize("basic", basicFinal);

      await reset("points3", 3, 9);
      historyBefore = historyCount();
      startQualifierRound(0);
      await ensureLease("qa-points3");
      // v460: the start remote alone times the current heat.
      state.settings.timing = { enabled: true, laps: 3, laneOrder: "1>2>3", coSeconds: 15, deviceId: "qa-remote" };
      renderOperator();
      await wait(60);
      {
        const stage = () => lastStage(0);
        const untouched = JSON.stringify(stage());
        const armedName = () => stage().groups.find(item => String(item.id) === timingArmedV312?.groupId)?.name || "";
        const button = index => document.querySelector(`.timing-panel-v312[data-group="${stage().groups[index].id}"] button[onclick^="armTimingV312"]`);
        const path = timingRefPathV312();
        let seq = 0;
        // ago = how long before now the board saw it; the board clock started 1,000,000 ms before now.
        const zero = firebaseServerNowV279() - 1000000;
        const feed = async list => {
          for (const [lane, ago] of list) {
            const at = firebaseServerNowV279() - ago;
            await initFirebase().ref(`${path}/events/e${String(seq).padStart(3, "0")}`).set({ lane, ms: Math.round(at - zero), seq: seq++, at: Math.round(at) });
          }
          await wait(40);
        };
        const clear = async () => { cancelTimingV312(); await initFirebase().ref(`${path}/events`).remove(); await wait(40); };
        const score = index => { const group = stage().groups[index]; actualSlots(group).forEach((player, i) => setPointScore(0, 0, group.id, player.id, 3 - i)); };

        assert(document.querySelector(`.timing-panel-v312[data-group="${stage().groups[0].id}"]`).textContent.includes("출발 리모컨"), "the heat the remote will start is not marked");
        await feed([[2, 9000], [0, 60000]]);
        assert(!timingArmedV312, "an old press or a beam started the timing");
        await feed([[0, 1300], [0, 900], [0, 500]]);
        assert(armedName() === "1조", `the remote did not start heat 1: ${armedName()}`);
        const startOf = () => Math.round(getArmedTimingResultV312().startMs + zero);
        assert(Math.abs(firebaseServerNowV279() - startOf() - 1300) < 1000, "a held button must count from its first signal");
        assert(getArmedTimingResultV312().startedByButton, "the press is not the start time");
        cancelTimingV312();
        await feed([[1, 0]]);
        assert(!timingArmedV312, "a cancelled press started the timing again");

        await wait(1600);
        await feed([[0, 0]]);
        assert(armedName() === "1조", "a new press after 취소 did not start");
        const firstStart = startOf();
        timingEventsV312 = timingEventsV312.map(event => ({ ...event }));
        const base = timingEventsV312.slice();
        const at = (lane, later) => ({ key: `x${lane}-${later}`, lane, ms: firstStart - zero + later, at: firstStart + later, seq: 500 });
        timingEventsV312 = [...base, at(0, 4000)];
        assert(Math.abs(startOf() - firstStart - 4000) < 5, "a second press before the first lap did not restart the clock");
        timingEventsV312 = [...base, at(1, 3600), at(2, 14600), at(0, 17000)];
        assert(startOf() === firstStart, "a press after the first lap wiped the running heat");
        timingEventsV312 = base;

        // v461: cars let go long after the press are not out before anyone has finished a lap.
        const later = now => { const keep = timingArmedV312.armedAt; const shifted = base.map(event => ({ ...event, at: event.at - now })); timingArmedV312.armedAt = keep - now; return { shifted, back: () => { timingArmedV312.armedAt = keep; timingEventsV312 = base; } }; };
        const wait40 = later(40000);
        timingEventsV312 = wait40.shifted;
        assert(getArmedTimingResultV312().rows.every(row => !row.co), "cars were called out before the first lap");
        const slow = (lane, ms, key) => ({ key, lane, ms: firstStart - zero + ms, at: firstStart - 40000 + ms, seq: 600 });
        timingEventsV312 = [...wait40.shifted, slow(1, 22000, "s0"), slow(2, 33000, "s1")];
        assert(getArmedTimingResultV312().rows.filter(row => row.laps === 1).length === 1 && getArmedTimingResultV312().rows.every(row => !row.co), "a late first lap was not counted");
        // A loose wire firing every lane together is no pass.
        timingEventsV312 = [...wait40.shifted, slow(1, 20000, "w1"), slow(2, 20000, "w2"), slow(3, 20004, "w3")];
        assert(getArmedTimingResultV312().rows.every(row => row.laps === 0), "a loose-wire signal counted as laps");
        timingEventsV312 = [...wait40.shifted, slow(1, 3600, "d0"), slow(1, 4200, "d01"), slow(2, 15000, "d1"), slow(2, 15600, "d2"), slow(2, 16200, "d3")];
        assert(getArmedTimingResultV312().rows.reduce((sum, row) => sum + row.laps, 0) === 1 && !getArmedTimingResultV312().unmatched.length, "one car tripping a sensor twice counted twice");
        // v462: the real gate on 2027-01-01: a car's first hit, 3.6 s after the press, is in its own starting lane.
        const lapsByLane = () => JSON.stringify(getArmedTimingResultV312().rows.map(row => [row.startLane, row.laps]).sort());
        for (const lane of [1, 2, 3]) {
          timingEventsV312 = [...wait40.shifted, slow(lane, 3600, "c1")];
          assert(lapsByLane() === "[[1,0],[2,0],[3,0]]", `a start from lane ${lane} counted as a lap`);
          timingEventsV312 = [...wait40.shifted, slow(lane, 3600, "c1"), slow((lane % 3) + 1, 14600, "c2")];
          assert(lapsByLane() === JSON.stringify([1, 2, 3].map(item => [item, item === lane ? 1 : 0])), `lane ${lane}'s first lap went to another car ${lapsByLane()}`);
        }
        // One start crossing missed: every first lap still goes to the right car.
        timingEventsV312 = [...wait40.shifted, slow(1, 3600, "k1"), slow(3, 3900, "k3"), slow(2, 14600, "k4"), slow(3, 15100, "k5"), slow(1, 15400, "k6")];
        assert(lapsByLane() === "[[1,1],[2,1],[3,1]]", `a missed start crossing mixed up the cars ${lapsByLane()}`);
        // v463: the two real runs of 2027-01-01 21:54 and 21:55. Lane 2's sensor missed the lane 1 car each time.
        const replay = (start, hits, lanes = [1, 2, 3], wait = 100, finishes = {}) => computeHeatTimingV312({ cars: lanes.map(lane => ({ id: `r${lane}`, name: `r${lane}`, lane })), events: hits.map(([lane, ms], index) => ({ lane, ms, key: `h${index}` })), startMs: start, nowMs: hits[hits.length - 1][1] + wait, settings: getTimingSettingsV312(), finishes });
        const car = (result, lane) => result.rows.find(row => row.startLane === lane);
        const runB = replay(2872117, [[1, 2874851], [2, 2875063], [3, 2884904], [1, 2894445], [3, 2895190]]);
        const runC = replay(2937701, [[2, 2940196], [1, 2940241], [3, 2951945], [3, 2960812], [1, 2961692], [2, 2971644]]);
        assert(car(runB, 1).laps === 2 && car(runB, 2).laps === 2 && !runB.unmatched.length, "real run B was not followed");
        assert(car(runC, 2).finished && car(runC, 2).totalMs === 33943 && !car(runC, 2).estimated && car(runC, 1).laps === 2 && !car(runC, 1).co && !runC.unmatched.length, "real run C was not followed");
        // v465: the fastest lap uses only laps seen at both ends: no start stretch, no missed pass, no stray hit.
        {
          const clean = (result, lane) => JSON.stringify(car(result, lane).cleanMs);
          assert(clean(runC, 2) === "[11749,9747,9952]" && clean(runC, 1) === "[]", `clean laps of run C ${clean(runC, 2)} ${clean(runC, 1)}`);
          assert(clean(runB, 1) === "[]" && clean(runB, 2) === "[9841,9541]", `clean laps of run B ${clean(runB, 1)} ${clean(runB, 2)}`);
          const record = result => ({ laps: 3, rows: buildTimingRecordV460({ settings: { laps: 3 }, rows: result.rows }).rows });
          const heat = (name, result) => ({ id: name, name, slots: [1, 2, 3].map(lane => ({ id: `r${lane}`, lane, name: `${name}-${lane}` })), timing: record(result) });
          const view = groups => ({ qualifierRounds: [{ stages: [{ name: "A", groups: [groups[0]] }, { name: "B", groups: groups.slice(1) }] }] });
          const both = raceFastestLapV465(view([heat("1조", runB), heat("2조", runC)])).best;
          assert(both.ms === 9541 && both.name === "1조-2" && both.stageName === "A", `the fastest lap must cover every stage ${JSON.stringify(both)}`);
          const stray = heat("3조", runB);
          stray.timing.rows[0].cleanMs = [2500];
          const straySafe = raceFastestLapV465(view([stray, heat("2조", runC)])).best;
          assert(straySafe.ms > 9000, `a stray 2.5 s hit became the fastest lap ${JSON.stringify(straySafe)}`);
          const old = heat("4조", runC);
          old.timing.rows.forEach(row => { delete row.cleanMs; });
          assert(raceFastestLapV465(view([old])).best === null, "a heat timed before v465 must not be used");
          const live = { groupId: "5조", groupName: "5조", rows: [{ lane: 1, name: "새기록", cleanMs: [9400] }] };
          assert(raceFastestLapV465(view([heat("2조", runC)]), live).best.name === "새기록", "the running heat's lap was left out");
          assert(raceFastestLapV465(null, live).best === null, "one lap alone must not be named the fastest");
          // The 4단계 heat of 2027-01-01: the operator's winner had missed passes and was shown as DNF.
          const missed = { id: "w", name: "w", slots: [1, 2, 3].map(lane => ({ id: `w${lane}`, lane, name: `w${lane}` })), advanceIds: ["w2"], timing: { laps: 3, rows: [{ id: "w2", co: true, coAtMs: 12611, laps: 1 }, { id: "w3", laps: 3, totalMs: 35282 }, { id: "w1", co: true, coAtMs: 0, laps: 0 }] } };
          const order = (group, points) => raceHeatRowsV317(group, 3, points).rows.map(row => `${row.player.id}${row.t.co ? " DNF" : ""}`).join(",");
          assert(order(missed, false) === "w2,w3,w1 DNF", `the operator's winner was shown as DNF ${order(missed, false)}`);
          assert(order({ ...missed, advanceIds: [], points: { w1: 2, w2: 3, w3: 0 } }, true) === "w2,w1,w3", "points given by the operator did not set the order");
          assert(order({ ...missed, advanceIds: [], points: { w1: 0, w2: 0, w3: 0 } }, true) === "w3,w2 DNF,w1 DNF", "a heat without points lost its DNFs");
          assert(raceHeatDecidedV465(view([missed]), "w") && !raceHeatDecidedV465(view([{ ...missed, advanceIds: [] }]), "w"), "a decided heat must hide the live sensor rows");
          algorithmChecks.fastestLapV465 = both.ms;
        }
        // Its finish on lane 1 missed too, then seen on lane 2 one lap later: an estimated finish, never a real time.
        const late = replay(2937701, [[2, 2940196], [1, 2940241], [3, 2951945], [3, 2960812], [1, 2961692], [2, 2971644], [3, 2981600], [2, 2981400]]);
        assert(car(late, 1).finished && car(late, 1).estimated && car(late, 1).totalMs === 33405 && timingRowLabelV312(car(late, 1)).includes("약 33.405초 (추정)") && buildTimingRecordV460({ settings: { laps: 3 }, rows: late.rows }).rows.filter(row => row.estimated).length === 1, `a missed finish ${JSON.stringify(car(late, 1))}`);
        // v464: the 22:15 heat. Lane 1's car won, but its finish was missed; only lane 2's car was seen finishing.
        const heat2215 = [[3, 4194180], [2, 4194328], [3, 4205178], [3, 4214264], [1, 4215093], [2, 4225272]];
        for (const wait of [100, 60000]) {
          const open = replay(4188791, heat2215, [1, 2, 3], wait);
          assert(car(open, 1).unsure && car(open, 2).finished && car(open, 2).place === null && open.rows.every(row => row.place === null), `a missed finish still named a winner ${JSON.stringify(open.rows)}`);
        }
        const confirmed = replay(4188791, heat2215, [1, 2, 3], 60000, { r1: "finish" });
        assert(car(confirmed, 1).place === 1 && car(confirmed, 1).estimated && car(confirmed, 1).totalMs === 35515 && car(confirmed, 2).place === 2 && confirmed.rows.every(row => !row.unsure), `a confirmed finish ${JSON.stringify(confirmed.rows)}`);
        const denied = replay(4188791, heat2215, [1, 2, 3], 60000, { r1: "out" });
        assert(car(denied, 1).co && car(denied, 2).place === 1, "a confirmed 이탈 did not free first place");
        // A car that left the track behind the finisher needs no question.
        assert(replay(0, [[1, 3000], [2, 3100], [3, 3200], [2, 13000], [3, 13500], [1, 13600], [3, 23000], [1, 24000], [1, 33000], [2, 34500]], [1, 2, 3], 60000).rows.every(row => !row.unsure), "a plain 이탈 asked the operator");
        // A single noise hit two lanes on, soon after the start, is no missed pass.
        assert(replay(0, [[1, 3000], [3, 9000]], [1]).rows.every(row => row.laps === 0), "noise counted as a missed pass");
        // v464 on the operator panel: no result goes in until the unseen finish is answered.
        timingEventsV312 = [...wait40.shifted, slow(3, 2389, "q1"), slow(2, 2537, "q2"), slow(3, 13387, "q3"), slow(3, 22473, "q4"), slow(1, 23302, "q5"), slow(2, 33481, "q6")];
        refreshTimingPanelsV312();
        const askButtons = () => [...document.querySelectorAll(".timing-ask-v464 button")];
        assert(askButtons().length === 2 && askButtons()[0].textContent.includes("완주 (약 32.5초)"), `the operator was not asked ${document.querySelector(".timing-ask-v464")?.textContent}`);
        const armedBefore = timingArmedV312;
        applyTimingResultV312();
        assert(timingArmedV312 === armedBefore && !armedBefore.finished, "a result went in with the winner unknown");
        const towerOpen = raceLiveTowerV318({ ...buildLiveTimingV318(getArmedTimingResultV312()), at: Date.now() }, { showTitle: true });
        assert(towerOpen.includes("확인 중") && !towerOpen.includes(" p1") && !towerOpen.includes(">P1<"), "the broadcast named a winner while unsure");
        askButtons()[0].click();
        const answered = getArmedTimingResultV312().rows;
        assert(answered[0].startLane === 1 && answered[0].place === 1 && answered[1].startLane === 2 && answered[1].place === 2, "완주 did not set the order");
        askButtons()[0].click();
        assert(getArmedTimingResultV312().rows.some(row => row.unsure), "tapping 완주 again did not take it back");
        delete timingArmedV312.finishes;
        wait40.back();

        // Scores typed by hand without 결과 적용 must not lock the sensor for the next heat.
        assert(button(1).disabled, "two heats could be timed at once");
        score(0);
        renderOperator();
        assert(!button(1).disabled, "a heat scored by hand still blocks the next 센서 기록 시작");
        autoStartTimingV460();
        assert(armedName() === "1조", "scoring by hand started the next heat without a press");
        await wait(1600);
        await feed([[0, 0]]);
        assert(armedName() === "2조", `the next press did not start heat 2: ${armedName()}`);

        // A loose wire fires every lane at once: never a start, even when the other lanes arrive late.
        await clear();
        await feed([[0, 0]]);
        assert(armedName() === "2조", "glitch setup");
        const glitch = timingEventsV312.find(event => event.lane === 0);
        for (const lane of [1, 2, 3]) await initFirebase().ref(`${path}/events/g${lane}`).set({ lane, ms: glitch.ms, seq: 900 + lane, at: glitch.at + lane });
        await wait(40);
        assert(!timingArmedV312, "a loose-wire signal kept the heat running");

        // An arm left over from another tournament has no panel to cancel it from.
        await clear();
        timingArmedV312 = { roundIndex: 0, stageIndex: 0, groupId: "gone", armedAt: firebaseServerNowV279(), assign: {}, outs: {} };
        renderOperator();
        assert(!button(1).disabled, "a left-over arm blocks 센서 기록 시작");
        await feed([[0, 0]]);
        assert(armedName() === "2조", "a left-over arm blocks the remote");

        // Only the browser that runs the tournament reacts.
        await clear();
        const mine = window.operatorLeaseIsMineV438;
        window.operatorLeaseIsMineV438 = () => false;
        await feed([[0, 0]]);
        assert(!timingArmedV312, "a browser without the lease started the timing");
        window.operatorLeaseIsMineV438 = mine;
        await clear();
        state.qualifierRounds[0].stages[0] = JSON.parse(untouched);
        algorithmChecks.remoteStartV460 = true;
      }
      state.settings.timing = { enabled: false };
      stopTimingWatchV312();
      renderOperator();
      {
        const incompletePointStage = lastStage(0);
        const incompletePointGroup = incompletePointStage.groups[0];
        const incompletePointPlayer = actualSlots(incompletePointGroup)[0];
        setPointScore(0, 0, incompletePointGroup.id, incompletePointPlayer.id, 1);
        const stageCountBeforeIncompleteScore = state.qualifierRounds[0].stages.length;
        createNextStage(0);
        await wait(120);
        const pointError = document.getElementById("error")?.textContent || "";
        assert(state.qualifierRounds[0].stages.length === stageCountBeforeIncompleteScore, "incomplete point scores advanced to the next heat");
        assert(pointError.includes(incompletePointGroup.name), `incomplete point-score error did not identify ${incompletePointGroup.name}: ${pointError}`);
        algorithmChecks.incompletePointScoresBlocked = true;
      }
      const points3RefreshLock = (() => {
        const beforeText = state.inputText;
        const beforeNames = parseParticipants().map(player => player.name).join("|");
        state.tournament.status = "running";
        state.tournament.lockedParticipants = beforeText;
        const exported = exportState();
        assert(exported.inputText === beforeText, "points3 export did not preserve inputText");
        assert(exported.tournament.lockedParticipants === beforeText, "points3 export did not preserve locked participants");

        const legacySavedState = JSON.parse(JSON.stringify(exported));
        delete legacySavedState.inputText;
        state = normalizeImportedState(legacySavedState);
        activeRoundIndex = Math.max(0, Math.min(Number(state.activeRoundIndex || 0), Math.max(0, (state.qualifierRounds || []).length - 1)));
        state.activeRoundIndex = activeRoundIndex;
        assert(state.inputText === beforeText, "points3 legacy refresh changed participant input");
        assert(parseParticipants().map(player => player.name).join("|") === beforeNames, "points3 legacy refresh changed participant names");

        const pollutedSavedState = JSON.parse(JSON.stringify(exported));
        pollutedSavedState.inputText = "WRONG1/QA\nWRONG2/QA";
        state = normalizeImportedState(pollutedSavedState);
        activeRoundIndex = Math.max(0, Math.min(Number(state.activeRoundIndex || 0), Math.max(0, (state.qualifierRounds || []).length - 1)));
        state.activeRoundIndex = activeRoundIndex;
        assert(state.inputText === beforeText, "points3 running refresh allowed unlocked participant input");
        assert(parseParticipants().map(player => player.name).join("|") === beforeNames, "points3 running refresh changed participant names");
        return { participantCount: parseParticipants().length, preservedNames: beforeNames };
      })();
      for (let stageIndex = 0; stageIndex < 3; stageIndex += 1) {
        const stage = lastStage(0);
        assert(stage?.type === "points", `points3 expected points stage ${stageIndex}`);
        assert(document.querySelectorAll(".current-stage .lane-change-toggle-v449").length === stage.groups.length, "points3 heats have no lane change");
        const order = [...(stage.resultEntryIds || [])];
        [...stage.groups].reverse().forEach(group => actualSlots(group).forEach(player => {
          if (!order.includes(player.id)) order.push(player.id);
          setPointScore(0, stageIndex, group.id, player.id, 1);
        }));
        assert(JSON.stringify(order) === JSON.stringify(stage.resultEntryIds), "rescoring changed first result entry order");
        await wait(120);
        advanceAndCheckDraw(0, order);
        await wait(180);
      }
      assert(isPointFinalDecisionStage(lastStage(0)), "points3 tied-cutoff decision stage missing");
      assert(lastStage(0).groups.length > 1, "points3 tied cutoff did not create the expected multi-group playoff");
      let pointPlayoffGuard = 0;
      while (!isConfirmableRoundFinalStageV228(lastStage(0)) && pointPlayoffGuard++ < 8) {
        const previousStageCount = state.qualifierRounds[0].stages.length;
        await selectFirstInEachGroup(0);
        createNextStage(0);
        await wait(180);
        assert(state.qualifierRounds[0].stages.length === previousStageCount + 1, "points3 tied-cutoff playoff did not advance");
      }
      assert(isConfirmableRoundFinalStageV228(lastStage(0)), "points3 tied-cutoff playoff did not converge to one final group");
      algorithmChecks.pointCutoffPlayoffDepth = pointPlayoffGuard;
      await selectFirstNInFinalStage(0, 1);
      confirmRoundFinalist(0);
      await wait(200);
      assert(activeRoundIndex === 1, "points3 did not advance to round 2");
      await wait(1800);
      const points3LiveAfterFinalist = liveRecord();
      assert(points3LiveAfterFinalist?.state?.broadcast?.roundIndex === 1, `points3 publicLive did not advance to round 2 ${JSON.stringify(points3LiveAfterFinalist?.state?.broadcast || null)}`);
      assert(window.__qaFirebaseStore?.tournaments?.[tournamentId()]?.state?.activeRoundIndex === 1, "points3 remote state did not advance to round 2");
      const staleLive = JSON.parse(JSON.stringify(points3LiveAfterFinalist));
      staleLive.updatedAt = Math.max(1, Number(staleLive.updatedAt || 0) - 1000);
      staleLive.syncReason = "qa-stale-v272";
      staleLive.state.updatedAt = staleLive.updatedAt;
      staleLive.state.activeRoundIndex = 0;
      staleLive.state.broadcast = { mode: "stage", roundIndex: 0, stageIndex: state.qualifierRounds[0].stages.length - 1 };
      let stalePublicRejected = false;
      try {
        await writeFreshLiveValueV272(initFirebase(), `publicLive/${tournamentId()}`, staleLive, "qa-stale-v272");
      } catch (error) {
        stalePublicRejected = error?.code === "FRESH_LIVE_REJECTED_V278";
      }
      assert(stalePublicRejected, "points3 stale publicLive write was not reported as rejected");
      assert(liveRecord()?.state?.broadcast?.roundIndex === 1, "points3 stale publicLive write regressed to round 1");
      const staleRemoteState = JSON.parse(JSON.stringify(window.__qaFirebaseStore.tournaments[tournamentId()].state));
      staleRemoteState.updatedAt = Math.max(1, Number(staleRemoteState.updatedAt || 0) - 1000);
      staleRemoteState.activeRoundIndex = 0;
      staleRemoteState.broadcast = { mode: "stage", roundIndex: 0, stageIndex: state.qualifierRounds[0].stages.length - 1 };
      let staleRemoteRejected = false;
      try {
        await writeFreshLiveValueV272(initFirebase(), `tournaments/${tournamentId()}/state`, staleRemoteState, "qa-stale-v272");
      } catch (error) {
        staleRemoteRejected = error?.code === "FRESH_LIVE_REJECTED_V278";
      }
      assert(staleRemoteRejected, "points3 stale remote state write was not reported as rejected");
      assert(window.__qaFirebaseStore.tournaments[tournamentId()].state.activeRoundIndex === 1, "points3 stale remote state write regressed to round 1");
      await runNormalRound(1);
      await runNormalRound(2);
      const points3Final = await finishStandardFinal(historyBefore);
      await summarize("points3", { ...points3Final, refreshLock: points3RefreshLock });

      // v311: 재추첨 keeps earlier stages; a cutoff tie (11·11·8·8 on 3 lanes) races only the tied players first.
      await reset("points3", 3, 6);
      startQualifierRound(0);
      await ensureLease("qa-points3-cutoff-tie");
      const cutoffScores = [11, 11, 8, 8, 2, 1];
      const cutoffIds = parseParticipants().map(player => player.id);
      for (let stageIndex = 0; stageIndex < 3; stageIndex += 1) {
        const stage = lastStage(0);
        assert(stage?.type === "points", `points3 cutoff expected points stage ${stageIndex}`);
        if (stageIndex === 1) {
          const before = JSON.stringify(state.qualifierRounds[0].stages[0].groups.map(g => g.points));
          const originalConfirm = window.confirm;
          window.confirm = () => true;
          try { redrawCurrentStageV311(0); } finally { window.confirm = originalConfirm; }
          await wait(80);
          assert(state.qualifierRounds[0].stages.length === 2, "redraw changed the number of stages");
          assert(JSON.stringify(state.qualifierRounds[0].stages[0].groups.map(g => g.points)) === before, "redraw wiped earlier stage results");
          assert(lastStage(0).groups.flatMap(actualSlots).length === 6, "redraw lost racers");
        }
        const index = state.qualifierRounds[0].stages.indexOf(lastStage(0));
        const scorePerHeat = id => [4, 4, 3, 3, 1, 0][cutoffIds.indexOf(id)] ?? 0;
        lastStage(0).groups.forEach(group => actualSlots(group).forEach(player => setPointScore(0, index, group.id, player.id, stageIndex === 2 ? cutoffScores[cutoffIds.indexOf(player.id)] - 2 * scorePerHeat(player.id) : scorePerHeat(player.id))));
        await wait(120);
        createNextStage(0);
        await wait(180);
      }
      const tieStage = lastStage(0);
      assert(tieStage?.type === "pointCutoffTie", `cutoff tie stage missing: ${tieStage?.type} ${tieStage?.name}`);
      const tieIds = tieStage.groups.flatMap(actualSlots).map(p => p.id).sort();
      assert(JSON.stringify(tieIds) === JSON.stringify([cutoffIds[2], cutoffIds[3]].sort()), `cutoff tie should hold only the 8-point racers: ${JSON.stringify(tieIds)}`);
      assert(!isConfirmableRoundFinalStageV228(tieStage), "cutoff tie stage was treated as the round final");
      await selectFirstNInFinalStage(0, 1);
      createNextStage(0);
      await wait(180);
      const decider = lastStage(0);
      assert(isPointFinalDecisionStage(decider) && isConfirmableRoundFinalStageV228(decider), "cutoff tie winner did not reach the decider");
      const deciderIds = decider.groups.flatMap(actualSlots).map(p => p.id);
      assert(deciderIds.length === 3 && deciderIds.includes(cutoffIds[0]) && deciderIds.includes(cutoffIds[1]), `decider should hold both 11-point racers plus the tie winner: ${JSON.stringify(deciderIds)}`);
      algorithmChecks.pointCutoffTieV311 = { tied: tieIds.length, decider: deciderIds.length };
      historyBefore = historyCount();
      await selectFirstNInFinalStage(0, 1);
      confirmRoundFinalist(0);
      await wait(200);
      await runNormalRound(1);
      await runNormalRound(2);
      await finishStandardFinal(historyBefore);

      // v315: quick paste keeps same-name players from different teams and reads KakaoTalk-style lines.
      {
        const parsed = parseQuickListV315("1. 김민수/A팀\n2) 김민수(B팀)\n김민수/A팀\n• 박지훈 - GEEKS\n최강 블루팀\nMini King");
        assert(parsed.entries.length === 5 && parsed.dupes === 1, `quick paste parse: ${JSON.stringify(parsed)}`);
        assert(parsed.entries.map(e => e.line).join("|") === "김민수/A팀|김민수/B팀|박지훈/GEEKS|최강/블루팀|Mini King", `quick paste lines: ${parsed.entries.map(e => e.line).join("|")}`);
        state.tournament.status = "draft";
        renderOperator();
        const existingArea = document.getElementById("quickPlayersV314");
        const area = existingArea || document.createElement("textarea");
        area.id = "quickPlayersV314";
        area.value = "김민수/A팀\n김민수/B팀\n박지훈";
        if (!existingArea) document.body.appendChild(area);
        const before = state.inputText;
        const originalAlert = window.alert; window.alert = () => {};
        try { applyQuickPlayersV314(); } finally { window.alert = originalAlert; }
        assert(state.inputText === "김민수/A팀\n김민수/B팀\n박지훈", `quick apply did not set the list: ${JSON.stringify(state.inputText)} status=${state.tournament.status}`);
        const players = parseParticipants(state.inputText);
        assert(players.length === 3 && new Set(players.map(p => p.id)).size === 3, `same-name players should stay separate: ${JSON.stringify(players.map(p => [p.id, p.name, p.team]))}`);
        {
          const savedRoster = loadRoster();
          const rosterA = normalizeRosterPlayer({ nickname: "김민수", team: "A팀" });
          saveRoster([rosterA]);
          const mixed = parseParticipants("김민수/B팀\n김민수/A팀");
          saveRoster(savedRoster);
          assert(mixed[1].id === rosterA.id && mixed[0].id !== rosterA.id, `roster match should not merge same-name players from other teams: ${JSON.stringify(mixed.map(p => [p.id, p.team]))}`);
        }
        undoQuickPlayersV315();
        assert(state.inputText === before, "quick paste undo did not restore the previous list");
        if (!existingArea) area.remove();
        algorithmChecks.quickPasteV315 = { parsed: parsed.entries.length, kept: players.length };
        // v325: one-box entry adds names at once, skips repeats, and × removes a single player.
        {
          const savedText = state.inputText;
          const originalShowError = window.showError; window.showError = () => {};
          try {
            state.inputText = "";
            addQuickPlayersFromTextV325("홍길동");
            addQuickPlayersFromTextV325("1. 김철수\n2. 이영희(GEEKS)\n홍길동");
            assert(state.inputText === "홍길동\n김철수\n이영희/GEEKS", `v325 quick add: ${JSON.stringify(state.inputText)}`);
            removeQuickPlayerV325(1);
            assert(state.inputText === "홍길동\n이영희/GEEKS", `v325 quick remove: ${JSON.stringify(state.inputText)}`);
          } finally { window.showError = originalShowError; state.inputText = savedText; quickUndoV315 = null; renderOperator(); }
          algorithmChecks.quickEntryV325 = true;
        }
      }

      // v312: lane sensor timing. Passes identify cars by lane order; course-outs and finish order apply as results.
      await reset("basic", 3, 6);
      startQualifierRound(0);
      await ensureLease("qa-timing-v312");
      // v352 재경기: 같은 조·레인 유지, 이 조 결과만 지우고 횟수를 남긴다.
      {
        const stage = lastStage(0);
        const [g0, g1] = stage.groups;
        const before = JSON.stringify(g0.slots);
        toggleAdvance(0, 0, g0.id, actualSlots(g0)[0].id);
        toggleAdvance(0, 0, g1.id, actualSlots(g1)[0].id);
        await wait(80);
        assert(rerunGroupV352(0, 0, g0.id, { skipConfirm: true }) === true, "rerun refused");
        await wait(80);
        const after = lastStage(0);
        const r0 = after.groups.find(g => g.id === g0.id);
        const r1 = after.groups.find(g => g.id === g1.id);
        assert(r0.advanceIds.length === 0 && r0.rerunCount === 1, "rerun did not clear the group or count it");
        assert(JSON.stringify(r0.slots) === before, "rerun changed racers or lanes");
        assert(r1.advanceIds.length === 1, "rerun touched another group");
        assert(!(after.resultEntryIds || []).some(id => actualSlots(r0).some(p => p.id === id)), "rerun left result order entries");
        assert(document.querySelector(".group-rerun-v352 button"), "rerun button not rendered");
        const restored = normalizeImportedState(JSON.parse(JSON.stringify(exportState())));
        assert(restored.qualifierRounds[0].stages[0].groups.find(g => g.id === g0.id)?.rerunCount === 1, "rerun count lost on restore");
        rerunGroupV352(0, 0, g1.id, { skipConfirm: true });
        algorithmChecks.rerunGroup = true;
      }
      {
        // v449: every heat of the current stage can change lanes; the racer already there takes the old lane.
        const stage = lastStage(0);
        const group = stage.groups.find(item => actualSlots(item).length >= 2);
        const [first, second] = actualSlots(group);
        const [firstLane, secondLane] = [first.lane, second.lane];
        const before = JSON.stringify(group.slots);
        assert(!isManualLaneStage(stage), "lane change check needs an ordinary stage");
        toggleLanePanelV449(0, 0, group.id);
        const row = [...document.querySelectorAll(".current-stage .lane-change-v449 [role=group]")].find(item => item.getAttribute("aria-label") === `${first.name} 레인 변경`);
        assert(row, "ordinary heat has no lane change row");
        [0, 9, 1.5, "bad"].forEach(lane => forceStageLane(0, 0, group.id, first.id, lane));
        assert(JSON.stringify(lastStage(0).groups.find(item => item.id === group.id).slots) === before, "invalid lane was accepted");
        row.querySelector(`[aria-label="${secondLane}레인으로 변경"]`).click();
        await wait(80);
        const swapped = lastStage(0).groups.find(item => item.id === group.id);
        const laneOf = id => swapped.slots.find(player => player.id === id).lane;
        assert(laneOf(first.id) === secondLane && laneOf(second.id) === firstLane, "ordinary heat lanes did not swap");
        assert(new Set(swapped.slots.map(player => player.lane)).size === swapped.slots.length, "lane change duplicated a lane");
        assert(loadOperatorUndoSnapshotV266()?.label === "레인 변경", "lane change undo snapshot missing");
        forceStageLane(0, 0, group.id, first.id, firstLane);
        await wait(80);
        assert(JSON.stringify(lastStage(0).groups.find(item => item.id === group.id).slots) === before, "lane change did not swap back");
        assert(document.querySelectorAll(".lane-change-v449").length === 1, "lane picker did not stay open after a change");
        toggleLanePanelV449(0, 0, group.id);
        assert(!document.querySelector(".lane-change-v449"), "lane picker did not close");
        algorithmChecks.laneChangeAll = true;
      }
      state.settings.timing = { enabled: true, laps: 3, laneOrder: "1>2>3", coSeconds: 10, deviceId: "qa-sensor" };
      {
        const stage = lastStage(0);
        const group = stage.groups.find(item => actualSlots(item).length >= 2);
        const cars = actualSlots(group);
        armTimingV312(0, state.qualifierRounds[0].stages.indexOf(stage), group.id);
        // Pretend the heat started 30 s ago so the 10 s course-out window has passed.
        const armedAt = firebaseServerNowV279() - 30000;
        timingArmedV312.armedAt = armedAt;
        const deviceZero = 1000000;
        const next = lane => (lane % 3) + 1;
        const events = [{ lane: 0, ms: deviceZero, at: armedAt + 10 }];
        const paceByIndex = [3000, 2800, 3300];
        cars.forEach((car, index) => {
          let lane = Number(car.lane);
          events.push({ lane, ms: deviceZero + 300 + index * 50, at: armedAt + 310 + index * 50 }); // start crossing, not a lap
          const laps = index === 2 ? 1 : 3; // third car leaves the track after one lap
          for (let lap = 1; lap <= laps; lap += 1) {
            lane = next(lane);
            const ms = deviceZero + paceByIndex[index] * lap;
            events.push({ lane, ms, at: armedAt + 10 + (ms - deviceZero) });
          }
        });
        events.push({ lane: 2, ms: deviceZero + 1800, at: armedAt + 1810 }); // noise right after start
        timingEventsV312 = events.sort((a, b) => a.at - b.at).map((item, i) => ({ ...item, seq: i, key: `e${i}` }));
        const result = getArmedTimingResultV312();
        const byId = id => result.rows.find(row => row.id === id);
        assert(byId(cars[1].id).finished && byId(cars[1].id).place === 1, `fastest car was not first ${JSON.stringify({ result, cars: cars.map(c => [c.id, c.lane]), events: timingEventsV312 })}`);
        assert(byId(cars[0].id).place === 2 && Math.round(byId(cars[0].id).totalMs) === 9000, "second car time wrong");
        if (cars[2]) {
          const out = byId(cars[2].id);
          assert(out.co && out.laps === 1, `course-out not detected: ${JSON.stringify(out)}`);
        }
        assert(result.unmatched.length === 1, `noise pass should stay unmatched: ${result.unmatched.length}`);
        {
          // v318: the operator can hand a pass to a racer or drop it as noise; the live summary follows.
          const noiseKey = result.unmatched[0].key;
          const panelHtml = renderTimingCheckV318(result);
          assert(panelHtml.includes("맞지 않는 신호 1개") && panelHtml.includes(`setTimingAssignV318('${noiseKey}'`), "timing check panel missing the unmatched pass picker");
          setTimingAssignV318(noiseKey, String(cars[0].id));
          const forced = getArmedTimingResultV312();
          const forcedRow = forced.rows.find(row => row.id === cars[0].id);
          assert(forcedRow.passes.some(pass => pass.key === noiseKey && pass.forced), `forced pass not applied: ${JSON.stringify(forcedRow)}`);
          setTimingAssignV318(noiseKey, "ignore");
          const ignored = getArmedTimingResultV312();
          assert(ignored.unmatched.length === 0 && ignored.rows.find(row => row.id === cars[1].id).place === 1, "ignored pass changed the result");
          const live = buildLiveTimingV318(ignored);
          assert(live.rows.length === cars.length && live.rows.some(row => row.bestMs === 2800) && live.groupId === String(group.id), `live timing summary: ${JSON.stringify(live)}`);
          const towerHtml = raceLiveTowerV318({ ...live, at: Date.now() }, { showTitle: true, showTeam: true });
          assert(towerHtml.includes("ovl-rc-fl") && towerHtml.includes("P1"), "live race tower did not render");
          setTimingAssignV318(noiseKey, "");
          // v458: a running car can be called out by hand and back; earlier passes stay, and other cars are untouched.
          const allEvents = timingEventsV312;
          const now = firebaseServerNowV279();
          timingArmedV312.armedAt = now - 5000;
          timingEventsV312 = allEvents.map(item => ({ ...item, at: item.at - armedAt + now - 5000 })).filter(item => item.at <= now);
          const rowOf = id => getArmedTimingResultV312().rows.find(row => row.id === id);
          assert(!rowOf(cars[0].id).co && rowOf(cars[0].id).laps === 1, "hand course-out setup is wrong");
          refreshTimingPanelsV312();
          const outPanel = document.querySelector(`.timing-panel-v312[data-group="${group.id}"]`);
          const outButton = () => [...outPanel.querySelectorAll(".timing-outs-v458 button")].find(item => item.textContent.startsWith(`${cars[0].lane}레인`));
          const kept = outButton();
          refreshTimingPanelsV312();
          assert(kept && kept === outButton(), "unchanged timing panel was redrawn under the finger");
          kept.click();
          assert(rowOf(cars[0].id).co && rowOf(cars[0].id).laps === 1 && !rowOf(cars[1].id).co, "이탈 button did not take out only that car");
          const savedEvents = timingEventsV312;
          timingEventsV312 = [...savedEvents, { key: "late", lane: next(next(Number(cars[0].lane))), ms: deviceZero + 6500, at: now + 1500, seq: 99 }];
          assert(rowOf(cars[0].id).laps === 1, "a pass after the 이탈 button still counted");
          timingEventsV312 = savedEvents;
          assert(outButton().textContent.includes("이탈 취소"), "이탈 취소 is missing");
          outButton().click();
          assert(!rowOf(cars[0].id).co, "이탈 취소 did not bring the car back");
          timingArmedV312.armedAt = armedAt;
          timingEventsV312 = allEvents;
          algorithmChecks.timingOutButtonV458 = true;
          algorithmChecks.timingAssignV318 = { forced: true, ignored: true, liveRows: live.rows.length };
        }
        applyTimingResultV312();
        await wait(120);
        assert((group.advanceIds || []).length === 1 && group.advanceIds[0] === cars[1].id, "timing did not select the winner");
        assert(group.timing?.rows?.length === cars.length, "timing summary not saved on the heat");
        assert(timingRecordTextV312(group, cars[1].id) === "8.400초", `timing record text: ${timingRecordTextV312(group, cars[1].id)}`);
        {
          // v317: the public live payload carries the sensor summary (public ids) for the race tower.
          const pub = makePublicStatePayload(exportState());
          const pubGroup = pub.qualifierRounds[0].stages.flatMap(item => item.groups).find(item => item.id === group.id);
          assert(pubGroup?.timing?.rows?.length === cars.length && pubGroup.timing.rows.every(row => Array.isArray(row.lapMs) && row.id), `public timing summary missing: ${JSON.stringify(pubGroup?.timing)}`);
          const pubWinner = pubGroup.advanceIds[0];
          assert(pubGroup.timing.rows.some(row => row.id === pubWinner && row.place === 1), "public timing ids do not match public advance ids");
          const tower = raceHeatRowsV317(pubGroup, 3, false);
          assert(tower.hasTiming && tower.rows[0].player.id === pubWinner && tower.fastest > 0, `race tower rows: ${JSON.stringify(tower.rows.map(r => [r.player.id, r.best]))}`);
          const fastest = raceFastestLapV465(pub);
          const towerFoot = raceTowerV317(getBroadcastTarget(pub), pubGroup, 3, getBroadcastOverlayOptionsV301(), "live", fastest);
          assert(fastest.best && towerFoot.includes("FASTEST LAP") && towerFoot.includes(raceTimeV317(fastest.best.ms)), `the public payload lost the fastest lap ${JSON.stringify(fastest)}`);
          algorithmChecks.raceTowerV317 = { rows: tower.rows.length, fastest: tower.fastest };
        }
        // The built-in simulator writes passes through Firebase like the real sensor does.
        const other = stage.groups.find(item => item !== group && actualSlots(item).length >= 2);
        let simulated = null;
        if (other) {
          armTimingV312(0, state.qualifierRounds[0].stages.indexOf(stage), other.id);
          simulateTimingV312();
          await wait(14000);
          simulated = getArmedTimingResultV312();
          const panel = document.querySelector(`.timing-panel-v312[data-group="${other.id}"]`);
          assert(panel && panel.querySelector(".timing-table-v312"), "timing panel did not render the live table");
          assert(simulated && !simulated.waiting && simulated.rows.some(row => row.laps > 0), "simulated passes did not reach the timing panel");
          assert(simulated.unmatched.length === 0, `simulated passes left unmatched: ${simulated.unmatched.length}`);
          cancelTimingV312();
        }
        algorithmChecks.laneSensorTimingV312 = { cars: cars.length, winner: cars[1].name, simulated: simulated ? simulated.rows.map(row => timingRowLabelV312(row)) : null };
      }
      state.settings.timing = { enabled: false };
      stopTimingWatchV312();
      historyBefore = historyCount();
      await runNormalRound(0);
      await runNormalRound(1);
      await runNormalRound(2);
      await finishStandardFinal(historyBefore);

      await reset("points5Tree", 3, 9);
      historyBefore = historyCount();
      startQualifierRound(0);
      await ensureLease("qa-points5");
      const playerScoreMap = new Map(parseParticipants().map((player, index) => [player.id, index + 1]));
      for (let stageIndex = 0; stageIndex < 5; stageIndex += 1) {
        const stage = lastStage(0);
        assert(stage?.type === "points", `points5 expected points stage ${stageIndex}`);
        stage.groups.forEach(group => actualSlots(group).forEach(player => setPointScore(0, state.qualifierRounds[0].stages.indexOf(stage), group.id, player.id, playerScoreMap.get(player.id) || 9)));
        await wait(120);
        createNextStage(0);
        await wait(180);
      }
      // v450: 맨 아래 3명, 맨 위 1명, 중간은 점수별 한 줄. 같은 점수가 갈릴 때만(최고점 동점 포함) 동점자 대결.
      const treePlan = totals => {
        const ranking = totals.map((total, index) => ({ id: `t${index}`, name: `t${index}`, total }));
        let cursor = 0;
        const heats = planPointTreeHeatsV320(ranking).map(size => totals.slice(cursor, cursor += size).join("/")).join(" | ");
        const ties = getPointTreeSplitTieGroupsV320(ranking).map(group => group[0].total).join(",");
        return `${heats} # ${ties}`;
      };
      [
        [[7, 8, 8, 9, 10, 13, 13], "7/8/8 | 9 | 10 | 13 | 13 # 13"],
        [[1, 1, 3, 5, 5], "1/1/3 | 5 | 5 # 5"],
        [[1, 3, 3, 3], "1/3/3 | 3 # 3"],
        [[1, 3, 3, 3, 5], "1/3/3 | 3 | 5 # 3"],
        [[3, 3, 3, 5, 7, 7], "3/3/3 | 5 | 7 | 7 # 7"],
        [[1, 1, 1, 3, 5, 5, 7], "1/1/1 | 3 | 5/5 | 7 # "],
        [[1, 1, 1, 3, 3, 3, 5], "1/1/1 | 3/3 | 3 | 5 # 3"],
        [[1, 3, 5, 5], "1/3/5 | 5 # 5"],
        [[1, 3, 5], "1/3/5 # "],
        [[1, 2, 3, 4, 5, 6], "1/2/3 | 4 | 5 | 6 # "]
      ].forEach(([totals, expected]) => assert(treePlan(totals) === expected, `tree plan ${totals}: ${treePlan(totals)} !== ${expected}`));
      {
        // v416/v417: 4+ tied racers split into heats (4 → 2·2); each heat's 위칸 race again.
        // 앨 rule: all finish → only 1st up; 1–2 finish → finishers up; all out → last out up. Downs get their own line just below their score.
        const mark = (group, finish, out) => {
          group.tieFinishIds = finish; group.tieOutIds = out;
          group.advanceIds = [...out, ...finish.slice().reverse()];
        };
        const heatOf = ids => ({ slots: ids.map(id => ({ id })) });
        const upCase = (finish, out) => { const g = heatOf([...finish, ...out]); mark(g, finish, out); return tieHeatUpCountV417(g); };
        assert(upCase(["a", "b", "c"], []) === 1, "3 finish → 1 up");
        assert(upCase(["a", "b"], ["c"]) === 2, "2 finish 1 out → 2 up");
        assert(upCase(["a"], ["b", "c"]) === 1, "1 finish 2 out → 1 up");
        assert(upCase([], ["b", "c", "a"]) === 1, "all out → 1 up");
        const fakeRound = { index: 9, stages: [] };
        const make = totals => totals.map((total, index) => ({ id: `tie${index}`, name: `tie${index}`, team: "", total }));
        const heatsText = ranking => { let i = 0; return planPointTreeHeatsV320(ranking).map(n => ranking.slice(i, i += n).map(p => p.id).join("/")).join(" | "); };
        const tie = makePointTreeTieBreakStage(make([1, 3, 3, 3, 3, 5]), fakeRound);
        assert(tie.groups.map(g => g.slots.length).join(",") === "2,2", "4 tied should race 2+2");
        assert(tieBreakNeedsWinnersRaceV416(tie), "split tie should need a winners race");
        const ids = g => g.slots.map(p => p.id);
        mark(tie.groups[0], [ids(tie.groups[0])[1], ids(tie.groups[0])[0]], []); // tie2 1st, tie1 2nd
        mark(tie.groups[1], [ids(tie.groups[1])[0]], [ids(tie.groups[1])[1]]);   // tie3 finishes, tie4 out
        const first = resolvePointTreeTieBreak(tie);
        assert(first.winners.length === 1 && first.winners[0].map(p => p.id).join(",") === "tie2,tie3", `heat winners wrong ${JSON.stringify(first.winners)}`);
        const winnersStage = makePointTreeTieBreakStage(first.ranking, fakeRound, first.winners, "동점자 승자전");
        assert(winnersStage.groups.length === 1 && winnersStage.groups[0].slots.length === 2, "winners race should be one heat of 2");
        mark(winnersStage.groups[0], [], ["tie3", "tie2"]); // both out, tie2 last → tie2 up
        const final = resolvePointTreeTieBreak(winnersStage);
        assert(!final.winners.length, "winners race should finish the tie");
        const order = final.ranking.map(p => `${p.id}:${p.lineTotal ?? p.total}`).join(",");
        assert(order === "tie0:1,tie1:2.5,tie4:2.5,tie3:2.5,tie2:3,tie5:5", `tie ranking wrong ${order}`);
        const three = makePointTreeTieBreakStage(make([1, 1, 1, 3, 3, 3, 5]), fakeRound);
        assert(three.groups.length === 1 && three.groups[0].slots.length === 3, "3 tied in the middle race once");
        const t = ids(three.groups[0]);
        mark(three.groups[0], [t[2]], [t[0], t[1]]); // 1 finish 2 out → finisher up
        const r3 = resolvePointTreeTieBreak(three);
        assert(r3.ranking.filter(p => p.lineTotal === 2.5).length === 2 && r3.ranking.find(p => p.id === t[2]).lineTotal == null, "1 finisher should stay up, 2 go down");
        assert(heatsText(r3.ranking) === `tie0/tie1/tie2 | ${r3.ranking[3].id}/${r3.ranking[4].id} | ${t[2]} | tie6`, `3-tie heats wrong ${heatsText(r3.ranking)}`);
        assert(makePointTreeTieBreakStage(make([1, 3, 3, 3, 3, 3, 5]), fakeRound).groups.map(g => g.slots.length).join(",") === "3,2", "5 tied should race 3+2");
        // v450: 최고점 2명은 대결하고, 진 선수는 바로 아래 줄에 혼자 선다(10점 선수와 합치지 않음).
        const top = makePointTreeTieBreakStage(make([7, 8, 8, 9, 10, 13, 13]), fakeRound);
        assert(top.groups.length === 1 && ids(top.groups[0]).join(",") === "tie5,tie6", "top tie should race alone");
        mark(top.groups[0], ["tie5", "tie6"], []);
        const topDone = resolvePointTreeTieBreak(top);
        assert(!topDone.winners.length && heatsText(topDone.ranking) === "tie0/tie1/tie2 | tie3 | tie4 | tie6 | tie5", `top tie heats wrong ${heatsText(topDone.ranking)}`);
        // v441: 다음 조 대기자 1명이면 직전 경기에서 2명이 올라간다.
        const six = make([1, 2, 3, 4, 4, 6]);
        const ladder1 = makePointTreeLadderStage(fakeRound, six, 1);
        assert(pointTreeAdvanceCountV441(ladder1) === 1, "6 racers: heat 1 sends 1");
        const ladder2 = makePointTreeLadderStage(fakeRound, six, 2, [six[0]]);
        assert(pointTreeAdvanceCountV441(ladder2) === 2, "6 racers: heat 2 sends 2 (final has 1 waiting)");
        const final6 = makePointTreeLadderStage(fakeRound, six, 3, [six[3], six[4]]);
        assert(final6.type === "pointFinal" && final6.groups[0].slots.filter(p => !p.isEmptyLane).length === 3, "6 racers: final has 2 survivors + 1");
        // v441: 동점자 가위바위보 — 이긴 순서대로 위(나중 조)로 가고 동점 대결 없이 바로 트리타기.
        const rpsStage = makePointTreeTieBreakStage(make([1, 3, 3, 3, 3, 5]), fakeRound);
        rpsStage.rpsV441 = true;
        rpsStage.groups = [{ id: "rps", name: "3P 가위바위보", tiedScore: 3, slots: ["tie1", "tie2", "tie3", "tie4"].map(id => ({ id, name: id })), rpsWinIds: ["tie3", "tie1", "tie4", "tie2"] }];
        const rpsRanking = resolvePointTreeRpsV441(rpsStage);
        assert(rpsRanking.map(p => p.id).join(",") === "tie0,tie2,tie4,tie1,tie3,tie5", `rps order wrong ${rpsRanking.map(p => p.id)}`);
        assert(heatsText(rpsRanking) === "tie0/tie2/tie4 | tie1/tie3 | tie5", `rps heats wrong ${heatsText(rpsRanking)}`);
      }
      let treeGuard = 0;
      while (!isPointFinalDecisionStage(lastStage(0)) && treeGuard++ < 12) {
        const treeStage = lastStage(0);
        if (["pointLadder", "pointFinal"].includes(treeStage?.type)) {
          const heatSize = treeStage.groups.reduce((sum, group) => sum + actualSlots(group).length, 0);
          assert(treeStage.groups.length === 1 && heatSize <= 3 && heatSize >= 2, `tree heat size ${heatSize}`);
          if (treeStage.pointTreeStep === 1) assert(heatSize === 3, `first tree heat should have 3 racers, got ${heatSize}`);
          if (treeStage.pointTreeStep > 1) assert(heatSize === 3, `9-racer tree heats should all have 3 racers, got ${heatSize}`);
        }
        if (treeStage?.type === "pointLadder") {
          // v425: 트리타기 다음 차례 = the next heat's new entrants, in ranking order.
          const upcoming = pointTreeUpcomingHeatsV425(treeStage);
          assert(upcoming?.length >= 1 && upcoming[0].players.length === 1, `tree next-up missing ${JSON.stringify(upcoming)}`);
          const chunks = planPointTreeHeatsV320(treeStage.pointTreeRanking);
          const start = chunks.slice(0, treeStage.pointTreeStep).reduce((sum, size) => sum + size, 0);
          assert(upcoming[0].players.map(p => p.id).join(",") === treeStage.pointTreeRanking.slice(start, start + 1).map(p => p.id).join(","), "tree next-up should be the next one in ranking");
          assert(document.querySelector(".point-tree-next-v425"), "operator should show 트리타기 다음 차례");
        }
        await selectFirstNInFinalStage(0, pointTreeAdvanceCountV441(treeStage));
        createNextStage(0);
        await wait(180);
      }
      assert(isPointFinalDecisionStage(lastStage(0)), "points5 final decision stage missing");
      assert(!pointTreeUpcomingHeatsV425(lastStage(0)), "tree final should have no next-up");
      await selectFirstNInFinalStage(0, 1);
      {
        // v425: 트리타기 최종전 records 2등·3등 next to the winner.
        const treeFinal = lastStage(0);
        const finalGroup = treeFinal.groups[0];
        const others = actualSlots(finalGroup).filter(player => !(finalGroup.advanceIds || []).some(id => samePlayerIdV280(id, player.id)));
        assert(others.length === 2, `tree final should leave 2 non-winners, got ${others.length}`);
        const stageIndex = state.qualifierRounds[0].stages.length - 1;
        setPointTreePlaceV425(0, stageIndex, finalGroup.id, others[0].id, 2);
        setPointTreePlaceV425(0, stageIndex, finalGroup.id, others[1].id, 3);
        assert(getFinalPlaceV310(finalGroup, others[0].id) === "준우승" && getFinalPlaceV310(finalGroup, others[1].id) === "3위", "tree final places not stored");
        assert(document.querySelectorAll(".tree-place-btn-v425").length >= 6, "tree final should render 우승/2등/3등 buttons");
      }
      confirmRoundFinalist(0);
      await wait(200);
      // v337: 트리타기는 라운드 하나뿐이고 트리타기 최종전 승자가 바로 우승자다.
      assert(state.qualifierRounds.length === 1, `points5 should have one round, got ${state.qualifierRounds.length}`);
      assert(!state.finalRace, "points5 should not create a separate final race");
      assert(state.qualifierRounds[0].finalist, "points5 winner missing");
      assert(isTournamentFinalResultReady(), "points5 winner should make the tournament finishable");
      const points5Primary = getOperatorPrimaryActionV224(state.qualifierRounds[0], 0);
      assert(points5Primary.label === "대회 종료", `points5 primary should be 대회 종료, got ${points5Primary.label}`);
      const points5Winner = state.qualifierRounds[0].finalist.name;
      finishTournament();
      await wait(900);
      assert(historyCount() > historyBefore, "points5 public history did not save");
      {
        const record = latestHistoryRecord();
        assert(Array.isArray(record?.winners) && record.winners.includes(points5Winner), "points5 winner not in history winners");
        const podium = recordPodiumV345(record);
        assert(podium.second.length === 1 && podium.third.length === 1, `points5 history should hold 준우승 and 3위, got ${JSON.stringify(podium)}`);
        await summarize("points5Tree", { winner: points5Winner, rounds: 1, statusAfterFinish: state.tournament.status, historySaved: true, recordWinnerCount: record.winners.length });
      }

      await reset("revival", 3, 9);
      historyBefore = historyCount();
      startQualifierRound(0);
      await ensureLease("qa-revival");
      const baseOrder = await selectFirstInEachGroup(0);
      createRevivalStage(0);
      await wait(180);
      assert(lastStage(0)?.type === "revival", "revival stage missing");
      const revivalOrder = await selectFirstInEachGroup(0);
      advanceAndCheckDraw(0, [...baseOrder, ...revivalOrder]);
      await wait(180);
      assert(lastStage(0)?.name, "revival merged stage missing");
      let revivalGuard = 0;
      while (!isConfirmableRoundFinalStageV228(lastStage(0)) && revivalGuard++ < 8) {
        await selectFirstInEachGroup(0);
        createNextStage(0);
        await wait(180);
      }
      assert(isConfirmableRoundFinalStageV228(lastStage(0)), "revival final stage missing");
      await selectFirstNInFinalStage(0, 1);
      confirmRoundFinalist(0);
      await wait(180);
      assert(state.qualifierRounds[0].finalist, "revival winner missing");
      const revivalWinner = state.qualifierRounds[0].finalist.name;
      finishTournament();
      await wait(900);
      assert(historyCount() > historyBefore, "revival public history did not save");
      {
        const record = latestHistoryRecord();
        await summarize("revival", {
          winner: revivalWinner,
          statusAfterFinish: state.tournament.status,
          historySaved: true,
          recordRows: Array.isArray(record?.rows) ? record.rows.length : 0,
          recordWinnerCount: Array.isArray(record?.winners) ? record.winners.length : 0
        });
      }

      await reset("crow", 3, 9);
      for (const total of [4, 5, 6, 7, 9, 10, 11, 12, 20, 30, 34, 50, 60, 77, 100, 150]) {
        let count = total;
        let stageIndex = 1;
        while (count > state.settings.laneCount && stageIndex < 20) {
          count = getPlannedGroupCountV280(count, state.settings.laneCount, stageIndex);
          stageIndex += 1;
        }
        assert(count === 3, `9강 ${total}명 round final should have 3 players, got ${count}`);
      }
      // v366: the real draw must keep the planned group count. In later rounds the rematch/team scoring once
      // left a group empty (6 players → 3+3+0), so a round final had only 2 players and 9강 could not continue.
      await forceEndTournament();
      await wait(200);
      for (const total of [10, 11, 13, 14, 15, 18]) {
        await reset("crow", 3, total, { excludeFinalists: false });
        for (const roundIndex of [0, 1, 2]) {
          if (!state.qualifierRounds[roundIndex].stages.length) startQualifierRound(roundIndex);
          await ensureLease(`qa-crow-draw-${total}-${roundIndex}`);
          for (let guard = 0; guard < 8 && !isConfirmableRoundFinalStageV228(lastStage(roundIndex)); guard += 1) {
            const stage = lastStage(roundIndex);
            const planned = getPlannedGroupCountV280(stage.groups.length, 3, 2);
            await selectFirstInEachGroup(roundIndex);
            createNextStage(roundIndex);
            await wait(60);
            assert(lastStage(roundIndex).groups.length === planned, `9강 ${total}명 R${roundIndex + 1} drew ${lastStage(roundIndex).groups.length} groups instead of ${planned}`);
          }
          const finalists = lastStage(roundIndex).groups.flatMap(actualSlots).length;
          assert(finalists === 3, `9강 ${total}명 R${roundIndex + 1} round final has ${finalists} players`);
          await selectFirstNInFinalStage(roundIndex, 3);
          confirmRoundFinalist(roundIndex);
          await wait(80);
        }
        await forceEndTournament();
        await wait(200);
      }
      await reset("crow", 3, 9);
      historyBefore = historyCount();
      for (const roundIndex of [1, 0, 2]) {
        startQualifierRound(roundIndex);
        await ensureLease(`qa-crow-${roundIndex}`);
        let guard = 0;
        while (guard++ < 8) {
          const stage = lastStage(roundIndex);
          if (isConfirmableRoundFinalStageV228(stage)) {
            await selectFirstNInFinalStage(roundIndex, 3);
            confirmRoundFinalist(roundIndex);
            await wait(180);
            assert((state.qualifierRounds[roundIndex].crowFinalists || []).length === 3, `crow round ${roundIndex} ranks missing`);
            break;
          }
          await selectFirstInEachGroup(roundIndex);
          createNextStage(roundIndex);
          await wait(160);
        }
      }
      createFinalRace();
      await wait(180);
      assert(state.finalRace?.type === "crowSemi", "crow semi missing");
      const crowSemiGroups = getFinalGroups();
      assert(crowSemiGroups.map(g => g.slots[1].crowRank).join(",") === "1,2,3", "9강 should schedule by the first confirmed round, preserving the lane matrix");
      const crowSemiFirstPlayers = crowSemiGroups.map(group => actualSlots(group)[0]);
      assert(crowSemiGroups.length === 3 && crowSemiFirstPlayers.every(Boolean), "crow semi groups are incomplete");
      const crowSemiExtraPlayer = actualSlots(crowSemiGroups[0])[1];
      assert(crowSemiExtraPlayer, "crow semi first group is missing its second racer");
      toggleFinalWinner(crowSemiFirstPlayers[0].id, crowSemiGroups[0].id);
      toggleFinalWinner(crowSemiExtraPlayer.id, crowSemiGroups[0].id);
      toggleFinalWinner(crowSemiFirstPlayers[1].id, crowSemiGroups[1].id);
      await wait(120);
      createCrowFinalFromSemi();
      await wait(120);
      assert(state.finalRace?.type === "crowSemi", "crow semi accepted three qualifiers without one winner per group");
      const crowDistributionError = document.getElementById("error")?.textContent || "";
      assert(crowDistributionError.includes("각 조"), `crow semi distribution error was unclear: ${crowDistributionError}`);
      toggleFinalWinner(crowSemiExtraPlayer.id, crowSemiGroups[0].id);
      toggleFinalWinner(crowSemiFirstPlayers[2].id, crowSemiGroups[2].id);
      await wait(120);
      const crowLaneHistory = collectLaneHistory();
      crowSemiGroups.forEach((group, index) => {
        const player = crowSemiFirstPlayers[index];
        assert(crowLaneHistory.get(`${player.id}|${player.lane}`) >= 1, `crow semi lane history missing ${player.name}/${player.lane}`);
      });
      algorithmChecks.crowPerGroupWinnerBlocked = true;
      algorithmChecks.crowSemiLaneHistory = true;
      await wait(160);
      const crowSemiSelectedCount = getFinalGroups()
        .flatMap(group => actualSlots(group).filter(player => (group.advanceIds || []).includes(player.id)))
        .length;
      const crowSemiDebug = getFinalGroups().map(group => ({
        name: group.name,
        advanceIds: group.advanceIds || [],
        slots: actualSlots(group).map(player => ({ id: player.id, name: player.name }))
      }));
      assert(crowSemiSelectedCount === 3, `crow semi selected ${crowSemiSelectedCount}/3 ${JSON.stringify(crowSemiDebug)}`);
      const privateCrowSemi = structuredClone(exportState());
      createCrowFinalFromSemi();
      await wait(180);
      assert(state.finalRace?.type === "crowFinal", `crow final missing after ${crowSemiSelectedCount} semi winners`);
      const savedSemis = getStageResultRows().filter(row => row.단계 === "9강준결");
      assert(savedSemis.length === 9 && savedSemis.filter(row => row.결과 === "결승진출").length === 3,
        "crow final must retain the three completed semifinals");
      const crowGroup = getFinalGroups()[0];
      const recoveredCrowFinal = window.__mini4wdMergeNewerPublicRunningStateV278(privateCrowSemi, makePublicLivePayload(exportState())).finalRace;
      assert(getFinalGroups(recoveredCrowFinal).length === 1 && getFinalGroups(recoveredCrowFinal)[0].id === crowGroup.id,
        "recovering crow final retained old semifinal heats");
      const crowWinner = actualSlots(crowGroup)[0];
      const crowRankCounts = state.qualifierRounds.map(round => (round.crowFinalists || []).length);
      toggleFinalWinner(crowWinner.id, crowGroup.id);
      await wait(120);
      finishTournament();
      await wait(900);
      assert(historyCount() > historyBefore, "crow public history did not save");
      {
        const record = latestHistoryRecord();
        await summarize("crow", {
          winner: crowWinner.name,
          statusAfterFinish: state.tournament.status,
          historySaved: true,
          recordRows: Array.isArray(record?.rows) ? record.rows.length : 0,
          recordWinnerCount: Array.isArray(record?.winners) ? record.winners.length : 0,
          crowRanks: crowRankCounts
        });
      }

      // GGP: 60 eligible racers plus one racer holding nine independent monthly seeds.
      historyBefore = historyCount();
      await reset("ggp", 5, 61, { ggpSeeds: true, excludeFinalists: false });
      await ensureLease("qa-ggp");
      const seedPlayer = parseParticipants()[0];
      assert(state.qualifierRounds.length === 5, "GGP needs five rounds");
      assert(state.qualifierRounds.slice(1).every(round => !round.stages.length), "GGP pre-generated later rounds before exclusions");
      assert(getEligibleParticipants().length === 60, "GGP monthly seed was not excluded");
      const seedsSaved = JSON.stringify(state.tournament.ggpSeeds);
      updateGgpSeed(0, "remove");
      assert(JSON.stringify(state.tournament.ggpSeeds) === seedsSaved, "GGP seeds changed after start");
      startQualifierRound(2);
      assert(!state.qualifierRounds[2].stages.length, "GGP allowed skipping an unfinished round");
      const ggpCounts = [];
      for (let ri = 0; ri < 5; ri++) {
        if (!lastStage(ri)) startQualifierRound(ri);
        let stage = lastStage(ri);
        assert(stage.groups.length === Math.ceil(getEligibleParticipants().length / 5), "GGP qualifier must retain automatic group count");
        const excluded = new Set([seedPlayer.id, ...getGgpQualifiedPlayers().map(player => player.id)]);
        assert(stage.groups.flatMap(actualSlots).every(player => !excluded.has(player.id)), "GGP qualified player re-entered a later round");
        ggpCounts.push(stage.groups.flatMap(actualSlots).length);
        if (ri === 0) {
          createNextStage(ri);
          assert(lastStage(ri) === stage, "GGP advanced with unresolved races");
          const firstGroup = stage.groups[0];
          actualSlots(firstGroup).slice(0, 3).forEach(player => toggleAdvance(ri, 0, firstGroup.id, player.id));
          assert(firstGroup.advanceIds.length === 2, "GGP qualifier accepted three advances");
          firstGroup.advanceIds.slice().forEach(id => toggleAdvance(ri, 0, firstGroup.id, id));
        }
        for (let guard = 0; guard < 8; guard++) {
          stage = lastStage(ri);
          if (stage.type === "ggpSemi") assert(stage.groups.length === 5, "GGP round semifinal must have exactly five groups");
          const si = state.qualifierRounds[ri].stages.length - 1;
          const quota = ggpAdvanceLimit(stage.type);
          // Officials can finish the heats out of numerical order.
          const confirmationOrder = [...stage.groups].reverse();
          confirmationOrder.forEach(group => {
            actualSlots(group).slice(0, quota).forEach(player => toggleAdvance(ri, si, group.id, player.id));
            confirmGgpGroup(ri, si, group.id);
          });
          if (stage.type === "ggpRoundFinal") {
            assert(stage.groups.length === 1 && actualSlots(stage.groups[0]).length === 5, "GGP round final must receive five semifinal winners");
            confirmRoundFinalist(ri, { activateNext: true });
            assert(state.qualifierRounds[ri].ggpFinalists.length === 3, "GGP round did not qualify three racers");
            break;
          }
          let drawn, drawInput;
          const originalDraw = generateGgpStage;
          try {
            generateGgpStage = (...args) => {
              drawInput = args[0].map(p => p.id);
              const result = originalDraw(...args);
              drawn = JSON.parse(JSON.stringify(result.groups));
              return result;
            };
            createNextStage(ri);
          } finally { generateGgpStage = originalDraw; }
          assert(lastStage(ri) !== stage, "GGP next stage was not generated");
          const scheduled = lastStage(ri).groups;
          assert(JSON.stringify(drawInput) === JSON.stringify(getSelectedFromStage(stage).map(p => p.id)), "advancement order changed the draw input");
          const priorityIds = confirmationOrder.flatMap(g => g.advanceIds || []);
          const first = g => priorityIds.findIndex(id => g.slots.some(p => p.id === id));
          const expected = [...drawn].sort((a, b) => (first(a) < 0 ? Infinity : first(a)) - (first(b) < 0 ? Infinity : first(b)));
          // v308 rest rule: the previous stage's last heat may not open the new stage.
          const restIds = new Set(actualSlots([...stage.groups].filter(g => actualSlots(g).length).at(-1) || { slots: [] }).map(p => String(p.id)));
          const rests = g => actualSlots(g).some(p => restIds.has(String(p.id)));
          if (expected.length > 1 && rests(expected[0])) {
            const free = expected.findIndex(g => !rests(g));
            if (free > 0) expected.unshift(...expected.splice(free, 1));
          }
          assert(JSON.stringify(scheduled.map(g => [g.id, g.slots])) === JSON.stringify(expected.map(g => [g.id, g.slots])),
            "GGP schedule must move whole drawn groups in advancement order");
          if (stage.type === "ggpQualifier") {
            const stored = normalizeImportedState(exportState()).qualifierRounds[ri].stages[si];
            const live = makePublicStatePayload(exportState()).qualifierRounds[ri].stages[si];
            assert([stored, live].every(s => confirmationOrder.every((g, i) => s.groups.find(x => x.id === g.id)?.confirmationOrder === i + 1)), "GGP confirmation order lost on restore or LIVE");
          }
        }
      }
      assert(JSON.stringify(ggpCounts) === JSON.stringify([60,57,54,51,48]), `GGP exclusion counts wrong: ${ggpCounts}`);
      assert(new Set(getGgpQualifiedPlayers().map(player => player.id)).size === 15, "GGP qualifiers duplicated");
      createFinalRace();
      assert(state.finalRace.type === "ggpSemiFinal" && getFinalGroups().length === 5, "GGP final semifinal must have exactly five groups");
      assert(getFinalGroups().flatMap(actualSlots).length === 24, "GGP final semifinal lost slots");
      assert(new Set(getFinalGroups().flatMap(actualSlots).map(player => player.id)).size === 24, "GGP multiple seeds collapsed to one ID");
      getGgpSeeds().forEach(seed => assert(getFinalGroups().find(g => g.name === `최종 준결승 ${seed.group}조`).slots[seed.lane - 1].sourcePlayerId === seedPlayer.id, "GGP reserved seed moved"));
      const qualifierPriority = getGgpQualifiedPlayers().map(p => p.id);
      const firstInHeat = getFinalGroups().map(g => qualifierPriority.findIndex(id => actualSlots(g).some(p => p.id === id)))
        .map(index => index < 0 ? Infinity : index);
      assert(firstInHeat.every((first, i) => i === 0 || firstInHeat[i - 1] <= first), "GGP seeded semifinal heats ignored advancement order");
      assert(!isTournamentFinalResultReady(), "GGP semifinal can finish tournament");
      const privateSemi = JSON.parse(JSON.stringify(exportState()));
      state = normalizeImportedState(privateSemi);
      assert(getFinalGroups().length === 5 && getGgpQualifiedPlayers().length === 15, "GGP restore lost qualifiers or seeds");
      getFinalGroups().forEach(group => {
        toggleFinalWinner(actualSlots(group)[0].id, group.id);
        confirmGgpGroup(-1, 0, group.id);
      });
      const publicSemi = makePublicStatePayload(exportState());
      assert(publicSemi.qualifierRounds.every(round => round.ggpFinalists.length === 3), "GGP public DTO lost qualifiers");
      assert(!JSON.stringify(publicSemi).includes("sourcePlayerId") && !JSON.stringify(publicSemi).includes("ggpSeeds"), "GGP private seed data leaked");
      assert(!JSON.stringify(publicSemi).includes(seedPlayer.id), "GGP private IDs leaked");
      createGgpFinalFromSemi();
      assert(state.finalRace.type === "ggpFinal" && actualSlots(state.finalRace.group).length === 5, "GGP final did not receive five winners");
      const publicFinal = makePublicLivePayload(exportState());
      const recovered = window.__mini4wdMergeNewerPublicRunningStateV278(privateSemi, publicFinal);
      assert(!recovered.finalRace.groups && recovered.finalRace.semiGroups.length === 5, "GGP recovered final retained stale semifinal groups");
      assert(recovered.finalRace.semiGroups.flatMap(actualSlots).every(player => !player.id.startsWith("pub-")), "GGP recovery lost private entry IDs");
      toggleFinalWinner(actualSlots(state.finalRace.group)[0].id, state.finalRace.group.id);
      assert(!isTournamentFinalResultReady(), "GGP final finished before explicit result confirmation");
      confirmGgpGroup(-1, 0, state.finalRace.group.id);
      assert(isTournamentFinalResultReady(), "GGP final confirmation missing");
      const ggpRows = getStageResultRows();
      assert(ggpRows.filter(row => row.단계 === "GGP최종준결").length === 25, "GGP result export lost semifinal history");
      assert(ggpRows.filter(row => /GGP [123]위/.test(row.결과)).length === 15, "GGP round ranking export missing");
      await wait(180);
      await finishTournament();
      await wait(900);
      assert(historyCount() > historyBefore, "GGP public history did not save");
      await summarize("ggp", { ggpCounts, seeds: 9, qualified: 15, historySaved: true });

      // No qualifiers / fewer finishers must not strand the tournament.
      await reset("ggp", 5, 4);
      for (let ri = 0; ri < 5; ri++) {
        if (!lastStage(ri)) startQualifierRound(ri);
        const stage = lastStage(ri);
        stage.groups.forEach(group => confirmGgpGroup(ri, 0, group.id));
        if (ri === 0) {
          // v352: a GGP heat confirmed with everyone out can be re-raced; the confirmation is undone.
          const g = stage.groups[0];
          assert(g.ggpResultConfirmed && rerunGroupV352(0, 0, g.id, { skipConfirm: true }) === true, "GGP rerun refused");
          assert(g.ggpResultConfirmed === false && g.rerunCount === 1, "GGP rerun did not reopen the heat");
          confirmGgpGroup(0, 0, g.id);
        }
        createNextStage(ri);
        assert(isRoundNoFinalistV275(state.qualifierRounds[ri]), "GGP all-out round not completed");
      }
      assert(getEligibleParticipants().length === 4, "GGP course-out permanently withdrew entrants");
      createFinalRace();
      assert(getFinalGroups().length === 5, "GGP empty final semifinal lost fixed five groups");
      assert(getFinalGroups().every(g => g.ggpResultConfirmed), "empty GGP final semifinal heats require manual confirmation");
      createGgpFinalFromSemi();
      assert(isTournamentFinalResultReady() && getFinalWinners().length === 0, "GGP all-out final cannot finish without invented winner");
      await wait(180);
      await finishTournament();
      await wait(900);
      algorithmChecks.ggpAllOut = true;
      algorithmChecks.ggpSeedPlacementAndExclusion = true;
      modes.push("ggp");
      return { ok: true, modes, summaries, alerts, algorithmChecks };
    } finally {
      window.alert = originalAlert;
      window.confirm = originalConfirm;
    }
  });

  await page.close();
  return { viewport, failures, result };
}

async function runGgpUi(browser, viewport) {
  const page = await browser.newPage({ viewport });
  const failures = [];
  await installNetworkStubs(page);
  page.on("pageerror", error => failures.push(error.message));
  page.on("dialog", dialog => dialog.accept());
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.getAttribute("data-ui-surface") === "operator");
  await page.evaluate(() => {
    state = makeInitialState(3);
    state.inputText = Array.from({ length: 61 }, (_, i) => `GGP선수${i + 1}/테스트`).join("\n");
    state.tournament.name = "GGP UI QA";
    state.tournament.venue = "QA Venue";
    renderOperator();
  });
  await page.getByRole("button", { name: "GGP 최종전", exact: true }).click();
  await page.getByRole("button", { name: "시드 추가", exact: true }).click();
  await page.getByRole("button", { name: "시드 추가", exact: true }).click();
  await page.getByLabel("시드 2 조", { exact: true }).selectOption("5");
  await page.getByLabel("시드 2 레인", { exact: true }).selectOption("5");
  await page.getByLabel("시드 1 조", { exact: true }).selectOption("5");
  await page.getByLabel("시드 1 레인", { exact: true }).selectOption("5");
  const duplicateBlocked = await page.evaluate(() => Boolean(validateGgpSeeds()));
  if (!duplicateBlocked) failures.push("GGP duplicate seed placement accepted");
  await page.getByLabel("시드 1 조", { exact: true }).selectOption("1");
  await page.getByLabel("시드 1 레인", { exact: true }).selectOption("1");
  const screenshotDir = require("os").tmpdir();
  await page.locator(".ggp-seeds").screenshot({ path: path.join(screenshotDir, `mtm-ggp-seeds-${viewport.width}.png`) });
  const draftCheck = await page.evaluate(() => ({
    lanes: state.settings.laneCount,
    seeds: state.tournament.ggpSeeds.length,
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
    rowOverflow: [...document.querySelectorAll(".ggp-seed-row")].some(row => row.scrollWidth > row.clientWidth + 1)
  }));
  if (draftCheck.lanes !== 5 || draftCheck.seeds !== 2 || draftCheck.overflow || draftCheck.rowOverflow) failures.push(`GGP seed UI failed: ${JSON.stringify(draftCheck)}`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.getAttribute("data-ui-surface") === "operator");
  const restored = await page.evaluate(() => state.settings.matchMode === "ggp" && state.tournament.ggpSeeds?.length === 2 && state.tournament.ggpSeeds[1].group === 5 && state.tournament.ggpSeeds[1].lane === 5);
  if (!restored) failures.push("GGP seed assignments lost on actual reload");
  await page.evaluate(async () => {
    await startTournamentAsync();
    if (state.tournament.status !== "running") throw new Error("GGP UI tournament did not start");
  });
  const roundSemiCheck = await page.evaluate(() => {
    const players = getEligibleParticipants();
    const round = state.qualifierRounds[0];
    const matrix = [1, 2, 4, 5, 6, 9, 10, 11, 24, 25].map(count => {
      const source = players.slice(0, count);
      const stage = generateGgpStage(source, round, "ggpSemi");
      const actual = stage.groups.flatMap(group => group.slots.filter(player => !player.isEmptyLane));
      return {
        count, groups: stage.groups.length,
        preserved: actual.length === count && new Set(actual.map(player => player.id)).size === count && source.every(player => actual.some(slot => slot.id === player.id)),
        lanes: stage.groups.every(group => group.slots.length === 5 && new Set(group.slots.map(player => player.lane)).size === 5),
        emptyConfirmed: stage.groups.filter(group => group.slots.every(player => player.isEmptyLane)).every(group => group.ggpResultConfirmed)
      };
    });
    // Reject an oversized semifinal without losing any source results or adding a sixth group.
    const oversized = generateGgpStage(Array.from({ length: 65 }, (_, i) => ({ id: `overflow-${i}`, name: `초과${i}` })), round, "ggpQualifier");
    oversized.groups.forEach(group => { group.advanceIds = group.slots.filter(player => !player.isEmptyLane).slice(0, 2).map(player => player.id); group.ggpResultConfirmed = true; });
    const originalStages = round.stages;
    round.stages = [oversized];
    const before = JSON.stringify(round.stages);
    createGgpNextStage(0);
    const overflowRejected = JSON.stringify(round.stages) === before;
    round.stages = originalStages;
    const qualifier = round.stages[0];
    const qualifierGroups = qualifier.groups.length;
    qualifier.groups.forEach(group => {
      group.slots.filter(player => !player.isEmptyLane).slice(0, 2).forEach(player => toggleAdvance(0, 0, group.id, player.id));
      confirmGgpGroup(0, 0, group.id);
    });
    const expectedIds = new Set(getSelectedFromStage(qualifier).map(player => player.id));
    createGgpNextStage(0);
    const semi = round.stages[1];
    const publicStage = makePublicStatePayload(exportState()).qualifierRounds[0].stages[1];
    const restoredStage = normalizeImportedState(exportState()).qualifierRounds[0].stages[1];
    return { matrix, overflowRejected, qualifierGroups, semiGroups: semi.groups.length, allAdvanced: semi.groups.flatMap(group => group.slots.filter(player => !player.isEmptyLane)).length === expectedIds.size && semi.groups.every(group => group.slots.every(player => player.isEmptyLane || expectedIds.has(player.id))), publicGroups: publicStage.groups.length, restoredGroups: restoredStage.groups.length };
  });
  if (roundSemiCheck.matrix.some(item => item.groups !== 5 || !item.preserved || !item.lanes || !item.emptyConfirmed) || !roundSemiCheck.overflowRejected || roundSemiCheck.qualifierGroups !== 12 || roundSemiCheck.semiGroups !== 5 || !roundSemiCheck.allAdvanced || roundSemiCheck.publicGroups !== 5 || roundSemiCheck.restoredGroups !== 5) failures.push(`GGP fixed round semifinals failed: ${JSON.stringify(roundSemiCheck)}`);
  await page.locator(".current-stage").screenshot({ path: path.join(screenshotDir, `mtm-ggp-round-semi-${viewport.width}.png`) });
  // RTDB removes empty arrays/nulls, unlike JSON.stringify and the in-memory stub.
  const remoteRecovery = await page.evaluate(() => {
    function serverValue(value) {
      if (value == null) return undefined;
      if (typeof value !== "object") return value;
      const entries = Object.entries(value).map(([key, item]) => [key, serverValue(item)]).filter(([, item]) => item !== undefined);
      if (!entries.length) return undefined;
      return Array.isArray(value) ? entries.map(([, item]) => item) : Object.fromEntries(entries);
    }
    const round = state.qualifierRounds[0];
    round.stages[1].groups.forEach(group => {
      const winner = group.slots.find(player => !player.isEmptyLane);
      if (winner) toggleAdvance(0, 1, group.id, winner.id);
      confirmGgpGroup(0, 1, group.id);
    });
    createGgpNextStage(0);
    const before = exportState();
    const remote = serverValue(before);
    const rawBefore = JSON.stringify(remote);
    const omitted = !Object.hasOwn(remote.qualifierRounds[1], "stages")
      && !Object.hasOwn(remote.qualifierRounds[0].stages[2].groups[0], "advanceIds");
    applyAuthoritativeTournamentStateV278(state.tournament.liveId, remote);
    renderOperator();
    const final = state.qualifierRounds[0].stages[2];
    const finalIds = final.groups[0].slots.filter(player => !player.isEmptyLane).map(player => player.id);
    const preserved = JSON.stringify(state.qualifierRounds[0].stages[0]) === JSON.stringify(before.qualifierRounds[0].stages[0])
      && finalIds.length === 5 && !final.groups[0].advanceIds.length && !final.groups[0].ggpResultConfirmed;
    const emptyRounds = state.qualifierRounds.slice(1).every(item => item.stages.length === 0 && getRoundStatus(item) === "미진행");
    const sourceUnchanged = JSON.stringify(remote) === rawBefore;
    localStorage.setItem(STORAGE_KEY, rawBefore);
    state = makeInitialState(3);
    persistedStateLoadedV95 = false;
    const localRestored = restorePersistedStateV95() && state.settings.matchMode === "ggp"
      && state.qualifierRounds[0].stages[2].groups[0].slots.length === 5
      && state.qualifierRounds.slice(1).every(item => item.stages.length === 0);
    renderOperator();
    const publicState = serverValue(makePublicStatePayload(exportState()));
    // An undo can clear every result. RTDB omits those keys from the newer full snapshot.
    const stale = structuredClone(before);
    const staleRound = stale.qualifierRounds[0];
    const staleGroup = staleRound.stages[2].groups[0];
    const winner = staleGroup.slots[0];
    staleGroup.advanceIds = [winner.id];
    staleGroup.points = { [winner.id]: 3 };
    staleRound.finalist = winner;
    staleRound.ggpFinalists = [winner];
    staleRound.crowFinalists = [winner];
    stale.qualifierRounds[1].stages = [structuredClone(staleRound.stages[0])];
    stale.finalRace = { id: "old-final", type: "final", group: staleGroup };
    const recovered = window.__mini4wdMergeNewerPublicRunningStateV278(stale, publicState);
    const recoveredRound = recovered.qualifierRounds[0];
    const recoveredGroup = recoveredRound.stages[2].groups[0];
    const undoRecovered = !recovered.finalRace && !recoveredRound.finalist && !recoveredRound.ggpFinalists.length
      && !recoveredRound.crowFinalists.length && !recovered.qualifierRounds[1].stages.length
      && !recoveredGroup.advanceIds.length && !Object.keys(recoveredGroup.points || {}).length
      && recoveredGroup.slots[0].id === winner.id && recoveredRound.stages[1].groups.every(g => g.advanceIds.length === 1);
    renderMobileSnapshot(publicState);
    const viewerRendered = document.body.innerText.includes("라운드 결승");
    renderOperator();
    const finalGroup = final.groups[0];
    finalIds.slice(0, 3).forEach(id => toggleAdvance(0, 2, finalGroup.id, id));
    confirmGgpGroup(0, 2, finalGroup.id);
    createGgpNextStage(0);
    const continued = state.qualifierRounds[0].ggpFinalists.length === 3 && state.qualifierRounds[1].stages.length === 1
      && !state.qualifierRounds[1].stages[0].groups.some(group => group.slots.some(player => finalIds.slice(0, 3).includes(player.id)));
    applyAuthoritativeTournamentStateV278(before.tournament.liveId, before);
    renderOperator();
    return { omitted, preserved, emptyRounds, sourceUnchanged, localRestored, viewerRendered, continued, undoRecovered };
  });
  if (Object.values(remoteRecovery).some(value => !value)) failures.push(`GGP RTDB recovery failed: ${JSON.stringify(remoteRecovery)}`);
  // Exercise the actual lane buttons in every GGP round final, including occupied and empty lanes.
  const laneChecks = [];
  for (let roundIndex = 0; roundIndex < 5; roundIndex++) {
    const fixture = await page.evaluate(ri => {
      state.qualifierRounds.forEach((round, i) => {
        round.finalist = null; round.ggpFinalists = [];
        round.noFinalist = i < ri; round.finalistStatus = i < ri ? "none" : "";
        if (i >= ri) round.stages = [];
      });
      const round = state.qualifierRounds[ri];
      const players = getEligibleParticipants().slice(0, 3);
      const stage = generateGgpStage(players, round, "ggpRoundFinal");
      round.stages = [stage];
      const group = stage.groups[0];
      const racer = group.slots.find(player => !player.isEmptyLane);
      const opponent = group.slots.find(player => !player.isEmptyLane && player.id !== racer.id);
      const empty = group.slots.find(player => player.isEmptyLane);
      group.advanceIds = [racer.id];
      activeRoundIndex = ri; state.broadcast = { mode: "stage", roundIndex: ri, stageIndex: 0 };
      saveLiveState(); renderOperator();
      return { roundIndex: ri, groupId: group.id, id: racer.id, name: racer.name, lane: racer.lane, opponentId: opponent.id, targetLane: opponent.lane, emptyLane: empty.lane };
    }, roundIndex);
    const picker = () => page.locator(".current-stage").getByRole("group", { name: `${fixture.name} 레인 지정`, exact: true });
    await picker().getByRole("button", { name: `${fixture.targetLane}레인 지정`, exact: true }).click();
    const swapped = await page.evaluate(f => {
      const group = state.qualifierRounds[f.roundIndex].stages[0].groups[0];
      const undo = loadOperatorUndoSnapshotV266();
      return group.slots.find(p => p.id === f.id).lane === f.targetLane
        && group.slots.find(p => p.id === f.opponentId).lane === f.lane
        && group.advanceIds[0] === f.id
        && undo?.label === "라운드 결승 레인 변경"
        && undo.state.qualifierRounds[f.roundIndex].stages[0].groups[0].slots.find(p => p.id === f.id).lane === f.lane;
    }, fixture);
    if (!swapped) failures.push(`GGP round ${roundIndex + 1} lane swap / undo snapshot failed`);
    await picker().getByRole("button", { name: `${fixture.emptyLane}레인 지정`, exact: true }).click();
    // Local writes are intentionally debounced; wait for the persisted state, not a fixed delay.
    await page.waitForFunction(f => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      return saved?.qualifierRounds[f.roundIndex]?.stages[0]?.groups[0]?.slots.find(p => p.id === f.id)?.lane === f.emptyLane;
    }, fixture);
    const emptyAndSaved = await page.evaluate(f => {
      const group = state.qualifierRounds[f.roundIndex].stages[0].groups[0];
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      const publicState = makePublicStatePayload(exportState());
      const before = JSON.stringify(group.slots);
      [0, 6, 1.5, "bad"].forEach(lane => forceStageLane(f.roundIndex, 0, f.groupId, f.id, lane));
      return {
        invalidRejected: JSON.stringify(group.slots) === before,
        actualLane: group.slots.find(p => p.id === f.id).lane,
        targetEmpty: Boolean(group.slots.find(p => p.lane === f.targetLane).isEmptyLane),
        savedLane: saved.qualifierRounds[f.roundIndex].stages[0].groups[0].slots.find(p => p.id === f.id).lane,
        publicLane: publicState.qualifierRounds[f.roundIndex].stages[0].groups[0].slots.find(p => p.name === f.name).lane,
        expected: f.emptyLane,
        unique: new Set(group.slots.map(p => p.lane)).size === 5
      };
    }, fixture);
    if (!emptyAndSaved.invalidRejected || !emptyAndSaved.targetEmpty || !emptyAndSaved.unique || emptyAndSaved.actualLane !== emptyAndSaved.expected || emptyAndSaved.savedLane !== emptyAndSaved.expected || emptyAndSaved.publicLane !== emptyAndSaved.expected) failures.push(`GGP round ${roundIndex + 1} empty lane / persistence / validation failed`);
    laneChecks.push({ roundIndex, swapped, emptyAndSaved });
    if (roundIndex === 4) await page.locator(".current-stage").screenshot({ path: path.join(screenshotDir, `mtm-ggp-round-lanes-${viewport.width}.png`) });
  }
  await page.evaluate(() => {
    // Build completed round fixtures to inspect final surfaces.
    state.qualifierRounds.forEach((round, index) => {
      round.noFinalist = true;
      round.finalistStatus = "none";
    });
    createFinalRace();
  });
  await page.locator(".final-box").scrollIntoViewIfNeeded();
  await page.locator(".final-box").screenshot({ path: path.join(screenshotDir, `mtm-ggp-semi-${viewport.width}.png`) });
  const finalCheck = await page.evaluate(() => {
    const groups = getFinalGroups();
    return { count: groups.length, overflow: document.documentElement.scrollWidth > innerWidth + 1, seedPlaces: [groups[0].slots[0].name, groups[4].slots[4].name] };
  });
  if (finalCheck.count !== 5 || finalCheck.overflow || finalCheck.seedPlaces.some(name => name !== "GGP선수1")) failures.push(`GGP semifinal UI failed: ${JSON.stringify(finalCheck)}`);
  // No production endpoint is used: keep the same stub database over a real reload.
  const store = await page.evaluate(() => {
    flushStateBeforeUnloadV95("qa-ggp-reload");
    return JSON.parse(JSON.stringify(window.__qaFirebaseStore));
  });
  await page.addInitScript(value => { window.__qaGgpRestoredStore = value; }, store);
  await page.route("**/*", route => {
    if (/gstatic\.com\/firebasejs/.test(route.request().url())) return route.fulfill({ status: 200, contentType: "application/javascript", body: firebaseStub.replace("const listeners = [];", "Object.assign(store, window.__qaGgpRestoredStore || {}); const listeners = [];") });
    return route.fallback();
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.getAttribute("data-ui-surface") === "operator");
  const liveRestore = await page.evaluate(() => state.finalRace?.type === "ggpSemiFinal" && getFinalGroups().length === 5 && state.tournament.ggpSeeds?.length === 2);
  if (!liveRestore) failures.push("GGP running semifinal lost on reload");
  const publicPayload = await page.evaluate(() => makePublicLivePayload(exportState()));
  // Render the same allowlisted data on the viewer; no operator seed controls may appear.
  await page.evaluate(payload => { renderMobileSnapshot(payload.state); }, publicPayload);
  const viewerCheck = await page.evaluate(() => ({ seedControls: document.querySelectorAll(".ggp-seeds").length, text: document.body.innerText.includes("GGP 최종 준결승"), overflow: document.documentElement.scrollWidth > innerWidth + 1 }));
  if (viewerCheck.seedControls || !viewerCheck.text || viewerCheck.overflow) failures.push(`GGP viewer failed: ${JSON.stringify(viewerCheck)}`);
  await page.screenshot({ path: path.join(screenshotDir, `mtm-ggp-viewer-${viewport.width}.png`), fullPage: true });
  const finalLaneFixture = await page.evaluate(async () => {
    renderOperator();
    await window.claimOperationLeaseV178("qa-ggp-final-lanes", true);
    getFinalGroups().forEach(group => {
      const player = group.slots.find(p => !p.isEmptyLane);
      if (player) toggleFinalWinner(player.id, group.id);
      confirmGgpGroup(-1, 0, group.id);
    });
    createGgpFinalFromSemi();
    const group = state.finalRace.group;
    const racers = group.slots.filter(p => !p.isEmptyLane);
    const racer = racers[0], opponent = racers[1];
    return { id: racer.id, lane: racer.lane, otherId: opponent.id, targetLane: opponent.lane, groupId: group.id };
  });
  // Two monthly seeds belong to the same racer, so select by the unique entry's current lane.
  const finalPicker = page.locator(".final-box .slot").filter({ has: page.locator(`.final-lane-tools button[aria-label="${finalLaneFixture.lane}레인 지정"][aria-pressed="true"]`) }).locator(".final-lane-tools");
  await finalPicker.getByRole("button", { name: `${finalLaneFixture.targetLane}레인 지정`, exact: true }).click();
  const finalLaneCheck = await page.evaluate(f => {
    const group = state.finalRace.group;
    const before = JSON.stringify(group.slots);
    [0,6,1.5,"bad"].forEach(lane => forceFinalLane(f.groupId, f.id, lane));
    const exported = normalizeImportedState(JSON.parse(JSON.stringify(exportState())));
    return JSON.stringify(group.slots) === before && group.slots.find(p => p.id === f.id).lane === f.targetLane
      && group.slots.find(p => p.id === f.otherId).lane === f.lane
      && loadOperatorUndoSnapshotV266()?.label === "결승 레인 변경"
      && exported.finalRace.group.slots.find(p => p.id === f.id).lane === f.targetLane
      && new Set(group.slots.map(p => p.lane)).size === 5;
  }, finalLaneFixture);
  if (!finalLaneCheck) failures.push("GGP final lane swap / persistence / validation failed");
  await page.locator(".final-box").screenshot({ path: path.join(screenshotDir, `mtm-ggp-final-lanes-${viewport.width}.png`) });
  const laneUiOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  if (laneUiOverflow) failures.push("GGP lane controls overflow");
  const laneUndoRestored = await page.evaluate(async f => {
    await forceLiveBroadcastSync("qa-final-lane-before-undo");
    await restoreOperatorUndoV266();
    return state.finalRace?.group?.slots.find(p => p.id === f.id)?.lane === f.lane
      && state.finalRace.group.slots.find(p => p.id === f.otherId)?.lane === f.targetLane;
  }, finalLaneFixture);
  if (!laneUndoRestored) failures.push("GGP final lane change did not undo");
  await page.close();
  return { viewport, failures, result: { ok: failures.length === 0, ggpUi: true, draftCheck, roundSemiCheck, remoteRecovery, finalCheck, liveRestore, viewerCheck, laneChecks, finalLaneCheck, laneUiOverflow, laneUndoRestored } };
}

async function main() {
  const meta = readBuildMeta();
  const server = await startServer();
  const launchOptions = { headless: true };
  const executablePath = browserPath();
  if (executablePath) launchOptions.executablePath = executablePath;
  const browser = await playwright.chromium.launch(launchOptions);
  try {
    const viewports = [
      { width: 1365, height: 900 },
      { width: 390, height: 844 }
    ];
    const results = [];
    for (const viewport of viewports) {
      if (!process.env.MINI4WD_QA_GGP_UI_ONLY) results.push(await runViewport(browser, viewport));
    }
    for (const viewport of [...viewports, { width: 320, height: 720 }]) results.push(await runGgpUi(browser, viewport));
    const failed = results.reduce((count, item) => count + item.failures.length + (item.result?.ok ? 0 : 1), 0);
    const output = {
      version: meta.version,
      label: meta.label,
      checked: results.length,
      failed,
      results
    };
    console.log(JSON.stringify(output, null, 2));
    if (failed) process.exit(1);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
