    const MINI4WD_FALLBACK_SURFACES = [
      "operator", "admin-accounts", "admin-matches", "dashboard",
      "player-management", "mobile-live", "tv-live", "live-lobby",
      "login", "restricted", "print", "error"
    ];
    const MINI4WD_FALLBACK_PAGE_CLASSES = [
      "ui-page-operator", "ui-page-db", "ui-page-admin", "ui-page-dashboard",
      "ui-page-live-lobby", "ui-page-mobile-live", "ui-page-tv-live", "ui-page-login",
      "ui-page-print", "ui-page-restricted", "ui-page-error"
    ];
    const RTDB_WRITE_PROTOCOL_V279 = 279;
    const MINI4WD_BUILD = window.MINI4WD_BUILD_META || {
      version: 293,
      label: "BUILD v293 GGP FIVE SEMIFINAL GROUPS",
      rulesChanged: false,
      surfaces: MINI4WD_FALLBACK_SURFACES,
      pageClasses: MINI4WD_FALLBACK_PAGE_CLASSES
    };
    const MINI4WD_BUILD_LABEL = MINI4WD_BUILD.label || "BUILD v293 GGP FIVE SEMIFINAL GROUPS";
    const MINI4WD_SURFACES = Array.isArray(MINI4WD_BUILD.surfaces) && MINI4WD_BUILD.surfaces.length
      ? Array.from(MINI4WD_BUILD.surfaces)
      : MINI4WD_FALLBACK_SURFACES;
    const MINI4WD_SURFACE_CLASSES = MINI4WD_SURFACES.map(surface => `surface-${surface}`);
    const MINI4WD_PAGE_CLASSES = Array.isArray(MINI4WD_BUILD.pageClasses) && MINI4WD_BUILD.pageClasses.length
      ? Array.from(MINI4WD_BUILD.pageClasses)
      : MINI4WD_FALLBACK_PAGE_CLASSES;

    function mini4wdBuildLabel() {
      return MINI4WD_BUILD_LABEL;
    }

    function mini4wdBuildScopes() {
      return Array.from(MINI4WD_SURFACES);
    }

    let firebaseServerTimeOffsetV279 = 0;
    let firebaseServerTimeOffsetFetchedAtV279 = 0;
    let firebaseServerTimeOffsetRefreshV279 = null;
    let state = makeInitialState(3);
    let activeRoundIndex = 0;
    let tvState = null;
    let tvPage = 0;
    const tvGroupsPerPage = 4;
    let dbSelectedIds = new Set();
    let dbSearchText = "";
    let dbTeamFilter = "전체";
    let dbStatusFilter = "전체";
    let dbSortField = localStorage.getItem("mini4wdDbSortField") || "createdAt";
    let dbSortDir = localStorage.getItem("mini4wdDbSortDir") || "desc";

    let firebaseApp = null;
    let firebaseDb = null;
    let firebaseTournamentId = DEFAULT_TOURNAMENT_ID;
    let firebaseSaveTimer = null;
    let firebaseApplyingRemote = false;
    let firebaseOnline = false;


    const app = document.getElementById("app");

    function handleAppDelegatedClick(event) {
      const control = event.target?.closest?.("[data-app-action]");
      if (!control || !app.contains(control)) return;
      if (control.dataset.appAction === "delete-admin-tournament-record") {
        deleteAdminTournamentRecord(control.dataset.recordId || "", control.dataset.venueId || "");
        return;
      }
      if (control.dataset.appAction === "delete-dashboard-record") {
        deleteDashboardRecordV345(control.dataset.recordId || "", control.dataset.venueId || "");
        return;
      }
      if (control.dataset.appAction === "set-dashboard-record-kind") {
        setRecordKindV350(control.dataset.recordId || "", control.dataset.venueId || "", control.dataset.kind || "normal");
        return;
      }
      if (control.dataset.appAction === "open-live-viewer") {
        openLiveViewerV89(control.dataset.liveView || "", control.dataset.liveId || "");
      }
    }

    app.addEventListener("click", handleAppDelegatedClick);

    function makeInitialState(laneCount) {
      return {
        inputText: SAMPLE_TEXT,
        settings: {
          laneCount,
          matchMode: "basic",
          avoidance: "none",
          rematchAvoidance: "medium",
          forcedGroupCount: "",
          excludeFinalists: true,
          sameLanePrevention: false,
          nextGroupSize: "",
          firebaseAutoSave: false
        },
        tournament: {
          name: "",
          venue: "",
          raceClass: "오픈",
          status: "draft",
          startedAtISO: "",
          startedAtDisplay: "",
          endedAtISO: "",
          endedAtDisplay: "",
          liveStopped: false
        },
        activeRoundIndex: 0,
        broadcast: {
          mode: "stage",
          roundIndex: 0,
          stageIndex: 0
        },
        qualifierRounds: makeQualifierRounds(laneCount, "basic"),
        finalRace: null,
        updatedAt: firebaseServerNowV279()
      };
    }

    function makeQualifierRounds(laneCount, matchMode = "basic") {
      if (normalizeMatchMode(matchMode) === "points5Tree") {
        return [{
          id: "qr-1",
          index: 1,
          title: "포인트전 5회 트리타기",
          stagePlan: [],
          stages: [],
          finalist: null
        }];
      }
      if (matchMode === "revival") {
        return [{
          id: "revival-main",
          index: 1,
          title: "패자부활 토너먼트",
          stagePlan: [],
          stages: [],
          finalist: null
        }];
      }

      return Array.from({ length: matchMode === "ggp" ? 5 : laneCount }, (_, index) => ({
        id: `qr-${index + 1}`,
        index: index + 1,
        title: `${index + 1}차 라운드`,
        stagePlan: [],
        stages: [],
        finalist: null
      }));
    }    function saveLiveState() {
      ensureStateDefaults();
      state.updatedAt = firebaseServerNowV279();
      state.activeRoundIndex = activeRoundIndex;
      if (state.tournament.status === "running") {
        state.settings.firebaseAutoSave = true;
        activateAutoLiveSession();
      }
      persistCurrentState();
      createAutoSnapshot("자동 저장");
      if (state.tournament.status === "running") queueFirebaseSave();
    }

function shuffle(array) {
      const result = [...array];
      for (let i = result.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    }

    function collectLaneHistory() {
      const history = new Map();

      function addPlayer(player) {
        if (!player || !player.id || !player.lane || player.isEmptyLane) return;
        const key = `${player.id}|${player.lane}`;
        history.set(key, (history.get(key) || 0) + 1);
      }

      state.qualifierRounds.forEach(round => {
        (round.stages || []).forEach(stage => {
          (stage.groups || []).forEach(group => {
            (group.slots || []).forEach(addPlayer);
          });
        });
      });

      const finalGroups = Array.isArray(state.finalRace?.groups)
        ? state.finalRace.groups
        : [state.finalRace?.group].filter(Boolean);
      finalGroups.forEach(group => (group?.slots || []).forEach(addPlayer));

      return history;
    }

    function makeLaneOrders(lanes, length) {
      const result = [];

      function backtrack(current, used) {
        if (current.length === length) {
          result.push([...current]);
          return;
        }

        shuffle(lanes).forEach(lane => {
          if (used.has(lane)) return;
          used.add(lane);
          current.push(lane);
          backtrack(current, used);
          current.pop();
          used.delete(lane);
        });
      }

      backtrack([], new Set());
      return result;
    }

    function assignLanes(players, laneCount) {
      const lanes = Array.from({ length: laneCount }, (_, index) => index + 1);
      const shuffledPlayers = shuffle(players);
      let assignedPlayers = [];

      if (!state.settings.sameLanePrevention) {
        const laneNumbers = shuffle(lanes).slice(0, players.length);
        assignedPlayers = shuffledPlayers.map((player, index) => ({ ...player, lane: laneNumbers[index] }));
      } else {
        const history = collectLaneHistory();
        const laneOrders = makeLaneOrders(lanes, shuffledPlayers.length);
        let bestOrder = laneOrders[0] || lanes.slice(0, shuffledPlayers.length);
        let bestScore = Number.POSITIVE_INFINITY;

        laneOrders.forEach(order => {
          const score = order.reduce((sum, lane, index) => {
            const player = shuffledPlayers[index];
            return sum + ((history.get(`${player.id}|${lane}`) || 0) * 100);
          }, 0);

          if (score < bestScore || (score === bestScore && Math.random() < 0.5)) {
            bestScore = score;
            bestOrder = order;
          }
        });

        assignedPlayers = shuffledPlayers.map((player, index) => ({ ...player, lane: bestOrder[index] }));
      }

      const assignedByLane = new Map(assignedPlayers.map(player => [player.lane, player]));

      return lanes.map(lane => assignedByLane.get(lane) || {
        id: `empty-lane-${lane}-${Math.random().toString(36).slice(2, 8)}`,
        name: "빈 레인",
        team: "",
        lane,
        isEmptyLane: true
      });
    }

    function calculateGroupCountV280(playerCount, laneCount, targetGroupSize, forcedGroupCount = null) {
      const count = Math.max(0, Number(playerCount) || 0);
      const lanes = Math.max(2, Number(laneCount) || 2);
      const target = Math.max(2, Math.min(lanes, Number(targetGroupSize) || lanes));
      const forced = Number.isInteger(Number(forcedGroupCount)) && Number(forcedGroupCount) > 0
        ? Number(forcedGroupCount)
        : null;
      if (count <= 1) return count;

      const minGroups = Math.ceil(count / lanes);
      const maxGroupsWithoutSingle = Math.max(1, Math.floor(count / 2));
      const requested = forced || Math.ceil(count / target);
      const planned = Math.max(minGroups, Math.min(requested, maxGroupsWithoutSingle));
      if (forced || !isCrowModeSafeV365()) return planned;
      return pickCrowGroupCountV365(count, lanes, planned, minGroups, maxGroupsWithoutSingle);
    }

    // v365: 9강 mode needs 3 players in every round final (1~3위). With one winner per group,
    // some counts (e.g. 100 or 30 on 3 lanes) narrow down to a 2-player final, so pick the group
    // count closest to the normal plan that can still end in a final of at least 3 players.
    const crowReachMemoV365 = new Map();

    function isCrowModeSafeV365() {
      try {
        return state?.settings?.matchMode === "crow";
      } catch {
        return false;
      }
    }

    function canReachCrowFinalV365(count, lanes) {
      if (count < 3) return false;
      if (count <= lanes) return true;
      const key = `${lanes}:${count}`;
      if (crowReachMemoV365.has(key)) return crowReachMemoV365.get(key);
      crowReachMemoV365.set(key, false);
      let reachable = false;
      for (let groups = Math.ceil(count / lanes); groups <= Math.floor(count / 2); groups += 1) {
        if (groups < count && canReachCrowFinalV365(groups, lanes)) {
          reachable = true;
          break;
        }
      }
      crowReachMemoV365.set(key, reachable);
      return reachable;
    }

    function pickCrowGroupCountV365(count, lanes, planned, minGroups, maxGroups) {
      if (count <= lanes || canReachCrowFinalV365(planned, lanes)) return planned;
      let best = null;
      for (let groups = minGroups; groups <= maxGroups; groups += 1) {
        if (!canReachCrowFinalV365(groups, lanes)) continue;
        if (best === null || Math.abs(groups - planned) < Math.abs(best - planned)) best = groups;
      }
      if (best !== null) return best;
      // v367: no plan reaches 3 with one winner per heat (3 lanes: 4·5·10·11명). Use a 부전승 heat:
      // 4~5명 → 3 heats (2·2·1 or 2·1·1); 10·11명 → 2명 heats down to 5, then 2·2·1.
      if (count > lanes && count < lanes * 2) return 3;
      for (let groups = maxGroups; groups >= minGroups; groups -= 1) {
        if (groups > lanes && groups < lanes * 2) return groups;
      }
      return planned;
    }

    function getPlannedGroupCountV280(playerCount, laneCount, stageIndex = 1) {
      const lanes = Math.max(2, Number(laneCount) || 2);
      const requestedSize = Number(state?.settings?.nextGroupSize || 0);
      const targetSize = requestedSize >= 2 && requestedSize <= lanes ? requestedSize : lanes;
      const forcedSetting = Number(state?.settings?.forcedGroupCount || 0);
      const requestedForced = Number(stageIndex) === 1 && Number.isSafeInteger(forcedSetting) && forcedSetting > 0
        ? forcedSetting
        : null;
      const minimum = Math.ceil(Math.max(0, Number(playerCount) || 0) / lanes);
      const maximum = Math.max(1, Math.floor(Math.max(0, Number(playerCount) || 0) / 2));
      const validForced = requestedForced && requestedForced >= minimum && requestedForced <= maximum
        ? requestedForced
        : null;
      return calculateGroupCountV280(playerCount, lanes, targetSize, validForced);
    }

    function estimateStageCount(playerCount, laneCount, startStageIndex = 1) {
      let count = Math.max(0, Number(playerCount) || 0);
      if (count <= 1) return 1;
      let stages = 0;
      let stageIndex = Math.max(1, Number(startStageIndex) || 1);

      while (stages < 32) {
        stages += 1;
        const nextCount = getPlannedGroupCountV280(count, laneCount, stageIndex);
        if (nextCount <= 1) return stages;
        if (nextCount >= count) return stages + 1;
        count = nextCount;
        stageIndex += 1;
      }
      return stages;
    }

    function makeStagePlan(playerCount, laneCount, startStageIndex = 1) {
      const total = estimateStageCount(playerCount, laneCount, startStageIndex);
      const base = ["예선", "본선", "준결승", "라운드 결승"];

      if (total <= 4) return base.slice(4 - total);
      if (total === 5) return ["예선", "본선", "준준결승", "준결승", "라운드 결승"];

      const extraPrelimCount = total - 4;
      const extras = Array.from({ length: extraPrelimCount }, (_, index) => `${index + 1}차 예선`);
      return [...extras, "본선", "준준결승", "준결승", "라운드 결승"];
    }

    function getAttemptCount() {
      const attemptsByLevel = { none: 1, low: 120, medium: 500, high: 1500 };
      const teamAttempts = attemptsByLevel[state.settings.avoidance] ?? 1500;
      const rematchAttempts = rematchOpponentHistoryV300 && rematchOpponentHistoryV300.size ? (attemptsByLevel[getRematchAvoidanceLevelV300()] ?? 1) : 1;
      return Math.max(teamAttempts, rematchAttempts, familyInStageV334 ? 300 : 1);
    }

    // v334: set by generateStage when two members of one family are in the players being grouped.
    let familyInStageV334 = false;

    function hasFamilyPairV334(players) {
      const seen = new Set();
      return (players || []).some(p => {
        const key = p && !p.isEmptyLane ? memberFamilyKeyV334(p.sourcePlayerId || p.id) : "";
        if (!key) return false;
        if (seen.has(key)) return true;
        seen.add(key);
        return false;
      });
    }

    // Opponents already met earlier in this tournament, keyed by a sorted player-id pair.
    let rematchOpponentHistoryV300 = null;

    function getRematchAvoidanceLevelV300() {
      const level = state.settings?.rematchAvoidance;
      return ["none", "low", "medium", "high"].includes(level) ? level : "medium";
    }

    function rematchPairKeyV300(a, b) {
      const x = String(a);
      const y = String(b);
      return x < y ? `${x}|${y}` : `${y}|${x}`;
    }

    function collectOpponentHistoryV300() {
      const history = new Map();
      function addGroup(group) {
        const ids = [...new Set((group?.slots || [])
          .filter(slot => slot && slot.id && !slot.isEmptyLane)
          .map(slot => String(slot.id)))];
        for (let i = 0; i < ids.length; i += 1) {
          for (let j = i + 1; j < ids.length; j += 1) {
            const key = rematchPairKeyV300(ids[i], ids[j]);
            history.set(key, (history.get(key) || 0) + 1);
          }
        }
      }
      (state.qualifierRounds || []).forEach(round => {
        (round?.stages || []).forEach(stage => (stage?.groups || []).forEach(addGroup));
      });
      const finalGroups = Array.isArray(state.finalRace?.groups)
        ? state.finalRace.groups
        : [state.finalRace?.group].filter(Boolean);
      finalGroups.forEach(addGroup);
      return history;
    }

    function rematchScoreV300(groups) {
      const history = rematchOpponentHistoryV300;
      const level = getRematchAvoidanceLevelV300();
      if (!history || !history.size || level === "none") return 0;
      const weight = level === "high" ? 400 : level === "medium" ? 150 : 60;
      let score = 0;
      groups.forEach(group => {
        const ids = group.filter(p => p && p.id && !p.isEmptyLane).map(p => String(p.id));
        for (let i = 0; i < ids.length; i += 1) {
          for (let j = i + 1; j < ids.length; j += 1) {
            const met = history.get(rematchPairKeyV300(ids[i], ids[j])) || 0;
            // Repeated meetings cost progressively more, so third meetings are avoided before second ones.
            if (met) score += weight * met * met;
          }
        }
      });
      return score;
    }

    function countRematchPairsV300(groups) {
      const history = rematchOpponentHistoryV300;
      if (!history || !history.size) return 0;
      let count = 0;
      groups.forEach(group => {
        const ids = group.filter(p => p && p.id && !p.isEmptyLane).map(p => String(p.id));
        for (let i = 0; i < ids.length; i += 1) {
          for (let j = i + 1; j < ids.length; j += 1) {
            if (history.has(rematchPairKeyV300(ids[i], ids[j]))) count += 1;
          }
        }
      });
      return count;
    }

    // v334: members of one family (a parent account and its children) are kept apart like a team, whatever the team setting.
    function familyScoreV334(groups) {
      let score = 0;
      groups.forEach(group => {
        const families = new Map();
        group.forEach(p => {
          if (!p || p.isEmptyLane) return;
          const key = memberFamilyKeyV334(p.sourcePlayerId || p.id);
          if (key) families.set(key, (families.get(key) || 0) + 1);
        });
        families.forEach(count => { if (count >= 2) score += (count * (count - 1) / 2) * 250; });
      });
      return score;
    }

    function scoreGroups(groups) {
      const rematchScore = rematchScoreV300(groups) + familyScoreV334(groups);
      if (state.settings.avoidance === "none") return rematchScore;

      let score = rematchScore;
      groups.forEach(group => {
        const teamCount = new Map();
        group.forEach(p => {
          if (!p || !p.team) return;
          teamCount.set(p.team, (teamCount.get(p.team) || 0) + 1);
        });

        teamCount.forEach(count => {
          if (count >= 2) {
            const pairCount = count * (count - 1) / 2;
            score += pairCount * (state.settings.avoidance === "high" ? 300 : state.settings.avoidance === "medium" ? 180 : 100);
          }
          if (count >= 3) score += count * 200;
        });
      });

      return score;
    }

    function sameTeamGroupCount(groups) {
      return groups.reduce((sum, group) => {
        const map = new Map();
        group.forEach(p => {
          if (!p || !p.team) return;
          map.set(p.team, (map.get(p.team) || 0) + 1);
        });
        return sum + ([...map.values()].some(v => v >= 2) ? 1 : 0);
      }, 0);
    }

    function cleanForcedGroupCountInput(value) {
      return String(value ?? "").replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "");
    }

    function syncForcedGroupCountInputFromDom() {
      const input = document.querySelector(".forced-group-count-input-v265");
      if (!input) return String(state.settings.forcedGroupCount || "").trim();
      const next = cleanForcedGroupCountInput(input.value);
      state.settings.forcedGroupCount = next;
      if (input.value !== next) input.value = next;
      return next;
    }

    function getForcedGroupCount() {
      if (isGgpMode()) return null;
      const raw = syncForcedGroupCountInputFromDom();
      if (!raw) return null;
      if (!/^\d+$/.test(raw)) return null;
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 1) return null;
      return value;
    }

    function getForcedGroupCountForStageV276(stageIndex) {
      const forced = getForcedGroupCount();
      if (!forced) return null;
      return Number(stageIndex) === 1 ? forced : null;
    }

    function validateForcedGroupCountInput() {
      const raw = syncForcedGroupCountInputFromDom();
      if (!raw) return "";
      if (!/^\d+$/.test(raw)) return "조 편성은 숫자만 입력하세요.";
      const value = Number(raw);
      if (!Number.isSafeInteger(value) || value < 1) return "조 편성은 1 이상의 숫자로 입력하세요.";
      return "";
    }

    function restoreForcedGroupCountScroll(inputEl, left, top) {
      if (!inputEl || document.activeElement !== inputEl) return;
      requestAnimationFrame(() => {
        if (document.activeElement !== inputEl) return;
        if (Math.abs((window.scrollY || 0) - top) > 2 || Math.abs((window.scrollX || 0) - left) > 2) {
          window.scrollTo({ left, top, behavior: "auto" });
        }
      });
    }

    function setForcedGroupCountDraft(value, inputEl = null) {
      const left = window.scrollX || 0;
      const top = window.scrollY || 0;
      const next = cleanForcedGroupCountInput(value);
      state.settings.forcedGroupCount = next;
      if (inputEl && inputEl.value !== next) inputEl.value = next;
      restoreForcedGroupCountScroll(inputEl, left, top);
    }

    function commitForcedGroupCountInput(inputEl) {
      const left = window.scrollX || 0;
      const top = window.scrollY || 0;
      const raw = inputEl && Object.prototype.hasOwnProperty.call(inputEl, "value") ? inputEl.value : inputEl;
      const next = cleanForcedGroupCountInput(raw);
      state.settings.forcedGroupCount = next;
      if (inputEl && Object.prototype.hasOwnProperty.call(inputEl, "value") && inputEl.value !== next) inputEl.value = next;
      restoreForcedGroupCountScroll(inputEl, left, top);
    }

    document.addEventListener("input", event => {
      const input = event.target && event.target.closest ? event.target.closest(".forced-group-count-input-v265") : null;
      if (!input) return;
      setForcedGroupCountDraft(input.value, input);
    });

    function bindForcedGroupCountInputs(root = document) {
      root.querySelectorAll(".forced-group-count-input-v265").forEach(input => {
        if (input.__forcedGroupCountBoundV265) return;
        input.__forcedGroupCountBoundV265 = true;
        input.addEventListener("input", () => setForcedGroupCountDraft(input.value, input));
        input.addEventListener("change", () => commitForcedGroupCountInput(input));
        input.addEventListener("blur", () => commitForcedGroupCountInput(input));
        input.addEventListener("keydown", event => {
          if (event.key !== "Enter") return;
          commitForcedGroupCountInput(input);
          input.blur();
        });
      });
    }

    function getNextGroupSize() {
      if (isGgpMode()) return 5;
      const size = Number(state.settings.nextGroupSize || 0);
      if (!size || size < 2 || size > state.settings.laneCount) return state.settings.laneCount;
      return size;
    }

    function setNextGroupSize(size) {
      state.settings.nextGroupSize = size;
      renderOperator();
    }

    function renderGroupSizeControl() {
      if (isGgpMode()) return `<span class="hint">GGP · 예선 자동 / 준결승 5개 조</span>`;
      const options = ["", ...Array.from({ length: Math.max(0, state.settings.laneCount - 1) }, (_, index) => index + 2)];
      return `
        <div class="group-size-control group-size-control-v145" role="group" aria-label="다음 경기 조 인원">
          <span class="group-size-label-v145">다음 경기 조 인원</span>
          <div class="group-size-buttons-v145">
            ${options.map(option => `
              <button type="button" class="group-size-button-v145 ${String(state.settings.nextGroupSize || "") === String(option) ? "active" : ""}" onclick="setNextGroupSize('${option}')">${option === "" ? "자동" : `${option}명`}</button>
            `).join("")}
          </div>
        </div>
      `;
    }

    function buildCandidateGroups(players, stageName, stageIndex = 1, fixedGroupCount = null) {
      const laneCount = state.settings.laneCount;
      const targetGroupSize = getNextGroupSize();
      const forced = getForcedGroupCountForStageV276(stageIndex);

      // A format's fixed group count is independent of the first-stage manual setting.
      const groupCount = fixedGroupCount ?? calculateGroupCountV280(players.length, laneCount, targetGroupSize, forced);
      if (fixedGroupCount && players.length > fixedGroupCount * laneCount) throw new Error("고정 조의 레인 수보다 참가자가 많습니다.");

      const groups = Array.from({ length: groupCount }, () => []);

      shuffle(players).forEach(player => {
        const options = groups
          .map((group, index) => ({ group, index }))
          .filter(item => item.group.length < laneCount)
          .map(item => item.index);

        if (!options.length) {
          groups.push([player]);
          return;
        }

        const ranked = shuffle(options).map(index => {
          const temp = groups.map((group, groupIndex) => groupIndex === index ? [...group, player] : [...group]);
          const targetPenalty = Math.max(0, temp[index].length - targetGroupSize) * 10;
          return {
            index,
            score: scoreGroups(temp) + targetPenalty,
            size: groups[index].length
          };
        }).sort((a, b) => a.score - b.score || a.size - b.size || Math.random() - .5);

        groups[ranked[0].index].push(player);
      });

      if (!fixedGroupCount && isCrowModeSafeV365()) balanceCrowGroupsV366(groups);
      const activeGroups = fixedGroupCount ? groups : groups.filter(group => group.length > 0);

      if (!fixedGroupCount && !forced && activeGroups.length > 1 && !isCrowModeSafeV365()) {
        const singleIndex = activeGroups.findIndex(group => group.length === 1);
        if (singleIndex >= 0) {
          const targetIndex = activeGroups.findIndex((group, index) => index !== singleIndex && group.length < laneCount);
          if (targetIndex >= 0) {
            activeGroups[targetIndex].push(activeGroups[singleIndex][0]);
            activeGroups.splice(singleIndex, 1);
          }
        }
      }

      return activeGroups;
    }

    // v366: 9강 depends on the planned group count (v365), but the team/rematch scoring above could
    // fill some groups and leave one empty (6 players → 3+3+0), which dropped a group and ended the
    // round in a 2-player final. Even the sizes out, moving whoever costs the least score.
    function balanceCrowGroupsV366(groups) {
      for (let guard = 0; guard < 200; guard += 1) {
        let small = 0;
        let large = 0;
        groups.forEach((group, index) => {
          if (group.length < groups[small].length) small = index;
          if (group.length > groups[large].length) large = index;
        });
        if (groups[large].length - groups[small].length <= 1) return;
        let pick = 0;
        let pickScore = Infinity;
        groups[large].forEach((player, index) => {
          const temp = groups.map((group, groupIndex) => {
            if (groupIndex === large) return group.filter((_, i) => i !== index);
            if (groupIndex === small) return [...group, player];
            return group;
          });
          const score = scoreGroups(temp);
          if (score < pickScore) {
            pick = index;
            pickScore = score;
          }
        });
        groups[small].push(groups[large].splice(pick, 1)[0]);
      }
    }

    function generateStage(players, qualifierIndex, stageIndex, stageName, fixedGroupCount = null) {
      const laneCount = state.settings.laneCount;
      rematchOpponentHistoryV300 = getRematchAvoidanceLevelV300() === "none" ? null : collectOpponentHistoryV300();
      familyInStageV334 = hasFamilyPairV334(players);
      let best = null;
      let bestScore = Infinity;
      let tries = 1;
      let rematchPairs = 0;
      try {
        tries = players.length <= laneCount ? 1 : getAttemptCount();
        for (let i = 0; i < tries; i += 1) {
          const candidate = buildCandidateGroups(players, stageName, stageIndex, fixedGroupCount);
          const score = scoreGroups(candidate);
          if (score < bestScore) {
            best = candidate;
            bestScore = score;
          }
          if (bestScore === 0) break;
        }
        rematchPairs = countRematchPairsV300(best);
      } finally {
        rematchOpponentHistoryV300 = null;
      }

      return {
        id: `q${qualifierIndex}-s${stageIndex}-${Math.random().toString(36).slice(2, 8)}`,
        qualifierIndex,
        stageIndex,
        name: stageName,
        groups: best.map((slots, index) => ({
          id: `q${qualifierIndex}-s${stageIndex}-g${index + 1}-${Math.random().toString(36).slice(2, 8)}`,
          name: `${index + 1}조`,
          slots: assignLanes(slots, laneCount),
          advanceIds: []
        })),
        meta: {
          attempts: tries,
          score: bestScore,
          sameTeam: sameTeamGroupCount(best),
          rematchPairs,
          groupSize: getNextGroupSize()
        }
      };
    }

    function getEligibleParticipants() {
      const withdrawnIds = getWithdrawnPlayerIdSet();
      const participants = parseParticipants().filter(player => !withdrawnIds.has(String(player.id)));
      if (isGgpMode()) {
        const excluded = new Set([...getGgpSeeds().map(seed => seed.player?.id), ...getGgpQualifiedPlayers().map(player => player.id)].filter(Boolean).map(String));
        return participants.filter(player => !excluded.has(String(player.id)));
      }
      if (!state.settings.excludeFinalists) return participants;

      const finalizedIds = new Set(
        state.qualifierRounds
          .filter(round => round.finalist)
          .map(round => String(round.finalist.id))
      );
      return participants.filter(player => !finalizedIds.has(String(player.id)));
    }

    function validateStart(players, stageName = "예선") {
      if (isGgpMode()) {
        const error = validateGgpSeeds();
        if (error) return error;
      }
      if (players.length < (isGgpMode() ? 1 : 2)) return isGgpMode() ? "예선 참가자는 최소 1명 이상 필요합니다." : "참가자는 최소 2명 이상 필요합니다.";
      if (players.length > 150) return "현재 버전은 150명 이하를 권장합니다.";
      const memberError = memberStartErrorV331();
      if (memberError) return memberError;

      const names = parseParticipants().map(p => p.name);
      const duplicated = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
      if (duplicated.length) return "동명이인이 있습니다. 이름 뒤에 번호 등을 붙여 구분하세요: " + duplicated.join(", ");

      if (isGgpMode()) return "";
      const forcedError = validateForcedGroupCountInput();
      if (forcedError) return forcedError;
      const forced = getForcedGroupCount();
      if (forced) {
        const minimum = Math.ceil(players.length / state.settings.laneCount);
        const maximumWithoutSingle = Math.max(1, Math.floor(players.length / 2));
        if (forced < minimum) return `${state.settings.laneCount}레인 기준 현재 참가자는 최소 ${minimum}조 이상 필요합니다.`;
        if (forced > maximumWithoutSingle) return `단독 조 없이 편성하려면 현재 참가자는 최대 ${maximumWithoutSingle}조까지 가능합니다.`;
      }

      return "";
    }

    function setActiveRound(roundIndex) {
      if (state?.tournament?.status === "running" && !canModifyTournamentAction("라운드 전환")) return;
      activeRoundIndex = roundIndex;
      state.activeRoundIndex = roundIndex;

      const round = state.qualifierRounds[roundIndex];
      if (round && round.stages.length) {
        state.broadcast = {
          mode: "stage",
          roundIndex,
          stageIndex: round.stages.length - 1
        };
      }

      saveLiveState();
      renderOperator();
    }


    function ensureStateDefaults() {
      state.settings = state.settings || {};
      if (!state.settings.matchMode) state.settings.matchMode = "basic";
      if (state.settings.matchMode === "points") state.settings.matchMode = "points3";
      if (state.settings.sameLanePrevention === undefined) state.settings.sameLanePrevention = true;
      if (!["none", "low", "medium", "high"].includes(state.settings.rematchAvoidance)) state.settings.rematchAvoidance = "medium";
      if (!state.tournament) {
        state.tournament = { name: "", venue: "", raceClass: "오픈", status: "draft", startedAtISO: "", startedAtDisplay: "", endedAtISO: "", endedAtDisplay: "" };
      }
      if (state.tournament.name === undefined) state.tournament.name = "";
      if (state.tournament.venue === undefined) state.tournament.venue = "";
      state.tournament.raceClass = normalizeRaceClassName(state.tournament.raceClass);
      if (state.tournament.status === undefined) state.tournament.status = state.tournament.startedAtISO ? "running" : "draft";
      if (state.tournament.startedAtISO === undefined) state.tournament.startedAtISO = "";
      if (state.tournament.startedAtDisplay === undefined) state.tournament.startedAtDisplay = "";
      if (state.tournament.endedAtISO === undefined) state.tournament.endedAtISO = "";
      if (state.tournament.endedAtDisplay === undefined) state.tournament.endedAtDisplay = "";
      if (state.tournament.liveId === undefined) state.tournament.liveId = "";
      if (state.tournament.venueId === undefined) state.tournament.venueId = "";
      if (!Array.isArray(state.tournament.withdrawnPlayerIds)) state.tournament.withdrawnPlayerIds = [];
      if (state.settings.firebaseAutoSave === undefined) state.settings.firebaseAutoSave = false;
    }

    function statusLabel(status = state.tournament?.status) {
      return {
        draft: "준비중",
        running: "진행중",
        finished: "종료",
        archived: "저장 완료"
      }[status] || "준비중";
    }
    let startTournamentInFlightV278 = null;

    function startTournament() {
      return startTournamentAsync();
    }

    function operationLeaseStartFailureMessageV286() {
      const failure = window.__mini4wdLastLeaseClaimFailureV286 || {};
      if (failure.reason === "held-by-other") {
        return "다른 브라우저가 이 경기장의 운영권을 가지고 있어 대회를 시작할 수 없습니다.";
      }
      if (failure.reason === "server-clock-unavailable") {
        return "Firebase 서버 시간을 확인하지 못해 운영권 요청을 중단했습니다. 네트워크 연결을 확인한 뒤 다시 시도하세요.";
      }
      if (failure.reason === "firebase-unavailable") {
        return "Firebase 연결이 준비되지 않아 운영권 요청을 중단했습니다. 네트워크 연결을 확인한 뒤 다시 시도하세요.";
      }
      if (failure.reason === "permission-denied") {
        return "계정의 운영권 쓰기 권한을 확인하지 못했습니다. 다시 로그인한 뒤 운영권 가져오기를 시도하세요.";
      }
      return "운영권을 확보하지 못했습니다. 운영권 가져오기를 누른 뒤 다시 시도하세요.";
    }

    async function startTournamentAsync() {
      if (startTournamentInFlightV278) return startTournamentInFlightV278;
      const operation = runStartTournamentV278();
      startTournamentInFlightV278 = operation;
      try {
        return await operation;
      } finally {
        if (startTournamentInFlightV278 === operation) startTournamentInFlightV278 = null;
      }
    }

    async function runStartTournamentV278() {
      ensureStateDefaults();
      if (!canModifyTournamentAction("대회 시작")) return;
      if (!validateTournamentMetaRequired()) return;
      const preStartPlayers = getEligibleParticipants();
      const preStartError = validateStart(preStartPlayers, "예선");
      if (preStartError) return showError(preStartError);

      const plannedId = buildUniqueTournamentIdV278();
      const registryGeneration = createActiveRegistryGenerationV278();
      const startVenueId = currentVenueId();
      const startVenueName = currentVenueName();
      const preStartDraftState = JSON.parse(JSON.stringify(exportState()));
      const preStartDraftFingerprint = JSON.stringify(preStartDraftState);
      const draftStillMatchesStartSnapshot = () => Boolean(
        currentVenueId() === startVenueId
        && currentVenueName() === startVenueName
        && JSON.stringify(exportState()) === preStartDraftFingerprint
      );
      const preStartRoundIndex = activeRoundIndex;
      const preStartFirebaseTournamentId = firebaseTournamentId;
      const preStartLiveSession = {
        tournamentId: (() => { try { return localStorage.getItem("mini4wdTournamentId") || ""; } catch (error) { return ""; } })(),
        activeId: (() => { try { return localStorage.getItem("mini4wdActiveLiveId") || ""; } catch (error) { return ""; } })(),
        signature: (() => { try { return localStorage.getItem("mini4wdActiveLiveSignature") || ""; } catch (error) { return ""; } })()
      };
      const releaseNewStartLease = async () => {
        if (typeof window.releaseOperationLeaseV178 === "function") {
          await window.releaseOperationLeaseV178(false, startVenueId, {
            tournamentId: plannedId,
            registryGeneration
          });
        }
      };
      const restorePreStartDraft = () => {
        state = normalizeImportedState(preStartDraftState);
        activeRoundIndex = preStartRoundIndex;
        state.activeRoundIndex = activeRoundIndex;
        firebaseTournamentId = preStartFirebaseTournamentId;
        const restoreStorageValue = (key, value) => {
          try {
            if (value) localStorage.setItem(key, value);
            else localStorage.removeItem(key);
          } catch (error) {}
        };
        restoreStorageValue("mini4wdTournamentId", preStartLiveSession.tournamentId);
        restoreStorageValue("mini4wdActiveLiveId", preStartLiveSession.activeId);
        restoreStorageValue("mini4wdActiveLiveSignature", preStartLiveSession.signature);
        persistCurrentState();
      };
      // A tab can disappear after creating the strict active row but before
      // the first private/public write. Reconcile that expired, rootless start
      // before reserving a new target lease so another venue operator is not
      // permanently blocked behind the orphaned active pointer.
      if (currentAuthUser) {
        const startDb = initFirebase();
        if (startDb) {
          await refreshFirebaseServerTimeOffsetV279(startDb);
          await cleanupActiveTournamentForVenueV151(startVenueId).catch(error => {
            console.warn("v279 pre-start active cleanup skipped", error);
          });
        }
      }
      if (typeof window.claimOperationLeaseV178 === "function") {
        const leaseClaimed = await window.claimOperationLeaseV178("tournament-start", false, {
          venueId: startVenueId,
          venueName: startVenueName,
          tournamentId: plannedId,
          tournamentName: preStartDraftState.tournament?.name || "",
          registryGeneration,
          status: "starting"
        });
        if (!leaseClaimed) {
          alert(operationLeaseStartFailureMessageV286());
          return false;
        }
      }
      if (!draftStillMatchesStartSnapshot()) {
        await releaseNewStartLease();
        alert("대회 시작을 확인하는 동안 참가자·설정 또는 경기장이 변경되어 시작을 취소했습니다. 변경 내용을 확인한 뒤 다시 시작해 주세요.");
        return false;
      }
      const claimed = await claimActiveTournamentForVenue(plannedId, registryGeneration, startVenueId, {
        venueName: startVenueName,
        tournamentName: preStartDraftState.tournament?.name || "",
        raceClass: preStartDraftState.tournament?.raceClass || "오픈"
      });
      if (!claimed) {
        await releaseNewStartLease();
        return;
      }
      const leaseStillOwned = typeof window.__mini4wdVerifyOperationLeaseV278 !== "function"
        || await window.__mini4wdVerifyOperationLeaseV278({
          venueId: startVenueId,
          tournamentId: plannedId,
          registryGeneration
        });
      const draftStillExactAfterRegistry = draftStillMatchesStartSnapshot();
      if (!leaseStillOwned || !draftStillExactAfterRegistry) {
        await releaseActiveTournamentForVenue("finished-clear", plannedId, registryGeneration, startVenueId);
        if (draftStillExactAfterRegistry) restorePreStartDraft();
        else persistCurrentState();
        await releaseNewStartLease();
        alert(draftStillExactAfterRegistry
          ? "대회 시작 중 운영권이 변경되어 시작을 취소했습니다. 다시 시도해 주세요."
          : "대회 시작을 확인하는 동안 참가자·설정 또는 경기장이 변경되어 시작을 취소했습니다. 변경 내용은 유지했습니다.");
        return false;
      }
      state.tournament.activeRegistryGeneration = registryGeneration;

      ensureTournamentStarted();
      state.tournament.status = "running";
      state.tournament.venueId = startVenueId;
      state.tournament.venue = startVenueName;
      state.settings.firebaseAutoSave = true;
      activateAutoLiveSession(true, plannedId);
      state.tournament.lockedParticipants = preStartDraftState.inputText;
      state.tournament.lockedSettings = {
        matchMode: preStartDraftState.settings?.matchMode,
        laneCount: preStartDraftState.settings?.laneCount
      };
      createAutoSnapshot("대회 시작");
      logTournamentAction("대회 시작", state.tournament.name || "");
      startAllFirstStages();
      const leaseOwnedBeforeInitialWrite = typeof window.__mini4wdVerifyOperationLeaseV278 !== "function"
        || await window.__mini4wdVerifyOperationLeaseV278({ venueId: startVenueId, tournamentId: plannedId, registryGeneration });
      if (!leaseOwnedBeforeInitialWrite) {
        await releaseActiveTournamentForVenue("finished-clear", plannedId, registryGeneration, startVenueId);
        restorePreStartDraft();
        await releaseNewStartLease();
        renderOperator();
        alert("첫 저장 직전 운영권이 변경되어 대회 시작을 취소했습니다.");
        return false;
      }
      const startSynced = await forceLiveBroadcastSync("tournament-start");
      if (!startSynced) {
        let remotePrivateState = null;
        let remoteReadFailed = false;
        try {
          const db = initFirebase();
          if (db && currentAuthUser) {
            const remoteSnap = await db.ref(`tournaments/${plannedId}`).get();
            const remoteRecord = remoteSnap.val();
            remotePrivateState = remoteRecord?.state || remoteRecord;
          }
        } catch (error) {
          remoteReadFailed = true;
        }
        const privateStartExists = Boolean(
          remotePrivateState
          && liveFreshStatusV272(remotePrivateState) === "running"
          && liveRegistryGenerationV278(remotePrivateState) === registryGeneration
        );
        if (!privateStartExists && !remoteReadFailed) {
          await releaseActiveTournamentForVenue("finished-clear", plannedId, registryGeneration, startVenueId);
          restorePreStartDraft();
          await releaseNewStartLease();
          renderOperator();
          alert("대회 첫 저장에 실패해 시작 전 상태로 되돌렸습니다. 연결을 확인한 뒤 다시 시도해 주세요.");
          return false;
        }
        if (typeof queueFirebaseSave === "function") queueFirebaseSave();
        alert("대회는 시작됐지만 공개 LIVE 저장이 지연되고 있습니다. 연결이 복구되면 자동으로 다시 저장합니다.");
      }
      const leaseOwnedAfterInitialWrite = typeof window.__mini4wdVerifyOperationLeaseV278 !== "function"
        || await window.__mini4wdVerifyOperationLeaseV278({ venueId: startVenueId, tournamentId: plannedId, registryGeneration });
      saveLiveState();
      renderOperator();
      if (!leaseOwnedAfterInitialWrite) {
        alert("대회 시작 직후 다른 브라우저가 운영권을 가져갔습니다. 이 화면은 최신 서버 상태를 읽기 전용으로 유지합니다.");
      }
      return startSynced;
    }

    function createActiveRegistryGenerationV278() {
      try {
        if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
      } catch (error) {}
      return `active-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    }

    function currentLeaseFenceMetadataV279() {
      try {
        const value = typeof window.__mini4wdGetLiveWriteFenceV278 === "function"
          ? window.__mini4wdGetLiveWriteFenceV278()
          : null;
        return {
          token: String(value && typeof value === "object" ? value.id || "" : value || ""),
          sequence: Math.max(0, Number(value && typeof value === "object" ? value.sequence : 0) || 0)
        };
      } catch (error) {
        return { token: "", sequence: 0 };
      }
    }

    async function claimActiveTournamentForVenue(plannedId, registryGeneration = "", venueIdOverride = "", metadata = {}) {
      const db = initFirebase();
      if (!db || !currentAuthUser) {
        if (currentAuthUser && canOperate()) {
          alert("Firebase 연결이 준비되지 않아 진행 대회를 등록하지 않았습니다. 연결을 확인한 뒤 다시 시도하세요.");
          return false;
        }
        try {
          const existingId = localStorage.getItem("mini4wdActiveLiveId") || "";
          if (existingId && existingId !== plannedId) {
            alert("이 브라우저에는 이미 진행 중인 대회가 있습니다. 기존 대회를 종료한 후 새로운 대회를 시작하세요.");
            return false;
          }
        } catch (_) {}
        return true;
      }
      // Restore/recovery callers must claim the exact venue they verified.
      // Re-reading the admin venue draft here can otherwise cross-claim a
      // different venue between the preflight check and this transaction.
      const venueId = normalizeKey(venueIdOverride || currentVenueId()) || currentVenueId();
      const ref = db.ref(`activeTournaments/${venueId}`);
      try {
        try { await cleanupActiveTournamentForVenueV151(venueId); } catch (cleanupError) { console.warn("active tournament cleanup skipped", cleanupError); }
        const claimTransaction = () => ref.transaction(current => {
          if (current && current.status === "running" && current.tournamentId) {
            const sameGeneration = Boolean(
              current.tournamentId === plannedId
              && String(current.registryGeneration || "") === String(registryGeneration || "")
            );
            if (!sameGeneration) return;
          }
          const fence = currentLeaseFenceMetadataV279();
          return {
            protocolVersion: RTDB_WRITE_PROTOCOL_V279,
            venueId,
            venueName: metadata.venueName || currentVenueName(),
            tournamentId: plannedId,
            registryGeneration,
            tournamentName: metadata.tournamentName || state.tournament.name || "",
            raceClass: normalizeRaceClassName(metadata.raceClass || state.tournament.raceClass),
            status: "running",
            fenceToken: fence.token,
            fenceSequence: fence.sequence,
            uid: currentAuthUser?.uid || "",
            email: currentAuthUser?.email || "",
            updatedAt: firebase.database.ServerValue.TIMESTAMP
          };
        });
        let result = await claimTransaction();
        if (!result.committed) {
          const cleanup = await cleanupActiveTournamentForVenueV151(venueId).catch(() => ({ removed: false }));
          if (cleanup.removed) result = await claimTransaction();
        }
        if (!result.committed) {
          const active = result.snapshot?.val() || {};
          alert(`이 경기장에서는 이미 진행 중인 대회가 있습니다.\n대회명: ${active.tournamentName || active.tournamentId || "진행 중 대회"}\n기존 대회를 종료한 뒤 새 대회를 시작하세요.`);
          return false;
        }
        return true;
      } catch (error) {
        alert("진행 중 대회 확인에 실패했습니다. Firebase 규칙/연결을 확인하세요.\n" + (error.message || error));
        return false;
      }
    }

    async function releaseActiveTournamentForVenue(status = "finished", tournamentIdOverride = "", registryGenerationOverride, venueIdOverride = "") {
      const db = initFirebase();
      if (!db || !currentAuthUser) return false;
      const venueId = normalizeKey(venueIdOverride || currentVenueId()) || currentVenueId();
      const id = normalizeKey(tournamentIdOverride || getCurrentTournamentId()) || getCurrentTournamentId();
      const registryGeneration = String(
        arguments.length >= 3
          ? (registryGenerationOverride || "")
          : (state?.tournament?.activeRegistryGeneration || "")
      );
      const ref = db.ref(`activeTournaments/${venueId}`);
      try {
        const knownSnap = await ref.get();
        const knownActive = knownSnap.val() || null;
        if (!knownActive) return false;
        const result = await ref.transaction(active => {
          active = active == null ? knownActive : active;
          if (!active || active.tournamentId !== id) return;
          // Canonical tournament IDs can be reused on the same day. A delayed
          // release from an older tab must never remove the newer generation.
          if ((active.registryGeneration || registryGeneration) && active.registryGeneration !== registryGeneration) return;
          if (status === "archived" || status === "finished-clear") return null;
          return { ...active, status, updatedAt: firebase.database.ServerValue.TIMESTAMP };
        }, null, false);
        return Boolean(result?.committed);
      } catch (error) {
        console.warn("v288 active tournament release failed", error);
        return false;
      }
    }

    function isFirebasePermissionDeniedV151(error) {
      const message = String(error?.code || error?.message || error || "");
      return /permission.?denied|PERMISSION_DENIED/i.test(message);
    }

    function activeRegistryMatchesV278(current, expected) {
      if (!current || !expected) return false;
      const currentId = String(current.tournamentId || current.id || "");
      const expectedId = String(expected.tournamentId || expected.id || "");
      if (currentId !== expectedId) return false;
      const currentGeneration = String(current.registryGeneration || "");
      const expectedGeneration = String(expected.registryGeneration || "");
      if ((currentGeneration || expectedGeneration) && currentGeneration !== expectedGeneration) return false;
      if (String(current.status || "") !== String(expected.status || "")) return false;
      if (current.updatedAt != null && expected.updatedAt != null && String(current.updatedAt) !== String(expected.updatedAt)) return false;
      return true;
    }

    async function removeActiveTournamentRefV151(ref, reason, expectedActive) {
      try {
        const result = await ref.transaction(current => {
          // Firebase can invoke this guarded cleanup with a provisional null
          // even though expectedActive was just read from the server. Seed
          // that first pass only; the server hash will rerun against any
          // genuinely changed value before allowing the exact CAS delete.
          current = current == null ? expectedActive : current;
          if (!activeRegistryMatchesV278(current, expectedActive)) return;
          return null;
        }, null, false);
        return { removed: Boolean(result?.committed), reason: result?.committed ? reason : "active-registry-changed" };
      } catch (error) {
        if (isFirebasePermissionDeniedV151(error)) return { removed: false, reason: "permission-denied" };
        throw error;
      }
    }

    async function cleanupActiveTournamentForVenueV151(venueId = currentVenueId()) {
      const db = initFirebase();
      if (!db || !currentAuthUser || !venueId) return { removed: false, reason: "unavailable" };
      const ref = db.ref(`activeTournaments/${venueId}`);
      let activeSnap;
      try {
        activeSnap = await ref.get();
      } catch (error) {
        if (isFirebasePermissionDeniedV151(error)) return { removed: false, reason: "permission-denied" };
        throw error;
      }
      const active = activeSnap.val();
      if (!active) return { removed: false, reason: "empty" };
      const tournamentId = active.tournamentId || active.id || "";
      if (!tournamentId) {
        return removeActiveTournamentRefV151(ref, "missing-id", active);
      }

      const [tournamentSnap, publicLiveSnap, operationLeaseSnap] = await Promise.all([
        db.ref(`tournaments/${tournamentId}`).get(),
        db.ref(`${PUBLIC_LIVE_PATH}/${tournamentId}`).get(),
        db.ref(`${OPERATION_LOCK_PATH}/leases/${venueId}`).get()
      ]);
      const tournamentRecord = tournamentSnap.val();
      const publicLiveRecord = publicLiveSnap.val();
      const operationLease = operationLeaseSnap.val() || null;
      const activeGeneration = String(active.registryGeneration || "");
      const tournamentGeneration = String((tournamentRecord?.state || tournamentRecord)?.tournament?.activeRegistryGeneration || "");
      const publicGeneration = String(publicLiveRecord?.registryGeneration || "");
      const tournamentMatchesGeneration = !activeGeneration || (!tournamentGeneration ? false : tournamentGeneration === activeGeneration);
      const publicMatchesGeneration = !activeGeneration || (!publicGeneration ? false : publicGeneration === activeGeneration);
      const tournamentStatus = tournamentMatchesGeneration
        ? (tournamentRecord?.state?.tournament?.status || tournamentRecord?.tournament?.status || tournamentRecord?.status || "")
        : "";
      const publicLiveStatus = publicMatchesGeneration
        ? (publicLiveRecord?.state?.tournament?.status || publicLiveRecord?.status || "")
        : "";
      const resolvedStatus = tournamentStatus || publicLiveStatus || active.status || "";
      const tournamentState = tournamentRecord?.state || tournamentRecord || {};
      const reconciliationPending = tournamentState?.tournament?.status === "finished"
        && (
          tournamentState?.tournament?.finishSyncPending === true
          || tournamentState?.tournament?.autoClosePublishPending === true
        );

      if (!tournamentRecord && !publicLiveRecord) {
        const activeUpdatedAt = Number(active.updatedAt || 0);
        const activeIsFresh = Boolean(
          active.status === "running"
          && activeUpdatedAt > 0
          && firebaseServerNowV279() - activeUpdatedAt >= 0
          && firebaseServerNowV279() - activeUpdatedAt < ACTIVE_REGISTRY_START_GRACE_MS_V278
        );
        const matchingStartLease = Boolean(
          operationLease
          && String(operationLease.tournamentId || "") === String(tournamentId)
          && normalizeKey(operationLease.venueId || venueId) === venueId
          && Number(operationLease.leaseUntil || 0) > firebaseServerNowV279()
        );
        if (activeIsFresh || matchingStartLease) {
          return { removed: false, reason: matchingStartLease ? "start-lease-active" : "starting-grace" };
        }
        return removeActiveTournamentRefV151(ref, "missing-record", active);
      }
      // Keep the venue lock until the terminal private/public pair converges.
      // A pending record may still roll back to running when a newer public
      // resume wins, so deleting its registry entry here opens a split-brain
      // window for a second tournament.
      if (reconciliationPending) {
        return { removed: false, reason: "terminal-sync-pending" };
      }
      if (active.status !== "running" || (resolvedStatus && resolvedStatus !== "running")) {
        return removeActiveTournamentRefV151(ref, `status-${resolvedStatus || active.status || "unknown"}`, active);
      }
      return { removed: false, reason: "running" };
    }
    try { window.cleanupActiveTournamentForVenueV151 = cleanupActiveTournamentForVenueV151; } catch (error) {}

    function clearActiveTournamentSessionV116() {
      try {
        localStorage.removeItem("mini4wdActiveLiveId");
        localStorage.removeItem("mini4wdActiveLiveSignature");
        localStorage.removeItem("mini4wdActiveLiveDate");
      } catch (error) {}
      state.tournament.liveId = "";
      state.tournament.liveSignature = "";
      firebaseTournamentId = buildAutoTournamentId();
      safeSetItem("mini4wdTournamentId", firebaseTournamentId);
    }

    function prepareNextTournamentDraftV116(reason = "manual") {
      ensureStateDefaults();
      const previousInputText = state.inputText || "";
      const previousSettings = { ...(state.settings || {}) };
      const previousVenue = state.tournament?.venue || currentVenueName() || "";
      const previousVenueId = state.tournament?.venueId || currentVenueId() || "";
      const previousRaceClass = normalizeRaceClassName(state.tournament?.raceClass || "오픈");
      const forceEndKeepNameV278 = state.tournament?.forceEnded
        ? String(state.tournament?.forceEndKeepNameV278 || state.tournament?.name || "")
        : "";
      const laneCount = Number(previousSettings.laneCount || 3);
      const matchMode = previousSettings.matchMode || "basic";

      state = makeInitialState(laneCount);
      state.inputText = previousInputText;
      state.settings = {
        ...state.settings,
        ...previousSettings,
        laneCount,
        matchMode,
        firebaseAutoSave: false
      };
      state.tournament = {
        ...state.tournament,
        name: forceEndKeepNameV278,
        venue: previousVenue,
        venueId: previousVenueId,
        raceClass: previousRaceClass,
        status: "draft",
        startedAtISO: "",
        startedAtDisplay: "",
        endedAtISO: "",
        endedAtDisplay: "",
        liveStopped: false,
        liveId: "",
        liveSignature: "",
        recordId: "",
        activeRegistryGeneration: "",
        finishSyncPending: false,
        finishSyncError: "",
        previousTournamentClosedAt: new Date().toISOString(),
        previousTournamentCloseReason: reason
      };
      [
        "finishSyncPreviousUpdatedAt",
        "finishSyncPreviousEndedAtISO",
        "finishSyncPreviousEndedAtDisplay",
        "finishSyncPreviousLiveStopped",
        "finishSyncPreviousFirebaseAutoSave",
        "finishSyncTerminalUpdatedAt",
        "finishSyncPublisherToken",
        "finishSyncPublisherAt",
        "finishSyncRecord",
        "autoCloseAttemptId",
        "autoClosePublishPending",
        "autoClosePublisherToken",
        "autoClosePublisherAt"
      ].forEach(key => delete state.tournament[key]);
      state.qualifierRounds = makeQualifierRounds(laneCount, matchMode);
      state.finalRace = null;
      state.broadcast = { mode: "stage", roundIndex: 0, stageIndex: 0 };
      activeRoundIndex = 0;
      clearActiveTournamentSessionV116();
      persistCurrentState();
    }

    /* v144 항목6: 경기 강제 종료 — 모든 경기 기록 삭제 후 종료(참가자 명단은 유지) */
    async function forceEndTournament() {
      ensureStateDefaults();
      const activeLiveId = String(state.tournament?.liveId || "");
      if (state.tournament?.status !== "running" || !activeLiveId) {
        alert("진행 중인 대회만 강제 종료할 수 있습니다.");
        return false;
      }
      if (typeof canModifyTournamentAction === "function" && !canModifyTournamentAction("경기 강제 종료")) return;
      const db = initFirebase();
      let reverifiedRemoteUpdatedAtV278 = 0;
      if (db && currentAuthUser) {
        try {
          const verified = await readVerifiedRunningTournamentV278(db, activeLiveId);
          if (!verified.valid || !liveGenerationsMatchV278(verified.privateState, state)) {
            alert("서버의 진행 대회 또는 활성 세대가 변경되어 강제 종료를 중단했습니다.");
            return false;
          }
        } catch (error) {
          alert("서버의 진행 상태를 확인하지 못해 강제 종료를 중단했습니다.");
          return false;
        }
      }
      if (!confirm("[1/2] 현재 대회의 모든 경기 기록(대진 · 결과 · 점수)을 삭제하고 강제 종료합니다.\n참가자 명단은 그대로 유지됩니다.\n계속할까요?")) return;
      if (!confirm("[2/2] 이 작업은 되돌릴 수 없습니다.\n정말로 모든 경기 기록을 삭제하고 강제 종료할까요?")) return;
      if (db && currentAuthUser) {
        try {
          // The confirmation dialogs can outlive the lease TTL. Renew the
          // exact running identity, then re-read and apply its authoritative
          // state before the destructive local terminal mutation.
          const renewed = await renewExactRunningLeaseV279("force-end-preflight-v279");
          if (!renewed || renewed.tournamentId !== activeLiveId) {
            alert("확인하는 동안 서버 대회 또는 운영권이 변경되어 강제 종료를 중단했습니다.");
            return false;
          }
          reverifiedRemoteUpdatedAtV278 = renewed.remoteUpdatedAt;
        } catch (error) {
          alert("확인 후 서버 상태와 운영권을 다시 검증하지 못해 강제 종료를 중단했습니다.");
          return false;
        }
      }
      try { createAutoSnapshot("강제 종료 전 백업"); } catch (error) {}
      const keepName = state.tournament.name || "";
      state.tournament.forceEndKeepNameV278 = keepName;
      try { logTournamentAction("경기 강제 종료", keepName); } catch (error) {}
      // Close the exact active unique ID before clearing its local session.
      // Syncing after prepareNextTournamentDraftV116 would target the new
      // canonical draft ID and leave the old public/private runner orphaned.
      const endedAt = new Date(firebaseServerNowV279());
      state.tournament.finishSyncPreviousUpdatedAt = Number(reverifiedRemoteUpdatedAtV278 || state.updatedAt || 0);
      state.tournament.finishSyncPreviousEndedAtISO = state.tournament.endedAtISO || "";
      state.tournament.finishSyncPreviousEndedAtDisplay = state.tournament.endedAtDisplay || "";
      state.tournament.finishSyncPreviousLiveStopped = Boolean(state.tournament.liveStopped);
      state.tournament.finishSyncPreviousFirebaseAutoSave = Boolean(state.settings.firebaseAutoSave);
      state.qualifierRounds = makeQualifierRounds(Number(state.settings?.laneCount || 3), state.settings?.matchMode || "basic");
      state.finalRace = null;
      state.broadcast = { mode: "stage", roundIndex: 0, stageIndex: 0 };
      activeRoundIndex = 0;
      state.activeRoundIndex = 0;
      state.tournament.status = "finished";
      state.tournament.endedAtISO = endedAt.toISOString();
      state.tournament.endedAtDisplay = formatDateTimeLocal(endedAt);
      state.tournament.liveStopped = true;
      state.tournament.forceEnded = true;
      delete state.tournament.finishSyncRecord;
      state.updatedAt = firebaseServerNowV279();
      persistCurrentState();
      renderOperator();
      const synced = await syncFinishedTournamentAndAdvanceV278("force-end-terminal-v278");
      if (!synced) return;
      state.tournament.name = keepName;
      persistCurrentState();
      renderOperator();
      alert("모든 경기 기록을 삭제하고 강제 종료했습니다.\n참가자 명단은 유지되어 바로 다시 시작할 수 있습니다.");
    }
    try { window.forceEndTournament = forceEndTournament; } catch (error) {}

    async function prepareNewTournamentFromFinished(options = {}) {
      const skipConfirmV359 = options?.skipConfirm === true;
      const skipRecordV359 = options?.skipRecord === true;
      ensureStateDefaults();
      if (state.tournament.status === "running") {
        alert("진행 중 대회는 먼저 종료하세요.");
        return;
      }
      if (state.tournament.finishSyncPending) {
        alert("종료 상태가 아직 서버에 저장되지 않았습니다. 먼저 '종료 저장 재시도'를 완료하세요.");
        return;
      }
      if (!skipConfirmV359 && !confirm("현재 화면을 새 대회 준비 상태로 전환할까요?\n기존 종료 기록은 결과 기록에 유지됩니다.")) return;
      if (state.tournament.status === "finished" || state.tournament.status === "archived") {
        const finishedTournamentId = getWritableTournamentIdV278(state);
        const finishedRegistryGeneration = String(state.tournament?.activeRegistryGeneration || "");
        const finishedVenueId = currentVenueId();
        // A divergent public terminal is authoritative for this LIVE id. The
        // private attempt is retained only as an audit record and must never
        // become a result-history entry through the manual rollover path.
        const terminalConflictRetired = state.tournament?.terminalSyncConflictV278?.reason === "divergent-terminal-public";
        if (!terminalConflictRetired && !skipRecordV359) saveTournamentRecord();
        await releaseActiveTournamentForVenue("finished-clear", finishedTournamentId, finishedRegistryGeneration, finishedVenueId);
        if (typeof window.releaseOperationLeaseV178 === "function") {
          try {
            await window.releaseOperationLeaseV178(false, finishedVenueId, {
              tournamentId: finishedTournamentId,
              registryGeneration: finishedRegistryGeneration
            });
          } catch (error) {
            console.warn("v278 exact manual terminal lease release skipped", error);
          }
        }
      }
      prepareNextTournamentDraftV116("manual-new-tournament");
      renderOperator();
    }
    function reopenTournament() {
      ensureStateDefaults();
      if (["finished", "archived"].includes(state.tournament.status || "")) {
        alert(state.tournament.finishSyncPending
          ? "종료 상태가 서버와 동기화되는 동안에는 종료를 취소할 수 없습니다. 먼저 종료 저장 재시도를 완료하세요."
          : "서버와 동기화된 종료 상태는 다시 진행중으로 바꿀 수 없습니다. 새 대회를 시작하세요.");
        return;
      }
      if (!confirm("종료 상태를 해제하고 다시 진행중으로 변경할까요?")) return;
      state.tournament.status = "running";
      state.tournament.finishSyncPending = false;
      state.tournament.finishSyncError = "";
      state.settings.firebaseAutoSave = true;
      activateAutoLiveSession();
      state.tournament.endedAtISO = "";
      state.tournament.endedAtDisplay = "";
      renderOperator();
    }
function isTournamentLocked() {
      ensureStateDefaults();
      return state.tournament.status === "running" || state.tournament.status === "finished" || state.tournament.status === "archived";
    }

    function formatDateTimeLocal(date) {
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, "0");
      const dd = String(date.getDate()).padStart(2, "0");
      const hh = String(date.getHours()).padStart(2, "0");
      const mi = String(date.getMinutes()).padStart(2, "0");
      return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
    }

    function ensureTournamentStarted() {
      ensureStateDefaults();
      if (!state.tournament.startedAtISO) {
        const now = new Date(firebaseServerNowV279());
        state.tournament.startedAtISO = now.toISOString();
        state.tournament.startedAtDisplay = formatDateTimeLocal(now);
        state.tournament.id = state.tournament.id || `tournament-${now.getFullYear()}${String(now.getMonth()+1).padStart(2,"0")}${String(now.getDate()).padStart(2,"0")}-${String(now.getHours()).padStart(2,"0")}${String(now.getMinutes()).padStart(2,"0")}`;
      }
    }



function normalizeMatchMode(mode = state?.settings?.matchMode) {
      const raw = String(mode || "basic");
      // v140: legacy "points" is kept as the existing 3-race Athens style point mode.
      if (raw === "points") return "points3";
      return raw;
    }

    function isPointMode(mode = state?.settings?.matchMode) {
      const normalized = normalizeMatchMode(mode);
      return normalized === "points3" || normalized === "points5Tree";
    }

    function isPointRound(roundIndex) {
      return isPointMode(state.settings.matchMode) && roundIndex === 0;
    }

    function isPointFiveTreeMode(mode = state?.settings?.matchMode) {
      return normalizeMatchMode(mode) === "points5Tree";
    }

    function getPointStageLimit(mode = state?.settings?.matchMode) {
      return isPointFiveTreeMode(mode) ? 5 : 3;
    }

    function getPointFinalLabel(mode = state?.settings?.matchMode) {
      const limit = getPointStageLimit(mode);
      return isPointFiveTreeMode(mode)
        ? `포인트 ${limit}회 누적 · 동점 결정전 · 계단식 트리타기`
        : `포인트 상위 ${state.settings.laneCount}명 결정전`;
    }

    function isPointFinalDecisionStage(stage) {
      if (!stage) return false;
      if (stage.type === "pointFinal") return true;
      if (["points", "pointTieBreak", "pointLadder"].includes(stage.type)) return false;
      if (stage.pointFinalRule || Array.isArray(stage.pointFinalSource)) return true;
      const name = String(stage.name || "");
      return name.includes("포인트") && name.includes("결정전") && !name.includes("동점자 순위");
    }

    function makePointStagePlan(mode = state?.settings?.matchMode) {
      const limit = getPointStageLimit(mode);
      return [
        ...Array.from({ length: limit }, (_, index) => `포인트 ${index + 1}차전`),
        getPointFinalLabel(mode)
      ];
    }

    function isRevivalMode() {
      return state.settings.matchMode === "revival";
    }

    // v337: 패자부활과 포인트전 5회(트리타기)는 라운드 하나로 끝나고, 그 라운드 승자가 바로 우승자다.
    function isSingleRoundChampionModeV337(mode = state?.settings?.matchMode) {
      const normalized = normalizeMatchMode(mode);
      return normalized === "revival" || normalized === "points5Tree";
    }

    function isAthensPointClass() {
      const raceClass = (state?.tournament?.raceClass || "").trim();
      const athensClasses = ["비맥스", "스톡", "비맥스 클래스", "스톡 클래스", "비맥스클래스", "스톡클래스"];
      return athensClasses.some(c => raceClass.includes(c));
    }

    function getPointOptions(stageName) {
      const match = String(stageName || "").match(/포인트\s*([0-9]+)차전/);
      const num = match ? Number(match[1]) : null;
      // 비맥스/스톡은 기존 요청대로 포인트 3차 5점룰을 쓰지 않는다.
      if (isAthensPointClass()) return [3, 2, 1, 0];
      // 일반 3회 포인트전만 3차 5점룰. 5회 트리타기는 5회 모두 3/2/1/0으로 고정해 룰 충돌을 막는다.
      if (normalizeMatchMode(state.settings.matchMode) === "points3" && num === 3) return [5, 2, 1, 0];
      return [3, 2, 1, 0];
    }

    function generatePointStage(players, qualifierIndex, stageIndex, stageName) {
      const stage = generateStage(players, qualifierIndex, stageIndex, stageName);
      return {
        ...stage,
        type: "points",
        pointOptions: getPointOptions(stageName),
        groups: stage.groups.map(group => ({ ...group, points: {} }))
      };
    }

    function getPointPlayers(round) {
      const playerMap = new Map();
      (round.stages || []).filter(stage => stage.type === "points").forEach(stage => {
        stage.groups.forEach(group => {
          group.slots.forEach(player => {
            if (player.isEmptyLane || isPlayerWithdrawn(player.id)) return;
            if (!playerMap.has(player.id)) playerMap.set(player.id, { id: player.id, name: player.name, team: player.team });
          });
        });
      });
      return Array.from(playerMap.values());
    }

    function computePointTotals(round) {
      const totals = new Map();
      (round.stages || []).filter(stage => stage.type === "points").forEach(stage => {
        stage.groups.forEach(group => {
          group.slots.forEach(player => {
            if (player.isEmptyLane || isPlayerWithdrawn(player.id)) return;
            const current = totals.get(player.id) || { id: player.id, name: player.name, team: player.team, total: 0, heats: [] };
            const score = Number((group.points || {})[player.id] ?? 0);
            current.total += score;
            current.heats.push({ stage: stage.name, score });
            totals.set(player.id, current);
          });
        });
      });
      return Array.from(totals.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ko"));
    }

    function storePointScore(stage, group, playerId, score) {
      group.points = group.points || {};
      if (!Object.hasOwn(group.points, playerId)) recordStageEntry(stage, playerId, true);
      group.points[playerId] = Number(score);
    }

    function pointControlId(roundIndex, stageIndex, groupId, playerId) {
      return "point-" + JSON.stringify([roundIndex, stageIndex, String(groupId), String(playerId)]);
    }

    function setPointScore(roundIndex, stageIndex, groupId, playerId, score) {
      if (!canModifyTournamentAction("점수 변경") || score == null || score === "" || !Number.isFinite(Number(score))) return;
      const stage = state.qualifierRounds[roundIndex]?.stages?.[stageIndex];
      if (stage?.type !== "points") return;
      const group = stage.groups.find(item => String(item.id) === String(groupId));
      const player = group?.slots.find(item => samePlayerIdV280(item.id, playerId));
      if (!player || player.isEmptyLane) return;
      const wasComplete = groupHasCompletePointScoresV280(group);
      const controlsId = pointControlId(roundIndex, stageIndex, group.id, player.id);
      const controls = document.getElementById(controlsId);
      captureOperatorUndoSnapshotV266("점수 선택");
      storePointScore(stage, group, player.id, score);
      state.broadcast = { mode: "stage", roundIndex, stageIndex };
      activeRoundIndex = roundIndex;
      logTournamentAction("점수 변경", `${player.name || player.id}: ${score}P`);
      saveLiveState();
      if (!wasComplete && groupHasCompletePointScoresV280(group)) {
        const hadFocus = controls?.contains(document.activeElement);
        renderOperator();
        if (hadFocus) {
          const selected = document.getElementById(controlsId)?.querySelector('[aria-pressed="true"]');
          const next = app.querySelector('.current-stage [data-operator-group-state="current"] .point-buttons button');
          const target = selected?.getClientRects().length && !selected.closest("details:not([open])") ? selected : next || app.querySelector(".operator-mobile-dock-v233 > button");
          target?.focus({ preventScroll: true });
        }
        return;
      }
      for (const button of controls?.querySelectorAll("button[data-score]") || []) {
        const pressed = Number(button.dataset.score) === Number(score);
        button.setAttribute("aria-pressed", String(pressed));
        button.classList.toggle("primary", pressed);
        button.classList.toggle("ghost", !pressed);
      }
      refreshOperatorUndoFloatV266();
    }

    function selectPointFinalistsByCutoff(totals, limit, ascending = false) {
      const sorted = totals.slice().sort((a, b) => {
        const score = ascending ? a.total - b.total : b.total - a.total;
        return score || a.name.localeCompare(b.name, "ko");
      });
      if (!sorted.length) return [];
      const cutoffIndex = Math.min(limit, sorted.length) - 1;
      const cutoffScore = sorted[cutoffIndex]?.total;
      return sorted.filter(player => ascending ? player.total <= cutoffScore : player.total >= cutoffScore);
    }

    function getPointTreeRanking(totals) {
      return totals.slice().sort((a, b) => a.total - b.total || a.name.localeCompare(b.name, "ko"));
    }

    function getPointTreeTieGroups(ranking) {
      const groups = [];
      ranking.forEach(player => {
        const current = groups[groups.length - 1];
        if (current && current[0].total === player.total) current.push(player);
        else groups.push([player]);
      });
      return groups.filter(group => group.length > 1);
    }

    // v320/v321 트리타기 조 편성: 한 조 3명(레인이 2개뿐이면 2명). 첫 조는 가장 낮은 점수부터 3명,
    // 이후 조는 직전 승자 + 다음 2명. 같은 점수 선수가 두 조로 갈릴 때만 동점자 대결로 누가 아래 조로 갈지 정한다.
    function planPointTreeHeatsV320(ranking) {
      const lanes = Number(state?.settings?.laneCount) || 3;
      const sizes = [];
      (ranking || []).forEach((player, index) => {
        if (index && Number(player.total) === Number(ranking[index - 1].total)) sizes[sizes.length - 1] += 1;
        else sizes.push(1);
      });
      if (lanes < 3) return [2, ...Array.from({ length: Math.max(0, (ranking || []).length - 2) }, () => 1)];
      const total = (ranking || []).length;
      if (total <= 3) return [total];
      // 조는 무조건 3명(첫 조 3명, 이후 승자 + 2명). 인원상 2명 조가 하나 생길 수밖에 없으면
      // 동점자 대결이 가장 적어지는 자리(같으면 가장 아래)에 둔다.
      const candidates = [];
      const pairs = count => Array.from({ length: count }, () => 2);
      if ((total - 3) % 2 === 0) candidates.push([3, ...pairs((total - 3) / 2)]);
      else {
        candidates.push([2, ...pairs((total - 2) / 2)]);
        const later = (total - 4) / 2;
        for (let j = 0; j <= later; j += 1) candidates.push([3, ...pairs(j), 1, ...pairs(later - j)]);
      }
      const splitCost = chunks => {
        let index = 0;
        let cost = 0;
        const chunkOf = [];
        chunks.forEach((size, chunkIndex) => { for (let i = 0; i < size; i += 1) chunkOf.push(chunkIndex); });
        sizes.forEach(size => {
          if (new Set(chunkOf.slice(index, index + size)).size > 1) cost += size;
          index += size;
        });
        return cost;
      };
      return candidates.reduce((best, chunks) => splitCost(chunks) < splitCost(best) ? chunks : best);
    }

    function getPointTreeSplitTieGroupsV320(ranking) {
      const chunks = planPointTreeHeatsV320(ranking);
      const chunkOf = [];
      chunks.forEach((size, chunkIndex) => { for (let i = 0; i < size; i += 1) chunkOf.push(chunkIndex); });
      return getPointTreeTieGroups(ranking).filter(group => {
        const start = ranking.indexOf(group[0]);
        return new Set(group.map((_, index) => chunkOf[start + index])).size > 1;
      });
    }

    function makePointTreeTieBreakStage(ranking, round) {
      const tieGroups = getPointTreeSplitTieGroupsV320(ranking);
      return {
        id: `q${round.index}-s${round.stages.length + 1}-${Math.random().toString(36).slice(2, 8)}`,
        qualifierIndex: round.index,
        stageIndex: round.stages.length + 1,
        name: "동점자 순위 결정전",
        type: "pointTieBreak",
        pointTreeRanking: ranking.map(player => ({ id: player.id, name: player.name, team: player.team, total: player.total })),
        groups: tieGroups.map((players, index) => ({
          id: `point-tie-${round.index}-${index + 1}-${Math.random().toString(36).slice(2, 8)}`,
          name: `${players[0].total}P 동점`,
          slots: players.map((player, playerIndex) => ({
            id: player.id,
            name: player.name,
            team: player.team,
            lane: playerIndex + 1
          })),
          advanceIds: [],
          tiedScore: players[0].total
        })),
        meta: { attempts: 1, score: 0, sameTeam: 0, groupSize: state.settings.laneCount }
      };
    }

    function resolvePointTreeTieBreak(stage) {
      const ranking = (stage.pointTreeRanking || []).map(player => ({ ...player }));
      for (const group of stage.groups || []) {
        const players = (group.slots || []).filter(player => !player.isEmptyLane);
        const orderedIds = group.advanceIds || [];
        if (orderedIds.length !== players.length || new Set(orderedIds).size !== players.length) {
          showError(`${group.name} 참가자를 낮은 순위부터 모두 선택하세요.`);
          return null;
        }
        const order = new Map(orderedIds.map((id, index) => [String(id), index]));
        const tiedIndexes = ranking
          .map((player, index) => Number(player.total) === Number(group.tiedScore) ? index : -1)
          .filter(index => index >= 0);
        const orderedPlayers = players
          .slice()
          .sort((a, b) => order.get(String(a.id)) - order.get(String(b.id)))
          .map(player => ranking.find(item => String(item.id) === String(player.id)) || player);
        tiedIndexes.forEach((rankingIndex, index) => { ranking[rankingIndex] = orderedPlayers[index]; });
      }
      return ranking;
    }

    function makePointTreeLadderStage(round, ranking, stepIndex, survivor = null) {
      const chunks = planPointTreeHeatsV320(ranking);
      const step = Math.min(Math.max(1, stepIndex), chunks.length);
      const start = chunks.slice(0, step - 1).reduce((sum, size) => sum + size, 0);
      const entrants = ranking.slice(start, start + chunks[step - 1]);
      const players = step === 1 || !survivor ? entrants : [survivor, ...entrants];
      const isFinal = step >= chunks.length;
      const stage = generateStage(
        players.map(player => ({ id: player.id, name: player.name, team: player.team })),
        round.index,
        round.stages.length + 1,
        isFinal ? "트리타기 최종전" : `트리타기 ${step}단계`,
        1
      );
      stage.type = isFinal ? "pointFinal" : "pointLadder";
      stage.pointFinalRule = "low-score-tree";
      stage.pointTreeRanking = ranking.map(player => ({ id: player.id, name: player.name, team: player.team, total: player.total }));
      stage.pointTreeStep = stepIndex;
      return stage;
    }

    // Returns { seeds, tied, spots } when the cutoff tie pushes the decider past the lane count and
    // at least one racer is clearly in; otherwise null (keep the old single decider heat).
    function splitPointCutoffTieV311(finalists, laneCount) {
      const limit = Number(laneCount || 3);
      if (!Array.isArray(finalists) || finalists.length <= limit) return null;
      const cutoff = Math.min(...finalists.map(player => Number(player.total)));
      const seeds = finalists.filter(player => Number(player.total) > cutoff);
      const tied = finalists.filter(player => Number(player.total) === cutoff);
      const spots = limit - seeds.length;
      if (!seeds.length || spots < 1 || tied.length <= spots) return null;
      return { seeds, tied, spots };
    }

    function makePointCutoffTieStageV311(round, tied, seeds, spots, source) {
      const players = tied.map(p => ({ id: p.id, name: p.name, team: p.team }));
      const stage = generateStage(players, round.index, round.stages.length + 1, "동점자 결정전");
      stage.type = "pointCutoffTie";
      stage.pointCutoffSpots = spots;
      stage.pointCutoffSeeds = seeds.map(p => ({ id: p.id, name: p.name, team: p.team, total: p.total }));
      stage.pointCutoffSource = source;
      return stage;
    }

    function createPointNextStage(roundIndex) {
      const round = state.qualifierRounds[roundIndex];
      const lastStage = round?.stages?.[round.stages.length - 1];
      if (!round || !lastStage) return showError("먼저 포인트전을 시작하세요.");
      if (isPointFinalDecisionStage(lastStage) && isConfirmableRoundFinalStageV228(lastStage)) {
        return goToNextRoundAfterFinalist(roundIndex);
      }
      if (!["points", "pointTieBreak", "pointLadder", "pointFinal", "pointCutoffTie"].includes(lastStage.type)) return showError("포인트전 단계가 아닙니다.");
      if (lastStage.type === "points" && !ensurePointStageCompleteV280(lastStage)) return;

      const pointStageCount = round.stages.filter(stage => stage.type === "points").length;
      const pointLimit = getPointStageLimit(state.settings.matchMode);
      const allPlayers = getPointPlayers(round);
      let generatedStageName = "";

      if (isPointFinalDecisionStage(lastStage)) {
        if (!ensureAdvanceStageCompleteV280(lastStage)) return;
        const selected = getSelectedFromStage(lastStage);
        if (selected.length < 2) return showError("다음 결정전을 만들 진출자 2명 이상을 선택하세요.");
        if (!ensureAdvancementMakesProgressV280(lastStage, selected, round.stages.length + 1)) return;
        generatedStageName = lastStage.name || getPointFinalLabel(state.settings.matchMode);
        const nextStage = generateStage(selected, round.index, round.stages.length + 1, generatedStageName);
        nextStage.type = "pointFinal";
        nextStage.pointFinalRule = lastStage.pointFinalRule || "top-score";
        nextStage.pointFinalSource = Array.isArray(lastStage.pointFinalSource)
          ? lastStage.pointFinalSource.map(player => ({ ...player }))
          : [];
        nextStage.pointPlayoffRound = Number(lastStage.pointPlayoffRound || 0) + 1;
        captureOperatorUndoSnapshotV266("다음 경기 진행");
        round.stages.push(nextStage);
      } else if (lastStage.type === "pointCutoffTie") {
        if (!ensureAdvanceStageCompleteV280(lastStage)) return;
        const selected = getSelectedFromStage(lastStage);
        const spots = Number(lastStage.pointCutoffSpots || 1);
        if (selected.length < spots) return showError(`동점자 결정전에서 ${spots}명을 선택하세요.`);
        if (selected.length > spots && (lastStage.groups || []).filter(group => getActiveGroupPlayersV280(group).length).length <= 1) return showError(`동점자 결정전은 ${spots}명만 선택하세요.`);
        if (selected.length > spots) {
          // Still more winners than open spots (tied heat split into several groups): race the winners again.
          if (!ensureAdvancementMakesProgressV280(lastStage, selected, round.stages.length + 1)) return;
          const again = makePointCutoffTieStageV311(round, selected, lastStage.pointCutoffSeeds || [], spots, lastStage.pointCutoffSource || []);
          generatedStageName = again.name;
          captureOperatorUndoSnapshotV266("다음 경기 진행");
          round.stages.push(again);
        } else {
          const finalists = [...(lastStage.pointCutoffSeeds || []), ...selected].map(p => ({ id: p.id, name: p.name, team: p.team }));
          generatedStageName = getPointFinalLabel(state.settings.matchMode);
          const finalStage = generateStage(finalists, round.index, round.stages.length + 1, generatedStageName);
          finalStage.type = "pointFinal";
          finalStage.pointFinalRule = "top-score";
          finalStage.pointFinalSource = (lastStage.pointCutoffSource || []).map(item => ({ ...item }));
          captureOperatorUndoSnapshotV266("다음 경기 진행");
          round.stages.push(finalStage);
        }
      } else if (lastStage.type === "pointTieBreak") {
        const ranking = resolvePointTreeTieBreak(lastStage);
        if (!ranking) return;
        const ladderStage = makePointTreeLadderStage(round, ranking, 1);
        generatedStageName = ladderStage.name;
        captureOperatorUndoSnapshotV266("다음 경기 진행");
        round.stages.push(ladderStage);
      } else if (lastStage.type === "pointLadder") {
        const selected = getSelectedFromStage(lastStage);
        if (selected.length !== 1) return showError("현재 트리타기 경기의 승자 1명을 선택하세요.");
        const ranking = lastStage.pointTreeRanking || [];
        const nextStep = Number(lastStage.pointTreeStep || 1) + 1;
        const ladderStage = makePointTreeLadderStage(round, ranking, nextStep, selected[0]);
        generatedStageName = ladderStage.name;
        captureOperatorUndoSnapshotV266("다음 경기 진행");
        round.stages.push(ladderStage);
      } else if (pointStageCount < pointLimit) {
        const nextIndex = pointStageCount + 1;
        generatedStageName = `포인트 ${nextIndex}차전`;
        captureOperatorUndoSnapshotV266("다음 경기 진행");
        round.stages.push(generatePointStage(allPlayers, round.index, round.stages.length + 1, generatedStageName));
      } else {
        const totals = computePointTotals(round);
        if (!totals.length) return showError("결정전을 만들 참가자가 부족합니다.");
        const lowScoreTree = isPointFiveTreeMode(state.settings.matchMode);
        if (lowScoreTree) {
          const ranking = getPointTreeRanking(totals);
          if (ranking.length < 2) return showError("트리타기를 진행할 참가자가 부족합니다.");
          const tieGroups = getPointTreeSplitTieGroupsV320(ranking);
          const nextStage = tieGroups.length
            ? makePointTreeTieBreakStage(ranking, round)
            : makePointTreeLadderStage(round, ranking, 1);
          generatedStageName = nextStage.name;
          captureOperatorUndoSnapshotV266("다음 경기 진행");
          round.stages.push(nextStage);
        } else {
          const finalists = selectPointFinalistsByCutoff(totals, state.settings.laneCount, false);
          if (finalists.length < 2) return showError("결정전을 만들 참가자가 부족합니다.");
          // v311: more racers than lanes because of a tie at the cutoff (e.g. 11·11·8·8 on 3 lanes):
          // only the tied racers race first for the open spot(s); the clear leaders wait in the final.
          const cutoffSplit = splitPointCutoffTieV311(finalists, state.settings.laneCount);
          if (cutoffSplit) {
            const source = totals.map(item => ({ id: item.id, name: item.name, team: item.team, total: item.total }));
            const tieStage = makePointCutoffTieStageV311(round, cutoffSplit.tied, cutoffSplit.seeds, cutoffSplit.spots, source);
            generatedStageName = tieStage.name;
            captureOperatorUndoSnapshotV266("다음 경기 진행");
            round.stages.push(tieStage);
          } else {
          generatedStageName = getPointFinalLabel(state.settings.matchMode);
          const finalStage = generateStage(finalists.map(p => ({ id: p.id, name: p.name, team: p.team })), round.index, round.stages.length + 1, generatedStageName);
          finalStage.type = "pointFinal";
          finalStage.pointFinalRule = "top-score";
          finalStage.pointFinalSource = totals.map(item => ({ id: item.id, name: item.name, team: item.team, total: item.total }));
          captureOperatorUndoSnapshotV266("다음 경기 진행");
          round.stages.push(finalStage);
          }
        }
      }

      state.broadcast = { mode: "stage", roundIndex, stageIndex: round.stages.length - 1 };
      activeRoundIndex = roundIndex;
      scheduleDrawnStage(round.stages[round.stages.length - 1], lastStage);
      logTournamentAction("다음 경기 생성", generatedStageName);
      renderOperator();
      syncOperatorLiveStateV269("createPointNextStage");
      requestAnimationFrame(() => document.getElementById("currentStageTop")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }

    function getActualPlayersFromStage(stage) {
      const players = [];
      stage.groups.forEach(group => group.slots.forEach(player => {
        if (!player.isEmptyLane && !isPlayerWithdrawn(player.id)) players.push({ id: player.id, name: player.name, team: player.team });
      }));
      return players;
    }

    function getLosersFromStage(stage) {
      const selected = new Set(getSelectedFromStage(stage).map(player => player.id));
      return getActualPlayersFromStage(stage).filter(player => !selected.has(player.id));
    }

    function createRevivalStage(roundIndex) {
      if (!canModifyTournamentAction("패자부활전 생성")) return;
      const round = state.qualifierRounds[roundIndex];
      if (!round || !round.stages.length) return showError("패자부활전을 만들 기준 단계가 없습니다.");

      const baseStageIndex = round.stages.length - 1;
      const baseStage = round.stages[baseStageIndex];

      if (baseStage.type === "points" || baseStage.type === "pointFinal") {
        return showError("포인트전 단계에서는 패자부활전을 생성하지 않습니다.");
      }
      if (baseStage.type === "revival") {
        return showError("패자부활전 안에서 다시 패자부활전을 만들 수 없습니다.");
      }

      if (!ensureAdvanceStageCompleteV280(baseStage)) return;
      const winners = getSelectedFromStage(baseStage);
      if (!winners.length) return showError("현재 단계에서 먼저 진출자를 선택하세요.");

      const losers = getLosersFromStage(baseStage);
      if (losers.length < 2) return showError("패자부활전을 만들 탈락자가 부족합니다.");

      const revivalStage = generateStage(losers, round.index, round.stages.length + 1, `패자부활전`);
      revivalStage.type = "revival";
      revivalStage.revivalBaseStageIndex = baseStageIndex;
      revivalStage.revivalBaseStageName = baseStage.name;
      captureOperatorUndoSnapshotV266("다음 경기 진행");
      round.stages.push(revivalStage);

      state.broadcast = { mode: "stage", roundIndex, stageIndex: round.stages.length - 1 };
      activeRoundIndex = roundIndex;
      saveLiveState();
      renderOperator();
      requestAnimationFrame(() => document.getElementById("currentStageTop")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }

    function createRevivalNextStage(roundIndex) {
      if (!canModifyTournamentAction("패자부활 다음 경기 생성")) return;
      const round = state.qualifierRounds[roundIndex];
      const lastStage = round.stages[round.stages.length - 1];

      if (lastStage.type === "revival") {
        if (!ensureAdvanceStageCompleteV280(lastStage)) return;
        const baseStage = round.stages[lastStage.revivalBaseStageIndex];
        const baseWinners = baseStage ? getSelectedFromStage(baseStage) : [];
        const revivalWinners = getSelectedFromStage(lastStage);
        const merged = [...baseWinners, ...revivalWinners];
        const unique = Array.from(new Map(merged.map(player => [player.id, player])).values());

        if (unique.length < 2) return showError("합류 후 다음 단계를 만들 참가자가 부족합니다.");
        const nextName = getNextStageName(round, unique.length);
        const nextStage = generateStage(unique, round.index, round.stages.length + 1, nextName);
        scheduleDrawnStage(nextStage, baseStage, lastStage);
        nextStage.type = "merged";
        nextStage.mergedFromRevival = true;
        captureOperatorUndoSnapshotV266("다음 경기 진행");
        round.stages.push(nextStage);
      } else {
        if (!ensureAdvanceStageCompleteV280(lastStage)) return;
        const selected = getSelectedFromStage(lastStage);
        if (selected.length === 0) return showError("다음 단계로 보낼 진출자가 없습니다.");
        if (selected.length === 1) return showError("다음 단계 생성은 진출자 2명 이상부터 가능합니다.");
        if (!ensureAdvancementMakesProgressV280(lastStage, selected, round.stages.length + 1)) return;
        const nextName = getNextStageName(round, selected.length);
        captureOperatorUndoSnapshotV266("다음 경기 진행");
        const nextStage = generateStage(selected, round.index, round.stages.length + 1, nextName);
        scheduleDrawnStage(nextStage, lastStage);
        round.stages.push(nextStage);
      }

      state.broadcast = { mode: "stage", roundIndex, stageIndex: round.stages.length - 1 };
      activeRoundIndex = roundIndex;
      saveLiveState();
      renderOperator();
      requestAnimationFrame(() => document.getElementById("currentStageTop")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }

    function startQualifierRound(roundIndex) {
      ensureStateDefaults();
      if (state.tournament.status !== "running") {
        if (state.tournament.status === "draft") return startTournamentAsync();
        showError("진행 중인 대회에서만 라운드를 시작할 수 있습니다.");
        return false;
      }
      if (!canModifyTournamentAction("라운드 시작")) return;
      if (isGgpMode()) {
        if (state.qualifierRounds.some((round, index) => index < roundIndex && !isRoundCompleteV275(round))) return showError("이전 라운드를 먼저 완료하세요.");
        if (state.finalRace || isRoundCompleteV275(state.qualifierRounds[roundIndex]) || state.qualifierRounds.some((round, index) => index > roundIndex && round.stages.length)) return showError("확정된 라운드는 한 단계 되돌리기로 수정하세요.");
        if (state.qualifierRounds[roundIndex]?.stages?.length && !confirm("현재 라운드의 경기 결과를 지우고 재추첨할까요?")) return;
        captureOperatorUndoSnapshotV266("GGP 라운드 시작");
        prepareGgpRound(roundIndex);
        activeRoundIndex = roundIndex;
        state.broadcast = { mode: "stage", roundIndex, stageIndex: 0 };
        saveLiveState(); renderOperator(); return;
      }
      if (!validateTournamentMetaRequired()) return;
      ensureTournamentStarted();

      const round = state.qualifierRounds[roundIndex];
      const players = getEligibleParticipants();
      const error = validateStart(players, "예선");
      if (error) return showError(error);

      captureOperatorUndoSnapshotV266("라운드 시작");
      round.noFinalist = false;
      round.finalistStatus = "";
      round.noFinalistReason = "";
      if (isPointRound(roundIndex)) {
        round.stagePlan = makePointStagePlan(state.settings.matchMode);
        round.stages = [];
        round.finalist = null;
        round.stages = [generatePointStage(players, round.index, 1, "포인트 1차전")];
      } else if (isRevivalMode()) {
        const plan = makeStagePlan(players.length, state.settings.laneCount).map(name => name === "라운드 결승" ? "결승" : name);
        round.stagePlan = [...plan, "패자부활 삽입 가능"];
        round.stages = [];
        round.finalist = null;
        round.stages = [generateStage(players, round.index, 1, plan[0])];
      } else {
        const plan = makeStagePlan(players.length, state.settings.laneCount);
        round.stagePlan = plan;
        round.stages = [];
        round.finalist = null;
        round.stages = [generateStage(players, round.index, 1, plan[0])];
      }
      // Starting the next round: the last heat of the previous round gets heat 1 off.
      const previousRoundLastStage = state.qualifierRounds[roundIndex - 1]?.stages?.at(-1);
      if (round.stages[0] && avoidBackToBackFirstHeatV308(round.stages[0], previousRoundLastStage) && round.stages[0].type !== "pointTieBreak") {
        round.stages[0].groups.forEach((group, i) => { group.name = `${i + 1}조`; });
      }

      state.finalRace = null;
      state.broadcast = { mode: "stage", roundIndex, stageIndex: 0 };
      activeRoundIndex = roundIndex;
      saveLiveState();
      renderOperator();
    }

    /* v311: 재추첨 re-draws only the heat list of the current stage. Earlier stages, point scores and
       other rounds stay as they are (it used to restart the whole round and wipe every result). */
    function redrawCurrentStageV311(roundIndex) {
      ensureStateDefaults();
      const round = state.qualifierRounds[roundIndex];
      if (!round?.stages?.length) return startQualifierRound(roundIndex);
      if (isGgpMode()) return startQualifierRound(roundIndex);
      if (!canModifyTournamentAction("재추첨")) return;
      if (state.finalRace || round.finalist || isRoundNoFinalistV275(round) || state.qualifierRounds.some((item, index) => index > roundIndex && item.stages?.length)) {
        return showError("이미 확정된 라운드입니다. 고칠 때는 '한 단계 되돌리기'를 사용하세요.");
      }
      const stageIndex = round.stages.length - 1;
      const stage = round.stages[stageIndex];
      if (["pointTieBreak", "pointLadder"].includes(stage.type)) return showError("트리타기 경기는 순서가 정해져 있어 재추첨할 수 없습니다. '한 단계 되돌리기'를 사용하세요.");
      const hasResults = (stage.groups || []).some(group => (group.advanceIds || []).length || Object.keys(group.points || {}).length);
      const note = stageIndex > 0 ? `\n이전 경기(${round.stages.slice(0, stageIndex).map(item => item.name).join(", ")}) 기록은 그대로 남습니다.` : "";
      if (!confirm(`'${stage.name}' 조 편성을 다시 뽑을까요?${hasResults ? "\n이 경기에 입력한 결과만 지워집니다." : ""}${note}`)) return;
      // A first stage with no results yet re-reads the participant list, like before.
      if (stageIndex === 0 && !hasResults && round.stages.length === 1) return startQualifierRound(roundIndex);
      const players = getActualPlayersFromStage(stage);
      if (players.length < 2) return showError("다시 뽑을 선수가 부족합니다.");
      captureOperatorUndoSnapshotV266("재추첨");
      const drawn = generateStage(players, round.index, stage.stageIndex || stageIndex + 1, stage.name);
      stage.groups = drawn.groups.map(group => stage.type === "points" ? { ...group, points: {} } : group);
      stage.meta = { ...(stage.meta || {}), ...drawn.meta };
      stage.resultEntryIds = [];
      if (stageIndex > 0) {
        scheduleDrawnStage(stage, round.stages[stageIndex - 1]);
      } else if (avoidBackToBackFirstHeatV308(stage, state.qualifierRounds[roundIndex - 1]?.stages?.at(-1)) && stage.type !== "pointTieBreak") {
        stage.groups.forEach((group, i) => { group.name = `${i + 1}조`; });
      }
      state.broadcast = { mode: "stage", roundIndex, stageIndex };
      activeRoundIndex = roundIndex;
      logTournamentAction("재추첨", `${round.title || ""} ${stage.name}`.trim());
      saveLiveState();
      renderOperator();
      syncOperatorLiveStateV269("redrawCurrentStage");
      scheduleSettledLiveSyncV272("redrawCurrentStage");
    }

    function resetQualifierRound(roundIndex) {
      if (!canModifyTournamentAction("라운드 초기화")) return;
      const round = state.qualifierRounds[roundIndex];
      if (isGgpMode() && !canEditGgpStage(roundIndex, round.stages.length - 1)) return;
      captureOperatorUndoSnapshotV266("라운드 초기화");
      if (isGgpMode()) round.ggpFinalists = [];
      round.stagePlan = [];
      round.stages = [];
      round.finalist = null;
      round.noFinalist = false;
      round.finalistStatus = "";
      round.noFinalistReason = "";
      state.finalRace = null;

      if (state.broadcast.roundIndex === roundIndex) {
        state.broadcast = { mode: "stage", roundIndex, stageIndex: 0 };
      }

      saveLiveState();
      renderOperator();
    }

    function recordStageEntry(stage, playerId, selected) {
      const order = (stage.resultEntryIds || []).filter(id => !samePlayerIdV280(id, playerId));
      if (selected) order.push(playerId);
      stage.resultEntryIds = order;
    }

    function stageAdvancementOrder(stage) {
      if (stage.type === "ggpQualifier") {
        const confirmed = [...stage.groups].sort((a, b) => (a.confirmationOrder || 0) - (b.confirmationOrder || 0));
        return confirmed.flatMap(getSelectedGroupPlayersV280);
      }
      const players = stage.type === "points" ? getActualPlayersFromStage(stage) : getSelectedFromStage(stage);
      const order = new Map((stage.resultEntryIds || []).map((id, index) => [String(id), index]));
      // A legacy result with no entry time precedes new entries in its saved order.
      return players.sort((a, b) => (order.get(String(a.id)) ?? -1) - (order.get(String(b.id)) ?? -1));
    }

    // v308 rest rule: players who raced in the last heat that was just run must not race in heat 1 of the
    // newly drawn stage. Only the order of heats changes; opponents and lanes from the draw stay as they are.
    function avoidBackToBackFirstHeatV308(stage, previousStage) {
      const groups = stage?.groups;
      if (!Array.isArray(groups) || groups.length < 2) return false;
      const lastGroup = (previousStage?.groups || [])
        .filter(group => group && (group.slots || []).some(player => player && !player.isEmptyLane))
        .at(-1);
      if (!lastGroup) return false;
      const restingIds = new Set(lastGroup.slots.filter(player => player && !player.isEmptyLane).map(player => String(player.id)));
      const hasResting = group => (group?.slots || []).some(player => player && !player.isEmptyLane && restingIds.has(String(player.id)));
      if (!hasResting(groups[0])) return false;
      const index = groups.findIndex(group => !hasResting(group));
      if (index <= 0) return false;
      const [moved] = groups.splice(index, 1);
      groups.unshift(moved);
      return true;
    }

    function scheduleDrawnStage(stage, ...sourceStages) {
      if (stage.groups.length < 2) return;
      const priority = sourceStages.filter(Boolean).flatMap(stageAdvancementOrder);
      stage.groups = scheduleGroupsByAdvancement(stage.groups, priority);
      avoidBackToBackFirstHeatV308(stage, sourceStages.filter(Boolean).at(-1));
      if (stage.type !== "pointTieBreak") stage.groups.forEach((group, i) => { group.name = `${i + 1}조`; });
    }

    // Only schedule heats after the draw has decided all opponents and lanes.
    function scheduleGroupsByAdvancement(groups, qualifiers) {
      const rank = new Map(qualifiers.map((player, index) => [String(player.id), index]));
      // Unranked heats (only seeds or empty lanes) keep their draw order at the end.
      const priority = group => Math.min(rank.size, ...group.slots.filter(player => !player.isEmptyLane)
        .map(player => rank.get(String(player.id)) ?? rank.size));
      return [...groups].sort((a, b) => priority(a) - priority(b));
    }

    function getSelectedFromStage(stage) {
      const selected = [];
      const seen = new Set();
      (stage?.groups || []).forEach(group => {
        getSelectedGroupPlayersV280(group).forEach(player => {
          const key = String(player.id);
          if (seen.has(key)) return;
          seen.add(key);
          selected.push({ id: player.id, name: player.name, team: player.team });
        });
      });
      return selected;
    }

    function getUnresolvedAdvanceGroupsV280(stage) {
      return (stage?.groups || []).filter(group => {
        const activePlayers = getActiveGroupPlayersV280(group);
        return activePlayers.length > 0 && getSelectedGroupPlayersV280(group).length === 0;
      });
    }

    function ensurePointStageCompleteV280(stage) {
      const incomplete = (stage?.groups || []).filter(group => !groupHasCompletePointScoresV280(group));
      if (!incomplete.length) return true;
      showError(`점수가 입력되지 않은 조가 있습니다: ${incomplete.map(group => group.name || "조").join(", ")}`);
      return false;
    }

    function ensureAdvanceStageCompleteV280(stage) {
      const incomplete = getUnresolvedAdvanceGroupsV280(stage);
      if (!incomplete.length) return true;
      showError(`진출자가 선택되지 않은 조가 있습니다: ${incomplete.map(group => group.name || "조").join(", ")}`);
      return false;
    }

    function ensureAdvancementMakesProgressV280(stage, selected, nextStageIndex) {
      const activePlayers = (stage?.groups || []).flatMap(getActiveGroupPlayersV280);
      const activeIds = new Set(activePlayers.map(player => String(player.id)));
      const selectedIds = new Set((selected || []).map(player => String(player.id)));
      const activeGroupCount = (stage?.groups || []).filter(group => getActiveGroupPlayersV280(group).length > 0).length;
      const nextGroupCount = getPlannedGroupCountV280(selectedIds.size, state.settings.laneCount, nextStageIndex);
      if (selectedIds.size < activeIds.size || nextGroupCount < activeGroupCount) return true;
      showError("현재 참가자가 모두 진출자로 선택되어 대진이 줄어들지 않습니다. 각 조의 실제 진출자만 선택하세요.");
      return false;
    }

    function getActivePlayersFromStageV275(stage) {
      const players = [];
      (stage?.groups || []).forEach(group => {
        (group?.slots || []).forEach(player => {
          if (player && !player.isEmptyLane && !isPlayerWithdrawn(player.id)) {
            players.push({ id: player.id, name: player.name, team: player.team });
          }
        });
      });
      return players;
    }

    function isRoundNoFinalistV275(round) {
      return Boolean(round?.noFinalist || round?.finalistStatus === "none");
    }

    function isRoundCompleteV275(round) {
      return Boolean(round?.finalist || isRoundNoFinalistV275(round));
    }

    function roundCompleteCountV275() {
      return (state.qualifierRounds || []).filter(isRoundCompleteV275).length;
    }

    function getFinalistPlayersV275() {
      return (state.qualifierRounds || []).map(round => round.finalist).filter(Boolean);
    }

    function getCrowRoundsV275() {
      return (state.qualifierRounds || []).slice(0, 3);
    }

    function getCrowQualifiedCountV275() {
      return getCrowRoundsV275().reduce((sum, round) => sum + ((round?.crowFinalists || []).length), 0);
    }

    function areCrowRoundsCompleteV275() {
      const rounds = getCrowRoundsV275();
      return rounds.length >= 3 && rounds.every(round => (round?.crowFinalists || []).length >= 3 || isRoundNoFinalistV275(round));
    }

    function canConfirmNoFinalistV275(stage) {
      return isConfirmableRoundFinalStageV228(stage) && getActivePlayersFromStageV275(stage).length === 0;
    }

    function getNextStageName(round, nextPlayersCount) {
      const nextStageIndex = (round?.stages || []).length + 1;
      const dynamicPlan = makeStagePlan(nextPlayersCount, state.settings.laneCount, nextStageIndex);
      const nextName = dynamicPlan[0] || "준결승";
      return isRevivalMode() && nextName === "라운드 결승" ? "결승" : nextName;
    }

    function createNextStage(roundIndex) {
      ensureStateDefaults();
      if (!canModifyTournamentAction("다음 경기 생성")) return;
      const round = state.qualifierRounds[roundIndex];
      if (!round || !round.stages.length) return showError("먼저 해당 라운드를 시작하세요.");

      if (isGgpMode()) return createGgpNextStage(roundIndex);
      if (isPointRound(roundIndex)) return createPointNextStage(roundIndex);
      if (isRevivalMode()) return createRevivalNextStage(roundIndex);

      const lastStage = round.stages[round.stages.length - 1];
      if (isConfirmableRoundFinalStageV228(lastStage)) return showError("라운드 결승에서는 다음 단계 생성 대신 결승 진출자를 확정하세요.");

      if (!ensureAdvanceStageCompleteV280(lastStage)) return;
      const selected = getSelectedFromStage(lastStage);
      if (selected.length === 0) return showError("다음 단계로 보낼 진출자가 없습니다.");
      if (selected.length === 1) return showError("다음 단계 생성은 진출자 2명 이상부터 가능합니다.");
      if (!ensureAdvancementMakesProgressV280(lastStage, selected, round.stages.length + 1)) return;

      const nextName = getNextStageName(round, selected.length);
      captureOperatorUndoSnapshotV266("다음 경기 진행");
      const nextStage = generateStage(selected, round.index, round.stages.length + 1, nextName);
      scheduleDrawnStage(nextStage, lastStage);
      round.stages.push(nextStage);
      state.broadcast = { mode: "stage", roundIndex, stageIndex: round.stages.length - 1 };
      activeRoundIndex = roundIndex;
      renderOperator();
      syncOperatorLiveStateV269("createNextStage-v280");
      requestAnimationFrame(() => document.getElementById("currentStageTop")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
function setBroadcastStage(roundIndex, stageIndex) {
      if (state?.tournament?.status === "running" && !canModifyTournamentAction("LIVE 경기 전환")) return;
      state.broadcast = { mode: "stage", roundIndex, stageIndex };
      activeRoundIndex = roundIndex;
      renderOperator();
      syncOperatorLiveStateV269("setBroadcastStage");
    }

    function toggleAdvance(roundIndex, stageIndex, groupId, playerId) {
      if (!canModifyTournamentAction("진출자 변경")) return;
      const stage = state.qualifierRounds[roundIndex]?.stages[stageIndex];
      if (!stage) return;
      const group = stage.groups.find(item => String(item.id) === String(groupId));
      if (!group) return;

      const player = group.slots.find(item => samePlayerIdV280(item.id, playerId));
      if (!player || player.isEmptyLane) return;
      if (isPlayerWithdrawn(player.id)) return showError("이탈 처리된 선수는 진출자로 선택할 수 없습니다.");

      if (isGgpMode() && !canEditGgpStage(roundIndex, stageIndex)) return;
      if (isGgpMode() && !(group.advanceIds || []).includes(player.id) && getSelectedGroupPlayersV280(group).length >= ggpAdvanceLimit(stage.type)) return showError(`이 경기는 최대 ${ggpAdvanceLimit(stage.type)}명까지 선택할 수 있습니다.`);
      group.advanceIds = group.advanceIds || [];
      const wasSelected = group.advanceIds.some(id => samePlayerIdV280(id, player.id));
      captureOperatorUndoSnapshotV266(wasSelected ? "진출 선택 해제" : "진출 선택");
      if (isGgpMode()) group.ggpResultConfirmed = false;
      else recordStageEntry(stage, player.id, !wasSelected);
      if (wasSelected) {
        group.advanceIds = group.advanceIds.filter(id => !samePlayerIdV280(id, player.id));
      } else {
        group.advanceIds.push(player.id);
      }

      state.broadcast = { mode: "stage", roundIndex, stageIndex };
      activeRoundIndex = roundIndex;
      logTournamentAction("진출자 변경", `${stage.name || "현재 단계"} / ${group.name || "조"} / ${player.name || player.id}: ${wasSelected ? "해제" : "선택"}`);
      saveLiveState();
      renderOperator();
    }

    function setLaneCount(laneCount) {
      ensureStateDefaults();
      if (isGgpMode() && laneCount !== 5) return showError("GGP 최종전은 5레인입니다.");
      if (state.tournament?.status === "running" && !canModifyTournamentAction("레인 수 변경")) return;
      if (isTournamentLocked() && !confirm("대회가 시작/종료된 상태입니다. 레인 수를 바꾸면 기록이 꼬일 수 있습니다. 계속할까요?")) return;
      if (state.qualifierRounds.some(round => round.stages.length) || state.finalRace) {
        if (!confirm("경기 타입을 바꾸면 현재 대진표가 라운드 초기화됩니다. 계속할까요?")) return;
      }

      const inputText = state.inputText;
      const previousSettings = { ...state.settings };
      const previousTournament = { ...state.tournament };

      state = makeInitialState(laneCount);
      state.inputText = inputText;
      state.settings = { ...state.settings, ...previousSettings, laneCount, nextGroupSize: "" };
      state.tournament = previousTournament;
      state.qualifierRounds = makeQualifierRounds(laneCount, state.settings.matchMode);
      state.finalRace = null;
      activeRoundIndex = 0;
      saveLiveState();
      renderOperator();
    }

    function setSetting(key, value) {
      if (isGgpMode() && ["excludeFinalists", "forcedGroupCount", "nextGroupSize"].includes(key)) return;
      state.settings[key] = value;
      renderOperator();
    }

    function showError(message) {
      const el = document.getElementById("error");
      if (!el) return;
      el.style.display = message ? "block" : "none";
      el.textContent = message;
    }

    function decodePayload(text) {
      return JSON.parse(decodeURIComponent(escape(atob(text))));
    }

    function getHashParams() {
      const raw = location.hash.startsWith("#") ? location.hash.slice(1) : "";
      return new URLSearchParams(raw);
    }


    function localDateKey(date = new Date()) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, "0");
      const d = String(date.getDate()).padStart(2, "0");
      return `${y}${m}${d}`;
    }

    function liveSessionDateKey() {
      ensureStateDefaults();
      const started = state.tournament?.startedAtISO || state.tournament?.startedAtDisplay || "";
      const parsed = started ? new Date(started) : null;
      if (parsed && !Number.isNaN(parsed.getTime())) return localDateKey(parsed);
      const stored = localStorage.getItem("mini4wdActiveLiveDate");
      if (stored) return stored;
      const today = localDateKey(new Date());
      safeSetItem("mini4wdActiveLiveDate", today);
      return today;
    }

    function buildAutoTournamentId() {
      ensureStateDefaults();
      const venue = state.tournament?.venue || (typeof currentVenueName === "function" ? currentVenueName() : "venue") || "venue";
      const name = state.tournament?.name || "tournament";
      const date = liveSessionDateKey();
      return normalizeKey(`${venue}-${name}-${date}`) || DEFAULT_TOURNAMENT_ID;
    }

    function buildUniqueTournamentIdV278() {
      const base = buildAutoTournamentId();
      const entropy = Math.random().toString(36).slice(2, 8);
      return normalizeKey(`${base}-${Date.now().toString(36)}-${entropy}`) || `${DEFAULT_TOURNAMENT_ID}-${Date.now()}`;
    }

    function activateAutoLiveSession(forceNew = false, preferredId = "") {
      ensureStateDefaults();
      const canonicalId = buildAutoTournamentId();
      const signature = canonicalId;
      const previousSignature = localStorage.getItem("mini4wdActiveLiveSignature") || "";
      const previousId = localStorage.getItem("mini4wdActiveLiveId") || "";
      const stateLiveId = String(state.tournament?.liveId || "");
      const shouldReuseStateId = !forceNew && state.tournament.status === "running" && stateLiveId;
      const shouldReuseStoredId = !forceNew && state.tournament.status === "running" && previousSignature === signature && previousId;
      // A restored or newly-started v278 tournament has a unique, noncanonical
      // ID. The explicit private-state ID is authoritative; rebuilding the
      // canonical name here would orphan the original private/public records.
      const id = preferredId || (shouldReuseStateId ? stateLiveId : shouldReuseStoredId ? previousId : canonicalId);
      state.tournament.liveId = id;
      state.tournament.liveSignature = signature;
      firebaseTournamentId = id;
      safeSetItem("mini4wdTournamentId", id);
      safeSetItem("mini4wdActiveLiveId", id);
      safeSetItem("mini4wdActiveLiveSignature", signature);
      safeSetItem("mini4wdActiveLiveDate", liveSessionDateKey());
      return id;
    }

    function participantTextFromRoundsV274(sourceState = state) {
      const seen = new Set();
      const lines = [];
      (sourceState?.qualifierRounds || []).forEach(round => {
        (round?.stages || []).forEach(stage => {
          (stage?.groups || []).forEach(group => {
            (group?.slots || []).forEach(slot => {
              if (!slot || slot.isEmptyLane || !slot.name) return;
              const id = String(slot.id || `${slot.name}/${slot.team || ""}`);
              if (seen.has(id)) return;
              seen.add(id);
              lines.push(`${slot.name}${slot.team ? "/" + slot.team : ""}`);
            });
          });
        });
      });
      return lines.join("\n");
    }

    function participantInputTextV274(sourceState = state) {
      const locked = String(sourceState?.tournament?.lockedParticipants || "");
      const input = String(sourceState?.inputText || "");
      if (sourceState?.tournament?.status === "running" && locked.trim()) return locked;
      return input.trim() ? input : locked;
    }

    function stabilizeParticipantInputV274(next, imported = {}) {
      const importedHasInput = Object.prototype.hasOwnProperty.call(imported || {}, "inputText");
      const importedInput = importedHasInput ? String(imported?.inputText || "") : "";
      const locked = String(next?.tournament?.lockedParticipants || "");
      const reconstructed = participantTextFromRoundsV274(imported || {});
      if (next?.tournament?.status === "running" && locked.trim()) {
        next.inputText = locked;
      } else if (importedInput.trim()) {
        next.inputText = importedInput;
      } else if (locked.trim()) {
        next.inputText = locked;
      } else if (reconstructed.trim()) {
        next.inputText = reconstructed;
      }
      if (next?.tournament?.status === "running" && !String(next.tournament.lockedParticipants || "").trim() && String(next.inputText || "").trim()) {
        next.tournament.lockedParticipants = next.inputText;
      }
      return next;
    }

    function exportState() {
      // Keep the private->public participant aliases in the private state so
      // adding a late racer or a derived CROW slot never renumbers existing
      // public IDs on a later publish.
      ensurePublicParticipantAliasesV278(state);
      const inputText = participantInputTextV274();
      const tournament = {
        ...state.tournament,
        remoteWriteProtocolV279: RTDB_WRITE_PROTOCOL_V279,
        lockedParticipants: state.tournament?.lockedParticipants || (state.tournament?.status === "running" ? inputText : state.tournament?.lockedParticipants),
        venueId: typeof currentVenueId === "function" ? currentVenueId() : (state.tournament?.venueId || ""),
        venue: state.tournament?.venue || (typeof currentVenueName === "function" ? currentVenueName() : ""),
        raceClass: typeof normalizeRaceClassName === "function" ? normalizeRaceClassName(state.tournament?.raceClass || "오픈") : (state.tournament?.raceClass || "오픈")
      };
      return {
        inputText,
        settings: state.settings,
        tournament,
        activeRoundIndex,
        broadcast: state.broadcast,
        qualifierRounds: state.qualifierRounds,
        finalRace: state.finalRace,
        ...(state.entryShowV363 ? { entryShowV363: state.entryShowV363 } : {}),
        updatedAt: state.updatedAt || firebaseServerNowV279()
      };
    }

    function makePublicLivePayload(sourceState = exportState()) {
      const publicState = makePublicStatePayload(sourceState);
      const explicitLiveId = normalizeOptionalKeyV278(sourceState?.tournament?.liveId);
      const id = explicitLiveId || getCurrentTournamentId();
      const isRunning = publicState.tournament.status === "running";
      const payload = {
        protocolVersion: RTDB_WRITE_PROTOCOL_V279,
        id,
        liveSignature: buildAutoTournamentId(),
        registryGeneration: String(sourceState?.tournament?.activeRegistryGeneration || ""),
        venueId: publicState.tournament.venueId || currentVenueId(),
        venueName: publicState.tournament.venue || currentVenueName(),
        tournamentName: publicState.tournament.name || "대회명 미입력",
        raceClass: publicState.tournament.raceClass || "오픈",
        status: publicState.tournament.status || "draft",
        live: isRunning,
        liveKeyLabel: `${publicState.tournament.venue || currentVenueName()} · ${publicState.tournament.name || "대회명 미입력"} · ${liveSessionDateKey()}`,
        updatedAt: publicState.updatedAt || firebaseServerNowV279(),
        state: publicState
      };
      const expectedRunningAt = Number(
        sourceState?.tournament?.finishSyncPreviousUpdatedAt
        || sourceState?.tournament?.autoClosePreviousUpdatedAt
        || 0
      );
      if (expectedRunningAt) payload.expectedRunningUpdatedAtV278 = expectedRunningAt;
      const terminalAttemptId = terminalAttemptIdentityV278(sourceState);
      if (terminalAttemptId) payload.terminalAttemptIdV278 = terminalAttemptId;
      return payload;
    }

    function liveFreshTimestampV272(payload) {
      const value = payload?.state?.updatedAt ?? payload?.updatedAt ?? 0;
      return Number(value || 0) || 0;
    }

    function stampRemoteStateProtocolV279(sourceState) {
      if (!sourceState || typeof sourceState !== "object") return sourceState;
      sourceState.remoteWriteProtocolV279 = RTDB_WRITE_PROTOCOL_V279;
      sourceState.tournament = sourceState.tournament || {};
      sourceState.tournament.remoteWriteProtocolV279 = RTDB_WRITE_PROTOCOL_V279;
      return sourceState;
    }

    function stampPublicLiveProtocolV279(payload) {
      if (!payload || typeof payload !== "object") return payload;
      payload.protocolVersion = RTDB_WRITE_PROTOCOL_V279;
      if (payload.state && typeof payload.state === "object") stampRemoteStateProtocolV279(payload.state);
      return payload;
    }

    function liveFreshStatusV272(payload) {
      const body = payload?.state || payload || {};
      return String(body?.tournament?.status || payload?.status || "");
    }

    function liveRegistryGenerationV278(payload) {
      const body = payload?.state || payload || {};
      return String(payload?.registryGeneration || body?.tournament?.activeRegistryGeneration || "");
    }

    function liveGenerationsMatchV278(left, right) {
      const leftGeneration = liveRegistryGenerationV278(left);
      const rightGeneration = liveRegistryGenerationV278(right);
      return (!leftGeneration && !rightGeneration)
        || Boolean(leftGeneration && rightGeneration && leftGeneration === rightGeneration);
    }

    function liveWriteFenceV278(payload) {
      const body = payload?.state || payload || {};
      return String(body?.tournament?.liveWriteFenceV278 || "");
    }

    function liveWriteFenceSequenceV278(payload) {
      const body = payload?.state || payload || {};
      return Math.max(0, Number(body?.tournament?.liveWriteFenceSequenceV278 || 0) || 0);
    }

    function expectedRunningTimestampV278(payload) {
      const body = payload?.state || payload || {};
      return Number(
        payload?.expectedRunningUpdatedAtV278
        || body?.tournament?.finishSyncPreviousUpdatedAt
        || body?.tournament?.autoClosePreviousUpdatedAt
        || 0
      ) || 0;
    }

    function terminalAttemptIdentityV278(payload) {
      const body = payload?.state || payload || {};
      const tournament = body?.tournament || {};
      if (tournament.endedAtISO) return `ended:${String(tournament.endedAtISO)}`;
      if (payload?.terminalAttemptIdV278) return String(payload.terminalAttemptIdV278);
      if (tournament.finishSyncTerminalUpdatedAt) return `finish:${Number(tournament.finishSyncTerminalUpdatedAt)}`;
      if (tournament.autoCloseAttemptId) return `auto:${String(tournament.autoCloseAttemptId)}`;
      return "";
    }

    function isGenericTerminalRemoteSyncBlockedV278(sourceState = state) {
      return ["finished", "archived"].includes(String(sourceState?.tournament?.status || ""));
    }

    function liveProgressRankV272(payload) {
      const body = payload?.state || payload || {};
      const broadcast = body.broadcast || {};
      const active = Number(body.activeRoundIndex ?? broadcast.roundIndex ?? 0) || 0;
      const round = Number(broadcast.roundIndex ?? active) || 0;
      const stage = Number(broadcast.stageIndex ?? 0) || 0;
      const finalistCount = Array.isArray(body.qualifierRounds) ? body.qualifierRounds.filter(item => item && (item.finalist || item.noFinalist || item.finalistStatus === "none")).length : 0;
      const finalRank = body.finalRace ? 1000000 : 0;
      return finalRank + (active * 10000) + (round * 1000) + (stage * 10) + finalistCount;
    }

    function isLiveRegressionAllowedV272(reason = "") {
      // UI recovery actions still receive a fresh timestamp before writing, so
      // they do not need a blanket bypass. A bypass here lets a stale local
      // running snapshot overwrite an already-finished remote tournament.
      return false;
    }

    function shouldAcceptFreshLiveValueV272(currentValue, nextValue, reason = "manual") {
      if (nextValue === null) return true;
      if (!currentValue || isLiveRegressionAllowedV272(reason)) return true;
      if (!liveGenerationsMatchV278(currentValue, nextValue)) return false;
      const currentStatus = liveFreshStatusV272(currentValue);
      const nextStatus = liveFreshStatusV272(nextValue);
      if (["finished", "archived"].includes(currentStatus) && nextStatus === "running") return false;
      if (["finished", "archived"].includes(currentStatus) && ["finished", "archived"].includes(nextStatus)) {
        const currentAttempt = terminalAttemptIdentityV278(currentValue);
        const nextAttempt = terminalAttemptIdentityV278(nextValue);
        if (currentAttempt || nextAttempt) {
          if (!currentAttempt || !nextAttempt || currentAttempt !== nextAttempt) return false;
        } else if (liveFreshTimestampV272(currentValue) !== liveFreshTimestampV272(nextValue)) {
          return false;
        }
      }
      const currentAt = liveFreshTimestampV272(currentValue);
      const nextAt = liveFreshTimestampV272(nextValue);
      if (currentStatus === "running" && ["finished", "archived"].includes(nextStatus)) {
        const expectedRunningAt = expectedRunningTimestampV278(nextValue);
        // A local score can be newer than the last completed remote write.
        // Its terminal payload already contains that progress, so only a
        // genuinely newer remote runner may supersede the finish attempt.
        if (expectedRunningAt && currentAt > expectedRunningAt) return false;
      }
      if (currentAt && nextAt && nextAt < currentAt) return false;
      if (currentAt && nextAt && nextAt === currentAt && liveProgressRankV272(nextValue) < liveProgressRankV272(currentValue)) return false;
      return true;
    }

    function writeFreshLiveValueV272(db, path, nextValue, reason = "manual") {
      const ref = db?.ref ? db.ref(path) : null;
      if (!ref) return Promise.reject(new Error(`Firebase reference is unavailable: ${path}`));
      const candidateValue = nextValue && String(path || "").startsWith(`${PUBLIC_LIVE_PATH}/`)
        ? stampPublicLiveProtocolV279(nextValue)
        : nextValue;
      if (typeof ref.transaction !== "function") {
        return ref.set(candidateValue).then(() => true);
      }
      return ref.transaction(currentValue => {
        // Abort the transaction when freshness rejects the candidate. Returning
        // the current value is reported by Firebase as committed=true even
        // though no write happened, which can make callers advance state on a
        // false success.
        return shouldAcceptFreshLiveValueV272(currentValue, candidateValue, reason) ? candidateValue : undefined;
      }).then(result => {
        if (!result || result.committed === false) {
          const error = new Error(`Firebase transaction was not committed: ${path}`);
          error.code = "FRESH_LIVE_REJECTED_V278";
          error.currentValue = result?.snapshot?.val ? result.snapshot.val() : undefined;
          throw error;
        }
        return true;
      }).catch(error => {
        console.warn("v272 fresh live write failed", path, error);
        throw error;
      });
    }

    function tournamentRecordWithStateV278(currentRecord, nextState) {
      const protocolState = stampRemoteStateProtocolV279(nextState);
      const tournament = protocolState?.tournament || {};
      const envelope = {
        ...(currentRecord?.state ? currentRecord : {}),
        protocolVersion: RTDB_WRITE_PROTOCOL_V279,
        venueId: String(tournament.venueId || ""),
        registryGeneration: String(tournament.activeRegistryGeneration || ""),
        status: String(tournament.status || ""),
        state: protocolState,
        updatedAt: protocolState?.updatedAt || firebaseServerNowV279()
      };
      return envelope;
    }

    async function runExistingServerValueTransactionV289(ref, updateFn) {
      if (!ref || typeof ref.get !== "function" || typeof ref.transaction !== "function") {
        throw new Error("Firebase existing-value transaction is unavailable");
      }
      const knownSnapshot = await ref.get();
      const knownValue = knownSnapshot?.val ? knownSnapshot.val() : null;
      if (knownValue == null) return { committed: false, snapshot: knownSnapshot };
      return ref.transaction(currentValue => {
        // The compat SDK can invoke a guarded transaction with a provisional
        // null even after get() returned the existing server record. Seed only
        // from that exact read; Firebase still reruns the updater against any
        // authoritative value that changed before commit.
        currentValue = currentValue == null ? knownValue : currentValue;
        return updateFn(currentValue);
      }, null, false);
    }

    function writeFreshTournamentStateV278(db, id, nextState, reason = "manual", options = {}) {
      const path = `tournaments/${id}`;
      const ref = db?.ref ? db.ref(path) : null;
      if (!ref || typeof ref.transaction !== "function") {
        return Promise.reject(new Error(`Firebase transaction is unavailable: ${path}`));
      }
      return ref.transaction(currentRecord => {
        const currentState = currentRecord?.state || currentRecord;
        const currentFence = liveWriteFenceV278(currentState);
        const nextFence = liveWriteFenceV278(nextState);
        const currentFenceSequence = liveWriteFenceSequenceV278(currentState);
        const nextFenceSequence = liveWriteFenceSequenceV278(nextState);
        // Records created before the fence rollout may adopt one fence. Once
        // present, changing or removing it needs an explicit checked rotation.
        const fenceMatches = (!currentFence && !nextFence)
          || (!currentFence && Boolean(nextFence))
          || Boolean(
            currentFence
            && nextFence
            && currentFence === nextFence
            && currentFenceSequence === nextFenceSequence
          );
        if (currentState && !fenceMatches) {
          const expectedCurrentAt = Number(options.expectedCurrentUpdatedAt || 0);
          const canRotateFence = Boolean(
            options.allowFenceRotation === true
            && nextFence
            && nextFenceSequence > currentFenceSequence
            && expectedCurrentAt
            && liveFreshTimestampV272(currentState) === expectedCurrentAt
          );
          if (!canRotateFence) return;
        }
        const expectedCurrentAt = Number(options.expectedCurrentUpdatedAt || 0);
        if (currentState && expectedCurrentAt && liveFreshTimestampV272(currentState) !== expectedCurrentAt) return;
        if (!shouldAcceptFreshLiveValueV272(currentState, nextState, reason)) return;
        return tournamentRecordWithStateV278(currentRecord, nextState);
      }).then(result => {
        if (!result || result.committed === false) {
          const currentRecord = result?.snapshot?.val ? result.snapshot.val() : undefined;
          const error = new Error(`Firebase transaction was not committed: ${path}`);
          error.code = "FRESH_LIVE_REJECTED_V278";
          error.currentValue = currentRecord?.state || currentRecord;
          throw error;
        }
        return true;
      }).catch(error => {
        console.warn("v278 fresh tournament root write failed", path, error);
        throw error;
      });
    }

    function localTournamentMatchesV278(id) {
      const expectedId = String(id || "");
      if (!expectedId) return false;
      const knownIds = [
        state?.tournament?.liveId,
        firebaseTournamentId,
        (() => { try { return localStorage.getItem("mini4wdTournamentId"); } catch (error) { return ""; } })()
      ].map(value => String(value || "")).filter(Boolean);
      return knownIds.length === 0 || knownIds.includes(expectedId);
    }

    function applyAuthoritativeTournamentStateV278(id, sourceState, options = {}) {
      if (!sourceState || typeof sourceState !== "object") return false;
      const exactId = String(id || sourceState?.tournament?.liveId || "");
      state = normalizeImportedState(sourceState);
      activeRoundIndex = Math.max(0, Math.min(
        Number(state.activeRoundIndex || 0),
        Math.max(0, (state.qualifierRounds || []).length - 1)
      ));
      state.activeRoundIndex = activeRoundIndex;
      if (exactId) {
        state.tournament.liveId = exactId;
        firebaseTournamentId = exactId;
        safeSetItem("mini4wdTournamentId", exactId);
      }
      if (liveFreshStatusV272(state) === "running" && exactId) {
        const signature = String(state.tournament?.liveSignature || buildAutoTournamentId() || exactId);
        state.tournament.liveSignature = signature;
        safeSetItem("mini4wdActiveLiveId", exactId);
        safeSetItem("mini4wdActiveLiveSignature", signature);
        safeSetItem("mini4wdActiveLiveDate", liveSessionDateKey());
      } else {
        try {
          localStorage.removeItem("mini4wdActiveLiveId");
          localStorage.removeItem("mini4wdActiveLiveSignature");
          localStorage.removeItem("mini4wdActiveLiveDate");
        } catch (error) {}
      }
      if (options.persist !== false) persistCurrentState();
      return true;
    }

    async function releaseClaimedOperationLeaseExactV278(venueId, tournamentId, registryGeneration) {
      if (typeof window.releaseOperationLeaseV178 !== "function") return false;
      return window.releaseOperationLeaseV178(false, venueId, {
        tournamentId: String(tournamentId || ""),
        registryGeneration: String(registryGeneration || "")
      });
    }

    async function readVerifiedRunningTournamentV278(db, id) {
      if (!db || !id) return { valid: false, reason: "missing-target" };
      const [privateSnap, publicSnap] = await Promise.all([
        db.ref(`tournaments/${id}`).get(),
        db.ref(`${PUBLIC_LIVE_PATH}/${id}`).get()
      ]);
      const privateRecord = privateSnap.val();
      const privateState = privateRecord?.state || privateRecord;
      const publicRecord = publicSnap.val();
      if (!privateState || liveFreshStatusV272(privateState) !== "running") {
        return { valid: false, reason: "private-not-running", privateState, publicRecord };
      }
      if (publicRecord && liveFreshStatusV272(publicRecord) !== "running") {
        return { valid: false, reason: "public-not-running", privateState, publicRecord };
      }
      const venueId = normalizeOptionalKeyV278(
        privateState?.tournament?.venueId
        || privateState?.tournament?.venue
        || privateState?.tournament?.venueName
        || ""
      );
      if (!venueId) return { valid: false, reason: "missing-venue", privateState, publicRecord };
      const activeSnap = await db.ref(`activeTournaments/${venueId}`).get();
      const active = activeSnap.val();
      const privateGeneration = liveRegistryGenerationV278(privateState);
      const publicGeneration = liveRegistryGenerationV278(publicRecord);
      const activeGeneration = String(active?.registryGeneration || "");
      const serverHasGeneration = Boolean(privateGeneration || publicGeneration || activeGeneration);
      const generationMatches = serverHasGeneration
        ? Boolean(privateGeneration)
          && privateGeneration === activeGeneration
          && (!publicRecord || publicGeneration === privateGeneration)
        : !privateGeneration && !publicGeneration && !activeGeneration;
      const valid = Boolean(
        active?.status === "running"
        && String(active?.tournamentId || active?.id || "") === String(id)
        && generationMatches
      );
      return {
        valid,
        reason: valid ? "verified" : "registry-mismatch",
        privateState,
        publicRecord,
        active,
        venueId,
        registryGeneration: privateGeneration
      };
    }

    function scheduleSettledLiveSyncV272(reason = "settled-live-sync-v272") {
      [160, 720, 1600].forEach(delay => {
        setTimeout(() => {
          try { syncOperatorLiveStateV269(`${reason}-settle-v272-${delay}`); }
          catch (error) { console.warn("v272 settled live sync failed", error); }
        }, delay);
      });
    }
    function startAllFirstStages() {
      ensureStateDefaults();
      if (!validateTournamentMetaRequired()) return;
      ensureTournamentStarted();
      if (state.tournament.status !== "running") {
        state.tournament.status = "running";
        state.settings.firebaseAutoSave = true;
        activateAutoLiveSession(true);
        state.tournament.lockedParticipants = state.inputText;
        state.tournament.lockedSettings = {
          matchMode: state.settings.matchMode,
          laneCount: state.settings.laneCount
        };
        createAutoSnapshot("대회 시작");
        logTournamentAction("대회 시작", state.tournament.name || "");
      }

      const players = getEligibleParticipants();
      const error = validateStart(players, "예선");
      if (error) return showError(error);

      state.qualifierRounds.forEach(round => {
        round.stagePlan = [];
        round.stages = [];
        round.finalist = null;
      });
      state.finalRace = null;

      if (isGgpMode()) {
        state.qualifierRounds.forEach(round => { round.ggpFinalists = []; round.noFinalist = false; round.finalistStatus = ""; });
        prepareGgpRound(0);
        state.broadcast = { mode: "stage", roundIndex: 0, stageIndex: 0 };
        activeRoundIndex = 0;
        renderOperator(); return;
      }
      state.qualifierRounds.forEach((round, index) => {
        const roundPlayers = state.settings.excludeFinalists ? getEligibleParticipants() : parseParticipants();

        if (isPointRound(index)) {
          round.stagePlan = makePointStagePlan(state.settings.matchMode);
          round.stages = [generatePointStage(roundPlayers, round.index, 1, "포인트 1차전")];
        } else if (isRevivalMode()) {
          const plan = makeStagePlan(roundPlayers.length, state.settings.laneCount).map(name => name === "라운드 결승" ? "결승" : name);
          round.stagePlan = [...plan, "패자부활 삽입 가능"];
          round.stages = [generateStage(roundPlayers, round.index, 1, plan[0])];
        } else {
          const plan = makeStagePlan(roundPlayers.length, state.settings.laneCount);
          round.stagePlan = plan;
          round.stages = [generateStage(roundPlayers, round.index, 1, plan[0])];
        }
      });

      state.broadcast = { mode: "stage", roundIndex: 0, stageIndex: 0 };
      activeRoundIndex = 0;
      renderOperator();
    }

    function firebaseStatusSummaryV231() {
      const text = String(firebaseStatusText() || "");
      if (text.startsWith("오류")) return "오류";
      if (text.startsWith("연결됨")) return "연결됨";
      return "대기";
    }




    function getWithdrawnPlayerIdSet() {
      ensureStateDefaults();
      return new Set((state.tournament.withdrawnPlayerIds || []).map(String));
    }

    function isPlayerWithdrawn(playerId) {
      return getWithdrawnPlayerIdSet().has(String(playerId || ""));
    }

    function setWithdrawnPlayer(playerId, withdrawn = true) {
      ensureStateDefaults();
      const id = String(playerId || "");
      if (!id) return;
      const ids = getWithdrawnPlayerIdSet();
      if (withdrawn) ids.add(id);
      else ids.delete(id);
      state.tournament.withdrawnPlayerIds = Array.from(ids);
    }

    function makeEmptyLaneSlot(lane) {
      return {
        id: `empty-lane-${lane}-${Math.random().toString(36).slice(2, 8)}`,
        name: "빈 레인",
        team: "",
        lane,
        isEmptyLane: true
      };
    }

    function normalizeEmergencyParticipant(name, team = "") {
      const cleanName = String(name || "").trim();
      const cleanTeam = String(team || "").trim();
      if (!cleanName) return null;
      const numbered = splitPlayerNoV329(cleanName);
      const byNo = numbered ? findRosterByNoV329(numbered.no) : null;
      if (byNo) {
        return { id: byNo.id, name: numbered.rest || byNo.nickname || byNo.name || cleanName, team: cleanTeam || byNo.team || "", realName: byNo.realName || "", contact: byNo.contact || "", contactStatus: byNo.contactStatus || contactStatusOf(byNo), venueId: byNo.venueId || currentVenueId(), venueName: byNo.venueName || currentVenueName(), ...(byNo.absentV331 ? { absentV331: true } : {}) };
      }
      const roster = findRosterMatch(cleanName, cleanTeam);
      if (roster) {
        return { id: roster.id, name: cleanName, team: cleanTeam || roster.team || "", realName: roster.realName || "", contact: roster.contact || "", contactStatus: roster.contactStatus || contactStatusOf(roster), venueId: roster.venueId || currentVenueId(), venueName: roster.venueName || currentVenueName() };
      }
      return { id: `late-${Date.now()}-${slugId(cleanName)}`, name: cleanName, team: cleanTeam, realName: "", contact: "", contactStatus: "missing", venueId: currentVenueId(), venueName: currentVenueName() };
    }

    function getAllStagePlayers() {
      const map = new Map();
      const add = player => {
        if (!player || player.isEmptyLane || !player.id) return;
        map.set(String(player.id), { id: String(player.id), name: player.name || player.nickname || player.id, team: player.team || "" });
      };
      parseParticipants().forEach(add);
      (state.qualifierRounds || []).forEach(round => (round.stages || []).forEach(stage => (stage.groups || []).forEach(group => (group.slots || []).forEach(add))));
      if (state.finalRace?.group?.slots) state.finalRace.group.slots.forEach(add);
      if (Array.isArray(state.finalRace?.groups)) state.finalRace.groups.forEach(group => (group.slots || []).forEach(add));
      return Array.from(map.values()).sort((a, b) => String(a.name).localeCompare(String(b.name), "ko"));
    }

    function getEmergencyTargetStage() {
      ensureStateDefaults();
      const b = state.broadcast || {};
      if (b.mode === "stage" && state.qualifierRounds?.[b.roundIndex]?.stages?.[b.stageIndex]) {
        return { roundIndex: b.roundIndex, stageIndex: b.stageIndex, stage: state.qualifierRounds[b.roundIndex].stages[b.stageIndex] };
      }
      const round = state.qualifierRounds?.[activeRoundIndex];
      if (round?.stages?.length) {
        return { roundIndex: activeRoundIndex, stageIndex: round.stages.length - 1, stage: round.stages[round.stages.length - 1] };
      }
      return null;
    }

    function samePlayerIdV280(left, right) {
      return String(left ?? "") === String(right ?? "");
    }

    function getActiveGroupPlayersV280(group) {
      return (group?.slots || []).filter(player => player && !player.isEmptyLane && !isPlayerWithdrawn(player.id));
    }

    function getSelectedGroupPlayersV280(group) {
      const activePlayers = getActiveGroupPlayersV280(group);
      const selected = [];
      const seen = new Set();
      (group?.advanceIds || []).forEach(id => {
        const player = activePlayers.find(item => samePlayerIdV280(item.id, id));
        const key = String(player?.id ?? "");
        if (!player || seen.has(key)) return;
        seen.add(key);
        selected.push(player);
      });
      return selected;
    }

    function groupHasCompletePointScoresV280(group) {
      const activePlayers = getActiveGroupPlayersV280(group);
      if (!activePlayers.length) return true;
      const points = group?.points || {};
      return activePlayers.every(player => Object.prototype.hasOwnProperty.call(points, String(player.id)));
    }

    function groupHasResult(group, stage) {
      if (!group) return false;
      if (String(stage?.type || "").startsWith("ggp")) return group.ggpResultConfirmed === true;
      const activePlayers = getActiveGroupPlayersV280(group);
      if (!activePlayers.length) return true;
      if (stage?.type === "points") return groupHasCompletePointScoresV280(group);
      const selectedCount = getSelectedGroupPlayersV280(group).length;
      if (stage?.type === "pointTieBreak") return selectedCount === activePlayers.length;
      return selectedCount > 0;
    }

    function addPlayerToStage(stage, player) {
      const laneCount = state.settings.laneCount || 3;
      for (const group of (stage.groups || [])) {
        if (groupHasResult(group, stage)) continue;
        const empty = (group.slots || []).find(slot => slot.isEmptyLane);
        if (empty) {
          const lane = empty.lane || ((group.slots || []).length + 1);
          Object.assign(empty, { ...player, lane, isEmptyLane: false });
          return true;
        }
      }
      const groupIndex = (stage.groups || []).length + 1;
      const slots = Array.from({ length: laneCount }, (_, index) => index === 0 ? { ...player, lane: 1 } : makeEmptyLaneSlot(index + 1));
      const newGroup = { id: `${stage.id || "stage"}-late-g${groupIndex}-${Math.random().toString(36).slice(2, 8)}`, name: `${groupIndex}조`, slots, advanceIds: [] };
      if (stage.type === "points" || stage.type === "pointFinal") newGroup.points = {};
      stage.groups = stage.groups || [];
      stage.groups.push(newGroup);
      return true;
    }

    function emergencyAddParticipant() {
      if (!canModifyTournamentAction("진행 중 참가자 추가")) return;
      if (isGgpMode() && state.tournament.status === "running") {
        const target = getEmergencyTargetStage();
        if (state.finalRace || target?.stage?.type !== "ggpQualifier" || isRoundCompleteV275(state.qualifierRounds[target.roundIndex])) return showError("GGP 참가자 추가는 현재 라운드 예선에서만 가능합니다.");
      }
      const name = document.getElementById("emergencyAddName")?.value.trim();
      const team = document.getElementById("emergencyAddTeam")?.value.trim();
      const player = normalizeEmergencyParticipant(name, team);
      if (!player) return showError("추가할 선수명을 입력하세요.");
      if (player.absentV331) return showError(`#${memberNoFromIdV331(player.id)} 회원은 오늘 참석을 안 눌렀어요. 참석을 눌러야 경기에 나갈 수 있어요.`);
      const existing = getAllStagePlayers().find(item => String(item.id) === String(player.id) || (item.name === player.name && item.team === player.team));
      if (existing && !isPlayerWithdrawn(existing.id)) return showError("이미 대회 명단 또는 현재 경기 안에 있는 선수입니다.");
      const rosterNo = memberNoFromIdV331(player.id) || playerNoOfV329(loadRoster().find(item => String(item.id) === String(player.id)));
      const line = `${rosterNo ? `#${rosterNo} ` : ""}${player.name}${player.team ? "/" + player.team : ""}`;
      const lines = String(state.inputText || "").split(/\r?\n/).map(v => v.trim()).filter(Boolean);
      if (!lines.some(v => { const e = parseQuickLineV315(v); return e && e.name === player.name && e.team === (player.team || ""); })) state.inputText = [...lines, line].join("\n");
      if (state.tournament?.status === "running") state.tournament.lockedParticipants = state.inputText;
      setWithdrawnPlayer(player.id, false);
      const target = getEmergencyTargetStage();
      if (state.tournament.status === "running" && target?.stage) {
        addPlayerToStage(target.stage, player);
        state.broadcast = { mode: "stage", roundIndex: target.roundIndex, stageIndex: target.stageIndex };
        activeRoundIndex = target.roundIndex;
      }
      createAutoSnapshot("진행 중 선수 추가");
      logTournamentAction("선수 추가", `${player.name}${player.team ? " / " + player.team : ""}`);
      saveLiveState();
      renderOperator();
    }

    function emergencyWithdrawParticipant() {
      if (!canModifyTournamentAction("진행 중 선수 제외")) return;
      const playerId = document.getElementById("emergencyWithdrawPlayer")?.value;
      if (!playerId) return showError("제외할 선수를 선택하세요.");
      const player = getAllStagePlayers().find(item => String(item.id) === String(playerId));
      if (!player) return showError("선수를 찾을 수 없습니다.");
      if (!confirm(`${player.name} 선수를 현재 이후 경기에서 제외할까요?\n이미 확정된 과거 결과는 유지됩니다.`)) return;
      setWithdrawnPlayer(playerId, true);
      let changed = 0;
      (state.qualifierRounds || []).forEach((round, roundIndex) => {
        (round.stages || []).forEach((stage, stageIndex) => {
          const isBeforeBroadcast = state.broadcast?.mode === "stage" && (roundIndex < state.broadcast.roundIndex || (roundIndex === state.broadcast.roundIndex && stageIndex < state.broadcast.stageIndex));
          if (isBeforeBroadcast) return;
          (stage.groups || []).forEach(group => {
            if (groupHasResult(group, stage)) return;
            (group.slots || []).forEach((slot, slotIndex) => {
              if (String(slot.id) === String(playerId)) {
                group.slots[slotIndex] = makeEmptyLaneSlot(slot.lane || slotIndex + 1);
                changed += 1;
              }
            });
          });
        });
      });
      const finalGroups = state.finalRace?.groups || (state.finalRace?.group ? [state.finalRace.group] : []);
      finalGroups.forEach(group => {
        if (groupHasResult(group, { type: state.finalRace?.type || "final" })) return;
        (group.slots || []).forEach((slot, slotIndex) => {
          if (String(slot.id) === String(playerId)) {
            group.slots[slotIndex] = makeEmptyLaneSlot(slot.lane || slotIndex + 1);
            changed += 1;
          }
        });
      });
      createAutoSnapshot("진행 중 선수 제외");
      logTournamentAction("선수 제외", `${player.name} · 변경 슬롯 ${changed}`);
      saveLiveState();
      renderOperator();
    }

    /* v355: 경기 화면의 "선수 빼기·추가" 버튼 → 기타 탭 맨 위의 참가자 조정 칸으로 바로 이동 */
    function openEmergencyAdjustV355() {
      if (!canOperate()) return;
      if (isOperatorSectionTabsV323()) setOperatorMobileSectionV323("tools");
      requestAnimationFrame(() => {
        const card = document.getElementById("emergencyAdjustCardV355");
        if (!card) return;
        const top = card.getBoundingClientRect().top + window.scrollY - 12;
        window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
      });
    }
    window.openEmergencyAdjustV355 = openEmergencyAdjustV355;

    /* v359: 이미 종료된 잘못된 대회는 저장된 결과 기록을 지우고(관리자만, 서버 규칙도 관리자만 삭제 허용) 새 대회 준비로 넘어간다. */
    async function deleteFinishedTournamentV359() {
      ensureStateDefaults();
      if (!["finished", "archived"].includes(state.tournament?.status || "")) return false;
      if (!isAdminUser()) { alert("종료된 대회 기록은 관리자 계정만 지울 수 있어요."); return false; }
      if (state.tournament.finishSyncPending) { alert("종료 상태가 아직 서버에 저장되지 않았습니다. 먼저 '종료 저장 재시도'를 완료하세요."); return false; }
      const name = state.tournament.name || "(이름 없는 대회)";
      if (!confirm(`[1/2] 종료된 "${name}" 대회를 지울까요?\n결과 기록과 시즌 랭킹에서도 빠지고, 화면은 새 대회 준비로 넘어가요.\n선수 명단은 그대로 남아요.`)) return false;
      const id = getWritableTournamentIdV278(state) || state.tournament.recordId || "";
      const venueId = currentVenueId();
      if (!id) { alert("이 대회의 기록 번호를 찾지 못해 지우지 않았어요."); return false; }
      const deleted = await deleteAdminTournamentRecord(id, venueId, { confirmText: "[2/2] 지우면 되돌릴 수 없어요. 정말 지울까요?", afterDelete: () => {} });
      if (!deleted) return false;
      try { logTournamentAction("종료 대회 삭제", name); } catch (error) {}
      await prepareNewTournamentFromFinished({ skipConfirm: true, skipRecord: true });
      alert("대회를 지웠어요. 선수 명단은 남아 있어서 바로 다시 만들 수 있어요.");
      return true;
    }
    window.deleteFinishedTournamentV359 = deleteFinishedTournamentV359;

    /* v358: 잘못 만든 진행 중 대회를 지우는 칸. 기존 강제 종료(대진·결과·점수를 지우고 기록 없이 끝냄)를 그대로 쓴다. */
    function renderDeleteTournamentCardV358() {
      const finishedV359 = ["finished", "archived"].includes(state.tournament?.status || "");
      if (finishedV359) {
        if (!isAdminUser()) return "";
        return `<section class="card delete-tournament-card-v358" id="deleteTournamentCardV358"><h2>잘못 만든 대회 지우기</h2><p class="hint">이미 끝난 대회예요. 지우면 결과 기록과 시즌 랭킹에서도 빠지고, 새 대회 준비 화면으로 넘어가요. 선수 명단은 그대로 남아요.</p><button class="danger" style="width:100%; margin-top:8px;" onclick="deleteFinishedTournamentV359()">이 대회 지우기</button></section>`;
      }
      if (state.tournament?.status !== "running" || !state.tournament?.liveId || !canOperate()) return "";
      return `<section class="card delete-tournament-card-v358" id="deleteTournamentCardV358"><h2>잘못 만든 대회 지우기</h2><p class="hint">대진·결과·점수를 모두 지우고 기록에도 남기지 않아요. 선수 명단은 그대로 남아서 바로 다시 만들 수 있어요.</p><button class="danger" style="width:100%; margin-top:8px;" onclick="forceEndTournament()">이 대회 지우기</button></section>`;
    }

    function renderEmergencyAdjustPanel() {
      const isRunning = state.tournament?.status === "running";
      const players = getAllStagePlayers();
      const withdrawn = getWithdrawnPlayerIdSet();
      const options = players.map(player => `<option value="${escapeAttr(player.id)}">${escapeHtml(player.name)}${player.team ? " / " + escapeHtml(player.team) : ""}${withdrawn.has(String(player.id)) ? " · 제외됨" : ""}</option>`).join("");
      return `<section class="card emergency-adjust-card-v99" id="emergencyAdjustCardV355"><h2>선수 빼기·추가</h2><div class="emergency-adjust-grid-v99"><div><label for="emergencyAddName">추가할 선수</label><input class="mini-input" id="emergencyAddName" placeholder="이름 또는 #회원번호" /></div><div><label for="emergencyAddTeam">팀명</label><input class="mini-input" id="emergencyAddTeam" placeholder="선택" /></div></div><button class="primary" style="width:100%; margin-top:8px;" onclick="emergencyAddParticipant()">경기 명단에 추가</button><div style="margin-top:12px;"><label for="emergencyWithdrawPlayer">빠지는 선수 (차량 고장 등)</label><select class="mini-input" id="emergencyWithdrawPlayer"><option value="">선수 선택</option>${options}</select></div><button class="danger" style="width:100%; margin-top:8px;" onclick="emergencyWithdrawParticipant()">이후 경기에서 제외</button>${withdrawn.size ? `<p class="hint" style="margin-top:8px;">제외 처리: ${Array.from(withdrawn).length}명</p>` : ""}</section>`;
    }

    function setUiSurfaceV149(surface) {
      MINI4WD_SURFACE_CLASSES.forEach(className => document.body.classList.remove(className));
      if (surface) document.body.classList.add(`surface-${surface}`);
      document.documentElement.setAttribute("data-ui-surface", surface || "");
    }

    let operatorMobileSectionV323 = "match";
    let operatorLastStatusV323 = "";
    let __operatorRenderLiveSyncTimerV269 = null;
    let __operatorRenderLiveSyncLastAtV269 = 0;

    function scheduleOperatorRenderLiveSyncV269(reason = "operator-render-v269") {
      try {
        ensureStateDefaults();
        if (window.__mini4wdAutoCloseBusyV278) return;
        if (state.tournament.status !== "running") return;
        const now = Date.now();
        if (now - __operatorRenderLiveSyncLastAtV269 < 4000) return;
        __operatorRenderLiveSyncLastAtV269 = now;
        clearTimeout(__operatorRenderLiveSyncTimerV269);
        __operatorRenderLiveSyncTimerV269 = setTimeout(() => {
          try { syncOperatorLiveStateV269(reason); } catch (error) { console.warn("v269 render live sync failed", error); }
        }, 700);
      } catch (error) {}
    }

    function renderOperator() {
      startConnectionWatchV381();
      setUiSurfaceV149("operator");
      ensureStateDefaults();
      document.body.classList.remove("tv-mode");
      document.body.classList.remove("live-lobby-page-v88");
      document.body.classList.remove("live-lobby-page-v89");
      document.body.classList.add("operator-light-page-v95");
      resetMetricCacheV122();
      loadOperatorMetricHistory();
      saveOperatorRenderStateV122("renderOperator");

      const players = parseParticipants();
      const estimatedGroups = players.length ? Math.ceil(players.length / state.settings.laneCount) : 0;
      const finalizedCount = roundCompleteCountV275();
      activeRoundIndex = Math.min(activeRoundIndex, state.qualifierRounds.length - 1);
      const activeRound = state.qualifierRounds[activeRoundIndex];
      const isMobileOperatorView = (() => {
        try {
          if (window.matchMedia && window.matchMedia("(max-width: 760px)").matches) return true;
          if (window.matchMedia && window.matchMedia("(pointer: coarse) and (max-width: 1024px)").matches) return true;
          return window.innerWidth <= 760;
        } catch (error) { return false; }
      })();
      const hasActiveStage = Boolean(activeRound?.stages?.length);
      const shouldOpenSetupPanel = !isMobileOperatorView || (!hasActiveStage && state.tournament.status !== "running");
      const operatorHeaderDescription = "";
      const operatorStatusV323 = String(state.tournament?.status || "draft");
      if (operatorStatusV323 !== operatorLastStatusV323) {
        operatorMobileSectionV323 = "match";
        operatorLastStatusV323 = operatorStatusV323;
      }

      app.innerHTML = `
        <div class="wrap app-shell-v211 app-shell-v224 operator-shell-v211 operator-shell-v224 operator-shell-v226 operator-shell-v227" data-op-section-v323="${escapeAttr(operatorMobileSectionV323)}" data-op-status-v323="${escapeAttr(operatorStatusV323)}">
          ${renderUnifiedPageHeaderV173({
            className: "operator-titlebar-v132 operator-titlebar-v224 operator-titlebar-v226 operator-titlebar-v249",
            kicker: "☰ 메뉴",
            kickerOnClick: "openHomeMenuV326()",
            title: `${matchModeLabel()} · ${state.settings.laneCount}레인`,
            description: operatorHeaderDescription,
            stats: []
          })}

          ${renderOperatorCommandBarV224()}
          ${renderOperatorOverviewV226(activeRound, {
            players,
            estimatedGroups,
            finalizedCount,
            roundIndex: activeRoundIndex,
            isMobileOperatorView
          })}

          <div class="layout ui-workspace-v211 ui-workspace-v224 operator-workspace-v211 operator-workspace-v224 operator-workspace-v226 operator-workspace-v227">
            <main class="main-area ui-work-main-v224 operator-main-v211 operator-main-v224 operator-main-v226 operator-main-v227" id="operatorMatchAreaV147">
              <section class="operator-task-stack-v224 operator-task-stack-v227" aria-label="운영 현재 작업">
                ${renderOperatorFinalShortcutV245()}
                ${renderActiveRound(activeRound, activeRoundIndex)}
                ${renderOperatorFinalPanelV224()}
              </section>
            </main>

            <aside class="side-area ui-work-side-v224 operator-control-pages operator-side-v211 operator-side-v224 operator-side-v226 operator-side-v227" id="operatorControlAreaV147">
              ${renderOperatorSetupPanelV224(shouldOpenSetupPanel)}
              ${renderOperatorToolsPanelV224()}
            </aside>
          </div>
          ${renderOperatorUndoFloatV266(isMobileOperatorView)}
          ${renderOperatorMobileDockV226(activeRound, activeRoundIndex)}
        </div>
      `;
      bindForcedGroupCountInputs(app);
      scheduleOperatorRenderLiveSyncV269("operator-render-v269");
    }

    function renderUiStatusStripV224(items = [], className = "") {
      const rows = items.filter(item => item && (item.value || item.value === 0));
      if (!rows.length) return "";
      return `<section class="ui-status-strip-v224 ${escapeAttr(className)}">${rows.map(item => `<div class="ui-status-item-v224"><span>${escapeHtml(item.label || "")}</span><strong>${escapeHtml(item.value)}</strong></div>`).join("")}</section>`;
    }

    function renderUiPanelHeadV224(options = {}) {
      const kicker = options.kicker ? `<span class="ui-panel-kicker-v224">${escapeHtml(options.kicker)}</span>` : "";
      const title = options.title ? `<strong>${escapeHtml(options.title)}</strong>` : "";
      const meta = options.meta ? `<small>${escapeHtml(options.meta)}</small>` : "";
      const actions = Array.isArray(options.actions) && options.actions.length
        ? `<span class="ui-panel-actions-v224">${options.actions.join("")}</span>`
        : "";
      return `<div class="ui-panel-head-v224"><span>${kicker}${title}${meta}</span>${actions}</div>`;
    }

    function renderOperatorSubheadV230(options = {}) {
      const kicker = options.kicker ? `<span>${escapeHtml(options.kicker)}</span>` : "";
      const title = options.title ? `<strong>${escapeHtml(options.title)}</strong>` : "";
      const meta = options.meta ? `<small>${escapeHtml(options.meta)}</small>` : "";
      return `<div class="operator-subhead-v230">${kicker}<div>${title}${meta}</div></div>`;
    }

    function getOperatorControlContextV246(round) {
      const currentStageIndex = round?.stages?.length ? round.stages.length - 1 : -1;
      const currentStage = currentStageIndex >= 0 ? round.stages[currentStageIndex] : null;
      const progress = getOperatorStageProgressV225(currentStage);
      const stageLabel = currentStage ? `${round.title} · ${currentStage.name}` : `${round?.title || "라운드"} 준비`;
      const progressLabel = currentStage ? `${progress.done}/${progress.total}조 입력` : `${parseParticipants().length}명 대기`;
      const nextGroupText = currentStage
        ? `${progress.nextName || "다음 조"}${progress.nextPlayers ? ` · ${progress.nextPlayers}${progress.extraCount ? ` 외 ${progress.extraCount}명` : ""}` : ""}`
        : "";
      return { currentStageIndex, currentStage, progress, stageLabel, progressLabel, nextGroupText };
    }

    function renderOperatorOverviewV226(round, counts = {}) {
      const { currentStage, progress, stageLabel, progressLabel, nextGroupText } = getOperatorControlContextV246(round);
      const players = counts.players || parseParticipants();
      const participantCount = players.filter(player => player && !player.isEmptyLane).length;
      const estimatedGroups = counts.estimatedGroups ?? (participantCount ? Math.ceil(participantCount / state.settings.laneCount) : 0);
      const finalizedCount = counts.finalizedCount ?? roundCompleteCountV275();
      const totalGroups = currentStage?.groups?.length || estimatedGroups;
      const currentGroupValue = currentStage
        ? `${progress.nextIndex >= 0 ? progress.nextIndex + 1 : progress.total}/${progress.total}`
        : totalGroups;
      const tournamentName = state.tournament?.name || "대회명 미입력";
      const venueName = state.tournament?.venue || currentVenueName() || "경기장 미입력";
      const raceClass = normalizeRaceClassName(state.tournament?.raceClass || "오픈");
      const roundIndex = counts.roundIndex ?? activeRoundIndex;
      const isMobileOperatorView = !!counts.isMobileOperatorView;
      // v323: while preparing, the quick start already asks for the name and players,
      // so the overview shows one status line instead of a meta line and three counters.
      const isDraftV323 = String(state.tournament?.status || "draft") === "draft";
      const statusTextV323 = isDraftV323
        ? `${statusLabel("draft")} · 참가자 ${participantCount}명`
        : statusLabel(state.tournament?.status || "draft");
      return `<section class="operator-overview-v226 ui-panel-v224 ${isDraftV323 ? "operator-overview-draft-v323" : ""}" aria-label="운영 현황">
        <div class="operator-overview-current-v226">
          <small>${escapeHtml(statusTextV323)}</small>
          <strong>${escapeHtml(stageLabel)}</strong>
          ${currentStage ? `<span class="operator-overview-next-v246">${escapeHtml(nextGroupText || "현재 조 대기")}</span><b class="operator-overview-progress-v246">${escapeHtml(progressLabel)}</b>` : ""}
          ${isDraftV323 ? "" : `<span class="operator-overview-meta-v246">${escapeHtml(`${tournamentName} · ${venueName} · ${raceClass}`)}</span>`}
        </div>
        ${isDraftV323 ? "" : `<div class="operator-overview-stat-v226"><small>참가자</small><strong>${participantCount}</strong></div>
        <div class="operator-overview-stat-v226"><small>현재 조</small><strong>${escapeHtml(currentGroupValue)}</strong></div>
        <div class="operator-overview-stat-v226"><small>진출 확정</small><strong>${finalizedCount}/${state.qualifierRounds.length}</strong></div>`}
        ${renderOperatorStepsV313()}
        ${renderOperatorNextTaskV314(round, roundIndex, participantCount, nextGroupText)}
        ${renderOperatorControlConsoleV226(round, roundIndex, isMobileOperatorView)}
        <div class="error operator-feedback-v228" id="error"></div>
      </section>`;
    }

    const OPERATOR_ROUTE_ICONS_V313 = { "회원": "👥", "회원관리": "👥", "선수": "👥", "선수 명단": "👥", "기록": "📋", "라이브": "📺", "관리": "⚙️", "출력": "🖨️" };

    // v313: one-line progress (준비 → 1R … → 결승) so the operator sees where the tournament is.
    function renderOperatorStepsV313() {
      ensureMenuStyleV313();
      const status = String(state.tournament?.status || "draft");
      const rounds = state.qualifierRounds || [];
      const finished = status === "finished" || status === "archived";
      const finalStarted = Boolean(state.finalRace);
      const steps = [{ label: "준비", state: status === "draft" ? "current" : "done" }];
      rounds.forEach((round, index) => {
        const complete = isRoundCompleteV275(round);
        const current = !finished && !finalStarted && status !== "draft" && !complete && (index === activeRoundIndex || (round.stages || []).length > 0);
        steps.push({ label: `${index + 1}R`, state: finished || complete ? "done" : current ? "current" : "todo" });
      });
      if (!steps.some(step => step.state === "current") && !finished && !finalStarted && status !== "draft") {
        const firstTodo = steps.find(step => step.state === "todo");
        if (firstTodo) firstTodo.state = "current";
      }
      steps.push({ label: "결승", state: finished ? "done" : finalStarted ? "current" : "todo" });
      if (steps.filter(step => step.state === "current").length > 1) {
        let seen = false;
        steps.forEach(step => { if (step.state === "current") { if (seen) step.state = "todo"; seen = true; } });
      }
      // v323: the round chips double as the round selector (the separate round tab row is gone).
      const canPickRoundV323 = status !== "draft" && !isSingleRoundChampionModeV337();
      return `<div class="op-steps-v313" style="grid-column:1/-1" aria-label="대회 진행 단계">${steps.map((step, index) => {
        const roundIndex = index - 1;
        const isRound = roundIndex >= 0 && roundIndex < rounds.length;
        const text = `${index + 1}. ${escapeHtml(step.label)}`;
        if (!isRound || !canPickRoundV323) return `<span class="op-step-v313 is-${step.state}">${text}</span>`;
        const round = rounds[roundIndex];
        const viewing = roundIndex === activeRoundIndex;
        return `<button type="button" class="op-step-v313 op-step-pick-v323 is-${step.state} ${viewing ? "is-viewing" : ""}" aria-pressed="${viewing ? "true" : "false"}" aria-label="${escapeAttr(`${round.title} ${getRoundStatus(round)}`)}" title="${escapeAttr(`${round.title} · ${getRoundStatus(round)}`)}" onclick="setActiveRound(${roundIndex})">${text}</button>`;
      }).join("")}</div>`;
    }

    /* v314: one big "지금 할 일" button (the same action as the primary control) with a short reason, and
       in draft a 3-step quick start: 대회명 → 참가자(붙여넣기) → 시작. */
    function renderOperatorNextTaskV314(round, roundIndex, participantCount, nextGroupText = "") {
      ensureQuickStyleV315();
      const status = String(state.tournament?.status || "draft");
      if (status === "finished" || status === "archived") return "";
      const primary = getOperatorPrimaryActionV224(round, roundIndex);
      if (!primary) return "";
      const missing = [];
      if (status === "draft") {
        if (!String(state.tournament?.name || "").trim()) missing.push("대회명");
        if (!String(state.tournament?.venue || currentVenueName() || "").trim()) missing.push("경기장");
        if (participantCount < 2) missing.push("참가자 2명 이상");
      }
      const hint = status === "draft"
        ? (missing.length ? `${missing.join(", ")} 입력 필요` : `참가자 ${participantCount}명 · 준비 완료`)
        : (nextGroupText || "");
      const button = `<button type="button" class="op-next-v314" onclick="${escapeAttr(primary.onClick)}"><span><small>지금 할 일</small><b>▶ ${escapeHtml(primary.label)}</b></span>${hint ? `<em>${escapeHtml(hint)}</em>` : ""}</button>`;
      if (status !== "draft") return `<div class="op-next-wrap-v314" style="grid-column:1/-1">${button}</div>`;
      const nameDone = !missing.includes("대회명");
      const playersDone = participantCount >= 2;
      const text = String(state.inputText || "");
      return `<div class="op-next-wrap-v314" style="grid-column:1/-1">
        ${renderFirstGuideV381()}
        <div class="op-quick-v314">
          <div class="op-quick-step-v314 ${nameDone ? "is-done" : ""}"><label for="quickNameV314"><b>① 대회명</b>${nameDone ? " ✓" : ""}</label>
            <input id="quickNameV314" class="mini-input" placeholder="예: 12월 오픈 클래스" value="${escapeAttr(state.tournament?.name || "")}" oninput="setTournamentField('name', this.value)" onchange="renderOperator()" />${!isVenueUser() && !String(state.tournament?.venue || currentVenueName() || "").trim() ? `
            <input id="quickVenueV323" class="mini-input" placeholder="경기장 (필수)" list="knownVenuesV310" value="" oninput="setTournamentField('venue', this.value)" onchange="snapTournamentVenueV310(); saveLiveState(); renderOperator()" />` : ""}${renderTrophyToggleV345()}</div>
          <div class="op-quick-step-v314 is-done"><label><b>② 방식</b></label>${renderMatchModeButtonsV323()}${renderGgpSeeds()}</div>
          ${renderQuickPlayersStepV325(participantCount, playersDone, text)}
          ${renderQuickRulesStepV345()}
          ${button}
        </div>
      </div>`;
    }

    /* v325: phone-friendly player entry. One name box + 추가 button (Enter works too), each player is a row
       with ×, and every change is applied at once (no separate 적용 step). Team is optional ("이름/팀" still works),
       and pasting a multi-line KakaoTalk list into the box adds everyone at once. */
    function renderQuickPlayersStepV325(participantCount, playersDone, text) {
      const { entries } = parseQuickListV315(text);
      const report = entries.length ? quickRosterReportV315(entries) : { similar: [] };
      const similar = report.similar.map(item => {
        const to = item.team ? `${item.suggest}/${item.team}` : item.suggest;
        return `<div class="quick-similar-v315">⚠ <b>${escapeHtml(item.entry.line)}</b> → 선수 명단의 <b>${escapeHtml(to)}</b>와 같은 사람인가요? <button type="button" class="ghost" onclick="fixQuickNameV315(${escapeAttr(JSON.stringify(item.entry.line))}, ${escapeAttr(JSON.stringify(to))})">명단 이름으로 바꾸기</button></div>`;
      }).join("");
      const missingNo = (report.missingNo || []).map(entry => `<div class="quick-similar-v315">⚠ <b>#${escapeHtml(entry.no)}</b> 번호가 선수 명단에 없어요. 번호를 확인하거나 명단에 먼저 등록하세요.</div>`).join("")
        + entries.filter(entry => entry.absent).map(entry => `<div class="quick-similar-v315">⚠ <b>#${escapeHtml(entry.no)} ${escapeHtml(entry.name)}</b> 오늘 참석을 안 눌렀어요. 참석을 눌러야 경기에 나갈 수 있어요.</div>`).join("");
      const rows = entries.map((entry, index) => `<div class="qp-row-v325"><span class="qp-name-v325"><i>${index + 1}</i>${entry.no && !entry.unknownNo ? `<span class="player-no-v329">#${escapeHtml(entry.no)}</span>` : ""}<span class="qp-txt-v325"><b>${escapeHtml(entry.name)}</b>${entry.team ? `<small>${escapeHtml(entry.team)}</small>` : ""}</span></span><button type="button" class="qp-x-v325" aria-label="${escapeAttr(`${entry.name} 빼기`)}" onclick="removeQuickPlayerV325(${index})">×</button></div>`).join("");
      return `<div class="op-quick-step-v314 ${playersDone ? "is-done" : ""}"><label for="quickAddV325"><b>③ 참가자</b> <span id="quickCountV314" class="qp-count-v325">${participantCount}명</span>${playersDone ? " ✓" : ""}</label>
            ${renderMemberCheckinPanelV331()}
            ${rows ? `<div class="qp-list-v325">${rows}</div>` : ""}${missingNo}${similar}
            <div class="qp-add-v325 qp-guest-v335"><input id="quickAddV325" class="mini-input" placeholder="손님 이름 (비회원)" aria-label="손님 이름" autocomplete="off" enterkeyhint="done" onkeydown="if(event.key==='Enter'&&!event.isComposing){event.preventDefault();addQuickPlayerV325();}" onpaste="pasteQuickPlayersV325(event)" /><button type="button" class="primary qp-go-v325" onclick="addQuickPlayerV325()">손님 추가</button></div>
            <div class="hint qp-hint-v325">회원은 참석하면 자동으로 들어가요. 손님은 이름/팀으로, 회원번호는 #1024처럼 넣을 수 있어요.</div>
            <div class="op-quick-actions-v314"><button type="button" class="ghost" onclick="openMembersPageV382()">회원에서 찾기</button>${quickUndoV315 != null ? `<button type="button" class="ghost" onclick="undoQuickPlayersV315()">↩ 되돌리기</button>` : (entries.length ? `<button type="button" class="ghost qp-clear-v325" onclick="clearQuickPlayersV325()">전체 지우기</button>` : "")}</div></div>`;
    }

    function setQuickPlayersV325(lines, { keepUndo = false } = {}) {
      if (String(state.tournament?.status || "draft") !== "draft") return showError("대회가 시작된 뒤에는 선수 명단 화면에서 바꾸세요.");
      const next = lines.join("\n");
      if (next === String(state.inputText || "")) return false;
      if (keepUndo) quickUndoV315 = String(state.inputText || "");
      else quickUndoV315 = null;
      state.inputText = next;
      saveLiveState();
      renderOperator();
      return true;
    }

    function addQuickPlayersFromTextV325(raw) {
      const current = parseQuickListV315(state.inputText).entries;
      const seen = new Set(current.map(quickEntryKeyV329));
      const added = [];
      let dupes = 0;
      parseQuickListV315(raw).entries.forEach(entry => {
        const key = quickEntryKeyV329(entry);
        if (seen.has(key)) { dupes += 1; return; }
        seen.add(key);
        added.push(entry);
      });
      if (added.length) setQuickPlayersV325(current.concat(added).map(entry => entry.line), { keepUndo: added.length > 1 });
      requestAnimationFrame(() => document.getElementById("quickAddV325")?.focus({ preventScroll: true }));
      if (dupes) showError(added.length ? `이미 있는 ${dupes}명은 빼고 넣었어요.` : "이미 들어 있는 선수예요.");
    }

    function addQuickPlayerV325() {
      const input = document.getElementById("quickAddV325");
      const raw = String(input?.value || "");
      if (!raw.trim()) return input?.focus();
      if (input) input.value = "";
      addQuickPlayersFromTextV325(raw);
    }

    function pasteQuickPlayersV325(event) {
      const raw = event?.clipboardData?.getData("text") || "";
      if (!/\r?\n/.test(raw.trim())) return;
      event.preventDefault();
      addQuickPlayersFromTextV325(raw);
    }

    function removeQuickPlayerV325(index) {
      const entries = parseQuickListV315(state.inputText).entries;
      if (index < 0 || index >= entries.length) return;
      entries.splice(index, 1);
      setQuickPlayersV325(entries.map(entry => entry.line));
    }

    function clearQuickPlayersV325() {
      if (!parseQuickListV315(state.inputText).entries.length) return;
      if (!confirm("참가자를 모두 지울까요?")) return;
      setQuickPlayersV325([], { keepUndo: true });
    }

    function compactNameV315(text) {
      return String(text || "").toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9가-힣ㄱ-ㅎ]/g, "");
    }

    function parseQuickLineV315(line) {
      let text = String(line || "").replace(/[​﻿]/g, "").trim();
      text = text.replace(/^(?:[-•·*▶▷✔✓☑️]+\s*)/, "").replace(/^\(?\d{1,3}\s*[.)\]:번]\s*/, "").replace(/^\d{1,3}\s+(?=\S)/, "").trim();
      if (!text) return null;
      // v329: "#12", "#12 오늘닉네임", "#12 닉/팀" or a line that is only a number link to roster player #12.
      const numbered = splitPlayerNoV329(text);
      if (numbered) {
        let hit = null;
        try { hit = findRosterByNoV329(numbered.no); } catch (error) { hit = null; }
        if (hit || text.startsWith("#")) {
          const restEntry = numbered.rest ? parseQuickLineV315(numbered.rest) : null;
          const name = restEntry?.name || (hit ? String(hit.nickname || hit.name || hit.realName || "") : "") || `#${numbered.no}`;
          const team = restEntry?.team || (hit ? String(hit.team || "") : "");
          const label = name === `#${numbered.no}` ? name : `#${numbered.no} ${name}`;
          return { name, team, no: numbered.no, unknownNo: !hit, absent: Boolean(hit?.absentV331), line: team ? `${label}/${team}` : label };
        }
      }
      let name = text;
      let team = "";
      let m;
      if (/[\/\t]/.test(text)) {
        const parts = text.split(/[\/\t]/);
        name = parts[0]; team = parts.slice(1).join(" ");
      } else if ((m = text.match(/^(.+?)\s*[\(\[（【](.*?)[\)\]）】]\s*$/))) {
        name = m[1]; team = m[2];
      } else if ((m = text.match(/^(.+?)\s+[-–—:]\s+(.+)$/))) {
        name = m[1]; team = m[2];
      } else if (text.includes(",")) {
        const parts = text.split(",");
        name = parts[0]; team = parts.slice(1).join(" ");
      } else if ((m = text.match(/^(\S+)\s+(\S*팀)$/))) {
        name = m[1]; team = m[2];
      }
      name = name.trim(); team = team.trim();
      if (!name) return null;
      return { name, team, line: team ? `${name}/${team}` : name };
    }

    function quickEntryKeyV329(entry) {
      return entry?.no ? `#${entry.no}` : `${compactNameV315(entry?.name)}|${compactNameV315(entry?.team)}`;
    }

    function parseQuickListV315(raw) {
      const seen = new Set();
      const entries = [];
      let dupes = 0;
      String(raw || "").split(/\r?\n/).forEach(line => {
        const entry = parseQuickLineV315(line);
        if (!entry) return;
        const key = quickEntryKeyV329(entry);
        if (seen.has(key)) { dupes += 1; return; }
        seen.add(key);
        entries.push(entry);
      });
      return { entries, dupes };
    }

    function nameDistanceV315(a, b) {
      if (a === b) return 0;
      if (Math.abs(a.length - b.length) > 1) return 2;
      const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        let diag = prev[0]; prev[0] = i;
        for (let j = 1; j <= b.length; j++) {
          const tmp = prev[j];
          prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
          diag = tmp;
        }
      }
      return prev[b.length];
    }

    function quickRosterReportV315(entries) {
      let roster = [];
      try { roster = loadRoster().filter(player => player.active); } catch (error) { roster = []; }
      const known = [];
      const fresh = [];
      const similar = [];
      const missingNo = [];
      entries.forEach(entry => {
        if (entry.no) {
          if (entry.unknownNo) { fresh.push(entry); missingNo.push(entry); } else known.push(entry);
          return;
        }
        const match = roster.length ? findRosterMatch(entry.name, entry.team) : null;
        const sameTeam = match && (String(match.team || "") === entry.team || !entry.team || !String(match.team || ""));
        if (match && sameTeam) { known.push(entry); return; }
        fresh.push(entry);
        const key = compactNameV315(entry.name);
        if (key.length < 2) return;
        const hit = roster.find(player => {
          const names = [player.nickname, player.name, player.realName].map(compactNameV315).filter(Boolean);
          return names.some(n => n === key || (n.length >= 2 && nameDistanceV315(n, key) <= 1));
        });
        if (hit) similar.push({ entry, suggest: String(hit.nickname || hit.name || hit.realName || ""), team: String(hit.team || "") });
      });
      return { known, fresh, similar, missingNo, rosterSize: roster.length };
    }

    function renderQuickReportV315(raw) {
      const { entries, dupes } = parseQuickListV315(raw);
      if (!entries.length) return `<div class="quick-report-v315 hint">붙여넣으면 여기서 미리 확인해 드려요. 카톡 명단처럼 "1. 이름", "이름(팀)"도 돼요.</div>`;
      const report = quickRosterReportV315(entries);
      const parts = [`<b>${entries.length}명</b>`];
      if (report.rosterSize) parts.push(`기존 선수 ${report.known.length}명 · 새 선수 ${report.fresh.length}명`);
      if (dupes) parts.push(`<span class="warn">같은 이름·팀 ${dupes}줄은 한 번만</span>`);
      const similar = report.similar.map(item => {
        const to = item.team ? `${item.suggest}/${item.team}` : item.suggest;
        return `<div class="quick-similar-v315">⚠ <b>${escapeHtml(item.entry.line)}</b> → 선수 명단의 <b>${escapeHtml(to)}</b>와 같은 사람인가요? <button type="button" class="ghost" onclick="fixQuickNameV315(${escapeAttr(JSON.stringify(item.entry.line))}, ${escapeAttr(JSON.stringify(to))})">명단 이름으로 바꾸기</button></div>`;
      }).join("");
      const sample = entries.slice(0, 6).map(entry => `<span class="chip-v315">${entry.no && !entry.unknownNo ? `#${escapeHtml(entry.no)} ` : ""}${escapeHtml(entry.name)}${entry.team ? `<small>${escapeHtml(entry.team)}</small>` : ""}</span>`).join("") + (entries.length > 6 ? `<span class="chip-v315">…</span>` : "");
      return `<div class="quick-report-v315"><div>${parts.join(" · ")}</div><div class="chips-v315">${sample}</div>${similar}</div>`;
    }

    function ensureQuickStyleV315() {
      if (document.getElementById("quick-style-v315")) return;
      const style = document.createElement("style");
      style.id = "quick-style-v315";
      style.textContent = [
        "#app .quick-report-v315{margin-top:6px!important;font-size:13px!important;line-height:1.5!important;color:#374151!important}",
        "#app .quick-report-v315 .warn{color:#b45309!important;font-weight:700!important}",
        "#app .chips-v315{display:flex!important;flex-wrap:wrap!important;gap:4px!important;margin-top:4px!important}",
        "#app .chip-v315{display:inline-flex!important;gap:4px!important;align-items:center!important;padding:2px 8px!important;border-radius:999px!important;background:#eef2ff!important;color:#1e3a8a!important;font-size:12px!important}",
        "#app .chip-v315 small{color:#6b7280!important;font-size:11px!important}",
        "#app .quick-similar-v315{margin-top:6px!important;padding:6px 8px!important;border-radius:8px!important;background:#fff7ed!important;color:#9a3412!important}",
        "#app .quick-similar-v315 button{margin-left:6px!important;min-height:28px!important;padding:2px 8px!important;font-size:12px!important}"
      ].join("\n");
      document.head.appendChild(style);
    }

    function previewQuickPlayersV314(value) {
      const { entries } = parseQuickListV315(value);
      const el = document.getElementById("quickCountV314");
      if (el) el.textContent = `${entries.length}명 (적용 전)`;
      const box = document.getElementById("quickReportV315");
      if (box) box.innerHTML = renderQuickReportV315(value);
    }

    function fixQuickNameV315(fromLine, toLine) {
      const area = document.getElementById("quickPlayersV314");
      if (area) {
        const lines = String(area.value || "").split(/\r?\n/);
        area.value = lines.map(line => {
          const entry = parseQuickLineV315(line);
          return entry && entry.line === fromLine ? toLine : line;
        }).join("\n");
        previewQuickPlayersV314(area.value);
        return;
      }
      const entries = parseQuickListV315(state.inputText).entries;
      setQuickPlayersV325(entries.map(entry => entry.line === fromLine ? toLine : entry.line), { keepUndo: true });
    }

    let quickUndoV315 = null;

    function applyQuickPlayersV314() {
      if (String(state.tournament?.status || "draft") !== "draft") return showError("대회가 시작된 뒤에는 선수 명단 화면에서 바꾸세요.");
      const raw = String(document.getElementById("quickPlayersV314")?.value || "");
      const { entries, dupes } = parseQuickListV315(raw);
      const next = entries.map(entry => entry.line).join("\n");
      if (next === String(state.inputText || "")) return renderOperator();
      quickUndoV315 = String(state.inputText || "");
      state.inputText = next;
      saveLiveState();
      renderOperator();
      if (dupes) alert(`이름과 팀이 같은 줄 ${dupes}개는 한 번만 넣었습니다.`);
    }

    function undoQuickPlayersV315() {
      if (quickUndoV315 == null) return;
      if (String(state.tournament?.status || "draft") !== "draft") return showError("대회가 시작된 뒤에는 되돌릴 수 없습니다.");
      state.inputText = quickUndoV315;
      quickUndoV315 = null;
      saveLiveState();
      renderOperator();
    }

    function renderOperatorCommandBarV224() {
      const navActions = [
        { label: "회원관리", onClick: "openMembersPageV382()" },
        { label: "기록", onClick: "openDashboardPage()" },
        { label: "라이브", onClick: "openLiveLobbyPage()" },
        isAdminUser() ? { label: "관리", onClick: "openAdminPage()" } : null
      ].filter(Boolean).map(action => ({ ...action, className: "ghost op-icon-btn-v313", html: `<button type="button" class="ghost op-icon-btn-v313" data-ic="${escapeAttr(OPERATOR_ROUTE_ICONS_V313[action.label] || "")}" onclick="${escapeAttr(action.onClick)}">${escapeHtml(action.label)}</button>` }));
      const mobileRouteActions = [
        { label: "회원", onClick: "openMembersPageV382()" },
        { label: "기록", onClick: "openDashboardPage()" },
        { label: "라이브", onClick: "openLiveLobbyPage()" },
        isAdminUser() ? { label: "관리", onClick: "openAdminPage()" } : null
      ].filter(Boolean);
      const toolActions = [
        { label: "출력", onClick: "openPrintView()" }
      ];
      const role = isAdminUser() ? "관리자" : isVenueUser() ? "경기장" : "운영";
      const venue = currentVenueName();
      const accountText = currentAuthUser?.email
        ? `${role}${venue ? ` · ${venue}` : ""} · ${currentAuthUser.email}`
        : `${role}${venue ? ` · ${venue}` : ""}`;
      return `<nav class="ui-actionbar-v211 ui-commandbar-v212 operator-commandbar-v211 operator-commandbar-v224" aria-label="운영 화면 작업">
        <div class="operator-mobile-top-route-v233" role="group" aria-label="다른 화면 이동">
          ${mobileRouteActions.map(action => `<button type="button" class="ghost op-tab-v313" data-ic="${escapeAttr(OPERATOR_ROUTE_ICONS_V313[action.label] || "")}" onclick="${escapeAttr(action.onClick)}">${escapeHtml(action.label)}</button>`).join("")}
        </div>
        ${renderUiActionGroupV211("", navActions, "operator-nav-group-v211 operator-nav-group-v224")}
        ${renderUiActionGroupV211("", toolActions, "operator-tool-group-v211 operator-tool-group-v224")}
        <div class="ui-action-group-v211 ui-action-account-v211 operator-account-group-v211 operator-account-group-v224">
          <span class="pill operator-account-pill-v211 operator-account-pill-v224">${escapeHtml(accountText)}</span>
          <button type="button" class="ghost" onclick="logoutUser()">로그아웃</button>
        </div>
      </nav>`;
    }

    function renderOperatorContextStripV224(round) {
      const currentStage = round?.stages?.[round.stages.length - 1];
      const stageLabel = currentStage ? `${round.title} · ${currentStage.name}` : `${round?.title || "1차 라운드"} 준비`;
      return renderUiStatusStripV224([
        { label: "현재 작업", value: stageLabel },
        { label: "대회", value: state.tournament?.name || "미입력" },
        { label: "경기장", value: state.tournament?.venue || currentVenueName() || "미입력" },
        { label: "클래스", value: normalizeRaceClassName(state.tournament?.raceClass || "오픈") }
      ], "operator-context-strip-v224");
    }

    function getOperatorStageProgressV225(stage) {
      const groups = stage?.groups || [];
      const done = groups.filter(group => groupHasResult(group, stage)).length;
      const nextIndex = groups.findIndex(group => !groupHasResult(group, stage));
      const nextGroup = nextIndex >= 0 ? groups[nextIndex] : groups[groups.length - 1] || null;
      const names = (nextGroup?.slots || [])
        .filter(player => player && !player.isEmptyLane)
        .map(player => player.name || player.nickname || player.realName || "참가자");
      return {
        done,
        total: groups.length,
        nextIndex,
        nextId: nextGroup?.id || "",
        nextName: nextGroup?.name || "",
        nextPlayers: names.slice(0, 3).join(" · "),
        extraCount: Math.max(0, names.length - 3)
      };
    }

    function isMobileOperatorBracketV285() {
      try {
        if (window.matchMedia && window.matchMedia("(max-width: 760px)").matches) return true;
        return window.innerWidth <= 760;
      } catch (error) {
        return false;
      }
    }

    function getOperatorGroupEntriesV285(stage, isPast = false) {
      const groups = Array.isArray(stage?.groups) ? stage.groups : [];
      const progress = getOperatorStageProgressV225(stage);
      const compactMobile = !isPast && isMobileOperatorBracketV285();
      const entries = groups.map((group, originalIndex) => {
        const complete = groupHasResult(group, stage);
        const stateName = !complete && originalIndex === progress.nextIndex
          ? "current"
          : complete ? "complete" : "pending";
        return {
          group,
          originalIndex,
          stateName,
          collapsible: compactMobile && stateName !== "current"
        };
      });
      if (!compactMobile || progress.nextIndex < 0) return entries;
      // Mobile operators see the actionable group first, then upcoming groups,
      // and finally compact completed groups. IDs remain authoritative for all
      // selection handlers, so the tournament data order is never mutated.
      return [
        ...entries.filter(entry => entry.stateName === "current"),
        ...entries.filter(entry => entry.stateName === "pending"),
        ...entries.filter(entry => entry.stateName === "complete")
      ];
    }

    function operatorGroupStateLabelV285(stateName = "") {
      if (stateName === "current") return "현재";
      if (stateName === "complete") return "완료";
      if (stateName === "pending") return "대기";
      return "";
    }

    function renderOperatorGroupTitleV285(group, stateName = "") {
      const activeCount = (group?.slots || []).filter(slot => !slot.isEmptyLane).length;
      const stateLabel = operatorGroupStateLabelV285(stateName);
      return `<div class="operator-group-title-copy-v285"><strong>${escapeHtml(group?.name || "조")}</strong>${stateLabel ? `<span class="operator-group-status-v285 operator-group-status-${escapeAttr(stateName)}-v285">${escapeHtml(stateLabel)}</span>` : ""}</div><span class="badge">${activeCount}명 경기</span>`;
    }

    function isConfirmableRoundFinalStageV228(stage) {
      if (!stage) return false;
      const namedFinal = stage.name === "라운드 결승" || stage.name === "결승" || isPointFinalDecisionStage(stage);
      if (!namedFinal) return false;
      const playableGroups = (stage.groups || []).filter(group => getActiveGroupPlayersV280(group).length > 0);
      return playableGroups.length <= 1;
    }

    // v323: the big "지금 할 일" button and the controller's primary button ran the same action;
    // the controller keeps its own primary only when the big button is not shown.
    function hasNextTaskButtonV323() {
      const status = String(state.tournament?.status || "draft");
      return status !== "finished" && status !== "archived";
    }

    /* v381: a three-step guide for first-time operators, shown while preparing until it is dismissed. */
    const FIRST_GUIDE_KEY_V381 = "mini4wd.firstGuideDismissedV381";
    function firstGuideDismissedV381() {
      try { return localStorage.getItem(FIRST_GUIDE_KEY_V381) === "1"; } catch (error) { return false; }
    }
    function dismissFirstGuideV381() {
      safeSetItem(FIRST_GUIDE_KEY_V381, "1");
      renderOperator();
    }
    function showFirstGuideV381() {
      try { localStorage.removeItem(FIRST_GUIDE_KEY_V381); } catch (error) { /* ignore */ }
      renderOperator();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    function copyOverlayUrlV381(button) {
      const url = getBroadcastOverlayUrlV301(currentVenueName() || state.tournament?.venue || "");
      const done = ok => { if (button) { button.textContent = ok ? "복사됨 ✓" : "복사 안 됨: 기타 화면에서 복사"; } };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => done(true), () => done(false));
      else done(false);
    }
    function renderFirstGuideV381() {
      ensureUxStyleV381();
      if (firstGuideDismissedV381()) return `<button type="button" class="first-guide-reopen-v381" onclick="showFirstGuideV381()">❔ 처음 쓰는 방법 보기</button>`;
      return `<section class="first-guide-v381" aria-label="처음 쓰는 방법">
        <h3>처음이세요? 3단계면 돼요</h3>
        <ol>
          <li><b>준비</b><span>아래 ①~④를 채우고 <em>대회 시작</em>을 눌러요.</span></li>
          <li><b>경기</b><span>조마다 올라갈 선수를 누르고 <em>다음 경기 진행</em>을 눌러요. 잘못 눌렀으면 <em>↩ 되돌리기</em>를 눌러요.</span></li>
          <li><b>방송</b><span>OBS에 <em>브라우저 소스</em>를 추가하고 이 주소를 붙여 넣어요. <button type="button" class="ghost" onclick="copyOverlayUrlV381(this)">방송 주소 복사</button></span></li>
        </ol>
        <button type="button" class="first-guide-close-v381" onclick="dismissFirstGuideV381()">알겠어요, 다시 안 보기</button>
      </section>`;
    }

    /* v381: show the operator when the connection to the server drops, and push the latest state again
       when it comes back. Results are already kept on this device by persistCurrentState(). */
    const netWatchV381 = { started: false, everConnected: false, offline: false, timer: 0, hideTimer: 0 };
    function setNetBannerV381(mode) {
      ensureUxStyleV381();
      let el = document.getElementById("netBannerV381");
      if (!mode) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement("div"); el.id = "netBannerV381"; el.setAttribute("role", "status"); document.body.appendChild(el); }
      el.className = `net-banner-v381 is-${mode}`;
      el.textContent = mode === "offline"
        ? "⚠ 인터넷 연결이 끊겼어요. 입력한 결과는 이 기기에 저장돼요. 새로고침하지 말고 기다려 주세요."
        : "✓ 다시 연결됐어요. 결과를 서버에 다시 올렸어요.";
    }
    function goOfflineV381() {
      clearTimeout(netWatchV381.timer);
      netWatchV381.timer = setTimeout(() => {
        if (!netWatchV381.everConnected && navigator.onLine !== false) return;
        netWatchV381.offline = true;
        clearTimeout(netWatchV381.hideTimer);
        setNetBannerV381("offline");
      }, 3000);
    }
    function goOnlineV381() {
      clearTimeout(netWatchV381.timer);
      netWatchV381.everConnected = true;
      if (!netWatchV381.offline) return;
      netWatchV381.offline = false;
      if (state?.tournament?.status === "running" && !isPublicViewerRoute() && typeof canOperate === "function" && canOperate()) {
        try { forceLiveBroadcastSync("reconnect-v381"); } catch (error) { /* ignore */ }
      }
      setNetBannerV381("online");
      clearTimeout(netWatchV381.hideTimer);
      netWatchV381.hideTimer = setTimeout(() => setNetBannerV381(""), 4000);
    }
    function startConnectionWatchV381() {
      if (netWatchV381.started || isPublicViewerRoute()) return;
      let db = null;
      try { db = initFirebase(); } catch (error) { db = null; }
      if (!db) return;
      netWatchV381.started = true;
      window.addEventListener("offline", goOfflineV381);
      window.addEventListener("online", () => { if (netWatchV381.offline && navigator.onLine) goOnlineV381(); });
      try {
        db.ref(".info/connected").on("value", snap => { if (snap && snap.val() === true) goOnlineV381(); else goOfflineV381(); });
      } catch (error) { /* stubbed or unavailable: the browser online/offline events still work */ }
    }

    function ensureUxStyleV381() {
      if (document.getElementById("ux-style-v381")) return;
      const style = document.createElement("style");
      style.id = "ux-style-v381";
      style.textContent = [
        "#app .first-guide-v381{margin:0 0 10px;padding:14px 14px 12px;border:2px solid #2563eb;border-radius:12px;background:#eff6ff}",
        "#app .first-guide-v381 h3{margin:0 0 8px;font-size:16px;font-weight:900;color:#1e3a8a}",
        "#app .first-guide-v381 ol{margin:0;padding:0;list-style:none;display:grid;gap:8px;counter-reset:fg}",
        "#app .first-guide-v381 li{display:grid;grid-template-columns:auto 1fr;gap:8px;align-items:start;font-size:14px;line-height:1.5;color:#1f2937;counter-increment:fg}",
        "#app .first-guide-v381 li b{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:#2563eb;color:#fff;font-size:13px;white-space:nowrap}",
        "#app .first-guide-v381 li b::before{content:counter(fg) '.'}",
        "#app .first-guide-v381 li em{font-style:normal;font-weight:800;color:#1d4ed8}",
        "#app .first-guide-v381 li button{margin-left:4px;padding:3px 10px;min-height:0;border-radius:8px;font-size:13px}",
        "#app .first-guide-close-v381{margin-top:10px;width:100%;min-height:38px;border-radius:8px;font-weight:800}",
        "#app .first-guide-reopen-v381{margin:0 0 8px;padding:4px 10px;min-height:0;border:0;background:none;color:#2563eb;font-size:13px;font-weight:700;text-decoration:underline}",
        "html body.surface-operator:not(.tv-mode) .operator-risky-caption-v381{grid-column:1/-1;margin:6px 0 -2px;padding-top:8px;border-top:1px dashed #cbd5e1;font-size:12px;font-weight:800;color:#94a3b8}",
        "html body.surface-operator:not(.tv-mode) .operator-controller-actions-v226 button.entry-show-btn-v381{border-color:#e10600!important;color:#c80500!important;font-weight:900!important}",
        ".net-banner-v381{position:fixed;left:50%;top:10px;translate:-50% 0;z-index:99999;box-sizing:border-box;width:min(560px, calc(100vw - 20px));text-align:center;padding:10px 16px;border-radius:10px;font:800 14px/1.45 'Noto Sans KR',Pretendard,sans-serif;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.25)}",
        ".net-banner-v381.is-offline{background:#b91c1c}",
        ".net-banner-v381.is-online{background:#15803d}"
      ].join("\n");
      document.head.appendChild(style);
    }

    function renderOperatorControlConsoleV226(round, roundIndex, isMobileOperatorView = false) {
      const { currentStage } = getOperatorControlContextV246(round);
      const hideMobileReadyConsoleV240 = isMobileOperatorView && !currentStage;
      const isPointFinalStage = isPointFinalDecisionStage(currentStage);
      const canConfirmFinalist = isConfirmableRoundFinalStageV228(currentStage);
      const canConfirmNoFinalist = canConfirmNoFinalistV275(currentStage);
      const primary = getOperatorPrimaryActionV224(round, roundIndex);
      const confirmLabel = isSingleRoundChampionModeV337() ? "우승자 확정" : isPointFinalStage ? "1차 진출자 확정" : (isCrowMode() || isGgpMode()) ? "1~3위 확정" : "결승 진출자 확정";
      const secondaryActions = [];
      // v381: actions that wipe or re-draw results sit in their own row under the everyday buttons.
      const riskyActions = [];
      if (currentStage) {
        if (state.tournament?.status === "running" && canOperate()) secondaryActions.push({ label: activeEntryShowV363(state) ? "■ 엔트리 내리기" : "📺 엔트리 방송", onClick: "toggleEntryShowV363()", className: activeEntryShowV363(state) ? "primary" : "ghost entry-show-btn-v381" });
        if (state.tournament?.status === "running" && canOperate()) secondaryActions.push({ label: "선수 빼기·추가", onClick: "openEmergencyAdjustV355()", className: "ghost" });
        riskyActions.push({ label: "재추첨", onClick: `redrawCurrentStageV311(${roundIndex})`, className: "ghost" });
        if (isRevivalMode() && currentStage.type !== "revival" && currentStage.name !== "라운드 결승") {
          secondaryActions.push({ label: "패자부활전", onClick: `createRevivalStage(${roundIndex})`, className: "ghost" });
        }
        if (canConfirmFinalist) {
          secondaryActions.push({ label: confirmLabel, onClick: `confirmRoundFinalist(${roundIndex})`, className: "ghost" });
        }
        if (canConfirmNoFinalist) {
          riskyActions.push({ label: "진출자 없음", onClick: `confirmNoFinalistV275(${roundIndex})`, className: "danger" });
        }
        riskyActions.push({ label: "초기화", onClick: `resetQualifierRound(${roundIndex})`, className: "danger" });
      } else {
        secondaryActions.push({ label: "회원관리", onClick: "openMembersPageV382()", className: "ghost" });
      }

      return `<div class="operator-control-console-v226 operator-overview-controls-v246 ${hideMobileReadyConsoleV240 ? "operator-ready-console-v240" : ""}" aria-label="운영 컨트롤러" data-has-stage="${currentStage ? "true" : "false"}" ${hideMobileReadyConsoleV240 ? `hidden aria-hidden="true"` : ""}>
        <div class="operator-controller-grid-v226">
          ${!isMobileOperatorView && !hasNextTaskButtonV323() ? `<button type="button" class="${escapeAttr(primary.className)} operator-controller-primary-v226" onclick="${escapeAttr(primary.onClick)}">${escapeHtml(primary.label)}</button>` : ""}
          <div class="operator-controller-actions-v226 ${secondaryActions.length >= 4 ? "is-many-v362" : ""}" role="group" aria-label="운영 보조 작업">
            ${secondaryActions.map(action => `<button type="button" class="${escapeAttr(action.className)}" onclick="${escapeAttr(action.onClick)}">${escapeHtml(action.label)}</button>`).join("")}
          </div>
          ${state.tournament?.status === "running" && canOperate() && currentStage ? renderEntryShowTimeSettingV364() : ""}
          <div class="operator-controller-group-size-v226">${renderGroupSizeControl()}</div>
          ${riskyActions.length ? `<p class="operator-risky-caption-v381">되돌리기 어려운 작업</p>
          <div class="operator-controller-actions-v226 operator-risky-actions-v381" role="group" aria-label="되돌리기 어려운 작업">
            ${riskyActions.map(action => `<button type="button" class="${escapeAttr(action.className)}" onclick="${escapeAttr(action.onClick)}">${escapeHtml(action.label)}</button>`).join("")}
          </div>` : ""}
        </div>
      </div>`;
    }

    function renderMatchModeButtonsV323() {
      return `<div class="btnrow mode-row match-mode-grid-v124 match-mode-grid-v140"><button class="${normalizeMatchMode(state.settings.matchMode) === 'basic' ? "active" : ""}" onclick="setMatchMode('basic')">토너먼트</button><button class="${normalizeMatchMode(state.settings.matchMode) === 'points3' ? "active" : ""}" onclick="setMatchMode('points3')">포인트전 3회</button><button class="${normalizeMatchMode(state.settings.matchMode) === 'points5Tree' ? "active" : ""}" onclick="setMatchMode('points5Tree')">포인트전 5회</button><button class="${state.settings.matchMode === 'revival' ? "active" : ""}" onclick="setMatchMode('revival')">패자부활</button><button class="${state.settings.matchMode === 'crow' ? "active" : ""}" onclick="setMatchMode('crow')">토너먼트(9강)</button><button class="${isGgpMode() ? "active" : ""}" onclick="setMatchMode('ggp')">GGP 최종전</button></div>`;
    }

    /* v345: 규칙(레인, 회피, 조 편성, 결승 진출자 제외). 준비 중에는 빠른 준비의 맨 아래 "④ 규칙"에 두고
       (대회명 → 방식 → 참가자 → 규칙 → 시작 순서), 시작한 뒤에는 설정 화면의 "규칙"에 둔다. */
    function renderRuleControlsV345() {
      return `            <label>레인</label>
            <div class="btnrow"><button class="${state.settings.laneCount === 3 ? "active" : ""}" ${isGgpMode() ? "disabled" : ""} onclick="setLaneCount(3)">3레인</button><button class="${state.settings.laneCount === 5 ? "active" : ""}" onclick="setLaneCount(5)">5레인</button></div>
            <label>같은 팀 회피</label>
            <div class="btnrow four">${["none", "low", "medium", "high"].map(level => `<button class="${state.settings.avoidance === level ? "active" : ""}" onclick="setSetting('avoidance', '${level}')">${avoidanceLabel(level)}</button>`).join("")}</div>
            <label>재대결 회피</label>
            <div class="btnrow four">${["none", "low", "medium", "high"].map(level => `<button class="${getRematchAvoidanceLevelV300() === level ? "active" : ""}" onclick="setSetting('rematchAvoidance', '${level}')">${avoidanceLabel(level)}</button>`).join("")}</div>
            <label>레인 중복 회피</label>
            <div class="btnrow"><button class="${!state.settings.sameLanePrevention ? "active" : ""}" onclick="setSetting('sameLanePrevention', false)">없음</button><button class="${state.settings.sameLanePrevention ? "active" : ""}" onclick="setSetting('sameLanePrevention', true)">적용</button></div>
            <div class="form-grid"><div><label>조 편성</label><input class="mini-input forced-group-count-input-v265" ${isGgpMode() ? "disabled" : ""} type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="자동" value="${escapeHtml(state.settings.forcedGroupCount)}" oninput="setForcedGroupCountDraft(this.value, this)" onchange="commitForcedGroupCountInput(this)" onblur="commitForcedGroupCountInput(this)" onkeydown="if(event.key==='Enter'){commitForcedGroupCountInput(this); this.blur();}" /></div></div>
            <label class="settings-checkline-v182"><input type="checkbox" ${state.settings.excludeFinalists || isGgpMode() ? "checked" : ""} ${isGgpMode() ? "disabled" : ""} onchange="setSetting('excludeFinalists', this.checked)" /><span>결승 진출자는 다음 라운드 제외</span></label>`;
    }

    function renderQuickRulesStepV345() {
      return `<div class="op-quick-step-v314 is-done op-quick-rules-v345"><label><b>④ 규칙</b> <small style="font-weight:600;color:#64748b">보통은 그대로 두면 돼요</small></label>
            ${renderRuleControlsV345()}
          </div>`;
    }

    function renderOperatorSetupPanelV224(shouldOpenSetupPanel) {
      void shouldOpenSetupPanel;
      // v323: while preparing, the quick start owns 대회명, 방식 and the start button,
      // so this panel keeps only what is not asked there.
      const isDraftV323 = String(state.tournament?.status || "draft") === "draft";
      return `<section class="operator-page ui-panel-v211 ui-panel-v224 operator-side-panel-v227 operator-setup-panel-v224 operator-setup-panel-v227 operator-static-panel-v236" id="operatorSetupAreaV214">
        ${renderUiPanelHeadV224({ title: "대회 준비" })}
        <div class="operator-page-body operator-page-body-v224 operator-page-body-v227">
          <section class="operator-form-panel-v224 operator-form-panel-v227 operator-unified-section-v230 prep-card-v115 prep-card-v116">
            ${renderOperatorSubheadV230({ title: "기본 정보" })}
            ${isDraftV323 ? "" : renderTournamentStatusPanel()}
            <div class="prep-form-v115">
              <div class="form-grid">
                ${isDraftV323 ? "" : `<div><label>대회명 <span class="prep-required-v115">필수</span></label><input class="mini-input" required placeholder="예: OPEN CLASS 1차전" value="${escapeHtml(state.tournament.name || "")}" oninput="setTournamentField('name', this.value)" onblur="renderOperator()" /></div>`}
                <div><label>경기장 <span class="prep-required-v115">필수</span></label><input class="mini-input" required placeholder="예: ATHENS" list="knownVenuesV310" value="${escapeHtml(state.tournament.venue || currentVenueName() || "")}" ${isVenueUser() ? "disabled" : ""} oninput="setTournamentField('venue', this.value)" onblur="snapTournamentVenueV310(); saveLiveState(); renderOperator()" />${isVenueUser() ? "" : renderVenueDatalistV310()}</div>
              </div>
              <div><label>클래스</label><select class="mini-input" value="${escapeHtml(state.tournament.raceClass || "오픈")}" onchange="setTournamentField('raceClass', this.value)">${CLASS_OPTIONS.map(item => `<option value="${item}" ${normalizeRaceClassName(state.tournament.raceClass) === item ? "selected" : ""}>${item}</option>`).join("")}</select></div>
              ${String(state.tournament?.status || "draft") === "draft" ? "" : renderTrophyToggleV345()}
            </div>
          </section>

          <section class="operator-config-group-v224 operator-config-group-v227 operator-unified-section-v230">
            ${renderOperatorSubheadV230({ title: "규칙" })}
            ${isDraftV323 ? `<p class="hint">준비 중에는 경기 화면 맨 아래 "④ 규칙"에서 레인, 회피, 조 편성을 정해요.</p>` : renderRuleControlsV345()}
          </section>

          ${isDraftV323 ? "" : `<section class="operator-mode-group-v224 operator-mode-group-v227 operator-unified-section-v230">
            ${renderOperatorSubheadV230({ title: "방식" })}
            ${renderMatchModeButtonsV323()}
          </section>`}
          ${isDraftV323 ? "" : renderGgpSeeds()}
        </div>
      </section>`;
    }

    function renderOperatorToolsPanelV224() {
      return `<section class="operator-page ui-panel-v211 ui-panel-v224 operator-side-panel-v227 operator-tools-panel-v224 operator-tools-panel-v227 operator-static-panel-v236" id="operatorOpsAreaV183">
        ${renderUiPanelHeadV224({ title: "기타" })}
        <div class="operator-page-body operator-page-body-v224 operator-page-body-v227">
          ${renderEmergencyAdjustPanel()}
          ${renderDeleteTournamentCardV358()}
          <section class="operator-tools-summary-v224 operator-tools-summary-v227 operator-unified-section-v230">
            ${renderOperatorSubheadV230({ title: "안내와 기록" })}
            <div class="operator-tool-primary-row-v230"><button class="primary manual-open-button" onclick="openUsageManual()">안내 열기</button></div>
            <div class="finalist-grid operator-tool-grid-v224 operator-tool-grid-v227">
              <div class="finalist-item"><b>유튜브 방송 오버레이</b><br><input class="mini-input" readonly value="${escapeAttr(getBroadcastOverlayUrlV301(currentVenueName() || state.tournament.venue || ""))}" onclick="this.select()" title="OBS 브라우저 소스에 붙여 넣는 주소 (레이싱 모양). 끝에 &board=1을 붙이면 대진표 전체" /></div>
              <div class="finalist-item"><b>기본 모양 오버레이</b><br><input class="mini-input" readonly value="${escapeAttr(getBroadcastOverlayUrlV301(currentVenueName() || state.tournament.venue || "") + "&style=basic")}" onclick="this.select()" title="화면 아래 한 줄 막대 모양의 OBS 브라우저 소스 주소" /></div>
              <div class="finalist-item"><b>핸드폰 방송 도우미</b><br><a class="mini-input" style="display:block;text-decoration:none" href="${escapeAttr(`${location.origin}${location.pathname.replace(/[^/]*$/, "")}stream.html?venue=${encodeURIComponent(currentVenueName() || state.tournament.venue || "")}`)}" target="_blank" rel="noopener" title="고프로와 핸드폰(PRISM)만으로 유튜브 방송하는 방법과 주소 만들기">고프로+핸드폰 방송 열기</a></div>
              ${renderTimingSettingsV312()}
              <div class="finalist-item download-mini operator-download-actions-v224 operator-download-actions-v227"><b>기록 저장</b><div class="operator-download-button-row-v243"><button onclick="exportTournamentCsv()">결과표</button><button onclick="exportTournamentJson()">전체 기록</button></div></div>
            </div>
          </section>
          ${renderOperationPanel()}
        </div>
      </section>`;
    }

    function getOperatorFinalActionLabelV245() {
      return isGgpMode() ? "최종 준결 생성" : isCrowMode() ? "9강 준결 생성" : "최종 결승 진행";
    }

    function renderOperatorFinalShortcutV245() {
      if (state.tournament?.status !== "running" || isSingleRoundChampionModeV337() || state.finalRace) return "";
      const crowRoundsComplete = isCrowMode() && areCrowRoundsCompleteV275();
      const qualifierRounds = Array.isArray(state.qualifierRounds) ? state.qualifierRounds : [];
      const allRoundsComplete = !isCrowMode() && qualifierRounds.length > 0 && qualifierRounds.every(isRoundCompleteV275);
      if (!crowRoundsComplete && !allRoundsComplete) return "";
      const crowUnavailable = crowRoundsComplete && getCrowQualifiedCountV275() < 9;
      const finalUnavailable = !isGgpMode() && allRoundsComplete && getFinalistPlayersV275().length < 2;
      const label = crowUnavailable ? "9강 미성립" : finalUnavailable ? "결승 미성립" : getOperatorFinalActionLabelV245();
      const onClick = crowUnavailable ? "showCrowSemiUnavailableV275()" : finalUnavailable ? "showFinalRaceUnavailableV275()" : "createFinalRace()";
      return `<div class="operator-final-shortcut-v245" aria-label="${escapeAttr(label)}"><button type="button" class="primary" onclick="${escapeAttr(onClick)}">${escapeHtml(label)}</button></div>`;
    }

    function renderOperatorFinalPanelV224() {
      if (isSingleRoundChampionModeV337() || !state.finalRace) return "";
      return `<div class="operator-final-area-v224 operator-final-area-v227">${renderFinalRace()}</div>`;
    }

    function getOperatorPrimaryActionV224(round, roundIndex) {
      const currentStageIndex = round?.stages?.length ? round.stages.length - 1 : -1;
      const currentStage = currentStageIndex >= 0 ? round.stages[currentStageIndex] : null;
      if (state.tournament.status === "draft") {
        return { label: "대회 시작", onClick: "startTournament()", className: "primary operator-mobile-primary-v224" };
      }
      if (isGgpMode() && state.tournament.status === "running") {
        if (state.finalRace?.type === "ggpSemiFinal") return { label: "결승 생성", onClick: "createGgpFinalFromSemi()", className: "primary operator-mobile-primary-v224" };
        if (state.finalRace?.type === "ggpFinal" && !isTournamentFinalResultReady()) return { label: "결과 확정", onClick: `confirmGgpGroup(-1,0,'${state.finalRace.group.id}')`, className: "primary operator-mobile-primary-v224" };
        if (!state.finalRace && state.qualifierRounds.every(isRoundCompleteV275)) return { label: "최종 준결 생성", onClick: "createFinalRace()", className: "primary operator-mobile-primary-v224" };
      }
      if ((state.finalRace || isSingleRoundChampionModeV337()) && state.tournament.status === "running" && isTournamentFinalResultReady()) {
        return { label: "대회 종료", onClick: "finishTournament()", className: "primary operator-mobile-primary-v224" };
      }
      if (isCrowMode() && !state.finalRace && areCrowRoundsCompleteV275()) {
        if (getCrowQualifiedCountV275() < 9) {
          return { label: "9강 미성립", onClick: "showCrowSemiUnavailableV275()", className: "primary operator-mobile-primary-v224" };
        }
        return { label: "9강 준결 생성", onClick: "createFinalRace()", className: "primary operator-mobile-primary-v224" };
      }
      if (!isSingleRoundChampionModeV337() && !isCrowMode() && !state.finalRace && state.qualifierRounds.every(isRoundCompleteV275)) {
        const finalistCount = getFinalistPlayersV275().length;
        if (finalistCount < 2) {
          return { label: "결승 미성립", onClick: "showFinalRaceUnavailableV275()", className: "primary operator-mobile-primary-v224" };
        }
        return { label: "최종 결승 진행", onClick: "createFinalRace()", className: "primary operator-mobile-primary-v224" };
      }
      if (!isSingleRoundChampionModeV337() && !state.finalRace && state.qualifierRounds.every(item => item.finalist || (isCrowMode() && (item.crowFinalists || []).length >= 3))) {
        return { label: isCrowMode() ? "9강 준결 생성" : "최종 결승 진행", onClick: "createFinalRace()", className: "primary operator-mobile-primary-v224" };
      }
      if (!currentStage) {
        return { label: `${round?.title || "라운드"} 시작`, onClick: `startQualifierRound(${roundIndex})`, className: "primary operator-mobile-primary-v224" };
      }
      const isFinalDecisionStage = isConfirmableRoundFinalStageV228(currentStage);
      if (isFinalDecisionStage && !round?.finalist && !isRoundNoFinalistV275(round) && canConfirmNoFinalistV275(currentStage)) {
        return { label: "진출자 없음 확정", onClick: `confirmNoFinalistV275(${roundIndex}, { activateNext: true })`, className: "primary operator-mobile-primary-v224" };
      }
      const finalDecisionLabel = isSingleRoundChampionModeV337() ? "우승 확정" : (isCrowMode() || isGgpMode()) ? "1~3위 확정" : "진출 확정";
      const nextLabel = isFinalDecisionStage
        ? (round?.finalist ? "다음 라운드" : finalDecisionLabel)
        : currentStage?.type === "pointTieBreak"
          ? "트리타기 시작"
          : currentStage?.type === "pointLadder"
            ? "다음 단계"
            : currentStage?.type === "revival"
              ? "진출자 합류"
              : "다음 경기 진행";
      return {
        label: nextLabel,
        onClick: isFinalDecisionStage ? `goToNextRoundAfterFinalist(${roundIndex})` : `createNextStage(${roundIndex})`,
        className: "primary operator-mobile-primary-v224"
      };
    }

    function renderOperatorMobileDockV226(round, roundIndex) {
      const primary = getOperatorPrimaryActionV224(round, roundIndex);
      return `<nav class="mobile-operator-dock-v147 operator-mobile-dock-v224 operator-mobile-dock-v226 operator-mobile-dock-v233" aria-label="모바일 운영 빠른 이동">
        <button type="button" class="${escapeAttr(primary.className)}" onclick="${escapeAttr(primary.onClick)}">${escapeHtml(primary.label)}</button>
        <button type="button" class="operator-mobile-section-button-v233" data-op-section-v323="match" aria-pressed="${operatorMobileSectionV323 === "match" ? "true" : "false"}" onclick="scrollOperatorSectionV147('operatorCurrentRoundV147')">경기</button>
        <button type="button" class="operator-mobile-section-button-v233" data-op-section-v323="setup" aria-pressed="${operatorMobileSectionV323 === "setup" ? "true" : "false"}" onclick="scrollOperatorSectionV147('operatorSetupAreaV214')">설정</button>
        <button type="button" class="operator-mobile-section-button-v233" data-op-section-v323="tools" aria-pressed="${operatorMobileSectionV323 === "tools" ? "true" : "false"}" onclick="scrollOperatorSectionV147('operatorOpsAreaV183')">기타</button>
      </nav>`;
    }

    function openUsageManual() {
      closeUsageManual();

      const modal = document.createElement("div");
      modal.className = "manual-modal";
      modal.id = "usageManualModal";
      modal.innerHTML = `
        <div class="manual-backdrop" onclick="closeUsageManual()"></div>
        <section class="manual-panel" role="dialog" aria-modal="true" aria-label="안내">
          <header class="manual-head">
            <div>
              <strong>MINI4WD TOURNAMENT MAKER</strong>
              <span>안내</span>
            </div>
            <button onclick="closeUsageManual()">닫기</button>
          </header>

          <div class="manual-body">
            <h2>1. 기본 흐름</h2>
            <ol>
              <li>대회명과 경기장은 필수로 입력합니다. 클래스는 오픈, 스톡, 어드&비맥스, 기타 클래스 순서로 선택합니다.</li>
              <li>경기 방식을 선택합니다. 토너먼트, 포인트전, 패자부활, 토너먼트(9강) 중 하나를 고릅니다.</li>
              <li>레인을 3레인 또는 5레인으로 선택합니다.</li>
              <li>선수 명단에서 참가자를 선택해 대진 명단을 구성합니다.</li>
              <li><b>대회 시작</b>을 누르면 시작 시간이 기록됩니다.</li>
              <li>각 조에서 진출자를 선택하고 <b>다음 경기 진행</b>을 누릅니다.</li>
              <li>마지막 결승 또는 최종 결승에서 우승자를 확정합니다.</li>
            </ol>

            <h2>2. 경기 방식</h2>
            <h3>GGP 최종전</h3><p>5레인, 총 5라운드입니다. 예선은 인원에 따라 자동 편성하여 조별 상위 2명을 선발합니다. 라운드 준결승은 5개 조로 고정하며 조별 1명, 라운드 결승은 상위 3명을 선택하고 각 조의 결과를 확정합니다. 전원 이탈은 선택 없이 확정합니다. 월간 시드와 라운드 진출자는 이후 예선에서 제외됩니다. 월간 시드의 조·레인을 보존하여 최종 준결승 5개 조를 편성하며 조별 1명이 최종 결승에 진출합니다.</p>
            <h3>토너먼트</h3>
            <p>3레인은 1차~3차 라운드, 5레인은 1차~5차 라운드로 운영합니다. 각 라운드의 결승 진출자가 모두 확정되면 최종 결승을 진행합니다.</p>

            <h3>포인트전</h3>
            <p>1차 라운드만 포인트전으로 진행합니다. 1·2차전은 3점/2점/1점/0점, 3차전은 5점/2점/1점/0점입니다. 합산 상위 인원이 결선을 진행하고, 그 승자가 최종 결승에 진출합니다.</p>
            <p>포인트전 5회는 모두 3점/2점/1점/0점으로 진행합니다. 가장 낮은 점수 선수부터 한 조 3명씩 계단식 트리타기를 진행합니다. 같은 점수 선수가 한 조에 다 못 들어갈 때만 동점자 대결을 합니다.</p>

            <h3>패자부활 토너먼트</h3>
            <p>패자부활은 1차/2차/3차 라운드 구조가 아니라 하나의 큰 토너먼트 흐름입니다. 원하는 시점에 <b>패자부활전 생성</b>을 누르면 현재 경기의 비진출자가 패자부활 대상으로 편성됩니다. 패자부활 진출자는 기존 진출자와 합류하여 다음 경기를 진행합니다.</p>

            <h2>3. 조 편성 규칙</h2>
            <ul>
              <li>레인 수는 실제 경기장 구조입니다. 3레인은 1~3LANE, 5레인은 1~5LANE으로 표시됩니다.</li>
              <li>다음 경기 조 인원은 레인 수와 별도로 선택할 수 있습니다. 예를 들어 3레인 경기에서도 2명씩 편성할 수 있습니다.</li>
              <li>조 인원은 기본 목표값입니다. 참가자가 정수로 나뉘지 않아도 <b>1명짜리 단독 조는 만들지 않습니다.</b></li>
              <li>남는 1명은 다른 조에 합쳐서 경기 가능한 조로 편성합니다. 단, 한 조의 실제 인원은 레인 수를 넘지 않습니다.</li>
              <li>모든 조에서 진출자를 선택해야 다음 경기를 만들 수 있으며, 포인트전은 모든 참가자의 점수를 입력해야 다음 차전으로 넘어갑니다.</li>
              <li>설정한 조 인원으로 여러 조가 필요한 경우에는 한 조로 모일 때까지 결승으로 확정하지 않습니다.</li>
              <li>비어 있는 레인은 <b>빈 레인</b>으로 표시되며 선택할 수 없습니다.</li>
            </ul>

            <h2>4. 운영 버튼</h2>
            <ul>
              <li><b>TV 화면</b>: 현재 송출 대상을 큰 화면으로 엽니다.</li>
              <li><b>라이브</b>: 경기장별 송출 화면으로 이동합니다.</li>
              <li><b>대진표</b>: 현재 경기의 출력용 대진표를 엽니다.</li>
              <li><b>엑셀 다운로드</b>: 대진표 화면에서 출력용 대진표를 엑셀 파일로 저장합니다.</li>
              <li><b>기록 저장</b>: 결과표와 전체 기록을 저장합니다.</li>
            </ul>

            <h2>5. 출력 / 기록</h2>
            <p>출력용 대진표에는 조, 레인, 선수명만 표시합니다. 기록 파일에는 팀명, 점수, 결과, 레인 이력이 포함됩니다.</p>

            <h2>6. 주의사항</h2>
            <ul>
              <li>대회 시작 후 경기 방식과 레인 수를 바꾸면 기록이 꼬일 수 있습니다.</li>
              <li>패자부활전은 현재 단계의 진출자를 먼저 선택한 뒤 생성해야 합니다.</li>
              <li>같은 팀 회피와 레인 중복 회피는 필요할 때만 적용하세요.</li>
              <li>경기 중 수정이 많아질 경우, 기록을 내려받아 보관합니다.</li>
            </ul>
          </div>
        </section>
      `;

      document.body.appendChild(modal);
    }

    function closeUsageManual() {
      const existing = document.getElementById("usageManualModal");
      if (existing) existing.remove();
    }


    /* v122 performance cache: render cache / lazy history / lightweight render save */
    let metricCacheV122 = null;
    let renderSaveTimerV122 = null;

    let metricBracket;
    let usePublishedMetrics = false;
    const metricHistory = { records: [], request: null, refreshAfter: 0 };

    function resetMetricCacheV122(bracket = state, publicView = false) {
      metricCacheV122 = null;
      metricBracket = bracket;
      usePublishedMetrics = publicView;
    }

    function metricHistoryCutoff() {
      const date = new Date(firebaseServerNowV279());
      const day = date.getUTCDate();
      // Clamp to the last valid day three calendar months earlier.
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth() - 2, 0);
      date.setUTCDate(Math.min(day, date.getUTCDate()));
      return date;
    }

    function loadOperatorMetricHistory() {
      if (!currentAuthUser || !canOperate() || isPublicViewerRoute() || metricHistory.request || Date.now() < metricHistory.refreshAfter) return;
      const db = initFirebase();
      if (!db) return;
      metricHistory.request = Promise.resolve().then(() => {
        const history = db.ref(PUBLIC_HISTORY_PATH).orderByChild("createdAt");
        const cutoff = metricHistoryCutoff();
        const now = new Date(firebaseServerNowV279());
        return Promise.all([
          history.startAt(cutoff.toISOString()).endAt(now.toISOString()).get(),
          history.startAt(cutoff.getTime()).endAt(now.getTime()).get()
        ]);
      }).then(snapshots => {
        const records = Object.values(Object.assign({}, ...snapshots.map(snapshot => snapshot.val() || {})));
        const hadRecords = metricHistory.records.length > 0;
        metricHistory.records = records;
        metricHistory.refreshAfter = Date.now() + 5 * 60 * 1000;
        if (!records.length && !hadRecords) return;
        if (!currentAuthUser || !canOperate() || isPublicViewerRoute() || document.documentElement.dataset.uiSurface !== "operator") return;
        resetMetricCacheV122();
        const groups = getAllTournamentStagesForMetrics(state).flatMap(stage => stage.groups || []);
        const byId = new Map(groups.filter(Boolean).map(group => [String(group.id), group]));
        for (const el of app.querySelectorAll("[data-metric-group][data-metric-player]")) {
          const group = byId.get(el.dataset.metricGroup);
          const player = group?.slots?.find(slot => slot && String(slot.id) === el.dataset.metricPlayer);
          if (player) el.outerHTML = renderPlayerMatchMetrics(player, group);
        }
        if (state.tournament?.status === "running") queueFirebaseSave();
      }).catch(() => {
        metricHistory.refreshAfter = Date.now() + 30000;
      }).finally(() => { metricHistory.request = null; });
    }

    function metricIdentity(player) {
      const ids = [player.sourcePlayerId, player.originalPlayerId, player.basePlayerId, player.playerId, player.id];
      const names = [...new Set([player.name, player.nickname].filter(Boolean).map(name => String(name).trim()))];
      const team = String(player.team || "").trim();
      return {
        ids: [...new Set(ids.filter(id => id != null && id !== "").map(id => "id:" + id))],
        teamNames: team ? names.map(name => JSON.stringify([name, team])) : [],
        names: names.map(name => "name:" + name),
        team
      };
    }

    function metricPlace(row, lowScoreWins) {
      const result = String(row.결과 || "");
      if (result === "포인트" || row.비고 === "points") {
        if (row.점수 == null || row.점수 === "" || !Number.isFinite(Number(row.점수))) return null;
        return (lowScoreWins ? 1 : -1) * Number(row.점수);
      }
      const rank = /^(?:GGP|9강|순위결정)\s*(\d+)위/.exec(result);
      if (rank) return Number(rank[1]);
      if (result === "진출" || isCountableWinResultV192(result)) return 0;
      if (result === "준우승") return 2;
      if (result === "3위") return 3;
      return ["탈락", "결승참가"].includes(result) ? Infinity : null;
    }

    function archivedMetricHeats(record) {
      const lowScoreWins = isLowScorePointRecordV188(record);
      const heats = new Map();
      for (const row of record.rows) {
        if (!row || row.결과 === "빈 레인") continue;
        const key = JSON.stringify([row.차수, row.단계, row.조]);
        if (!heats.has(key)) heats.set(key, []);
        const identity = metricIdentity({ id: row.선수ID || row.playerId, name: row.선수명, nickname: row.닉네임, team: row.팀명 });
        heats.get(key).push({ identity, place: metricPlace(row, lowScoreWins) });
      }
      return [...heats.values()].filter(heat => heat.every(entry => entry.place != null));
    }

    function completedMetricHeat(group, type, mode, rankedRoundFinal) {
      if (type.startsWith("ggp") && !group.ggpResultConfirmed) return [];
      const players = (group.slots || []).filter(player => player && !player.isEmptyLane);
      const order = new Map((group.advanceIds || []).map((id, i) => [String(id), i + 1]));
      if (type === "points") {
        if (!players.every(player => group.points?.[player.id] != null && group.points[player.id] !== "" && Number.isFinite(Number(group.points[player.id])))) return [];
      } else if (!order.size || (type === "pointTieBreak" && !players.every(player => order.has(String(player.id))))) return [];
      return players.map(player => {
        const rank = order.get(String(player.id));
        let place = rank == null ? Infinity : 0;
        if (rank && (type === "pointTieBreak" || type === "ggpRoundFinal" || rankedRoundFinal)) place = rank;
        if (type === "points") place = (mode === "points5Tree" ? 1 : -1) * Number(group.points[player.id]);
        return { identity: metricIdentity(player), place, lane: Number(player.lane) };
      });
    }

    function findMetricEntrant(heat, identity) {
      for (const field of ["ids", "teamNames", "names"]) {
        if (!identity[field].length) continue;
        const candidates = heat.filter(entry =>
          (field !== "names" || !identity.team || !entry.identity.team || identity.team === entry.identity.team)
          && entry.identity[field].some(key => identity[field].includes(key)));
        if (candidates.length) return candidates.length === 1 ? candidates[0] : null;
      }
      return null;
    }

    function indexMetricHeat(index, heat) {
      if (heat.length < 2 || !heat.some(entry => Number.isFinite(entry.place))) return;
      for (const { identity } of heat) {
        for (const key of [...identity.ids, ...identity.teamNames, ...identity.names]) {
          if (!index.has(key)) index.set(key, new Set());
          index.get(key).add(heat);
        }
      }
    }

    let archivedMetricIndex;
    function getArchivedMetricIndex(bracket) {
      const cloud = metricHistory.records;
      const dashboard = currentAuthUser && canViewDashboard() ? window.__dashboardRecords : null;
      let local = null;
      try { local = localStorage.getItem(LOCAL_RESULT_LOGS_KEY); } catch (_) {}
      const activeIds = [bracket.tournament?.liveId, bracket.tournament?.recordId, bracket.tournament?.id].filter(Boolean);
      const cutoff = metricHistoryCutoff();
      const key = JSON.stringify([currentAuthUser?.uid, activeIds, cutoff.toISOString().slice(0, 10)]);
      if (archivedMetricIndex?.key === key && archivedMetricIndex.cloud === cloud &&
          archivedMetricIndex.local === local && archivedMetricIndex.dashboard === dashboard) return archivedMetricIndex.index;
      const index = new Map();
      const seen = new Set(activeIds);
      const records = [...loadLocalResultLogs(), ...(dashboard || []), ...cloud];
      for (const record of records) {
        if (!Array.isArray(record?.rows) || !record.rows.length || getResultRecordDateMs(record) < cutoff.getTime()) continue;
        const ids = [record.id, record.sourceTournamentId].filter(Boolean);
        if (ids.some(id => seen.has(id))) continue;
        ids.forEach(id => seen.add(id));
        archivedMetricHeats(record).forEach(heat => indexMetricHeat(index, heat));
      }
      archivedMetricIndex = { key, local, cloud, dashboard, index };
      return index;
    }

    function getMetricCacheV122() {
      if (metricCacheV122) return metricCacheV122;
      const bracket = metricBracket || state;
      const currentIndex = new Map();
      const laneStats = new Map();
      const mode = normalizeMatchMode(bracket.settings?.matchMode);
      for (const stage of getAllTournamentStagesForMetrics(bracket)) {
        for (const group of stage.groups || []) {
          if (!group) continue;
          const heat = completedMetricHeat(group, stage.type || "normal", mode, mode === "crow" && stage.name === "라운드 결승");
          indexMetricHeat(currentIndex, heat);
          const best = Math.min(...heat.map(entry => entry.place));
          for (const entry of heat) {
            if (!entry.lane) continue;
            const stat = laneStats.get(entry.lane) || { matches: 0, wins: 0 };
            stat.matches += 1;
            if (Number.isFinite(best) && entry.place === best && (stage.type !== "points" || mode === "points5Tree" || best < 0)) stat.wins += 1;
            laneStats.set(entry.lane, stat);
          }
        }
      }
      const laneRateMap = new Map([...laneStats].map(([lane, stat]) => [lane, Math.round(stat.wins / stat.matches * 100) + "%"]));
      const indexes = usePublishedMetrics ? [currentIndex] : [currentIndex, getArchivedMetricIndex(bracket)];
      metricCacheV122 = { indexes, laneRateMap, h2h: new Map() };
      return metricCacheV122;
    }

    function saveOperatorRenderStateV122(reason = "render") {
      try {
        ensureStateDefaults();
        if (window.__mini4wdAutoCloseBusyV278) return;
        const terminalRemoteSyncBlocked = isGenericTerminalRemoteSyncBlockedV278(state);
        if (!terminalRemoteSyncBlocked) state.updatedAt = firebaseServerNowV279();
        state.activeRoundIndex = activeRoundIndex;
        if (state.tournament?.status === "running") {
          state.settings.firebaseAutoSave = true;
          activateAutoLiveSession(false);
        }
        clearTimeout(renderSaveTimerV122);
        renderSaveTimerV122 = setTimeout(() => {
          try {
            const payload = exportState();
            safeSetItem(STORAGE_KEY, JSON.stringify(payload));
            if (!isGenericTerminalRemoteSyncBlockedV278(state) && ["running", "finished", "archived"].includes(state.tournament?.status || "")) queueFirebaseSave();
          } catch (error) {
            console.warn("v122 render save skipped", error);
          }
        }, 80);
      } catch (error) {
        console.warn("v122 render save setup failed", error);
      }
    }

    function renderPastStageHistoryV122(details, roundIndex) {
      try {
        if (!details || !details.open || details.dataset.loaded === "1") return;
        const container = details.querySelector(".history-list-v122");
        const round = state.qualifierRounds?.[roundIndex];
        if (!container || !round) return;
        const currentStageIndex = round.stages?.length ? round.stages.length - 1 : -1;
        const pastStages = currentStageIndex > 0 ? round.stages.slice(0, currentStageIndex) : [];
        resetMetricCacheV122();
        container.innerHTML = pastStages.slice().reverse().map((stage, offset) => {
          const originalIndex = pastStages.length - 1 - offset;
          return renderStage(stage, roundIndex, originalIndex, true);
        }).join("") || `<div class="hint">과거 경기 기록이 없습니다.</div>`;
        details.dataset.loaded = "1";
      } catch (error) {
        console.warn("v122 lazy history render failed", error);
      }
    }

    function renderRoundTab(round, index) {
      const status = getRoundStatus(round);
      return `
        <button class="tab-btn ${activeRoundIndex === index ? "active" : ""}" onclick="setActiveRound(${index})" aria-label="${escapeAttr(`${round.title} ${status}`)}">
          <span>${escapeHtml(round.title)}</span>
          <small>${escapeHtml(status)}</small>
        </button>
      `;
    }

    function getRoundStatus(round) {
      if (round.ggpFinalists?.length) return `${round.ggpFinalists.length}명 진출 확정`;
      if (round.finalist) return round.finalist.name || "확정";
      if (isRoundNoFinalistV275(round)) return "진출자 없음";
      if (round.stages.length) return `진행중 · ${round.stages[round.stages.length - 1].name}`;
      return "미진행";
    }

    function renderMobileOperatorOverviewV147(round) {
      const currentStage = round?.stages?.[round.stages.length - 1];
      const stageLabel = currentStage ? `${round.title} · ${currentStage.name}` : `${round?.title || "1차 라운드"} 준비`;
      const participantCount = parseParticipants().filter(player => player && !player.isEmptyLane).length;
      const totalGroups = currentStage?.groups?.length || 0;
      const finalizedCount = roundCompleteCountV275();
      const tournamentMeta = [
        state.tournament?.name || "대회명 미입력",
        state.tournament?.venue || currentVenueName() || "경기장 미입력",
        normalizeRaceClassName(state.tournament?.raceClass || "오픈")
      ].filter(Boolean).join(" · ");
      const status = state.tournament?.status || "draft";
      return `<section class="mobile-operator-overview-v147" aria-label="모바일 운영 현황">
        <div class="mobile-overview-main-v147"><small>${escapeHtml(statusLabel(status))}</small><strong>${escapeHtml(stageLabel)}</strong><span>${escapeHtml(tournamentMeta)}</span></div>
        <div class="mobile-overview-stat-v147"><small>참가자</small><strong>${participantCount}</strong></div>
        <div class="mobile-overview-stat-v147"><small>현재 조</small><strong>${totalGroups}</strong></div>
        <div class="mobile-overview-stat-v147"><small>진출 확정</small><strong>${finalizedCount}</strong></div>
      </section>`;
    }

    function renderPcOperatorOverviewV148(round) {
      const currentStage = round?.stages?.[round.stages.length - 1];
      const participantCount = parseParticipants().filter(player => player && !player.isEmptyLane).length;
      const totalGroups = currentStage?.groups?.length || 0;
      const finalizedCount = roundCompleteCountV275();
      const stageLabel = currentStage ? `${round.title} · ${currentStage.name}` : `${round?.title || "1차 라운드"} 준비`;
      const venueLabel = state.tournament?.venue || currentVenueName() || "경기장 미입력";
      return `<section class="pc-operator-overview-v148" aria-label="PC 운영 현황">
        <div class="pc-overview-main-v148">
          <small>${escapeHtml(statusLabel(state.tournament?.status || "draft"))}</small>
          <strong>${escapeHtml(stageLabel)}</strong>
          <span>${escapeHtml(state.tournament?.name || "대회명 미입력")} · ${escapeHtml(venueLabel)}</span>
        </div>
        <div class="pc-overview-stat-v148"><small>참가자</small><strong>${participantCount}</strong></div>
        <div class="pc-overview-stat-v148"><small>현재 조</small><strong>${totalGroups}</strong></div>
        <div class="pc-overview-stat-v148"><small>진출 확정</small><strong>${finalizedCount}</strong></div>
      </section>`;
    }

    // v323: on phones the dock's 경기/설정/기타 show one section at a time instead of
    // stacking everything on one long page. Wider screens keep scrolling to the section.
    const OPERATOR_SECTION_BY_TARGET_V323 = {
      operatorCurrentRoundV147: "match",
      operatorSetupAreaV214: "setup",
      operatorOpsAreaV183: "tools"
    };

    function isOperatorSectionTabsV323() {
      try {
        if (window.matchMedia) return window.matchMedia("(max-width: 760px)").matches;
        return window.innerWidth <= 760;
      } catch (error) { return false; }
    }

    function setOperatorMobileSectionV323(section) {
      operatorMobileSectionV323 = ["match", "setup", "tools"].includes(section) ? section : "match";
      const shell = document.querySelector(".operator-shell-v211");
      if (shell) shell.setAttribute("data-op-section-v323", operatorMobileSectionV323);
      document.querySelectorAll(".operator-mobile-dock-v233 [data-op-section-v323]").forEach(button => {
        button.setAttribute("aria-pressed", button.getAttribute("data-op-section-v323") === operatorMobileSectionV323 ? "true" : "false");
      });
    }

    function scrollOperatorSectionV147(targetId) {
      const section = OPERATOR_SECTION_BY_TARGET_V323[targetId];
      if (section && isOperatorSectionTabsV323()) {
        setOperatorMobileSectionV323(section);
        window.scrollTo({ top: 0, behavior: "auto" });
        return;
      }
      const target = document.getElementById(targetId);
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }


    function renderRoundProgressDock(roundIndex, currentStage) {
      return "";
    }

    function renderActiveRound(round, roundIndex) {
      const currentStageIndex = round.stages.length ? round.stages.length - 1 : -1;
      const currentStage = currentStageIndex >= 0 ? round.stages[currentStageIndex] : null;
      const pastStages = currentStageIndex > 0 ? round.stages.slice(0, currentStageIndex) : [];

      return `
        <section class="round-card operator-current-task-v224 operator-current-task-v226 operator-current-task-v227" id="operatorCurrentRoundV147">
          ${!currentStage ? `<div class="round-head operator-current-ready-head-v227">
            <div>
              <div class="round-title">
                <h2>${escapeHtml(round.title)}</h2>
                ${round.finalist ? `<span class="round-badge finalist-badge">${escapeHtml(round.finalist.name)}</span>` : ``}
              </div>
              <div class="meta">
                경기 순서 : ${round.stagePlan.length ? round.stagePlan.join(" → ") : makeStagePlan(Math.max(2, parseParticipants().length), state.settings.laneCount).join(" → ")}
              </div>
            </div>
          </div>` : ""}

          ${currentStage ? `
            ${isPointRound(roundIndex) ? renderPointScoreboard(round) : ""}
            <div id="currentStageTop" class="current-stage-area operator-stage-board-v227">
              ${renderStage(currentStage, roundIndex, currentStageIndex, false)}
              ${renderRoundProgressDock(roundIndex, currentStage)}
            </div>
            ${pastStages.length ? `
              <details class="history-panel operator-history-panel-v227 ui-panel-v224" ontoggle="renderPastStageHistoryV122(this, ${roundIndex})">
                <summary>과거 경기 기록 · ${pastStages.length}단계</summary>
                <div class="stage-list history-list history-list-v122 history-list-v227"></div>
              </details>
            ` : ""}
          ` : `<div class="empty operator-current-empty-v227"><div><h3>${round.title} 대진 없음</h3><p>라운드 시작으로 생성합니다.</p></div></div>`}
        </section>
      `;
    }


    function getPointRuleSummaryText(mode = state.settings.matchMode) {
      if (isPointFiveTreeMode(mode)) return "5회 누적 낮은 점수부터 · 동점 결정전 후 계단식 트리";
      if (isAthensPointClass()) return "비맥스/스톡 3회 모두 3/2/1/0";
      return "1·2차 3/2/1/0 · 3차 5/2/1/0";
    }

    function renderPointScoreboard(round) {
      const rawTotals = computePointTotals(round);
      const totals = isPointFiveTreeMode() ? getPointTreeRanking(rawTotals) : rawTotals;
      if (!totals.length) return "";

      // [v113] 포인트 3차전부터 누적 순위 노출 (1·2차에는 순위 숨김)
      const pointStageCount = (round.stages || []).filter(s => s.type === "points").length;
      const showRank = pointStageCount >= 3;

      return `
        <section class="athens-scoreboard${showRank ? " show-rank" : " hide-rank"}">
          <div class="scoreboard-head">
            <strong>포인트 합산 순위</strong>
            <span class="badge">${escapeHtml(getPointRuleSummaryText())}</span>
          </div>
          <div class="scoreboard-list">
            ${totals.map((player, index) => `
              <div class="score-row ${!isPointFiveTreeMode() && index < state.settings.laneCount ? "top-three" : ""}">
                <span class="rank">${showRank ? (index + 1) : "·"}</span>
                <span class="score-name">${escapeHtml(player.name)}${player.team ? ` / ${escapeHtml(player.team)}` : ""}</span>
                <strong>${player.total}P</strong>
              </div>
            `).join("")}
          </div>
        </section>
      `;
    }

    function renderStage(stage, roundIndex, stageIndex, isPast = false) {
      if (stage.type === "points") return renderPointStage(stage, roundIndex, stageIndex, isPast);

      const isBroadcast = state.broadcast.mode === "stage" && state.broadcast.roundIndex === roundIndex && state.broadcast.stageIndex === stageIndex;
      const groupEntriesV285 = getOperatorGroupEntriesV285(stage, isPast);
      const hidePointFinalHeaderV239 = isPointFinalDecisionStage(stage);
      const sameTeamMeta = Number(stage.meta?.sameTeam || 0);
      const stageGuide = stage.type === "pointCutoffTie"
        ? `<div class="point-tree-guide-v150">동점자끼리 먼저 겨룹니다. 이긴 ${escapeHtml(stage.pointCutoffSpots || 1)}명이 ${escapeHtml((stage.pointCutoffSeeds || []).map(p => p.name).join(", "))} 선수와 함께 결정전에 올라갑니다.</div>`
        : stage.type === "pointTieBreak"
        ? `<div class="point-tree-guide-v150">한 조에 다 못 들어가는 동점 선수끼리 겨룹니다. 낮은 순위부터 선택하면 먼저 고른 선수가 아래 조로 내려갑니다.</div>`
        : stage.type === "pointLadder"
          ? `<div class="point-tree-guide-v150">승자 1명을 선택하세요. 다음 순위와 이어집니다.</div>`
          : stage.type === "pointFinal" && !isConfirmableRoundFinalStageV228(stage)
            ? `<div class="point-tree-guide-v150">각 조의 진출자를 선택한 뒤 다음 결정전을 진행하세요.</div>`
          : stage.type === "pointFinal" && stage.pointFinalRule === "low-score-tree"
            ? `<div class="point-tree-guide-v150">승자 1명이 최종 결승에 진출합니다.</div>`
            : "";
      return `
        <section class="stage-card operator-stage-v227 ${hidePointFinalHeaderV239 ? "point-final-stage-v239" : ""} ${isPast ? "past-stage" : "current-stage"}">
          ${hidePointFinalHeaderV239 ? "" : `<div class="stage-head stage-head-v131 operator-stage-head-v227">
            <div class="stage-title-line-v131">
              <h3>${escapeHtml(stage.name)} ${isBroadcast ? `<span class="round-badge live-badge">● TV 송출중</span>` : ""}</h3>
              <div class="meta stage-meta-inline-v131"><span>${stage.groups.length}개 조</span>${sameTeamMeta > 0 ? `<span>같은 팀 ${sameTeamMeta}조</span>` : ""}</div>
            </div>
          </div>`}

          ${String(stage.type || "").startsWith("ggp") ? `<p class="hint">조별 최대 ${ggpAdvanceLimit(stage.type)}명을 순위대로 선택하고 결과를 확정하세요. 전원 이탈은 선택 없이 확정합니다.</p>` : stageGuide}
          ${!hidePointFinalHeaderV239 && sameTeamMeta > 0 ? `<div class="error same-team-warning-v350" style="display:block; margin-bottom:12px; border-color:#fb923c; color:#9a3412; background:#fff7ed; font-weight:800;">⚠ 같은 팀끼리 붙은 조가 ${sameTeamMeta}개 있어요</div>` : ""}

          <div class="groups operator-groups-v227">
            ${groupEntriesV285.map(entry => renderGroup(entry.group, roundIndex, stageIndex, stage, entry)).join("")}
          </div>
        </section>
      `;
    }


    function renderPointStage(stage, roundIndex, stageIndex, isPast = false) {
      const groupEntriesV285 = getOperatorGroupEntriesV285(stage, isPast);
      return `
        <section class="stage-card point-stage point-stage-trim-v247 operator-stage-v227 ${isPast ? "past-stage" : "current-stage"}">
          <div class="groups operator-groups-v227">
            ${groupEntriesV285.map(entry => renderPointGroupV285(entry, stage, roundIndex, stageIndex)).join("")}
          </div>
        </section>
      `;
    }

    // v352: 재경기. 조가 전부 이탈하는 등 다시 달려야 할 때, 같은 선수·레인 그대로 이 조의 결과만 지우고
    // 재경기 횟수를 group.rerunCount 와 진행 기록에 남긴다. 모든 경기 방식의 진행 중 현재 단계와 최종 결승(roundIndex -1)에서 쓴다.
    function canRerunGroupV352(roundIndex, stageIndex, stage) {
      if (state.tournament?.status !== "running" || !stage) return false;
      if (roundIndex === -1) return Boolean(state.finalRace) && stage === state.finalRace;
      const round = state.qualifierRounds?.[roundIndex];
      if (!round || state.finalRace) return false;
      if (round.stages.length - 1 !== stageIndex || isRoundCompleteV275(round)) return false;
      if (isGgpMode() && state.qualifierRounds.some((item, index) => index > roundIndex && (item.stages.length || isRoundCompleteV275(item)))) return false;
      return true;
    }

    function renderGroupRerunV352(roundIndex, stageIndex, group, stage) {
      if (!group || !canRerunGroupV352(roundIndex, stageIndex, stage)) return "";
      const count = Number(group.rerunCount || 0);
      const postpone = canPostponeGroupV372(roundIndex, stage, group) ? `<button type="button" class="ghost" style="min-height:40px;padding:0 16px;white-space:nowrap" onclick="postponeGroupV372(${roundIndex}, ${stageIndex}, '${escapeAttr(group.id)}')">조 미루기</button>` : "";
      return `<div class="group-rerun-v352" style="display:grid;gap:4px;margin-top:8px">${count ? `<span class="hint" style="margin:0;text-align:right;white-space:nowrap">재경기 ${escapeHtml(count)}회</span>` : ""}<div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap">${postpone}<button type="button" class="ghost" style="min-height:40px;padding:0 16px;white-space:nowrap" onclick="rerunGroupV352(${roundIndex}, ${stageIndex}, '${escapeAttr(group.id)}')">재경기</button></div></div>`;
    }

    /* v372: "조 미루기" — a heat that cannot run yet (car not ready, racer away) moves to the end of
       the stage, so the next waiting heat becomes current. Only heats without results can move. */
    function canPostponeGroupV372(roundIndex, stage, group) {
      if (roundIndex === -1 || !stage || !group || !canOperate()) return false;
      if (groupHasResult(group, stage)) return false;
      const groups = stage.groups || [];
      return groups.some(item => item !== group && !groupHasResult(item, stage));
    }

    function postponeGroupV372(roundIndex, stageIndex, groupId) {
      if (!canModifyTournamentAction("조 미루기")) return false;
      const stage = state.qualifierRounds?.[roundIndex]?.stages?.[stageIndex];
      if (!canRerunGroupV352(roundIndex, stageIndex, stage)) return showError("진행 중인 현재 경기에서만 조를 미룰 수 있습니다.");
      const groups = stage.groups || [];
      const index = groups.findIndex(item => String(item.id) === String(groupId));
      const group = groups[index];
      if (!group || !canPostponeGroupV372(roundIndex, stage, group)) return showError("결과를 넣은 조나 마지막 남은 조는 미룰 수 없어요.");
      const groupName = group.name || "이 조";
      if (!confirm(`${groupName}을 맨 뒤로 미룰까요?\n다음 대기 조가 먼저 경기하고, ${groupName}은 마지막에 경기합니다.`)) return false;
      captureOperatorUndoSnapshotV266("조 미루기");
      groups.splice(index, 1);
      groups.push(group);
      state.broadcast = { mode: "stage", roundIndex, stageIndex };
      activeRoundIndex = roundIndex;
      logTournamentAction("조 미루기", `${stage.name || "현재 단계"} / ${groupName}: 맨 뒤로`);
      saveLiveState();
      renderOperator();
      return true;
    }
    window.postponeGroupV372 = postponeGroupV372;

    function rerunGroupV352(roundIndex, stageIndex, groupId, options = {}) {
      if (!canModifyTournamentAction("재경기")) return false;
      const isFinal = roundIndex === -1;
      const stage = isFinal ? state.finalRace : state.qualifierRounds?.[roundIndex]?.stages?.[stageIndex];
      if (!canRerunGroupV352(roundIndex, stageIndex, stage)) return showError("진행 중인 현재 경기에서만 재경기할 수 있습니다.");
      const group = (isFinal ? getFinalGroups() : stage.groups || []).find(item => String(item.id) === String(groupId));
      if (!group) return false;
      const groupName = group.name || (isFinal ? "결승" : "이 조");
      if (!options.skipConfirm && !confirm(`${groupName} 재경기할까요?\n같은 선수·레인으로 다시 달리고, 이 조에 입력한 결과만 지워집니다.`)) return false;
      captureOperatorUndoSnapshotV266("재경기");
      const ids = (group.slots || []).filter(player => player && !player.isEmptyLane).map(player => player.id);
      group.advanceIds = [];
      if (group.points) group.points = {};
      if (Object.prototype.hasOwnProperty.call(group, "ggpResultConfirmed")) group.ggpResultConfirmed = false;
      delete group.timing;
      delete group.placeIds;
      delete group.confirmationOrder;
      if (!isFinal) stage.resultEntryIds = (stage.resultEntryIds || []).filter(id => !ids.some(pid => samePlayerIdV280(pid, id)));
      group.rerunCount = Number(group.rerunCount || 0) + 1;
      state.broadcast = isFinal ? { mode: "final" } : { mode: "stage", roundIndex, stageIndex };
      if (!isFinal) activeRoundIndex = roundIndex;
      logTournamentAction("재경기", `${isFinal ? (stage.name || "최종 결승") : (stage.name || "현재 단계")} / ${groupName}: ${group.rerunCount}회째`);
      saveLiveState();
      renderOperator();
      return true;
    }

    function renderPointGroupV285(entry, stage, roundIndex, stageIndex) {
      const { group, originalIndex, stateName, collapsible } = entry;
      const className = `group operator-group-v227 operator-group-v285 operator-group-${stateName}-v285${collapsible ? " operator-group-collapsible-v285" : ""}`;
      const attributes = `data-operator-group-state="${escapeAttr(stateName)}" data-operator-group-index="${originalIndex}" style="--operator-group-original-order-v285:${originalIndex}"`;
      const title = renderOperatorGroupTitleV285(group, stateName);
      const isCurrentStageV312 = state.qualifierRounds[roundIndex]?.stages?.length - 1 === stageIndex;
      const slots = group.slots.map(player => renderPointPlayerSlot(player, group, stage, roundIndex, stageIndex)).join("") + (isCurrentStageV312 && !state.finalRace ? renderTimingPanelV312(roundIndex, stageIndex, group) : "") + renderGroupRerunV352(roundIndex, stageIndex, group, stage);
      if (collapsible) {
        return `<details class="${className}" ${attributes}><summary class="group-title operator-group-summary-v285">${title}</summary><div class="operator-group-body-v285">${slots}</div></details>`;
      }
      return `<article class="${className}" ${attributes}><div class="group-title">${title}</div>${slots}</article>`;
    }

    function renderPointPlayerSlot(player, group, stage, roundIndex, stageIndex) {
      if (player.isEmptyLane) {
        return `
          <div class="slot operator-slot-v227 empty-lane point-slot">
            <div class="slot-inner slot-inner-name-first">
              ${renderPlayerCardMain(player, group)}
            </div>
          </div>
        `;
      }

      const selectedScore = (group.points || {})[player.id];
      return `
        <div class="slot operator-slot-v227 point-slot">
          <div class="slot-inner slot-inner-name-first">
            ${renderPlayerCardMain(player, group)}
          </div>
          <div class="point-buttons" id="${escapeAttr(pointControlId(roundIndex, stageIndex, group.id, player.id))}" data-group-id="${escapeAttr(group.id)}" data-player-id="${escapeAttr(player.id)}" role="group" aria-label="${escapeAttr(player.name)} 점수">
            ${stage.pointOptions.map(score => {
              const pressed = selectedScore != null && Number(selectedScore) === Number(score);
              return `<button class="${pressed ? "primary" : "ghost"}" data-score="${escapeAttr(score)}" aria-pressed="${pressed}" onclick="setPointScore(${roundIndex}, ${stageIndex}, this.parentElement.dataset.groupId, this.parentElement.dataset.playerId, this.dataset.score)">${escapeHtml(score)}P</button>`;
            }).join("")}
          </div>
        </div>
      `;
    }

    function getAllTournamentStagesForMetrics(bracket = state) {
      const stages = (bracket.qualifierRounds || []).flatMap(round => round?.stages || []).filter(Boolean);
      const final = bracket.finalRace;
      if (final?.semiGroups?.length) stages.push({ type: final.type === "crowFinal" ? "crowSemi" : "ggpSemiFinal", groups: final.semiGroups });
      if (final) stages.push({ type: final.type || "final", groups: getFinalGroups(final) });
      return stages;
    }

    function getResultRecordDateMs(record = {}) {
      const raw = record.endedAtISO || record.startedAtISO || record.createdAt || record.updatedAt || "";
      const ms = raw ? new Date(raw).getTime() : 0;
      return Number.isFinite(ms) ? ms : 0;
    }

    function isCountableWinResultV192(result) {
      const text = String(result || "");
      return isRankWinnerResultV188(text) || ["결승진출", "최종결승진출", "최종우승"].includes(text);
    }

    function getRecentHeadToHeadStats(player, currentGroup) {
      if (!player || player.isEmptyLane || !currentGroup) return [];
      const opponents = (currentGroup.slots || []).filter(slot => slot && !slot.isEmptyLane && !samePlayerIdV280(slot.id, player.id));
      const published = usePublishedMetrics && Array.isArray(player.h2hMetrics) ? player.h2hMetrics : null;
      const identity = metricIdentity(player);
      return opponents.map(opponent => {
        const name = String(opponent.name || "상대").trim();
        let wins = 0;
        let losses = 0;
        if (published) {
          const byName = published.filter(item => item && !item.opponentId && String(item.name || "").trim() === name);
          const item = published.find(row => row?.opponentId && samePlayerIdV280(row.opponentId, opponent.id))
            || (byName.length === 1 ? byName[0] : null);
          wins = Number(item?.wins || 0);
          losses = Number(item?.losses ?? Math.max(0, Number(item?.matches || 0) - wins));
        } else {
          const cache = getMetricCacheV122();
          const other = metricIdentity(opponent);
          const key = JSON.stringify([identity, other]);
          if (!cache.h2h.has(key)) {
            const heats = new Set();
            for (const alias of [...identity.ids, ...identity.teamNames, ...identity.names]) {
              for (const index of cache.indexes) {
                for (const heat of index.get(alias) || []) heats.add(heat);
              }
            }
            for (const heat of heats) {
              const mine = findMetricEntrant(heat, identity);
              const theirs = findMetricEntrant(heat, other);
              if (!mine || !theirs) continue;
              if (mine.place < theirs.place) wins++;
              if (mine.place > theirs.place) losses++;
            }
            cache.h2h.set(key, { wins, losses });
          } else {
            ({ wins, losses } = cache.h2h.get(key));
          }
        }
        const matches = wins + losses;
        const rate = matches ? Math.round(wins / matches * 100) : null;
        return { opponent, name, matches, wins, losses, rate, rateText: matches ? rate + "%" : "-" };
      });
    }

    function getGroupMatchStatsForPlayer(player, currentGroup) {
      const opponents = (currentGroup?.slots || []).filter(slot => slot && !slot.isEmptyLane && slot.id !== player?.id);
      const h2h = getRecentHeadToHeadStats(player, currentGroup);
      const matches = h2h.reduce((sum, item) => sum + Number(item.matches || 0), 0);
      const wins = h2h.reduce((sum, item) => sum + Number(item.wins || 0), 0);
      const rateText = matches ? `${Math.round((wins / matches) * 100)}%` : "-";
      return { opponents: Number(player.groupOpponentCount ?? opponents.length), matches, wins, rateText, h2h };
    }

    function getTodayLaneWinRate(lane) {
      const laneNo = Number(lane);
      if (!laneNo) return "-";
      try {
        const cache = getMetricCacheV122();
        return cache.laneRateMap.get(laneNo) || "-";
      } catch (error) {
        return "-";
      }
    }

    function getDisplayLaneWinRate(lane, player = null) {
      const direct = player && player.todayLaneWinRate != null ? String(player.todayLaneWinRate) : "";
      if (direct) return direct;
      return getTodayLaneWinRate(lane);
    }

    function renderLaneLabelWithRate(lane, player = null) {
      // v349: no lane record yet today -> show just the lane, not a bare "오늘 -".
      const rate = getDisplayLaneWinRate(lane, player);
      const rateHtml = rate && rate !== "-" ? `<span class="lane-win-rate">오늘 ${escapeHtml(rate)}</span>` : "";
      return `<span class="lane-label">${escapeHtml(lane)}LANE${rateHtml}</span>`;
    }

    function getPlayerNameFitClass(name) {
      const length = Array.from(String(name || "").trim()).length;
      if (length <= 4) return "name-fit-short";
      if (length <= 8) return "name-fit-medium";
      if (length <= 13) return "name-fit-long";
      return "name-fit-xlong";
    }

    function renderPlayerTeamInline(player = {}) {
      return player.team ? `<div class="team team-under-name">${escapeHtml(player.team)}</div>` : "";
    }

    function renderPlayerMatchMetrics(player, group) {
      const stats = getGroupMatchStatsForPlayer(player, group);
      const h2hCount = Math.max(1, Math.min(4, (stats.h2h || []).length || 1));
      const h2hRows = (stats.h2h || []).map(item => {
        const label = item.matches
          ? `${item.name} ${item.wins}승${item.losses}패`
          : `${item.name} 전적없음`;
        return `<span class="slot-metric h2h ${item.matches ? "" : "h2h-empty"}">${escapeHtml(label)}</span>`;
      }).join("");
      const binding = usePublishedMetrics ? "" : ` data-metric-group="${escapeAttr(group.id)}" data-metric-player="${escapeAttr(player.id)}"`;
      return `<div class="slot-metrics slot-metrics-inline slot-h2h-rows"${binding} title="최근 3개월 전적" style="--h2h-row-count:${h2hCount}"><div class="slot-h2h-title">최근 3개월 전적</div>${h2hRows || `<span class="slot-metric h2h h2h-empty">상대전적 없음</span>`}</div>`;
    }

    function renderPlayerCardMain(player, group) {
      if (player?.isEmptyLane) {
        return `
          <div class="player-card-main player-card-main-empty player-card-main-empty-v133">
            <div class="slot-card-lane-line">${renderLaneLabelWithRate(player.lane, player)}</div>
            <div class="player-info player-info-with-h2h player-info-name-first-card empty-lane-grid-v133">
              <div class="player-identity-block">
                <strong class="player-name-fit name-fit-empty">빈 레인</strong>
              </div>
              <div class="slot-metrics slot-metrics-inline slot-h2h-rows empty-h2h-placeholder-v133" aria-hidden="true" style="--h2h-row-count:4">
                <div class="slot-h2h-title">최근 3개월 전적</div>
                <span class="slot-metric h2h">-</span>
                <span class="slot-metric h2h">-</span>
                <span class="slot-metric h2h">-</span>
                <span class="slot-metric h2h">-</span>
              </div>
            </div>
          </div>
        `;
      }

      return `
        <div class="player-card-main player-card-main-active">
          <div class="slot-card-lane-line">${renderLaneLabelWithRate(player.lane, player)}</div>
          <div class="player-info player-info-with-h2h player-info-name-first-card">
            <div class="player-identity-block">
              <strong class="player-name-fit ${getPlayerNameFitClass(player.name)}">${escapeHtml(player.name)}</strong>
              ${renderPlayerTeamInline(player)}
            </div>
            ${renderPlayerMatchMetrics(player, group)}
          </div>
        </div>
      `;
    }

    function isManualLaneStage(stage) {
      if (!stage) return false;
      const name = String(stage.name || "");
      return stage.type === "ggpRoundFinal" || stage.type === "pointFinal" || name === "라운드 결승" || name === "결승" || name.includes("결정전");
    }

    function getStageLaneCount(stage = null) {
      const laneCount = Number(state?.settings?.laneCount || 0);
      if (laneCount) return laneCount;
      const firstGroup = (stage?.groups || [])[0];
      return Math.max(3, (firstGroup?.slots || []).length || 3);
    }

    function forceStageLane(roundIndex, stageIndex, groupId, playerId, lane) {
      if (!canModifyTournamentAction("라운드 결승 레인 지정")) return;
      const stage = state.qualifierRounds?.[roundIndex]?.stages?.[stageIndex];
      if (!stage || !isManualLaneStage(stage)) return showError("라운드 결승 또는 상위 결정전에서만 레인을 직접 지정할 수 있습니다.");
      const group = (stage.groups || []).find(item => item.id === groupId);
      if (!group) return;
      const target = (group.slots || []).find(item => item.id === playerId);
      if (!target || target.isEmptyLane) return;
      const laneNo = Number(lane);
      if (!Number.isInteger(laneNo) || laneNo < 1 || laneNo > getStageLaneCount(stage) || Number(target.lane) === laneNo) return;
      if (isGgpMode() && !canEditGgpStage(roundIndex, stageIndex)) return;
      if (isGgpMode() && group.ggpResultConfirmed) return showError("결과가 확정된 경기입니다. 되돌리기 후 레인을 지정하세요.");
      captureOperatorUndoSnapshotV266("라운드 결승 레인 변경");
      const oldLane = target.lane;
      const other = (group.slots || []).find(item => Number(item.lane) === laneNo);
      target.lane = laneNo;
      if (other && other.id !== target.id) other.lane = oldLane;
      group.slots.sort((a, b) => Number(a.lane || 0) - Number(b.lane || 0));
      state.broadcast = { mode: "stage", roundIndex, stageIndex };
      activeRoundIndex = roundIndex;
      logTournamentAction("라운드 결승 레인 지정", `${stage.name} / ${group.name} / ${target.name}: ${laneNo}LANE`);
      saveLiveState();
      renderOperator();
    }

    function renderStageLaneTools(stage, group, player, roundIndex, stageIndex) {
      if (!isManualLaneStage(stage) || !player || player.isEmptyLane) return "";
      const maxLane = getStageLaneCount(stage);
      return `<div class="final-lane-tools round-final-lane-tools" role="group" aria-label="${escapeAttr(player.name)} 레인 지정"><span class="hint lane-picker-label">레인 지정</span>${Array.from({ length: maxLane }, (_, i) => i + 1).map(lane => `<button class="${Number(player.lane) === lane ? "primary" : "ghost"}" aria-label="${lane}레인 지정" aria-pressed="${Number(player.lane) === lane}" ${isGgpMode() && (group.ggpResultConfirmed || isRoundCompleteV275(state.qualifierRounds[roundIndex])) ? "disabled" : ""} onclick="forceStageLane(${roundIndex}, ${stageIndex}, '${escapeAttr(group.id)}', '${escapeAttr(player.id)}', ${lane})">${lane}</button>`).join("")}</div>`;
    }

    function renderGroup(group, roundIndex, stageIndex, stage = null, options = {}) {
      const stateName = options.stateName || "";
      const originalIndex = Number.isInteger(options.originalIndex) ? options.originalIndex : 0;
      const collapsible = Boolean(options.collapsible);
      const className = `group operator-group-v227 operator-group-v285 operator-group-${stateName || "standard"}-v285${collapsible ? " operator-group-collapsible-v285" : ""}${isManualLaneStage(stage) ? " round-final-manual-lane-group" : ""}`;
      const attributes = `data-operator-group-state="${escapeAttr(stateName)}" data-operator-group-index="${originalIndex}" style="--operator-group-original-order-v285:${originalIndex}"`;
      const title = renderOperatorGroupTitleV285(group, stateName);
      const isCurrentStageV312 = state.qualifierRounds[roundIndex]?.stages?.length - 1 === stageIndex;
      const slots = group.slots.map(player => renderPlayerSlot(player, group, roundIndex, stageIndex, stage)).join("") + (String(stage?.type || "").startsWith("ggp") ? renderGgpGroupResult(group, roundIndex, stageIndex) : "") + (isCurrentStageV312 && !state.finalRace ? renderTimingPanelV312(roundIndex, stageIndex, group) : "") + renderGroupRerunV352(roundIndex, stageIndex, group, stage);
      if (collapsible) {
        return `<details class="${className}" ${attributes}><summary class="group-title operator-group-summary-v285">${title}</summary><div class="operator-group-body-v285">${slots}</div></details>`;
      }
      return `<article class="${className}" ${attributes}><div class="group-title">${title}</div>${slots}</article>`;
    }

    function renderPlayerSlot(player, group, roundIndex, stageIndex, stage = null) {
      if (player.isEmptyLane) {
        return `
          <div class="slot operator-slot-v227 empty-lane">
            <div class="slot-inner slot-inner-name-first">
              ${renderPlayerCardMain(player, group)}
            </div>
          </div>
        `;
      }

      const selected = (group.advanceIds || []).some(id => samePlayerIdV280(id, player.id));
      if (stage?.type === "pointTieBreak") {
        const order = (group.advanceIds || []).findIndex(id => samePlayerIdV280(id, player.id));
        return `
          <button class="slot operator-slot-v227 ${selected ? "selected" : ""}" onclick="toggleAdvance(${roundIndex}, ${stageIndex}, '${escapeAttr(group.id)}', '${escapeAttr(player.id)}')">
            <div class="slot-inner slot-inner-name-first">
              <div class="player-card-main player-card-main-active point-tree-player-v150">
                <div class="player-info player-info-name-first-card">
                  <div class="player-identity-block">
                    <strong class="player-name-fit ${getPlayerNameFitClass(player.name)}">${escapeHtml(player.name)}</strong>
                    ${renderPlayerTeamInline(player)}
                  </div>
                </div>
              </div>
              <span class="point-tree-order-v150">${selected ? `낮은 순위 ${order + 1}번째` : "순위 선택"}</span>
            </div>
          </button>
        `;
      }
      if (isManualLaneStage(stage)) {
        return `
          <div class="slot operator-slot-v227 ${selected ? "selected" : ""} round-final-manual-slot">
            <div class="slot-inner final-slot-actions round-final-slot-actions">
              ${renderPlayerCardMain(player, group)}
              <div class="final-card-actions round-final-card-actions">
                <button class="${selected ? "primary" : "ghost"}" onclick="toggleAdvance(${roundIndex}, ${stageIndex}, '${escapeAttr(group.id)}', '${escapeAttr(player.id)}')">${selected ? (isGgpMode() ? `${group.advanceIds.indexOf(player.id) + 1}위 해제` : "선택 해제") : (isCrowMode() || isGgpMode()) ? "순위 선택" : "진출 선택"}</button>
                ${renderStageLaneTools(stage, group, player, roundIndex, stageIndex)}
              </div>
            </div>
          </div>
        `;
      }

      return `
        <button class="slot operator-slot-v227 ${selected ? "selected" : ""}" onclick="toggleAdvance(${roundIndex}, ${stageIndex}, '${escapeAttr(group.id)}', '${escapeAttr(player.id)}')">
          <div class="slot-inner slot-inner-name-first">
            ${renderPlayerCardMain(player, group)}
          </div>
        </button>
      `;
    }
    const VIEWER_LONG_POLL_KEY_V370 = "mini4wdViewerLongPollV370";

    function initFirebase() {
      if (firebaseDb) return firebaseDb;
      try {
        if (!window.firebase || !firebase.initializeApp || !firebase.database) {
          firebaseOnline = false;
          return null;
        }
        firebaseApp = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(FIREBASE_CONFIG);
        firebaseDb = firebase.database();
        // v370: a viewer whose Wi-Fi blocked the realtime socket switches to plain HTTPS polling.
        try {
          if (isPublicViewerRoute() && localStorage.getItem(VIEWER_LONG_POLL_KEY_V370) === "1") firebaseDb.INTERNAL?.forceLongPolling?.();
        } catch (error) {}
        firebaseOnline = true;
        refreshFirebaseServerTimeOffsetV279(firebaseDb).catch(() => false);
        return firebaseDb;
      } catch (error) {
        firebaseOnline = false;
        console.warn("Firebase init failed", error);
        return null;
      }
    }

    function queueFirebaseSave() {
      if (firebaseApplyingRemote) return;
      if (isPublicViewerRoute()) return;
      if (window.__mini4wdAutoCloseBusyV278 && state?.tournament?.status === "running") return;
      if (isGenericTerminalRemoteSyncBlockedV278(state)) {
        persistCurrentState();
        return;
      }
      if (state.tournament?.status !== "running" && state.tournament?.status !== "finished" && state.tournament?.status !== "archived") {
        persistCurrentState();
        return;
      }
      clearTimeout(firebaseSaveTimer);
      firebaseSaveTimer = setTimeout(() => {
        forceLiveBroadcastSync("queued");
      }, 250);
    }

    function refreshLocalLiveWriteFenceV278(sourceState = state) {
      const getter = window.__mini4wdGetLiveWriteFenceV278;
      if (typeof getter !== "function" || !sourceState?.tournament) return "";
      const fenceValue = getter();
      const fence = String(
        fenceValue && typeof fenceValue === "object"
          ? fenceValue.id || ""
          : fenceValue || ""
      );
      if (fence) {
        sourceState.tournament.liveWriteFenceV278 = fence;
        sourceState.tournament.liveWriteFenceSequenceV278 = Math.max(
          0,
          Number(fenceValue && typeof fenceValue === "object" ? fenceValue.sequence : 0) || 0
        );
      }
      return fence;
    }

    function forceLiveBroadcastSync(reason = "manual", options = {}) {
      if (firebaseApplyingRemote) return Promise.resolve(false);
      if (isPublicViewerRoute()) return Promise.resolve(false);
      if (window.__mini4wdAutoCloseBusyV278 && state?.tournament?.status === "running") return Promise.resolve(false);
      ensureStateDefaults();
      // Terminal states are owned by the transactional finish path. Generic
      // autosave would stamp retry time and could overwrite a newer resume,
      // including after a successful auto-close or snapshot restore.
      if (isGenericTerminalRemoteSyncBlockedV278(state)) {
        persistCurrentState();
        return Promise.resolve(false);
      }
      refreshLocalLiveWriteFenceV278(state);
      state.updatedAt = firebaseServerNowV279();
      state.activeRoundIndex = activeRoundIndex;
      if (state.tournament.status === "running") {
        state.settings.firebaseAutoSave = true;
        activateAutoLiveSession();
      }
      const privateState = exportState();
      privateState.updatedAt = state.updatedAt;
      safeSetItem(STORAGE_KEY, JSON.stringify(privateState));

      const db = initFirebase();
      if (!db) {
        firebaseOnline = false;
        window.__mini4wdFirebaseLastError = "저장 연결 준비 안됨";
        console.warn("Firebase is not ready.");
        return Promise.resolve(false);
      }
      const id = getWritableTournamentIdV278(privateState);
      const publicLive = makePublicLivePayload(privateState);
      publicLive.syncReason = reason;
      return writePrivateThenPublicLiveV278(db, id, privateState, publicLive, reason, options)
        .then(() => {
        firebaseOnline = true;
        window.__mini4wdFirebaseLastSavedAt = Date.now();
        window.__mini4wdFirebaseLastError = "";
        return true;
      }).catch(error => {
        firebaseOnline = false;
        window.__mini4wdFirebaseLastError = error?.message || String(error || "저장 실패");
        console.warn("Firebase live sync failed", error);
        return false;
      });
    }

    function publishLiveStateFallbackV269(reason = "operator-fallback") {
      try {
        if (firebaseApplyingRemote) return Promise.resolve(false);
        if (isPublicViewerRoute()) return Promise.resolve(false);
        if (typeof window.__mini4wdCanPublishLiveNowV270 === "function" && !window.__mini4wdCanPublishLiveNowV270(reason)) {
          return Promise.resolve(false);
        }
        ensureStateDefaults();
        if (isGenericTerminalRemoteSyncBlockedV278(state)) {
          persistCurrentState();
          return Promise.resolve(false);
        }
        refreshLocalLiveWriteFenceV278(state);
        state.updatedAt = firebaseServerNowV279();
        state.activeRoundIndex = activeRoundIndex;
        if (state.tournament.status === "running") {
          state.settings.firebaseAutoSave = true;
          activateAutoLiveSession();
        }
        const privateState = exportState();
        privateState.updatedAt = state.updatedAt;
        safeSetItem(STORAGE_KEY, JSON.stringify(privateState));
        const db = initFirebase();
        if (!db) return Promise.resolve(false);
        const id = getWritableTournamentIdV278(privateState);
        const publicLive = makePublicLivePayload(privateState);
        publicLive.syncReason = reason;
        return writePrivateThenPublicLiveV278(db, id, privateState, publicLive, reason)
          .then(() => {
          firebaseOnline = true;
          window.__mini4wdFirebaseLastSavedAt = Date.now();
          window.__mini4wdFirebaseLastError = "";
          return true;
        }).catch(error => {
          firebaseOnline = false;
          window.__mini4wdFirebaseLastError = error?.message || String(error || "fallback sync failed");
          console.warn("v269 live fallback sync failed", error);
          return false;
        });
      } catch (error) {
        console.warn("v269 live fallback sync failed", error);
        return Promise.resolve(false);
      }
    }

    function firebaseServerNowV279() {
      const offset = Number(firebaseServerTimeOffsetV279 || 0);
      return Date.now() + (Number.isFinite(offset) ? offset : 0);
    }

    function refreshFirebaseServerTimeOffsetV279(dbOverride = null, force = false) {
      const clientNow = Date.now();
      if (
        !force
        && firebaseServerTimeOffsetFetchedAtV279
        && clientNow >= firebaseServerTimeOffsetFetchedAtV279
        && clientNow - firebaseServerTimeOffsetFetchedAtV279 < 60000
      ) return Promise.resolve(true);
      if (firebaseServerTimeOffsetRefreshV279) return firebaseServerTimeOffsetRefreshV279;
      const db = dbOverride || initFirebase();
      if (!db?.ref) return Promise.resolve(false);
      const timeoutMarker = {};
      const timeoutPromise = new Promise(resolve => setTimeout(() => resolve(timeoutMarker), 5000));
      const serverOffsetRef = db.ref(".info/serverTimeOffset");
      firebaseServerTimeOffsetRefreshV279 = Promise.race([
        // Firebase's /.info pseudo-location is served by the realtime listener
        // protocol. A normal get() reaches the REST path and fails with
        // "Invalid token in path" in the real SDK even though simple QA stubs
        // accept it. once("value") is the compat form of the documented
        // onValue listener and detaches itself after the first value.
        serverOffsetRef.once("value"),
        timeoutPromise
      ]).then(snapshot => {
        if (snapshot === timeoutMarker) return false;
        const rawOffset = snapshot && typeof snapshot.val === "function" ? snapshot.val() : 0;
        const nextOffset = rawOffset == null ? 0 : Number(rawOffset);
        if (!Number.isFinite(nextOffset)) return false;
        firebaseServerTimeOffsetV279 = nextOffset;
        firebaseServerTimeOffsetFetchedAtV279 = Date.now();
        return true;
      }).catch(() => false).finally(() => {
        firebaseServerTimeOffsetRefreshV279 = null;
      });
      return firebaseServerTimeOffsetRefreshV279;
    }
    try {
      window.__mini4wdFirebaseServerClockV279 = {
        now: firebaseServerNowV279,
        offset: () => Number(firebaseServerTimeOffsetV279 || 0),
        refresh: (force = false) => refreshFirebaseServerTimeOffsetV279(null, Boolean(force))
      };
    } catch (error) {}

    function syncOperatorLiveStateV269(reason = "operator") {
      if (isPublicViewerRoute()) return Promise.resolve(false);
      if (isGenericTerminalRemoteSyncBlockedV278(state)) {
        persistCurrentState();
        return Promise.resolve(false);
      }
      const semanticReason = !/operator-render|-settle-v272-|live-button-open-v267|reload-pending-replay-v278/i.test(String(reason || ""));
      if (
        semanticReason
        && state?.tournament?.status === "running"
        && typeof window.__mini4wdMarkSemanticLiveMutationV278 === "function"
      ) {
        window.__mini4wdMarkSemanticLiveMutationV278(reason);
      }
      let result = null;
      try {
        result = forceLiveBroadcastSync(reason);
      } catch (error) {
        console.warn("operator live sync threw", error);
        return publishLiveStateFallbackV269(`${reason}-fallback`);
      }
      Promise.resolve(result).then(ok => {
        if (ok) return;
        setTimeout(() => publishLiveStateFallbackV269(`${reason}-fallback`), 450);
      }).catch(error => {
        console.warn("operator live sync failed", error);
        setTimeout(() => publishLiveStateFallbackV269(`${reason}-fallback`), 450);
      });
      return result;
    }

function firebaseStatusText() {
      const id = escapeHtml(getCurrentTournamentId());
      if (window.__mini4wdFirebaseLastError) return `오류 · ${id} · ${escapeHtml(window.__mini4wdFirebaseLastError)}`;
      if (window.__mini4wdFirebaseLastSavedAt) return `연결됨 · ${id} · 저장 ${escapeHtml(formatDateTimeLocal(new Date(window.__mini4wdFirebaseLastSavedAt)))}`;
      return firebaseOnline ? `연결됨 · ${id}` : `대기 · ${id}`;
    }

function currentActorLabel() {
      return currentAuthUser?.email || currentUserProfile?.email || "local";
    }

    function getOperationLock() {
      ensureStateDefaults();
      return state.tournament.operationLock || null;
    }

    function serverOperationLeaseIsAuthoritativeV281() {
      try {
        return Boolean(
          window.__mini4wdOperatorSessionLeaseRuntimeInstalled
          && currentAuthUser?.uid
          && canOperate()
        );
      } catch (error) {
        return false;
      }
    }

    function retireLegacyOperationLockV281() {
      if (!serverOperationLeaseIsAuthoritativeV281()) return false;
      if (!getOperationLock()) return false;
      state.tournament.operationLock = null;
      persistCurrentState();
      return true;
    }

    function isOperationLockedByOther() {
      // v281: authenticated operators are fenced by the short server lease.
      // The former six-hour lock is local tournament data and can survive a
      // restore/import, so consulting both authorities can falsely block the
      // browser that already owns the server lease.
      if (serverOperationLeaseIsAuthoritativeV281()) {
        retireLegacyOperationLockV281();
        return false;
      }
      const lock = getOperationLock();
      if (!lock || !lock.uid) return false;
      if (lock.expiresAt && Date.now() > Number(lock.expiresAt)) return false;
      return Boolean(currentAuthUser?.uid && lock.uid !== currentAuthUser.uid);
    }

    function operationLockText() {
      const lock = getOperationLock();
      if (!lock || !lock.uid) return { on: false, text: "운영권 없음" };
      if (lock.expiresAt && Date.now() > Number(lock.expiresAt)) return { on: false, text: "운영권 만료" };
      return { on: true, text: `운영권 사용 중 · ${lock.email || lock.uid}` };
    }

    function canModifyTournamentAction(actionName = "이 작업") {
      if (startTournamentInFlightV278) {
        alert(`${actionName}은 대회 시작 확인이 끝난 뒤 실행해 주세요.`);
        return false;
      }
      if (isOperationLockedByOther()) {
        const lock = getOperationLock();
        alert(`${actionName}은 현재 ${lock.email || lock.uid} 사용자가 운영 중이라 실행할 수 없습니다.`);
        return false;
      }
      return true;
    }

    function acquireOperationLock() {
      ensureStateDefaults();
      const lock = getOperationLock();
      if (lock?.uid && lock.uid !== currentAuthUser?.uid && (!lock.expiresAt || Date.now() < Number(lock.expiresAt))) {
        return alert(`이미 ${lock.email || lock.uid} 사용자가 운영 중입니다.`);
      }
      state.tournament.operationLock = {
        uid: currentAuthUser?.uid || "local",
        email: currentActorLabel(),
        lockedAt: new Date().toISOString(),
        expiresAt: Date.now() + (6 * 60 * 60 * 1000)
      };
      logTournamentAction("운영권", "운영권 설정");
      renderOperator();
    }

    function releaseOperationLock(force = false) {
      ensureStateDefaults();
      const lock = getOperationLock();
      if (!lock?.uid) return;
      if (!force && lock.uid !== (currentAuthUser?.uid || "local") && !isAdminUser()) return alert("운영권 해제 권한이 없습니다.");
      state.tournament.operationLock = null;
      logTournamentAction(force ? "운영권 강제해제" : "운영권 해제", "운영권 해제");
      renderOperator();
    }

    function currentSnapshotKey() {
      return `${currentVenueId()}::${getWritableTournamentIdV278(state) || getCurrentTournamentId()}`;
    }

    function loadSnapshotMap() {
      try {
        const raw = JSON.parse(localStorage.getItem(LOCAL_SNAPSHOT_KEY) || "{}");
        if (Array.isArray(raw)) {
          const migrated = {};
          raw.forEach(item => {
            const key = item?.tournamentId || item?.state?.tournament?.id || currentSnapshotKey();
            migrated[key] = item;
          });
          return migrated;
        }
        return raw && typeof raw === "object" ? raw : {};
      } catch (e) { return {}; }
    }

    function loadSnapshots() {
      const currentKey = currentSnapshotKey();
      return Object.values(loadSnapshotMap())
        .filter(item => item && typeof item === "object" && item.state)
        .sort((a, b) => {
          const currentDelta = Number(b.key === currentKey) - Number(a.key === currentKey);
          if (currentDelta) return currentDelta;
          return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
        });
    }

    function compactSnapshotMapV278(snapshots, priorityKey = "") {
      const entries = Object.entries(snapshots || {})
        .filter(([, item]) => item && typeof item === "object" && item.state)
        .sort((a, b) => {
          const priorityDelta = Number(b[0] === priorityKey) - Number(a[0] === priorityKey);
          if (priorityDelta) return priorityDelta;
          return String(b[1]?.createdAt || "").localeCompare(String(a[1]?.createdAt || ""));
        });
      const compact = {};
      for (const [key, item] of entries) {
        if (Object.keys(compact).length >= LOCAL_SNAPSHOT_MAX_ENTRIES_V278) break;
        compact[key] = item;
        if (key !== priorityKey && JSON.stringify(compact).length > LOCAL_SNAPSHOT_MAX_CHARS_V278) {
          delete compact[key];
          break;
        }
      }
      return compact;
    }

    function saveSnapshotMapV278(snapshots, priorityKey = "") {
      const compact = compactSnapshotMapV278(snapshots, priorityKey);
      if (safeSetItem(LOCAL_SNAPSHOT_KEY, JSON.stringify(compact))) return true;
      const removableKeys = Object.entries(compact)
        .filter(([key]) => key !== priorityKey)
        .sort((a, b) => String(a[1]?.createdAt || "").localeCompare(String(b[1]?.createdAt || "")))
        .map(([key]) => key);
      for (const key of removableKeys) {
        delete compact[key];
        if (safeSetItem(LOCAL_SNAPSHOT_KEY, JSON.stringify(compact))) return true;
      }
      return false;
    }

    let lastAutoSnapshotAt = 0;
    function createAutoSnapshot(label = "자동 저장") {
      if (!state || !state.tournament) return false;
      const isFinalSnapshot = label === "대회 종료";
      const isManualSnapshot = label === "현재 저장";
      // Routine snapshots belong to active tournaments; the final snapshot is
      // captured immediately after the status changes to finished.
      if (state.tournament.status !== "running" && !isFinalSnapshot && !(isManualSnapshot && ["finished", "archived"].includes(state.tournament.status))) return false;
      const now = Date.now();
      if (label === "자동 저장" && now - lastAutoSnapshotAt < 60000) return false;
      const key = currentSnapshotKey();
      const snapshot = {
        id: `snap-${key}`,
        key,
        tournamentId: getWritableTournamentIdV278(state) || getCurrentTournamentId(),
        label,
        createdAt: new Date().toISOString(),
        state: exportState()
      };
      // Persist only the most recent backup for this tournament.
      const snapshots = loadSnapshotMap();
      snapshots[key] = snapshot;
      const saved = saveSnapshotMapV278(snapshots, key);
      if (saved) lastAutoSnapshotAt = now;
      return saved;
    }

    function loadOperatorUndoSnapshotV266() {
      try {
        const snap = JSON.parse(localStorage.getItem(OPERATOR_UNDO_STORAGE_KEY_V266) || "null");
        if (!snap || typeof snap !== "object" || !snap.state) return null;
        if (snap.key && snap.key !== currentSnapshotKey()) return null;
        return snap;
      } catch (error) {
        return null;
      }
    }

    function hasOperatorUndoSnapshotV266() {
      return Boolean(loadOperatorUndoSnapshotV266());
    }

    function captureOperatorUndoSnapshotV266(label = "직전 작업") {
      try {
        if (!state || !state.tournament) return false;
        ensureStateDefaults();
        const snapshot = {
          id: `undo-${Date.now()}`,
          key: currentSnapshotKey(),
          tournamentId: getWritableTournamentIdV278(state) || getCurrentTournamentId(),
          label,
          createdAt: new Date().toISOString(),
          activeRoundIndex,
          state: exportState()
        };
        return safeSetItem(OPERATOR_UNDO_STORAGE_KEY_V266, JSON.stringify(snapshot));
      } catch (error) {
        console.warn("operator undo snapshot failed", error);
        return false;
      }
    }

    function clearOperatorUndoSnapshotV266() {
      try { localStorage.removeItem(OPERATOR_UNDO_STORAGE_KEY_V266); } catch (error) {}
    }

    async function restoreOperatorUndoV266() {
      const snap = loadOperatorUndoSnapshotV266();
      if (!snap) return alert("되돌릴 직전 작업이 없습니다.");
      if (!confirm(`${snap.label || "직전 작업"} 이전 상태로 되돌릴까요?`)) return;
      const restoredTournamentId = String(snap.tournamentId || snap.state?.tournament?.liveId || getCurrentTournamentId());
      const restoresRunningState = snap.state?.tournament?.status === "running";
      let db = null;
      let verifiedGeneration = "";
      let verifiedVenueId = "";
      let verifiedRemoteTimestamp = 0;
      let verifiedPublicTimestamp = 0;
      let runningLeaseClaimed = false;
      if (restoresRunningState) {
        db = initFirebase();
        if (!db || !currentAuthUser || !restoredTournamentId) {
          alert("진행중 상태 되돌리기는 서버 연결과 로그인 상태를 확인한 뒤 사용할 수 있습니다.");
          return;
        }
        try {
          verifiedVenueId = normalizeKey(
            snap.state?.tournament?.venueId
            || snap.state?.tournament?.venue
            || snap.state?.tournament?.venueName
            || currentVenueId()
          );
          const [remoteSnap, publicSnap, activeSnap] = await Promise.all([
            db.ref(`tournaments/${restoredTournamentId}`).get(),
            db.ref(`${PUBLIC_LIVE_PATH}/${restoredTournamentId}`).get(),
            db.ref(`activeTournaments/${verifiedVenueId}`).get()
          ]);
          const remoteRecord = remoteSnap.val();
          const remoteState = remoteRecord?.state || remoteRecord;
          const publicRecord = publicSnap.val();
          const active = activeSnap.val();
          const snapshotGeneration = String(snap.state?.tournament?.activeRegistryGeneration || "");
          const remoteGeneration = String(remoteState?.tournament?.activeRegistryGeneration || "");
          const publicGeneration = String(publicRecord?.registryGeneration || "");
          const activeGeneration = String(active?.registryGeneration || "");
          const serverHasGeneration = Boolean(remoteGeneration || publicGeneration || activeGeneration);
          const generationMatches = serverHasGeneration
            ? Boolean(snapshotGeneration)
              && remoteGeneration === snapshotGeneration
              && activeGeneration === snapshotGeneration
              && (!publicRecord || publicGeneration === snapshotGeneration)
            : !snapshotGeneration;
          const sameRunningInstance = Boolean(
            liveFreshStatusV272(remoteState) === "running"
            && (!publicRecord || liveFreshStatusV272(publicRecord) === "running")
            && active?.status === "running"
            && active?.tournamentId === restoredTournamentId
            && generationMatches
          );
          if (!sameRunningInstance) {
            if (remoteState) applyAuthoritativeTournamentStateV278(restoredTournamentId, remoteState);
            clearOperatorUndoSnapshotV266();
            renderOperator();
            alert("서버에서 같은 대회가 진행중인 상태를 확인하지 못해 되돌리기를 중단했습니다.");
            return;
          }
          verifiedGeneration = snapshotGeneration;
          verifiedRemoteTimestamp = liveFreshTimestampV272(remoteState);
          verifiedPublicTimestamp = liveFreshTimestampV272(publicRecord);
        } catch (error) {
          alert("서버의 진행 상태를 확인하지 못해 되돌리기를 중단했습니다.\n" + (error?.message || error));
          return;
        }
      }
      if (restoresRunningState && typeof window.claimOperationLeaseV178 === "function") {
        const leaseClaimed = await window.claimOperationLeaseV178("operator-undo-restore-v278", true, {
          venueId: verifiedVenueId,
          venueName: snap.state?.tournament?.venue || snap.state?.tournament?.venueName || "",
          tournamentId: restoredTournamentId,
          tournamentName: snap.state?.tournament?.name || "",
          status: "running",
          registryGeneration: verifiedGeneration
        });
        if (!leaseClaimed) {
          alert("되돌릴 대회의 운영권을 가져오지 못했습니다.");
          return;
        }
        runningLeaseClaimed = true;
      }
      const previousState = exportState();
      const previousRoundIndex = activeRoundIndex;
      state = normalizeImportedState(snap.state);
      activeRoundIndex = Math.max(0, Math.min(Number(snap.activeRoundIndex ?? state.activeRoundIndex ?? 0), Math.max(0, (state.qualifierRounds || []).length - 1)));
      state.activeRoundIndex = activeRoundIndex;
      if (restoresRunningState) {
        state.tournament.liveId = restoredTournamentId;
        state.tournament.activeRegistryGeneration = verifiedGeneration;
        let reverified;
        try {
          reverified = await readVerifiedRunningTournamentV278(db, restoredTournamentId);
        } catch (error) {
          if (runningLeaseClaimed) {
            await releaseClaimedOperationLeaseExactV278(verifiedVenueId, restoredTournamentId, verifiedGeneration);
          }
          state = normalizeImportedState(previousState);
          activeRoundIndex = previousRoundIndex;
          state.activeRoundIndex = activeRoundIndex;
          persistCurrentState();
          renderOperator();
          alert("되돌리기 확인 후 서버 상태를 다시 확인하지 못해 적용하지 않았습니다.\n" + (error?.message || error));
          return;
        }
        const unchanged = Boolean(
          reverified.valid
          && reverified.venueId === verifiedVenueId
          && reverified.registryGeneration === verifiedGeneration
          && liveFreshTimestampV272(reverified.privateState) === verifiedRemoteTimestamp
          && liveFreshTimestampV272(reverified.publicRecord) === verifiedPublicTimestamp
        );
        if (!unchanged) {
          if (runningLeaseClaimed) {
            await releaseClaimedOperationLeaseExactV278(verifiedVenueId, restoredTournamentId, verifiedGeneration);
          }
          if (reverified.privateState) applyAuthoritativeTournamentStateV278(restoredTournamentId, reverified.privateState);
          else {
            state = normalizeImportedState(previousState);
            activeRoundIndex = previousRoundIndex;
            state.activeRoundIndex = activeRoundIndex;
            persistCurrentState();
          }
          renderOperator();
          alert("되돌리기 확인 후 서버 상태가 변경되어 적용하지 않았습니다.");
          return;
        }
        persistCurrentState();
        let synced = false;
        try {
          synced = await forceLiveBroadcastSync("operator-revert-v278", {
            allowFenceRotation: true,
            expectedCurrentUpdatedAt: verifiedRemoteTimestamp
          });
        } catch (error) {
          console.warn("v278 operator undo sync failed", error);
        }
        if (!synced) {
          if (runningLeaseClaimed) {
            await releaseClaimedOperationLeaseExactV278(verifiedVenueId, restoredTournamentId, verifiedGeneration);
          }
          try {
            const currentSnap = await db.ref(`tournaments/${restoredTournamentId}`).get();
            const currentRecord = currentSnap.val();
            const authoritativeState = currentRecord?.state || currentRecord;
            if (authoritativeState) applyAuthoritativeTournamentStateV278(restoredTournamentId, authoritativeState, { persist: false });
            else {
              state = normalizeImportedState(previousState);
              activeRoundIndex = previousRoundIndex;
              state.activeRoundIndex = activeRoundIndex;
            }
          } catch (error) {
            state = normalizeImportedState(previousState);
            activeRoundIndex = previousRoundIndex;
          }
          state.activeRoundIndex = activeRoundIndex;
          persistCurrentState();
          renderOperator();
          alert("되돌리기 도중 서버 상태가 변경되어 최신 서버 상태를 유지했습니다.");
          return;
        }
      }
      clearOperatorUndoSnapshotV266();
      persistCurrentState();
      renderOperator();
      requestAnimationFrame(() => document.getElementById("operatorMatchAreaV147")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }

    function renderOperatorUndoFloatV266(isMobileOperatorView) {
      if (!isMobileOperatorView || !hasOperatorUndoSnapshotV266()) return "";
      return `<button type="button" class="operator-undo-float-v266" onclick="restoreOperatorUndoV266()" aria-label="직전 작업 되돌리기">↩ 되돌리기</button>`;
    }

    function refreshOperatorUndoFloatV266() {
      const existing = document.querySelector(".operator-undo-float-v266");
      const isMobileOperatorView = document.body.classList.contains("ui-mode-mobile") && document.body.classList.contains("ui-page-operator");
      if (!isMobileOperatorView || !hasOperatorUndoSnapshotV266()) {
        if (existing) existing.remove();
        return;
      }
      if (existing) return;
      const dock = document.querySelector(".operator-mobile-dock-v233");
      if (dock) dock.insertAdjacentHTML("beforebegin", renderOperatorUndoFloatV266(true));
    }


    function normalizeImportedState(imported) {
      const base = makeInitialState(Number(imported?.settings?.laneCount || state?.settings?.laneCount || 3));
      const next = {
        ...base,
        ...(imported || {}),
        settings: { ...base.settings, ...(imported?.settings || {}) },
        tournament: { ...base.tournament, ...(imported?.tournament || {}) },
        // RTDB omits empty arrays. Restore the collection contract before any
        // recovery, status calculation or render reads an unstarted round.
        qualifierRounds: (Array.isArray(imported?.qualifierRounds) ? imported.qualifierRounds : base.qualifierRounds).map(round => ({
          ...round,
          stagePlan: Array.isArray(round.stagePlan) ? round.stagePlan : [],
          crowFinalists: Array.isArray(round.crowFinalists) ? round.crowFinalists : [],
          ggpFinalists: Array.isArray(round.ggpFinalists) ? round.ggpFinalists : [],
          stages: (Array.isArray(round.stages) ? round.stages : []).map(stage => ({
            ...stage,
            groups: (Array.isArray(stage.groups) ? stage.groups : []).map(group => ({
              ...group,
              slots: Array.isArray(group.slots) ? group.slots : [],
              advanceIds: Array.isArray(group.advanceIds) ? group.advanceIds : []
            }))
          }))
        })),
        finalRace: imported?.finalRace || null,
        broadcast: { ...base.broadcast, ...(imported?.broadcast || {}) },
        updatedAt: imported?.updatedAt || firebaseServerNowV279()
      };
      next.tournament.raceClass = normalizeRaceClassName(next.tournament.raceClass || "오픈");
      if (next.tournament.status === undefined) next.tournament.status = next.tournament.startedAtISO ? "running" : "draft";
      stabilizeParticipantInputV274(next, imported || {});
      return next;
    }



    /* v95: refresh-safe local recovery. This is synchronous and runs before screen render. */
    let persistedStateLoadedV95 = false;
    function restorePersistedStateV95() {
      if (isPublicViewerRoute()) return false;
      if (persistedStateLoadedV95) return false;
      persistedStateLoadedV95 = true;
      try {
        const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("mini4wdTournamentLastSafeStateV95") || "";
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return false;
        state = normalizeImportedState(parsed);
        activeRoundIndex = Math.max(0, Math.min(Number(state.activeRoundIndex || 0), Math.max(0, (state.qualifierRounds || []).length - 1)));
        state.activeRoundIndex = activeRoundIndex;
        persistCurrentState();
        return true;
      } catch (error) {
        console.warn("v95 persisted state restore failed", error);
        return false;
      }
    }

    function flushStateBeforeUnloadV95(reason = "pagehide") {
      try {
        if (isPublicViewerRoute()) return false;
        if (!state || !state.settings || !state.tournament) return false;
        ensureStateDefaults();
        if (typeof window.__mini4wdRefreshPendingLiveMutationV278 === "function") {
          window.__mini4wdRefreshPendingLiveMutationV278(reason);
        }
        state.updatedAt = firebaseServerNowV279();
        state.activeRoundIndex = activeRoundIndex;
        const payload = exportState();
        const json = JSON.stringify(payload);
        safeSetItem(STORAGE_KEY, json);
        safeSetItem("mini4wdTournamentLastSafeStateV95", json);
        safeSetItem("mini4wdTournamentLastSafeStateV95Reason", String(reason));
        safeSetItem("mini4wdTournamentLastSafeStateV95At", new Date().toISOString());
        if (state.tournament.status === "running") {
          createAutoSnapshot("새로고침 전 자동 백업");
          queueFirebaseSave();
        }
        return true;
      } catch (error) {
        console.warn("v95 unload flush failed", error);
        return false;
      }
    }

    if (!window.__mini4wdUnloadBackupBound) {
      window.__mini4wdUnloadBackupBound = true;
      window.addEventListener("pagehide", () => flushStateBeforeUnloadV95("pagehide"));
      window.addEventListener("beforeunload", () => flushStateBeforeUnloadV95("beforeunload"));
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") flushStateBeforeUnloadV95("visibilitychange:hidden");
      });
    }

    function createManualSnapshot() {
      const saved = createAutoSnapshot("현재 저장");
      alert(saved
        ? "현재 대회 ID 기준으로 마지막 상태를 저장했습니다."
        : "백업을 저장하지 못했습니다. 진행 중인 대회인지와 브라우저 저장 공간을 확인하세요.");
      renderOperator();
    }

    async function restoreSnapshot(snapshotId) {
      const snap = loadSnapshots().find(item => item.id === snapshotId || item.key === snapshotId);
      if (!snap) return alert("복구할 백업을 찾지 못했습니다.");
      const restoredTournamentId = String(snap.tournamentId || snap.state?.tournament?.liveId || "");
      const restoresRunningState = snap.state?.tournament?.status === "running";
      if (state?.tournament?.status === "running" && !restoresRunningState) {
        alert("진행 중인 대회가 있어 종료된 백업으로 전환할 수 없습니다. 현재 대회를 먼저 종료하세요.");
        return;
      }
      if (!confirm(`${snap.label} / ${formatSnapshotTime(snap.createdAt)} 상태로 복구할까요?`)) return;
      const liveSessionKeys = [
        "mini4wdTournamentId",
        "mini4wdActiveLiveId",
        "mini4wdActiveLiveSignature",
        "mini4wdActiveLiveDate"
      ];
      const previousLiveSession = Object.fromEntries(liveSessionKeys.map(key => [key, localStorage.getItem(key)]));
      const restorePreviousLiveSession = () => {
        liveSessionKeys.forEach(key => {
          const value = previousLiveSession[key];
          try {
            if (value == null) localStorage.removeItem(key);
            else safeSetItem(key, value);
          } catch (error) {}
        });
      };
      let db = null;
      let verifiedRegistryGeneration = "";
      let verifiedVenueId = "";
      let verifiedRemoteTimestamp = 0;
      let verifiedPublicTimestamp = 0;
      let runningLeaseClaimed = false;
      if (restoresRunningState) {
        db = initFirebase();
        if (!db || !currentAuthUser || !restoredTournamentId) {
          alert("진행중 백업은 서버 연결과 로그인 상태를 확인한 뒤 복구할 수 있습니다.");
          return;
        }
        try {
          const snapshotVenueId = normalizeKey(
            snap.state?.tournament?.venueId
            || snap.state?.tournament?.venue
            || snap.state?.tournament?.venueName
            || currentVenueId()
          );
          const [remoteSnap, publicSnap, activeSnap] = await Promise.all([
            db.ref(`tournaments/${restoredTournamentId}`).get(),
            db.ref(`${PUBLIC_LIVE_PATH}/${restoredTournamentId}`).get(),
            db.ref(`activeTournaments/${snapshotVenueId}`).get()
          ]);
          const remoteRecord = remoteSnap.val();
          const remoteState = remoteRecord?.state || remoteRecord;
          const publicRecord = publicSnap.val();
          const active = activeSnap.val();
          const snapshotGeneration = String(snap.state?.tournament?.activeRegistryGeneration || "");
          const remoteGeneration = String(remoteState?.tournament?.activeRegistryGeneration || "");
          const publicGeneration = String(publicRecord?.registryGeneration || "");
          const activeGeneration = String(active?.registryGeneration || "");
          const serverHasGeneration = Boolean(remoteGeneration || publicGeneration || activeGeneration);
          const generationMatches = serverHasGeneration
            ? Boolean(snapshotGeneration)
              && remoteGeneration === snapshotGeneration
              && activeGeneration === snapshotGeneration
              && (!publicRecord || publicGeneration === snapshotGeneration)
            : !snapshotGeneration;
          const sameRunningInstance = Boolean(
            liveFreshStatusV272(remoteState) === "running"
            && (!publicRecord || liveFreshStatusV272(publicRecord) === "running")
            && active?.status === "running"
            && active?.tournamentId === restoredTournamentId
            && generationMatches
          );
          if (!sameRunningInstance) {
            if (remoteState) applyAuthoritativeTournamentStateV278(restoredTournamentId, remoteState);
            renderOperator();
            alert("서버에서 같은 대회가 진행중인 상태를 확인하지 못해 복구를 중단했습니다. 종료된 대회는 새 대회로 시작하세요.");
            return;
          }
          verifiedRegistryGeneration = snapshotGeneration;
          verifiedVenueId = snapshotVenueId;
          verifiedRemoteTimestamp = liveFreshTimestampV272(remoteState);
          verifiedPublicTimestamp = liveFreshTimestampV272(publicRecord);
        } catch (error) {
          alert("서버의 진행 상태를 확인하지 못해 백업 복구를 중단했습니다.\n" + (error?.message || error));
          return;
        }
      }

      if (restoresRunningState && typeof window.claimOperationLeaseV178 === "function") {
        const leaseClaimed = await window.claimOperationLeaseV178("snapshot-restore-v278", true, {
          venueId: verifiedVenueId,
          venueName: snap.state?.tournament?.venue || snap.state?.tournament?.venueName || "",
          tournamentId: restoredTournamentId,
          tournamentName: snap.state?.tournament?.name || "",
          status: "running",
          registryGeneration: verifiedRegistryGeneration
        });
        if (!leaseClaimed) {
          alert("백업 대회의 운영권을 가져오지 못했습니다.");
          return;
        }
        runningLeaseClaimed = true;
      }

      const previousState = exportState();
      const previousRoundIndex = activeRoundIndex;
      const previousFirebaseTournamentId = firebaseTournamentId;
      state = normalizeImportedState(snap.state);
      if (verifiedRegistryGeneration) state.tournament.activeRegistryGeneration = verifiedRegistryGeneration;
      activeRoundIndex = Number(state.activeRoundIndex || 0);
      if (restoredTournamentId) {
        applyAuthoritativeTournamentStateV278(restoredTournamentId, state, { persist: false });
      }
      if (restoresRunningState) {
        let reverified;
        try {
          reverified = await readVerifiedRunningTournamentV278(db, restoredTournamentId);
        } catch (error) {
          if (runningLeaseClaimed) {
            await releaseClaimedOperationLeaseExactV278(verifiedVenueId, restoredTournamentId, verifiedRegistryGeneration);
          }
          state = normalizeImportedState(previousState);
          activeRoundIndex = previousRoundIndex;
          state.activeRoundIndex = activeRoundIndex;
          firebaseTournamentId = previousFirebaseTournamentId;
          restorePreviousLiveSession();
          persistCurrentState();
          renderOperator();
          alert("복구 확인 후 서버 상태를 다시 확인하지 못해 적용하지 않았습니다.\n" + (error?.message || error));
          return;
        }
        const unchanged = Boolean(
          reverified.valid
          && reverified.venueId === verifiedVenueId
          && reverified.registryGeneration === verifiedRegistryGeneration
          && liveFreshTimestampV272(reverified.privateState) === verifiedRemoteTimestamp
          && liveFreshTimestampV272(reverified.publicRecord) === verifiedPublicTimestamp
        );
        if (!unchanged) {
          if (runningLeaseClaimed) {
            await releaseClaimedOperationLeaseExactV278(verifiedVenueId, restoredTournamentId, verifiedRegistryGeneration);
          }
          if (reverified.privateState) applyAuthoritativeTournamentStateV278(restoredTournamentId, reverified.privateState);
          else {
            state = normalizeImportedState(previousState);
            activeRoundIndex = previousRoundIndex;
            state.activeRoundIndex = activeRoundIndex;
            firebaseTournamentId = previousFirebaseTournamentId;
            restorePreviousLiveSession();
            persistCurrentState();
          }
          renderOperator();
          alert("복구 확인 후 서버 상태가 변경되어 백업을 적용하지 않았습니다.");
          return;
        }
      }
      persistCurrentState();
      if (!restoresRunningState) renderOperator();
      if (restoresRunningState) {
        let synced = false;
        try {
          synced = await forceLiveBroadcastSync("snapshot-safe-v278", {
            allowFenceRotation: true,
            expectedCurrentUpdatedAt: verifiedRemoteTimestamp
          });
        } catch (error) {
          console.warn("v278 snapshot restore sync failed", error);
        }
        if (!synced) {
          if (runningLeaseClaimed) {
            await releaseClaimedOperationLeaseExactV278(verifiedVenueId, restoredTournamentId, verifiedRegistryGeneration);
          }
          try {
            const currentSnap = await db.ref(`tournaments/${restoredTournamentId}`).get();
            const authoritative = currentSnap.val();
            const authoritativeState = authoritative?.state || authoritative;
            if (authoritativeState) {
              applyAuthoritativeTournamentStateV278(restoredTournamentId, authoritativeState, { persist: false });
            } else {
              state = normalizeImportedState(previousState);
              activeRoundIndex = previousRoundIndex;
              firebaseTournamentId = previousFirebaseTournamentId;
              restorePreviousLiveSession();
            }
          } catch (error) {
            state = normalizeImportedState(previousState);
            activeRoundIndex = previousRoundIndex;
            firebaseTournamentId = previousFirebaseTournamentId;
            restorePreviousLiveSession();
          }
          state.activeRoundIndex = activeRoundIndex;
          persistCurrentState();
          renderOperator();
          alert("복구 도중 서버 상태가 변경되어 최신 서버 상태를 유지했습니다.");
          return;
        }
        renderOperator();
      }
      logTournamentAction("백업 복구", snap.label || "snapshot");
    }

    function formatSnapshotTime(value) {
      if (!value) return "-";
      try { return new Date(value).toLocaleString("ko-KR"); } catch (e) { return value; }
    }

    function snapshotDisplayTextV278(snapshot) {
      const tournamentName = snapshot?.state?.tournament?.name || "대회명 미입력";
      return `${tournamentName} · ${snapshot?.label || "백업"} · ${formatSnapshotTime(snapshot?.createdAt)}`;
    }

    function renderOperationPanel() {
      const serverLeaseAuthoritative = serverOperationLeaseIsAuthoritativeV281();
      if (serverLeaseAuthoritative) retireLegacyOperationLockV281();
      const lock = operationLockText();
      const snapshots = loadSnapshots().slice(0, 3);
      const legacyLockStatus = serverLeaseAuthoritative ? "" : `<br><span class="${lock.on ? 'lock-on' : 'lock-off'}">${escapeHtml(lock.text)}</span>`;
      const legacyLockActions = serverLeaseAuthoritative ? "" : `<button class="${lock.on ? 'ghost' : 'primary'}" onclick="acquireOperationLock()">운영권 잡기</button><button class="ghost" onclick="releaseOperationLock(false)">운영권 해제</button>`;
      return `<section class="ops-panel"><div class="ops-row"><div><strong>저장과 복구</strong>${legacyLockStatus}</div><div class="ops-buttons">${legacyLockActions}<button class="ghost" onclick="createManualSnapshot()">현재 저장</button></div></div>${snapshots.length ? `<div class="snapshot-list">${snapshots.map(s => `<div class="snapshot-item"><span>${escapeHtml(snapshotDisplayTextV278(s))}</span><button class="ghost" onclick="restoreSnapshot('${escapeAttr(s.id)}')">복구</button></div>`).join("")}</div>` : ""}</section>`;
    }

    function logTournamentAction(action, detail = "") {
      try {
        const entry = {
          protocolVersion: RTDB_WRITE_PROTOCOL_V279,
          action,
          detail,
          actorUid: currentAuthUser?.uid || "local",
          actorEmail: currentActorLabel(),
          venueId: currentVenueId(),
          venueName: currentVenueName(),
          tournamentId: getWritableTournamentIdV278(state) || getCurrentTournamentId(),
          tournamentName: state?.tournament?.name || "",
          createdAt: new Date().toISOString()
        };
        const key = `mini4wdActionLogs_${currentVenueId()}`;
        const local = JSON.parse(localStorage.getItem(key) || "[]");
        local.unshift(entry);
        safeSetItem(key, JSON.stringify(local.slice(0, 100)));
        const db = initFirebase();
        if (db && currentAuthUser) {
          db.ref(`${ACTION_LOG_PATH}/${entry.venueId}/${entry.tournamentId}`).push(entry)
            .then(() => scheduleActionLogPrune(entry.venueId, entry.tournamentId))
            .catch(() => {});
        }
      } catch (error) {}
    }

    function scheduleActionLogPrune(venueId, tournamentId) {
      const key = `${venueId || ""}/${tournamentId || ""}`;
      if (!venueId || !tournamentId) return;
      clearTimeout(actionLogPruneTimers.get(key));
      actionLogPruneTimers.set(key, setTimeout(() => {
        actionLogPruneTimers.delete(key);
        pruneActionLogsForTournament(venueId, tournamentId).catch(error => console.warn("action log prune skipped", error));
      }, ACTION_LOG_PRUNE_DEBOUNCE_MS));
    }

    async function pruneActionLogsForTournament(venueId, tournamentId, maxEntries = ACTION_LOG_MAX_PER_TOURNAMENT) {
      const db = initFirebase();
      if (!db || !currentAuthUser || !venueId || !tournamentId) return { removed: 0, reason: "unavailable" };
      const ref = db.ref(`${ACTION_LOG_PATH}/${venueId}/${tournamentId}`);
      const snapshot = await ref.orderByChild("createdAt").once("value");
      const entries = [];
      snapshot.forEach(child => {
        const value = child.val() || {};
        entries.push({ key: child.key, createdAt: value.createdAt || "" });
        return false;
      });
      const overflow = entries.length - Math.max(1, Number(maxEntries || ACTION_LOG_MAX_PER_TOURNAMENT));
      if (overflow <= 0) return { removed: 0, total: entries.length };
      const updates = {};
      entries
        .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")))
        .slice(0, overflow)
        .forEach(item => { if (item.key) updates[item.key] = null; });
      await ref.update(updates);
      return { removed: Object.keys(updates).length, total: entries.length };
    }

    try { window.pruneActionLogsForTournament = pruneActionLogsForTournament; } catch (error) {}

function renderTournamentStatusPanel() {
      ensureStateDefaults();
      const status = state.tournament.status || "draft";
      const finalResultReady = isTournamentFinalResultReady();
      const finishRequirement = getTournamentFinishRequirementText();
      const tournamentName = state.tournament.name || "대회명 미입력";
      const venueName = state.tournament.venue || currentVenueName() || "경기장 미입력";
      const raceClassName = normalizeRaceClassName(state.tournament.raceClass);
      const participantCount = parseParticipants().filter(p => p && !p.isEmptyLane).length;
      const missing = [];
      if (!String(state.tournament.name || "").trim()) missing.push("대회명");
      if (!String(state.tournament.venue || currentVenueName() || "").trim()) missing.push("경기장");

      const statusText = statusLabel(status);
      const finishSyncPending = Boolean(state.tournament.finishSyncPending);
      const statusNote = status === "draft"
        ? (missing.length ? `시작 전 ${missing.join(" / ")} 입력 필요` : "시작 가능")
        : status === "running"
          ? (finalResultReady ? "최종 결과 확정 · 대회 종료 가능" : `진행 중 · ${finishRequirement}`)
          : status === "finished"
            ? (finishSyncPending ? "종료 저장 실패 · 서버 동기화 재시도 필요" : "종료됨 · 새 대회 준비 가능")
            : "저장 완료 · 새 대회 준비 가능";

      const actionButtons = status === "draft"
        ? `<button class="primary prep-main-action-v116" onclick="startTournament()">대회 시작</button>`
        : status === "running"
          ? (finalResultReady
            ? `<button class="primary prep-main-action-v116" onclick="finishTournament()">대회 종료</button>`
            : `<span class="tournament-finish-wait-v142 prep-sub-action-v116">${escapeHtml(finishRequirement)}</span>`)
          : finishSyncPending
            ? `<button class="primary prep-main-action-v116" onclick="retryFinishSyncV278()">종료 저장 재시도</button>`
            : `<button class="primary prep-main-action-v116" onclick="prepareNewTournamentFromFinished()">새 대회 준비</button>`;

      return `
        <div class="prep-hero-v116 prep-hero-v143">
          <div class="prep-topline-v116">
            <span>대회 정보</span>
            <span class="status-badge status-${status}">${statusText}</span>
          </div>
          <div class="prep-action-v116">${actionButtons}</div>
          ${(state.tournament.startedAtDisplay || state.tournament.endedAtDisplay) ? `<div class="prep-time-row-v116 prep-status-meta-v143">
            ${state.tournament.startedAtDisplay ? `<span>시작 ${escapeHtml(state.tournament.startedAtDisplay)}</span>` : ""}
            ${state.tournament.endedAtDisplay ? `<span>종료 ${escapeHtml(state.tournament.endedAtDisplay)}</span>` : ""}
          </div>` : ""}
        </div>
      `;
    }
function avoidanceLabel(level) {
      return { none: "없음", low: "낮음", medium: "보통", high: "높음" }[level] || level;
    }

    function computePointTotalsUpToStage(round, uptoStageIndex = Infinity) {
      const totals = new Map();
      (round.stages || []).forEach((stage, stageIndex) => {
        if (stageIndex > uptoStageIndex || stage?.type !== "points") return;
        (stage.groups || []).filter(Boolean).forEach(group => {
          (group.slots || []).filter(Boolean).forEach(player => {
            if (player.isEmptyLane) return;
            const current = totals.get(player.id) || { id: player.id, name: player.name, team: player.team, total: 0, heats: [] };
            const score = Number((group.points || {})[player.id] ?? 0);
            current.total += score;
            current.heats.push({ stage: stage.name, score });
            totals.set(player.id, current);
          });
        });
      });
      return Array.from(totals.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ko"));
    }

    function getPointLeadersWithTies(totals, rankLimit = 3) {
      if (!totals.length) return [];
      const cutoffIndex = Math.min(rankLimit, totals.length) - 1;
      const cutoffScore = totals[cutoffIndex]?.total ?? 0;
      return totals.filter(player => player.total >= cutoffScore);
    }

    function renderMobilePointLeaders(target) {
      if (!target || target.stageType !== "points" || !/^포인트\s*[0-9]+차전$/.test(String(target.stageName || "")) || !(target.pointLeaders || []).length) return "";
      return `
        <section class="final-box mobile-point-leaders-v144">
          <h2>포인트 TOP 3</h2>
          <div class="mobile-leader-list-v144">
            ${target.pointLeaders.map((player, index) => `
              <div class="mobile-leader-v144">
                <b>${index + 1}</b>
                <span class="mobile-leader-name-v144">${escapeHtml(player.name)}${player.team ? ` <em>${escapeHtml(player.team)}</em>` : ""}</span>
                <strong>${player.total}P</strong>
              </div>
            `).join("")}
          </div>
        </section>
      `;
    }

    function renderTvPointLeaders(target) {
      if (target.stageType !== "points" || !/^포인트\s*[0-9]+차전$/.test(String(target.stageName || "")) || !target.pointLeaders?.length) return "";
      return `
        <section class="tv-point-leaders">
          <div class="tv-point-leaders-title">포인트 TOP 3</div>
          <div class="tv-point-leaders-list">
            ${target.pointLeaders.map((player, index) => `
              <div class="tv-point-leader">
                <b>${index + 1}</b>
                <span>${escapeHtml(player.name)}${player.team ? ` / ${escapeHtml(player.team)}` : ""}</span>
                <strong>${player.total}P</strong>
              </div>
            `).join("")}
          </div>
        </section>
      `;
    }
    function renderTvSnapshot(payload, viewType = "tv") {
      tvState = payload;

      if (viewType === "mobile") {
        renderMobileSnapshot(payload);
        return;
      }

      document.body.classList.add("tv-mode");
      renderTvStage();
    }

    function renderMobileSnapshot(payload) {
      setUiSurfaceV149("mobile-live");
      resetMetricCacheV122(payload, true);
      document.body.classList.remove("tv-mode");
      const target = getBroadcastTarget(payload);

      app.innerHTML = `
        <div class="mobile-view">
          ${renderUnifiedPageHeaderV173({
            className: "mobile-live-titlebar-v173",
            kicker: "모바일 LIVE",
            title: payload.tournament?.name || "대회명 미입력",
            description: `${matchModeLabel(payload.settings?.matchMode)} · ${payload.settings?.laneCount || 3}레인 · ${payload.tournament?.venue || ""}`,
            stats: [
              { label: "현재", value: target?.title || "대기" },
              { label: "경기장", value: payload.tournament?.venue || "미입력" },
              { label: "라운드", value: `${(payload.qualifierRounds || []).length}개` }
            ]
          })}

          ${target ? `
            <section class="final-box mobile-current">
              <h2>현재 진행</h2>
              <p class="hint">${escapeHtml(target.title)}</p>
              <div class="groups" >
                ${target.groups.map(group => target.stageType === "points" ? renderReadOnlyPointGroup(group, { type: "points" }, target.pointTotalsMap) : renderReadOnlyGroup(group, target.stageType)).join("")}
              </div>
            </section>
            ${renderMobilePointLeaders(target)}
          ` : ""}

          <details class="mobile-history" open>
            <summary>경기 진행 히스토리</summary>
            ${renderMobileHistory(payload)}
          </details>
        </div>
      `;
    }

    function renderMobileHistory(payload) {
      const rounds = payload.qualifierRounds || [];
      // v349: rounds drawn ahead of time but not reached yet read "대기", not "진행중".
      const liveRoundIndexV349 = payload.broadcast?.mode === "final" || payload.finalRace ? Infinity : Math.max(0, Number(payload.broadcast?.roundIndex) || 0, Number(payload.activeRoundIndex) || 0);
      return `
        <div class="history-mobile-list">
          ${rounds.map((round, roundIndex) => round ? `
            <section class="history-round">
              <div class="history-round-head">
                <strong>${escapeHtml(round.title)}</strong>
                <span>${round.ggpFinalists?.length ? `확정 · ${round.ggpFinalists.map(player => escapeHtml(player.name)).join(", ")}` : isRoundNoFinalistV275(round) ? "진출자 없음" : round.finalist ? `확정 · ${escapeHtml(round.finalist.name)}` : !round.stages?.length ? "미진행" : roundIndex > liveRoundIndexV349 ? "대기" : "진행중"}</span>
              </div>
              ${(round.stages || []).filter(Boolean).map(stage => `
                <details class="history-stage">
                  <summary>${escapeHtml(stage.name)} · ${(stage.groups || []).filter(Boolean).length}개 조</summary>
                  <div class="history-stage-body">
                    ${(stage.groups || []).filter(Boolean).map(group => {
                      const selectedNames = (group.advanceIds || [])
                        .map(id => group.slots?.find(slot => slot && samePlayerIdV280(slot.id, id)))
                        .filter(Boolean)
                        .map(player => player.name);
                      return `
                        <div class="history-group-line">
                          <b>${escapeHtml(group.name)}</b>
                          <span>${stage.type === "points" ? "포인트전" : selectedNames.length ? `진출: ${escapeHtml(selectedNames.join(", "))}` : group.ggpResultConfirmed ? "진출자 없음" : "진출자 미선택"}</span>
                        </div>
                      `;
                    }).join("")}
                  </div>
                </details>
              `).join("") || `<div class="hint">아직 진행 전입니다.</div>`}
            </section>
          ` : "").join("")}
        </div>
      `;
    }

function getTvWindowGroups(target) {
      const groups = target?.groups || [];
      if (!groups.length) return { groups: [], mode: "empty", startIndex: 0, currentIndex: 0, pageCount: 1 };

      const pageSize = tvGroupsPerPage;
      const groupHasProgress = group => {
        if ((group.advanceIds || []).length > 0) return true;
        if (target?.stageType === "points") {
          return Object.values(group.points || {}).some(value => value !== "" && value != null && Number(value) >= 0);
        }
        return false;
      };
      const lastProgressIndex = groups.reduce((last, group, index) => groupHasProgress(group) ? index : last, -1);
      const pageCount = Math.max(1, Math.ceil(groups.length / pageSize));

      if (lastProgressIndex < 0) {
        tvPage = Math.max(0, Math.min(tvPage || 0, pageCount - 1));
        const startIndex = tvPage * pageSize;
        return {
          groups: groups.slice(startIndex, startIndex + pageSize),
          mode: "pending",
          startIndex,
          currentIndex: startIndex,
          pageCount
        };
      }

      // v348: a points group stays current until every racer in it has a score; one score used to jump to the next group.
      const pointGroupComplete = group => {
        const active = (group?.slots || []).filter(slot => slot && !slot.isEmptyLane);
        const points = group?.points || {};
        return active.every(slot => points[slot.id] !== "" && points[slot.id] != null && Number.isFinite(Number(points[slot.id])));
      };
      const lastStillOpen = target?.stageType === "points" && !pointGroupComplete(groups[lastProgressIndex]);
      const currentIndex = lastStillOpen ? lastProgressIndex : Math.min(lastProgressIndex + 1, groups.length - 1);
      let startIndex = lastProgressIndex;
      if (startIndex + pageSize > groups.length) startIndex = Math.max(0, groups.length - pageSize);
      return {
        groups: groups.slice(startIndex, startIndex + pageSize),
        mode: "focus",
        startIndex,
        currentIndex,
        pageCount
      };
    }

    function getTv90NameClass(name) {
      const text = String(name || "").trim();
      const length = Array.from(text).length;
      if (text.includes("..")) return "is-truncated";
      if (length <= 2) return "is-short";
      if (length <= 4) return "is-medium";
      return "is-truncated";
    }

    function liveResultLabel(group, playerId, type) {
      const rank = (group.advanceIds || []).findIndex(id => samePlayerIdV280(id, playerId)) + 1;
      if (!rank) return "";
      const pending = type?.startsWith("ggp") && group.ggpResultConfirmed !== true;
      if (type === "pendingFinal") return "우승 선택 중";
      if (["final", "ggpFinal", "crowFinal"].includes(type)) {
        if (pending) return "우승 선택 중";
        return group.advanceIds.length > 1 ? "공동 우승" : "우승";
      }
      if (type === "pointTieBreak") return `${rank}번째 선택`;
      if (type === "ggpRoundFinal") return `${pending ? "잠정 " : ""}${rank}위`;
      if (pending) return "진출 선택 중";
      return type === "crowSemi" || type === "ggpSemiFinal" ? "결승 진출" : "진출";
    }

    function tvOpponentHistory(player, group) {
      return getRecentHeadToHeadStats(player, group).filter(item => item.matches)
        .sort((a, b) => b.matches - a.matches).slice(0, 2);
    }

    function renderTv90Lane(player, group, stageType = "normal", pointTotalsMap = {}) {
      const lane = Number(player?.lane || 0) || "";
      if (!player || player.isEmptyLane) {
        return `
          <div class="tv90-lane is-empty">
            <div class="tv90-lane-meta"><div class="tv90-lane-main"><span class="tv90-lane-no">${escapeHtml(lane || "-")}</span><span class="tv90-lane-word">LANE</span></div></div>
            <div class="tv90-player"><div class="tv90-name is-long">빈 레인</div><div class="tv90-team">대기</div></div>
            <div class="tv90-h2h"><div class="tv90-h2h-title">최근전적</div><div class="tv90-h2h-row">-</div></div>
            <div class="tv90-result"></div>
          </div>`;
      }
      const selected = (group?.advanceIds || []).some(id => samePlayerIdV280(id, player.id));
      const rawScore = group.points?.[player.id];
      const heatScore = rawScore == null || rawScore === "" || !Number.isFinite(Number(rawScore)) ? null : Number(rawScore);
      const resultText = stageType === "points"
        ? (heatScore == null ? "미입력" : `${heatScore}P`)
        : liveResultLabel(group, player.id, stageType);
      const pointClass = stageType === "points" ? (heatScore == null ? "is-point-v143 is-unscored" : "is-point-v143") : "";
      const total = pointTotalsMap?.[player.id];
      const cumulative = stageType === "points" && total != null && (heatScore == null ? total !== 0 : Number(total) !== Number(heatScore))
        ? `<small>오늘 ${escapeHtml(total)}P</small>` : "";
      const rows = tvOpponentHistory(player, group).map(item => {
        const label = `${item.name} ${item.wins}승 ${item.losses}패`;
        return `<div class="tv90-h2h-row" title="${escapeAttr(label)}">${escapeHtml(label)}</div>`;
      }).join("") || `<div class="tv90-h2h-row">상대전적 없음</div>`;
      const displayName = String(player.name || "").trim();
      return `
        <div class="tv90-lane ${selected ? "is-selected" : ""}">
          <div class="tv90-lane-meta"><div class="tv90-lane-main"><span class="tv90-lane-no">${escapeHtml(lane)}</span><span class="tv90-lane-word">LANE</span></div>${(rate => rate && rate !== "-" ? `<div class="tv90-rate">오늘 ${escapeHtml(rate)}</div>` : "")(getDisplayLaneWinRate(lane, player))}</div>
          <div class="tv90-player"><div class="tv90-name ${getTv90NameClass(displayName)}" title="${escapeAttr(player.name || "")}">${escapeHtml(displayName || "-")}</div>${player.team ? `<div class="tv90-team" title="${escapeAttr(player.team)}">${escapeHtml(player.team)}</div>` : `<div class="tv90-team">팀명 없음</div>`}</div>
          <div class="tv90-h2h"><div class="tv90-h2h-title">최근전적</div>${rows}</div>
          <div class="tv90-result ${pointClass}">${escapeHtml(resultText)}${cumulative}</div>
        </div>`;
    }

function renderTvStage() {
      setUiSurfaceV149("tv-live");
      const entryShowV363 = activeEntryShowV363(tvState);
      if (entryShowV363) {
        document.body.classList.add("tv-mode");
        ensureEntryBoardStyleV363();
        app.innerHTML = renderEntryBoardV363(entryShowV363, "tv");
        fitEntryBoardV363();
        scheduleEntryShowRerenderV363(entryShowV363, () => renderTvStage());
        return;
      }
      resetMetricCacheV122(tvState, true);
      const target = getBroadcastTarget(tvState);
      document.body.classList.add("tv-mode");
      if (!target) {
        app.innerHTML = `
          <div class="tv-wrap tv90-screen">
            <header class="tv90-header">
              <div class="tv90-brand">
                <div class="tv90-kicker"><small>MINI4WD TOURNAMENT MAKER</small><span class="tv90-mode-pill">LIVE 대기</span></div>
                <h1 class="tv90-title">대진표 없음</h1>
                <div class="tv90-subtitle">현재 송출할 라운드가 없습니다.</div>
              </div>
              ${logoMarkup("tv90-logo")}
            </header>
            <section class="tv90-empty-screen"><div><h2>LIVE 대기중</h2><p>운영 화면에서 경기를 시작하면 자동으로 표시됩니다.</p></div></section>
            <footer class="tv90-foot"><span>MINI4WD TOURNAMENT MAKER</span><span>${escapeHtml(mini4wdBuildLabel())}</span></footer>
          </div>`;
        return;
      }
      const windowInfo = getTvWindowGroups(target);
      const currentGroups = [...(windowInfo.groups || [])];
      const laneCount = Number(target.laneCount || state?.settings?.groupSize || 3) || 3;
      const singleFinal = target.isFinal && target.groups.length === 1 && !["ggpSemiFinal", "crowSemi"].includes(target.stageType);
      while (!singleFinal && currentGroups.length < tvGroupsPerPage) {
        const nextNo = (windowInfo.startIndex || 0) + currentGroups.length + 1;
        currentGroups.push({ id: `tv-placeholder-${currentGroups.length}`, name: `대기 ${nextNo}조`, slots: [], advanceIds: [], isPlaceholder: true, laneCount });
      }
      const shownCount = Math.min((windowInfo.groups || []).length || 0, tvGroupsPerPage);
      const modeLabel = singleFinal ? "최종 결승" : windowInfo.mode === "pending"
        ? `진행 대기 · ${(windowInfo.startIndex || 0) + 1}-${(windowInfo.startIndex || 0) + Math.max(shownCount, 1)}조`
        : `진행 포커스 · ${(windowInfo.startIndex || 0) + 1}-${(windowInfo.startIndex || 0) + Math.max(shownCount, 1)}조`;
      const tvTournamentName = target.tournamentName || tvState?.tournament?.name || "";
      const title = tvTournamentName || target.title || "LIVE";
      const subtitle = tvTournamentName ? target.title : "LIVE 자동 송출";
      app.innerHTML = `
        <div class="tv-wrap tv90-screen" data-tv-lanes="${laneCount}">
          <header class="tv90-header">
            <div class="tv90-brand">
              <div class="tv90-kicker"><small>MINI4WD TOURNAMENT MAKER</small><span class="tv90-mode-pill">${escapeHtml(modeLabel)}</span></div>
              <h1 class="tv90-title" title="${escapeAttr(title)}">${escapeHtml(title)}</h1>
              <div class="tv90-subtitle" title="${escapeAttr(subtitle)}">${escapeHtml(subtitle)}</div>
            </div>
            ${logoMarkup("tv90-logo")}
          </header>
          ${singleFinal ? renderTvFinalBoard(currentGroups[0], target.stageType, laneCount) : `<main class="tv90-grid">
            ${currentGroups.map(group => renderTvGroup(group, target.stageType, target.pointTotalsMap, laneCount)).join("")}
          </main>`}
          ${renderTvPointLeaders(target)}
          <footer class="tv90-foot"><span>${escapeHtml(laneCount)} LANE · ${escapeHtml((target.groups || []).length)} GROUPS · LIVE 자동 송출</span><span>${escapeHtml(mini4wdBuildLabel())}</span></footer>
        </div>`;
    }


    function tvLaneSlots(group, laneCount) {
      const byLane = new Map((group.slots || []).filter(Boolean).map((player, index) => [Number(player.lane) || index + 1, player]));
      return Array.from({ length: laneCount }, (_, index) => {
        const lane = index + 1;
        return byLane.get(lane) || { id: "empty-" + group.id + "-" + lane, lane, isEmptyLane: true, name: "빈 레인" };
      });
    }

    function renderTvFinalBoard(group, type, laneCount) {
      const slots = tvLaneSlots(group, laneCount);
      const count = slots.filter(player => !player.isEmptyLane).length;
      const noWinner = type === "ggpFinal" && group.ggpResultConfirmed && !group.advanceIds?.length;
      return `<main class="tv-final-board" aria-label="최종 결승 대진">
        <div class="tv-final-heading"><h2>결승 대진</h2><span>${noWinner ? "우승자 없음" : count + "명 출전"}</span></div>
        <ol class="tv-final-lanes">${slots.map(player => {
          const label = liveResultLabel(group, player.id, type);
          const rate = player.isEmptyLane ? "" : getDisplayLaneWinRate(player.lane, player);
          const stats = player.isEmptyLane ? [] : tvOpponentHistory(player, group);
          return `<li class="tv-final-lane${label ? " has-result" : ""}${player.isEmptyLane ? " is-empty" : ""}">
            <span class="tv-final-number"><small>레인</small>${escapeHtml(player.lane)}</span>
            <div class="tv-final-player"><strong>${escapeHtml(player.isEmptyLane ? "빈 레인" : player.name)}</strong><span>${escapeHtml([player.team, !player.isEmptyLane && rate && rate !== "-" ? "레인 승률 " + rate : ""].filter(Boolean).join(" · "))}</span></div>
            <div class="tv-final-history" aria-label="최근 상대 전적">${stats.map(item => `<span>${escapeHtml(item.name)} · ${escapeHtml(item.wins)}승 ${escapeHtml(item.losses)}패</span>`).join("") || (player.isEmptyLane ? "" : "상대전적 없음")}</div>
            ${label ? `<strong class="tv-final-result">${escapeHtml(label)}</strong>` : ""}
          </li>`;
        }).join("")}</ol></main>`;
    }

    function renderTvGroup(group, stageType = "normal", pointTotalsMap = {}, laneCountOverride = null) {
      const laneCount = Number(laneCountOverride || group?.laneCount || state?.settings?.groupSize || 3) || 3;
      if (group?.isPlaceholder) {
        return `
          <article class="tv90-group tv90-placeholder" data-lanes="${laneCount}">
            <div class="tv90-group-head"><div class="tv90-group-title">${escapeHtml(group.name || "대기")}</div><span class="tv90-badge">대기</span></div>
            <div class="tv90-placeholder-body"><div>다음 경기 대기</div></div>
          </article>`;
      }
      const slots = tvLaneSlots(group, laneCount);
      const activeCount = slots.filter(slot => slot && !slot.isEmptyLane).length;
      return `
        <article class="tv90-group tv90-group-${escapeAttr(stageType || "stage")}" data-lanes="${laneCount}">
          <div class="tv90-group-head">
            <div class="tv90-group-title" title="${escapeAttr(group?.name || "")}">${escapeHtml(group?.name || "경기")}</div>
            <span class="tv90-badge">${activeCount}명 경기</span>
          </div>
          ${slots.map(player => renderTv90Lane(player, group, stageType, pointTotalsMap)).join("")}
        </article>`;
    }

function renderReadOnlyPointGroup(group, stage, pointTotalsMap) {
      const pointMap = group.points || {};
      const scoredValues = (group.slots || [])
        .filter(player => player && !player.isEmptyLane && Object.prototype.hasOwnProperty.call(pointMap, player.id))
        .map(player => Number(pointMap[player.id]))
        .filter(Number.isFinite);
      const topScore = scoredValues.length ? Math.max(...scoredValues) : null;
      const topScoreCount = topScore == null ? 0 : scoredValues.filter(score => score === topScore).length;
      return `
        <article class="group">
          <div class="group-title"><strong>${escapeHtml(group.name)}</strong><span class="badge">포인트전</span></div>
          ${(group.slots || []).filter(Boolean).map(player => {
            if (player.isEmptyLane) {
              return `
                <div class="slot empty-lane" style="cursor:default;">
                  <div class="slot-inner slot-inner-name-first">
                    ${renderPlayerCardMain(player, group)}
                  </div>
                </div>
              `;
            }
            const rawScore = pointMap[player.id];
            const hasHeatScore = Object.prototype.hasOwnProperty.call(pointMap, player.id) && rawScore !== "" && rawScore != null;
            const heatScore = hasHeatScore ? Number(rawScore) : null;
            const totalScore = Number(pointTotalsMap?.[player.id] ?? heatScore ?? 0);
            const hasValidHeatScore = Number.isFinite(heatScore);
            const isTopPoint = hasValidHeatScore && topScore != null && heatScore === topScore && topScoreCount === 1 && heatScore > 0;
            const totalText = pointTotalsMap && Number.isFinite(totalScore) && hasValidHeatScore && totalScore !== heatScore ? `<small>오늘 ${escapeHtml(totalScore)}P</small>` : "";
            const scoreBadge = hasValidHeatScore ? `<span class="mobile-point-result-v175 ${isTopPoint ? "is-top-v175" : ""}"><b>${escapeHtml(heatScore)}P</b>${isTopPoint ? "<em>1위</em>" : ""}${totalText}</span>` : "";
            return `
              <div class="slot ${isTopPoint ? "is-point-winner-v175" : ""}" style="cursor:default;">
                <div class="slot-inner slot-inner-name-first">
                  ${renderPlayerCardMain(player, group)}
                  ${scoreBadge}
                </div>
              </div>
            `;
          }).join("")}
        </article>
      `;
    }

    function renderReadOnlyGroup(group, stageType) {
      return `
        <article class="group">
          <div class="group-title"><strong>${escapeHtml(group.name)}</strong><span class="badge">${(group.slots || []).filter(slot => slot && !slot.isEmptyLane).length}명 경기</span></div>
          ${(group.slots || []).filter(Boolean).map(player => {
            if (player.isEmptyLane) {
              return `
                <div class="slot empty-lane" style="cursor:default;">
                  <div class="slot-inner slot-inner-name-first">
                    ${renderPlayerCardMain(player, group)}
                  </div>
                </div>
              `;
            }

            const selected = (group.advanceIds || []).some(id => samePlayerIdV280(id, player.id));
            return `
              <div class="slot ${selected ? "selected" : ""}" style="cursor:default;">
                <div class="slot-inner slot-inner-name-first">
                  ${renderPlayerCardMain(player, group)}
                  ${selected ? `<span class="mobile-advance-result-v175">${escapeHtml(liveResultLabel(group, player.id, stageType))}</span>` : ""}
                </div>
              </div>
            `;
          }).join("")}
        </article>
      `;
    }

    // 보안/안정성 공통 헬퍼
    // slugId: 사용자 입력 이름을 ID에 안전한 문자셋으로 살균 (인라인 핸들러 XSS 차단)
    function slugId(value) {
      return String(value ?? "")
        .replace(/[^0-9A-Za-z\uAC00-\uD7A3-]/g, "_")  // 영숫자/한글/하이픈만 허용
        .slice(0, 40) || "x";
    }
    // safeSetItem: localStorage 용량초과(QuotaExceededError) 시에도 앱이 멈추지 않도록 래핑
    function safeSetItem(key, val) {
      try {
        localStorage.setItem(key, val);
        return true;
      } catch (e) {
        try { console.warn("localStorage 저장 실패(용량 초과 가능):", e && e.name); } catch (_) {}
        return false;
      }
    }
    function persistCurrentState() {
      return safeSetItem(STORAGE_KEY, JSON.stringify(exportState()));
    }

    function escapeHtml(value) {
      return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }

    function escapeAttr(value) {
      return escapeHtml(value).replace(/`/g, "&#096;");
    }

    window.addEventListener("storage", (event) => {
      if (event.key !== STORAGE_KEY || !document.body.classList.contains("tv-mode")) return;
      try {
        tvState = JSON.parse(event.newValue);
        tvPage = 0;
        renderTvStage();
      } catch (error) {}
    });


    function openDbPage() {
      location.hash = "view=db";
      renderDbPage();
    }



function toggleRosterField(key, field) {
      const roster = loadRoster();
      let changedPlayer = null;
      const nextRoster = roster.map(player => {
        if (!rosterKeyMatches(player, key)) return player;
        changedPlayer = normalizeRosterPlayer({ ...player, [field]: !player[field] });
        return changedPlayer;
      });
      if (!changedPlayer) return;
      saveRoster(nextRoster);
      if (isAdminUser()) persistAdminRosterPlayer(changedPlayer);
      renderDbPage();
    }

    function deleteRosterPlayer(key) {
      const roster = loadRoster();
      const target = getRosterPlayerByKey(key, roster);
      if (!target) return alert("삭제할 선수를 찾지 못했습니다.");
      const noText = playerNoOfV329(target) ? `#${playerNoOfV329(target)} ` : "";
      const label = `${target.venueName || target.venueId || "경기장"} · ${noText}${target.nickname || target.realName || target.name || "선수"}`;
      if (!confirm(`${label} 선수를 명부에서 삭제할까요?\n지난 대회 기록과 점수는 그대로 남고, 이 번호는 다시 쓰지 않습니다.`)) return;
      const nextRoster = roster.filter(player => !rosterKeyMatches(player, key));
      dbSelectedIds.delete(rosterRecordKey(target));
      if (!String(key || "").includes("::")) dbSelectedIds.delete(String(key));
      saveRoster(nextRoster);
      if (isAdminUser()) removeAdminRosterPlayer(target);
      renderDbPage();
    }
    function deleteSelectedRosterPlayersV329() {
      const roster = loadRoster();
      const visible = new Set(getDbFilteredRoster(roster).map(rosterRecordKey));
      const targets = roster.filter(player => visible.has(rosterRecordKey(player)) && dbSelectedIds.has(rosterRecordKey(player)));
      if (!targets.length) return alert("삭제할 선수를 먼저 체크하세요.");
      const names = targets.slice(0, 5).map(player => `${playerNoOfV329(player) ? `#${playerNoOfV329(player)} ` : ""}${player.nickname || player.realName || "선수"}`).join(", ");
      if (!confirm(`선택한 ${targets.length}명을 명부에서 삭제할까요?\n${names}${targets.length > 5 ? " 외" : ""}\n지난 대회 기록과 점수는 그대로 남습니다.`)) return;
      const doomed = new Set(targets.map(rosterRecordKey));
      targets.forEach(player => dbSelectedIds.delete(rosterRecordKey(player)));
      saveRoster(roster.filter(player => !doomed.has(rosterRecordKey(player))));
      if (isAdminUser()) targets.forEach(removeAdminRosterPlayer);
      renderDbPage();
    }

function toggleDbSelected(key, checked) {
      if (checked) dbSelectedIds.add(key);
      else dbSelectedIds.delete(key);
      updateSelectedPreview();
    }
function selectFavoritePlayers() {
      dbSelectedIds = new Set(loadRoster().filter(player => player.favorite && player.active).map(rosterRecordKey));
      renderDbPage();
    }

    function selectRecentPlayers() {
      let ids = [];
      try {
        ids = JSON.parse(localStorage.getItem(RECENT_PARTICIPANTS_KEY) || "[]");
      } catch (error) {
        ids = [];
      }
      const roster = loadRoster();
      dbSelectedIds = new Set(ids.map(id => {
        const found = roster.find(player => rosterRecordKey(player) === id || player.id === id);
        return found ? rosterRecordKey(found) : id;
      }));
      renderDbPage();
    }

    function clearSelectedPlayers() {
      dbSelectedIds = new Set();
      renderDbPage();
    }




    function replaceFilterResults(fragment, selectors) {
      for (const selector of selectors) {
        app.querySelector(selector).replaceWith(fragment.querySelector(selector));
      }
    }

    function setDbSearch(value) {
      dbSearchText = value;
      renderDbPage("filter");
    }

    function setDbTeamFilter(value) {
      dbTeamFilter = value;
      renderDbPage("filter");
    }

    function setDbStatusFilter(value) {
      dbStatusFilter = value;
      renderDbPage("filter");
    }

    function setDbSort(field) {
      if (dbSortField === field) {
        dbSortDir = dbSortDir === "asc" ? "desc" : "asc";
      } else {
        dbSortField = field;
        dbSortDir = field === "createdAt" ? "desc" : "asc";
      }
      safeSetItem("mini4wdDbSortField", dbSortField);
      safeSetItem("mini4wdDbSortDir", dbSortDir);
      renderDbPage("filter");
    }

    function rosterSortValue(player, field) {
      if (field === "favorite") return player.favorite ? 1 : 0;
      if (field === "active") return player.active ? 1 : 0;
      if (field === "venue") return String(player.venueName || player.venueId || "").toLowerCase();
      if (field === "no") return playerNoOfV329(player) || Number.MAX_SAFE_INTEGER;
      return String(player[field] || "").toLowerCase();
    }

    function getDbFilteredRoster(roster = loadRoster()) {
      const search = dbSearchText.trim().toLowerCase();
      const searchNo = (search.match(/^#?\s*(\d{1,4})$/) || [])[1];
      const filtered = roster.filter(player => {
        const matchesSearch = !search || (searchNo && playerNoOfV329(player) === Number(searchNo)) || [player.realName, player.contact, player.name, player.team, player.nickname, player.memo, player.venueName, player.venueId].some(value => String(value || "").toLowerCase().includes(search));
        const matchesTeam = dbTeamFilter === "전체" || (player.team || "") === dbTeamFilter;
        const matchesStatus = dbStatusFilter === "전체"
          || (dbStatusFilter === "활성" && player.active)
          || (dbStatusFilter === "비활성" && !player.active)
          || (dbStatusFilter === "즐겨찾기" && player.favorite)
          || (dbStatusFilter === "연락처 있음" && contactStatusOf(player) === "verified")
          || (dbStatusFilter === "연락처 없음" && contactStatusOf(player) === "missing");
        return matchesSearch && matchesTeam && matchesStatus;
      });
      const dir = dbSortDir === "desc" ? -1 : 1;
      return filtered.sort((a, b) => {
        const av = rosterSortValue(a, dbSortField);
        const bv = rosterSortValue(b, dbSortField);
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
        return String(a.nickname || a.realName || "").localeCompare(String(b.nickname || b.realName || ""), "ko");
      });
    }

    function selectVisiblePlayers() {
      getDbFilteredRoster().forEach(player => { if (player.active) dbSelectedIds.add(rosterRecordKey(player)); });
      renderDbPage();
    }

    function deselectVisiblePlayers() {
      getDbFilteredRoster().forEach(player => dbSelectedIds.delete(rosterRecordKey(player)));
      renderDbPage();
    }

    function selectAllActivePlayers() {
      dbSelectedIds = new Set(loadRoster().filter(player => player.active).map(rosterRecordKey));
      renderDbPage();
    }

    function toggleVisibleSelectAll(checked) {
      if (checked) selectVisiblePlayers();
      else deselectVisiblePlayers();
    }

    function dbSortButton(field, label) {
      const active = dbSortField === field;
      const mark = active ? (dbSortDir === "asc" ? " ▲" : " ▼") : "";
      return `<button class="${active ? "primary" : "ghost"}" onclick="setDbSort('${field}')">${label}${mark}</button>`;
    }

    function toCsv(rows) {
      return rows.map(row => row.map(value => {
        const text = String(value ?? "");
        return `"${text.replace(/"/g, '""')}"`;
      }).join(",")).join("\n");
    }

    function downloadTextFile(filename, text) {
      const blob = new Blob(["\ufeff" + text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }

function getTournamentMeta() {
      ensureStateDefaults();
      return {
        경기일시: state.tournament.startedAtDisplay || "",
        대회명: state.tournament.name || "",
        경기장: state.tournament.venue || "",
        클래스: normalizeRaceClassName(state.tournament.raceClass),
        경기방식: matchModeLabel(),
        레인수: `${state.settings.laneCount}레인`,
        대회상태: statusLabel(),
        종료일시: state.tournament.endedAtDisplay || ""
      };
    }

function exportTournamentJson() {
      ensureTournamentStarted();
      const payload = {
        meta: getTournamentMeta(),
        state: exportState(),
        rows: getStageResultRows()
      };
      downloadTextFile(`tournament_record_${Date.now()}.json`, JSON.stringify(payload, null, 2));
    }
function openPrintView() {
      saveLiveState();
      window.open(`${location.origin}${location.pathname}#view=print`, "_blank", "noopener,noreferrer");
    }

    function exportPrintExcel() {
      let payload = null;
      try {
        payload = JSON.parse(localStorage.getItem(STORAGE_KEY) || "");
      } catch (error) {
        payload = exportState();
      }
      if (!payload) payload = exportState();

      const printable = getCurrentStageForPrint(payload);
      if (!printable || !printable.groups?.length) {
        alert("엑셀로 저장할 출력용 대진표가 없습니다.");
        return;
      }

      const meta = payload.tournament || {};
      const settings = payload.settings || {};
      const rows = [
        ["대회명", meta.name || ""],
        ["경기장", meta.venue || ""],
        ["클래스", normalizeRaceClassName(meta.raceClass)],
        ["경기일시", meta.startedAtDisplay || ""],
        ["경기방식", matchModeLabel(settings.matchMode)],
        ["레인수", `${settings.laneCount || 3}레인`],
        ["단계", printable.title || ""],
        [],
        ["조", "레인", "선수명"]
      ];

      printable.groups.forEach(group => {
        group.slots.forEach(slot => {
          rows.push([group.name, `${slot.lane}LANE`, slot.isEmptyLane ? "빈 레인" : slot.name]);
        });
      });

      const filename = `print_bracket_${Date.now()}.xlsx`;

      if (window.XLSX) {
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws["!cols"] = [{ wch: 12 }, { wch: 12 }, { wch: 28 }];
        XLSX.utils.book_append_sheet(wb, ws, "출력용대진표");
        XLSX.writeFile(wb, filename);
      } else {
        downloadTextFile(filename.replace(".xlsx", ".csv"), toCsv(rows));
      }
    }

    function renderPrintView() {
      setUiSurfaceV149("print");
      document.body.classList.remove("tv-mode");
      document.body.classList.remove("operator-light-page-v95");
      let payload = null;
      try {
        payload = JSON.parse(localStorage.getItem(STORAGE_KEY) || "");
      } catch (error) {
        payload = exportState();
      }
      if (!payload) payload = exportState();

      const printable = getCurrentStageForPrint(payload);
      const meta = payload.tournament || {};
      const settings = payload.settings || {};
      const groups = printable?.groups || [];
      const actualCount = groups.reduce((sum, group) => sum + group.slots.filter(slot => !slot.isEmptyLane).length, 0);
      const densityClass = groups.length >= 36 ? "print-ultra" : groups.length >= 24 ? "print-compact" : groups.length >= 12 ? "print-medium" : "print-wide";

      app.innerHTML = `
        <div class="print-page ${densityClass}">
          <div class="print-controls">
            <button onclick="window.print()">인쇄</button>
            <button onclick="exportPrintExcel()">엑셀 다운로드</button>
            <button onclick="location.hash=''; bootV33()">운영 화면</button>
          </div>

          <header class="print-header">
            <div>
              <h1>${escapeHtml(meta.name || "대회명 미입력")}</h1>
              <p>${escapeHtml(meta.venue || "경기장 미입력")} · ${escapeHtml(normalizeRaceClassName(meta.raceClass))} · ${escapeHtml(meta.startedAtDisplay || "")} · ${escapeHtml(matchModeLabel(settings.matchMode))} · ${settings.laneCount || 3}레인</p>
            </div>
            <strong>${escapeHtml(printable?.title || "출력할 대진 없음")}</strong>
          </header>

          <div class="print-summary">
            참가 ${actualCount}명 · ${groups.length}개 조 · 팀명 미표기 · 빈 레인 표시
          </div>

          <main class="print-grid">
            ${groups.map(group => `
              <section class="print-group">
                <h2>${escapeHtml(group.name)}</h2>
                <table>
                  <tbody>
                    ${group.slots.map(slot => `
                      <tr class="${slot.isEmptyLane ? "print-empty" : ""}">
                        <td>${slot.lane}LANE</td>
                        <td>${escapeHtml(slot.isEmptyLane ? "빈 레인" : slot.name)}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </section>
            `).join("")}
          </main>
        </div>
      `;
    }
function parseBooleanCell(value, defaultValue = false) {
      if (value === undefined || value === null || value === "") return defaultValue;
      const text = String(value).trim().toLowerCase();
      return ["true", "y", "yes", "1", "활성", "사용", "예"].includes(text);
    }
    /* v33 login, venue roster, dashboard */
    const ADMIN_EMAILS = ["j66348572@gmail.com"];
    const USER_PROFILE_PATH = "userProfiles";
    const RESULT_LOGS_PATH = "privateResultLogs";
    const PUBLIC_LIVE_PATH = "publicLive";
    const PUBLIC_HISTORY_PATH = "publicHistory";
    const PUBLIC_VENUES_PATH = "publicVenues";
    const PUBLIC_VENUE_DIRECTORY_PATH = "publicVenueDirectory";
    const LIVE_LOBBY_SLOT_COUNT = 20;
    const LIVE_STALE_MS = 3 * 60 * 60 * 1000;
    const OPERATION_LOCK_PATH = "operationLocks";
    const ACTION_LOG_PATH = "actionLogs";
    const ACTION_LOG_MAX_PER_TOURNAMENT = 120;
    const ACTION_LOG_PRUNE_DEBOUNCE_MS = 45000;
    const PUBLIC_HISTORY_RECENT_LIMIT = 160;
    const DASHBOARD_PUBLIC_HISTORY_LIMIT = 300;
    const PUBLIC_LIVE_RECENT_LIMIT = 60;
    const LOCAL_SNAPSHOT_KEY = "mini4wdSnapshotsV44";
    const LOCAL_SNAPSHOT_MAX_ENTRIES_V278 = 12;
    const LOCAL_SNAPSHOT_MAX_CHARS_V278 = 2000000;
    const OPERATOR_UNDO_STORAGE_KEY_V266 = "mini4wdOperatorUndoV266";
    const LOCAL_RESULT_LOGS_KEY = "mini4wdResultLogsV33";
    const DB_VENUE_KEY = "mini4wdDbVenueId";
    const OPERATOR_SESSION_STORAGE_KEY_V178 = "mini4wdOperatorSessionIdV178";
    const OPERATOR_SESSION_RESUME_STORAGE_KEY_V278 = "mini4wdOperatorResumeSessionIdV278";
    const OPERATOR_SESSION_HEARTBEAT_MS_V178 = 10000;
    const OPERATION_LEASE_MS_V178 = 45000;
    const OPERATOR_SESSION_STALE_MS_V288 = 25000;
    const ACTIVE_REGISTRY_START_GRACE_MS_V278 = 30000;
    let firebaseAuth = null;
    let firebaseAuthReadyPromise = null;
    let currentAuthUser = null;
    let currentUserProfile = null;
    let dbVenueIdDraft = localStorage.getItem(DB_VENUE_KEY) || "";
    let dbCloudLoadedVenueId = "";
    let dashboardFilter = { from: "", to: "", venue: "전체", raceClass: "전체", keyword: "" };
    let dashboardResultsLimitV345 = 10;
    let dashboardResultsKindV345 = "trophy";
    const actionLogPruneTimers = new Map();
    const CLASS_OPTIONS = ["오픈", "스톡", "어드&비맥스", "기타 클래스"];

    function normalizeRaceClassName(value) {
      const text = String(value || "").trim();
      if (!text) return "오픈";
      if (text === "어드벤스드" || text === "어드밴스드" || text === "어드&비맥스") return "어드&비맥스";
      if (text === "기타") return "기타 클래스";
      return text;
    }

    function normalizeKey(text) {
      const raw = String(text || "").trim().toLowerCase();
      const normalized = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
      return normalized
        .replace(/[^a-z0-9가-힣]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "") || "default";
    }

    function normalizeOptionalKeyV278(text) {
      const raw = String(text || "").trim();
      return raw ? normalizeKey(raw) : "";
    }

    function normalizePhone(contact) {
      return String(contact || "").replace(/\D/g, "");
    }

    function playerIdentityKey(realName, contact, nickname = "", team = "") {
      const phone = normalizePhone(contact);
      if (phone) return `phone-${phone}`;
      return normalizeKey(`missing-${realName || ""}-${nickname || ""}-${team || ""}`);
    }

    function rosterIdentityId(realName, contact, nickname = "", team = "") {
      const phone = normalizePhone(contact);
      if (phone) return `player-phone-${phone}`;
      return `player-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    function contactStatusOf(player = {}) {
      return normalizePhone(player.contact) ? "verified" : "missing";
    }

    function contactStatusLabel(status) {
      return status === "verified" ? "연락처 있음" : "연락처 미등록";
    }

    function isPossibleRosterDuplicate(a = {}, b = {}) {
      const aPhone = normalizePhone(a.contact);
      const bPhone = normalizePhone(b.contact);
      if (aPhone && bPhone && aPhone === bPhone) return true;
      const aNick = normalizeKey(a.nickname || a.name || "");
      const bNick = normalizeKey(b.nickname || b.name || "");
      const aTeam = normalizeKey(a.team || "");
      const bTeam = normalizeKey(b.team || "");
      const aReal = normalizeKey(a.realName || "");
      const bReal = normalizeKey(b.realName || "");
      return Boolean(aNick && aNick !== "default" && aNick === bNick && ((aTeam !== "default" && aTeam === bTeam) || (aReal !== "default" && aReal === bReal)));
    }

    function profileFromAdminEmail(user) {
      return user && ADMIN_EMAILS.includes(String(user.email || "").toLowerCase())
        ? { uid: user.uid, email: user.email, role: "admin", venueId: "all", venueName: "전체", approved: true }
        : null;
    }

    function isPublicViewerRoute() {
      try {
        const params = getHashParams();
        const view = params.get("view") || "";
        if (view === "tv-live" || view === "mobile-live" || view === "live") return true;
        if (view === "overlay") return true;
        if (view === "season") return true;
        if (view === "live-list" || view === "live-lobby" || view === "lobby") return true;
        if ((view === "tv" || view === "mobile") && params.has("data")) return true;
      } catch (error) {
        return false;
      }
      return false;
    }

    function initAuthState() {
      if (firebaseAuthReadyPromise) return firebaseAuthReadyPromise;
      initFirebase();
      firebaseAuthReadyPromise = new Promise(resolve => {
        if (!window.firebase || !firebase.auth) {
          currentAuthUser = null;
          currentUserProfile = null;
          resolve(false);
          return;
        }
        firebaseAuth = firebase.auth();
        let initialResolved = false;
        firebaseAuth.onAuthStateChanged(async user => {
          currentAuthUser = user;
          currentUserProfile = user ? await loadUserProfile(user) : null;
          if (!initialResolved) {
            initialResolved = true;
            resolve(true);
          } else {
            applyResponsiveUxModeV83();
            if (!document.body.classList.contains("tv-mode") && !isPublicViewerRoute()) setTimeout(() => bootV33().catch(console.warn), 0);
          }
        });
      });
      return firebaseAuthReadyPromise;
    }

    async function loadUserProfile(user) {
      const adminProfile = profileFromAdminEmail(user);
      const db = initFirebase();
      if (!db) return adminProfile || { uid: user.uid, email: user.email, role: "pending", venueId: "", venueName: "", approved: false };
      try {
        const snap = await db.ref(`${USER_PROFILE_PATH}/${user.uid}`).get();
        const stored = snap.val();
        if (adminProfile) {
          await db.ref(`${USER_PROFILE_PATH}/${user.uid}`).update({ ...adminProfile, lastLoginAt: new Date().toISOString() }).catch(() => {});
          return { ...(stored || {}), ...adminProfile };
        }
        if (stored) {
          await db.ref(`${USER_PROFILE_PATH}/${user.uid}`).update({ email: user.email, lastLoginAt: new Date().toISOString() }).catch(() => {});
          return { uid: user.uid, email: user.email, role: stored.role || "pending", venueId: stored.venueId || "", venueName: stored.venueName || "", approved: stored.approved === true, ...stored };
        }
        const pending = { uid: user.uid, email: user.email, role: "pending", venueId: "", venueName: "", approved: false, requestedAt: new Date().toISOString() };
        await db.ref(`${USER_PROFILE_PATH}/${user.uid}`).set(pending).catch(() => {});
        return pending;
      } catch (error) {
        return adminProfile || { uid: user.uid, email: user.email, role: "pending", venueId: "", venueName: "", approved: false };
      }
    }

    function profilePermissionFlags(profile = currentUserProfile || {}) {
      const role = profile?.role || "pending";
      const approved = profile?.approved === true;
      const permissions = profile?.permissions || {};
      const admin = role === "admin" && approved;
      const suspended = role === "suspended";
      const operate = admin ? true : role === "venue" && approved ? permissions.operate !== false : false;
      const dashboard = admin ? true : role === "venue" && approved ? permissions.dashboard !== false : false;
      return { role, approved, suspended, admin, operate, dashboard };
    }

    function isAdminUser() {
      const flags = profilePermissionFlags(currentUserProfile);
      return Boolean(currentAuthUser && (ADMIN_EMAILS.includes(String(currentAuthUser.email || "").toLowerCase()) || flags.admin));
    }

    function isVenueUser() {
      const flags = profilePermissionFlags(currentUserProfile);
      return Boolean(currentAuthUser && flags.role === "venue" && flags.approved);
    }

    function canOperate() {
      const flags = profilePermissionFlags(currentUserProfile);
      return isAdminUser() || flags.operate === true;
    }

    function canViewDashboard() {
      const flags = profilePermissionFlags(currentUserProfile);
      return isAdminUser() || flags.dashboard === true;
    }

    function currentVenueName() {
      if (isVenueUser()) return currentUserProfile.venueName || currentUserProfile.venueId || "경기장";
      return state?.tournament?.venue || dbVenueIdDraft || "GEEKS";
    }

    function currentVenueId() {
      if (isVenueUser()) return currentUserProfile.venueId || normalizeKey(currentUserProfile.venueName || currentUserProfile.email);
      const rawPinnedVenueId = String(state?.tournament?.venueId || "").trim();
      const pinnedVenueId = normalizeOptionalKeyV278(rawPinnedVenueId);
      const status = String(state?.tournament?.status || "draft");
      if (pinnedVenueId && ["running", "finished", "archived"].includes(status)) return pinnedVenueId;
      return normalizeKey(dbVenueIdDraft || rawPinnedVenueId || state?.tournament?.venue || "GEEKS");
    }

    /* v326: after login the first screen is a menu (big 대회 열기 / 이어서 하기 + tiles). Picking anything marks
       the menu as seen for this browser tab, so reloads go straight back to the operator screen. The operator
       header's ☰ 메뉴 button returns here. */
    const HOME_MENU_SEEN_KEY_V326 = "mini4wdHomeSeenV326";

    function homeMenuSeenV326() {
      try { return sessionStorage.getItem(HOME_MENU_SEEN_KEY_V326) === "1"; } catch (error) { return true; }
    }

    function markHomeMenuSeenV326() {
      try { sessionStorage.setItem(HOME_MENU_SEEN_KEY_V326, "1"); } catch (error) {}
    }

    function openHomeMenuV326() {
      if (location.hash === "#view=home") { renderHomeMenuV326(); return; }
      location.hash = "view=home";
    }

    function homeMenuGoV326(where) {
      markHomeMenuSeenV326();
      if (where === "db") return openDbPage();
      if (where === "members") return openMembersPageV382();
      if (where === "dashboard") return openDashboardPage();
      if (where === "live") return openLiveLobbyPage();
      if (where === "admin") return openAdminPage();
      const target = { setup: "operatorSetupAreaV214", sensor: "operatorOpsAreaV183" }[where] || "operatorCurrentRoundV147";
      operatorMobileSectionV323 = OPERATOR_SECTION_BY_TARGET_V323[target] || "match";
      operatorLastStatusV323 = String(state.tournament?.status || "draft");
      const show = () => {
        renderOperator();
        requestAnimationFrame(() => {
          if (where === "sensor") { document.querySelector(".timing-settings-v312")?.scrollIntoView({ block: "start" }); return; }
          if (where === "setup" && !isOperatorSectionTabsV323()) { document.getElementById(target)?.scrollIntoView({ block: "start" }); return; }
          window.scrollTo({ top: 0, behavior: "auto" });
        });
      };
      // Clear #view=home without a hashchange, so the route refresh does not render a second time.
      if (location.hash && location.hash !== "#") {
        try { history.replaceState(null, "", location.pathname + location.search); } catch (error) { location.hash = ""; return; }
      }
      show();
    }

    function renderHomeMenuV326() {
      setUiSurfaceV149("home");
      document.body.classList.remove("tv-mode");
      ensureStateDefaults();
      const status = String(state.tournament?.status || "draft");
      const running = status === "running";
      const players = (() => { try { return parseParticipants().length; } catch (error) { return 0; } })();
      const round = state.qualifierRounds?.[activeRoundIndex];
      const venue = currentVenueName();
      const big = running
        ? `<button type="button" class="home-big-v326 is-running" onclick="homeMenuGoV326('operator')"><span class="home-ic-v326">▶</span><span class="home-big-text-v326"><b>이어서 하기</b><small>${escapeHtml([state.tournament?.name || "진행 중 대회", round?.title ? `${round.title} 진행 중` : "진행 중", `${players}명`].join(" · "))}</small></span><span class="home-arrow-v326">›</span></button>`
        : `<button type="button" class="home-big-v326" onclick="homeMenuGoV326('operator')"><span class="home-ic-v326">🏁</span><span class="home-big-text-v326"><b>대회 열기</b><small>대회명 · 참가자 · 방식 → 시작</small></span><span class="home-arrow-v326">›</span></button>`;
      const tiles = [
        { where: "members", ic: "👥", title: "회원관리", sub: "등록 · 검색 · 검차 참가" },
        canViewDashboard() ? { where: "dashboard", ic: "📋", title: "기록", sub: "지난 대회 결과" } : null,
        { where: "live", ic: "📺", title: "라이브", sub: "TV · 방송 화면" },
        { where: "sensor", ic: "⏱️", title: "랩 센서", sub: "센서 연결 · 설정" },
        { where: "setup", ic: "⚙️", title: "설정", sub: "레인 수 · 경기장" },
        isAdminUser() ? { where: "admin", ic: "🛠️", title: "관리", sub: "계정 · 권한" } : null
      ].filter(Boolean).map(tile => `<button type="button" class="home-tile-v326" onclick="homeMenuGoV326('${tile.where}')"><span class="home-ic-v326">${tile.ic}</span><b>${escapeHtml(tile.title)}</b><small>${escapeHtml(tile.sub)}</small></button>`).join("");
      app.innerHTML = `<div class="wrap home-shell-v326">
        <header class="home-head-v326"><b>MINI4WD TOURNAMENT MAKER</b>${venue ? `<span>${escapeHtml(venue)}</span>` : ""}</header>
        <h1 class="home-title-v326">무엇을 할까요?<small>눌러서 들어가세요</small></h1>
        ${big}
        <div class="home-grid-v326">${tiles}</div>
        <div class="home-foot-v326"><span>${escapeHtml(currentAuthUser?.email || "")}</span><button type="button" class="ghost" onclick="logoutUser()">로그아웃</button></div>
      </div>`;
    }

    function goHome() {
      location.hash = "";
      bootV33();
    }

    /* v48 9강 + mobile live link fix overrides */
























/* boot deferred to v49 final call */

    function goBack() {
      if (history.length > 1) history.back();
      else goHome();
    }

    function renderPageNav() {
      return `<nav class="page-nav ui-actionbar-v211 ui-commandbar-v212 page-commandbar-v212" aria-label="페이지 이동">
        ${renderUiActionGroupV211("", [
          { label: "뒤로가기", onClick: "goBack()" },
          { label: "홈", onClick: "goHome()" }
        ], "page-nav-group-v212")}
      </nav>`;
    }

    /* v353: 기록·시즌 화면 맨 위 메뉴를 한 줄(뒤로 · 홈 · 시즌 랭킹/대회 기록 · 관리자)로 줄였다. "전체 경기장"(경기장 칸과 같음)과
       "새로고침"(브라우저 새로고침과 같음)은 뺐고, 계정과 로그아웃은 화면 맨 아래(renderDashboardAccountFootV353)로 옮겼다. */
    function accountBadge(context = "dashboard") {
      if (!currentAuthUser) return "";
      ensureDashboardMenuStyleV353();
      const btn = (icon, label, onClick, tone = "") => `<button type="button" class="ghost ${tone}" onclick="${escapeAttr(onClick)}"><span class="dn-ic-v353" aria-hidden="true">${icon}</span>${escapeHtml(label)}</button>`;
      const buttons = [
        btn("←", "뒤로", "goBack()"),
        btn("🏠", "홈", "goHome()"),
        context === "season" ? btn("📋", "대회 기록", "openDashboardPage()", "dn-gold-v353") : btn("🏅", "시즌 랭킹", "openSeasonPage()", "dn-gold-v353"),
        isAdminUser() ? btn("⚙", "관리자", "openAdminPage()", "dn-red-v353") : ""
      ].join("");
      return `<nav class="account-strip dashboard-account-strip-v207 dashboard-nav-v353" aria-label="기록 화면 이동">
        <div class="dashboard-account-buttons-v207 dashboard-nav-row-v353"><div class="ui-action-group-v211 dashboard-nav-group-v353">${buttons}</div></div>
      </nav>`;
    }

    function renderDashboardAccountFootV353() {
      if (!currentAuthUser) return "";
      const flags = profilePermissionFlags(currentUserProfile);
      const role = isAdminUser() ? "관리자" : flags.approved ? "경기장" : flags.suspended ? "사용 중지" : "승인 대기";
      const venue = isVenueUser() ? currentVenueName() : "";
      const accountText = `${role}${venue ? ` · ${venue}` : ""} · ${currentAuthUser.email || ""}`;
      return `<div class="dashboard-account-foot-v353"><span class="pill dashboard-account-pill-v207">${escapeHtml(accountText)}</span><button type="button" class="ghost dashboard-logout-v207" onclick="logoutUser()">로그아웃</button></div>`;
    }

    function ensureDashboardMenuStyleV353() {
      if (document.getElementById("dashboard-menu-style-v353")) return;
      const style = document.createElement("style");
      style.id = "dashboard-menu-style-v353";
      style.textContent = [
        "#app .dashboard-nav-v353{display:block!important;position:relative!important;overflow:hidden!important;padding:8px 8px 14px!important;margin:12px 0!important;border:0!important;border-radius:18px!important;background:linear-gradient(135deg,#13204a 0%,#1b2f6e 100%)!important;box-shadow:0 6px 16px rgba(19,32,74,.25)!important}",
        "#app .dashboard-nav-v353::after{content:'';position:absolute;left:0;right:0;bottom:0;height:6px;background:repeating-conic-gradient(#111 0 25%,#fff 0 50%) 0 0/12px 12px}",
        "#app .dashboard-nav-v353 .dashboard-nav-row-v353,#app .dashboard-nav-v353 .dashboard-nav-group-v353{display:flex!important;flex-wrap:nowrap!important;gap:6px!important;width:100%!important;margin:0!important;padding:0!important;border:0!important;background:none!important;box-shadow:none!important}",
        "#app .dashboard-nav-v353 button{flex:1 1 0!important;width:auto!important;min-width:0!important;min-height:46px!important;padding:0 6px!important;border-radius:12px!important;border:1px solid rgba(255,255,255,.18)!important;background:rgba(255,255,255,.1)!important;color:#fff!important;font-weight:900!important;font-size:14px!important;white-space:nowrap!important;box-shadow:none!important;display:flex!important;align-items:center!important;justify-content:center!important;gap:0!important;overflow:hidden!important}",
        "#app .dashboard-nav-v353 button.dn-gold-v353{background:#ffd400!important;border-color:#ffd400!important;color:#13204a!important}",
        "#app .dashboard-nav-v353 button.dn-red-v353{background:#e60023!important;border-color:#e60023!important;color:#fff!important}",
        "#app .dashboard-nav-v353 button:active{transform:translateY(1px)}",
        "#app .dashboard-nav-v353 .dn-ic-v353{margin:0 3px 0 0!important;padding:0!important;width:auto!important;min-width:0!important;flex:none!important;background:none!important;border:0!important}",
        "@media (max-width:380px){#app .dashboard-nav-v353 button{font-size:14px!important;padding:0 2px!important}#app .dashboard-nav-v353 .dn-ic-v353{display:none!important}}",
        "#app .dashboard-titlebar-v132 .unified-header-meta-v173{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important}",
        "#app .dashboard-titlebar-v132 .unified-header-stat-v173{min-width:0!important;min-height:0!important;padding:6px 10px!important}",
        "#app .dashboard-filter-v353{display:flex!important;flex-direction:column!important;gap:10px!important}",
        "#app .dashboard-filter-v353 > *{width:100%!important;max-width:none!important;margin:0!important;grid-column:auto!important}",
        "#app .dashboard-period-v353{display:flex!important;flex-wrap:nowrap!important;gap:6px!important}",
        "#app .dashboard-period-v353 button{flex:1 1 0!important;width:auto!important;min-width:0!important;min-height:44px!important;padding:0 6px!important;border-radius:999px!important;border:1px solid #cfd6e4!important;background:#fff!important;color:#1d2433!important;font-weight:800!important;white-space:nowrap!important}",
        "#app .dashboard-period-v353 button.is-on{background:#e60023!important;border-color:#e60023!important;color:#fff!important}",
        "#app .dashboard-pair-v353{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important}",
        "#app .dashboard-pair-v353 > div{min-width:0!important;width:auto!important;margin:0!important}",
        "#app .dashboard-pair-v353 .mini-input{width:100%!important;min-width:0!important}",
        "#app .dashboard-empty-v353{grid-column:1/-1!important;text-align:center!important;padding:22px 16px!important;margin:14px 0!important;border:2px dashed #cfd6e4!important;background:#fafbfd!important}",
        "#app .dashboard-empty-v353 b{display:block;font-size:17px;color:#1d2433}",
        "#app .dashboard-empty-v353 p{margin:6px 0 0;color:#4a5568;font-size:14px;line-height:1.45}",
        "#app .dashboard-hidden-v353{display:none!important}",
        "#app .dashboard-account-foot-v353{grid-column:1/-1!important;display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:8px!important;margin:18px 0 6px!important;padding:8px 8px 8px 14px!important;border:1px solid #e3e8f0!important;border-radius:16px!important;background:#fff!important}",
        "#app .dashboard-account-foot-v353 .pill{flex:1 1 auto!important;min-width:0!important;width:auto!important;max-width:none!important;justify-content:flex-start!important;padding:0!important;border:0!important;background:none!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important;font-size:13px!important;color:#5a6478!important;display:block!important;line-height:40px!important;margin:0!important;height:40px!important}",
        "#app .dashboard-account-foot-v353 button{flex:none!important;width:auto!important;min-height:40px!important;padding:0 14px!important}"
      ].join("\n");
      document.head.appendChild(style);
    }

    function dashboardPeriodModeV353() {
      if (!dashboardFilter.from && !dashboardFilter.to) return "all";
      const today = new Date();
      const todayText = localDateInputValue(today);
      if (dashboardFilter.to !== todayText) return "";
      if (dashboardFilter.from === localDateInputValue(new Date(today.getFullYear(), today.getMonth(), 1))) return "month";
      const from = new Date(today);
      from.setDate(from.getDate() - 29);
      return dashboardFilter.from === localDateInputValue(from) ? "30d" : "";
    }

    function renderDashboardEmptyV353(totalCount) {
      const body = totalCount
        ? `<b>🔍 고른 조건에 맞는 기록이 없어요</b><p>기간을 "전체 기간"으로 바꾸거나 경기장·클래스를 "전체"로 골라 보세요.</p>`
        : `<b>📭 아직 저장된 대회 기록이 없어요</b><p>대회를 끝까지 진행하고 "대회 종료"를 누르면 여기에 결과가 쌓여요.</p>`;
      return `<section class="card ui-panel-v212 dashboard-empty-v353">${body}</section>`;
    }

    function renderUnifiedHeaderMetaV173(items = []) {
      const rows = items.filter(item => item && (item.value || item.value === 0));
      if (!rows.length) return "";
      return `<div class="unified-header-meta-v173">${rows.map(item => `<div class="unified-header-stat-v173"><span>${escapeHtml(item.label || "")}</span><strong>${escapeHtml(item.value)}</strong></div>`).join("")}</div>`;
    }

    function renderUnifiedHeaderActionsV173(actions = []) {
      const buttons = actions.filter(Boolean).map(action => {
        if (action.html) return action.html;
        const label = action.label || "";
        if (!label) return "";
        const className = action.className || action.kind || "ghost";
        const attrs = [
          `type="${escapeAttr(action.type || "button")}"`,
          `class="${escapeAttr(className)}"`,
          action.onClick ? `onclick="${escapeAttr(action.onClick)}"` : "",
          action.ariaLabel ? `aria-label="${escapeAttr(action.ariaLabel)}"` : ""
        ].filter(Boolean).join(" ");
        return `<button ${attrs}>${escapeHtml(label)}</button>`;
      }).filter(Boolean);
      return buttons.length ? `<div class="unified-header-actions-v173">${buttons.join("")}</div>` : "";
    }

    function renderUnifiedPageHeaderV173(options = {}) {
      const className = ["header", "app-titlebar-v132", "unified-titlebar-v173", options.className || ""].filter(Boolean).join(" ");
      const kicker = options.kicker
        ? (options.kickerOnClick
          ? `<button type="button" class="maker unified-header-kicker-v173 header-menu-btn-v326" onclick="${escapeAttr(options.kickerOnClick)}">${escapeHtml(options.kicker)}</button>`
          : `<div class="maker unified-header-kicker-v173">${escapeHtml(options.kicker)}</div>`)
        : "";
      const description = options.description ? `<p class="desc">${escapeHtml(options.description)}</p>` : "";
      return `<header class="${escapeAttr(className)}">
        <div class="header-copy">
          <div class="brand-line"><div class="eyebrow">MINI4WD TOURNAMENT MAKER</div>${kicker}</div>
          <h1>${escapeHtml(options.title || "")}</h1>
          ${description}
          ${renderUnifiedHeaderMetaV173(options.stats || [])}
        </div>
        ${renderUnifiedHeaderActionsV173(options.actions || [])}
        ${logoMarkup(options.logoClass || "header-logo")}
      </header>`;
    }

    function renderUiActionGroupV211(label = "", actions = [], className = "") {
      const buttons = actions.filter(Boolean).map(action => {
        if (action.html) return action.html;
        const attrs = [
          `type="${escapeAttr(action.type || "button")}"`,
          `class="${escapeAttr(action.className || "ghost")}"`,
          action.onClick ? `onclick="${escapeAttr(action.onClick)}"` : "",
          action.ariaLabel ? `aria-label="${escapeAttr(action.ariaLabel)}"` : ""
        ].filter(Boolean).join(" ");
        return `<button ${attrs}>${escapeHtml(action.label || "")}</button>`;
      }).join("");
      if (!buttons) return "";
      const labelHtml = label ? `<span class="ui-action-label-v211">${escapeHtml(label)}</span>` : "";
      return `<div class="ui-action-group-v211 ${escapeAttr(className)}">${labelHtml}${buttons}</div>`;
    }

    function renderOperatorCommandBarV211() {
      const navActions = [
        { label: "라이브", onClick: "openLiveLobbyPage()" },
        { label: "선수 명단", onClick: "openDbPage()" },
        { label: "기록", onClick: "openDashboardPage()" },
        isAdminUser() ? { label: "관리", onClick: "openAdminPage()" } : null
      ].filter(Boolean);
      const toolActions = [
        { label: "출력", onClick: "openPrintView()" }
      ];
      const role = isAdminUser() ? "관리자" : isVenueUser() ? "경기장" : "운영";
      const venue = currentVenueName();
      const accountText = currentAuthUser?.email
        ? `${role}${venue ? ` · ${venue}` : ""} · ${currentAuthUser.email}`
        : `${role}${venue ? ` · ${venue}` : ""}`;
      return `<nav class="ui-actionbar-v211 operator-commandbar-v211" aria-label="운영 화면 작업">
        ${renderUiActionGroupV211("이동", navActions, "operator-nav-group-v211")}
        ${renderUiActionGroupV211("기타", toolActions, "operator-tool-group-v211")}
        <div class="ui-action-group-v211 ui-action-account-v211 operator-account-group-v211">
          <span class="pill operator-account-pill-v211">${escapeHtml(accountText)}</span>
          <button type="button" class="ghost" onclick="logoutUser()">로그아웃</button>
        </div>
      </nav>`;
    }

    function renderAdminUnifiedToolbarV145(activeView = "users") {
      const refreshAction = activeView === "matches" ? "renderAdminMatchDataPage()" : "renderAdminPage()";
      return `<nav class="toolbar admin-unified-toolbar-v145 admin-command-bar-v204 ui-actionbar-v211 ui-commandbar-v212 admin-commandbar-v212" aria-label="관리자 작업">
        <div class="admin-toolbar-buttons-v204 ui-commandbar-groups-v212">
          ${renderUiActionGroupV211("", [
            { label: "뒤로가기", onClick: "goBack()" },
            { label: "홈", onClick: "goHome()" },
            { label: "새로고침", onClick: refreshAction }
          ], "admin-toolbar-row-v204 admin-toolbar-nav-v212")}
          ${renderUiActionGroupV211("", [
            { label: "대시보드", onClick: "openDashboardPage()" },
            { label: "경기장 계정", className: activeView === "users" ? "primary" : "ghost", onClick: "openAdminPage()" },
            { label: "대회 기록", className: activeView === "matches" ? "primary" : "ghost", onClick: "renderAdminMatchDataPage()" }
          ], "admin-toolbar-row-v204 admin-toolbar-view-v212")}
          ${renderUiActionGroupV211("", [
            { label: "동명이인 정리", onClick: "runDuplicateNameMigration()" }
          ], "admin-toolbar-row-v204 admin-toolbar-row-end-v204 admin-toolbar-tools-v212")}
        </div>
        <div class="ui-action-group-v211 ui-action-account-v211 admin-account-group-v212">
          <span class="pill admin-account-pill-v204">관리자 · ${escapeHtml(currentAuthUser?.email || "")}</span>
          <button class="ghost admin-logout-v204" onclick="logoutUser()">로그아웃</button>
        </div>
      </nav>`;
    }

    function renderDbCommandBarV212(fixedVenueName = "") {
      return `<nav class="db-topline-v130 db-topline-v131 db-toolbar-v146 db-command-bar-v202 ui-actionbar-v211 ui-commandbar-v212 db-commandbar-v212" aria-label="선수 명단 작업">
        ${renderUiActionGroupV211("", [
          { label: "뒤로", onClick: "goBack()" },
          { label: "홈", onClick: "goHome()" },
          { label: "새로고침", onClick: "renderDbPage()" },
          { label: "대시보드", onClick: "openDashboardPage()" },
          isAdminUser() ? { label: "관리자", onClick: "openAdminPage()" } : null
        ], "db-toolbar-group-v202 db-toolbar-nav-v202")}
        ${renderUiActionGroupV211("", [
          { label: "CSV", onClick: "exportRosterCsv()" },
          { label: "양식", onClick: "downloadRosterTemplate()" },
          { html: `<label class="upload-button ghost">업로드<input type="file" accept=".xlsx,.xls,.csv,.tsv" onchange="importRosterExcel(event)" hidden /></label>` }
        ], "db-toolbar-group-v202 db-toolbar-file-v202")}
        <div class="ui-action-group-v211 ui-action-account-v211 db-toolbar-group-v202 db-toolbar-account-v202">
          <span class="pill db-venue-pill-v202">경기장 · ${escapeHtml(fixedVenueName || "-")}</span>
          <span class="pill db-email-pill-v131">${escapeHtml(currentAuthUser?.email || "")}</span>
          <button class="ghost" onclick="logoutUser()">로그아웃</button>
        </div>
      </nav>`;
    }

    function renderLoginPage(message = "운영자 화면은 로그인이 필요합니다.") {
      setUiSurfaceV149("login");
      document.body.classList.remove("tv-mode");
      ensureMenuStyleV313();
      // v313: visitors come first. LIVE, season ranking and records are big cards on top; login sits below.
      app.innerHTML = `
        <div class="wrap app-shell-v212 auth-shell-v212 home-v313">
          <header class="home-brand-v313"><b>MINI4WD 대진표</b><span class="home-pill-v313">경기 결과 · 랭킹</span></header>
          <section class="home-hero-v313">
            <h1>오늘의 경기</h1>
            <p>로그인 없이 바로 볼 수 있어요</p>
            <button type="button" class="home-live-v313" id="homeLiveV313" onclick="openLiveLobbyPage()"><span class="home-dot-v313 is-idle"></span><span id="homeLiveTextV313">LIVE 확인 중…</span><span aria-hidden="true">›</span></button>
          </section>
          <nav class="home-tiles-v313 auth-secondary-actions-v212" aria-label="바로가기">
            <button type="button" class="home-tile-v313 is-big tone-red" onclick="openLiveLobbyPage()"><span class="home-ic-v313" aria-hidden="true">📺</span><span><b>라이브 보기</b><small>진행 중인 대진표·결과</small></span></button>
            <button type="button" class="home-tile-v313 tone-gold" onclick="openSeasonPage()"><span class="home-ic-v313" aria-hidden="true">🏆</span><span><b>시즌 랭킹</b><small>포인트 순위</small></span></button>
            <button type="button" class="home-tile-v313 tone-blue" onclick="openDashboardPage()"><span class="home-ic-v313" aria-hidden="true">📋</span><span><b>대회 기록</b><small>지난 대회 결과</small></span></button>
          </nav>
          <form class="card auth-card ui-panel-v212 home-login-v313" onsubmit="event.preventDefault(); loginWithEmailPassword()">
            <h2>🔒 운영자 로그인</h2>
            <p class="hint">${escapeHtml(message)}</p>
            <label for="loginEmail">이메일</label><input class="mini-input" id="loginEmail" type="email" autocomplete="username" />
            <label for="loginPassword">비밀번호</label><input class="mini-input" id="loginPassword" type="password" autocomplete="current-password" />
            <div class="auth-actions">
              <button class="primary" type="submit">로그인</button>
              <button type="button" class="ghost" onclick="requestVenueAccount()">경기장 계정 신청</button>
            </div>
            <p class="privacy-note" style="margin-top:12px;">처음이면 "경기장 계정 신청"을 누르세요. 관리자가 승인하면 운영 화면에 들어갈 수 있습니다.</p>
          </form>
        </div>`;
      loadHomeLiveBannerV313();
    }

    async function loadHomeLiveBannerV313() {
      const text = () => document.getElementById("homeLiveTextV313");
      const dot = () => document.querySelector("#homeLiveV313 .home-dot-v313");
      try {
        const db = initFirebase();
        if (!db) throw new Error("no db");
        const snap = await db.ref("publicLive").orderByChild("updatedAt").limitToLast(PUBLIC_LIVE_RECENT_LIMIT).get();
        const entries = Object.entries(snap.val() || {})
          .map(([id, item]) => ({ id, item, updatedAt: toTimeValue(item?.updatedAt || item?.state?.updatedAt) }))
          .filter(({ item }) => effectiveLiveStatus({ status: item?.status || item?.state?.tournament?.status, updatedAt: item?.updatedAt || item?.state?.updatedAt }) === "running")
          .sort((a, b) => b.updatedAt - a.updatedAt);
        const el = text();
        if (!el) return;
        if (!entries.length) { el.textContent = "지금 진행 중인 경기가 없어요 · 라이브 목록 보기"; return; }
        const top = entries[0];
        const venue = top.item?.venueName || top.item?.state?.tournament?.venue || "";
        const name = top.item?.state?.tournament?.name || top.item?.tournamentName || "대회";
        el.textContent = `지금 LIVE · ${[venue, name].filter(Boolean).join(" ")}${entries.length > 1 ? ` 외 ${entries.length - 1}곳` : ""}`;
        dot()?.classList.remove("is-idle");
        const button = document.getElementById("homeLiveV313");
        if (button && entries.length === 1) button.onclick = () => openDetachedWindowV87(`${location.origin}${location.pathname}#view=mobile-live&t=${encodeURIComponent(top.id)}`, "mini4wd_live_lobby");
      } catch (error) {
        const el = text();
        if (el) el.textContent = "라이브 목록 보기";
      }
    }

    function ensureMenuStyleV313() {
      if (document.getElementById("menu-style-v313")) return;
      const style = document.createElement("style");
      style.id = "menu-style-v313";
      style.textContent = `
#app .home-v313{max-width:560px;margin:0 auto}
#app .home-brand-v313{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:14px 16px;margin-top:12px}
#app .home-brand-v313 b{font-size:16px;color:#111827}
#app .home-pill-v313{font-size:12px;font-weight:700;padding:4px 10px;border-radius:99px;background:#e7effd;color:#1853be}
#app .home-hero-v313{background:linear-gradient(135deg,#1853be,#7c3aed);color:#fff;border-radius:20px;padding:18px;margin-top:12px}
#app .home-v313 .home-hero-v313 h1{margin:0!important;font-size:24px!important;color:#fff!important;-webkit-text-fill-color:#fff!important;background:none!important}
#app .home-v313 .home-hero-v313 p{margin:6px 0 0!important;font-size:14px!important;color:#fff!important;opacity:.92}
#app .home-v313 button.home-live-v313{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:10px!important;width:100%!important;height:auto!important;min-height:44px!important;margin-top:12px!important;background:rgba(255,255,255,.2)!important;border:1px solid rgba(255,255,255,.35)!important;border-radius:14px!important;padding:11px 12px!important;font-size:14px!important;font-weight:700!important;color:#fff!important;box-shadow:none!important;text-align:left!important}
#app .home-v313 .home-live-v313 span:nth-child(2){flex:1;color:#fff}
#app .home-dot-v313{width:10px;height:10px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 4px rgba(34,197,94,.35);flex:none}
#app .home-dot-v313.is-idle{background:#e5e7eb;box-shadow:none}
#app .home-v313 .home-tiles-v313{display:grid!important;grid-template-columns:1fr 1fr!important;gap:10px!important;margin-top:12px!important;padding:0!important;background:none!important;border:0!important}
#app .home-v313 button.home-tile-v313{display:flex!important;flex-direction:column!important;align-items:flex-start!important;justify-content:flex-start!important;gap:6px!important;height:auto!important;min-height:104px!important;width:100%!important;background:#fff!important;border:1px solid #e5e7eb!important;border-radius:18px!important;padding:16px 14px!important;color:#111827!important;text-align:left!important;box-shadow:0 1px 2px rgba(0,0,0,.04)!important}
#app .home-v313 button.home-tile-v313.is-big{grid-column:1/-1!important;flex-direction:row!important;align-items:center!important;gap:14px!important;min-height:80px!important}
#app .home-v313 .home-tile-v313 b{display:block;font-size:17px;color:#111827}
#app .home-v313 .home-tile-v313 small{display:block;color:#6b7280;font-size:12px;margin-top:2px;font-weight:500}
#app .home-ic-v313{font-size:28px;line-height:1}
#app .home-v313 .home-tile-v313 > span:last-child{display:flex!important;flex-direction:column!important;align-items:flex-start!important;gap:2px!important;text-align:left!important}
#app .home-v313 .home-live-v313 > span{text-align:left!important;justify-content:flex-start!important}
#app .home-v313 button.home-tile-v313.tone-red{border-left:6px solid #ef4444!important}
#app .home-v313 button.home-tile-v313.tone-gold{border-left:6px solid #f59e0b!important}
#app .home-v313 button.home-tile-v313.tone-blue{border-left:6px solid #3b82f6!important}
#app .home-tile-v313:focus-visible,#app .home-live-v313:focus-visible{outline:3px solid #2563eb!important;outline-offset:2px}
#app .home-login-v313{margin-top:12px!important}
#app .operator-mobile-top-route-v233 button.op-tab-v313{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:2px!important;height:auto!important;min-height:60px!important;padding:6px 2px!important;font-size:12px!important;font-weight:700!important;line-height:1.2!important}
#app .op-tab-v313::before{content:attr(data-ic);display:block;font-size:21px;line-height:1.1;margin-bottom:2px}
#app .op-icon-btn-v313::before{content:attr(data-ic);margin-right:6px}
#app .op-steps-v313{display:flex;gap:6px;margin-top:2px}
#app .op-step-v313{flex:1;text-align:center;font-size:12px;padding:7px 2px;border-radius:10px;background:#fff;border:1px solid #e5e7eb;color:#6b7280;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#app .op-step-v313.is-done{background:#dcfce7;color:#166534;border-color:#86efac}
#app .op-next-wrap-v314{display:flex;flex-direction:column;gap:10px;margin-top:4px}
#app button.op-next-v314{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;width:100%!important;height:auto!important;min-height:64px!important;background:#1853be!important;border:0!important;color:#fff!important;border-radius:16px!important;padding:12px 16px!important;text-align:left!important;box-shadow:0 6px 16px rgba(24,83,190,.25)!important}
#app .op-next-v314 span{display:flex;flex-direction:column;align-items:flex-start;gap:2px}
#app .op-next-v314 small{font-size:12px;opacity:.9;color:#fff}#app .op-next-v314 b{font-size:19px;color:#fff}
#app .op-next-v314 em{font-style:normal;font-size:13px;opacity:.95;text-align:right;color:#fff;white-space:normal}
#app .op-quick-v314{display:grid;gap:10px;background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:12px}
#app .op-quick-step-v314{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:12px;background:#f8fafc;border:1px solid #eef2f7}
#app .op-quick-step-v314.is-done{background:#f0fdf4;border-color:#bbf7d0}
#app .op-quick-step-v314 label{font-size:14px;color:#111827}
#app .op-quick-step-v314 textarea.mini-input{height:auto!important;min-height:110px!important;resize:vertical;font-size:14px!important;line-height:1.5!important;padding:8px 10px!important;white-space:pre-wrap!important}
#app .qp-add-v325{display:flex;gap:8px;align-items:stretch}
#app .qp-add-v325 input.mini-input{flex:1;min-width:0;height:42px!important;font-size:17px!important;border:2px solid #1853be!important;border-radius:12px!important;padding:0 12px!important}
#app .qp-add-v325 button.qp-go-v325{flex:0 0 auto;width:auto!important;height:42px!important;min-height:42px!important;margin:0!important;padding:0 14px!important;white-space:nowrap!important;font-style:normal!important;border-radius:12px!important;font-size:17px!important;font-weight:800!important}
#app .qp-hint-v325{font-size:12px!important;line-height:1.5!important;color:#6b7280!important;margin:0 2px!important}
#app .qp-count-v325{color:#1853be;font-weight:800}
#app .qp-list-v325{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
#app .qp-row-v325{display:flex;align-items:center;justify-content:space-between;gap:4px;min-height:42px;padding:0 4px 0 10px;background:#fff;border:1px solid #e5e7eb;border-radius:10px}
#app .qp-name-v325{display:flex;align-items:center;gap:5px;flex:1;min-width:0;overflow:hidden;white-space:nowrap;font-size:15px}
#app .qp-txt-v325{display:flex;flex-direction:column;min-width:0;line-height:1.15}
#app .qp-name-v325 i{font-style:normal;font-size:12px;color:#6b7280}
#app .qp-name-v325 b{overflow:hidden;text-overflow:ellipsis}
#app .qp-name-v325 small{font-size:11px;color:#6b7280;overflow:hidden;text-overflow:ellipsis}
#app button.qp-x-v325{flex:0 0 32px;width:32px!important;height:32px!important;min-height:32px!important;margin:0!important;padding:0!important;border-radius:8px!important;background:#f3f4f6!important;color:#6b7280!important;border:0!important;font-size:18px!important;line-height:1!important}
#app button.qp-clear-v325{color:#b91c1c!important}
#app .op-quick-actions-v314{display:grid!important;grid-template-columns:1fr 1fr!important;gap:6px!important}
#app .op-quick-actions-v314 button{min-height:40px!important;height:auto!important;font-size:13px!important;padding:6px!important}
#app .op-step-v313.is-current{background:#1853be;color:#fff;border-color:#1853be;font-weight:700}
#app button.op-step-pick-v323{display:block!important;height:auto!important;min-height:0!important;margin:0!important;font:inherit!important;font-size:12px!important;line-height:1.2!important;padding:7px 2px!important;border-radius:10px!important;cursor:pointer;box-shadow:none!important}
#app button.op-step-pick-v323.is-todo{background:#fff!important;color:#6b7280!important;border:1px solid #e5e7eb!important}
#app button.op-step-pick-v323.is-done{background:#dcfce7!important;color:#166534!important;border:1px solid #86efac!important}
#app button.op-step-pick-v323.is-current{background:#1853be!important;color:#fff!important;border:1px solid #1853be!important;font-weight:700!important}
#app button.op-step-pick-v323.is-viewing{outline:2px solid #111827;outline-offset:1px;font-weight:800!important}
#app .op-quick-step-v314 .match-mode-grid-v140{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important;margin:0!important}
#app .op-quick-step-v314 .match-mode-grid-v140 button{min-height:40px!important;height:auto!important;font-size:13px!important;padding:6px 4px!important;margin:0!important}
@media (max-width:760px){
  html body #app .operator-shell-v211[data-op-section-v323="match"] #operatorControlAreaV147,
  html body #app .operator-shell-v211[data-op-status-v323="draft"][data-op-section-v323="match"] #operatorMatchAreaV147,
  html body #app .operator-shell-v211[data-op-section-v323="setup"] .operator-overview-v226,
  html body #app .operator-shell-v211[data-op-section-v323="setup"] #operatorMatchAreaV147,
  html body #app .operator-shell-v211[data-op-section-v323="setup"] #operatorOpsAreaV183,
  html body #app .operator-shell-v211[data-op-section-v323="tools"] .operator-overview-v226,
  html body #app .operator-shell-v211[data-op-section-v323="tools"] #operatorMatchAreaV147,
  html body #app .operator-shell-v211[data-op-section-v323="tools"] #operatorSetupAreaV214,
  html body #app .operator-shell-v211 .op-next-v314{display:none!important}
  html body #app .operator-mobile-dock-v233 > button.operator-mobile-section-button-v233[aria-pressed="true"]{color:#1853be!important;box-shadow:inset 0 -3px 0 #1853be!important}
}
`;
      document.head.appendChild(style);
    }

    async function loginWithEmailPassword() {
      const email = document.getElementById("loginEmail")?.value.trim();
      const password = document.getElementById("loginPassword")?.value;
      if (!email || !password) return alert("이메일과 비밀번호를 입력하세요.");
      const loginButton = document.querySelector('.auth-actions .primary');
      if (loginButton?.disabled) return;
      const originalText = loginButton ? loginButton.textContent : "";
      try {
        if (loginButton) { loginButton.disabled = true; loginButton.textContent = "로그인 중"; }
        await initAuthState();
        const credential = await firebaseAuth.signInWithEmailAndPassword(email, password);
        currentAuthUser = credential.user || firebaseAuth.currentUser;
        currentUserProfile = currentAuthUser ? await loadUserProfile(currentAuthUser) : null;
        firebaseAuthReadyPromise = null;
        location.hash = "";
        applyResponsiveUxModeV83();
        await bootV33();
      } catch (error) {
        alert(`로그인 실패: ${error.message || error}`);
        if (loginButton) { loginButton.disabled = false; loginButton.textContent = originalText || "로그인"; }
      }
    }


    /* v312: lane sensor timing. An ESP32 at the finish line posts one event per car pass
       ({ lane, ms, seq, at }) to timingEvents/{venueId}/{deviceId}/events. Because every lap moves a
       car to the next lane in a fixed order, the lane of each pass tells which car it was, so cars need
       no chip. The operator arms one heat, the site turns passes into laps, times and course-outs
       (이탈), and one button applies the finish order as advancers, points or final places. */
    const TIMING_EVENTS_PATH_V312 = "timingEvents";
    let timingWatchV312 = null;
    let timingEventsV312 = [];
    let timingStatusV312 = null;
    let timingArmedV312 = null;
    let timingTickV312 = null;
    let timingSimTimersV312 = [];

    function getTimingSettingsV312() {
      const raw = state?.settings?.timing || {};
      const laneCount = Math.max(1, Math.min(8, Number(state?.settings?.laneCount || 3) || 3));
      const int = (value, min, max, fallback) => {
        const n = Math.round(Number(value));
        return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
      };
      const defaultOrder = Array.from({ length: laneCount }, (_, i) => i + 1);
      const parsedOrder = String(raw.laneOrder || "").split(/[^0-9]+/).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= laneCount);
      const laneOrder = parsedOrder.length === laneCount && new Set(parsedOrder).size === laneCount ? parsedOrder : defaultOrder;
      return {
        enabled: raw.enabled === true,
        deviceId: String(raw.deviceId || "").trim() ? normalizeKey(raw.deviceId) : "lane-sensor-1",
        laps: int(raw.laps, 1, 30, 3),
        laneChange: raw.laneChange !== false,
        laneOrder,
        coSeconds: int(raw.coSeconds, 2, 120, 15),
        minLapMs: int(raw.minLapMs, 200, 20000, 1500)
      };
    }

    function setTimingSettingV312(key, value) {
      if (!canModifyTournamentAction("랩 센서 설정")) return;
      state.settings.timing = { ...(state.settings.timing || {}), [key]: value };
      saveLiveState();
      if (key === "enabled" || key === "deviceId") restartTimingWatchV312();
      renderOperator();
    }

    function timingRefPathV312(settings = getTimingSettingsV312()) {
      return `${TIMING_EVENTS_PATH_V312}/${currentVenueId()}/${settings.deviceId}`;
    }

    function stopTimingWatchV312() {
      if (timingWatchV312) {
        try { timingWatchV312.eventsRef.off("value", timingWatchV312.eventsCb); } catch (error) {}
        try { timingWatchV312.statusRef.off("value", timingWatchV312.statusCb); } catch (error) {}
      }
      timingWatchV312 = null;
    }

    function restartTimingWatchV312() {
      stopTimingWatchV312();
      ensureTimingWatchV312();
    }

    function ensureTimingWatchV312() {
      const settings = getTimingSettingsV312();
      if (!settings.enabled) { stopTimingWatchV312(); return; }
      const path = timingRefPathV312(settings);
      if (timingWatchV312?.path === path) return;
      stopTimingWatchV312();
      const db = initFirebase();
      if (!db) return;
      const eventsRef = db.ref(`${path}/events`).limitToLast(400);
      const statusRef = db.ref(`${path}/status`);
      const eventsCb = snap => {
        const raw = snap.val() || {};
        timingEventsV312 = Object.entries(raw).map(([key, item]) => ({
          key,
          lane: Number(item?.lane),
          ms: Number(item?.ms),
          at: Number(item?.at),
          seq: Number(item?.seq || 0),
          sim: item?.sim === true
        })).filter(item => Number.isInteger(item.lane) && item.lane >= 0 && item.lane <= 8 && Number.isFinite(item.ms) && Number.isFinite(item.at))
          .sort((a, b) => a.at - b.at || a.ms - b.ms || a.seq - b.seq);
        refreshTimingPanelsV312();
      };
      const statusCb = snap => { timingStatusV312 = snap.val() || null; refreshTimingPanelsV312(); };
      eventsRef.on("value", eventsCb, error => console.warn("timing events watch failed", error));
      statusRef.on("value", statusCb, () => {});
      timingWatchV312 = { path, eventsRef, eventsCb, statusRef, statusCb };
    }

    function getTimingHeatV312(armed = timingArmedV312) {
      if (!armed) return null;
      if (armed.roundIndex === -1) {
        const group = getFinalGroups().find(item => String(item.id) === String(armed.groupId));
        return group ? { group, stage: null, isFinal: true } : null;
      }
      const stage = state.qualifierRounds[armed.roundIndex]?.stages?.[armed.stageIndex];
      const group = stage?.groups?.find(item => String(item.id) === String(armed.groupId));
      return group ? { group, stage, isFinal: false } : null;
    }

    function timingNextLaneV312(lane, settings) {
      if (!settings.laneChange) return lane;
      const order = settings.laneOrder;
      const index = order.indexOf(Number(lane));
      return index < 0 ? lane : order[(index + 1) % order.length];
    }

    // Pure: passes -> laps per car. Times are device milliseconds.
    function computeHeatTimingV312({ cars, events, startMs, nowMs, settings, assign = {} }) {
      const coMs = settings.coSeconds * 1000;
      const rows = cars.map(car => ({ id: car.id, name: car.name, startLane: Number(car.lane), lane: Number(car.lane), laps: 0, lastMs: startMs, lapMs: [], lanes: [], passes: [], finished: false, co: false, coAtMs: null, totalMs: null }));
      const recordPass = (row, event, forced) => {
        if (forced && row.co) { row.co = false; row.coAtMs = null; }
        row.lapMs.push(event.ms - row.lastMs);
        row.lane = event.lane;
        row.lanes.push(event.lane);
        row.passes.push({ key: event.key || "", ms: event.ms - startMs, lane: event.lane, forced: !!forced });
        row.laps += 1;
        row.lastMs = event.ms;
        if (row.laps >= settings.laps) { row.finished = true; row.totalMs = event.ms - startMs; }
      };
      const unmatched = [];
      const markCourseOuts = time => rows.forEach(row => {
        if (!row.finished && !row.co && time - row.lastMs > coMs) { row.co = true; row.coAtMs = row.lastMs - startMs; }
      });
      events.forEach(event => {
        if (event.lane === 0 || event.ms < startMs) return;
        // v318: the operator can give a pass to a racer by hand, or drop it as noise.
        const forced = event.key ? assign[event.key] : null;
        if (forced === "ignore") return;
        if (forced) {
          const target = rows.find(row => samePlayerIdV280(row.id, forced));
          if (target && !target.finished) { recordPass(target, event, true); markCourseOuts(event.ms); return; }
        }
        markCourseOuts(event.ms);
        const candidates = rows.filter(row => !row.finished && !row.co
          && timingNextLaneV312(row.lane, settings) === event.lane
          && event.ms - row.lastMs >= settings.minLapMs);
        if (!candidates.length) { unmatched.push(event); return; }
        // Two cars can expect the same lane (e.g. a car that just left the track); pick the one whose
        // usual lap time fits this pass best, then the one with fewer laps.
        const allLaps = rows.flatMap(row => row.lapMs);
        const averageLap = list => list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
        const fallbackLap = averageLap(allLaps);
        const cost = row => {
          const lap = averageLap(row.lapMs) ?? fallbackLap;
          return lap == null ? 0 : Math.abs(event.ms - (row.lastMs + lap));
        };
        candidates.sort((a, b) => cost(a) - cost(b) || a.laps - b.laps || a.lastMs - b.lastMs);
        recordPass(candidates[0], event, false);
      });
      if (Number.isFinite(nowMs)) markCourseOuts(nowMs);
      const order = rows.slice().sort((a, b) => {
        const rank = row => row.finished ? 0 : row.co ? 2 : 1;
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        if (a.finished) return a.totalMs - b.totalMs;
        return b.laps - a.laps || a.lastMs - b.lastMs;
      });
      order.forEach((row, index) => { row.place = row.finished ? index + 1 : null; });
      return { rows: order, unmatched, done: rows.every(row => row.finished || row.co) };
    }

    // Device clock -> server clock: the smallest (server time - device ms) seen is the best estimate.
    function timingClockOffsetV312(events) {
      const offsets = events.filter(event => Number.isFinite(event.at) && Number.isFinite(event.ms)).map(event => event.at - event.ms);
      return offsets.length ? Math.min(...offsets) : null;
    }

    function getArmedTimingResultV312() {
      const heat = getTimingHeatV312();
      if (!heat) return null;
      const settings = getTimingSettingsV312();
      const events = timingEventsV312.filter(event => event.at >= timingArmedV312.armedAt - 1500);
      const offset = timingClockOffsetV312(events.length ? events : timingEventsV312);
      const startEvent = events.find(event => event.lane === 0);
      const startMs = startEvent ? startEvent.ms : offset == null ? null : timingArmedV312.armedAt - offset;
      const cars = (heat.group.slots || []).filter(player => player && !player.isEmptyLane).map(player => ({ id: player.id, name: player.name, lane: player.lane }));
      if (startMs == null) return { heat, settings, rows: cars.map(car => ({ ...car, startLane: car.lane, laps: 0, lapMs: [], lanes: [], finished: false, co: false })), done: false, waiting: true, unmatched: [] };
      const nowMs = offset == null ? null : firebaseServerNowV279() - offset;
      return { heat, settings, waiting: false, startMs, nowMs, startedByButton: Boolean(startEvent), ...computeHeatTimingV312({ cars, events, startMs, nowMs, settings, assign: timingArmedV312.assign || {} }) };
    }

    function formatTimingMsV312(ms) {
      return Number.isFinite(ms) ? `${(ms / 1000).toFixed(3)}초` : "-";
    }

    function timingRowLabelV312(row) {
      if (row.finished) return `${row.place}위 · ${formatTimingMsV312(row.totalMs)}`;
      if (row.co) return `이탈 · ${row.laps}랩 · ${formatTimingMsV312(row.coAtMs)}`;
      return `${row.laps}랩 주행 중`;
    }

    function armTimingV312(roundIndex, stageIndex, groupId) {
      if (!canModifyTournamentAction("센서 기록 시작")) return;
      ensureTimingWatchV312();
      timingArmedV312 = { roundIndex, stageIndex, groupId: String(groupId), armedAt: firebaseServerNowV279(), assign: {} };
      liveTimingLastPublishV318 = 0;
      clearTimingSimV312();
      if (timingTickV312) clearInterval(timingTickV312);
      timingTickV312 = setInterval(refreshTimingPanelsV312, 500);
      renderOperator();
    }

    function cancelTimingV312() {
      clearLiveTimingV318();
      timingArmedV312 = null;
      clearTimingSimV312();
      if (timingTickV312) { clearInterval(timingTickV312); timingTickV312 = null; }
      renderOperator();
    }

    function clearTimingSimV312() {
      timingSimTimersV312.forEach(timer => clearTimeout(timer));
      timingSimTimersV312 = [];
    }

    // Test without hardware: write passes that look like a real heat into the same path the sensor uses.
    function simulateTimingV312() {
      const heat = getTimingHeatV312();
      if (!heat) return showError("먼저 센서 기록을 시작하세요.");
      const db = initFirebase();
      if (!db) return showError("서버에 연결되지 않았습니다.");
      const settings = getTimingSettingsV312();
      const ref = db.ref(`${timingRefPathV312(settings)}/events`);
      const deviceBase = Math.round(firebaseServerNowV279() - (timingArmedV312.armedAt - 3000));
      clearTimingSimV312();
      const send = (delay, lane, seq) => timingSimTimersV312.push(setTimeout(() => {
        Promise.resolve(ref.push({ lane, ms: deviceBase + delay, seq, at: Math.round(firebaseServerNowV279()), sim: true })).catch(error => console.warn("timing sim write failed", error));
      }, delay));
      let seq = 0;
      send(0, 0, seq++);
      const cars = (heat.group.slots || []).filter(player => player && !player.isEmptyLane);
      const passes = [];
      cars.forEach(car => {
        const pace = 2600 + Math.random() * 1400;
        const outAfter = Math.random() < 0.2 ? Math.floor(Math.random() * settings.laps) : null;
        let lane = Number(car.lane);
        let t = 0;
        for (let lap = 0; lap < settings.laps; lap += 1) {
          if (outAfter === lap) break;
          t += pace * (0.95 + Math.random() * 0.1);
          lane = timingNextLaneV312(lane, settings);
          passes.push({ t, lane });
        }
      });
      passes.sort((a, b) => a.t - b.t).forEach(pass => send(Math.round(pass.t), pass.lane, seq++));
    }

    function applyTimingResultV312() {
      const result = getArmedTimingResultV312();
      if (!result || result.waiting) return showError("아직 센서 기록이 없습니다.");
      if (!result.done && !confirm("아직 달리는 차가 있습니다. 지금까지 기록으로 결과를 넣을까요?")) return;
      const { heat } = result;
      const { group, stage, isFinal } = heat;
      const armed = timingArmedV312;
      const finishers = result.rows.filter(row => row.finished);
      const ranked = result.rows.filter(row => row.finished || row.co);
      if (!ranked.length) return showError("완주하거나 이탈한 차가 없습니다.");
      const pickIds = count => finishers.slice(0, count).map(row => row.id);
      if (isFinal) {
        const winnerId = finishers[0]?.id;
        (group.advanceIds || []).slice().forEach(id => { if (!samePlayerIdV280(id, winnerId)) toggleFinalWinner(id, group.id); });
        if (winnerId && !(group.advanceIds || []).some(id => samePlayerIdV280(id, winnerId))) toggleFinalWinner(winnerId, group.id);
        if (finalPlacesEnabledV310()) {
          [2, 3].forEach(place => {
            const row = finishers[place - 1];
            if (row && getFinalPlaceV310(group, row.id) !== (place === 2 ? "준우승" : "3위")) setFinalPlaceV310(group.id, row.id, place);
          });
        }
      } else if (stage.type === "points") {
        const options = (stage.pointOptions || [3, 2, 1, 0]).map(Number).filter(Number.isFinite).sort((a, b) => b - a);
        const lowest = options.length ? options[options.length - 1] : 0;
        result.rows.forEach(row => {
          const score = row.finished ? (options[row.place - 1] ?? lowest) : lowest;
          setPointScore(armed.roundIndex, armed.stageIndex, group.id, row.id, score);
        });
      } else if (stage.type === "pointTieBreak" || stage.type === "pointLadder") {
        return showError("이 경기는 순서를 직접 선택하세요. 기록 시간은 아래에 표시됩니다.");
      } else {
        const roundFinalRanks = (isCrowMode() || isGgpMode()) && isConfirmableRoundFinalStageV228(stage);
        const count = stage.type === "pointCutoffTie" ? Number(stage.pointCutoffSpots || 1) : roundFinalRanks ? 3 : 1;
        const want = pickIds(count);
        (group.advanceIds || []).slice().forEach(id => { if (!want.some(w => samePlayerIdV280(w, id))) toggleAdvance(armed.roundIndex, armed.stageIndex, group.id, id); });
        want.forEach(id => { if (!(group.advanceIds || []).some(item => samePlayerIdV280(item, id))) toggleAdvance(armed.roundIndex, armed.stageIndex, group.id, id); });
      }
      group.timing = {
        at: firebaseServerNowV279(),
        laps: result.settings.laps,
        rows: result.rows.map(row => ({ id: row.id, startLane: row.startLane, laps: row.laps, finished: row.finished, place: row.place || null, totalMs: row.totalMs ?? null, co: row.co, coAtMs: row.coAtMs ?? null, lapMs: row.lapMs.map(Math.round), lanes: row.lanes }))
      };
      logTournamentAction("센서 결과 적용", `${group.name || ""} ${finishers.map(row => row.name).join(" > ")}`.trim());
      clearLiveTimingV318();
      timingArmedV312 = null;
      clearTimingSimV312();
      if (timingTickV312) { clearInterval(timingTickV312); timingTickV312 = null; }
      saveLiveState();
      renderOperator();
      syncOperatorLiveStateV269("applyTimingResult");
      scheduleSettledLiveSyncV272("applyTimingResult");
    }

    function timingRecordTextV312(group, playerId) {
      const row = (group?.timing?.rows || []).find(item => samePlayerIdV280(item.id, playerId));
      if (!row) return "";
      if (row.finished) return formatTimingMsV312(row.totalMs);
      if (row.co) return `이탈 ${row.laps}랩 ${formatTimingMsV312(row.coAtMs)}`;
      return "";
    }

    function renderTimingPanelBodyV312(roundIndex, stageIndex, group) {
      const isArmedHere = timingArmedV312 && timingArmedV312.roundIndex === roundIndex && timingArmedV312.stageIndex === stageIndex && String(timingArmedV312.groupId) === String(group.id);
      const args = `${roundIndex},${stageIndex},'${escapeAttr(group.id)}'`;
      if (!isArmedHere) {
        const saved = group.timing?.rows?.length
          ? `<div class="timing-saved-v312">${group.timing.rows.map(row => {
            const player = (group.slots || []).find(item => samePlayerIdV280(item.id, row.id));
            return `<span>${escapeHtml(player?.name || "")} ${escapeHtml(timingRecordTextV312(group, row.id))}</span>`;
          }).join(" · ")}</div>`
          : "";
        return `${saved}<button type="button" class="ghost" ${timingArmedV312 ? "disabled" : ""} onclick="armTimingV312(${args})">센서 기록 시작</button>`;
      }
      const result = getArmedTimingResultV312();
      if (!result) return "";
      const settings = result.settings;
      const lines = result.rows.map(row => {
        const last = row.lapMs?.length ? formatTimingMsV312(row.lapMs[row.lapMs.length - 1]) : "-";
        const lanes = [row.startLane, ...(row.lanes || [])].join("→");
        return `<tr class="${row.co ? "timing-co-v312" : row.finished ? "timing-done-v312" : ""}"><td>${escapeHtml(row.name || "")}</td><td>${escapeHtml(row.laps)}/${escapeHtml(settings.laps)}</td><td>${escapeHtml(last)}</td><td>${escapeHtml(timingRowLabelV312(row))}</td><td><small>${escapeHtml(lanes)}</small></td></tr>`;
      }).join("");
      const head = result.waiting
        ? `<p class="hint">센서 신호를 기다리는 중입니다. 차를 출발시키세요.</p>`
        : `<p class="hint">${result.done ? "모든 차가 완주 또는 이탈했습니다." : "기록 중"}${result.startedByButton ? " · 출발 버튼 기준" : " · 기록 시작 버튼 기준"}${result.unmatched.length ? ` · 맞지 않는 신호 ${result.unmatched.length}개` : ""}</p>`;
      return `${head}<table class="timing-table-v312"><thead><tr><th>선수</th><th>랩</th><th>최근 랩</th><th>결과</th><th>레인</th></tr></thead><tbody>${lines}</tbody></table>
        ${renderTimingCheckV318(result)}
        <div class="btnrow"><button type="button" class="primary" onclick="applyTimingResultV312()">결과 적용</button><button type="button" class="ghost" onclick="simulateTimingV312()">가짜 신호로 시험</button><button type="button" class="ghost" onclick="cancelTimingV312()">취소</button></div>`;
    }

    // v318: passes the sensor could not match, and the latest matched ones, with a racer picker.
    function renderTimingCheckV318(result) {
      if (!result || result.waiting) return "";
      ensureTimingCheckStyleV318();
      const cars = result.rows.map(row => ({ id: String(row.id), name: row.name || "" }));
      const startMs = Number(result.startMs);
      const assign = timingArmedV312?.assign || {};
      const sec = ms => `${(Number(ms) / 1000).toFixed(2)}초`;
      const picker = (key, current) => `<select class="mini-input" onchange="setTimingAssignV318('${escapeAttr(key)}', this.value)"><option value="">${current ? "자동 판정으로" : "누구 차인지 고르기"}</option>${cars.map(car => `<option value="${escapeAttr(car.id)}" ${current === car.id ? "selected" : ""}>${escapeHtml(car.name)}</option>`).join("")}<option value="ignore" ${current === "ignore" ? "selected" : ""}>잡음 · 무시</option></select>`;
      const unmatched = (result.unmatched || []).filter(event => event.key).map(event => `<li class="timing-miss-v318"><span>⚠ ${escapeHtml(event.lane)}레인 · ${escapeHtml(sec(event.ms - startMs))}</span>${picker(event.key, assign[event.key] || "")}</li>`);
      const ignored = Object.entries(assign).filter(([, value]) => value === "ignore").map(([key]) => `<li class="timing-ignored-v318"><span>무시한 신호</span>${picker(key, "ignore")}</li>`);
      const recent = result.rows.flatMap(row => (row.passes || []).map(pass => ({ ...pass, id: String(row.id), name: row.name || "" })))
        .filter(pass => pass.key).sort((a, b) => b.ms - a.ms).slice(0, 6)
        .map(pass => `<li><span>${escapeHtml(pass.lane)}레인 · ${escapeHtml(sec(pass.ms))} → <b>${escapeHtml(pass.name)}</b>${pass.forced ? " (직접 지정)" : ""}</span>${picker(pass.key, assign[pass.key] || "")}</li>`);
      if (!unmatched.length && !recent.length && !ignored.length) return "";
      return `<details class="timing-check-v318" ${unmatched.length ? "open" : ""}><summary>${unmatched.length ? `맞지 않는 신호 ${unmatched.length}개 · 누구 차인지 골라 주세요` : "신호 확인 · 잘못 잡힌 랩 고치기"}</summary><ul>${[...unmatched, ...ignored, ...recent].join("")}</ul></details>`;
    }

    function ensureTimingCheckStyleV318() {
      if (document.getElementById("timing-check-style-v318")) return;
      const style = document.createElement("style");
      style.id = "timing-check-style-v318";
      style.textContent = [
        "#app .timing-check-v318{margin:8px 0!important;padding:6px 8px!important;border:1px solid #e5e7eb!important;border-radius:8px!important;background:#fafafa!important}",
        "#app .timing-check-v318 summary{cursor:pointer!important;font-weight:800!important;font-size:13px!important}",
        "#app .timing-check-v318 ul{list-style:none!important;margin:6px 0 0!important;padding:0!important;display:grid!important;gap:4px!important}",
        "#app .timing-check-v318 li{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:8px!important;font-size:13px!important}",
        "#app .timing-check-v318 li select{max-width:46%!important;min-height:32px!important}",
        "#app .timing-check-v318 li.timing-miss-v318{color:#b45309!important;font-weight:700!important}",
        "#app .timing-check-v318 li.timing-ignored-v318{color:#6b7280!important}"
      ].join("\n");
      document.head.appendChild(style);
    }

    function setTimingAssignV318(key, value) {
      if (!timingArmedV312 || !key) return;
      const assign = { ...(timingArmedV312.assign || {}) };
      if (value) assign[key] = value; else delete assign[key];
      timingArmedV312.assign = assign;
      liveTimingLastPublishV318 = 0;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      refreshTimingPanelsV312();
    }

    // v318: while a heat is being timed, the operator publishes a small live summary for the broadcast overlay.
    const PUBLIC_TIMING_PATH_V318 = "publicTiming";
    let liveTimingLastPublishV318 = 0;
    let liveTimingLastBodyV318 = "";

    function buildLiveTimingV318(result) {
      const heat = result.heat;
      const rows = result.rows.map(row => {
        const laps = (row.lapMs || []).filter(v => Number.isFinite(v) && v > 0);
        return {
          name: String(row.name || ""), lane: Number(row.startLane) || null, laps: Number(row.laps) || 0,
          lastLapMs: laps.length ? Math.round(laps[laps.length - 1]) : null, bestMs: laps.length ? Math.round(Math.min(...laps)) : null,
          totalMs: Number.isFinite(row.totalMs) ? Math.round(row.totalMs) : null, co: !!row.co, coAtMs: Number.isFinite(row.coAtMs) ? Math.round(row.coAtMs) : null,
          finished: !!row.finished, place: Number(row.place) || null,
          lastAtMs: Array.isArray(row.passes) && row.passes.length ? Math.round(row.passes[row.passes.length - 1].ms) : null
        };
      });
      const elapsed = Number.isFinite(result.nowMs) && Number.isFinite(result.startMs) ? Math.max(0, Math.round(result.nowMs - result.startMs)) : 0;
      return { groupId: String(heat.group.id || ""), groupName: String(heat.group.name || ""), laps: Number(result.settings.laps) || 0, waiting: !!result.waiting, done: !!result.done, elapsedMs: elapsed, rows };
    }

    function publishLiveTimingV318(force = false) {
      if (!timingArmedV312) return;
      const now = Date.now();
      if (!force && now - liveTimingLastPublishV318 < 1000) return;
      const result = getArmedTimingResultV312();
      if (!result) return;
      const body = buildLiveTimingV318(result);
      const text = JSON.stringify({ ...body, elapsedMs: 0 });
      // Re-send unchanged data only every few seconds so the overlay knows the heat is still running.
      if (!force && text === liveTimingLastBodyV318 && now - liveTimingLastPublishV318 < 4000) return;
      liveTimingLastPublishV318 = now;
      liveTimingLastBodyV318 = text;
      const db = initFirebase();
      if (!db) return;
      try {
        Promise.resolve(db.ref(`${PUBLIC_TIMING_PATH_V318}/${currentVenueId()}`).set({ ...body, at: Math.round(firebaseServerNowV279()) })).catch(error => console.warn("live timing publish failed", error));
      } catch (error) { console.warn("live timing publish failed", error); }
    }

    function clearLiveTimingV318() {
      liveTimingLastBodyV318 = "";
      const db = initFirebase();
      if (!db || !timingArmedV312) return;
      try {
        Promise.resolve(db.ref(`${PUBLIC_TIMING_PATH_V318}/${currentVenueId()}`).remove()).catch(error => console.warn("live timing clear failed", error));
      } catch (error) { console.warn("live timing clear failed", error); }
    }

    function renderTimingPanelV312(roundIndex, stageIndex, group) {
      if (!getTimingSettingsV312().enabled || !group) return "";
      ensureTimingStyleV312();
      ensureTimingWatchV312();
      const id = `timing-panel-${String(roundIndex)}-${String(stageIndex)}-${String(group.id)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
      return `<div class="timing-panel-v312" id="${escapeAttr(id)}" data-round="${roundIndex}" data-stage="${stageIndex}" data-group="${escapeAttr(group.id)}">${renderTimingPanelBodyV312(roundIndex, stageIndex, group)}</div>`;
    }

    function refreshTimingPanelsV312() {
      document.querySelectorAll(".timing-panel-v312").forEach(el => {
        const roundIndex = Number(el.dataset.round);
        const stageIndex = Number(el.dataset.stage);
        const groupId = el.dataset.group;
        const heat = getTimingHeatV312({ roundIndex, stageIndex, groupId });
        const busy = document.activeElement && document.activeElement.tagName === "SELECT" && el.contains(document.activeElement);
        if (heat && !busy) el.innerHTML = renderTimingPanelBodyV312(roundIndex, stageIndex, heat.group);
      });
      publishLiveTimingV318();
      const status = document.getElementById("timingStatusV312");
      if (status) status.textContent = timingStatusTextV312();
    }

    function timingStatusTextV312() {
      const at = Number(timingStatusV312?.at || 0);
      if (!at) return "센서 신호 없음";
      const seconds = Math.max(0, Math.round((firebaseServerNowV279() - at) / 1000));
      return seconds <= 30 ? `센서 연결됨 (${seconds}초 전 신호)` : `센서 끊김 (${seconds}초 전 마지막 신호)`;
    }

    function renderTimingSettingsV312() {
      const s = getTimingSettingsV312();
      const laneCount = Number(state.settings.laneCount || 3);
      return `<div class="finalist-item timing-settings-v312"><b>랩 센서</b>
        <label style="display:flex;gap:6px;align-items:center;margin-top:6px;"><input type="checkbox" ${s.enabled ? "checked" : ""} onchange="setTimingSettingV312('enabled', this.checked)" /> 센서로 결과 기록</label>
        ${s.enabled ? `<div class="form-grid" style="margin-top:6px;">
          <div><label>랩 수</label><input class="mini-input" type="number" min="1" max="30" value="${escapeAttr(s.laps)}" onchange="setTimingSettingV312('laps', this.value)" /></div>
          <div><label>이탈 판정(초)</label><input class="mini-input" type="number" min="2" max="120" value="${escapeAttr(s.coSeconds)}" onchange="setTimingSettingV312('coSeconds', this.value)" /></div>
          <div><label>레인체인지</label><select class="mini-input" onchange="setTimingSettingV312('laneChange', this.value === 'on')"><option value="on" ${s.laneChange ? "selected" : ""}>있음</option><option value="off" ${s.laneChange ? "" : "selected"}>없음</option></select></div>
          <div><label>레인 순서 (${laneCount}레인)</label><input class="mini-input" value="${escapeAttr(s.laneOrder.join(">"))}" placeholder="예: 1>2>3" onchange="setTimingSettingV312('laneOrder', this.value)" /></div>
          <div><label>센서 이름</label><input class="mini-input" value="${escapeAttr(s.deviceId)}" onchange="setTimingSettingV312('deviceId', this.value)" /></div>
        </div>
        <small class="meta" id="timingStatusV312">${escapeHtml(timingStatusTextV312())}</small>
        <small class="meta" style="display:block;">레인 순서: 한 바퀴 돌 때 차가 옮겨 가는 순서입니다. 1>2>3이면 1번→2번→3번→1번 레인.</small>` : ""}
      </div>`;
    }

    function ensureTimingStyleV312() {
      if (document.getElementById("timing-style-v312")) return;
      const style = document.createElement("style");
      style.id = "timing-style-v312";
      style.textContent = `.timing-panel-v312{margin-top:8px;padding:8px;border:1px dashed rgba(127,127,127,.45);border-radius:10px;font-size:13px}
.timing-panel-v312 .btnrow{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.timing-table-v312{width:100%;border-collapse:collapse;font-size:12px;table-layout:auto}.timing-table-v312 td,.timing-table-v312 th{padding:4px 3px;text-align:left;border-bottom:1px solid rgba(127,127,127,.2);white-space:nowrap}.timing-table-v312 th{font-weight:600;opacity:.7}
.timing-co-v312 td{color:#d9534f}.timing-done-v312 td:first-child{font-weight:700}
.timing-saved-v312{margin-bottom:6px;font-size:12px;opacity:.85}`;
      document.head.appendChild(style);
    }

    /* v310: venue names are picked from (or snapped to) the venues that already exist, so
       "GEEKS 레이싱" and "geeks레이싱" no longer split records or overlay links into two venues. */
    let knownVenuesCacheV310 = null;
    let knownVenuesLoadingV310 = null;

    function cleanVenueNameV310(name) {
      return String(name || "").replace(/\s+/g, " ").trim();
    }

    function compactVenueKeyV310(name) {
      return String(name || "").toLowerCase().replace(/[^a-z0-9가-힣]/g, "");
    }

    async function loadKnownVenuesV310(force = false) {
      if (knownVenuesCacheV310 && !force) return knownVenuesCacheV310;
      if (knownVenuesLoadingV310 && !force) return knownVenuesLoadingV310;
      knownVenuesLoadingV310 = (async () => {
        const db = initFirebase();
        if (!db) return [];
        const read = path => db.ref(path).get().then(snap => snap.val() || {}).catch(() => ({}));
        const [venues, directory, profiles] = await Promise.all([
          read(PUBLIC_VENUES_PATH),
          read(PUBLIC_VENUE_DIRECTORY_PATH),
          isAdminUser() ? read(USER_PROFILE_PATH) : Promise.resolve({})
        ]);
        const fromProfiles = Object.values(profiles || {})
          .filter(profile => profile && profile.venueName && profile.venueName !== "전체" && profile.venueId && profile.venueId !== "all" && profile.role !== "pending")
          .map(profile => ({ venueId: profile.venueId, venueName: profile.venueName }));
        const list = [];
        const seen = new Set();
        [...normalizePublicVenues(venues), ...normalizePublicVenues(directory), ...fromProfiles].forEach(item => {
          const venueName = cleanVenueNameV310(item.venueName || item.venueId);
          const venueId = String(item.venueId || normalizeKey(venueName)).trim();
          const key = compactVenueKeyV310(venueName);
          if (!venueName || !venueId || venueId === "all" || !key || seen.has(key)) return;
          seen.add(key);
          list.push({ venueId, venueName });
        });
        list.sort((a, b) => a.venueName.localeCompare(b.venueName, "ko"));
        knownVenuesCacheV310 = list;
        return list;
      })().finally(() => { knownVenuesLoadingV310 = null; });
      return knownVenuesLoadingV310;
    }

    function findKnownVenueV310(name, list = knownVenuesCacheV310 || []) {
      const key = compactVenueKeyV310(name);
      if (!key) return null;
      return (list || []).find(venue => compactVenueKeyV310(venue.venueName) === key || compactVenueKeyV310(venue.venueId) === key) || null;
    }

    // Ask for a venue: a number from the list, or a name. A name that matches an existing venue
    // (ignoring spaces, case and punctuation) reuses that venue; a brand-new name needs confirmation.
    async function chooseVenueV310(message, current = "") {
      const list = await loadKnownVenuesV310(true).catch(() => []);
      const lines = list.map((venue, index) => `${index + 1}. ${venue.venueName}`);
      const text = lines.length
        ? `${message}\n\n기존 경기장 번호를 입력하거나, 새 경기장 이름을 입력하세요.\n${lines.join("\n")}`
        : `${message}\n\n(등록된 경기장이 아직 없습니다. 새 경기장 이름을 입력하세요.)`;
      const answer = cleanVenueNameV310(prompt(text, current || ""));
      if (!answer) return null;
      if (/^\d+$/.test(answer) && list[Number(answer) - 1]) return { ...list[Number(answer) - 1] };
      const known = findKnownVenueV310(answer, list);
      if (known) return { ...known };
      if (!confirm(`'${answer}'은(는) 등록된 경기장이 아닙니다. 새 경기장으로 만들까요?`)) return null;
      return { venueName: answer, venueId: normalizeKey(answer) };
    }

    // Snap a free-typed venue (admin's tournament form) to the existing venue with the same compact name.
    function snapTournamentVenueV310() {
      if (isVenueUser() || !state?.tournament) return;
      const typed = cleanVenueNameV310(state.tournament.venue);
      const known = findKnownVenueV310(typed);
      state.tournament.venue = known ? known.venueName : typed;
    }

    function renderVenueDatalistV310() {
      if (!knownVenuesCacheV310) {
        if (!isVenueUser() && !knownVenuesLoadingV310) loadKnownVenuesV310().then(list => {
          const el = document.getElementById("knownVenuesV310");
          if (el && !el.children.length) el.innerHTML = list.map(venue => `<option value="${escapeAttr(venue.venueName)}"></option>`).join("");
        }).catch(() => {});
        return `<datalist id="knownVenuesV310"></datalist>`;
      }
      return `<datalist id="knownVenuesV310">${knownVenuesCacheV310.map(venue => `<option value="${escapeAttr(venue.venueName)}"></option>`).join("")}</datalist>`;
    }

    async function requestVenueAccount() {
      const email = document.getElementById("loginEmail")?.value.trim();
      const password = document.getElementById("loginPassword")?.value;
      if (!email || !password) return alert("이메일과 비밀번호를 먼저 입력하세요.");
      const venueChoice = await chooseVenueV310("신청할 경기장을 고르세요.");
      if (!venueChoice) return;
      const { venueName, venueId: chosenVenueId } = venueChoice;
      try {
        await initAuthState();
        const credential = await firebaseAuth.createUserWithEmailAndPassword(email, password);
        const user = credential.user;
        const profile = { uid: user.uid, email, role: "pending", venueId: chosenVenueId, venueName, approved: false, requestedAt: new Date().toISOString() };
        const db = initFirebase();
        if (db) await db.ref(`${USER_PROFILE_PATH}/${user.uid}`).set(profile);
        currentAuthUser = user;
        currentUserProfile = profile;
        // The bootstrap super admin needs no approval: reload so auth init promotes the profile and opens the operator screen.
        if (profileFromAdminEmail(user)) { location.reload(); return; }
        renderPendingPage();
      } catch (error) {
        alert(`계정 신청 실패: ${error.message || error}`);
      }
    }

    async function logoutUser() {
      stopMemberSyncV331();
      if (firebaseAuth) await firebaseAuth.signOut().catch(() => {});
      currentAuthUser = null;
      currentUserProfile = null;
      firebaseAuthReadyPromise = null;
      location.hash = "view=login";
      renderLoginPage("로그아웃되었습니다.");
    }

    function renderPendingPage() {
      setUiSurfaceV149("restricted");
      document.body.classList.remove("tv-mode");
      app.innerHTML = `<div class="wrap app-shell-v212 auth-shell-v212">${renderPageNav()}<section class="card auth-card ui-panel-v212"><h2>승인 대기</h2><p class="hint">관리자 승인이 필요합니다.</p><p class="privacy-note">계정: ${escapeHtml(currentAuthUser?.email || "")}<br>신청 경기장: ${escapeHtml(currentUserProfile?.venueName || "")}</p><button class="ghost" onclick="logoutUser()">로그아웃</button></section></div>`;
    }

    function renderRestrictedPage(title = "권한 없음", message = "접근 권한이 없습니다.") {
      setUiSurfaceV149("restricted");
      document.body.classList.remove("tv-mode");
      app.innerHTML = `<div class="wrap app-shell-v212 auth-shell-v212">${renderPageNav()}<section class="card auth-card ui-panel-v212"><h2>${escapeHtml(title)}</h2><p class="hint">${escapeHtml(message)}</p><div class="section-toolbar"><button class="ghost" onclick="goHome()">운영 홈</button>${canViewDashboard() ? `<button class="ghost" onclick="openDashboardPage()">기록</button>` : ``}${canOperate() ? `<button class="ghost" onclick="location.hash='view=db'; renderDbPage();">선수 명단</button>` : ``}</div></section></div>`;
    }

    function openDashboardPage() {
      location.hash = "view=dashboard";
      if (!currentAuthUser) return renderLoginPage("대시보드는 로그인 후 이용할 수 있습니다.");
      if (!canViewDashboard()) return renderRestrictedPage("대시보드 권한 없음", "관리자가 대시보드 권한을 부여해야 합니다.");
      renderDashboardPage();
    }
    function openAdminPage() { location.hash = "view=admin"; renderAdminPage(); }


    function renderPermissionToggleV204({ uid, label, enabled, action, tone = "", disabled = false }) {
      const stateClass = enabled ? "on" : "off";
      const title = `${label} ${enabled ? "해제" : "부여"}`;
      return `<button type="button" class="permission-flag permission-toggle-v204 ${stateClass} ${escapeAttr(tone)}" ${disabled ? "disabled" : ""} title="${escapeAttr(title)}" onclick="${action}">${escapeHtml(label)} ${enabled ? "ON" : "OFF"}</button>`;
    }

    function renderPermissionCell(profile = {}, uid = "", adminCount = 0) {
      const flags = profilePermissionFlags(profile);
      const uidAttr = escapeAttr(uid);
      const isSelf = uid === currentAuthUser?.uid;
      const deleteBlock = accountDeleteBlockReasonV327(profile, uid, adminCount);
      const toggles = [
        renderPermissionToggleV204({ uid, label: "운영", enabled: flags.operate, action: flags.operate ? `revokeOperatePermission('${uidAttr}')` : `grantVenuePermission('${uidAttr}')` }),
        renderPermissionToggleV204({ uid, label: "대시보드", enabled: flags.dashboard, action: `setDashboardPermission('${uidAttr}', ${flags.dashboard ? "false" : "true"})` }),
        renderPermissionToggleV204({ uid, label: "관리자", enabled: flags.admin, tone: "admin", disabled: isSelf && flags.admin, action: flags.admin ? `demoteAdminToVenue('${uidAttr}')` : `grantAdminRole('${uidAttr}')` }),
        renderPermissionToggleV204({ uid, label: "중지", enabled: flags.suspended, tone: "danger", action: flags.suspended ? `unsuspendUser('${uidAttr}')` : `suspendUser('${uidAttr}')` }),
        `<button type="button" class="permission-flag permission-toggle-v204 permission-delete-v327 danger off" ${deleteBlock ? "disabled" : ""} title="${escapeAttr(deleteBlock || "계정 삭제")}" onclick="deleteUserAccountV327('${uidAttr}')">삭제</button>`
      ];
      return `<div class="admin-permission-stack-v186 admin-permission-stack-v204"><div class="permission-flags permission-flags-v204">${toggles.join("")}</div></div>`;
    }

    function renderApprovedCell(profile = {}) {
      const flags = profilePermissionFlags(profile);
      if (flags.admin) return "승인됨 · 관리자";
      if (flags.role === "venue" && flags.approved) return "승인됨 · 경기장";
      if (flags.suspended) return "중지됨";
      return "미승인";
    }

    function adminStatusToneV186(profile = {}) {
      const flags = profilePermissionFlags(profile);
      if (flags.admin) return { tone: "admin", label: "관리자", note: "전체 권한" };
      if (flags.suspended) return { tone: "danger", label: "중지", note: "접근 차단" };
      if (flags.role === "venue" && flags.approved && flags.operate) return { tone: "ok", label: "운영 가능", note: "경기장 운영" };
      if (flags.role === "venue" && flags.approved) return { tone: "soft", label: "조회 계정", note: "제한 권한" };
      return { tone: "warn", label: "승인 대기", note: "처리 필요" };
    }

    function renderAdminOverviewV186(items = []) {
      return `<section class="admin-overview-v186">${items.map(item => `<div class="admin-overview-item-v186 tone-${escapeAttr(item.tone || "soft")}"><small>${escapeHtml(item.label || "")}</small><strong>${escapeHtml(item.value || "")}</strong><span>${escapeHtml(item.note || "")}</span></div>`).join("")}</section>`;
    }

    function adminVenueTextV186(profile = {}) {
      return profile.venueName || profile.venueId || "미지정";
    }

    function renderAdminAccountCellV205(profile = {}) {
      return `<div class="admin-account-main-v186 admin-account-main-v205"><span class="admin-account-venue-v205">${escapeHtml(adminVenueTextV186(profile))}</span><strong>${escapeHtml(profile.email || "")}</strong></div>`;
    }

    function tagAdminRecordSourceV186(items = [], source = "record") {
      return (items || []).map(item => item && typeof item === "object" ? { ...item, adminSourceV186: item.adminSourceV186 || source } : item);
    }

    function renderAdminPage() {
      setUiSurfaceV149("admin-accounts");
      if (!isAdminUser()) return renderLoginPage("관리자 권한이 필요합니다.");
      document.body.classList.remove("tv-mode");
      app.innerHTML = `<div class="db-page admin-light-page admin-list-page-v177 admin-command-page-v186 app-shell-v212 admin-shell-v212">${renderUnifiedPageHeaderV173({ className: "admin-titlebar-v177", kicker: "ADMIN", title: "계정 · 경기장 관리", description: "경기장 계정 승인과 화면 접근 권한을 관리합니다." })}${renderAdminUnifiedToolbarV145("users")}<section class="card ui-panel-v212 admin-list-card-v177 admin-list-card-v186"><h2>불러오는 중</h2></section></div>`;
      const db = initFirebase();
      if (!db) return;
      db.ref(USER_PROFILE_PATH).get().then(snapshot => {
        const profiles = snapshot.val() || {};
        syncPublicVenuesFromProfiles(profiles);
        const rows = Object.entries(profiles).sort((a,b) => String(a[1].email || "").localeCompare(String(b[1].email || "")));
        const profileList = rows.map(([, p]) => p || {});
        const venueCount = new Set(profileList.map(p => normalizeKey(p.venueName || p.venueId || "")).filter(key => key && key !== "all")).size;
        const pendingCount = profileList.filter(p => {
          const flags = profilePermissionFlags(p);
          return !flags.admin && !flags.suspended && !(flags.role === "venue" && flags.approved);
        }).length;
        const suspendedCount = profileList.filter(p => profilePermissionFlags(p).suspended).length;
        const adminCount = profileList.filter(p => profilePermissionFlags(p).admin).length;
        const activeVenueCount = profileList.filter(p => {
          const flags = profilePermissionFlags(p);
          return flags.role === "venue" && flags.approved && !flags.suspended;
        }).length;
        const overviewHtml = renderAdminOverviewV186([
          { label: "승인 대기", value: `${pendingCount}개`, note: pendingCount ? "먼저 확인" : "대기 없음", tone: pendingCount ? "warn" : "ok" },
          { label: "운영 계정", value: `${activeVenueCount}개`, note: `${venueCount}곳 연결`, tone: "soft" },
          { label: "관리자", value: `${adminCount}개`, note: "전체 권한", tone: "admin" },
          { label: "중지", value: `${suspendedCount}개`, note: suspendedCount ? "접근 차단" : "차단 없음", tone: suspendedCount ? "danger" : "ok" }
        ]);
        const tableRows = rows.map(([uid, p]) => {
          const status = adminStatusToneV186(p);
          return `<tr class="admin-account-row-v177 admin-account-row-v186 tone-${escapeAttr(status.tone)}"><td data-label="계정" class="admin-primary-cell-v177">${renderAdminAccountCellV205(p)}</td><td data-label="상태"><span class="admin-status-text-v177 admin-status-v186 tone-${escapeAttr(status.tone)}">${escapeHtml(status.label)}</span></td><td data-label="권한" class="admin-permission-cell-v204">${renderPermissionCell(p, uid, adminCount)}</td></tr>`;
        }).join("") || `<tr class="admin-empty-row-v177"><td colspan="3">사용자가 없습니다.</td></tr>`;
        app.innerHTML = `<div class="db-page admin-light-page admin-list-page-v177 admin-command-page-v186 app-shell-v212 admin-shell-v212">${renderUnifiedPageHeaderV173({ className: "admin-titlebar-v177", kicker: "ADMIN", title: "계정 · 경기장 관리", description: "경기장 계정 승인과 화면 접근 권한을 관리합니다.", stats: [{ label: "계정", value: `${rows.length}개` }, { label: "경기장", value: `${venueCount}곳` }, { label: "승인 대기", value: `${pendingCount}개` }, { label: "중지", value: `${suspendedCount}개` }] })}${renderAdminUnifiedToolbarV145("users")}<main class="admin-workspace-v186 ui-workspace-v212 admin-workspace-v212">${overviewHtml}<section class="card ui-panel-v212 admin-list-card-v177 admin-list-card-v186"><div class="admin-list-head-v177 admin-list-head-v186"><div><h2>경기장 계정 리스트</h2><p class="meta">경기장명은 계정 위에 두고, 권한 칩은 맨 오른쪽에서 바로 변경합니다.</p></div><span class="pill">${rows.length}개 계정</span></div><div class="roster-table-wrap admin-table-wrap-v177"><table class="admin-table admin-table-v177 admin-table-v186 admin-account-table-v204"><thead><tr><th>계정</th><th>상태</th><th>권한</th></tr></thead><tbody>${tableRows}</tbody></table></div><p class="privacy-note admin-list-note-v177">현재 권한 칩을 누르면 해당 계정의 권한이 바로 반영됩니다.</p></section></main><div class="admin-build-mark">${escapeHtml(mini4wdBuildLabel())}</div></div>`;
      }).catch(error => alert(`사용자 목록 로드 실패: ${error.message || error}`));
    }

    /* v144 항목8: 어드민 경기 데이터 관리 — 전 경기장 대회 기록 조회 + 개별 삭제 */
    function formatRecordDateV144(record) {
      const iso = record.endedAtISO || record.createdAt || record.startedAtISO || "";
      if (!iso) return "-";
      const d = new Date(iso);
      if (isNaN(d.getTime())) return escapeHtml(String(iso));
      const p = n => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }

    function renderAdminMatchDataPage() {
      setUiSurfaceV149("admin-matches");
      if (!isAdminUser()) return renderLoginPage("관리자 권한이 필요합니다.");
      document.body.classList.remove("tv-mode");
      location.hash = "view=admin-matches";
      app.innerHTML = `<div class="db-page admin-light-page admin-list-page-v177 admin-command-page-v186 app-shell-v212 admin-shell-v212">${renderUnifiedPageHeaderV173({ className: "admin-titlebar-v177", kicker: "ADMIN", title: "대회 기록 관리", description: "전 경기장의 저장된 대회 기록을 불러오는 중입니다." })}${renderAdminUnifiedToolbarV145("matches")}<section class="card ui-panel-v212 admin-list-card-v177 admin-list-card-v186"><h2>불러오는 중</h2></section></div>`;
      const db = initFirebase();
      const local = (typeof loadLocalResultLogs === "function") ? loadLocalResultLogs() : [];
      if (!db) { renderAdminMatchDataWithRecords(tagAdminRecordSourceV186(local, "local")); return; }
      Promise.all([
        db.ref(RESULT_LOGS_PATH).get().then(s => flattenPrivateResultLogs(s.val() || {})).catch(() => []),
        db.ref(PUBLIC_HISTORY_PATH).get().then(s => s.val() ? Object.values(s.val()) : []).catch(() => [])
      ]).then(([priv, pub]) => {
        const merged = [
          ...tagAdminRecordSourceV186(local, "local"),
          ...tagAdminRecordSourceV186(priv, "private"),
          ...tagAdminRecordSourceV186(pub, "public")
        ].filter((item, idx, arr) => item && item.id && arr.findIndex(x => x && x.id === item.id) === idx);
        merged.sort((a, b) => String(b.endedAtISO || b.createdAt || "").localeCompare(String(a.endedAtISO || a.createdAt || "")));
        renderAdminMatchDataWithRecords(merged);
      }).catch(error => alert("경기 데이터 로드 실패: " + (error?.message || error)));
    }

    function renderAdminMatchDataWithRecords(records) {
      setUiSurfaceV149("admin-matches");
      const list = Array.isArray(records) ? records : [];
      const venueCount = new Set(list.map(record => normalizeKey(record.venueName || record.venueId || "")).filter(Boolean)).size;
      const classCount = new Set(list.map(record => normalizeRaceClassName(record.raceClass || "")).filter(Boolean)).size;
      const rowTotal = list.reduce((sum, record) => sum + (Array.isArray(record.rows) ? record.rows.length : 0), 0);
      const publicCount = list.filter(record => String(record.adminSourceV186 || "").toLowerCase() === "public").length;
      const privateCount = list.filter(record => String(record.adminSourceV186 || "").toLowerCase() === "private").length;
      const localCount = list.filter(record => String(record.adminSourceV186 || "").toLowerCase() === "local").length;
      const latestRecordText = list.length ? formatRecordDateV144(list[0]) : "-";
      const overviewHtml = renderAdminOverviewV186([
        { label: "총 기록", value: `${list.length}건`, note: `${rowTotal}행`, tone: "soft" },
        { label: "경기장", value: `${venueCount}곳`, note: `${classCount}개 클래스`, tone: "ok" },
        { label: "저장 기록", value: `${publicCount + privateCount}건`, note: localCount ? `로컬 ${localCount}건` : "Firebase 기록", tone: "admin" },
        { label: "최근 저장", value: latestRecordText, note: "최신순 정렬", tone: "soft" }
      ]);
      const rowsHtml = list.length
        ? list.map(record => {
            const rowCount = Array.isArray(record.rows) ? record.rows.length : 0;
            return `<tr class="admin-record-row-v177 admin-record-row-v186">
              <td data-label="대회" class="admin-primary-cell-v177"><div class="admin-record-main-v186"><strong>${escapeHtml(record.tournamentName || "(이름 없음)")}</strong></div></td>
              <td data-label="경기장">${escapeHtml(record.venueName || record.venueId || "-")}</td>
              <td data-label="클래스">${escapeHtml(record.raceClass || "-")}</td>
              <td data-label="저장 시각">${escapeHtml(formatRecordDateV144(record))}</td>
              <td data-label="기록행" class="admin-number-cell-v177">${rowCount}</td>
              <td data-label="관리" class="admin-action-cell-v177"><button type="button" class="danger" data-app-action="delete-admin-tournament-record" data-record-id="${escapeAttr(record.id)}" data-venue-id="${escapeAttr(record.venueId || "")}">삭제</button></td>
            </tr>`;
          }).join("")
        : `<tr class="admin-empty-row-v177"><td colspan="6">저장된 경기 기록이 없습니다.</td></tr>`;
      app.innerHTML = `<div class="db-page admin-light-page admin-list-page-v177 admin-command-page-v186 app-shell-v212 admin-shell-v212">${renderUnifiedPageHeaderV173({ className: "admin-titlebar-v177", kicker: "ADMIN", title: "대회 기록 관리", description: "전 경기장의 저장된 대회 기록을 조회하고 정리합니다.", stats: [{ label: "대회 기록", value: `${list.length}건` }, { label: "경기장", value: `${venueCount}곳` }, { label: "클래스", value: `${classCount}개` }, { label: "기록행", value: `${rowTotal}행` }] })}${renderAdminUnifiedToolbarV145("matches")}<main class="admin-workspace-v186 ui-workspace-v212 admin-workspace-v212">${overviewHtml}<section class="card ui-panel-v212 admin-list-card-v177 admin-list-card-v186"><div class="admin-list-head-v177 admin-list-head-v186"><div><h2>대회 기록 리스트</h2><p class="meta">기록행 수와 저장 시각을 기준으로 기록을 정리합니다.</p></div><span class="pill">${list.length}건</span></div><div class="roster-table-wrap admin-table-wrap-v177"><table class="admin-table admin-table-v177 admin-table-v186"><thead><tr><th>대회</th><th>경기장</th><th>클래스</th><th>저장 시각</th><th style="text-align:right;">기록행</th><th>관리</th></tr></thead><tbody>${rowsHtml}</tbody></table></div><p class="privacy-note admin-list-note-v177">삭제 시 관리자 보관 기록(privateResultLogs), 공개 기록(publicHistory), 로컬 기록에서 함께 제거됩니다. 되돌릴 수 없습니다.</p></section></main><div class="admin-build-mark">${escapeHtml(mini4wdBuildLabel())}</div></div>`;
    }

    async function deleteAdminTournamentRecord(id, venueId, { confirmText = "", afterDelete = null } = {}) {
      if (!isAdminUser() || !id) return false;
      if (!confirm(confirmText || "이 경기 기록을 삭제할까요?\n관리자 보관·공개·로컬 기록에서 모두 제거되며 되돌릴 수 없습니다.")) return false;
      const db = initFirebase();
      if (!db || !currentAuthUser) {
        alert("서버 연결을 확인할 수 없어 기록을 삭제하지 않았습니다. 연결 후 다시 시도하세요.");
        return false;
      }
      try {
        const tasks = [];
        if (venueId) tasks.push(db.ref(`${RESULT_LOGS_PATH}/${venueId}/${id}`).remove());
        tasks.push(db.ref(`${PUBLIC_HISTORY_PATH}/${id}`).remove());
        await Promise.all(tasks);
        const local = (typeof loadLocalResultLogs === "function" ? loadLocalResultLogs() : []).filter(item => item && item.id !== id);
        if (!safeSetItem(LOCAL_RESULT_LOGS_KEY, JSON.stringify(local))) throw new Error("브라우저 로컬 기록을 갱신하지 못했습니다.");
        if (typeof afterDelete === "function") afterDelete(); else renderAdminMatchDataPage();
        return true;
      } catch (error) {
        console.warn("admin tournament record delete failed", error);
        alert("경기 기록 삭제를 완료하지 못했습니다. 새로고침 후 다시 시도하세요.\n" + (error?.message || String(error)));
        return false;
      }
    }
    try {
      window.renderAdminMatchDataPage = renderAdminMatchDataPage;
      window.deleteAdminTournamentRecord = deleteAdminTournamentRecord;
    } catch (error) {}

    async function fetchUserProfileForAdmin(uid) {
      const db = initFirebase();
      const snap = await db.ref(`${USER_PROFILE_PATH}/${uid}`).get();
      return { db, profile: snap.val() || {} };
    }

    async function grantVenuePermission(uid) {
      if (!isAdminUser()) return;
      const { db, profile } = await fetchUserProfileForAdmin(uid);
      let venueName = profile.venueName && profile.venueName !== '전체' ? profile.venueName : '';
      const venue = await chooseVenueV310('운영 권한을 부여할 경기장', venueName);
      if (!venue) return;
      const permissions = { ...(profile.permissions || {}), operate: true, dashboard: profile.permissions?.dashboard !== false };
      await db.ref(`${USER_PROFILE_PATH}/${uid}`).update({ role: 'venue', approved: true, venueName: venue.venueName, venueId: venue.venueId, permissions, approvedAt: new Date().toISOString() });
      renderAdminPage();
    }

    async function revokeOperatePermission(uid) {
      if (!isAdminUser() || !confirm('운영 권한을 해제할까요?')) return;
      const { db, profile } = await fetchUserProfileForAdmin(uid);
      const permissions = { ...(profile.permissions || {}), operate: false };
      await db.ref(`${USER_PROFILE_PATH}/${uid}`).update({ role: 'venue', approved: true, permissions });
      renderAdminPage();
    }

    async function setDashboardPermission(uid, enabled) {
      if (!isAdminUser()) return;
      const { db, profile } = await fetchUserProfileForAdmin(uid);
      const permissions = { ...(profile.permissions || {}), dashboard: Boolean(enabled), operate: profile.permissions?.operate !== false };
      const updates = { permissions };
      if (!profile.role || profile.role === 'pending') {
        const venue = await chooseVenueV310('대시보드 권한을 줄 경기장', profile.venueName || '');
        if (!venue) return;
        updates.role = 'venue';
        updates.approved = true;
        updates.venueName = venue.venueName;
        updates.venueId = venue.venueId;
      }
      await db.ref(`${USER_PROFILE_PATH}/${uid}`).update(updates);
      renderAdminPage();
    }

    async function grantAdminRole(uid) {
      if (!isAdminUser() || !confirm('관리자 권한을 부여할까요?')) return;
      const { db } = await fetchUserProfileForAdmin(uid);
      await db.ref(`${USER_PROFILE_PATH}/${uid}`).update({ role: 'admin', approved: true, venueName: '전체', venueId: 'all', permissions: { operate: true, dashboard: true }, approvedAt: new Date().toISOString() });
      renderAdminPage();
    }

    async function demoteAdminToVenue(uid) {
      if (!isAdminUser()) return;
      if (uid === currentAuthUser?.uid) return alert('현재 로그인한 본인 계정의 관리자 권한은 여기서 해제할 수 없습니다.');
      const { db, profile } = await fetchUserProfileForAdmin(uid);
      let venueName = profile.venueName && profile.venueName !== '전체' ? profile.venueName : '';
      const venue = await chooseVenueV310('관리자 해제 후 부여할 경기장', venueName);
      if (!venue) return;
      await db.ref(`${USER_PROFILE_PATH}/${uid}`).update({ role: 'venue', approved: true, venueName: venue.venueName, venueId: venue.venueId, permissions: { operate: true, dashboard: true } });
      renderAdminPage();
    }

    /* v327: 계정 삭제. 본인·대표 관리자 이메일·마지막 관리자는 지울 수 없다.
       userProfiles와 레거시 users 노드만 지우며, 로그인 계정 자체는 남아 다시 로그인하면 승인 대기로 돌아온다. */
    function accountDeleteBlockReasonV327(profile = {}, uid = "", adminCount = 0) {
      if (!uid) return "계정 정보가 없습니다.";
      if (uid === currentAuthUser?.uid) return "현재 로그인한 본인 계정은 삭제할 수 없습니다.";
      if (ADMIN_EMAILS.includes(String(profile.email || "").toLowerCase())) return "대표 관리자 계정은 삭제할 수 없습니다.";
      if (profilePermissionFlags(profile).admin && adminCount <= 1) return "마지막 관리자는 삭제할 수 없습니다.";
      return "";
    }

    async function deleteUserAccountV327(uid) {
      if (!isAdminUser() || !uid) return;
      const db = initFirebase();
      if (!db) return;
      try {
        const profiles = (await db.ref(USER_PROFILE_PATH).get()).val() || {};
        const profile = profiles[uid];
        if (!profile) { alert('이미 삭제된 계정입니다.'); renderAdminPage(); return; }
        const adminCount = Object.values(profiles).filter(p => profilePermissionFlags(p || {}).admin).length;
        const blocked = accountDeleteBlockReasonV327(profile, uid, adminCount);
        if (blocked) { alert(blocked); return; }
        const who = [profile.venueName, profile.email].filter(Boolean).join(' · ') || uid;
        const roleText = profilePermissionFlags(profile).admin ? '관리자 ' : '';
        if (!confirm(`${roleText}계정을 삭제할까요?\n${who}\n\n삭제하면 모든 권한이 사라집니다. 이 사람이 다시 로그인하면 승인 대기로 돌아옵니다.`)) return;
        await db.ref().update({ [`${USER_PROFILE_PATH}/${uid}`]: null, [`users/${uid}`]: null });
        renderAdminPage();
      } catch (error) {
        alert(`계정 삭제 실패: ${error?.message || error}`);
      }
    }

    async function suspendUser(uid) {
      if (!isAdminUser() || !confirm('이 계정을 중지할까요?')) return;
      const { db } = await fetchUserProfileForAdmin(uid);
      await db.ref(`${USER_PROFILE_PATH}/${uid}`).update({ role: 'suspended', approved: false, permissions: { operate: false, dashboard: false } });
      renderAdminPage();
    }

    async function unsuspendUser(uid) {
      if (!isAdminUser()) return;
      const { db, profile } = await fetchUserProfileForAdmin(uid);
      const hasVenue = profile.venueName && profile.venueName !== '전체' && profile.venueId && profile.venueId !== 'all';
      const venue = hasVenue ? { venueName: profile.venueName, venueId: profile.venueId } : await chooseVenueV310('중지 해제 후 지정할 경기장', '');
      if (!venue) return;
      await db.ref(`${USER_PROFILE_PATH}/${uid}`).update({ role: 'venue', approved: true, venueName: venue.venueName, venueId: venue.venueId, permissions: { operate: false, dashboard: false } });
      renderAdminPage();
    }

    function getRosterStorageKey() {
      return `${ROSTER_KEY}_${currentVenueId()}`;
    }

    function loadRoster() {
      try {
        const raw = localStorage.getItem(getRosterStorageKey()) || localStorage.getItem(ROSTER_KEY);
        const data = raw ? JSON.parse(raw) : [];
        return Array.isArray(data) ? data.map(normalizeRosterPlayer) : [];
      } catch (error) { return []; }
    }

    function normalizeRosterPlayer(player) {
      const realName = String(player.realName || "").trim();
      const contact = String(player.contact || "").trim();
      const team = String(player.team || "").trim();
      const nickname = String(player.nickname || player.name || realName || "").trim();
      const id = player.id ? String(player.id) : rosterIdentityId(realName, contact, nickname, team);
      const contactStatus = contactStatusOf({ contact });
      const venueId = player.venueId ? String(player.venueId) : currentVenueId();
      const venueName = player.venueName ? String(player.venueName) : currentVenueName();
      return { ...player, id, realName, contact, contactStatus, name: nickname, team, nickname, memo: String(player.memo || "").trim(), favorite: Boolean(player.favorite), active: player.active !== false, venueId, venueName, createdAt: player.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
    }

    function rosterRecordKey(player) {
      if (typeof player === "string") return player;
      if (!player) return "";
      return `${player.venueId || currentVenueId()}::${player.id}`;
    }

    function rosterKeyMatches(player, key) {
      if (!player) return false;
      if (String(key || "").includes("::")) return rosterRecordKey(player) === key;
      return String(player.id) === String(key);
    }

    function getRosterPlayerByKey(key, roster = loadRoster()) {
      return roster.find(player => rosterKeyMatches(player, key));
    }

    /* v329: per-venue player number (#1, #2, ...). Numbers are never reused after a delete:
       venues/{venueId}/playerSeq (and a local copy) keep the highest number handed out.
       Existing players without a number get one in registration order. */
    const PLAYER_SEQ_KEY_V329 = "mini4wdPlayerSeq";

    function playerNoOfV329(player) {
      const n = Number(player?.no);
      return Number.isInteger(n) && n > 0 ? n : 0;
    }

    function readPlayerSeqV329(venueId) {
      const n = Number(localStorage.getItem(`${PLAYER_SEQ_KEY_V329}_${venueId}`) || 0);
      return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }

    function notePlayerSeqV329(venueId, value) {
      const n = Math.floor(Number(value) || 0);
      if (!venueId || n <= readPlayerSeqV329(venueId)) return;
      safeSetItem(`${PLAYER_SEQ_KEY_V329}_${venueId}`, String(n));
    }

    function assignPlayerNumbersV329(players) {
      const byVenue = new Map();
      (players || []).forEach(player => {
        if (!player) return;
        const venueId = String(player.venueId || currentVenueId());
        if (!byVenue.has(venueId)) byVenue.set(venueId, []);
        byVenue.get(venueId).push(player);
      });
      const changed = [];
      byVenue.forEach((list, venueId) => {
        const ordered = list.slice().sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
        let top = readPlayerSeqV329(venueId);
        ordered.forEach(player => { top = Math.max(top, playerNoOfV329(player)); });
        const seen = new Set();
        ordered.forEach(player => {
          const n = playerNoOfV329(player);
          if (n && !seen.has(n)) { seen.add(n); return; }
          top += 1;
          player.no = top;
          seen.add(top);
          changed.push(player);
        });
        notePlayerSeqV329(venueId, top);
      });
      return changed;
    }

    function pushPlayerSeqV329(players) {
      const db = initFirebase();
      if (!db || !currentAuthUser) return;
      const tops = new Map();
      (players || []).forEach(player => {
        const venueId = String(player?.venueId || currentVenueId());
        const n = playerNoOfV329(player);
        if (n > (tops.get(venueId) || 0)) tops.set(venueId, n);
      });
      tops.forEach((top, venueId) => {
        db.ref(`venues/${venueId}/playerSeq`).transaction(current => ((Number(current) || 0) >= top ? undefined : top))
          .catch(error => console.warn("player number counter save failed", error));
      });
    }

    function findRosterByNoV329(no, roster = loadRoster()) {
      const n = Number(no);
      if (!Number.isInteger(n) || n <= 0) return null;
      const member = memberAsRosterV331(n);
      if (member) return member;
      const venueId = currentVenueId();
      return roster.find(player => player.active && playerNoOfV329(player) === n && (!isAdminUser() || String(player.venueId || "") === venueId))
        || roster.find(player => player.active && playerNoOfV329(player) === n)
        || null;
    }

    // "#12 번개/팀", "#12", or a line that is only a number ("12") → { no, rest }
    function splitPlayerNoV329(text) {
      const value = String(text || "").trim();
      let m = value.match(/^#\s*(\d{1,4})(?:\s+|$)(.*)$/);
      if (m) return { no: Number(m[1]), rest: m[2].trim() };
      m = value.match(/^(\d{1,4})$/);
      if (m) return { no: Number(m[1]), rest: "" };
      return null;
    }

    function playerNoBadgeV329(player) {
      const n = playerNoOfV329(player);
      return n ? `<span class="player-no-v329">#${n}</span>` : "";
    }

    /* v331: player members from the sign-up site (join/). Member numbers are shared by every venue (1001+),
       members are not copied into venue rosters: they are read from members/ and linked by "#1024".
       A member can only be put in a tournament after checking in today (checkins/{venueId}/{YYYY-MM-DD KST})
       from the venue QR. Real names (memberPrivate) are readable by admins only. */
    const MEMBER_FIRST_NO_V331 = 1001;
    var memberCacheV331 = {};
    var memberRealNamesV331 = {};
    var memberCheckinsV331 = {};
    var memberLoadedV331 = false;
    var memberSyncKeyV331 = "";
    var memberSyncOffV331 = [];

    function memberTodayKeyV331() {
      return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
    }

    function stopMemberSyncV331() {
      memberSyncOffV331.forEach(off => { try { off(); } catch (error) { /* ignore */ } });
      memberSyncOffV331 = [];
      memberSyncKeyV331 = "";
      memberLoadedV331 = false;
      memberCacheV331 = {};
      memberRealNamesV331 = {};
      memberCheckinsV331 = {};
    }

    function ensureMemberSyncV331() {
      const db = initFirebase();
      if (!db || !currentAuthUser || !canOperate()) return;
      const venueId = currentVenueId();
      const key = `${currentAuthUser.uid}|${venueId}|${memberTodayKeyV331()}|${isAdminUser() ? "a" : "v"}`;
      if (memberSyncKeyV331 === key) return;
      stopMemberSyncV331();
      memberSyncKeyV331 = key;
      const watch = (path, apply) => {
        const ref = db.ref(path);
        const handler = snapshot => { if (memberSyncKeyV331 === key) { apply(snapshot.val() || {}); refreshMemberViewsV331(); } };
        ref.on("value", handler, error => console.warn(`${path} read failed`, error));
        memberSyncOffV331.push(() => ref.off("value", handler));
      };
      watch("members", value => { memberCacheV331 = value; memberLoadedV331 = true; });
      if (isAdminUser()) watch("memberPrivate", value => { memberRealNamesV331 = value; });
      if (venueId) watch(`checkins/${venueId}/${memberTodayKeyV331()}`, value => { memberCheckinsV331 = value; });
    }

    function isMemberNoV331(no) {
      const n = Number(no);
      return Number.isInteger(n) && n >= MEMBER_FIRST_NO_V331;
    }

    function memberAsRosterV331(no) {
      const n = Number(no);
      const member = isMemberNoV331(n) ? memberCacheV331[n] : null;
      if (!member) return null;
      const todayNick = String(memberCheckinsV331[n]?.nickname || member.nickname || "");
      return {
        id: `m${n}`, no: n, memberNo: n, nickname: todayNick, name: todayNick,
        realName: String(memberRealNamesV331[n]?.realName || ""), team: String(member.team || ""), contact: "", contactStatus: "missing", active: true,
        venueId: currentVenueId(), venueName: currentVenueName(), absentV331: !memberCheckinsV331[n]
      };
    }

    function memberFamilyKeyV334(id) {
      const no = memberNoFromIdV331(id);
      const member = no ? memberCacheV331[no] : null;
      if (!member) return "";
      return `fam${member.parentNo || no}`;
    }

    function memberNoFromIdV331(id) {
      const m = String(id || "").match(/^m(\d{4,7})$/);
      return m && isMemberNoV331(m[1]) ? Number(m[1]) : 0;
    }

    // "#1031" lines for members who have not checked in today (or member data that has not loaded yet).
    function memberEntryProblemsV331(text = state.inputText) {
      const absent = [];
      const unknown = [];
      parseQuickListV315(text).entries.forEach(entry => {
        if (!entry.no || !isMemberNoV331(entry.no)) return;
        if (!memberLoadedV331 || entry.unknownNo) unknown.push(entry);
        else if (entry.absent) absent.push(entry);
      });
      return { absent, unknown };
    }

    function memberStartErrorV331() {
      const { absent, unknown } = memberEntryProblemsV331();
      if (absent.length) return `오늘 참석을 안 누른 회원이 있어요: ${absent.map(entry => `#${entry.no} ${entry.name}`).join(", ")}. 회원은 경기장 QR로 참석을 눌러야 경기에 나갈 수 있어요.`;
      if (unknown.length) return memberLoadedV331
        ? `없는 회원번호예요: ${unknown.map(entry => `#${entry.no}`).join(", ")}`
        : "회원 정보를 아직 못 불러왔어요. 잠시 뒤 다시 시작하세요.";
      return "";
    }

    function renderMemberCheckinPanelV331() {
      ensureMemberSyncV331();
      ensureMembersStyleV382();
      const today = Object.entries(memberCheckinsV331 || {})
        .map(([no, item]) => ({ no: Number(no), at: Number(item?.at) || 0, nickname: String(item?.nickname || memberCacheV331[no]?.nickname || "") }))
        .filter(item => isMemberNoV331(item.no))
        .sort((a, b) => a.at - b.at);
      const inList = new Set(parseQuickListV315(state.inputText).entries.filter(entry => entry.no).map(entry => Number(entry.no)));
      const waiting = today.filter(item => !inList.has(item.no));
      // v382: a checked-in member joins the list only when the operator presses it after the car inspection.
      const chips = today.map(item => inList.has(item.no)
        ? `<span class="chip-v315 member-chip-v331 is-in">#${item.no} ${escapeHtml(item.nickname)} ✓</span>`
        : `<button type="button" class="chip-v315 member-chip-v331 member-wait-v382" onclick="joinMemberV382(${item.no})">🔍 #${item.no} ${escapeHtml(item.nickname)} · 검차 OK 누르기</button>`).join("");
      return `<div class="member-checkin-v331" id="memberCheckinV331">
        <div class="member-checkin-head-v331"><b>오늘 참석 ${today.length}명 · 경기 참가 ${today.length - waiting.length}명</b>${waiting.length > 1 ? `<button type="button" class="ghost" onclick="joinAllWaitingV382()">대기 ${waiting.length}명 모두 참가</button>` : ""}<button type="button" class="ghost" onclick="openMembersPageV382()">회원관리</button><button type="button" class="ghost" onclick="openMemberScanV338()">QR 찍어 참석</button><button type="button" class="ghost" onclick="openCheckinQrV331()">참석 QR</button></div>
        ${chips ? `<div class="chips-v315">${chips}</div>` : `<div class="hint">회원이 참석하면 여기 나와요. 검차를 마치고 이름을 누르면 경기 참가 명단에 들어가요.</div>`}
      </div>`;
    }

    function refreshMemberViewsV331() {
      const panel = document.getElementById("memberCheckinV331");
      if (panel) {
        const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
        if (!typing && String(state.tournament?.status || "draft") === "draft" && typeof renderOperator === "function") renderOperator();
        else panel.outerHTML = renderMemberCheckinPanelV331();
      }
      const card = document.getElementById("memberCardV331");
      if (card) card.outerHTML = renderMemberCardV331();
      refreshMembersPageV382();
    }

    /* v335: a member who checks in goes into the draft participant list by themselves, once per venue and day.
       A member the operator removes is not added back (the "+" chip in the check-in panel re-adds them). */
    // v336: a member may pick a nickname for the day when checking in; the line uses it, the member number keeps the ranking together.
    function memberLineV336(no) {
      const member = memberCacheV331[no] || {};
      const nickname = String(memberCheckinsV331[no]?.nickname || member.nickname || "");
      const line = `#${no} ${nickname}`.trim();
      return member.team ? `${line}/${member.team}` : line;
    }

    function memberCheckinUrlV331(venueId, key, venueName) {
      const base = location.origin + location.pathname.replace(/[^/]*$/, "");
      const params = new URLSearchParams({ v: venueId, k: key, n: venueName || venueId });
      return `${base}join/#${params.toString()}`;
    }

    function randomCheckinKeyV331() {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, b => chars[b % chars.length]).join("");
    }

    function loadQrLibV331() {
      if (window.qrcode) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
        script.crossOrigin = "anonymous";
        script.onload = () => (window.qrcode ? resolve() : reject(new Error("qrcode missing")));
        script.onerror = () => reject(new Error("qrcode load failed"));
        document.head.appendChild(script);
      });
    }

    async function openCheckinQrV331(renew = false) {
      const db = initFirebase();
      const venueId = currentVenueId();
      const venueName = currentVenueName();
      if (!db || !currentAuthUser || !venueId) return showError("경기장 계정으로 로그인해야 참석 QR을 만들 수 있어요.");
      if (renew && !confirm("QR을 새로 만들면 예전에 붙인 QR로는 참석할 수 없어요. 새로 만들까요?")) return;
      const win = window.open("", "_blank");
      try {
        const ref = db.ref(`venueCheckin/${venueId}`);
        let key = renew ? "" : String((await ref.get()).val()?.key || "");
        if (!key) {
          key = randomCheckinKeyV331();
          await ref.set({ key, updatedAt: firebase.database.ServerValue.TIMESTAMP });
        }
        const url = memberCheckinUrlV331(venueId, key, venueName);
        if (!win) return prompt("팝업이 막혔어요. 이 주소로 QR을 만들어 주세요.", url);
        let svg = "";
        try {
          await loadQrLibV331();
          const qr = window.qrcode(0, "M");
          qr.addData(url);
          qr.make();
          svg = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
        } catch (error) {
          console.warn("QR library failed", error);
        }
        win.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(venueName)} 참석 QR</title>
          <style>body{font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:32px;color:#111}h1{font-size:34px;margin:0 0 6px}p{font-size:20px;margin:6px 0}#qr svg{width:min(78vw,420px);height:auto}small{color:#666;word-break:break-all}.no-print{margin-top:20px}@media print{.no-print{display:none}}</style></head>
          <body><h1>${escapeHtml(venueName)}</h1><p><b>선수 참석</b> · 휴대폰 카메라로 찍으세요</p><div id="qr">${svg || "QR을 못 만들었어요. 아래 주소로 들어오세요."}</div>
          <p>회원이 아니면 찍은 뒤 가입하고 참석을 눌러요.</p><small>${escapeHtml(url)}</small>
          <div class="no-print"><button onclick="print()" style="font-size:18px;padding:10px 22px">인쇄</button></div></body></html>`);
        win.document.close();
      } catch (error) {
        if (win) win.close();
        console.warn("check-in QR failed", error);
        showError("참석 QR을 만들지 못했어요. Firebase 규칙이 올라가 있는지 확인하세요.");
      }
    }

    /* v338: the operator scans a member's personal QR (join/#m=1024) with the camera to check them in.
       Uses BarcodeDetector where the browser has it, otherwise jsQR. Operators already may write checkins/{venueId}. */
    var memberScanV338 = null;

    // v339: "#m=1024&n=오늘닉" carries a nickname for the day.
    function memberQrNickV339(text) {
      const m = String(text || "").match(/[#&?]n=([^&#\s]+)/);
      if (!m) return "";
      let nick = "";
      try { nick = decodeURIComponent(m[1]); } catch (error) { nick = ""; }
      return nick.replace(/\s+/g, " ").trim().slice(0, 20);
    }

    function memberNoFromQrTextV338(text) {
      const value = String(text || "");
      const m = value.match(/[#&?]m=(\d{4,7})\b/) || value.match(/^MTM-MEMBER:(\d{4,7})$/);
      return m && isMemberNoV331(m[1]) ? Number(m[1]) : 0;
    }

    function loadJsQrV338() {
      if (window.jsQR) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";
        script.crossOrigin = "anonymous";
        script.onload = () => (window.jsQR ? resolve() : reject(new Error("jsQR missing")));
        script.onerror = () => reject(new Error("jsQR load failed"));
        document.head.appendChild(script);
      });
    }

    async function checkInMemberByOperatorV338(no, todayNick = "") {
      const db = initFirebase();
      const venueId = currentVenueId();
      const member = memberCacheV331[no];
      if (!member) return { ok: false, message: `#${no} 회원을 찾지 못했어요.` };
      const nickname = String(todayNick || member.nickname || "");
      const existing = memberCheckinsV331[no];
      if (existing && (!todayNick || existing.nickname === todayNick)) return { ok: true, message: `#${no} ${existing.nickname || member.nickname || ""} 이미 참석했어요.` };
      if (!db || !venueId) return { ok: false, message: "경기장 계정으로 로그인해야 해요." };
      const path = `checkins/${venueId}/${memberTodayKeyV331()}/${no}`;
      if (existing) {
        await db.ref(`${path}/nickname`).set(nickname);
        renameDraftMemberLineV339(no, nickname);
        return { ok: true, message: `✓ #${no} 오늘 닉네임 ${nickname}` };
      }
      await db.ref(path).set({ ownerUid: String(member.ownerUid || ""), nickname, by: "operator", at: firebase.database.ServerValue.TIMESTAMP });
      return { ok: true, message: `✓ #${no} ${nickname} 참석` };
    }

    // An already-listed member who shows a QR with a new nickname for the day gets the new name in the draft list.
    function renameDraftMemberLineV339(no, nickname) {
      if (String(state.tournament?.status || "draft") !== "draft") return;
      const entries = parseQuickListV315(state.inputText).entries;
      let changed = false;
      const lines = entries.map(entry => {
        if (Number(entry.no) !== Number(no)) return entry.line;
        changed = true;
        return entry.team ? `#${no} ${nickname}/${entry.team}` : `#${no} ${nickname}`;
      });
      if (!changed) return;
      state.inputText = lines.join("\n");
      saveLiveState();
    }

    function closeMemberScanV338() {
      const scan = memberScanV338;
      memberScanV338 = null;
      if (!scan) return;
      scan.stopped = true;
      try { scan.stream?.getTracks().forEach(track => track.stop()); } catch (error) { /* ignore */ }
      scan.overlay?.remove();
    }

    async function openMemberScanV338() {
      if (memberScanV338) return;
      ensureMemberSyncV331();
      if (!navigator.mediaDevices?.getUserMedia) return showError("이 브라우저에서는 카메라를 쓸 수 없어요. 회원번호를 #1024처럼 넣어 주세요.");
      const overlay = document.createElement("div");
      overlay.className = "member-scan-v338";
      overlay.innerHTML = `<div class="member-scan-box-v338"><div class="member-scan-head-v338"><b>선수 QR 찍기</b><button type="button" class="ghost" data-scan-close>닫기</button></div>
        <video playsinline muted></video><div class="member-scan-msg-v338" aria-live="polite">카메라를 켜는 중…</div>
        <div class="hint">선수 회원증 QR을 화면 가운데에 비춰 주세요. 여러 명을 이어서 찍을 수 있어요.</div></div>`;
      document.body.appendChild(overlay);
      overlay.querySelector("[data-scan-close]").addEventListener("click", closeMemberScanV338);
      const scan = { overlay, stream: null, stopped: false, last: {} };
      memberScanV338 = scan;
      const msg = overlay.querySelector(".member-scan-msg-v338");
      const video = overlay.querySelector("video");
      try {
        scan.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (scan.stopped) return closeMemberScanV338();
        video.srcObject = scan.stream;
        await video.play();
      } catch (error) {
        msg.textContent = "카메라를 못 켰어요. 브라우저에서 카메라를 허용해 주세요.";
        return;
      }
      let detector = null;
      try { if ("BarcodeDetector" in window) detector = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch (error) { detector = null; }
      if (!detector) {
        try { await loadJsQrV338(); } catch (error) { msg.textContent = "QR 읽기 도구를 못 불러왔어요. 인터넷 연결을 확인해 주세요."; return; }
      }
      msg.textContent = "QR을 비춰 주세요.";
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const tick = async () => {
        if (scan.stopped) return;
        let text = "";
        try {
          if (video.readyState >= 2) {
            if (detector) {
              const codes = await detector.detect(video);
              text = codes[0]?.rawValue || "";
            } else {
              const w = video.videoWidth, h = video.videoHeight;
              const scale = Math.min(1, 640 / Math.max(w, h));
              canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
              text = window.jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.data || "";
            }
          }
        } catch (error) { text = ""; }
        const no = memberNoFromQrTextV338(text);
        const now = Date.now();
        if (text && !no && now - (scan.last.bad || 0) > 2500) { scan.last.bad = now; msg.textContent = "선수 회원 QR이 아니에요."; }
        if (no && now - (scan.last[no] || 0) > 4000) {
          scan.last[no] = now;
          try {
            const result = await checkInMemberByOperatorV338(no, memberQrNickV339(text));
            msg.textContent = result.message;
            msg.classList.toggle("is-ok", result.ok);
            if (result.ok && navigator.vibrate) navigator.vibrate(80);
          } catch (error) {
            console.warn("operator check-in failed", error);
            msg.textContent = "참석 저장에 실패했어요. 다시 찍어 주세요.";
            msg.classList.remove("is-ok");
          }
        }
        setTimeout(tick, 250);
      };
      tick();
    }

    /* v382: 회원관리 page (#view=members). One search box finds members by number, nickname, team or real name;
       admins register new members here; and at the inspection table the operator presses "검차 OK · 경기 참가",
       which checks the member in for today, marks the car inspected and puts them on the draft participant list.
       Checking in alone (member QR) no longer adds anyone to the list. */
    let membersSearchV382 = "";
    function openMembersPageV382() {
      if (location.hash === "#view=members") { renderMembersPageV382(); return; }
      location.hash = "view=members";
    }
    function memberInListV382(no) {
      return parseQuickListV315(state.inputText).entries.some(entry => Number(entry.no) === Number(no));
    }
    function memberStatusV382(no) {
      const record = memberCheckinsV331[no];
      if (memberInListV382(no)) return "joined";
      if (record) return "waiting";
      return "none";
    }
    async function joinMemberV382(no) {
      no = Number(no);
      const member = memberCacheV331[no];
      if (!member) return showError(`#${no} 회원을 찾지 못했어요.`);
      const draft = String(state.tournament?.status || "draft") === "draft";
      if (!draft) return showError("대회가 이미 시작됐어요. 경기 화면의 '선수 빼기·추가'로 넣어 주세요.");
      try {
        const result = await checkInMemberByOperatorV338(no);
        if (!result.ok) return showError(result.message);
        const db = initFirebase();
        const venueId = currentVenueId();
        if (db && venueId) await db.ref(`checkins/${venueId}/${memberTodayKeyV331()}/${no}/inspected`).set(true);
        memberCheckinsV331[no] = { ...(memberCheckinsV331[no] || { nickname: member.nickname || "", at: Date.now() }), inspected: true };
      } catch (error) {
        console.warn("member join failed", error);
        return showError("참가 저장에 실패했어요. 인터넷을 확인하고 다시 눌러 주세요.");
      }
      if (!memberInListV382(no)) {
        const lines = parseQuickListV315(state.inputText).entries.map(entry => entry.line);
        lines.push(memberLineV336(no));
        state.inputText = lines.join("\n");
        saveLiveState();
      }
      refreshMemberViewsV331();
    }
    async function joinAllWaitingV382() {
      const waiting = Object.keys(memberCheckinsV331 || {}).map(Number).filter(no => memberCacheV331[no] && !memberInListV382(no))
        .sort((a, b) => (memberCheckinsV331[a]?.at || 0) - (memberCheckinsV331[b]?.at || 0));
      for (const no of waiting) await joinMemberV382(no);
    }
    async function leaveMemberV382(no) {
      no = Number(no);
      if (String(state.tournament?.status || "draft") !== "draft") return showError("대회가 이미 시작됐어요. 경기 화면의 '선수 빼기·추가'를 쓰세요.");
      state.inputText = parseQuickListV315(state.inputText).entries.filter(entry => Number(entry.no) !== no).map(entry => entry.line).join("\n");
      saveLiveState();
      const db = initFirebase();
      const venueId = currentVenueId();
      if (memberCheckinsV331[no]) memberCheckinsV331[no] = { ...memberCheckinsV331[no], inspected: false };
      try { if (db && venueId && memberCheckinsV331[no]) await db.ref(`checkins/${venueId}/${memberTodayKeyV331()}/${no}/inspected`).set(null); } catch (error) { console.warn("inspection clear failed", error); }
      refreshMemberViewsV331();
    }
    function setMembersSearchV382(value) {
      membersSearchV382 = String(value || "");
      const list = document.getElementById("mpListV382");
      if (list) list.outerHTML = renderMembersListV382();
    }
    function membersFilteredV382() {
      const admin = isAdminUser();
      const q = membersSearchV382.trim().replace(/^#/, "").toLowerCase();
      const all = Object.entries(memberCacheV331 || {}).map(([no, item]) => ({ no: Number(no), ...item })).filter(item => isMemberNoV331(item.no));
      const rank = item => ({ waiting: 0, joined: 1, none: 2 })[memberStatusV382(item.no)];
      return all.filter(item => {
        if (!q) return true;
        const hay = [String(item.no), item.nickname, item.team, memberCheckinsV331[item.no]?.nickname, admin ? memberRealNamesV331[item.no]?.realName : ""].map(v => String(v || "").toLowerCase());
        return hay.some(v => v.includes(q));
      }).sort((a, b) => rank(a) - rank(b) || (memberCheckinsV331[a.no]?.at || 0) - (memberCheckinsV331[b.no]?.at || 0) || b.no - a.no);
    }
    function renderMembersListV382() {
      const admin = isAdminUser();
      const draft = String(state.tournament?.status || "draft") === "draft";
      const rows = membersFilteredV382();
      const shown = rows.slice(0, 120);
      const cards = shown.map(item => {
        const status = memberStatusV382(item.no);
        const nick = String(memberCheckinsV331[item.no]?.nickname || item.nickname || "");
        const badge = status === "joined" ? `<span class="mp-badge-v382 is-joined">✅ 경기 참가</span>` : status === "waiting" ? `<span class="mp-badge-v382 is-waiting">🔍 검차 대기</span>` : "";
        const main = status === "joined"
          ? `<button type="button" class="ghost mp-leave-v382" onclick="leaveMemberV382(${item.no})" ${draft ? "" : "disabled"}>참가 취소</button>`
          : `<button type="button" class="mp-join-v382" onclick="joinMemberV382(${item.no})" ${draft ? "" : "disabled"}>검차 OK · 경기 참가</button>`;
        const real = admin && memberRealNamesV331[item.no]?.realName ? `<span>${escapeHtml(memberRealNamesV331[item.no].realName)}</span>` : "";
        const family = item.parentNo ? `<span>#${escapeHtml(item.parentNo)}의 자녀</span>` : "";
        const tools = admin ? `<div class="mp-tools-v382"><button type="button" class="ghost" onclick="editMemberNickV359(${item.no})">닉네임</button><button type="button" class="ghost" onclick="editMemberTeamV345(${item.no})">팀</button>${item.parentNo ? "" : `<button type="button" class="ghost" onclick="resetMemberPinV331(${item.no})">비번 초기화</button>`}<button type="button" class="ghost" onclick="deleteMemberV331(${item.no})">삭제</button></div>` : "";
        return `<li class="mp-card-v382 is-${status}"><div class="mp-main-v382"><span class="mp-no-v382">#${item.no}</span><div class="mp-name-v382"><b>${escapeHtml(nick)}</b><small>${escapeHtml(item.team || "팀 없음")}${real}${family}</small></div>${badge}</div><div class="mp-acts-v382">${main}</div>${tools}</li>`;
      }).join("");
      const more = rows.length > shown.length ? `<p class="mp-hint-v382">${rows.length - shown.length}명 더 있어요. 검색으로 좁혀 보세요.</p>` : "";
      const empty = !memberLoadedV331 ? "회원 정보를 불러오는 중이에요…" : membersSearchV382.trim() ? "찾는 회원이 없어요. 새 회원이면 '+ 회원 등록'을 눌러요." : "아직 가입한 회원이 없어요.";
      return `<div id="mpListV382">${cards ? `<ul class="mp-list-v382">${cards}</ul>${more}` : `<p class="mp-empty-v382">${escapeHtml(empty)}</p>`}</div>`;
    }
    function renderMembersTodayV382() {
      const draft = String(state.tournament?.status || "draft") === "draft";
      const joined = parseQuickListV315(state.inputText).entries.filter(entry => entry.no);
      const others = parseQuickListV315(state.inputText).entries.filter(entry => !entry.no).length;
      const waiting = Object.keys(memberCheckinsV331 || {}).map(Number).filter(no => memberCacheV331[no] && !memberInListV382(no));
      const chips = joined.map(entry => `<span class="mp-chip-v382">#${entry.no} ${escapeHtml(entry.name || "")}</span>`).join("");
      return `<section class="mp-today-v382" id="mpTodayV382">
        <div class="mp-today-head-v382"><b>오늘 경기 참가 ${joined.length + others}명</b>${others ? `<small>회원 ${joined.length} · 손님 ${others}</small>` : ""}${waiting.length ? `<span class="mp-wait-v382">검차 대기 ${waiting.length}명</span>` : ""}</div>
        ${chips ? `<div class="mp-chips-v382">${chips}</div>` : `<p class="mp-hint-v382">아래에서 회원을 찾아 <b>검차 OK · 경기 참가</b>를 누르면 여기에 올라가요.</p>`}
        <div class="mp-today-acts-v382">${draft && waiting.length > 1 ? `<button type="button" class="ghost" onclick="joinAllWaitingV382()">대기 ${waiting.length}명 모두 참가</button>` : ""}<button type="button" onclick="homeMenuGoV326('operator')">${draft ? "대회 열기로 가기 ›" : "경기 화면으로 ›"}</button></div>
        ${draft ? "" : `<p class="mp-hint-v382">대회가 진행 중이라 참가 명단은 잠겨 있어요.</p>`}
      </section>`;
    }
    function renderMembersPageV382() {
      setUiSurfaceV149("home");
      document.body.classList.remove("tv-mode");
      ensureMembersStyleV382();
      ensureMemberSyncV331();
      const admin = isAdminUser();
      const venue = currentVenueName();
      app.innerHTML = `<div class="wrap mp-wrap-v382" id="membersPageV382">
        <header class="mp-head-v382"><button type="button" class="ghost" onclick="openHomeMenuV326()">‹ 메뉴</button><h1>회원관리</h1>${venue ? `<span>${escapeHtml(venue)}</span>` : ""}</header>
        ${renderMembersTodayV382()}
        <section class="mp-search-v382">
          <input id="mpSearchV382" type="search" class="mini-input" aria-label="회원 검색" placeholder="🔍 번호 · 닉네임 · 팀${admin ? " · 본명" : ""}으로 찾기" value="${escapeAttr(membersSearchV382)}" oninput="setMembersSearchV382(this.value)" autocomplete="off" />
          <div class="mp-search-acts-v382">${admin ? `<button type="button" onclick="openAddMemberV368()">+ 회원 등록</button>` : ""}<button type="button" class="ghost" onclick="openMemberScanV338()">📷 회원 QR 찍기</button><button type="button" class="ghost" onclick="openCheckinQrV331()">참석 QR</button></div>
        </section>
        ${renderMembersListV382()}
        <footer class="mp-foot-v382"><button type="button" class="ghost" onclick="openDbPage()">예전 선수 명부 (경기장 저장 명단) 열기</button></footer>
      </div>`;
    }
    function refreshMembersPageV382() {
      if (!document.getElementById("membersPageV382")) return;
      const today = document.getElementById("mpTodayV382");
      if (today) today.outerHTML = renderMembersTodayV382();
      const list = document.getElementById("mpListV382");
      if (list) list.outerHTML = renderMembersListV382();
    }
    function ensureMembersStyleV382() {
      if (document.getElementById("membersStyleV382")) return;
      const style = document.createElement("style");
      style.id = "membersStyleV382";
      const S = "html body #membersPageV382";
      style.textContent = [
        `${S}{max-width:760px;margin:0 auto;padding:12px 12px 40px;display:flex;flex-direction:column;gap:12px;color:#0f172a}`,
        `${S} .mp-head-v382{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;background:linear-gradient(100deg,#e10600 0 60%,#1d4ed8 60%);color:#fff}`,
        `${S} .mp-head-v382 h1{--c-fg:#fff;margin:0;font-size:22px;font-weight:900;font-style:italic;color:#fff!important}`,
        `${S} .mp-head-v382 span{margin-left:auto;padding:3px 10px;border-radius:999px;background:#facc15;color:#111;font-weight:900;font-size:13px}`,
        `${S} .mp-head-v382 button{width:auto!important;min-height:34px!important;padding:4px 12px!important;border-radius:999px!important;background:rgba(255,255,255,.18)!important;border:1px solid rgba(255,255,255,.5)!important;color:#fff!important;font-weight:800!important}`,
        `${S} .mp-today-v382,${S} .mp-search-v382{padding:14px;border-radius:14px;background:#fff;border:1px solid #e2e8f0;display:flex;flex-direction:column;gap:10px}`,
        `${S} .mp-today-v382{border:2px solid #16a34a;background:#f0fdf4}`,
        `${S} .mp-today-head-v382{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}`,
        `${S} .mp-today-head-v382 b{font-size:18px;font-weight:900;color:#166534}`,
        `${S} .mp-today-head-v382 small{font-size:13px;color:#4b5563}`,
        `${S} .mp-wait-v382{margin-left:auto;padding:2px 10px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:13px;font-weight:800}`,
        `${S} .mp-chips-v382{display:flex;flex-wrap:wrap;gap:6px}`,
        `${S} .mp-chip-v382{padding:4px 10px;border-radius:999px;background:#dcfce7;color:#166534;font-size:13px;font-weight:800}`,
        `${S} .mp-today-acts-v382,${S} .mp-search-acts-v382{display:flex;flex-wrap:wrap;gap:8px}`,
        `${S} .mp-today-acts-v382 button,${S} .mp-search-acts-v382 button{flex:1 1 auto;width:auto!important;min-height:42px!important;border-radius:10px!important;font-weight:800!important}`,
        `${S} #mpSearchV382{width:100%!important;box-sizing:border-box;min-height:52px!important;font-size:18px!important;padding:10px 14px!important;border:2px solid #1d4ed8!important;border-radius:12px!important}`,
        `${S} .mp-list-v382{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}`,
        `${S} .mp-card-v382{padding:12px;border-radius:12px;background:#fff;border:1px solid #e2e8f0;display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center}`,
        `${S} .mp-card-v382.is-waiting{border-color:#f59e0b;background:#fffbeb}`,
        `${S} .mp-card-v382.is-joined{border-color:#86efac;background:#f0fdf4}`,
        `${S} .mp-main-v382{display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap}`,
        `${S} .mp-no-v382{font-size:18px;font-weight:900;color:#1d4ed8}`,
        `${S} .mp-name-v382{display:flex;flex-direction:column;min-width:0}`,
        `${S} .mp-name-v382 b{font-size:17px;font-weight:900;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`,
        `${S} .mp-name-v382 small{display:flex;gap:6px;flex-wrap:wrap;font-size:13px;color:#64748b}`,
        `${S} .mp-badge-v382{padding:2px 8px;border-radius:999px;font-size:12px;font-weight:900;white-space:nowrap}`,
        `${S} .mp-badge-v382.is-joined{background:#dcfce7;color:#166534}`,
        `${S} .mp-badge-v382.is-waiting{background:#fef3c7;color:#92400e}`,
        `${S} .mp-acts-v382 button{width:auto!important;min-height:44px!important;padding:6px 14px!important;border-radius:10px!important;font-weight:900!important;white-space:nowrap}`,
        `${S} .mp-acts-v382 .mp-join-v382{background:#1d4ed8!important;border:1px solid #1d4ed8!important;color:#fff!important}`,
        `${S} .mp-acts-v382 button:disabled{opacity:.45}`,
        `${S} .mp-tools-v382{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;padding-top:6px;border-top:1px dashed #e2e8f0}`,
        `${S} .mp-tools-v382 button{width:auto!important;min-height:30px!important;padding:2px 10px!important;border-radius:8px!important;font-size:12px!important;font-weight:700!important}`,
        `${S} .mp-hint-v382,${S} .mp-empty-v382{margin:0;font-size:13px;color:#64748b}`,
        `${S} .mp-empty-v382{padding:24px;text-align:center;background:#fff;border-radius:12px;border:1px dashed #cbd5e1}`,
        `${S} .mp-foot-v382 button{width:100%!important;min-height:40px!important;border-radius:10px!important;font-size:13px!important}`,
        `#app button.member-wait-v382{border:1px solid #f59e0b!important;background:#fffbeb!important;color:#92400e!important;font-weight:800!important}`,
        `@media (max-width:420px){${S} .mp-card-v382{grid-template-columns:1fr}${S} .mp-acts-v382 button{width:100%!important}}`
      ].join("\n");
      document.head.appendChild(style);
    }

    function renderMemberCardV331() {
      ensureMemberSyncV331();
      const admin = isAdminUser();
      const members = Object.entries(memberCacheV331 || {})
        .map(([no, item]) => ({ no: Number(no), ...item }))
        .filter(item => isMemberNoV331(item.no))
        .sort((a, b) => b.no - a.no);
      const rows = members.slice(0, 300).map(item => {
        const children = Object.keys(item.children || {}).map(no => `#${no}`).join(" ");
        const family = item.parentNo ? `#${escapeHtml(item.parentNo)}의 자녀` : (children ? `자녀 ${escapeHtml(children)}` : "-");
        const checked = memberCheckinsV331[item.no] ? `<span class="pill">오늘 참석</span>` : "";
        const actions = admin ? `${item.parentNo ? "" : `<button type="button" class="ghost" onclick="resetMemberPinV331(${item.no})">비번 초기화</button>`}<button type="button" class="ghost" onclick="editMemberNickV359(${item.no})">닉네임 수정</button><button type="button" class="ghost" onclick="editMemberTeamV345(${item.no})">팀 수정</button><button type="button" class="ghost" onclick="deleteMemberV331(${item.no})">삭제</button>` : "";
        return `<tr><td data-label="회원번호"><span class="player-no-v329">#${item.no}</span></td><td data-label="닉네임"><b>${escapeHtml(item.nickname || "")}</b> ${checked}</td><td data-label="팀명">${escapeHtml(item.team || "-")}</td>${admin ? `<td data-label="본명">${escapeHtml(memberRealNamesV331[item.no]?.realName || "")}</td>` : ""}<td data-label="가족">${family}</td>${admin ? `<td data-label="관리"><div class="member-actions-v331">${actions}</div></td>` : ""}</tr>`;
      }).join("");
      const joinUrl = location.origin + location.pathname.replace(/[^/]*$/, "") + "join/";
      return `<section class="card ui-panel-v212 member-card-v331" id="memberCardV331">
        <div class="db-panel-title"><div><h2>가입 회원</h2><div class="meta">${memberLoadedV331 ? `${members.length}명` : "불러오는 중"} · 공통 회원번호 · 가입 주소 ${escapeHtml(joinUrl)}</div></div><div class="db-actions"><button type="button" class="ghost" onclick="openCheckinQrV331()">참석 QR</button>${admin ? `<button type="button" onclick="openAddMemberV368()">+ 회원 추가</button>` : ""}</div></div>
        <div class="hint">회원은 대회 참가자에 <b>#회원번호</b>로 넣어요. 오늘 참석을 누른 회원만 대회를 시작할 수 있어요.${admin ? "" : " 본명은 관리자만 봐요."}</div>
        ${rows ? `<div class="member-table-wrap-v331"><table class="member-table-v331"><thead><tr><th>회원번호</th><th>닉네임</th><th>팀명</th>${admin ? "<th>본명</th>" : ""}<th>가족</th>${admin ? "<th>관리</th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="hint">아직 가입한 회원이 없어요.</div>`}
      </section>`;
    }

    async function resetMemberPinV331(no) {
      const db = initFirebase();
      const member = memberCacheV331[no];
      if (!db || !member || !isAdminUser()) return;
      if (!confirm(`#${no} ${member.nickname || ""} 비밀번호 초기화 코드를 만들까요? 자녀 번호도 같이 옮겨집니다.`)) return;
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      const code = Array.from(bytes, b => chars[b % chars.length]).join("");
      const at = firebase.database.ServerValue.TIMESTAMP;
      const updates = { [`memberResets/${no}`]: { code, at } };
      Object.keys(member.children || {}).forEach(childNo => { updates[`memberResets/${childNo}`] = { code, at }; });
      try {
        await db.ref().update(updates);
        alert(`초기화 코드: ${code}\n\n회원에게 이 코드를 알려 주세요. 가입 사이트에서 "비밀번호를 잊었어요"를 눌러 새 비밀번호를 만들 수 있어요. 하루 동안만 쓸 수 있어요.`);
      } catch (error) {
        console.warn("member reset failed", error);
        showError("초기화 코드를 만들지 못했어요.");
      }
    }

    async function deleteMemberV331(no) {
      const db = initFirebase();
      const member = memberCacheV331[no];
      if (!db || !member || !isAdminUser()) return;
      const children = Object.keys(member.children || {});
      if (children.length) return alert(`자녀 회원(${children.map(c => `#${c}`).join(", ")})을 먼저 삭제하세요.`);
      if (!confirm(`#${no} ${member.nickname || ""} 회원을 삭제할까요? 지난 경기 기록은 남아요.`)) return;
      const updates = { [`members/${no}`]: null, [`memberPrivate/${no}`]: null, [`memberLogin/${no}`]: null };
      if (member.parentNo) updates[`members/${member.parentNo}/children/${no}`] = null;
      try {
        await db.ref().update(updates);
      } catch (error) {
        console.warn("member delete failed", error);
        showError("회원을 삭제하지 못했어요.");
      }
    }

    // v345: admins can fix a signed-up member's team name (members/{no}/team; empty removes it).
    // v368: admins register a member for someone on the spot. A throwaway Firebase app signs up the new
    // member's own login (same as the sign-up site), so the admin stays signed in and the rules need no change.
    async function createMemberAccountV368(input) {
      const realName = String(input.realName || "").replace(/\s+/g, " ").trim().slice(0, 30);
      const nickname = String(input.nickname || "").replace(/\s+/g, " ").trim().slice(0, 20);
      const team = String(input.team || "").replace(/\s+/g, " ").trim().slice(0, 20);
      const pin = String(input.pin || "").trim() || "0000";
      if (!realName) throw new Error("본명을 써 주세요.");
      if (!nickname) throw new Error("닉네임을 써 주세요.");
      if (!/^\d{4}$/.test(pin)) throw new Error("비밀번호는 숫자 4자리로 써 주세요.");
      const chars = "abcdefghijkmnpqrstuvwxyz23456789";
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      const email = `p${Array.from(bytes, b => chars[b % chars.length]).join("")}@members.mtm-join.invalid`;
      const app = firebase.initializeApp(input.config || FIREBASE_CONFIG, `adminAddMemberV368_${Date.now()}`);
      try {
        const auth = app.auth();
        const db = app.database();
        if (input.emulator) { auth.useEmulator("http://127.0.0.1:9099"); db.useEmulator("127.0.0.1", 9000); }
        await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
        const cred = await auth.createUserWithEmailAndPassword(email, `mtm-${pin}-pin`);
        const uid = cred.user.uid;
        let no = 0;
        for (let attempt = 0; attempt < 8 && !no; attempt += 1) {
          const result = await db.ref("memberSeq").transaction(current => (Number(current) >= 1001 ? Number(current) : 1000) + 1);
          const candidate = Number(result.snapshot.val());
          try {
            await db.ref(`members/${candidate}`).set({ nickname, ownerUid: uid, ...(team ? { team } : {}), createdAt: firebase.database.ServerValue.TIMESTAMP });
            no = candidate;
          } catch (error) {
            if (!String(error?.code || error?.message || "").toUpperCase().includes("PERMISSION")) throw error;
          }
        }
        if (!no) throw new Error("회원번호를 받지 못했어요. 다시 해 주세요.");
        await db.ref(`memberPrivate/${no}`).set({ realName });
        await db.ref(`memberLogin/${no}`).set({ email });
        await db.ref(`memberAccounts/${uid}`).set({ primaryNo: no, nos: { [no]: true } });
        await auth.signOut().catch(() => {});
        return { no, nickname, pin };
      } finally {
        app.delete().catch(() => {});
      }
    }

    function openAddMemberV368() {
      if (!isAdminUser()) return;
      document.getElementById("addMemberV368")?.remove();
      if (!document.getElementById("addMemberStyleV368")) {
        const style = document.createElement("style");
        style.id = "addMemberStyleV368";
        style.textContent = `.add-member-v368{position:fixed;inset:0;z-index:2147482000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px}
.add-member-card-v368{background:#fff;color:#111827;border-radius:16px;padding:18px;width:min(380px,100%);display:flex;flex-direction:column;gap:10px;box-shadow:0 12px 40px rgba(0,0,0,.3);font-family:inherit}
.add-member-card-v368 h3{margin:0;font-size:18px}.add-member-card-v368 .hint{font-size:13px;color:#4b5563}
.add-member-card-v368 label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:700;color:#374151}
.add-member-card-v368 input{min-height:44px;font-size:16px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:10px;width:100%;box-sizing:border-box}
.add-member-err-v368{color:#b91c1c;font-size:13px;min-height:1em}.add-member-no-v368{font-size:40px;font-weight:900;color:#1d4ed8}
.add-member-actions-v368{display:flex;gap:8px;justify-content:flex-end}html body #addMemberV368 .add-member-actions-v368 button{min-height:44px!important;padding:8px 16px!important;border-radius:10px!important;font-weight:800!important;border:1px solid #1d4ed8!important;background:#1d4ed8!important;color:#fff!important;cursor:pointer}
html body #addMemberV368 .add-member-actions-v368 button.ghost{background:#fff!important;color:#1d4ed8!important}.add-member-actions-v368 button:disabled{opacity:.6}`;
        document.head.appendChild(style);
      }
      const box = document.createElement("div");
      box.id = "addMemberV368";
      box.className = "add-member-v368";
      box.innerHTML = `<form class="add-member-card-v368" novalidate>
        <h3>회원 추가</h3>
        <div class="hint">가입 사이트에서 가입한 것과 똑같이 회원번호가 나와요.</div>
        <label>본명<input name="realName" class="mini-input" maxlength="30" autocomplete="off" /></label>
        <label>닉네임<input name="nickname" class="mini-input" maxlength="20" autocomplete="off" /></label>
        <label>팀명 (없으면 비워 두세요)<input name="team" class="mini-input" maxlength="20" autocomplete="off" /></label>
        <label>비밀번호 숫자 4자리 (비우면 0000)<input name="pin" class="mini-input" inputmode="numeric" maxlength="4" autocomplete="off" /></label>
        <div class="add-member-err-v368" role="alert"></div>
        <div class="add-member-actions-v368"><button type="button" class="ghost" data-close>닫기</button><button type="submit">추가</button></div>
      </form>`;
      document.body.appendChild(box);
      const form = box.querySelector("form");
      const err = box.querySelector(".add-member-err-v368");
      box.addEventListener("click", event => { if (event.target === box || event.target.closest("[data-close]")) box.remove(); });
      form.pin.addEventListener("input", () => { form.pin.value = form.pin.value.replace(/\D/g, "").slice(0, 4); });
      form.addEventListener("submit", async event => {
        event.preventDefault();
        const submit = form.querySelector("button[type=submit]");
        if (submit.disabled) return;
        submit.disabled = true;
        submit.textContent = "추가 중…";
        err.textContent = "";
        try {
          const done = await createMemberAccountV368({ realName: form.realName.value, nickname: form.nickname.value, team: form.team.value, pin: form.pin.value });
          form.innerHTML = `<h3>추가됐어요 ✓</h3><div class="add-member-no-v368">#${done.no}</div><div><b>${escapeHtml(done.nickname)}</b></div>
            <div class="hint">가입 사이트 로그인: 회원번호 <b>${done.no}</b> + 비밀번호 <b>${escapeHtml(done.pin)}</b></div>
            <div class="add-member-actions-v368"><button type="button" class="ghost" data-again>한 명 더</button><button type="button" data-close>닫기</button></div>`;
          form.querySelector("[data-again]").addEventListener("click", openAddMemberV368);
          refreshMemberViewsV331();
        } catch (error) {
          console.warn("admin add member failed", error);
          const message = String(error?.message || "");
          err.textContent = /[가-힣]/.test(message) ? message : "추가하지 못했어요. 인터넷을 확인하고 다시 해 주세요.";
          submit.disabled = false;
          submit.textContent = "추가";
        }
      });
      setTimeout(() => form.realName.focus(), 0);
    }

    // v359: admins can fix a signed-up member's nickname (members/{no}/nickname, 1-20 chars).
    async function editMemberNickV359(no) {
      const db = initFirebase();
      const member = memberCacheV331[no];
      if (!db || !member || !isAdminUser()) return;
      const answer = prompt(`#${no} 닉네임 (1~20자)`, member.nickname || "");
      if (answer === null) return;
      const nickname = String(answer).replace(/\s+/g, " ").trim().slice(0, 20);
      if (!nickname) return alert("닉네임은 비울 수 없어요.");
      if (nickname === String(member.nickname || "")) return;
      try {
        await db.ref(`members/${no}/nickname`).set(nickname);
        member.nickname = nickname;
        refreshMemberViewsV331();
      } catch (error) {
        console.warn("member nickname update failed", error);
        showError("닉네임을 바꾸지 못했어요.");
      }
    }

    async function editMemberTeamV345(no) {
      const db = initFirebase();
      const member = memberCacheV331[no];
      if (!db || !member || !isAdminUser()) return;
      const answer = prompt(`#${no} ${member.nickname || ""} 팀명 (비우면 팀 없음)`, member.team || "");
      if (answer === null) return;
      const team = String(answer).replace(/\s+/g, " ").trim().slice(0, 20);
      if (team === String(member.team || "")) return;
      try {
        await db.ref(`members/${no}/team`).set(team || null);
        if (team) member.team = team; else delete member.team;
        refreshMemberViewsV331();
      } catch (error) {
        console.warn("member team update failed", error);
        showError("팀명을 바꾸지 못했어요.");
      }
    }

    function persistAdminRosterPlayer(player) {
      const db = initFirebase();
      const normalized = normalizeRosterPlayer(player);
      const venueId = normalized.venueId || currentVenueId();
      normalized.venueId = venueId;
      if (!normalized.venueName) normalized.venueName = venueId;
      if (db && currentAuthUser) {
        db.ref(`venues/${venueId}/players/${normalized.id}`).set(normalized).catch(error => console.warn("admin roster player save failed", error));
      }
      return normalized;
    }

    function removeAdminRosterPlayer(player) {
      const db = initFirebase();
      const venueId = player?.venueId || currentVenueId();
      const id = player?.id;
      if (db && currentAuthUser && venueId && id) {
        db.ref(`venues/${venueId}/players/${id}`).remove().catch(error => console.warn("admin roster player remove failed", error));
      }
    }

    function saveRoster(roster) {
      const numbered = assignPlayerNumbersV329(roster);
      const normalized = roster.map(normalizeRosterPlayer);
      safeSetItem(getRosterStorageKey(), JSON.stringify(normalized));
      const db = initFirebase();
      if (!db || !currentAuthUser) return;
      pushPlayerSeqV329(normalized);
      if (isAdminUser()) {
        // 관리자 전체명부에서는 현재 경기장 경로에 통째로 덮어쓰지 않는다. 새 번호를 받은 선수만 개별 저장한다.
        numbered.forEach(persistAdminRosterPlayer);
        return;
      }
      db.ref(`venues/${currentVenueId()}/players`).set(Object.fromEntries(normalized.map(player => [player.id, player]))).catch(error => console.warn("roster cloud save failed", error));
    }

    function requestRosterCloudLoad() {
      const venueId = currentVenueId();
      const loadKey = isAdminUser() ? ("__admin_all__:" + venueId) : venueId;
      const db = initFirebase();
      if (!db || !currentAuthUser || dbCloudLoadedVenueId === loadKey) return;
      dbCloudLoadedVenueId = loadKey;
      const userId = currentAuthUser.uid;
      const storageKey = getRosterStorageKey();
      function applyRoster(players) {
        if (dbCloudLoadedVenueId !== loadKey || currentAuthUser?.uid !== userId || getRosterStorageKey() !== storageKey) return;
        if (assignPlayerNumbersV329(players).length) saveRoster(players);
        else safeSetItem(storageKey, JSON.stringify(players));
        if (app.querySelector(".db-roster-list-card-v99")) renderDbPage("cloud");
      }
      function allowRetry() {
        if (dbCloudLoadedVenueId === loadKey) dbCloudLoadedVenueId = "";
      }
      // [v113 관리자 전체 명부] 관리자는 모든 경기장 선수를 병합 로드 (실제 venueId 보존)
      if (isAdminUser()) {
        db.ref("venues").get().then(snapshot => {
          const allVenues = snapshot.val() || {};
          const merged = [];
          Object.keys(allVenues).forEach(vId => {
            const node = allVenues[vId] || {};
            notePlayerSeqV329(vId, node.playerSeq);
            const players = node.players || {};
            Object.values(players).forEach(p => {
              const np = normalizeRosterPlayer(p);
              np.venueId = vId;                       // 자기 경기장으로 덮어쓴 값 복원
              np.venueName = node.name || node.venueName || vId;
              merged.push(np);
            });
          });
          applyRoster(merged);
        }).catch(allowRetry);
        return;
      }
      Promise.all([
        db.ref(`venues/${venueId}/players`).get(),
        db.ref(`venues/${venueId}/playerSeq`).get().then(seq => notePlayerSeqV329(venueId, seq.val())).catch(() => null)
      ]).then(([snapshot]) => {
        const raw = snapshot.val();
        if (!raw) return;
        const cloud = Object.values(raw).map(normalizeRosterPlayer);
        applyRoster(cloud);
      }).catch(allowRetry);
    }

    function findRosterMatch(displayName, team) {
      const nameKey = String(displayName || "").trim();
      const teamKey = String(team || "").trim();
      return loadRoster().find(player => player.active && (player.name === nameKey || player.nickname === nameKey || player.realName === nameKey) && String(player.team || "") === teamKey)
        || loadRoster().find(player => player.active && (player.name === nameKey || player.nickname === nameKey || player.realName === nameKey));
    }

    function parseParticipants(text = participantInputTextV274()) {
      const usedRosterIds = new Set();
      return text
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .map((line, index) => {
          const parts = line.includes("/") ? line.split("/") : line.includes("\t") ? line.split("\t") : line.split(",");
          let name = (parts[0] || `참가자 ${index + 1}`).trim();
          const team = (parts[1] || "").trim();
          // v329: "#12 오늘닉네임" links to roster player #12 whatever nickname is used today.
          const numbered = splitPlayerNoV329(name);
          if (numbered) {
            const byNo = findRosterByNoV329(numbered.no);
            if (byNo && !usedRosterIds.has(String(byNo.id))) {
              usedRosterIds.add(String(byNo.id));
              const shownName = numbered.rest || String(byNo.nickname || byNo.name || byNo.realName || "") || `#${numbered.no}`;
              return { id: byNo.id, name: shownName, team: team || byNo.team || "", realName: byNo.realName, contact: byNo.contact, contactStatus: byNo.contactStatus, venueId: byNo.venueId, venueName: byNo.venueName };
            }
            if (name.startsWith("#") && numbered.rest) name = numbered.rest;
          }
          const found = findRosterMatch(name, team);
          const teamFits = found && (String(found.team || "") === team || !team || !String(found.team || ""));
          const roster = teamFits && !usedRosterIds.has(String(found.id)) ? found : null;
          if (roster) usedRosterIds.add(String(roster.id));
          if (roster) return { id: roster.id, name, team, realName: roster.realName, contact: roster.contact, contactStatus: roster.contactStatus, venueId: roster.venueId, venueName: roster.venueName };
          return { id: `p-${index + 1}-${slugId(name)}`, name, team, realName: "", contact: "", contactStatus: "missing", venueId: currentVenueId(), venueName: currentVenueName() };
        });
    }

    var dbAdminVenueChoiceV329 = "";

    function addRosterPlayer() {
      const realName = document.getElementById("dbRealName")?.value.trim();
      const contact = document.getElementById("dbContact")?.value.trim();
      const nickname = document.getElementById("dbNickname")?.value.trim();
      const team = document.getElementById("dbTeam")?.value.trim();
      const memo = document.getElementById("dbMemo")?.value.trim();
      // v329: an admin picks which venue the new player belongs to (numbers are per venue).
      const [adminVenueRawId, ...adminVenueNameParts] = String(document.getElementById("dbAdminVenue")?.value || "").split("||");
      const adminVenueName = (adminVenueNameParts.join("||") || adminVenueRawId || "").trim();
      if (!nickname) return alert("닉네임/선수명은 필수입니다. 실명과 연락처는 나중에 보완할 수 있습니다.");
      if (isAdminUser() && !adminVenueName) return alert("관리자 전체 명부에서 선수 추가 시 등록 경기장을 골라야 합니다.");
      const venueName = isAdminUser() ? adminVenueName : currentVenueName();
      const venueId = isAdminUser() ? normalizeKey(adminVenueRawId || adminVenueName) : currentVenueId();
      if (isAdminUser()) dbAdminVenueChoiceV329 = venueId;
      const roster = loadRoster();
      const draft = { realName, contact, nickname, team, venueId, venueName };
      const duplicated = roster.find(player => isPossibleRosterDuplicate(player, draft) && (!isAdminUser() || player.venueId === venueId));
      if (duplicated && !confirm(`중복 의심 선수가 있습니다: ${duplicated.nickname || duplicated.realName || "이름 없음"}. 그래도 새 선수로 등록할까요?`)) return;
      const player = normalizeRosterPlayer({ id: rosterIdentityId(realName, contact, nickname, team), realName, contact, nickname, team, memo, favorite: false, active: true, venueId, venueName, createdAt: new Date().toISOString() });
      roster.push(player);
      saveRoster(roster);
      if (isAdminUser()) persistAdminRosterPlayer(player);
      renderDbPage();
      requestAnimationFrame(() => {
        const input = document.getElementById("dbNickname");
        input?.focus({ preventScroll: true });
        document.getElementById("dbQuickAddPanel")?.scrollIntoView({ block: "nearest" });
      });
    }

    function updateRosterInline(key, field, value) {
      const roster = loadRoster();
      const target = getRosterPlayerByKey(key, roster);
      if (!target) return;
      const oldRealName = String(target.realName || "").trim();
      const syncFields = ["realName", "contact", "team", "memo"];
      const shouldSync = isAdminUser() && syncFields.includes(field) && oldRealName;
      const changed = [];
      const nextRoster = roster.map(player => {
        const sameRecord = rosterKeyMatches(player, key);
        const samePerson = shouldSync && String(player.realName || "").trim() === oldRealName;
        if (!sameRecord && !samePerson) return player;
        const next = normalizeRosterPlayer({ ...player, [field]: value });
        changed.push(next);
        return next;
      });
      saveRoster(nextRoster);
      if (isAdminUser()) changed.forEach(persistAdminRosterPlayer);
      renderDbPage();
    }

    function updateSelectedPreview() {
      const roster = loadRoster();
      const selected = roster.filter(player => dbSelectedIds.has(rosterRecordKey(player)));
      const el = document.getElementById("selectedPreview");
      const count = document.getElementById("selectedCount");
      if (count) count.textContent = selected.length;
      const bulkDelete = document.querySelector(".roster-bulk-delete-v329");
      if (bulkDelete) {
        const visibleSelected = getDbFilteredRoster(roster).filter(player => dbSelectedIds.has(rosterRecordKey(player))).length;
        bulkDelete.textContent = `선택 ${visibleSelected}명 삭제`;
        bulkDelete.disabled = !visibleSelected;
      }
      if (!el) return;
      if (!selected.length) { el.innerHTML = `<div class="hint">선택된 선수가 없습니다.</div>`; return; }
      el.innerHTML = selected.map(player => `<div class="finalist-item selected-nickname-v145"><b>${escapeHtml(player.nickname || player.name || player.realName)}</b></div>`).join("");
    }

    function applySelectedPlayersToTournament() {
      const roster = loadRoster();
      const selected = roster.filter(player => (dbSelectedIds.has(rosterRecordKey(player)) || dbSelectedIds.has(rosterRecordKey(player))) && player.active);
      if (!selected.length) return alert("참가자를 선택하세요.");
      const text = selected.map(player => `${playerNoOfV329(player) ? `#${playerNoOfV329(player)} ` : ""}${player.nickname || player.name || player.realName}/${player.team || ""}`).join("\n");
      safeSetItem(PENDING_PARTICIPANTS_KEY, text);
      safeSetItem(RECENT_PARTICIPANTS_KEY, JSON.stringify(selected.map(rosterRecordKey)));
      state.inputText = text;
      if (state.tournament?.status === "running") state.tournament.lockedParticipants = text;
      if (isVenueUser()) state.tournament.venue = currentVenueName();
      saveLiveState();
      location.hash = "";
      renderOperator();
    }

    function exportRosterCsv() {
      const roster = loadRoster();
      const rows = [["경기장", "실명", "연락처", "연락처상태", "닉네임", "팀명", "즐겨찾기", "활성", "메모", "등록일"]];
      roster.forEach(player => rows.push([player.venueName || currentVenueName(), player.realName || "", player.contact || "", contactStatusLabel(player.contactStatus), player.nickname || "", player.team || "", player.favorite ? "Y" : "N", player.active ? "Y" : "N", player.memo || "", player.createdAt || ""]));
      downloadTextFile(`mini4wd_roster_${currentVenueId()}.csv`, toCsv(rows));
    }

    function downloadRosterTemplate() {
      const rows = [["실명", "연락처", "닉네임", "팀명", "메모", "활성여부", "즐겨찾기"], ["김철수", "", "마이", "GEEKS", "연락처는 선택값", "TRUE", "TRUE"]];
      if (window.XLSX) { const wb = XLSX.utils.book_new(); const ws = XLSX.utils.aoa_to_sheet(rows); XLSX.utils.book_append_sheet(wb, ws, "선수등록양식"); XLSX.writeFile(wb, "mini4wd_player_upload_template.xlsx"); }
      else downloadTextFile("mini4wd_player_upload_template.csv", toCsv(rows));
    }

    function importRosterExcel(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      const ext = file.name.split(".").pop().toLowerCase();
      const reader = new FileReader();
      reader.onload = e => {
        try {
          let rows = [];
          if ((ext === "xlsx" || ext === "xls") && window.XLSX) {
            const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
            rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
          } else {
            const lines = e.target.result.split(/\r?\n/).filter(Boolean);
            const headers = lines.shift().split(/,|\t/).map(h => h.replace(/^"|"$/g, "").trim());
            rows = lines.map(line => { const cells = line.split(/,|\t/).map(cell => cell.replace(/^"|"$/g, "").trim()); const obj = {}; headers.forEach((h,i) => obj[h] = cells[i] || ""); return obj; });
          }
          const current = loadRoster();
          const imported = [];
          rows.forEach(row => {
            const realName = String(row["실명"] || row["realName"] || "").trim();
            const contact = String(row["연락처"] || row["contact"] || "").trim();
            const nickname = String(row["닉네임"] || row["nickname"] || row["선수명"] || row["name"] || "").trim();
            if (!nickname) return;
            const team = String(row["팀명"] || row["team"] || "").trim();
            const draft = { realName, contact, nickname, team };
            if (current.concat(imported).some(player => isPossibleRosterDuplicate(player, draft))) return;
            imported.push(normalizeRosterPlayer({ id: rosterIdentityId(realName, contact, nickname, team), realName, contact, nickname, team, memo: String(row["메모"] || row["memo"] || "").trim(), active: parseBooleanCell(row["활성여부"], true), favorite: parseBooleanCell(row["즐겨찾기"], false), createdAt: new Date().toISOString() }));
          });
          if (!imported.length) { event.target.value = ""; return alert("추가할 선수가 없습니다. 닉네임/선수명이 필요합니다."); }
          saveRoster([...current, ...imported]);
          event.target.value = "";
          renderDbPage();
        } catch (error) { alert("업로드 파일을 읽는 중 오류가 발생했습니다."); event.target.value = ""; }
      };
      if (ext === "xlsx" || ext === "xls") reader.readAsArrayBuffer(file); else reader.readAsText(file, "utf-8");
    }

    function registeredVenueOptions(selectedVenueId = currentVenueId(), selectedVenueName = currentVenueName()) {
      const venueMap = new Map();
      const addVenue = (id, name) => {
        const venueId = normalizeKey(id || name || "default");
        const venueName = String(name || id || "경기장").trim() || "경기장";
        if (!venueMap.has(venueId)) venueMap.set(venueId, venueName);
      };
      addVenue(currentVenueId(), currentVenueName());
      addVenue(selectedVenueId, selectedVenueName);
      loadRoster().forEach(player => addVenue(player.venueId, player.venueName));
      return Array.from(venueMap.entries()).sort((a, b) => a[1].localeCompare(b[1], "ko"));
    }

    function venueSelectMarkupForRoster(player = {}, key = "") {
      const selectedId = normalizeKey(player.venueId || currentVenueId());
      const options = registeredVenueOptions(player.venueId, player.venueName).map(([id, name]) => {
        const selected = id === selectedId ? "selected" : "";
        return `<option value="${escapeAttr(id + "||" + name)}" ${selected}>${escapeHtml(name)}</option>`;
      }).join("");
      return `<select class="mini-input roster-venue-select-v121" onchange="updateRosterVenue('${escapeAttr(key)}', this.value)">${options}</select>`;
    }

    function updateRosterVenue(key, packedValue) {
      const [rawId, ...nameParts] = String(packedValue || "").split("||");
      const venueName = (nameParts.join("||") || rawId || "경기장").trim();
      const venueId = normalizeKey(rawId || venueName);
      const roster = loadRoster();
      let changed = null;
      let previousVenueId = "";
      const nextRoster = roster.map(player => {
        if (!rosterKeyMatches(player, key)) return player;
        previousVenueId = player.venueId || "";
        // v329: numbers are per venue, so a player moved to another venue gets that venue's next number.
        changed = normalizeRosterPlayer({ ...player, venueId, venueName, no: String(player.venueId || "") === venueId ? player.no : undefined });
        return changed;
      });
      if (!changed) return;
      saveRoster(nextRoster);
      if (isAdminUser()) {
        if (previousVenueId && previousVenueId !== changed.venueId) removeAdminRosterPlayer({ ...changed, venueId: previousVenueId });
        persistAdminRosterPlayer(changed);
      }
      renderDbPage();
    }

    function handleRosterAction(key, action) {
      if (action === "delete") return deleteRosterPlayer(key);
      if (action === "active") return setRosterActiveState(key, true);
      if (action === "inactive") return setRosterActiveState(key, false);
      renderDbPage();
    }

    function setRosterActiveState(key, active) {
      const roster = loadRoster();
      let changedPlayer = null;
      const nextRoster = roster.map(player => {
        if (!rosterKeyMatches(player, key)) return player;
        changedPlayer = normalizeRosterPlayer({ ...player, active });
        return changedPlayer;
      });
      if (!changedPlayer) return;
      saveRoster(nextRoster);
      if (isAdminUser()) persistAdminRosterPlayer(changedPlayer);
      renderDbPage();
    }

    function renderDbPage(update = "page") {
      setUiSurfaceV149("player-management");
      if (!canOperate()) return renderLoginPage("선수 명단은 경기장 계정 또는 관리자만 사용할 수 있습니다.");
      document.body.classList.remove("tv-mode");
      document.body.classList.add("db-light-page-v96");
      if (update === "page") requestRosterCloudLoad();
      const roster = loadRoster();
      const teams = Array.from(new Set(roster.map(player => player.team).filter(Boolean))).sort();
      const filtered = getDbFilteredRoster(roster);
      const visibleSelectedCount = filtered.filter(player => dbSelectedIds.has(rosterRecordKey(player))).length;
      const visibleActiveCount = filtered.filter(player => player.active).length;
      const allVisibleSelected = visibleActiveCount > 0 && filtered.filter(player => player.active).every(player => dbSelectedIds.has(rosterRecordKey(player)));
      const activeCount = roster.filter(player => player.active).length;
      const favoriteCount = roster.filter(player => player.favorite).length;
      const missingContactCount = roster.filter(player => contactStatusOf(player) === "missing").length;
      const fixedVenueName = currentVenueName();
      const rosterColspan = isAdminUser() ? 9 : 8;

      const markup = `
        <div class="db-page player-db-light-v96 player-db-v121 app-shell-v212 db-shell-v212">
          ${renderUnifiedPageHeaderV173({
            className: "db-titlebar-v131 db-titlebar-v132",
            kicker: "선수 관리",
            title: "선수 명단",
            description: "선수 등록, 명부 정리, 참가자 선택을 같은 흐름으로 관리합니다.",
            stats: [
              { label: "경기장", value: fixedVenueName || "-" },
              { label: "전체 선수", value: `${roster.length}명` },
              { label: "표시", value: `${filtered.length}명` },
              { label: "선택", value: `${visibleSelectedCount}명` }
            ]
          })}
          ${renderDbCommandBarV212(fixedVenueName)}
          <div class="db-grid db-player-layout-v98 db-player-layout-v99 db-player-layout-v121 ui-workspace-v212 db-workspace-v212"><aside class="db-player-side-v98 db-player-side-v99">
            <section class="card ui-panel-v212 db-quick-add-card-v96 db-register-card-v121" id="dbQuickAddPanel">
              <div class="db-panel-title"><h2>선수 등록</h2><span class="pill">${escapeHtml(fixedVenueName)}</span></div>
              <div class="db-register-form-v121">
                <div class="db-form-row-v121">${isAdminUser()
                  ? `<label for="dbAdminVenue">경기장</label><select class="mini-input" id="dbAdminVenue">${registeredVenueOptions().map(([id, name]) => `<option value="${escapeAttr(`${id}||${name}`)}" ${id === (dbAdminVenueChoiceV329 || currentVenueId()) ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}</select>`
                  : `<label>경기장</label><div class="db-fixed-value-v121">${escapeHtml(fixedVenueName)}</div>`}</div>
                <div class="db-form-row-v121"><label for="dbRealName">실명</label><input class="mini-input" id="dbRealName" placeholder="입력" /></div>
                <div class="db-form-row-v121"><label for="dbNickname">닉네임</label><input class="mini-input" id="dbNickname" placeholder="입력" /></div>
                <div class="db-form-row-v121"><label for="dbTeam">팀명</label><input class="mini-input" id="dbTeam" list="dbTeamDatalist" placeholder="입력" autocomplete="off" /><datalist id="dbTeamDatalist">${teams.map(t => `<option value="${escapeAttr(t)}"></option>`).join("")}</datalist></div>
                <div class="db-form-row-v121"><label for="dbContact">연락처</label><input class="mini-input" id="dbContact" placeholder="입력" /></div>
                <div class="db-form-row-v121"><label for="dbMemo">메모</label><input class="mini-input" id="dbMemo" placeholder="입력" /></div>
              </div>
              <button class="primary db-primary-action-v120 db-primary-action-v121" onclick="addRosterPlayer()">선수 추가</button>
            </section>

            <section class="card ui-panel-v212 selected-box db-selected-card-v121"><div class="db-panel-title"><h2>참가자 선택</h2><span class="pill"><span id="selectedCount">0</span>명 선택</span></div><div class="db-actions db-selected-actions-v121" style="margin-bottom:10px;"><button class="ghost" onclick="selectRecentPlayers()">최근 참가자</button><button class="ghost" onclick="selectFavoritePlayers()">즐겨찾기</button><button class="ghost" onclick="clearSelectedPlayers()">선택 해제</button></div><div id="selectedPreview" class="finalist-grid selected-preview-v145"></div><button class="primary db-primary-action-v120 db-primary-action-v121" onclick="applySelectedPlayersToTournament()">선택 선수로 대진 생성 준비</button></section>
          </aside><main class="db-player-main-v98 db-player-main-v99"><section class="card ui-panel-v212 db-roster-list-card-v98 db-roster-list-card-v99"><div class="db-panel-title"><div><h2>선수 명부</h2><div class="meta">총 ${roster.length}명 · 표시 ${filtered.length}명</div></div><div class="db-actions db-filter-actions"><input class="mini-input" aria-label="선수 명단 검색" placeholder="검색(이름/팀/경기장)" value="${escapeHtml(dbSearchText)}" oninput="setDbSearch(this.value)"  /><select aria-label="팀 필터" onchange="setDbTeamFilter(this.value)" ><option value="전체">전체 팀</option>${teams.map(team => `<option value="${escapeHtml(team)}" ${team === dbTeamFilter ? "selected" : ""}>${escapeHtml(team)}</option>`).join("")}</select><select aria-label="선수 상태 필터" onchange="setDbStatusFilter(this.value)" >${["전체", "활성", "비활성", "즐겨찾기", "연락처 있음", "연락처 없음"].map(value => `<option value="${value}" ${value === dbStatusFilter ? "selected" : ""}>${value}</option>`).join("")}</select></div></div><div class="db-stat-grid"><div class="db-stat"><small>전체 선수</small><strong>${roster.length}</strong></div><div class="db-stat"><small>활성 선수</small><strong>${activeCount}</strong></div><div class="db-stat"><small>즐겨찾기</small><strong>${favoriteCount}</strong></div><div class="db-stat"><small>연락처 미등록</small><strong>${missingContactCount}</strong></div></div><div class="db-bulk-toolbar"><div><label class="db-checkline"><input type="checkbox" ${allVisibleSelected ? "checked" : ""} onchange="toggleVisibleSelectAll(this.checked)" /> 일괄 선택</label><span class="hint db-bulk-count-v130">${filtered.length}명 · 선택 ${visibleSelectedCount}명</span></div><div class="db-bulk-buttons"><button class="ghost" onclick="selectVisiblePlayers()">전체 선택</button><button class="ghost" onclick="deselectVisiblePlayers()">선택 해제</button><button class="ghost" onclick="selectAllActivePlayers()">활성 선수만 선택</button><button class="ghost roster-bulk-delete-v329" onclick="deleteSelectedRosterPlayersV329()" ${visibleSelectedCount ? "" : "disabled"}>선택 ${visibleSelectedCount}명 삭제</button>${dbSortButton("no", "번호")}${dbSortButton("realName", "실명")}${dbSortButton("nickname", "닉네임")}${dbSortButton("team", "팀명")}${isAdminUser() ? dbSortButton("venue", "경기장") : ""}${dbSortButton("createdAt", "등록일")}</div></div><div class="roster-table-wrap db-roster-scroll-v98 db-roster-scroll-v99"><table class="roster-table roster-table-v121 ${isAdminUser() ? "roster-table-admin-v203" : "roster-table-venue-v203"}"><thead><tr><th><input aria-label="표시된 활성 선수 일괄 선택" type="checkbox" ${allVisibleSelected ? "checked" : ""} onchange="toggleVisibleSelectAll(this.checked)" /></th><th>★</th>${isAdminUser() ? `<th><button class="ghost table-sort-btn" onclick="setDbSort('venue')">경기장${dbSortField === "venue" ? (dbSortDir === "asc" ? " ▲" : " ▼") : ""}</button></th>` : ""}<th><button class="ghost table-sort-btn" onclick="setDbSort('realName')">실명${dbSortField === "realName" ? (dbSortDir === "asc" ? " ▲" : " ▼") : ""}</button></th><th><button class="ghost table-sort-btn" onclick="setDbSort('nickname')">닉네임${dbSortField === "nickname" ? (dbSortDir === "asc" ? " ▲" : " ▼") : ""}</button></th><th><button class="ghost table-sort-btn" onclick="setDbSort('team')">팀명${dbSortField === "team" ? (dbSortDir === "asc" ? " ▲" : " ▼") : ""}</button></th><th>연락처</th><th>메모</th><th>상태&관리</th></tr></thead><tbody>${filtered.map(player => renderRosterRow(player)).join("") || `<tr><td colspan="${rosterColspan}"><div class="db-empty">${roster.length ? "조건에 맞는 선수가 없습니다." : "등록된 선수가 없습니다."}</div></td></tr>`}</tbody></table></div></section>${renderMemberCardV331()}</main></div></div>`;
      if (update !== "page" && app.querySelector(".db-roster-list-card-v99")) {
        const template = document.createElement("template");
        template.innerHTML = markup;
        const regions = [".db-titlebar-v132", ".db-roster-list-card-v99 .meta", ".db-bulk-toolbar", ".roster-table"];
        if (update === "cloud") regions.push("#dbTeamDatalist", ".db-filter-actions select", ".db-stat-grid");
        replaceFilterResults(template.content, regions);
        if (update === "cloud") updateSelectedPreview();
        return;
      }
      app.innerHTML = markup;
      updateSelectedPreview();
    }

    function runDuplicateNameMigration() {
      // [v114 동명이인 정리] 전 경기장 기준 실명 동명이인에게 등록순 B·C·D 접미사 부여 (관리자 전용)
      if (!isAdminUser()) { alert("관리자만 실행할 수 있습니다."); return; }
      if (!confirm("전체 경기장의 동명이인에게 등록순으로 B·C·D 접미사를 부여합니다.\n실행 전 Firebase 데이터 백업을 권장합니다. 계속할까요?")) return;
      const db = initFirebase();
      if (!db || !currentAuthUser) { alert("저장 연결이 필요합니다."); return; }
      db.ref("venues").get().then(snapshot => {
        const allVenues = snapshot.val() || {};
        const entries = [];
        Object.keys(allVenues).forEach(vId => {
          const players = (allVenues[vId] || {}).players || {};
          Object.keys(players).forEach(key => {
            const p = players[key] || {};
            const realName = String(p.realName || "").trim();
            if (!realName) return; // 실명 없는 선수는 제외
            entries.push({ vId, key, realName, createdAt: p.createdAt || "" });
          });
        });
        const groups = {};
        entries.forEach(e => { (groups[e.realName] = groups[e.realName] || []).push(e); });
        const SUFFIX = "BCDEFGHIJKLMNOPQRSTUVWXYZ";
        const updates = {};
        let changed = 0;
        Object.keys(groups).forEach(name => {
          const list = groups[name];
          if (list.length < 2) return; // 동명이인 아님
          list.sort((a, b) => {
            if (!a.createdAt && !b.createdAt) return 0;
            if (!a.createdAt) return 1;
            if (!b.createdAt) return -1;
            return a.createdAt < b.createdAt ? -1 : (a.createdAt > b.createdAt ? 1 : 0);
          });
          list.forEach((e, idx) => {
            if (idx === 0) return; // 첫 등록자는 원래 실명 유지
            const suffix = SUFFIX[idx - 1] || ("_" + (idx + 1));
            updates["venues/" + e.vId + "/players/" + e.key + "/realName"] = name + suffix;
            changed++;
          });
        });
        if (changed === 0) { alert("정리할 동명이인이 없습니다. (이미 구분되어 있거나 중복 없음)"); return; }
        db.ref().update(updates).then(() => {
          dbCloudLoadedVenueId = null; // 캐시 무효화 → 재로드
          alert("동명이인 정리 완료: " + changed + "명에게 접미사를 부여했습니다.");
        }).catch(err => alert("정리 저장 실패: " + (err.message || err)));
      }).catch(err => alert("경기장 데이터 로드 실패: " + (err.message || err)));
    }

    function renderRosterRow(player) {
      const key = rosterRecordKey(player);
      const activeAction = player.active ? "active" : "inactive";
      const venueCell = isAdminUser() ? `<td data-label="경기장">${venueSelectMarkupForRoster(player, key)}</td>` : "";
      return `<tr><td data-label="참가"><input type="checkbox" data-roster-select value="${escapeAttr(key)}" ${dbSelectedIds.has(key) ? "checked" : ""} ${player.active ? "" : "disabled"} onchange="toggleDbSelected('${escapeAttr(key)}', this.checked)" /></td><td data-label="즐겨찾기"><button class="ghost roster-star-btn-v121" onclick="toggleRosterField('${escapeAttr(key)}', 'favorite')">${player.favorite ? "★" : "☆"}</button></td>${venueCell}<td data-label="실명"><input class="mini-input" placeholder="입력" value="${escapeHtml(player.realName || "")}" onchange="updateRosterInline('${escapeAttr(key)}', 'realName', this.value)" /></td><td data-label="닉네임"><div class="roster-nick-v329">${playerNoBadgeV329(player)}<input class="mini-input" placeholder="입력" value="${escapeHtml(player.nickname || "")}" onchange="updateRosterInline('${escapeAttr(key)}', 'nickname', this.value)" /></div></td><td data-label="팀명"><input class="mini-input" placeholder="입력" value="${escapeHtml(player.team || "")}" onchange="updateRosterInline('${escapeAttr(key)}', 'team', this.value)" /></td><td data-label="연락처"><input class="mini-input" placeholder="입력" value="${escapeHtml(player.contact || "")}" onchange="updateRosterInline('${escapeAttr(key)}', 'contact', this.value)" /></td><td data-label="메모"><input class="mini-input" placeholder="입력" value="${escapeHtml(player.memo || "")}" onchange="updateRosterInline('${escapeAttr(key)}', 'memo', this.value)" /></td><td data-label="상태&관리"><div class="roster-actions-v329"><select class="mini-input roster-action-select-v121 ${player.active ? "active" : "inactive"}" onchange="handleRosterAction('${escapeAttr(key)}', this.value)"><option value="active" ${activeAction === "active" ? "selected" : ""}>활성</option><option value="inactive" ${activeAction === "inactive" ? "selected" : ""}>비활성</option></select><button type="button" class="ghost roster-delete-v329" aria-label="${escapeAttr(`${player.nickname || player.realName || "선수"} 삭제`)}" onclick="deleteRosterPlayer('${escapeAttr(key)}')">삭제</button></div></td></tr>`;
    }

    function getCurrentTournamentId() {
      ensureStateDefaults();
      const params = getHashParams();
      const fromHash = params.get("t") || params.get("tournamentId");
      if (fromHash) {
        firebaseTournamentId = normalizeKey(String(fromHash).trim()) || DEFAULT_TOURNAMENT_ID;
        safeSetItem("mini4wdTournamentId", firebaseTournamentId);
        return firebaseTournamentId;
      }
      const canonicalId = buildAutoTournamentId();
      const signature = canonicalId;
      const storedSignature = localStorage.getItem("mini4wdActiveLiveSignature") || "";
      const storedId = localStorage.getItem("mini4wdActiveLiveId") || "";
      const terminalLiveId = ["finished", "archived"].includes(state.tournament.status)
        ? normalizeOptionalKeyV278(state.tournament.liveId || storedId)
        : "";
      if (state.tournament.status === "running") {
        const explicitLiveId = normalizeOptionalKeyV278(state.tournament.liveId);
        if (explicitLiveId) {
          // v278 IDs are unique tournament-instance identifiers. Once a
          // running state carries one, changing venue/name/signature metadata
          // must never retarget sync to a newly-built canonical ID.
          firebaseTournamentId = explicitLiveId;
          state.tournament.liveId = explicitLiveId;
          state.tournament.liveSignature = signature;
        } else if (storedId && storedSignature === signature) {
          firebaseTournamentId = storedId;
          state.tournament.liveId = storedId;
          state.tournament.liveSignature = signature;
        } else {
          firebaseTournamentId = canonicalId;
          state.tournament.liveId = canonicalId;
          state.tournament.liveSignature = signature;
        }
        safeSetItem("mini4wdActiveLiveId", firebaseTournamentId);
        safeSetItem("mini4wdActiveLiveSignature", signature);
      } else if (terminalLiveId) {
        // Recovered/taken-over tournaments may intentionally use an ID that is
        // different from today's canonical name. Keep that exact remote target
        // through finish sync and active-registry release.
        firebaseTournamentId = terminalLiveId;
      } else {
        firebaseTournamentId = canonicalId;
      }
      safeSetItem("mini4wdTournamentId", firebaseTournamentId);
      return firebaseTournamentId;
    }

    function getViewerTournamentIdV278() {
      const params = getHashParams();
      return normalizeKey(String(params.get("t") || params.get("tournamentId") || "").trim()) || DEFAULT_TOURNAMENT_ID;
    }

    function getWritableTournamentIdV278(sourceState = state) {
      const sourceStatus = String(sourceState?.tournament?.status || "");
      const explicitLiveId = normalizeOptionalKeyV278(sourceState?.tournament?.liveId);
      if (["running", "finished", "archived"].includes(sourceStatus) && explicitLiveId) return explicitLiveId;
      return getCurrentTournamentId();
    }


    function setTournamentField(field, value) {
      ensureStateDefaults();
      if (field === "venue" && isVenueUser()) value = currentVenueName();
      state.tournament[field] = value;
      saveLiveState();
    }

    function validateTournamentMetaRequired() {
      ensureStateDefaults();
      if (isVenueUser()) state.tournament.venue = currentVenueName();
      else snapTournamentVenueV310();
      if (!state.tournament.name.trim()) { showError("대회명을 입력해야 시작할 수 있습니다."); alert("대회명을 입력하세요."); return false; }
      if (!state.tournament.venue.trim()) { showError("경기장을 입력해야 시작할 수 있습니다."); alert("경기장을 입력하세요."); return false; }
      state.tournament.raceClass = normalizeRaceClassName(state.tournament.raceClass);
      return true;
    }

    function resolvePlayerIdentity(player) {
      if (!player || player.isEmptyLane) return { playerId: "", realName: "", contact: "", no: "" };
      const sourcePlayerId = player.sourcePlayerId || player.originalPlayerId || player.basePlayerId || player.id;
      const memberNo = memberNoFromIdV331(sourcePlayerId) || memberNoFromIdV331(player.id);
      if (memberNo) return { playerId: `m${memberNo}`, realName: memberRealNamesV331[memberNo]?.realName || player.realName || "", contact: "", no: memberNo };
      const match = loadRoster().find(item => item.id === sourcePlayerId || item.id === player.id) || findRosterMatch(player.name, player.team);
      return { playerId: match?.id || sourcePlayerId || player.id || "", realName: match?.realName || player.realName || "", contact: match?.contact || player.contact || "", no: playerNoOfV329(match) || "" };
    }
function exportTournamentCsv() {
      ensureTournamentStarted();
      const rows = getStageResultRows();
      if (!rows.length) return alert("다운로드할 경기 결과가 없습니다.");
      const headers = ["경기일시", "종료일시", "대회상태", "대회명", "경기장", "경기장ID", "클래스", "경기방식", "레인수", "차수", "단계", "조", "레인", "선수ID", "선수번호", "실명", "연락처", "선수명", "팀명", "점수", "결과", "비고"];
      downloadTextFile(`tournament_result_${Date.now()}.csv`, toCsv([headers, ...rows.map(row => headers.map(header => row[header] ?? ""))]));
    }

    function makePublicRecord(record) {
      const publicRows = (record.rows || []).map(row => ({
        차수: row.차수 || "",
        단계: row.단계 || "",
        조: row.조 || "",
        레인: row.레인 || "",
        선수명: row.선수명 || row.닉네임 || "",
        ...(Number(row.선수번호) > 0 ? { 선수번호: Number(row.선수번호) } : {}),
        ...(Number(row.선수번호) > 0 && String(row.선수ID || "") === `m${Number(row.선수번호)}` ? { 회원: true } : {}),
        팀명: row.팀명 || "",
        점수: row.점수 ?? "",
        결과: row.결과 || "",
        비고: row.비고 || "",
        ...(row.기록 ? { 기록: String(row.기록).slice(0, 40) } : {})
      }));
      const winners = publicRows.filter(row => row.결과 === "최종우승").map(row => row.선수명).filter(Boolean);
      return {
        protocolVersion: RTDB_WRITE_PROTOCOL_V279,
        id: record.id,
        sourceTournamentId: record.sourceTournamentId || "",
        registryGeneration: String(record.registryGeneration || ""),
        venueId: record.venueId || "",
        venueName: record.venueName || "",
        raceClass: normalizeRaceClassName(record.raceClass || "오픈"),
        tournamentName: record.tournamentName || "",
        startedAtISO: record.startedAtISO || "",
        endedAtISO: record.endedAtISO || "",
        createdAt: record.createdAt || new Date().toISOString(),
        mode: record.mode || "",
        laneCount: record.laneCount || 3,
        ...(record.trophy === true ? { trophy: true } : {}),
        ...(record.grand === true ? { grand: true } : {}),
        participantCount: new Set(publicRows.filter(row => row.결과 !== "빈 레인").map(row => `${row.선수명}|${row.팀명}`)).size,
        winners,
        rows: publicRows
      };
    }

    function makeTournamentRecord() {
      ensureStateDefaults();
      const id = getWritableTournamentIdV278(state)
        || state.tournament.recordId
        || state.tournament.id
        || `record-${Date.now()}`;
      state.tournament.recordId = id;
      return { protocolVersion: RTDB_WRITE_PROTOCOL_V279, id, sourceTournamentId: getWritableTournamentIdV278(state), registryGeneration: String(state.tournament.activeRegistryGeneration || ""), venueId: currentVenueId(), venueName: state.tournament.venue || currentVenueName(), raceClass: normalizeRaceClassName(state.tournament.raceClass), tournamentName: state.tournament.name || "", startedAtISO: state.tournament.startedAtISO || "", endedAtISO: state.tournament.endedAtISO || "", createdAt: state.tournament.endedAtISO || new Date(firebaseServerNowV279()).toISOString(), mode: state.settings.matchMode, laneCount: state.settings.laneCount, ...(state.tournament.trophy === true ? { trophy: true } : {}), ...(state.tournament.trophy === true && state.tournament.grand === true ? { grand: true } : {}), rows: getStageResultRows() };
    }

    function makeTournamentRecordFromStateV278(sourceState, fallbackId = "") {
      if (!sourceState || typeof sourceState !== "object") return null;
      const previousState = state;
      const previousRoundIndex = activeRoundIndex;
      let rows = [];
      let normalized = null;
      try {
        normalized = normalizeImportedState(JSON.parse(JSON.stringify(sourceState)));
        state = normalized;
        activeRoundIndex = Math.max(0, Math.min(
          Number(normalized.activeRoundIndex || 0),
          Math.max(0, (normalized.qualifierRounds || []).length - 1)
        ));
        rows = getStageResultRows();
      } finally {
        state = previousState;
        activeRoundIndex = previousRoundIndex;
      }
      const tournament = normalized?.tournament || sourceState.tournament || {};
      const settings = normalized?.settings || sourceState.settings || {};
      const sourceTournamentId = normalizeOptionalKeyV278(tournament.liveId) || fallbackId || "";
      return {
        protocolVersion: RTDB_WRITE_PROTOCOL_V279,
        id: sourceTournamentId || tournament.recordId || `record-${Date.now()}`,
        sourceTournamentId,
        registryGeneration: String(tournament.activeRegistryGeneration || ""),
        venueId: normalizeKey(tournament.venueId || tournament.venue || tournament.venueName || ""),
        venueName: tournament.venue || tournament.venueName || "",
        raceClass: normalizeRaceClassName(tournament.raceClass || "오픈"),
        tournamentName: tournament.name || "",
        startedAtISO: tournament.startedAtISO || "",
        endedAtISO: tournament.endedAtISO || "",
        createdAt: tournament.endedAtISO || new Date().toISOString(),
        mode: settings.matchMode || "",
        laneCount: Number(settings.laneCount || 3),
        ...(tournament.trophy === true ? { trophy: true } : {}),
        ...(tournament.trophy === true && tournament.grand === true ? { grand: true } : {}),
        rows
      };
    }

    function saveTournamentRecordLocallyV278(record) {
      if (!record?.id) return false;
      const local = loadLocalResultLogs().filter(item => item.id !== record.id);
      local.push(record);
      safeSetItem(LOCAL_RESULT_LOGS_KEY, JSON.stringify(local));
      return true;
    }

    async function publishFinishedTournamentRecordV278(db, record, { saveLocal = false } = {}) {
      if (!record?.id) return true;
      if (!db || !currentAuthUser) throw new Error("종료 결과 기록 저장 연결 준비 안됨");
      const strictSourceId = Number(record.protocolVersion || 0) >= RTDB_WRITE_PROTOCOL_V279
        ? normalizeOptionalKeyV278(record.sourceTournamentId)
        : "";
      const publishRecord = strictSourceId ? { ...record, id: strictSourceId } : record;
      const publicRecord = makePublicRecord(publishRecord);
      await Promise.all([
        db.ref(`${RESULT_LOGS_PATH}/${publishRecord.venueId}/${publishRecord.id}`).set(publishRecord),
        db.ref(`${PUBLIC_HISTORY_PATH}/${publishRecord.id}`).set(publicRecord)
      ]);
      if (saveLocal) saveTournamentRecordLocallyV278(publishRecord);
      return true;
    }

    function saveTournamentRecord() {
      const record = makeTournamentRecord();
      saveTournamentRecordLocallyV278(record);
      const db = initFirebase();
      if (db && currentAuthUser) {
        publishFinishedTournamentRecordV278(db, record).catch(error => console.warn("tournament result log save failed", error));
      }
    }

    function loadLocalResultLogs() {
      try { const data = JSON.parse(localStorage.getItem(LOCAL_RESULT_LOGS_KEY) || "[]"); return Array.isArray(data) ? data : []; } catch (e) { return []; }
    }

    function finishTournament() {
      finishTournamentAsyncV116();
    }

    function reconcileLocalRunningFinishConflictV278(id, remoteState) {
      if (!remoteState || liveFreshStatusV272(remoteState) !== "running") return false;
      const previousSignature = state?.tournament?.liveSignature || "";
      const reconciledState = normalizeImportedState(remoteState);
      reconciledState.tournament.liveId = id;
      reconciledState.tournament.liveSignature = reconciledState.tournament.liveSignature || previousSignature || id;
      reconciledState.tournament.finishSyncPending = false;
      reconciledState.tournament.finishSyncError = "";
      delete reconciledState.tournament.finishSyncTerminalUpdatedAt;
      state = reconciledState;
      activeRoundIndex = Math.max(0, Math.min(
        Number(state.activeRoundIndex || 0),
        Math.max(0, (state.qualifierRounds || []).length - 1)
      ));
      state.activeRoundIndex = activeRoundIndex;
      firebaseTournamentId = id;
      safeSetItem("mini4wdTournamentId", id);
      safeSetItem("mini4wdActiveLiveId", id);
      safeSetItem("mini4wdActiveLiveSignature", state.tournament.liveSignature || id);
      persistCurrentState();
      return true;
    }

    function isExactRetiredFinishConflictV278(remoteState, expectedAttemptId = "") {
      const tournament = remoteState?.tournament || {};
      const marker = tournament.terminalSyncConflictV278 || {};
      const remoteAttemptId = terminalAttemptIdentityV278(remoteState);
      return Boolean(
        tournament.status === "finished"
        && tournament.finishSyncPending !== true
        && marker.kind === "finish"
        && marker.reason === "divergent-terminal-public"
        && (!expectedAttemptId || remoteAttemptId === expectedAttemptId)
        && (!marker.privateAttemptId || marker.privateAttemptId === remoteAttemptId)
      );
    }

    async function retireLocalDivergentFinishPendingV278(db, id, expectedState, publicTerminal) {
      const expectedAttemptId = terminalAttemptIdentityV278(expectedState);
      const expectedTerminalAt = Number(expectedState?.tournament?.finishSyncTerminalUpdatedAt || 0);
      const expectedGeneration = String(expectedState?.tournament?.activeRegistryGeneration || "");
      const publicAttemptId = terminalAttemptIdentityV278(publicTerminal);
      if (!db || !id || !expectedAttemptId || !publicAttemptId || expectedAttemptId === publicAttemptId) return null;
      try {
        const result = await runExistingServerValueTransactionV289(db.ref(`tournaments/${id}`), currentRecord => {
          const currentState = currentRecord?.state || currentRecord;
          const tournament = currentState?.tournament || {};
          if (tournament.status !== "finished" || tournament.finishSyncPending !== true) return;
          if (terminalAttemptIdentityV278(currentState) !== expectedAttemptId) return;
          const currentTerminalAt = Number(tournament.finishSyncTerminalUpdatedAt || 0);
          if (expectedTerminalAt && currentTerminalAt && currentTerminalAt !== expectedTerminalAt) return;
          const currentGeneration = String(tournament.activeRegistryGeneration || "");
          if ((expectedGeneration || currentGeneration) && currentGeneration !== expectedGeneration) return;
          const nextState = {
            ...currentState,
            tournament: {
              ...tournament,
              finishSyncPending: false,
              finishSyncPublisherToken: "",
              finishSyncPublisherAt: 0,
              finishSyncError: "공개 LIVE에 다른 종료 시도가 이미 확정되어 종료 재시도를 중단했습니다.",
              terminalSyncConflictV278: {
                kind: "finish",
                reason: "divergent-terminal-public",
                privateAttemptId: expectedAttemptId,
                publicAttemptId,
                publicUpdatedAt: liveFreshTimestampV272(publicTerminal),
                detectedAt: new Date().toISOString()
              }
            }
          };
          return tournamentRecordWithStateV278(currentRecord, nextState);
        });
        const finalRecord = result?.snapshot?.val ? result.snapshot.val() : null;
        const finalState = finalRecord?.state || finalRecord;
        return isExactRetiredFinishConflictV278(finalState, expectedAttemptId) ? finalState : null;
      } catch (error) {
        console.warn("v278 local divergent terminal retirement failed", error);
        return null;
      }
    }

    async function syncFinishedTournamentStateV278(reason = "tournament-finish") {
      ensureStateDefaults();
      if (state.tournament.status !== "finished") return false;
      const retryingExistingPending = state.tournament.finishSyncPending === true;
      // Publish the pending marker with the terminal private state first. If
      // the public write fails or the tab disappears, another session can
      // discover that the finish still needs reconciliation.
      state.tournament.finishSyncPending = true;
      state.tournament.finishSyncError = "";
      // The finish timestamp is semantic, not a retry timestamp. Keeping it
      // stable lets a newer remote resume reject a stale tab's later retry.
      const terminalUpdatedAt = Number(
        state.tournament.finishSyncTerminalUpdatedAt
        || state.updatedAt
        || firebaseServerNowV279()
      );
      state.tournament.finishSyncTerminalUpdatedAt = terminalUpdatedAt;
      state.updatedAt = terminalUpdatedAt;
      persistCurrentState();
      const db = initFirebase();
      if (!db) {
        state.tournament.finishSyncError = "저장 연결 준비 안됨";
        persistCurrentState();
        return false;
      }
      const id = getWritableTournamentIdV278(state);
      if (retryingExistingPending) {
        try {
          const privateSnapshot = await db.ref(`tournaments/${id}`).get();
          const privateRecord = privateSnapshot?.val ? privateSnapshot.val() : null;
          const remoteState = privateRecord?.state || privateRecord;
          const localAttemptId = terminalAttemptIdentityV278(state);
          const remoteAttemptId = terminalAttemptIdentityV278(remoteState);
          if (liveFreshStatusV272(remoteState) === "running") {
            const expectedGeneration = String(state.tournament?.activeRegistryGeneration || "");
            const expectedPreviousUpdatedAt = Number(state.tournament?.finishSyncPreviousUpdatedAt || 0);
            const expectedVenueId = currentVenueId();
            const remoteGeneration = liveRegistryGenerationV278(remoteState);
            const remoteVenueId = normalizeOptionalKeyV278(
              remoteState?.tournament?.venueId
              || remoteState?.tournament?.venue
              || remoteState?.tournament?.venueName
              || ""
            );
            let verifiedRunning = null;
            let exactRetryBase = Boolean(
              expectedGeneration
              && expectedPreviousUpdatedAt
              && remoteGeneration === expectedGeneration
              && remoteVenueId === expectedVenueId
              && liveFreshTimestampV272(remoteState) === expectedPreviousUpdatedAt
            );
            if (exactRetryBase) {
              verifiedRunning = await readVerifiedRunningTournamentV278(db, id);
              exactRetryBase = Boolean(
                verifiedRunning.valid
                && verifiedRunning.venueId === expectedVenueId
                && verifiedRunning.registryGeneration === expectedGeneration
                && liveFreshTimestampV272(verifiedRunning.privateState) === expectedPreviousUpdatedAt
              );
            }
            const claimLease = window.claimOperationLeaseV178;
            const verifyLease = window.__mini4wdVerifyOperationLeaseV278;
            let retryLeaseReady = false;
            if (exactRetryBase && typeof claimLease === "function" && typeof verifyLease === "function") {
              const claimed = await claimLease("finish-retry-preflight-v279", false, {
                venueId: expectedVenueId,
                venueName: state.tournament?.venue || state.tournament?.venueName || "",
                tournamentId: id,
                tournamentName: state.tournament?.name || "",
                registryGeneration: expectedGeneration,
                status: "running"
              });
              if (claimed) {
                const reverifiedRunning = await readVerifiedRunningTournamentV278(db, id);
                retryLeaseReady = Boolean(
                  reverifiedRunning.valid
                  && reverifiedRunning.venueId === expectedVenueId
                  && reverifiedRunning.registryGeneration === expectedGeneration
                  && liveFreshTimestampV272(reverifiedRunning.privateState) === expectedPreviousUpdatedAt
                  && await verifyLease({
                    venueId: expectedVenueId,
                    tournamentId: id,
                    registryGeneration: expectedGeneration
                  })
                );
                verifiedRunning = reverifiedRunning.valid ? reverifiedRunning : verifiedRunning;
              }
            }
            if (!retryLeaseReady) {
              const authoritativeRunning = verifiedRunning?.privateState || remoteState;
              reconcileLocalRunningFinishConflictV278(id, authoritativeRunning);
              return false;
            }
            // The first terminal write may have failed after local persistence.
            // An exact unchanged running base can safely reuse the stable
            // terminal attempt after renewing its lease and fence.
            refreshLocalLiveWriteFenceV278(state);
          }
          if (
            remoteState?.tournament?.status === "finished"
            && remoteState.tournament.finishSyncPending === true
            && localAttemptId
            && remoteAttemptId === localAttemptId
          ) {
            const repairPendingFinish = window.__mini4wdRepairRemoteFinishedSyncV278;
            if (typeof repairPendingFinish !== "function") {
              state.tournament.finishSyncError = "종료 복구 기능을 준비하지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.";
              persistCurrentState();
              return false;
            }
            await repairPendingFinish(id, remoteState);
            const repairedSnapshot = await db.ref(`tournaments/${id}`).get();
            const repairedRecord = repairedSnapshot?.val ? repairedSnapshot.val() : null;
            const repairedState = repairedRecord?.state || repairedRecord;
            if (liveFreshStatusV272(repairedState) === "running") {
              reconcileLocalRunningFinishConflictV278(id, repairedState);
              return false;
            }
            if (
              repairedState?.tournament?.status === "finished"
              && repairedState.tournament.finishSyncPending !== true
              && terminalAttemptIdentityV278(repairedState) === localAttemptId
            ) {
              applyAuthoritativeTournamentStateV278(id, repairedState);
              firebaseOnline = true;
              window.__mini4wdFirebaseLastSavedAt = Date.now();
              window.__mini4wdFirebaseLastError = "";
              return true;
            }
            state.tournament.finishSyncError = "서버의 종료 복구가 아직 완료되지 않았습니다. 잠시 후 다시 시도해 주세요.";
            persistCurrentState();
            return false;
          }
          if (
            remoteState?.tournament?.status === "finished"
            && remoteState.tournament.finishSyncPending !== true
            && localAttemptId
            && remoteAttemptId === localAttemptId
          ) {
            let terminalAlreadyAccepted = isExactRetiredFinishConflictV278(remoteState, localAttemptId);
            if (!terminalAlreadyAccepted) {
              const publicSnapshot = await db.ref(`${PUBLIC_LIVE_PATH}/${id}`).get();
              const publicState = publicSnapshot?.val ? publicSnapshot.val() : null;
              terminalAlreadyAccepted = Boolean(
                liveFreshStatusV272(publicState) === "finished"
                && terminalAttemptIdentityV278(publicState) === localAttemptId
              );
            }
            if (terminalAlreadyAccepted) {
              applyAuthoritativeTournamentStateV278(id, remoteState);
              firebaseOnline = true;
              window.__mini4wdFirebaseLastSavedAt = Date.now();
              window.__mini4wdFirebaseLastError = "";
              return true;
            }
            state.tournament.finishSyncError = "서버의 종료 재시도 표식은 정리되었지만 공개 LIVE 종료 시도와 일치하지 않습니다.";
            persistCurrentState();
            return false;
          }
        } catch (error) {
          firebaseOnline = false;
          window.__mini4wdFirebaseLastError = error?.message || String(error || "종료 재시도 상태 확인 실패");
          state.tournament.finishSyncError = window.__mini4wdFirebaseLastError;
          persistCurrentState();
          return false;
        }
      }
      refreshLocalLiveWriteFenceV278(state);
      const privateState = exportState();
      privateState.updatedAt = state.updatedAt;
      let publishedPrivateState = privateState;
      try {
        try {
          await writeFreshTournamentStateV278(db, id, privateState, `${reason}-pending-first-v278`);
        } catch (error) {
          if (
            error?.code === "FRESH_LIVE_REJECTED_V278"
            && liveFreshStatusV272(error.currentValue) === "running"
            && reconcileLocalRunningFinishConflictV278(id, error.currentValue)
          ) {
            return false;
          }
          if (liveFreshStatusV272(error?.currentValue) !== "finished") throw error;
          const currentAttempt = terminalAttemptIdentityV278(error.currentValue);
          const localAttempt = terminalAttemptIdentityV278(privateState);
          if (!currentAttempt || !localAttempt || currentAttempt !== localAttempt) {
            if (error.currentValue) applyAuthoritativeTournamentStateV278(id, error.currentValue);
            return false;
          }
          publishedPrivateState = error.currentValue;
        }
        const publicLive = makePublicLivePayload(publishedPrivateState);
        publicLive.id = id;
        publicLive.liveSignature = publishedPrivateState?.tournament?.liveSignature || id;
        publicLive.syncReason = reason;
        try {
          await writeFreshLiveValueV272(db, `${PUBLIC_LIVE_PATH}/${id}`, publicLive, reason);
        } catch (error) {
          const currentPublicStatus = liveFreshStatusV272(error?.currentValue);
          const publicAttemptId = terminalAttemptIdentityV278(error?.currentValue);
          const privateAttemptId = terminalAttemptIdentityV278(publicLive);
          if (currentPublicStatus === "finished" && publicAttemptId && privateAttemptId && publicAttemptId !== privateAttemptId) {
            const retiredState = await retireLocalDivergentFinishPendingV278(db, id, publishedPrivateState, error.currentValue);
            if (!retiredState) throw error;
            applyAuthoritativeTournamentStateV278(id, retiredState);
            firebaseOnline = true;
            window.__mini4wdFirebaseLastSavedAt = Date.now();
            window.__mini4wdFirebaseLastError = "";
            return true;
          }
          if (currentPublicStatus !== "finished" || publicAttemptId !== privateAttemptId) throw error;
        }
        const finishRecord = publishedPrivateState?.tournament?.finishSyncRecord || null;
        await publishFinishedTournamentRecordV278(db, finishRecord, { saveLocal: true });
        firebaseOnline = true;
        window.__mini4wdFirebaseLastSavedAt = Date.now();
        window.__mini4wdFirebaseLastError = "";
      } catch (error) {
        firebaseOnline = false;
        window.__mini4wdFirebaseLastError = error?.message || String(error || "종료 저장 실패");
        state.tournament.finishSyncPending = true;
        state.tournament.finishSyncError = window.__mini4wdFirebaseLastError || "종료 상태를 서버에 저장하지 못했습니다.";
        persistCurrentState();
        return false;
      }
      // publicLive is now terminal. Clear the durable private retry marker in
      // a separate write so partial failure can never erase the only recovery
      // signal while the public record is still running.
      const clearedAt = firebaseServerNowV279();
      try {
        const expectedTerminalAt = Number(publishedPrivateState?.tournament?.finishSyncTerminalUpdatedAt || 0);
        const clearResult = await runExistingServerValueTransactionV289(db.ref(`tournaments/${id}`), currentRecord => {
          const currentState = currentRecord?.state || currentRecord;
          if (!currentState || currentState?.tournament?.status !== "finished") return;
          const currentTerminalAt = Number(currentState?.tournament?.finishSyncTerminalUpdatedAt || 0);
          if (expectedTerminalAt && currentTerminalAt && currentTerminalAt !== expectedTerminalAt) return;
          const {
            finishSyncPreviousUpdatedAt,
            finishSyncPreviousEndedAtISO,
            finishSyncPreviousEndedAtDisplay,
            finishSyncPreviousLiveStopped,
            finishSyncPreviousFirebaseAutoSave,
            finishSyncTerminalUpdatedAt,
            finishSyncPublisherToken,
            finishSyncPublisherAt,
            finishSyncRecord,
            ...finishedTournament
          } = currentState.tournament || {};
          const nextState = {
            ...currentState,
            tournament: {
              ...finishedTournament,
              finishSyncPending: false,
              finishSyncError: ""
            },
            updatedAt: Math.max(Number(currentState.updatedAt || 0), clearedAt)
          };
          return tournamentRecordWithStateV278(currentRecord, nextState);
        });
        if (!clearResult?.committed) throw new Error(`Firebase transaction was not committed: tournaments/${id}`);
        state.tournament.finishSyncPending = false;
        state.tournament.finishSyncError = "";
        [
          "finishSyncPreviousUpdatedAt",
          "finishSyncPreviousEndedAtISO",
          "finishSyncPreviousEndedAtDisplay",
          "finishSyncPreviousLiveStopped",
          "finishSyncPreviousFirebaseAutoSave",
          "finishSyncTerminalUpdatedAt",
          "finishSyncPublisherToken",
          "finishSyncPublisherAt",
          "finishSyncRecord"
        ].forEach(key => delete state.tournament[key]);
        state.updatedAt = Math.max(Number(state.updatedAt || 0), clearedAt);
        persistCurrentState();
        return true;
      } catch (error) {
        state.tournament.finishSyncPending = true;
        state.tournament.finishSyncError = error?.message || "종료 재시도 표식을 정리하지 못했습니다.";
        persistCurrentState();
        return false;
      }
    }

    async function syncFinishedTournamentAndAdvanceV278(reason = "tournament-finish") {
      ensureStateDefaults();
      if (state.tournament.status !== "finished") return false;
      const finishedTournamentId = getWritableTournamentIdV278(state);
      const finishedRegistryGeneration = String(state.tournament?.activeRegistryGeneration || "");
      const finishedVenueId = currentVenueId();
      const synced = await syncFinishedTournamentStateV278(reason);
      if (!synced) {
        renderOperator();
        if (state.tournament.status === "running" && !state.tournament.finishSyncPending) {
          alert("서버에서 더 최신의 진행 상태가 확인되어 해당 상태를 유지했습니다. 오래된 종료 재시도는 취소되었습니다.");
          return false;
        }
        alert("대회 종료 상태를 서버에 저장하지 못했습니다.\n연결을 확인한 뒤 '종료 저장 재시도'를 눌러주세요. 새 대회 전환은 보류됩니다.");
        return false;
      }
      await releaseActiveTournamentForVenue("finished-clear", finishedTournamentId, finishedRegistryGeneration, finishedVenueId);
      if (typeof window.releaseOperationLeaseV178 === "function") {
        await window.releaseOperationLeaseV178(false, finishedVenueId, {
          tournamentId: finishedTournamentId,
          registryGeneration: finishedRegistryGeneration
        });
      }
      prepareNextTournamentDraftV116("finish-auto-next");
      renderOperator();
      return true;
    }

    async function retryFinishSyncV278() {
      ensureStateDefaults();
      if (state.tournament.status !== "finished" || !state.tournament.finishSyncPending) return false;
      return syncFinishedTournamentAndAdvanceV278("tournament-finish-retry-v278");
    }
    try { window.retryFinishSyncV278 = retryFinishSyncV278; } catch (error) {}

    function getFinalWinners(finalRace = state.finalRace) {
    return getFinalGroups(finalRace).flatMap(group => getSelectedGroupPlayersV280(group));
  }

  function isTournamentFinalResultReady() {
    if (isSingleRoundChampionModeV337()) return Boolean(state.qualifierRounds?.[0]?.finalist);
    if (!state.finalRace || ["crowSemi", "ggpSemiFinal"].includes(state.finalRace.type)) return false;
    if (state.finalRace.type === "ggpFinal") return state.finalRace.group?.ggpResultConfirmed === true;
    return getFinalWinners().length > 0;
  }

    async function renewExactRunningLeaseV279(reason = "tournament-finish-preflight-v279") {
      if (!currentAuthUser) return { localOnly: true };
      const db = initFirebase();
      const claimLease = window.claimOperationLeaseV178;
      const verifyLease = window.__mini4wdVerifyOperationLeaseV278;
      if (!db || typeof claimLease !== "function" || typeof verifyLease !== "function") return null;
      const tournamentId = getWritableTournamentIdV278(state);
      const venueId = currentVenueId();
      const registryGeneration = String(state.tournament?.activeRegistryGeneration || "");
      if (!tournamentId || !venueId || !registryGeneration || state.tournament?.status !== "running") return null;
      const renewed = await claimLease(reason, false, {
        venueId,
        venueName: currentVenueName(),
        tournamentId,
        tournamentName: state.tournament?.name || "",
        registryGeneration,
        status: "running"
      });
      if (!renewed) return null;
      if (
        state.tournament?.status !== "running"
        || getWritableTournamentIdV278(state) !== tournamentId
        || currentVenueId() !== venueId
        || String(state.tournament?.activeRegistryGeneration || "") !== registryGeneration
      ) return null;
      const verified = await readVerifiedRunningTournamentV278(db, tournamentId);
      if (
        !verified.valid
        || verified.venueId !== venueId
        || verified.registryGeneration !== registryGeneration
        || !liveGenerationsMatchV278(verified.privateState, state)
      ) {
        if (verified.privateState) applyAuthoritativeTournamentStateV278(tournamentId, verified.privateState);
        return null;
      }
      if (!await verifyLease({ venueId, tournamentId, registryGeneration })) return null;
      applyAuthoritativeTournamentStateV278(tournamentId, verified.privateState);
      return {
        db,
        tournamentId,
        venueId,
        registryGeneration,
        privateState: verified.privateState,
        remoteUpdatedAt: liveFreshTimestampV272(verified.privateState)
      };
    }

    async function renewExactFinishLeaseV279() {
      return Boolean(await renewExactRunningLeaseV279("tournament-finish-preflight-v279"));
    }

  function getTournamentFinishRequirementText() {
    return isSingleRoundChampionModeV337()
      ? "결승 우승자 확정 후 종료 가능"
      : "최종 결승 우승자 확정 후 종료 가능";
  }

    async function finishTournamentAsyncV116() {
      ensureStateDefaults();
      if (!canModifyTournamentAction("대회 종료")) return;
      if (state.tournament.status === "running" && !isTournamentFinalResultReady()) {
      const message = getTournamentFinishRequirementText();
      showError(message);
      alert(message);
      return;
    }
    if (state.tournament.status === "running" && !confirm("최종 결과를 저장하고 대회를 종료할까요?\n종료 후 새 대회 준비 상태로 전환됩니다.")) return;
    if (state.tournament.status !== "running" && !confirm("현재 진행중 상태가 아닙니다. 그래도 종료할까요?")) return;
      if (state.tournament.status === "running" && !await renewExactFinishLeaseV279()) {
        alert("확인하는 동안 운영권이 만료되거나 변경되어 대회 종료를 중단했습니다. 진행 상태는 그대로 유지됩니다.");
        return false;
      }
      if (state.tournament.status === "running" && !isTournamentFinalResultReady()) {
        const message = "확인하는 동안 서버 진행 상태가 변경되어 최종 결과가 미확정 상태가 되었습니다. 대회 종료를 중단했습니다.";
        showError(message);
        alert(message);
        return false;
      }
      const now = new Date(firebaseServerNowV279());
      state.tournament.finishSyncPreviousUpdatedAt = Number(state.updatedAt || 0);
      state.tournament.finishSyncPreviousEndedAtISO = state.tournament.endedAtISO || "";
      state.tournament.finishSyncPreviousEndedAtDisplay = state.tournament.endedAtDisplay || "";
      state.tournament.finishSyncPreviousLiveStopped = Boolean(state.tournament.liveStopped);
      state.tournament.finishSyncPreviousFirebaseAutoSave = Boolean(state.settings.firebaseAutoSave);
      state.tournament.endedAtISO = now.toISOString();
      state.tournament.endedAtDisplay = formatDateTimeLocal(now);
      state.tournament.status = "finished";
      state.settings.firebaseAutoSave = false;
      state.updatedAt = firebaseServerNowV279();
      state.activeRoundIndex = activeRoundIndex;
      createAutoSnapshot("대회 종료");
      state.tournament.finishSyncRecord = makeTournamentRecord();
      logTournamentAction("대회 종료", state.tournament.name || "");

      await syncFinishedTournamentAndAdvanceV278("tournament-finish");
    }

    function getPlayerKeyFromRow(row) {
      return row.선수ID || playerIdentityKey(row.실명 || row.선수명, row.연락처 || "") || `${row.선수명}|${row.팀명 || ""}`;
    }

    function isRankWinnerResultV188(result) {
      const text = String(result || "");
      return /^GGP\s*1위/.test(text) || /^9강\s*1위$/.test(text) || /^순위결정\s*1위$/.test(text);
    }

    function isLegacyPointTieBreakRowV189(row = {}, lowScoreWins = false) {
      if (!lowScoreWins) return false;
      const note = String(row?.비고 || "");
      const stageName = String(row?.단계 || "");
      return note === "pointTieBreak" || /동점.*순위|순위.*결정/.test(stageName);
    }

    function isDashboardAdvanceResult(result, row = {}, lowScoreWins = false) {
      void row;
      void lowScoreWins;
      return isCountableWinResultV192(result);
    }

    function isLegacyLowScorePointRecordV189(record = {}) {
      const rows = Array.isArray(record.rows) ? record.rows : [];
      const mode = normalizeMatchMode(record.mode || record.matchMode || "");
      if (mode === "points5Tree") return true;
      const text = [
        record.경기방식,
        record.modeLabel,
        record.matchModeLabel,
        ...rows.flatMap(row => [row?.경기방식, row?.비고, row?.단계])
      ].filter(Boolean).map(value => String(value)).join(" ");
      if (/points5Tree|포인트전\s*5회|5회\s*포인트|low-score-tree|pointTieBreak|pointLadder|트리타기/.test(text)) return true;
      return rows.some(row => /포인트\s*5차전/.test(String(row?.단계 || "")));
    }

    function isLowScorePointRecordV188(record = {}) {
      return isLegacyLowScorePointRecordV189(record);
    }

    function getDashboardPointWinnerKeys(record = {}) {
      const winners = new Set();
      const groups = new Map();
      const lowScoreWins = isLowScorePointRecordV188(record);
      (record.rows || []).forEach(row => {
        if (!row || row.결과 !== "포인트") return;
        const key = `${row.차수 || ""}|${row.단계 || ""}|${row.조 || ""}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      });
      groups.forEach(rows => {
        const scored = rows.map(row => ({ row, score: Number(row.점수) })).filter(item => Number.isFinite(item.score));
        if (!scored.length) return;
        const winnerScore = lowScoreWins
          ? Math.min(...scored.map(item => item.score))
          : Math.max(...scored.map(item => item.score));
        scored.filter(item => item.score === winnerScore).forEach(item => winners.add(`${item.row.차수 || ""}|${item.row.단계 || ""}|${item.row.조 || ""}|${getPlayerKeyFromRow(item.row)}`));
      });
      return winners;
    }

    function analyzeRecords(records) {
      const player = new Map();
      const lane = new Map();
      records.forEach(record => {
        const pointWinnerKeys = getDashboardPointWinnerKeys(record);
        const lowScoreWins = isLowScorePointRecordV188(record);
        (record.rows || []).forEach(row => {
        if (!row || row.결과 === "빈 레인") return;
        const key = getPlayerKeyFromRow(row);
        const pointWinnerKey = `${row.차수 || ""}|${row.단계 || ""}|${row.조 || ""}|${key}`;
        const wonHeat = isDashboardAdvanceResult(row.결과, row, lowScoreWins) || pointWinnerKeys.has(pointWinnerKey);
        const name = row.선수명 || row.실명 || key;
        const item = player.get(key) || { key, name, team: row.팀명 || "", matches: 0, wins: 0, losses: 0, championships: 0, finals: 0, points: 0, lanes: {} };
        item.matches += 1;
        item.points += Number(row.점수 || 0);
        const laneNo = String(row.레인 || "").replace(/[^0-9]/g, "") || "?";
        item.lanes[laneNo] = (item.lanes[laneNo] || 0) + 1;
        if (wonHeat) item.wins += 1;
        if (row.결과 === "탈락") item.losses += 1;
        if (row.결과 === "최종우승") item.championships += 1;
        if (["최종결승진출", "결승진출", "결승참가", "최종우승", "준우승", "3위"].includes(row.결과)) item.finals += 1;
        player.set(key, item);
        const laneStat = lane.get(laneNo) || { lane: laneNo, matches: 0, wins: 0 };
        laneStat.matches += 1;
        if (wonHeat) laneStat.wins += 1;
        lane.set(laneNo, laneStat);
        });
      });
      const players = Array.from(player.values());
      const oneLane = players.map(p => { const top = Object.entries(p.lanes).sort((a,b)=>b[1]-a[1])[0] || ["",0]; return { ...p, mainLane: top[0], mainLaneCount: top[1], laneRate: p.matches ? top[1] / p.matches : 0 }; }).filter(p => p.matches >= 3).sort((a,b)=>b.laneRate-a.laneRate || b.matches-a.matches);
      return { players, laneStats: Array.from(lane.values()).sort((a,b)=>Number(a.lane)-Number(b.lane)), mostWins: [...players].sort((a,b)=>b.wins-a.wins), mostChampions: [...players].sort((a,b)=>b.championships-a.championships), mostLosses: [...players].sort((a,b)=>b.losses-a.losses), mostParticipants: [...players].sort((a,b)=>b.matches-a.matches), mostPoints: [...players].sort((a,b)=>b.points-a.points), oneLane };
    }

    function rankList(items, field, suffix = "") {
      return `<div class="rank-list">${items.slice(0, 10).map((item, index) => `<div class="rank-row"><b>${index + 1}</b><span class="rank-name">${escapeHtml(item.name)}${item.team ? ` / ${escapeHtml(item.team)}` : ""}</span><strong>${item[field]}${suffix}</strong></div>`).join("") || `<div class="hint">데이터 없음</div>`}</div>`;
    }

    function venueSelectKey(id, name) {
      const venueName = String(name || "").trim();
      const venueId = String(id || "").trim();
      return normalizeKey(venueName || venueId || "unknown-venue");
    }

    function venueMatchesFilter(record = {}, selected = "전체") {
      if (!selected || selected === "전체") return true;
      const id = String(record.venueId || "").trim();
      const name = String(record.venueName || "").trim();
      const selectedText = String(selected || "").trim();
      const selectedKey = normalizeKey(selectedText);
      return selectedText === id || selectedText === name || selectedKey === normalizeKey(id) || selectedKey === normalizeKey(name) || selectedKey === venueSelectKey(id, name);
    }

    function filterRecords(records) {
      const limitedVenueId = !isAdminUser() && isVenueUser() ? currentVenueId() : "";
      const limitedVenueName = !isAdminUser() && isVenueUser() ? currentVenueName() : "";
      return records.filter(record => {
        const date = String(record.endedAtISO || record.startedAtISO || record.createdAt || "").slice(0, 10);
        const recordClass = normalizeRaceClassName(record.raceClass || "미분류");
        if (limitedVenueId && !venueMatchesFilter(record, limitedVenueId) && !venueMatchesFilter(record, limitedVenueName)) return false;
        if (dashboardFilter.from && date < dashboardFilter.from) return false;
        if (dashboardFilter.to && date > dashboardFilter.to) return false;
        if (!venueMatchesFilter(record, dashboardFilter.venue)) return false;
        if (dashboardFilter.raceClass !== "전체" && recordClass !== dashboardFilter.raceClass) return false;
        if (dashboardFilter.keyword && !`${record.tournamentName} ${record.venueName} ${recordClass}`.toLowerCase().includes(dashboardFilter.keyword.toLowerCase())) return false;
        return true;
      });
    }

    function summarizeClasses(records) {
      const map = new Map();
      records.forEach(record => {
        const key = normalizeRaceClassName(record.raceClass || "미분류");
        map.set(key, (map.get(key) || 0) + 1);
      });
      return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).map(([raceClass, count]) => ({ raceClass, count }));
    }

    function localDateInputValue(date) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, "0");
      const d = String(date.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    function setDashboardPeriod(mode) {
      const today = new Date();
      if (mode === "all") {
        dashboardFilter.from = "";
        dashboardFilter.to = "";
      } else if (mode === "month") {
        dashboardFilter.from = localDateInputValue(new Date(today.getFullYear(), today.getMonth(), 1));
        dashboardFilter.to = localDateInputValue(today);
      } else if (mode === "30d") {
        const from = new Date(today);
        from.setDate(from.getDate() - 29);
        dashboardFilter.from = localDateInputValue(from);
        dashboardFilter.to = localDateInputValue(today);
      }
      renderDashboardWithRecords(window.__dashboardRecords || []);
    }

    function dashboardVenueOptions(records = []) {
      const map = new Map();
      const addVenue = (id, name, source = "") => {
        let venueId = String(id || "").trim();
        let venueName = String(name || "").trim();
        if (!venueName && venueId) venueName = venueId;
        if (!venueId && venueName) venueId = normalizeKey(venueName);
        if (!venueId && !venueName) return;
        if (venueId === "all" || venueName === "전체") return;
        const nameKey = normalizeKey(venueName || venueId);
        const idKey = normalizeKey(venueId || venueName);
        const key = nameKey || idKey || `${source}-${map.size}`;
        const current = map.get(key) || { id: key, name: venueName || venueId, aliases: new Set(), sourceList: new Set() };
        if (venueName && (!current.name || current.name === current.id || current.name === venueId)) current.name = venueName;
        [venueId, venueName, nameKey, idKey, key].filter(Boolean).forEach(value => current.aliases.add(String(value)));
        if (source) current.sourceList.add(source);
        map.set(key, current);
      };

      const addVenueObjectMap = (raw = {}, source = "") => {
        if (!raw || typeof raw !== "object") return;
        Object.entries(raw).forEach(([id, item]) => {
          if (!item || typeof item !== "object") return;
          addVenue(item.venueId || item.id || id, item.venueName || item.name || item.displayName || id, source);
        });
      };

      if (isAdminUser()) {
        addVenueObjectMap(window.__dashboardPublicVenues || {}, "publicVenues");
        addVenueObjectMap(window.__dashboardVenueDirectory || {}, "publicVenueDirectory");
        Object.values(window.__dashboardProfiles || {}).forEach(profile => {
          if (!profile || profile.role === "suspended") return;
          if (profile.venueName || profile.venueId) addVenue(profile.venueId, profile.venueName, "userProfiles");
        });
        Object.values(window.__dashboardLegacyUsers || {}).forEach(profile => {
          if (!profile || profile.role === "suspended") return;
          if (profile.venueName || profile.venueId) addVenue(profile.venueId, profile.venueName, "legacyUsers");
        });
        records.forEach(record => addVenue(record.venueId, record.venueName, "records"));
      } else if (isVenueUser()) {
        addVenue(currentVenueId(), currentVenueName(), "currentUser");
      }

      return Array.from(map.values())
        .map(item => ({ id: item.id, name: item.name, aliases: Array.from(item.aliases), sourceList: Array.from(item.sourceList) }))
        .sort((a, b) => a.name.localeCompare(b.name, "ko"));
    }

    function analyzePlayerVenueVisits(records) {
      const map = new Map();
      records.forEach(record => {
        const venue = record.venueName || record.venueId || "미지정";
        const seen = new Map();
        (record.rows || []).forEach(row => {
          if (!row || row.결과 === "빈 레인") return;
          const key = row.선수ID || playerIdentityKey(row.실명 || row.선수명, row.연락처 || "") || `${row.선수명}|${row.팀명 || ""}`;
          if (!seen.has(key)) seen.set(key, { key, name: row.선수명 || row.실명 || key, realName: row.실명 || "", team: row.팀명 || "" });
        });
        seen.forEach(player => {
          const item = map.get(player.key) || { ...player, totalVisits: 0, venues: {} };
          item.totalVisits += 1;
          item.venues[venue] = (item.venues[venue] || 0) + 1;
          map.set(player.key, item);
        });
      });
      return Array.from(map.values()).sort((a,b) => b.totalVisits - a.totalVisits || Object.keys(b.venues).length - Object.keys(a.venues).length);
    }

    function renderVenueVisitList(items) {
      return `<div class="venue-visit-list">${items.slice(0, 10).map((item, index) => {
        const venueText = Object.entries(item.venues).sort((a,b)=>b[1]-a[1]).map(([venue,count]) => `${escapeHtml(venue)} ${count}회`).join(" · ");
        return `<div class="venue-visit-row"><b>${index + 1}</b><span>${escapeHtml(item.name)}${item.realName && item.realName !== item.name ? `<small>실명 ${escapeHtml(item.realName)}</small>` : ""}<small>${venueText}</small></span><strong>${item.totalVisits}회</strong></div>`;
      }).join("") || `<div class="hint">데이터 없음</div>`}</div>`;
    }

    function renderDashboardWithRecords(records, filterOnly = false) {
      setUiSurfaceV149("dashboard");
      const venueOptions = dashboardVenueOptions(records);
      if (dashboardFilter.venue !== "전체" && !venueOptions.some(v => v.id === dashboardFilter.venue || v.name === dashboardFilter.venue || (v.aliases || []).includes(dashboardFilter.venue) || normalizeKey(dashboardFilter.venue) === v.id)) dashboardFilter.venue = "전체";
      const filtered = filterRecords(records);
      const classes = Array.from(new Set([...CLASS_OPTIONS, ...records.map(r => normalizeRaceClassName(r.raceClass || "미분류")).filter(Boolean)]));
      const classStats = summarizeClasses(filtered);
      const stats = analyzeRecords(filtered);
      const venueVisits = analyzePlayerVenueVisits(filtered);
      const periodMode = dashboardPeriodModeV353();
      ensureDashboardMenuStyleV353();
      document.body.classList.remove("tv-mode");
      const template = document.createElement("template");
      template.innerHTML = `<div class="db-page dashboard-page-v132 app-shell-v212 dashboard-shell-v212">${renderUnifiedPageHeaderV173({ className: "dashboard-titlebar-v132", title: "대회 기록", stats: [{ label: "대회", value: `${filtered.length}건` }, { label: "경기장", value: `${new Set(filtered.map(r=>r.venueName||r.venueId)).size}곳` }, { label: "선수", value: `${stats.players.length}명` }, { label: "클래스", value: `${classStats.length}개` }] })}${currentAuthUser ? accountBadge() : renderPageNav()}<section class="card ui-panel-v212 dashboard-filter-panel-v212"><div class="dashboard-filter dashboard-filter-v353"><div class="dashboard-period-row dashboard-period-v353" role="group" aria-label="기간">${[["all","전체 기간"],["month","이번달"],["30d","최근 30일"]].map(([mode,label]) => `<button type="button" class="ghost ${periodMode===mode?"is-on":""}" aria-pressed="${periodMode===mode}" onclick="setDashboardPeriod('${mode}')">${label}</button>`).join("")}</div><div class="dashboard-pair-v353"><div><label for="dashboardVenue">경기장</label><select id="dashboardVenue" class="mini-input" onchange="dashboardFilter.venue=this.value; renderDashboardWithRecords(window.__dashboardRecords||[], true)"><option value="전체">전체 경기장</option>${venueOptions.map(v => `<option value="${escapeHtml(v.id)}" ${dashboardFilter.venue===v.id || dashboardFilter.venue===v.name || (v.aliases || []).includes(dashboardFilter.venue) || normalizeKey(dashboardFilter.venue)===v.id ? "selected" : ""}>${escapeHtml(v.name)}</option>`).join("")}</select></div><div><label for="dashboardClass">클래스</label><select id="dashboardClass" class="mini-input" onchange="dashboardFilter.raceClass=this.value; renderDashboardWithRecords(window.__dashboardRecords||[], true)"><option value="전체">전체 클래스</option>${classes.map(c => `<option value="${escapeHtml(c)}" ${dashboardFilter.raceClass===c?"selected":""}>${escapeHtml(c)}</option>`).join("")}</select></div></div><div class="dashboard-pair-v353"><div><label for="dashboardFrom">시작일</label><input id="dashboardFrom" class="mini-input" type="date" value="${escapeHtml(dashboardFilter.from)}" onchange="dashboardFilter.from=this.value; renderDashboardWithRecords(window.__dashboardRecords||[], true)" /></div><div><label for="dashboardTo">종료일</label><input id="dashboardTo" class="mini-input" type="date" value="${escapeHtml(dashboardFilter.to)}" onchange="dashboardFilter.to=this.value; renderDashboardWithRecords(window.__dashboardRecords||[], true)" /></div></div><div><label for="dashboardSearch" class="sr-only-v353" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">대회 검색</label><input id="dashboardSearch" class="mini-input" placeholder="🔍 대회명/경기장/클래스 검색" value="${escapeHtml(dashboardFilter.keyword)}" oninput="dashboardFilter.keyword=this.value; renderDashboardWithRecords(window.__dashboardRecords||[], true)" /></div></div></section><div class="dashboard-results-slot-v353" style="display:contents">${filtered.length ? renderDashboardResultsV345(filtered) : renderDashboardEmptyV353(records.length)}</div><div class="dashboard-grid ui-workspace-v212 dashboard-workspace-v212 ${filtered.length ? "" : "dashboard-hidden-v353"}"><section class="dashboard-card ui-panel-v212"><h3>클래스별 기록</h3><div class="class-chip-wrap">${classStats.map(item => `<div class="class-chip"><span>${escapeHtml(item.raceClass)}</span><b>${item.count}회</b></div>`).join("") || `<div class="hint">데이터 없음</div>`}</div></section><section class="dashboard-card ui-panel-v212"><h3>선수별 경기장 방문</h3>${renderVenueVisitList(venueVisits)}</section><section class="dashboard-card ui-panel-v212"><h3>최다승 유저</h3>${rankList(stats.mostWins, "wins", "승")}</section><section class="dashboard-card ui-panel-v212"><h3>자주 우승하는 사람</h3>${rankList(stats.mostChampions, "championships", "회")}</section><section class="dashboard-card ui-panel-v212"><h3>자주 지는 사람</h3>${rankList(stats.mostLosses, "losses", "패")}</section><section class="dashboard-card ui-panel-v212"><h3>참가 횟수 랭킹</h3>${rankList(stats.mostParticipants, "matches", "회")}</section><section class="dashboard-card ui-panel-v212"><h3>포인트전 누적</h3>${rankList(stats.mostPoints, "points", "P")}</section><section class="dashboard-card ui-panel-v212"><h3>한 레인 편중</h3><div class="rank-list">${stats.oneLane.slice(0,10).map((p,i)=>`<div class="rank-row"><b>${i+1}</b><span class="rank-name">${escapeHtml(p.name)} · ${p.mainLane}LANE</span><strong>${Math.round(p.laneRate*100)}%</strong></div>`).join("") || `<div class="hint">데이터 없음</div>`}</div></section><section class="dashboard-card ui-panel-v212"><h3>레인별 승률</h3><div class="rank-list">${stats.laneStats.map(l=>`<div class="rank-row"><b>${l.lane}</b><span class="rank-name">${l.matches}경기</span><strong>${l.matches ? Math.round(l.wins/l.matches*100) : 0}%</strong></div>`).join("") || `<div class="hint">데이터 없음</div>`}</div></section><section class="dashboard-card ui-panel-v212"><h3>결승 진출률</h3><div class="rank-list">${stats.players.filter(p=>p.matches).sort((a,b)=>(b.finals/b.matches)-(a.finals/a.matches)).slice(0,10).map((p,i)=>`<div class="rank-row"><b>${i+1}</b><span class="rank-name">${escapeHtml(p.name)}</span><strong>${Math.round(p.finals/p.matches*100)}%</strong></div>`).join("") || `<div class="hint">데이터 없음</div>`}</div></section></div>${renderDashboardAccountFootV353()}</div>`;
      const dashboardGrid = template.content.querySelector(".dashboard-page-v132 > .dashboard-grid");
      const classSummary = dashboardGrid?.querySelector(":scope > .dashboard-card:first-child");
      if (dashboardGrid && classSummary) {
        classSummary.classList.add("dashboard-class-summary-v146");
        dashboardGrid.before(classSummary);
        if (!filtered.length) classSummary.classList.add("dashboard-hidden-v353");
      }
      if (filterOnly && app.querySelector(".dashboard-page-v132")) {
        replaceFilterResults(template.content, [".dashboard-titlebar-v132", ".dashboard-period-v353", ".dashboard-results-slot-v353", ".dashboard-class-summary-v146", ".dashboard-grid"]);
      } else {
        app.replaceChildren(template.content);
      }
    }

    /* v345: 대시보드 맨 위 "🏆 상패전 결과". 상패전(대회 만들 때 "상패전" 체크 → record.trophy, 옛 기록은 대회명에
       "상패"가 있으면)만 한 줄(날짜 · 대회명 · 🥇우승자)로 보여 주고, 줄을 누르면 준우승·3위가 펼쳐진다. 연습 기록은 결과에
       "일반" 버튼으로 따로 본다. 관리자는 일반 기록을 삭제(확인 후)하거나 상패전↔일반을 바꿀 수 있다. */
    /* v350: 왕중왕전은 상패전의 한 종류(record.trophy:true + grand:true, 옛 기록은 대회명에 "왕중왕"). */
    function isGrandRecordV350(record) {
      if (!record) return false;
      if (record.grand === true) return true;
      if (record.grand === false || record.trophy === false) return false;
      return /왕중왕/.test(String(record.tournamentName || ""));
    }

    function recordKindV350(record) {
      return isGrandRecordV350(record) ? "grand" : isTrophyRecordV345(record) ? "trophy" : "normal";
    }

    function isTrophyRecordV345(record) {
      if (!record) return false;
      if (record.trophy === true) return true;
      if (isGrandRecordV350(record)) return true;
      if (record.trophy === false) return false;
      return /상패/.test(String(record.tournamentName || ""));
    }

    function setDashboardResultsKindV345(kind) {
      dashboardResultsKindV345 = ["normal", "grand"].includes(kind) ? kind : "trophy";
      dashboardResultsLimitV345 = 10;
      renderDashboardWithRecords(window.__dashboardRecords || [], true);
    }

    function showMoreDashboardResultsV345() {
      dashboardResultsLimitV345 += 10;
      renderDashboardWithRecords(window.__dashboardRecords || [], true);
    }

    function recordPodiumV345(record) {
      const rows = (record?.rows || []).filter(row => row && row.결과 !== "빈 레인");
      const pick = result => {
        const seen = new Set();
        return rows.filter(row => row.결과 === result).map(row => String(row.선수명 || row.닉네임 || "").trim()).filter(name => name && !seen.has(name) && seen.add(name));
      };
      return { first: pick("최종우승"), second: pick("준우승"), third: pick("3위") };
    }

    function recordParticipantCountV345(record) {
      if (Number(record?.participantCount) > 0) return Number(record.participantCount);
      const set = new Set((record?.rows || []).filter(row => row && row.결과 !== "빈 레인").map(row => row.선수ID || `${row.선수명 || ""}|${row.팀명 || ""}`));
      return set.size;
    }

    function recordDateTextV345(record) {
      const iso = record?.endedAtISO || record?.createdAt || record?.startedAtISO || "";
      const d = new Date(iso);
      if (!iso || isNaN(d.getTime())) return "";
      return `${d.getMonth() + 1}/${d.getDate()}`;
    }

    function sortRecordsNewestV345(records) {
      return records.slice().sort((a, b) => String(b.endedAtISO || b.createdAt || b.startedAtISO || "").localeCompare(String(a.endedAtISO || a.createdAt || a.startedAtISO || "")));
    }

    function renderDashboardResultRowV345(record, options = {}) {
      const trophy = isTrophyRecordV345(record);
      const podium = recordPodiumV345(record);
      const winner = podium.first.length ? podium.first.join(", ") : (podium.second.length || podium.third.length ? "-" : getRecordWinnerText(record));
      const ids = `data-record-id="${escapeAttr(record.id || "")}" data-venue-id="${escapeAttr(record.venueId || "")}"`;
      const extra = [
        podium.second.length ? `<span>🥈 준우승 <b>${podium.second.map(escapeHtml).join(", ")}</b></span>` : "",
        podium.third.length ? `<span>🥉 3위 <b>${podium.third.map(escapeHtml).join(", ")}</b></span>` : "",
        `<span class="dr-sub-v345">${escapeHtml([record.venueName || record.venueId || "", normalizeRaceClassName(record.raceClass || "오픈"), `참가 ${recordParticipantCountV345(record)}명`].filter(Boolean).join(" · "))}</span>`
      ].join("");
      const kind = recordKindV350(record);
      const kindBtn = (to, label) => `<button type="button" class="ghost" data-app-action="set-dashboard-record-kind" data-kind="${to}" ${ids}>${label}</button>`;
      const admin = options.readOnly !== true && isAdminUser() && record.id
        ? `<div class="dr-admin-v345">${kind === "normal" ? kindBtn("trophy", "🏆 상패전으로")
          : kind === "trophy" ? kindBtn("grand", "👑 왕중왕전으로") + kindBtn("normal", "일반으로")
          : kindBtn("trophy", "🏆 상패전으로") + kindBtn("normal", "일반으로")}<button type="button" class="danger" data-app-action="delete-dashboard-record" ${ids}>삭제</button></div>`
        : "";
      return `<details class="dr-row-v345"><summary><span class="dr-date-v345">${escapeHtml(recordDateTextV345(record))}</span><span class="dr-name-v345">${kind === "grand" ? `<span class="dr-crown-v350">👑</span>` : ""}${escapeHtml(record.tournamentName || "(이름 없는 대회)")}</span><b class="dr-win-v345">🥇 ${escapeHtml(winner)}</b></summary><div class="dr-more-info-v345">${extra}${admin}</div></details>`;
    }

    function renderDashboardResultsV345(records) {
      ensureDashboardResultsStyleV345();
      const sorted = sortRecordsNewestV345(records);
      const trophies = sorted.filter(isTrophyRecordV345);
      const normals = sorted.filter(record => !isTrophyRecordV345(record));
      const grands = sorted.filter(isGrandRecordV350);
      const kind = ["normal", "grand"].includes(dashboardResultsKindV345) ? dashboardResultsKindV345 : "trophy";
      const list = kind === "trophy" ? trophies : kind === "grand" ? grands : normals;
      const shown = list.slice(0, dashboardResultsLimitV345);
      const tabs = [["trophy", "🏆 상패전", trophies.length], ["grand", "👑 왕중왕전", grands.length], ["normal", "일반", normals.length]]
        .map(([key, label, count]) => `<button type="button" class="dr-tab-v345 ${kind === key ? "is-on" : ""}" aria-pressed="${kind === key}" onclick="setDashboardResultsKindV345('${key}')">${label} <b>${count}</b></button>`).join("");
      const more = list.length > shown.length ? `<button type="button" class="ghost dr-more-v345" onclick="showMoreDashboardResultsV345()">더 보기 (${list.length - shown.length}개)</button>` : "";
      const empty = kind === "trophy"
        ? `아직 상패전 기록이 없어요. 대회를 만들 때 "🏆 상패전"을 고르면 여기에 나와요.`
        : kind === "grand" ? `아직 왕중왕전 기록이 없어요. 대회를 만들 때 "👑 왕중왕전"을 고르면 여기에 나와요.`
        : "일반 경기 기록이 없어요.";
      const hint = isAdminUser() && list.length ? `<p class="dr-hint-v345">줄을 누르면 "삭제" 버튼이 나와요. 지우기 전에 한 번 더 물어봐요.</p>` : "";
      return `<section class="card ui-panel-v212 dashboard-results-v345 is-${kind === "grand" ? "trophy is-grand" : kind}">
        <div class="dr-head-v345"><h3>대회 결과</h3><div class="dr-tabs-v345" role="group" aria-label="대회 종류">${tabs}</div></div>
        ${hint}
        <div class="dr-list-v345">${shown.map(record => renderDashboardResultRowV345(record)).join("") || `<div class="dr-empty-v345">${empty}</div>`}</div>
        ${more}
      </section>`;
    }

    function rerenderDashboardKeepOpenV345() {
      renderDashboardWithRecords(window.__dashboardRecords || [], true);
    }

    function removeDashboardRecordLocallyV345(id) {
      window.__dashboardRecords = (window.__dashboardRecords || []).filter(item => item && item.id !== id);
      rerenderDashboardKeepOpenV345();
    }

    function deleteDashboardRecordV345(id, venueId) {
      const record = (window.__dashboardRecords || []).find(item => item && item.id === id);
      if (!record) return false;
      const podium = recordPodiumV345(record);
      const kindLabel = isGrandRecordV350(record) ? "왕중왕전" : isTrophyRecordV345(record) ? "상패전" : "일반 경기";
      const text = `이 ${kindLabel} 기록을 삭제할까요?\n\n${record.tournamentName || "(이름 없는 대회)"}\n${[recordDateTextV345(record), record.venueName || ""].filter(Boolean).join(" · ")}${podium.first.length ? `\n우승: ${podium.first.join(", ")}` : ""}\n\n지우면 되돌릴 수 없고, 시즌 랭킹·통계에서도 빠집니다.`;
      return deleteAdminTournamentRecord(id, venueId || record.venueId || "", { confirmText: text, afterDelete: () => removeDashboardRecordLocallyV345(id) });
    }

    async function setRecordKindV350(id, venueId, kind) {
      if (!isAdminUser() || !id) return false;
      const record = (window.__dashboardRecords || []).find(item => item && item.id === id);
      if (!record) return false;
      const fields = { trophy: kind === "trophy" || kind === "grand", grand: kind === "grand" };
      const db = initFirebase();
      let saved = false;
      if (db && currentAuthUser) {
        const targets = [`${PUBLIC_HISTORY_PATH}/${id}`];
        if (venueId || record.venueId) targets.push(`${RESULT_LOGS_PATH}/${venueId || record.venueId}/${id}`);
        const results = await Promise.allSettled(targets.map(path => db.ref(path).update(fields)));
        saved = results.some(item => item.status === "fulfilled");
        if (!saved) console.warn("record kind update failed", results.map(item => item.reason?.message || item.status));
      }
      const local = (typeof loadLocalResultLogs === "function" ? loadLocalResultLogs() : []);
      const localHit = local.find(item => item && item.id === id);
      if (localHit) {
        Object.assign(localHit, fields);
        safeSetItem(LOCAL_RESULT_LOGS_KEY, JSON.stringify(local));
        saved = true;
      }
      if (!saved) {
        alert("표시를 저장하지 못했어요. 예전 방식으로 저장된 기록이면 바꿀 수 없을 수 있어요. 새로고침 후 다시 해 보세요.");
        return false;
      }
      Object.assign(record, fields);
      rerenderDashboardKeepOpenV345();
      return true;
    }

    function setTournamentKindV350(kind) {
      ensureStateDefaults();
      state.tournament.trophy = kind === "trophy" || kind === "grand";
      state.tournament.grand = kind === "grand";
      saveLiveState();
      renderOperator();
    }

    function renderTrophyToggleV345() {
      ensureDashboardResultsStyleV345();
      const kind = state.tournament?.trophy === true ? (state.tournament?.grand === true ? "grand" : "trophy") : "normal";
      const note = { normal: "연습이나 평소 경기", trophy: "상패가 걸린 정식 대회", grand: "상패전 중에서도 최강자를 뽑는 왕중왕전" }[kind];
      const buttons = [["normal", "일반"], ["trophy", "🏆 상패전"], ["grand", "👑 왕중왕전"]]
        .map(([key, label]) => `<button type="button" class="kind-btn-v350 ${kind === key ? "is-on" : ""}" aria-pressed="${kind === key}" onclick="setTournamentKindV350('${key}')">${label}</button>`).join("");
      return `<div class="trophy-toggle-v345 kind-pick-v350 ${kind !== "normal" ? "is-on" : ""}"><b>대회 종류</b><div class="kind-row-v350" role="group" aria-label="대회 종류">${buttons}</div><small>${note}로 기록돼요</small></div>`;
    }

    function ensureDashboardResultsStyleV345() {
      if (document.getElementById("dashboard-results-style-v345")) return;
      const style = document.createElement("style");
      style.id = "dashboard-results-style-v345";
      style.textContent = [
        "#app .dashboard-results-v345{grid-column:1/-1!important;display:block!important;width:100%!important;box-sizing:border-box;margin:14px 0;padding:16px}",
        "#app .dashboard-results-v345.is-trophy{border:2px solid #e0b100!important;background:#fffbea!important}",
        "#app .dr-head-v345{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}",
        "#app .dr-tabs-v345{display:flex!important;flex-wrap:wrap!important;gap:6px!important;flex:1 1 240px;max-width:420px}",
        "#app .dr-tab-v345{flex:1 1 auto!important;width:auto!important;min-width:fit-content!important;min-height:44px!important;padding:0 8px!important;border-radius:999px!important;border:1px solid #cbd5e1!important;background:#fff!important;color:#1f2937!important;font-weight:800!important;font-size:16px!important;white-space:nowrap!important;cursor:pointer}",
        "#app .dr-tab-v345 b{margin-left:4px;color:#1853be}",
        "#app .dr-tab-v345.is-on{background:#1853be!important;border-color:#1853be!important;color:#fff!important}",
        "#app .dr-tab-v345.is-on b{color:#fff!important}",
        "#app .dashboard-results-v345 h3{margin:0;font-size:22px;text-align:left}",
        "#app .dr-row-v345{border-top:1px solid #e2e8f0}",
        "#app .is-trophy .dr-row-v345{border-top-color:#eadfb4}",
        "#app .dr-row-v345 summary{display:flex;align-items:center;gap:10px;padding:12px 2px;cursor:pointer;list-style:none;font-size:18px}",
        "#app .dr-row-v345 summary::-webkit-details-marker{display:none}",
        "#app .dr-date-v345{flex:none;color:#64748b;font-weight:600;min-width:44px}",
        "#app .dr-name-v345{flex:1;min-width:0;color:#334155;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
        "#app .dr-win-v345{flex:none;font-size:20px;color:#0f172a}",
        "#app .dr-more-info-v345{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;padding:0 2px 12px 56px;font-size:16px;color:#334155}",
        "#app .dr-sub-v345{width:100%;font-size:13px;color:#64748b}",
        "#app .dr-admin-v345{display:flex;flex-wrap:wrap;gap:6px;width:100%}",
        "#app .dr-admin-v345 button{width:auto!important;min-height:36px!important;padding:0 12px!important;font-size:13px!important;white-space:nowrap!important}",
        "#app .dr-empty-v345{padding:12px 2px;font-size:16px;color:#64748b;border-top:1px solid #e2e8f0}",
        "#app .dr-more-v345{margin-top:8px;width:100%;min-height:40px}",
        "#app .dr-hint-v345{margin:8px 0;font-size:13px;color:#64748b}",
        "#app .season-rank-v345{padding:16px}",
        "#app .season-rank-v345.is-trophy{border:2px solid #e0b100!important;background:#fffbea!important}",
        "#app .season-rank-v345 h3{margin:0 0 6px;font-size:20px;text-align:left}",
        "#app .sr-row-v345{display:flex;align-items:center;gap:12px;padding:10px 4px;border-top:1px solid #e2e8f0}",
        "#app .sr-rank-v345{flex:none;width:34px;text-align:center;font-size:18px;font-weight:800;color:#64748b}",
        "#app .sr-row-v345.top-1 .sr-rank-v345,#app .sr-row-v345.top-2 .sr-rank-v345,#app .sr-row-v345.top-3 .sr-rank-v345{font-size:26px}",
        "#app .sr-name-v345{flex:1;min-width:0}",
        "#app .sr-name-v345 b{font-size:19px;color:#0f172a}",
        "#app .sr-name-v345 small{font-size:13px;color:#64748b;font-weight:600}",
        "#app .sr-sub-v345{display:block;margin-top:2px}",
        "#app .sr-pt-v345{flex:none;font-size:24px;color:#1853be}",
        "#app .sr-pt-v345 small{font-size:13px;margin-left:2px;color:#64748b}",
        "#app .dr-crown-v350{margin-right:4px}",
        "#app .dashboard-results-v345.is-grand{border-color:#7c3aed!important;background:#f5f3ff!important}",
        "#app .season-kind-v345 .dr-tab-v345{font-size:15px!important;padding:0 10px!important}",
        "#app .season-kind-v345 .dr-tab-v345 b{margin-left:2px}",
        "#app .kind-pick-v350{flex-direction:column;align-items:stretch!important;gap:6px!important;cursor:default!important}",
        "#app .kind-row-v350{display:flex;flex-wrap:wrap;gap:6px}",
        "#app .kind-btn-v350{flex:1 1 auto!important;width:auto!important;min-width:fit-content!important;min-height:40px!important;padding:0 10px!important;border-radius:10px!important;border:1px solid #cbd5e1!important;background:#fff!important;color:#1f2937!important;font-weight:800!important;font-size:14px!important;white-space:nowrap!important}",
        "#app .kind-btn-v350.is-on{background:#1853be!important;border-color:#1853be!important;color:#fff!important}",
        "#app .trophy-toggle-v345{display:flex;align-items:center;gap:10px;margin-top:8px;padding:10px 12px;border-radius:12px;border:1px solid #dbe3ef;background:#fff;cursor:pointer}",
        "#app .trophy-toggle-v345.is-on{border:2px solid #e0b100;background:#fffbea}",
        "#app .trophy-toggle-v345 input{width:22px;height:22px;flex:none;margin:0}",
        "#app .trophy-toggle-v345 b{display:block;font-size:15px}",
        "#app .trophy-toggle-v345 small{display:block;font-size:12px;color:#64748b;font-weight:600}"
      ].join("\n");
      document.head.appendChild(style);
    }

    function getRecordWinnerText(record) {
      const rows = record?.rows || [];
      const winners = rows.filter(row => row.결과 === "최종우승").map(row => row.선수명 || row.닉네임).filter(Boolean);
      if (winners.length) return winners.join(", ");
      const advanced = rows.filter(row => ["최종결승진출", "진출"].includes(row.결과)).map(row => row.선수명 || row.닉네임).filter(Boolean).slice(0, 3);
      return advanced.length ? advanced.join(", ") : "결과 기록 없음";
    }

    function buildPublicVenuesFromProfiles(profiles = {}) {
      const map = new Map();
      Object.values(profiles || {}).forEach(profile => {
        const flags = profilePermissionFlags(profile);
        const venueName = String(profile?.venueName || "").trim();
        const venueId = String(profile?.venueId || normalizeKey(venueName)).trim();
        if (!venueName || !venueId || flags.role !== "venue" || !flags.approved || flags.suspended) return;
        if (!map.has(venueId)) map.set(venueId, { venueId, venueName, source: "approved-account", updatedAt: profile.approvedAt || profile.requestedAt || "" });
      });
      return Array.from(map.values()).sort((a, b) => String(a.venueName).localeCompare(String(b.venueName), "ko"));
    }

    function syncPublicVenuesFromProfiles(profiles = {}) {
      if (!isAdminUser()) return;
      const db = initFirebase();
      if (!db) return;
      const venues = buildPublicVenuesFromProfiles(profiles);
      const payload = Object.fromEntries(venues.map(venue => [venue.venueId, venue]));
      db.ref(PUBLIC_VENUES_PATH).set(payload).catch(error => console.warn("public venue sync failed", error));
      db.ref(PUBLIC_VENUE_DIRECTORY_PATH).set(payload).catch(error => console.warn("public venue directory sync failed", error));
    }

    function normalizePublicVenues(raw = {}) {
      if (!raw || typeof raw !== "object") return [];
      return Object.entries(raw).map(([id, item]) => ({
        venueId: item?.venueId || id,
        venueName: item?.venueName || id,
        source: item?.source || "public-venue",
        updatedAt: item?.updatedAt || ""
      })).filter(item => item.venueId && item.venueName);
    }

    function toTimeValue(value) {
      if (!value) return 0;
      if (typeof value === "number") return value;
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : Number(value) || 0;
    }

    function effectiveLiveStatus(item = {}) {
      const status = item.status || "draft";
      const updatedAt = toTimeValue(item.updatedAt);
      if (status === "running" && updatedAt && firebaseServerNowV279() - updatedAt <= LIVE_STALE_MS) return "running";
      if (status === "running") return "stale";
      if (status === "finished" || status === "archived") return "recent";
      return "waiting";
    }

    function normalizeRecentTime(record = {}) {
      return toTimeValue(record.endedAtISO || record.createdAt || record.startedAtISO);
    }
function normalizeLobbyTournaments(raw = {}) {
      return Object.entries(raw).map(([id, item]) => {
        const st = item?.state || item || {};
        const tournament = st.tournament || {};
        const updatedAt = item?.updatedAt || st.updatedAt || 0;
        const status = tournament.status || (st.qualifierRounds?.some(r => (r.stages || []).length) ? "running" : "draft");
        return {
          id,
          state: st,
          updatedAt,
          venueId: tournament.venueId || st.venueId || normalizeKey(tournament.venue || id),
          venueName: tournament.venue || st.venueName || id,
          tournamentName: tournament.name || "대회명 미입력",
          raceClass: normalizeRaceClassName(tournament.raceClass),
          status
        };
      }).sort((a, b) => (b.status === "running") - (a.status === "running") || Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    }

function flattenPrivateResultLogs(raw = {}) {
      if (!raw || typeof raw !== "object") return [];
      const values = Object.values(raw);
      if (values.some(item => item && typeof item === "object" && Array.isArray(item.rows))) return values;
      return Object.values(raw).flatMap(venueBucket => venueBucket && typeof venueBucket === "object" ? Object.values(venueBucket) : []).filter(item => item && typeof item === "object");
    }


    /* v83 responsive UX mode controller */
    function applyResponsiveUxModeV83() {
      try {
        const width = window.innerWidth || document.documentElement.clientWidth || 0;
        document.body.classList.toggle("ux-mobile", width <= 760);
        document.body.classList.toggle("ux-tablet", width > 760 && width <= 1180);
        document.body.classList.toggle("ux-desktop", width > 1180);
      } catch (error) {}
    }
    window.addEventListener("resize", () => requestAnimationFrame(applyResponsiveUxModeV83));
    window.addEventListener("orientationchange", () => setTimeout(applyResponsiveUxModeV83, 120));

    async function bootV33() {
      try {
        const params = getHashParams();
        const view = params.get("view");
        const data = params.get("data");
        if (!isPublicViewerRoute()) {
          restorePersistedStateV95();
          getCurrentTournamentId();
        }
        applyResponsiveUxModeV83();
        initFirebase();
        if (view === "overlay") { startBroadcastOverlayV301(); return; }
        if (view === "season") { await startSeasonPageV306(); return; }
        if (document.documentElement.classList.contains("overlay-v301")) {
          stopBroadcastOverlayWatchV301();
          document.documentElement.classList.remove("overlay-v301");
          document.documentElement.style.removeProperty("background");
          document.body.style.removeProperty("background");
        }
        if (view === "tv-live") { setUiSurfaceV149("tv-live"); document.body.classList.add("tv-mode"); app.innerHTML = `<div class="tv-wrap"><div class="tv-empty"><div class="tv-brand-line"><small>MINI4WD TOURNAMENT MAKER</small></div><strong>라이브 연결중</strong></div></div>`; watchFirebaseState("tv-live"); return; }
        if (view === "live-list" || view === "live-lobby" || view === "lobby") { renderLiveLobbyPage(); return; }
        if (view === "mobile-live" || view === "live") {
          const params = getHashParams();
          setUiSurfaceV149("mobile-live");
          app.innerHTML = `<div class="wrap"><div class="empty"><div><h2>라이브 연결중</h2><p>대회 ID: ${escapeHtml(getViewerTournamentIdV278())}</p></div></div></div>`;
          watchFirebaseState("mobile-live");
          return;
        }
        if ((view === "tv" || view === "mobile") && data) { try { renderTvSnapshot(decodePayload(data), view); } catch (error) { setUiSurfaceV149("error"); document.body.classList.remove("tv-mode"); app.innerHTML = `<div class="wrap"><div class="empty"><div><h2>공유 데이터를 읽을 수 없습니다</h2><p>링크가 손상되었거나 너무 깁니다.</p></div></div></div>`; } return; }
        if (view === "dashboard") {
          await initAuthState();
          if (!currentAuthUser) { renderLoginPage("대시보드는 로그인 후 이용할 수 있습니다."); return; }
          if (!canViewDashboard()) { renderRestrictedPage("대시보드 권한 없음", "관리자가 대시보드 권한을 부여해야 합니다."); return; }
          renderDashboardPage();
          return;
        }
        await initAuthState();
        if (view === "login") { renderLoginPage("로그인하세요."); return; }
        if (!currentAuthUser) { renderLoginPage(); return; }
        if (!canOperate()) { renderRestrictedPage("운영 권한 없음", "관리자가 운영 권한을 부여해야 합니다."); return; }
        if (isVenueUser()) state.tournament.venue = currentVenueName();
        if (view === "admin") { renderAdminPage(); return; }
        if (view === "admin-matches") { renderAdminMatchDataPage(); return; }
        if (view === "db") { renderDbPage(); return; }
        if (view === "members") { renderMembersPageV382(); return; }
        if (view === "print") { renderPrintView(); return; }
        const pending = localStorage.getItem(PENDING_PARTICIPANTS_KEY);
        if (pending) { state.inputText = pending; localStorage.removeItem(PENDING_PARTICIPANTS_KEY); }
        if (view === "home" || !homeMenuSeenV326()) { renderHomeMenuV326(); return; }
        renderOperator();
      } catch (error) {
        console.error(error);
        setUiSurfaceV149("error");
        document.body.classList.remove("tv-mode");
        app.innerHTML = `<div class="wrap"><div class="empty"><div><h2>화면을 여는 중 오류가 발생했습니다</h2><p>${escapeHtml(error.message || String(error))}</p></div></div></div>`;
      }
    }



    /* v48 9강 + mobile live link fix overrides */
    function isCrowMode() {
      return state?.settings?.matchMode === "crow";
    }

    function isGgpMode() {
      return state?.settings?.matchMode === "ggp";
    }

    function getGgpSeeds() {
      const players = parseParticipants();
      return (state.tournament.ggpSeeds || []).map(seed => ({
        ...seed,
        player: players.find(player => player.name === seed.name && player.team === seed.team)
      }));
    }

    function validateGgpSeeds() {
      const seeds = getGgpSeeds();
      if (seeds.length > 9) return "월간 시드는 최대 9개입니다.";
      const occupied = new Set();
      for (const seed of seeds) {
        if (!seed.player) return "월간 시드 선수가 참가 명단에 없습니다. 시드를 다시 지정하세요.";
        if (![1, 2, 3, 4, 5].includes(seed.group) || ![1, 2, 3, 4, 5].includes(seed.lane)) return "시드의 조와 레인은 1~5로 지정하세요.";
        const key = `${seed.group}/${seed.lane}`;
        if (occupied.has(key)) return "월간 시드의 조·레인이 중복되었습니다.";
        occupied.add(key);
      }
      return "";
    }

    function updateGgpSeed(index, field, value) {
      if (!isGgpMode() || state.tournament.status !== "draft" || !canModifyTournamentAction("월간 시드 설정")) return;
      const seeds = state.tournament.ggpSeeds || [];
      if (field === "add") {
        if (seeds.length >= 9) return showError("월간 시드는 최대 9개입니다.");
        const player = parseParticipants()[0];
        if (!player) return showError("먼저 참가자 명단을 입력하세요.");
        const place = Array.from({ length: 25 }, (_, i) => ({ group: Math.floor(i / 5) + 1, lane: i % 5 + 1 }))
          .find(slot => !seeds.some(seed => seed.group === slot.group && seed.lane === slot.lane));
        seeds.push({ name: player.name, team: player.team, ...place });
      } else if (field === "remove") {
        seeds.splice(index, 1);
      } else if (seeds[index]) {
        if (field === "player") {
          const player = parseParticipants().find(item => String(item.id) === String(value));
          if (!player) return;
          seeds[index].name = player.name;
          seeds[index].team = player.team;
        } else if (["group", "lane"].includes(field)) seeds[index][field] = Number(value);
      }
      state.tournament.ggpSeeds = seeds;
      saveLiveState();
      renderOperator();
    }

    function renderGgpSeeds() {
      if (!isGgpMode()) return "";
      const seeds = getGgpSeeds();
      const players = parseParticipants();
      const disabled = state.tournament.status !== "draft" ? "disabled" : "";
      return `<section class="operator-unified-section-v230 ggp-seeds" aria-label="GGP 월간 시드">
        <h3>월간 시드 · ${seeds.length}/9</h3>
        <p class="hint">월간 우승자와 라운드 상위 3명은 이후 예선에서 제외됩니다. 복수 시드는 같은 선수를 여러 번 등록하세요.</p>
        ${seeds.map((seed, index) => `<div class="ggp-seed-row">
          <label>시드 ${index + 1}<select aria-label="시드 ${index + 1} 선수" ${disabled} onchange="updateGgpSeed(${index},'player',this.value)">
            ${!seed.player ? `<option value="">선수 재지정 필요</option>` : ""}${players.map(player => `<option value="${escapeAttr(player.id)}" ${seed.player?.id === player.id ? "selected" : ""}>${escapeHtml(player.name)}${player.team ? " / " + escapeHtml(player.team) : ""}</option>`).join("")}</select></label>
          ${["group", "lane"].map(field => `<label>${field === "group" ? "조" : "레인"}<select aria-label="시드 ${index + 1} ${field === "group" ? "조" : "레인"}" ${disabled} onchange="updateGgpSeed(${index},'${field}',this.value)">${[1,2,3,4,5].map(value => `<option value="${value}" ${seed[field] === value ? "selected" : ""}>${value}</option>`).join("")}</select></label>`).join("")}
          <button type="button" class="ghost" ${disabled} aria-label="시드 ${index + 1} 삭제" onclick="updateGgpSeed(${index},'remove')">삭제</button>
        </div>`).join("")}
        ${!disabled ? `<button type="button" class="ghost" ${seeds.length >= 9 ? "disabled" : ""} onclick="updateGgpSeed(0,'add')">시드 추가</button>` : ""}
        ${validateGgpSeeds() ? `<p class="hint">${escapeHtml(validateGgpSeeds())}</p>` : ""}
      </section>`;
    }

    function getGgpQualifiedPlayers() {
      return (state.qualifierRounds || []).flatMap(round => round.ggpFinalists || []);
    }

    function generateGgpStage(players, round, type) {
      const name = type === "ggpQualifier" ? "예선" : type === "ggpRoundFinal" ? "라운드 결승" : "준결승";
      if (type === "ggpSemi" && players.length > 25) {
        showError(`라운드 준결승은 5개 조, 최대 25명입니다. 현재 진출자 ${players.length}명의 예선 결과를 확인하세요.`);
        return null;
      }
      const stage = generateStage(players, round.index, round.stages.length + 1, name, type === "ggpSemi" ? 5 : null);
      stage.type = type;
      // Preserve all five semifinal groups even with few finishers; empty groups need no result entry.
      stage.groups.forEach(group => { group.ggpResultConfirmed = !group.slots.some(player => !player.isEmptyLane); });
      return stage;
    }

    function prepareGgpRound(roundIndex) {
      const round = state.qualifierRounds[roundIndex];
      if (!round) return false;
      round.stagePlan = ["예선 (조별 2명)", "준결승 (5개 조 · 조별 1명)", "라운드 결승 (상위 3명)"];
      round.stages = [];
      round.finalist = null;
      round.ggpFinalists = [];
      round.noFinalist = false;
      round.finalistStatus = "";
      round.noFinalistReason = "";
      const players = getEligibleParticipants();
      if (!players.length) {
        round.noFinalist = true;
        round.finalistStatus = "none";
        round.noFinalistReason = "no-eligible-players";
      } else round.stages = [generateGgpStage(players, round, "ggpQualifier")];
      return true;
    }

    function canEditGgpStage(roundIndex, stageIndex) {
      const round = state.qualifierRounds[roundIndex];
      if (!round || isRoundCompleteV275(round) || state.finalRace || stageIndex !== round.stages.length - 1
        || state.qualifierRounds.some((item, index) => index > roundIndex && (item.stages.length || isRoundCompleteV275(item)))) {
        showError("확정된 경기입니다. 한 단계 되돌리기로 돌아간 뒤 수정하세요.");
        return false;
      }
      return true;
    }

    function ggpAdvanceLimit(type) {
      return type === "ggpQualifier" ? 2 : type === "ggpRoundFinal" ? 3 : 1;
    }

    function confirmGgpGroup(roundIndex, stageIndex, groupId) {
      if (!isGgpMode() || !canModifyTournamentAction("GGP 경기 결과 확정")) return;
      const isFinal = roundIndex === -1;
      if (!isFinal && !canEditGgpStage(roundIndex, stageIndex)) return;
      const stage = isFinal ? state.finalRace : state.qualifierRounds[roundIndex]?.stages[stageIndex];
      const group = (isFinal ? getFinalGroups() : stage?.groups || []).find(item => item.id === groupId);
      if (!group || !String(stage?.type || "").startsWith("ggp")) return;
      const count = getSelectedGroupPlayersV280(group).length;
      const limit = Math.min(ggpAdvanceLimit(stage.type), getActiveGroupPlayersV280(group).length);
      if (count > limit) return showError(`이 경기는 최대 ${limit}명까지 선택할 수 있습니다.`);
      if (count < limit && !confirm(count === 0 ? "진출자 없이 이 경기를 확정할까요? 재경기는 진행하지 않습니다." : `${count}명만 진출시키고 나머지는 탈락 처리할까요?`)) return;
      captureOperatorUndoSnapshotV266("GGP 경기 결과 확정");
      if (stage.type === "ggpQualifier" && !group.ggpResultConfirmed) {
        group.confirmationOrder = 1 + Math.max(0, ...stage.groups.map(item => item.confirmationOrder || 0));
      }
      group.ggpResultConfirmed = true;
      logTournamentAction("GGP 경기 결과 확정", `${group.name}: ${count}명`);
      saveLiveState();
      renderOperator();
    }

    function renderGgpGroupResult(group, roundIndex, stageIndex) {
      const selected = getSelectedGroupPlayersV280(group);
      const order = selected.map((player, index) => `${index + 1}위 ${player.name}`).join(" · ");
      return `<div class="ggp-group-result"><span>${escapeHtml(order || "선택 없음")}</span>
        <button type="button" class="${group.ggpResultConfirmed ? "ghost" : "primary"}" ${group.ggpResultConfirmed ? "disabled" : ""} onclick="confirmGgpGroup(${roundIndex},${stageIndex},'${escapeAttr(group.id)}')">${group.ggpResultConfirmed ? `확정 · ${selected.length}명` : "결과 확정"}</button></div>`;
    }

    function ensureGgpResults(stage) {
      const groups = stage.groups || (stage.group ? [stage.group] : []);
      if (groups.some(group => !group.ggpResultConfirmed || getSelectedGroupPlayersV280(group).length > ggpAdvanceLimit(stage.type))) {
        showError("각 조의 결과를 확정하세요. 전원 이탈한 조는 선택 없이 결과 확정을 누르세요.");
        return false;
      }
      return true;
    }

    function completeGgpRound(roundIndex, selected, activateNext) {
      const round = state.qualifierRounds[roundIndex];
      captureOperatorUndoSnapshotV266("GGP 라운드 진출 확정");
      round.ggpFinalists = selected.map((player, index) => normalizePlayerForFinal(player, { ggpRank: index + 1, sourceRoundIndex: round.index }));
      round.finalist = round.ggpFinalists[0] || null;
      round.noFinalist = selected.length === 0;
      round.finalistStatus = selected.length ? "" : "none";
      round.noFinalistReason = selected.length ? "" : "no-qualifiers";
      if (activateNext) activateNextRoundAfterFinalist(roundIndex, true);
      saveLiveState();
      renderOperator();
    }

    function createGgpNextStage(roundIndex) {
      const round = state.qualifierRounds[roundIndex];
      if (!canEditGgpStage(roundIndex, round.stages.length - 1)) return;
      const stage = round.stages[round.stages.length - 1];
      if (!ensureGgpResults(stage)) return;
      const selected = getSelectedFromStage(stage);
      if (!selected.length) return completeGgpRound(roundIndex, [], true);
      if (stage.type === "ggpRoundFinal") return completeGgpRound(roundIndex, selected, true);
      const type = stage.type === "ggpQualifier" || selected.length > 5 ? "ggpSemi" : "ggpRoundFinal";
      const nextStage = generateGgpStage(selected, round, type);
      if (!nextStage) return;
      scheduleDrawnStage(nextStage, stage);
      captureOperatorUndoSnapshotV266("GGP 다음 경기");
      round.stages.push(nextStage);
      activeRoundIndex = roundIndex;
      state.broadcast = { mode: "stage", roundIndex, stageIndex: round.stages.length - 1 };
      saveLiveState();
      renderOperator();
    }

    function createGgpSemiFinal() {
      if (state.finalRace) return showError("최종전이 이미 생성되었습니다. 한 단계 되돌리기를 사용하세요.");
      if (!state.qualifierRounds.every(isRoundCompleteV275)) return showError("5개 라운드를 모두 완료하세요.");
      const error = validateGgpSeeds();
      if (error) return showError(error);
      const groups = Array.from({ length: 5 }, (_, index) => ({
        id: `ggp-semi-${index + 1}`, name: `최종 준결승 ${index + 1}조`,
        slots: Array.from({ length: 5 }, (_, lane) => makeEmptyLaneSlot(lane + 1)), advanceIds: [], ggpResultConfirmed: false
      }));
      getGgpSeeds().forEach((seed, index) => {
        groups[seed.group - 1].slots[seed.lane - 1] = { ...seed.player, id: `${seed.player.id}::ggp-seed-${index + 1}`, sourcePlayerId: seed.player.id, lane: seed.lane };
      });
      const advancementOrder = getGgpQualifiedPlayers();
      const qualifiers = shuffle(advancementOrder);
      if (qualifiers.length + getGgpSeeds().length > 25) return showError("최종 준결승은 최대 25자리입니다.");
      qualifiers.forEach(player => {
        const candidates = groups.filter(group => group.slots.some(slot => slot.isEmptyLane));
        const min = Math.min(...candidates.map(group => group.slots.filter(slot => !slot.isEmptyLane).length));
        const group = shuffle(candidates.filter(item => item.slots.filter(slot => !slot.isEmptyLane).length === min))[0];
        const empty = shuffle(group.slots.filter(slot => slot.isEmptyLane))[0];
        group.slots[empty.lane - 1] = { ...player, lane: empty.lane };
      });
      groups.forEach(group => { group.ggpResultConfirmed = group.slots.every(slot => slot.isEmptyLane); });
      captureOperatorUndoSnapshotV266("GGP 최종 준결승 생성");
      state.finalRace = { id: `ggp-semi-${Date.now()}`, type: "ggpSemiFinal", name: "GGP 최종 준결승", groupSize: 5,
        groups: scheduleGroupsByAdvancement(groups, advancementOrder) };
      state.broadcast = { mode: "final" };
      saveLiveState();
      renderOperator();
    }

    function createGgpFinalFromSemi() {
      if (!canModifyTournamentAction("GGP 최종 결승 생성") || state.finalRace?.type !== "ggpSemiFinal") return;
      if (!ensureGgpResults(state.finalRace)) return;
      const winners = getFinalWinners();
      captureOperatorUndoSnapshotV266("GGP 최종 결승 생성");
      const semiGroups = state.finalRace.groups;
      state.finalRace = { id: `ggp-final-${Date.now()}`, type: "ggpFinal", name: "GGP 최종 결승", groupSize: 5, semiGroups,
        group: { id: "ggp-final-group", name: "FINAL", slots: assignLanes(winners, 5), advanceIds: [], ggpResultConfirmed: winners.length === 0 } };
      state.broadcast = { mode: "final" };
      saveLiveState();
      renderOperator();
    }

    function ruleSummary(mode = state.settings.matchMode) {
      const normalized = normalizeMatchMode(mode);
      return {
        ggp: "예선은 자동, 라운드 준결승은 5개 조입니다. 5라운드 상위 3명과 월간 시드로 최종 준결승 5개 조를 진행합니다.",
        basic: "라운드별 결승 진출자를 모아 최종 결승을 진행합니다.",
        crow: "라운드별 1~3위 총 9명으로 준결/결승을 진행합니다.",
        points3: "3회 포인트 합산 후 상위 결정전을 진행합니다.",
        points5Tree: "5회 포인트 합산 후 낮은 점수 순 트리타기로 바로 우승자를 정합니다(2·3라운드 없음).",
        revival: "패자부활 토너먼트입니다."
      }[normalized] || "라운드별 결승 진출자를 모아 최종 결승을 진행합니다.";
    }

    function matchModeLabel(mode = state.settings.matchMode) {
      const normalized = normalizeMatchMode(mode);
      return {
        ggp: "GGP 최종전",
        basic: "토너먼트",
        crow: "토너먼트(9강)",
        points3: "포인트전 3회",
        points5Tree: "포인트전 5회",
        revival: "패자부활 토너먼트"
      }[normalized] || "토너먼트";
    }
function normalizePlayerForFinal(player, extra = {}) {
      return { id: player.id, name: player.name, nickname: player.nickname || player.name, team: player.team || "", realName: player.realName || "", contact: player.contact || "", ...extra };
    }

    function getCrowRoundRank(round, rank) {
      const list = round?.crowFinalists || [];
      return list.find(player => Number(player.crowRank) === Number(rank)) || null;
    }

    function getCrowRankHtml(round) {
      const selected = round?.crowFinalists || [];
      if (!selected.length) return `<div class="hint">라운드 결승에서 1위→2위→3위 순서로 선수를 선택한 뒤 1~3위 확정을 누르세요.</div>`;
      return `<div class="crow-rank-list">${[1,2,3].map(rank => {
        const player = selected.find(item => Number(item.crowRank) === rank);
        return `<div class="crow-rank-item"><b>${rank}위</b><span>${player ? `${escapeHtml(player.name)}${player.team ? " / " + escapeHtml(player.team) : ""}` : "미확정"}</span></div>`;
      }).join("")}</div>`;
    }


    function stageHasAnyResult(stage) {
      return !!(stage && (stage.groups || []).some(group => groupHasResult(group, stage)));
    }

    function roundHasAnyResult(round) {
      return !!(round && (round.stages || []).some(stage => stageHasAnyResult(stage)));
    }

    function rebuildUnplayedNormalRound(roundIndex) {
      const round = state.qualifierRounds?.[roundIndex];
      if (!round || roundHasAnyResult(round) || round.finalist) return false;
      if (isGgpMode()) return prepareGgpRound(roundIndex);
      const players = getEligibleParticipants();
      const error = validateStart(players, "예선");
      if (error) {
        showError(error);
        return false;
      }
      const plan = makeStagePlan(players.length, state.settings.laneCount);
      round.stagePlan = plan;
      round.stages = [];
      round.stages = [generateStage(players, round.index, 1, plan[0])];
      return true;
    }

    function activateNextRoundAfterFinalist(roundIndex, silent = false) {
      const currentRound = state.qualifierRounds?.[roundIndex];
      if (!currentRound?.finalist && !isRoundNoFinalistV275(currentRound)) {
        if (!silent) showError("먼저 현재 라운드의 결승 진출자를 확정하세요.");
        return false;
      }
      const nextIndex = (state.qualifierRounds || []).findIndex((round, index) => index > roundIndex && !isRoundCompleteV275(round));
      if (nextIndex < 0) return false;

      const nextRound = state.qualifierRounds[nextIndex];
      const hasPlayableStage = nextRound.stages && nextRound.stages.length > 0;
      const hasResult = roundHasAnyResult(nextRound);

      if (!hasPlayableStage || (state.settings.excludeFinalists && !hasResult)) {
        rebuildUnplayedNormalRound(nextIndex);
      }
      // v347: 다음 라운드로 넘어갈 때도 직전 라운드 마지막 조 선수는 새 라운드 1조에 넣지 않는다(v308 휴식 규칙).
      const nextFirstStage = nextRound.stages?.[0];
      if (!isGgpMode() && !hasResult && nextRound.stages?.length === 1 && nextFirstStage?.type !== "pointTieBreak"
        && avoidBackToBackFirstHeatV308(nextFirstStage, currentRound.stages?.at(-1))) {
        nextFirstStage.groups.forEach((group, i) => { group.name = `${i + 1}조`; });
      }

      if (isGgpMode() && isRoundCompleteV275(nextRound)) {
        activeRoundIndex = nextIndex;
        return activateNextRoundAfterFinalist(nextIndex, true);
      }
      if (!nextRound.stages?.length) return false;
      activeRoundIndex = nextIndex;
      state.activeRoundIndex = nextIndex;
      state.broadcast = { mode: "stage", roundIndex: nextIndex, stageIndex: nextRound.stages.length - 1 };
      logTournamentAction("다음 라운드 전환", `${currentRound.title} 확정 → ${nextRound.title}`);
      syncOperatorLiveStateV269("activateNextRoundAfterFinalist");
      scheduleSettledLiveSyncV272("activateNextRoundAfterFinalist");
      return true;
    }

    function goToNextRoundAfterFinalist(roundIndex) {
      const round = state.qualifierRounds?.[roundIndex];
      const lastStage = round?.stages?.[round.stages.length - 1];
      if (!round?.finalist && !isRoundNoFinalistV275(round) && isConfirmableRoundFinalStageV228(lastStage)) {
        confirmRoundFinalist(roundIndex, { activateNext: !isSingleRoundChampionModeV337() });
        requestAnimationFrame(() => document.getElementById("currentStageTop")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      const hasNextRound = (state.qualifierRounds || []).some((item, index) => index > roundIndex && !isRoundCompleteV275(item));
      if (hasNextRound) captureOperatorUndoSnapshotV266("다음 라운드 이동");
      if (activateNextRoundAfterFinalist(roundIndex, false)) {
        renderOperator();
        syncOperatorLiveStateV269("goToNextRoundAfterFinalist");
        scheduleSettledLiveSyncV272("goToNextRoundAfterFinalist");
        requestAnimationFrame(() => document.getElementById("currentStageTop")?.scrollIntoView({ behavior: "smooth", block: "start" }));
      } else {
        renderOperator();
      }
    }

    function confirmNoFinalistV275(roundIndex, options = {}) {
      if (isGgpMode()) return confirmRoundFinalist(roundIndex, options);
      const round = state.qualifierRounds?.[roundIndex];
      if (!round || !round.stages?.length) return showError("먼저 해당 라운드를 진행하세요.");
      const lastStage = round.stages[round.stages.length - 1];
      if (!isConfirmableRoundFinalStageV228(lastStage)) return showError("라운드 결승 또는 포인트 결정전에서만 진출자 없음으로 확정할 수 있습니다.");
      const activePlayers = getActivePlayersFromStageV275(lastStage);
      if (activePlayers.length > 0) return showError("아직 남은 참가자가 있습니다. 진출자를 선택하거나 이탈 처리 후 확정하세요.");
      if (!options.skipConfirm && !confirm("현재 라운드 결승에 남은 참가자가 없습니다. 진출자 없음으로 확정할까요?")) return false;
      captureOperatorUndoSnapshotV266("진출자 없음 확정");
      round.finalist = null;
      round.crowFinalists = [];
      round.noFinalist = true;
      round.finalistStatus = "none";
      round.noFinalistReason = "all-withdrawn";
      state.finalRace = null;
      state.broadcast = { mode: "stage", roundIndex, stageIndex: round.stages.length - 1 };
      logTournamentAction("진출자 없음 확정", `${round.title}: 결승 미성립`);
      if (options.activateNext) activateNextRoundAfterFinalist(roundIndex, true);
      renderOperator();
      syncOperatorLiveStateV269("confirmNoFinalist-v275");
      scheduleSettledLiveSyncV272("confirmNoFinalist-v275");
      return true;
    }

    function confirmRoundFinalist(roundIndex, options = {}) {
      if (!canModifyTournamentAction("라운드 진출 확정")) return;
      if (isGgpMode()) {
        const round = state.qualifierRounds[roundIndex];
        if (!round || !canEditGgpStage(roundIndex, round.stages.length - 1)) return;
        const stage = round.stages[round.stages.length - 1];
        if (stage?.type !== "ggpRoundFinal") return showError("라운드 결승에서 상위 3명을 확정하세요.");
        if (!ensureGgpResults(stage)) return;
        return completeGgpRound(roundIndex, getSelectedFromStage(stage), options.activateNext);
      }
      const round = state.qualifierRounds[roundIndex];
      if (!round || !round.stages.length) return showError("먼저 해당 라운드를 진행하세요.");
      const lastStage = round.stages[round.stages.length - 1];
      const validFinalStage = isConfirmableRoundFinalStageV228(lastStage);
      if (!validFinalStage) return showError(isSingleRoundChampionModeV337() ? "결승 경기에서만 우승자를 확정할 수 있습니다." : "라운드 결승 또는 포인트 결정전에서만 확정할 수 있습니다.");
      const selected = getSelectedFromStage(lastStage);

      if (isCrowMode()) {
        if (selected.length === 0 && canConfirmNoFinalistV275(lastStage)) {
          return confirmNoFinalistV275(roundIndex, { skipConfirm: options.skipConfirmNoFinalist, activateNext: options.activateNext });
        }
        if (selected.length !== 3) return showError("토너먼트(9강) 방식은 각 라운드 결승에서 1~3위 3명을 선택해야 합니다. 선택 순서가 1위, 2위, 3위입니다.");
        captureOperatorUndoSnapshotV266("진출 확정");
        if (!lastStage.qualificationOrder || !selected.every((player, i) => round.crowFinalists?.[i]?.id === player.id)) {
          lastStage.qualificationOrder = 1 + Math.max(0, ...state.qualifierRounds.map(r => r.stages?.at(-1)?.qualificationOrder || 0));
        }
        round.crowFinalists = selected.slice(0, 3).map((player, index) => normalizePlayerForFinal(player, { crowRank: index + 1, sourceRoundIndex: round.index }));
        round.finalist = round.crowFinalists[0];
        round.noFinalist = false;
        round.finalistStatus = "";
        round.noFinalistReason = "";
        state.finalRace = null;
        state.broadcast = { mode: "stage", roundIndex, stageIndex: round.stages.length - 1 };
        logTournamentAction("9강 순위 확정", `${round.title}: ${round.crowFinalists.map(p => `${p.crowRank}위 ${p.name}`).join(" / ")}`);
        if (options.activateNext) activateNextRoundAfterFinalist(roundIndex, true);
        renderOperator();
        syncOperatorLiveStateV269("confirmRoundFinalist-crow");
        scheduleSettledLiveSyncV272("confirmRoundFinalist-crow");
        return;
      }

      if (selected.length === 0 && canConfirmNoFinalistV275(lastStage)) {
        return confirmNoFinalistV275(roundIndex, { skipConfirm: options.skipConfirmNoFinalist, activateNext: isPointFinalDecisionStage(lastStage) || options.activateNext });
      }

      if (selected.length === 0) return showError(isSingleRoundChampionModeV337() ? "우승자를 선택하세요." : "최종 결승 진출자를 선택하세요.");
      if (selected.length > 1) return showError(isSingleRoundChampionModeV337() ? "우승자는 1명만 선택해야 합니다." : "각 라운드의 최종 결승 진출자는 1명만 선택해야 합니다.");
      captureOperatorUndoSnapshotV266("진출 확정");
      round.finalist = selected[0];
      round.noFinalist = false;
      round.finalistStatus = "";
      round.noFinalistReason = "";
      state.finalRace = null;
      state.broadcast = { mode: "stage", roundIndex, stageIndex: round.stages.length - 1 };
      if (isPointFinalDecisionStage(lastStage) || options.activateNext) activateNextRoundAfterFinalist(roundIndex, true);
      renderOperator();
      syncOperatorLiveStateV269("confirmRoundFinalist");
      scheduleSettledLiveSyncV272("confirmRoundFinalist");
    }

    function makeCrowSemiGroup(name, players) {
      return {
        id: `crow-${slugId(name)}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        slots: players.filter(Boolean).map((player, index) => makeCrowSemiSlot(player, index)),
        advanceIds: []
      };
    }

    function makeCrowSemiSlot(player, index) {
      const sourcePlayerId = String(player?.sourcePlayerId || player?.id || `crow-player-${index + 1}`);
      const sourceRoundIndex = Number.isFinite(Number(player?.sourceRoundIndex)) ? Number(player.sourceRoundIndex) : 0;
      const sourceRank = Number.isFinite(Number(player?.crowRank)) ? Number(player.crowRank) : index + 1;
      return {
        ...player,
        sourcePlayerId,
        id: `${sourcePlayerId}::crow-r${sourceRoundIndex + 1}-${sourceRank}`,
        lane: index + 1
      };
    }

    function showCrowSemiUnavailableV275() {
      const count = getCrowQualifiedCountV275();
      const message = count === 0
        ? "9강 준결 진출자가 없습니다. 라운드 재진행, 대체 진출자 선택, 대회 무효/종료 중 하나로 처리하세요."
        : `9강 준결 진출자가 ${count}명뿐입니다. 9명이 모두 확정되어야 9강 준결을 생성할 수 있습니다.`;
      showError(message);
      return false;
    }

    function createCrowSemiFinal() {
      const rounds = state.qualifierRounds.slice(0, 3);
      if (areCrowRoundsCompleteV275() && getCrowQualifiedCountV275() < 9) return showCrowSemiUnavailableV275();
      if (rounds.length < 3 || rounds.some(round => (round.crowFinalists || []).length < 3)) {
        return showError("토너먼트(9강) 방식은 1~3차 라운드 결승에서 각각 1~3위를 모두 확정해야 합니다.");
      }
      const groups = [
        makeCrowSemiGroup("9강 준결 1조", [getCrowRoundRank(rounds[0], 1), getCrowRoundRank(rounds[1], 2), getCrowRoundRank(rounds[2], 3)]),
        makeCrowSemiGroup("9강 준결 2조", [getCrowRoundRank(rounds[0], 2), getCrowRoundRank(rounds[1], 3), getCrowRoundRank(rounds[2], 1)]),
        makeCrowSemiGroup("9강 준결 3조", [getCrowRoundRank(rounds[0], 3), getCrowRoundRank(rounds[1], 1), getCrowRoundRank(rounds[2], 2)])
      ];
      captureOperatorUndoSnapshotV266("최종 결승 진행");
      const priority = [...rounds].sort((a, b) => (a.stages?.at(-1)?.qualificationOrder || 0) - (b.stages?.at(-1)?.qualificationOrder || 0))
        .flatMap(round => round.crowFinalists.map(makeCrowSemiSlot));
      state.finalRace = {
        id: `crow-semi-${Math.random().toString(36).slice(2, 8)}`,
        type: "crowSemi",
        name: "9강 최종 준결",
        groupSize: 3,
        groups: scheduleGroupsByAdvancement(groups, priority)
      };
      state.broadcast = { mode: "final" };
      logTournamentAction("9강 준결 생성", "9명 준결 편성");
      renderOperator();
      syncOperatorLiveStateV269("createCrowSemiFinal");
      scheduleSettledLiveSyncV272("createCrowSemiFinal");
    }

    function createCrowFinalFromSemi() {
      if (!state.finalRace || state.finalRace.type !== "crowSemi") return;
      const winnersByGroup = (state.finalRace.groups || []).map(group => getSelectedGroupPlayersV280(group));
      if (winnersByGroup.length !== 3 || winnersByGroup.some(players => players.length !== 1)) {
        return showError("9강 준결 각 조에서 결승 진출자 1명씩 총 3명을 선택하세요.");
      }
      const winners = winnersByGroup.flat();
      captureOperatorUndoSnapshotV266("최종 결승 진행");
      state.finalRace = {
        id: `crow-final-${Math.random().toString(36).slice(2, 8)}`,
        type: "crowFinal",
        semiGroups: state.finalRace.groups,
        name: "9강 최종 결승",
        groupSize: 3,
        group: {
          id: `crow-final-group-${Math.random().toString(36).slice(2, 8)}`,
          name: "FINAL",
          slots: assignLanes(winners, 3),
          advanceIds: []
        }
      };
      state.broadcast = { mode: "final" };
      logTournamentAction("결승 생성", winners.map(p => p.name).join(" / "));
      renderOperator();
      syncOperatorLiveStateV269("createCrowFinalFromSemi");
      scheduleSettledLiveSyncV272("createCrowFinalFromSemi");
    }

    function showFinalRaceUnavailableV275() {
      const count = getFinalistPlayersV275().length;
      const message = count === 0
        ? "최종 결승 진출자가 없습니다. 라운드 재진행, 대체 진출자 선택, 대회 무효/종료 중 하나로 처리하세요."
        : "최종 결승 진출자가 1명뿐입니다. 단독 우승 처리 또는 결승 미성립 처리는 별도 기록으로 진행하세요.";
      showError(message);
      return false;
    }

    function createFinalRace() {
      if (!canModifyTournamentAction("최종 결승 생성")) return;
      if (isGgpMode()) return createGgpSemiFinal();
      if (isCrowMode()) return createCrowSemiFinal();
      if (!state.qualifierRounds.every(isRoundCompleteV275)) return showError("모든 라운드를 완료한 뒤 최종 결승을 생성하세요.");
      const finalists = getFinalistPlayersV275();
      if (finalists.length < 2) return showFinalRaceUnavailableV275();
      const finalLaneCountV275 = Math.min(state.settings.laneCount, finalists.length);
      captureOperatorUndoSnapshotV266("최종 결승 진행");
      state.finalRace = {
        id: `final-${Math.random().toString(36).slice(2, 8)}`,
        name: "최종 결승",
        groupSize: finalLaneCountV275,
        group: { id: `final-group-${Math.random().toString(36).slice(2, 8)}`, name: "FINAL", slots: assignLanes(finalists, finalLaneCountV275), advanceIds: [] }
      };
      state.broadcast = { mode: "final" };
      logTournamentAction("최종 결승 생성", "FINAL");
      renderOperator();
      syncOperatorLiveStateV269("createFinalRace");
      scheduleSettledLiveSyncV272("createFinalRace");
    }

    function getFinalGroups(finalRace = state.finalRace) {
      if (!finalRace) return [];
      if (Array.isArray(finalRace.groups)) return finalRace.groups;
      return finalRace.group ? [finalRace.group] : [];
    }

    function toggleFinalWinner(playerId, groupId = "") {
      if (!canModifyTournamentAction("결승 결과 선택") || !state.finalRace) return;
      const groups = getFinalGroups();
      const group = groupId
        ? groups.find(item => String(item.id) === String(groupId))
        : groups.find(item => item.slots.some(player => samePlayerIdV280(player.id, playerId)));
      if (!group) return;
      const player = group.slots.find(item => samePlayerIdV280(item.id, playerId));
      if (!player || player.isEmptyLane) return;
      const ids = group.advanceIds || [];
      const wasSelected = ids.some(id => samePlayerIdV280(id, player.id));
      if (isGgpMode() && !wasSelected && ids.length >= 1) return showError("조별 1위 한 명만 선택하세요.");
      captureOperatorUndoSnapshotV266("결승 선택");
      if (isGgpMode()) group.ggpResultConfirmed = false;
      group.advanceIds = wasSelected
        ? ids.filter(id => !samePlayerIdV280(id, player.id))
        : [...ids, player.id];
      if (!wasSelected) clearFinalPlaceForPlayerV310(group, player.id);
      logTournamentAction("최종 진출/우승 선택", player.name || playerId);
      renderOperator();
      syncOperatorLiveStateV269("toggleFinalWinner");
      scheduleSettledLiveSyncV272("toggleFinalWinner");
    }

    /* v310: the final records 2nd and 3rd place (group.placeIds = { "2": id, "3": id }), so season points can
       tell 준우승 and 3위 apart from the rest of the finalists. */
    function getFinalPlaceV310(group, playerId) {
      const places = group?.placeIds || {};
      if (places["2"] != null && samePlayerIdV280(places["2"], playerId)) return "준우승";
      if (places["3"] != null && samePlayerIdV280(places["3"], playerId)) return "3위";
      return "";
    }

    function clearFinalPlaceForPlayerV310(group, playerId) {
      if (!group?.placeIds) return;
      ["2", "3"].forEach(place => {
        if (group.placeIds[place] != null && samePlayerIdV280(group.placeIds[place], playerId)) delete group.placeIds[place];
      });
      if (!Object.keys(group.placeIds).length) delete group.placeIds;
    }

    function finalPlacesEnabledV310(finalRaceType = state.finalRace?.type) {
      return !["crowSemi", "ggpSemiFinal"].includes(finalRaceType);
    }

    function setFinalPlaceV310(groupId, playerId, place) {
      if (!canModifyTournamentAction("결승 순위 선택") || !state.finalRace || !finalPlacesEnabledV310()) return;
      const key = String(place);
      if (!["2", "3"].includes(key)) return;
      const group = getFinalGroups().find(item => String(item.id) === String(groupId));
      const player = group?.slots.find(item => samePlayerIdV280(item.id, playerId));
      if (!group || !player || player.isEmptyLane) return;
      if ((group.advanceIds || []).some(id => samePlayerIdV280(id, player.id))) return showError("우승자로 선택된 선수입니다. 우승 선택을 먼저 해제하세요.");
      captureOperatorUndoSnapshotV266("결승 순위 선택");
      const already = group.placeIds?.[key] != null && samePlayerIdV280(group.placeIds[key], player.id);
      clearFinalPlaceForPlayerV310(group, player.id);
      if (!already) group.placeIds = { ...(group.placeIds || {}), [key]: player.id };
      logTournamentAction(already ? "결승 순위 해제" : `결승 ${key}위 선택`, player.name || playerId);
      renderOperator();
      syncOperatorLiveStateV269("setFinalPlace");
      scheduleSettledLiveSyncV272("setFinalPlace");
    }

    function forceFinalLane(groupId, playerId, lane) {
      if (!canModifyTournamentAction("결승 레인 지정")) return;
      if (!state.finalRace) return;
      if (state.finalRace.type === "ggpSemiFinal") return showError("월간 시드 선점 레인은 최종 준결승에서 변경할 수 없습니다.");
      const group = getFinalGroups().find(item => String(item.id) === String(groupId));
      if (!group) return;
      const target = group.slots.find(item => samePlayerIdV280(item.id, playerId));
      const laneNo = Number(lane);
      const maxLane = Number(state.finalRace.groupSize || state.settings.laneCount || 3);
      if (!target || target.isEmptyLane || !Number.isInteger(laneNo) || laneNo < 1 || laneNo > maxLane || Number(target.lane) === laneNo) return;
      if (isGgpMode() && group.ggpResultConfirmed) return showError("결과가 확정된 경기입니다. 되돌리기 후 레인을 지정하세요.");
      const other = group.slots.find(item => Number(item.lane) === laneNo);
      const oldLane = target.lane;
      captureOperatorUndoSnapshotV266("결승 레인 변경");
      target.lane = laneNo;
      if (other && other.id !== target.id) other.lane = oldLane;
      group.slots.sort((a, b) => Number(a.lane) - Number(b.lane));
      logTournamentAction("결승 레인 강제 지정", `${target.name}: ${lane}LANE`);
      saveLiveState();
      renderOperator();
    }

    function renderFinalLaneTools(group, player) {
      const maxLane = state.finalRace?.groupSize || state.settings.laneCount || 3;
      return `<div class="final-lane-tools round-final-lane-tools" role="group" aria-label="${escapeAttr(player.name)} 레인 지정"><span class="hint lane-picker-label">레인 지정</span>${Array.from({ length: maxLane }, (_, i) => i + 1).map(lane => `<button class="${Number(player.lane) === lane ? "primary" : "ghost"}" aria-label="${lane}레인 지정" aria-pressed="${Number(player.lane) === lane}" ${isGgpMode() && group.ggpResultConfirmed ? "disabled" : ""} onclick="forceFinalLane('${escapeAttr(group.id)}','${escapeAttr(player.id)}',${lane})">${lane}</button>`).join("")}</div>`;
    }

    function renderFinalGroup(group, finalRaceType) {
      return `<article class="group"><div class="group-title"><strong>${escapeHtml(group.name || "FINAL")}</strong><span class="badge">${group.slots.filter(p => !p.isEmptyLane).length}명</span></div>${(group.slots || []).map(player => {
        if (player.isEmptyLane) {
          return `
            <div class="slot empty-lane">
              <div class="slot-inner slot-inner-name-first">
                ${renderPlayerCardMain(player, group)}
              </div>
            </div>
          `;
        }
        const selected = (group.advanceIds || []).some(id => samePlayerIdV280(id, player.id));
        const place = !selected && finalPlacesEnabledV310(finalRaceType) ? getFinalPlaceV310(group, player.id) : "";
        const placeButtons = !selected && finalPlacesEnabledV310(finalRaceType)
          ? ["2", "3"].map(key => {
            const on = place === (key === "2" ? "준우승" : "3위");
            return `<button class="${on ? "primary" : "ghost"} final-place-btn-v310" aria-pressed="${on}" onclick="setFinalPlaceV310('${escapeAttr(group.id)}','${escapeAttr(player.id)}',${key})">${on ? `${key}위 해제` : `${key}위`}</button>`;
          }).join("")
          : "";
        return `
          <div class="slot ${selected ? "selected" : ""}">
            <div class="slot-inner final-slot-actions">
              ${renderPlayerCardMain(player, group)}
              <div class="final-card-actions">
                <button class="${selected ? "primary" : "ghost"}" onclick="toggleFinalWinner('${escapeAttr(player.id)}','${escapeAttr(group.id)}')">${selected ? "선택 해제" : ["crowSemi", "ggpSemiFinal"].includes(finalRaceType) ? "결승 진출" : "우승 선택"}</button>
                ${placeButtons}
                ${isGgpMode() && finalRaceType === "ggpSemiFinal" ? "" : renderFinalLaneTools(group, player)}
              </div>
            </div>
          </div>
        `;
      }).join("")}${isGgpMode() ? renderGgpGroupResult(group, -1, 0) : ""}${renderTimingPanelV312(-1, 0, group)}${renderGroupRerunV352(-1, 0, group, state.finalRace)}</article>`;
    }

    function renderFinalPlacesSummaryV310(groups) {
      const names = { "2": [], "3": [] };
      (groups || []).forEach(group => ["2", "3"].forEach(key => {
        const id = group?.placeIds?.[key];
        const player = id == null ? null : (group.slots || []).find(item => samePlayerIdV280(item.id, id));
        if (player) names[key].push(player.name);
      }));
      const parts = ["2", "3"].filter(key => names[key].length).map(key => `${key}위 ${names[key].map(escapeHtml).join(", ")}`);
      return parts.length ? `<em class="final-places-v310" style="display:block;margin-top:6px;font-style:normal;">${parts.join(" · ")}</em>` : "";
    }

    function renderFinalRace() {
      if (!state.finalRace) {
        return "";
      }
      const groups = getFinalGroups();
      const winners = getFinalWinners();
      const isBroadcast = state.broadcast.mode === "final";
      const isCrowSemi = ["crowSemi", "ggpSemiFinal"].includes(state.finalRace.type);
      const finishAction = !isCrowSemi && state.tournament.status === "running" && isTournamentFinalResultReady()
        ? `<div class="final-complete-actions-v142"><div class="final-complete-copy-v142"><strong>최종 결승 종료</strong><span>결과를 저장하고 새 대회 준비 상태로 전환합니다.</span></div><button class="primary" onclick="finishTournament()">대회 종료</button></div>`
        : "";
      return `<section class="final-box"><div class="round-head" style="margin-bottom:12px;"><h2>${escapeHtml(state.finalRace.name || "최종 결승")} ${isBroadcast ? `<span class="round-badge live-badge">● TV 송출중</span>` : ""}</h2><div>${isCrowSemi ? `<button class="primary" onclick="${isGgpMode() ? "createGgpFinalFromSemi()" : "createCrowFinalFromSemi()"}">결승 생성</button>` : ""}</div></div><div class="groups" style="grid-template-columns:${groups.length > 1 ? "repeat(3,minmax(0,1fr))" : "1fr"};">${groups.map(group => renderFinalGroup(group, state.finalRace.type)).join("")}</div>${isGgpMode() && state.finalRace.type === "ggpFinal" && isTournamentFinalResultReady() && !winners.length ? `<p class="hint">최종 결승 진출자 또는 완주자가 없어 우승자 없이 종료합니다.</p>` : ""}${winners.length ? `<div class="champion"><small>${isCrowSemi ? "SEMI RESULT" : "FINAL RESULT"}</small><strong>${winners.map(p => escapeHtml(p.name)).join(", ")}</strong><span>${isCrowSemi ? "결승 진출자" : winners.length > 1 ? "공동 최종 선정" : "최종 우승자"}</span>${isCrowSemi ? "" : renderFinalPlacesSummaryV310(groups)}</div>` : ""}${!isCrowSemi && !winners.length ? `<p class="hint">우승자는 "우승 선택", 2위·3위는 각 선수의 "2위"/"3위" 버튼으로 기록합니다. 시즌 포인트에 반영됩니다.</p>` : ""}${finishAction}</section>`;
    }

    function getBroadcastTarget(payload) {
      const broadcast = payload.broadcast || { mode: "stage", roundIndex: 0, stageIndex: 0 };
      const tournamentName = payload.tournament?.name || "";
      if (broadcast.mode === "final" && payload.finalRace) {
        const groups = getFinalGroups(payload.finalRace).filter(Boolean);
        return { title: payload.finalRace.name || "최종 결승", tournamentName, laneCount: payload.finalRace.groupSize || payload.settings?.laneCount, groups, isFinal: true, stageType: payload.finalRace.type || "final", stageName: payload.finalRace.name || "최종 결승", pointTotalsMap: {} };
      }
      const round = payload.qualifierRounds?.[broadcast.roundIndex];
      const stage = round?.stages?.[broadcast.stageIndex] || round?.stages?.at(-1);
      if (!round || !stage) return null;
      const pointTotals = stage.type === "points" ? computePointTotalsUpToStage(round, broadcast.stageIndex) : [];
      const pointTotalsMap = Object.fromEntries(pointTotals.map(player => [player.id, player.total]));
      const pointLimit = getPointStageLimit(payload.settings?.matchMode || state.settings.matchMode);
      const isFinalPointHeat = stage.type === "points" && stage.name === `포인트 ${pointLimit}차전`;
      const groups = (stage.groups || []).filter(Boolean);
      const revivalFinal = groups.length === 1 && stage === round.stages.at(-1) && (
        (payload.settings?.matchMode === "revival" && ["결승", "라운드 결승"].includes(stage.name))
        || (normalizeMatchMode(payload.settings?.matchMode) === "points5Tree" && stage.pointFinalRule === "low-score-tree" && stage.type === "pointFinal"));
      const stageType = revivalFinal ? (round.finalist ? "final" : "pendingFinal") : stage.type || "stage";
      return {
        title: `${round.title} · ${stage.name}`, tournamentName, laneCount: payload.settings?.laneCount,
        groups, round, stage, isFinal: revivalFinal, stageType, stageName: stage.name, pointTotalsMap,
        pointLeaders: isFinalPointHeat ? getPointLeadersWithTies(pointTotals, 3) : []
      };
    }

    function getCurrentStageForPrint(payload = state) {
      const broadcast = payload.broadcast || { mode: "stage", roundIndex: 0, stageIndex: 0 };
      if (broadcast.mode === "final" && payload.finalRace) {
        const groups = Array.isArray(payload.finalRace.groups) ? payload.finalRace.groups : [payload.finalRace.group].filter(Boolean);
        return { title: `${payload.finalRace.name || "최종 결승"} · FINAL`, groups, isFinal: true };
      }
      const round = payload.qualifierRounds?.[broadcast.roundIndex];
      const stage = round?.stages?.[broadcast.stageIndex] || round?.stages?.at(-1);
      if (!round || !stage) return null;
      return { title: `${round.title} · ${stage.name}`, groups: stage.groups, stage };
    }

    function collectPublicParticipantIdsV278(sourceState = state) {
      const participantIds = new Set();
      const collectPlayerId = player => {
        if (!player || player.isEmptyLane) return;
        const id = String(player.id || player.nickname || player.name || "");
        if (id) participantIds.add(id);
      };
      const collectGroupIds = group => {
        (group?.slots || []).forEach(collectPlayerId);
        (group?.advanceIds || []).forEach(id => { if (id) participantIds.add(String(id)); });
        Object.keys(group?.points || {}).forEach(id => { if (id) participantIds.add(String(id)); });
      };
      (sourceState.qualifierRounds || []).forEach(round => {
        (round?.stages || []).forEach(stage => {
          (stage?.groups || []).forEach(collectGroupIds);
          (stage?.pointTreeRanking || []).forEach(collectPlayerId);
          (stage?.pointFinalSource || []).forEach(collectPlayerId);
        });
        collectPlayerId(round?.finalist);
        (round?.crowFinalists || []).forEach(collectPlayerId);
        (round?.ggpFinalists || []).forEach(collectPlayerId);
      });
      if (sourceState.finalRace) {
        (sourceState.finalRace.groups || []).forEach(collectGroupIds);
        (sourceState.finalRace.semiGroups || []).forEach(collectGroupIds);
        if (sourceState.finalRace.group) collectGroupIds(sourceState.finalRace.group);
      }
      return participantIds;
    }

    function createOpaquePublicParticipantIdV278(usedIds = new Set()) {
      let token = "";
      do {
        let hex = "";
        try {
          const bytes = new Uint8Array(12);
          crypto.getRandomValues(bytes);
          hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
        } catch (error) {
          for (let index = 0; index < 24; index += 1) hex += Math.floor(Math.random() * 16).toString(16);
        }
        token = `pub-${hex}`;
      } while (usedIds.has(token));
      return token;
    }

    function ensurePublicParticipantAliasesV278(sourceState = state) {
      if (!sourceState || typeof sourceState !== "object") return new Map();
      sourceState.tournament = sourceState.tournament || {};
      const aliases = Array.isArray(sourceState.tournament.publicParticipantAliases)
        ? sourceState.tournament.publicParticipantAliases
        : [];
      const idMap = new Map();
      const usedIds = new Set();
      aliases.forEach(alias => {
        const privateId = String(alias?.privateId || "");
        const publicId = String(alias?.publicId || "");
        // Only IDs generated by this helper are reused. A malformed private
        // record must not smuggle an identifying value into publicLive.
        if (!privateId || !/^pub-[0-9a-f]{24}$/i.test(publicId) || usedIds.has(publicId) || idMap.has(privateId)) return;
        idMap.set(privateId, publicId);
        usedIds.add(publicId);
      });
      Array.from(collectPublicParticipantIdsV278(sourceState)).sort().forEach(privateId => {
        if (idMap.has(privateId)) return;
        const publicId = createOpaquePublicParticipantIdV278(usedIds);
        idMap.set(privateId, publicId);
        usedIds.add(publicId);
      });
      sourceState.tournament.publicParticipantAliases = Array.from(idMap, ([privateId, publicId]) => ({ privateId, publicId }));
      return idMap;
    }

    /* v363: "엔트리 방송" — 운영자가 누르면 참가자 명단이 유튜브 오버레이와 TV에 잠깐(ENTRY_SHOW_MS) 뜬다.
       명단은 이미 공개되는 이름·팀·회원번호만 담는다. */
    // v364: the operator picks how long the entry board stays up; 0 keeps it on until "엔트리 내리기".
    const ENTRY_SHOW_CHOICES_V364 = [10, 20, 30, 60, 0];
    function getEntryShowSecondsV364() {
      const raw = state.settings?.entryShowSeconds;
      const value = raw === "" || raw == null ? 20 : Number(raw);
      return ENTRY_SHOW_CHOICES_V364.includes(value) ? value : 20;
    }
    function renderEntryShowTimeSettingV364() {
      const current = getEntryShowSecondsV364();
      const label = value => value === 0 ? "내릴 때까지" : value >= 60 ? `${value / 60}분` : `${value}초`;
      return `<label class="entry-show-time-v364"><span>엔트리 방송 시간</span><select class="mini-input" onchange="setSetting('entryShowSeconds', Number(this.value))" title="엔트리 방송 버튼을 눌렀을 때 대진표가 떠 있는 시간">${ENTRY_SHOW_CHOICES_V364.map(value => `<option value="${value}" ${value === current ? "selected" : ""}>${label(value)}</option>`).join("")}</select></label>`;
    }
    function publicEntryShowV363(sourceState) {
      const show = sourceState?.entryShowV363;
      if (!show || !(Number(show.until) > 0) || !Array.isArray(show.groups)) return {};
      const groups = show.groups.slice(0, 40).map(group => ({
        name: String(group?.name || ""),
        ...(group?.done ? { done: true } : {}),
        players: (Array.isArray(group?.players) ? group.players : []).slice(0, 8).map(item => ({ lane: Number(item?.lane) || 0, name: String(item?.name || ""), team: String(item?.team || "") }))
      }));
      return { entryShowV363: { until: Number(show.until), title: String(show.title || ""), stage: String(show.stage || ""), groups } };
    }
    function activeEntryShowV363(source) {
      const show = source?.entryShowV363;
      return show && Number(show.until) > Date.now() && Array.isArray(show.groups) && show.groups.length ? show : null;
    }
    let entryShowTimerV363 = null;
    function scheduleEntryShowRerenderV363(show, rerender) {
      if (entryShowTimerV363) clearTimeout(entryShowTimerV363);
      entryShowTimerV363 = setTimeout(() => { entryShowTimerV363 = null; rerender(); }, Math.max(200, Number(show.until) - Date.now() + 100));
    }
    // v363b: the entry board is the bracket of the stage now running — one card per 조 with its lanes.
    function renderEntryBoardV363(show, variant = "tv") {
      const groups = show.groups || [];
      const cols = groups.length > 12 ? 5 : groups.length > 9 ? 4 : groups.length > 4 ? 3 : groups.length > 1 ? 2 : 1;
      const nextIndex = groups.findIndex(group => !group.done);
      const cards = groups.map((group, index) => {
        const rows = (group.players || []).map(item => `<li data-lane="${escapeAttr(item.lane)}"><span class="eb-lane">${escapeHtml(item.lane || "")}</span><b>${escapeHtml(item.name || "빈 레인")}</b>${item.team ? `<em>${escapeHtml(item.team)}</em>` : ""}</li>`).join("");
        const tag = group.done ? `<small class="eb-tag is-done">완료</small>` : index === nextIndex ? `<small class="eb-tag is-now">다음</small>` : "";
        return `<section class="eb-heat${group.done ? " is-done" : ""}${index === nextIndex ? " is-now" : ""}"><h4>${escapeHtml(group.name || `${index + 1}조`)}${tag}</h4><ol>${rows}</ol></section>`;
      }).join("");
      return `<div class="entry-board-v363 is-${variant}"><div class="eb-card"><div class="eb-head"><small>ENTRY</small><strong>${escapeHtml(show.stage || "대진표")}</strong><span>${escapeHtml(show.title || "")}</span></div><div class="eb-grid" style="--eb-cols:${cols}">${cards}</div></div></div>`;
    }
    function ensureEntryBoardStyleV363() {
      if (document.getElementById("entry-board-style-v363")) return;
      const style = document.createElement("style");
      style.id = "entry-board-style-v363";
      // v378: F1 look shared with the race tower and event bar.
      const R = "html body .entry-board-v363";
      style.textContent = [
        `${R}{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:3vh 3vw;z-index:50;font-family:"Titillium Web","Noto Sans KR","Pretendard",Arial,sans-serif}`,
        `${R}.is-tv{background:#0b0b0f}`,
        `${R} .eb-card{position:relative;width:min(1600px,100%);transform-origin:center center;background:linear-gradient(180deg,rgba(14,14,18,.95),rgba(26,26,34,.94));padding:0 0 calc(1.6vh + 12px);color:#fff;box-shadow:0 18px 50px rgba(0,0,0,.55);clip-path:polygon(22px 0,100% 0,100% calc(100% - 22px),calc(100% - 22px) 100%,0 100%,0 22px);animation:ebInV378 .5s cubic-bezier(.2,.8,.2,1) both}`,
        `${R} .eb-card::after{content:"";position:absolute;left:0;right:0;bottom:0;height:12px;background:repeating-conic-gradient(#f4f4f4 0 25%,#111 0 50%) 0 0/12px 12px}`,
        `${R} .eb-head{position:relative;display:flex;align-items:center;gap:1.2vw;padding:1.3vh 2vw;margin-bottom:1.8vh;background:linear-gradient(90deg,#e10600,#b30500)}`,
        `${R} .eb-head::after{content:"";position:absolute;right:0;top:0;bottom:0;width:90px;background:repeating-linear-gradient(135deg,rgba(255,255,255,.18) 0 8px,transparent 8px 16px)}`,
        `${R} .eb-head small{font-weight:900;font-style:italic;letter-spacing:.14em;color:#fff;font-size:clamp(14px,1.6vw,30px);padding-right:1.2vw;border-right:2px solid rgba(255,255,255,.5)}`,
        `${R} .eb-head strong{font-weight:900;font-style:italic;font-size:clamp(20px,2.6vw,48px);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#fff}`,
        `${R} .eb-head span{position:relative;z-index:1;font-weight:800;color:#ffe3e0;font-size:clamp(14px,1.4vw,26px);white-space:nowrap;margin-right:90px}`,
        `${R} .eb-grid{display:grid;grid-template-columns:repeat(var(--eb-cols),minmax(0,1fr));gap:1.4vh 1.2vw;padding:0 2vw}`,
        `${R} .eb-heat{background:rgba(255,255,255,.05);border-left:5px solid #3a3a44;padding:0 0 .9vh;min-width:0}`,
        `${R} .eb-heat.is-now{border-left-color:#e10600;background:rgba(225,6,0,.16);box-shadow:0 0 0 2px #e10600,0 0 24px rgba(225,6,0,.45)}`,
        `${R} .eb-heat.is-done{opacity:.5}`,
        // A global "h4 { color: var(--c-fg) !important }" rule paints headings dark; point that variable at white here.
        `${R} .eb-heat h4{--c-fg:#fff;display:flex;align-items:center;gap:.6vw;margin:0 0 .7vh;padding:.6vh .9vw;background:#1d1d24;font-size:clamp(15px,1.5vw,28px);font-weight:900;font-style:italic;color:#fff;letter-spacing:.02em}`,
        `${R} .eb-heat.is-now h4{background:#e10600}`,
        `${R} .eb-tag{margin-left:auto;font-size:.62em;font-style:italic;padding:2px 10px;border-radius:3px;background:#fff;color:#c80500;font-weight:900;letter-spacing:.06em}`,
        `${R} .eb-tag.is-done{background:#475569;color:#fff}`,
        `${R} .eb-heat ol{list-style:none;margin:0;padding:0 .9vw;display:grid;gap:.5vh}`,
        `${R} .eb-heat li{display:flex;align-items:center;gap:.7vw;min-width:0;font-size:clamp(13px,1.3vw,26px)}`,
        `${R} .eb-lane{flex:none;width:1.4em;text-align:center;font-weight:900;font-style:italic;color:#fff;font-size:.9em;border-left:6px solid #64748b;padding-left:.2em}`,
        `${R} li[data-lane='1'] .eb-lane{border-left-color:#ff3b3b}${R} li[data-lane='2'] .eb-lane{border-left-color:#ffd400}${R} li[data-lane='3'] .eb-lane{border-left-color:#2f8cff}${R} li[data-lane='4'] .eb-lane{border-left-color:#26d07c}${R} li[data-lane='5'] .eb-lane{border-left-color:#c86bff}`,
        `${R} .eb-heat b{font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;color:#fff}`,
        `${R} .eb-heat em{margin-left:auto;flex:none;max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-style:normal;font-weight:700;color:#c4c4cf;font-size:.75em}`,
        "@keyframes ebInV378{from{opacity:0;translate:0 24px}to{opacity:1;translate:0 0}}"
      ].join("");
      document.head.appendChild(style);
    }
    // Many heats can be taller than the screen: shrink the whole card to fit instead of cutting rows off.
    function fitEntryBoardV363() {
      const card = document.querySelector(".entry-board-v363 .eb-card");
      if (!card) return;
      card.style.transform = "";
      const room = window.innerHeight * 0.94;
      const height = card.getBoundingClientRect().height;
      if (height > room) card.style.transform = `scale(${Math.max(0.4, room / height).toFixed(3)})`;
    }
    function toggleEntryShowV363() {
      if (state.tournament?.status !== "running" || !canOperate()) return;
      if (!canModifyTournamentAction("엔트리 방송")) return;
      if (activeEntryShowV363(state)) {
        delete state.entryShowV363;
      } else {
        const target = getBroadcastTarget(state);
        const pointStage = target?.stageType === "points";
        const groups = (target?.groups || []).map((group, index) => ({
          name: String(group?.name || `${index + 1}조`),
          done: (group?.advanceIds || []).length > 0 || (pointStage && Object.values(group?.points || {}).some(value => value !== "" && value != null && Number(value) >= 0)),
          players: (group?.slots || []).filter(Boolean).map((player, laneIndex) => ({ lane: Number(player.lane) || laneIndex + 1, name: player.isEmptyLane ? "" : String(player.nickname || player.name || ""), team: player.isEmptyLane ? "" : String(player.team || "") }))
        })).filter(group => group.players.length);
        if (!groups.length) return showError("방송할 대진표가 없어요.");
        const stageLabel = target.isFinal ? (target.stageName || target.title || "결승") : [target.round?.title, target.stageName].filter(Boolean).join(" · ");
        const showSeconds = getEntryShowSecondsV364();
        // "내릴 때까지" still ends after 6 hours so a forgotten board cannot stay on air forever.
        state.entryShowV363 = { until: Date.now() + (showSeconds ? showSeconds * 1000 : 6 * 60 * 60 * 1000), title: state.tournament?.name || "", stage: stageLabel, groups };
        scheduleEntryShowRerenderV363(state.entryShowV363, () => { if (state.entryShowV363 && !activeEntryShowV363(state)) { delete state.entryShowV363; saveLiveState(); } renderOperator(); });
      }
      saveLiveState();
      renderOperator();
    }
    window.toggleEntryShowV363 = toggleEntryShowV363;

    function makePublicStatePayload(sourceState = exportState()) {
      resetMetricCacheV122(sourceState);
      let seq = 0;
      const idMap = ensurePublicParticipantAliasesV278(sourceState);
      const usedPublicIds = new Set(idMap.values());
      const sourceBroadcast = sourceState.broadcast || { mode: "stage", roundIndex: 0, stageIndex: 0 };
      const broadcast = {
        mode: String(sourceBroadcast.mode || "stage"),
        roundIndex: Number.isFinite(Number(sourceBroadcast.roundIndex)) ? Number(sourceBroadcast.roundIndex) : 0,
        stageIndex: Number.isFinite(Number(sourceBroadcast.stageIndex)) ? Number(sourceBroadcast.stageIndex) : 0
      };
      const publicId = original => {
        const key = String(original || `empty-${seq + 1}`);
        if (!idMap.has(key)) {
          const generated = createOpaquePublicParticipantIdV278(usedPublicIds);
          idMap.set(key, generated);
          usedPublicIds.add(generated);
          sourceState.tournament.publicParticipantAliases.push({ privateId: key, publicId: generated });
        }
        return idMap.get(key);
      };
      const publicDisplayName = player => String(player?.nickname || player?.name || "참가자");
      const cleanPlayer = player => {
        if (!player) return player;
        if (player.isEmptyLane) return { id: `empty-${player.lane || ++seq}`, lane: player.lane, name: "빈 레인", team: "", isEmptyLane: true };
        const displayName = publicDisplayName(player);
        // v357: a member's number (already public in results) lets the join site find "my heat" in LIVE.
        const memberNo = memberNoFromIdV331(player.sourcePlayerId || player.originalPlayerId || player.basePlayerId || player.id) || memberNoFromIdV331(player.id);
        return { id: publicId(player.id || displayName), lane: player.lane || null, name: displayName, nickname: displayName, team: player.team || "", ...(memberNo ? { memberNo } : {}), todayLaneWinRate: getTodayLaneWinRate(player.lane), crowRank: player.crowRank || null, ggpRank: player.ggpRank || null, sourceRoundIndex: player.sourceRoundIndex || null };
      };
      const cleanPointSummary = player => ({
        id: publicId(player?.id || player?.nickname || player?.name || "참가자"),
        name: String(player?.nickname || player?.name || "참가자"),
        team: String(player?.team || ""),
        total: Number.isFinite(Number(player?.total)) ? Number(player.total) : 0
      });
      const cleanStageMeta = meta => ({
        attempts: Number.isFinite(Number(meta?.attempts)) ? Number(meta.attempts) : 0,
        score: Number.isFinite(Number(meta?.score)) ? Number(meta.score) : 0,
        sameTeam: Number.isFinite(Number(meta?.sameTeam)) ? Number(meta.sameTeam) : 0,
        groupSize: Number.isFinite(Number(meta?.groupSize)) ? Number(meta.groupSize) : 0
      });
      const cleanGroup = (group, includeMetrics = false) => {
        const originalSlots = group?.slots || [];
        const slots = originalSlots.map(player => {
          const cleaned = cleanPlayer(player);
          if (includeMetrics && player && !player.isEmptyLane) {
            const h2h = getRecentHeadToHeadStats(player, group).map(item => ({
              // Metrics must use the same public nickname policy as slots.
              // item.name can be the private/internal player name.
              opponentId: publicId(item.opponent.id),
              name: item?.opponent ? publicDisplayName(item.opponent) : "상대",
              matches: Number(item.matches || 0),
              wins: Number(item.wins || 0),
              losses: Number(item.losses || 0),
              rate: item.rate == null ? null : Number(item.rate)
            }));
            cleaned.groupOpponentCount = originalSlots.filter(slot => slot && !slot.isEmptyLane && slot.id !== player.id).length;
            cleaned.h2hMetrics = h2h;
          }
          return cleaned;
        });
        const advanceIds = (group?.advanceIds || []).map(id => idMap.get(String(id)) || publicId(id));
        const points = {};
        Object.entries(group?.points || {}).forEach(([id, value]) => {
          const score = Number(value);
          if (Number.isFinite(score)) points[idMap.get(String(id)) || publicId(id)] = score;
        });
        const cleanedGroup = {
          id: String(group?.id || ""),
          name: String(group?.name || ""),
          slots,
          advanceIds,
          points
        };
        if (group?.timing && Array.isArray(group.timing.rows) && group.timing.rows.length) {
          // v317: lane sensor summary for the broadcast race tower (times only, public ids).
          cleanedGroup.timing = {
            laps: Number(group.timing.laps) || 0,
            rows: group.timing.rows.map(row => {
              const laps = (Array.isArray(row?.lapMs) ? row.lapMs : []).map(Number).filter(v => Number.isFinite(v) && v > 0).slice(0, 50).map(Math.round);
              return { id: idMap.get(String(row?.id)) || publicId(row?.id), place: Number(row?.place) || null, laps: Number(row?.laps) || 0, totalMs: Number.isFinite(Number(row?.totalMs)) && row?.totalMs != null ? Math.round(Number(row.totalMs)) : null, co: row?.co === true, coAtMs: Number.isFinite(Number(row?.coAtMs)) && row?.coAtMs != null ? Math.round(Number(row.coAtMs)) : null, lapMs: laps };
            })
          };
        }
        if (Object.prototype.hasOwnProperty.call(group || {}, "ggpResultConfirmed")) cleanedGroup.ggpResultConfirmed = group.ggpResultConfirmed === true;
        if (Number.isSafeInteger(group?.confirmationOrder) && group.confirmationOrder > 0) cleanedGroup.confirmationOrder = group.confirmationOrder;
        if (Object.prototype.hasOwnProperty.call(group || {}, "tiedScore")) {
          const tiedScore = Number(group.tiedScore);
          cleanedGroup.tiedScore = Number.isFinite(tiedScore) ? tiedScore : 0;
        }
        return cleanedGroup;
      };
      const cleanStage = (stage, roundIndex, stageIndex) => {
        const includeMetrics = broadcast.mode === "stage" && Number(broadcast.roundIndex) === roundIndex && Number(broadcast.stageIndex) === stageIndex;
        const cleanedStage = {
          id: String(stage?.id || ""),
          qualifierIndex: Number.isFinite(Number(stage?.qualifierIndex)) ? Number(stage.qualifierIndex) : roundIndex + 1,
          stageIndex: Number.isFinite(Number(stage?.stageIndex)) ? Number(stage.stageIndex) : stageIndex + 1,
          name: String(stage?.name || ""),
          groups: (stage?.groups || []).map(group => cleanGroup(group, includeMetrics))
        };
        if (stage?.type) cleanedStage.type = String(stage.type);
        if (Array.isArray(stage?.resultEntryIds)) cleanedStage.resultEntryIds = stage.resultEntryIds.map(id => idMap.get(String(id))).filter(Boolean);
        if (Number.isSafeInteger(stage?.qualificationOrder) && stage.qualificationOrder > 0) cleanedStage.qualificationOrder = stage.qualificationOrder;
        if (stage?.meta) cleanedStage.meta = cleanStageMeta(stage.meta);
        if (Array.isArray(stage?.pointOptions)) {
          cleanedStage.pointOptions = stage.pointOptions.map(Number).filter(Number.isFinite);
        }
        if (stage?.pointFinalRule) cleanedStage.pointFinalRule = String(stage.pointFinalRule);
        if (Array.isArray(stage?.pointTreeRanking)) {
          cleanedStage.pointTreeRanking = stage.pointTreeRanking.map(cleanPointSummary);
        }
        if (Array.isArray(stage?.pointFinalSource)) {
          cleanedStage.pointFinalSource = stage.pointFinalSource.map(cleanPointSummary);
        }
        if (Object.prototype.hasOwnProperty.call(stage || {}, "pointTreeStep")) {
          const pointTreeStep = Number(stage.pointTreeStep);
          cleanedStage.pointTreeStep = Number.isFinite(pointTreeStep) ? pointTreeStep : 0;
        }
        if (Object.prototype.hasOwnProperty.call(stage || {}, "revivalBaseStageIndex")) {
          const revivalBaseStageIndex = Number(stage.revivalBaseStageIndex);
          cleanedStage.revivalBaseStageIndex = Number.isFinite(revivalBaseStageIndex) ? revivalBaseStageIndex : 0;
        }
        if (stage?.revivalBaseStageName) cleanedStage.revivalBaseStageName = String(stage.revivalBaseStageName);
        if (Object.prototype.hasOwnProperty.call(stage || {}, "mergedFromRevival")) {
          cleanedStage.mergedFromRevival = Boolean(stage.mergedFromRevival);
        }
        return cleanedStage;
      };
      const cleanRound = (round, roundIndex) => {
        const cleanFinalists = (round.crowFinalists || []).map(cleanPlayer);
        return { id: round.id, index: round.index, title: round.title, stagePlan: round.stagePlan || [], stages: (round.stages || []).map((stage, stageIndex) => cleanStage(stage, roundIndex, stageIndex)), finalist: round.finalist ? cleanPlayer(round.finalist) : null, noFinalist: Boolean(round.noFinalist), finalistStatus: round.finalistStatus || "", noFinalistReason: round.noFinalistReason || "", crowFinalists: cleanFinalists, ggpFinalists: (round.ggpFinalists || []).map(cleanPlayer) };
      };
      const publicTournament = {
        name: sourceState.tournament?.name || "",
        venue: sourceState.tournament?.venue || sourceState.tournament?.venueName || "",
        venueId: sourceState.tournament?.venueId || "",
        raceClass: normalizeRaceClassName(sourceState.tournament?.raceClass || "오픈"),
        status: sourceState.tournament?.status || "draft",
        startedAtISO: sourceState.tournament?.startedAtISO || "",
        startedAtDisplay: sourceState.tournament?.startedAtDisplay || "",
        endedAtISO: sourceState.tournament?.endedAtISO || "",
        endedAtDisplay: sourceState.tournament?.endedAtDisplay || "",
        activeRegistryGeneration: String(sourceState.tournament?.activeRegistryGeneration || ""),
        liveWriteFenceV278: String(sourceState.tournament?.liveWriteFenceV278 || ""),
        liveWriteFenceSequenceV278: Math.max(0, Number(sourceState.tournament?.liveWriteFenceSequenceV278 || 0) || 0),
        remoteWriteProtocolV279: RTDB_WRITE_PROTOCOL_V279
      };
      let cleanFinalRace = null;
      if (sourceState.finalRace) {
        const includeFinalMetrics = broadcast.mode === "final";
        cleanFinalRace = {
          id: String(sourceState.finalRace.id || ""),
          name: String(sourceState.finalRace.name || ""),
          type: String(sourceState.finalRace.type || ""),
          groupSize: Number.isFinite(Number(sourceState.finalRace.groupSize)) ? Number(sourceState.finalRace.groupSize) : 0
        };
        if (Array.isArray(sourceState.finalRace.groups)) {
          cleanFinalRace.groups = sourceState.finalRace.groups.map(group => cleanGroup(group, includeFinalMetrics));
        }
        if (Array.isArray(sourceState.finalRace.semiGroups)) cleanFinalRace.semiGroups = sourceState.finalRace.semiGroups.map(group => cleanGroup(group));
        if (sourceState.finalRace.group) {
          cleanFinalRace.group = cleanGroup(sourceState.finalRace.group, includeFinalMetrics);
        }
      }
      return { remoteWriteProtocolV279: RTDB_WRITE_PROTOCOL_V279, settings: sourceState.settings ? { laneCount: sourceState.settings.laneCount, matchMode: sourceState.settings.matchMode } : {}, tournament: publicTournament, activeRoundIndex: sourceState.activeRoundIndex || 0, broadcast, qualifierRounds: (sourceState.qualifierRounds || []).map(cleanRound), finalRace: cleanFinalRace, ...publicEntryShowV363(sourceState), updatedAt: sourceState.updatedAt || firebaseServerNowV279() };
    }

    function sameResultPlayerIdV187(a, b) {
      return String(a || "") === String(b || "");
    }

    function getPointTieBreakStageResultV188(group, player) {
      const rankIndex = (group.advanceIds || []).findIndex(id => sameResultPlayerIdV187(id, player.id));
      return rankIndex >= 0 ? `순위결정 ${rankIndex + 1}위` : "순위대기";
    }

    function isRoundFinalResultStageV187(round, stage, stageIndex) {
      const stages = round?.stages || [];
      if (!stage || stageIndex !== stages.length - 1) return false;
      const name = String(stage.name || "");
      return isPointFinalDecisionStage(stage) || name === "라운드 결승" || name === "결승";
    }

    function getQualifierStageResultV187(round, stage, stageIndex, group, player) {
      if (player.isEmptyLane) return "빈 레인";
      if (stage.type === "points") return "포인트";
      if (stage.type === "pointTieBreak") return getPointTieBreakStageResultV188(group, player);
      const isAdvanced = (group.advanceIds || []).some(id => sameResultPlayerIdV187(id, player.id));
      const isFinalResultStage = isRoundFinalResultStageV187(round, stage, stageIndex);
      const crowRank = isFinalResultStage && isAdvanced
        ? (round.crowFinalists || []).find(item => sameResultPlayerIdV187(item.id, player.id))?.crowRank || ""
        : "";
      if (crowRank) return `9강 ${crowRank}위`;
      const ggpRank = isFinalResultStage && isAdvanced ? (round.ggpFinalists || []).find(item => sameResultPlayerIdV187(item.id, player.id))?.ggpRank : null;
      if (ggpRank) return `GGP ${ggpRank}위 · 최종준결진출`;
      const isFinalist = isFinalResultStage && isAdvanced && round.finalist && sameResultPlayerIdV187(round.finalist.id, player.id);
      if (isFinalist && isSingleRoundChampionModeV337()) return "최종우승";
      if (isFinalist) return "최종결승진출";
      return isAdvanced ? "진출" : "탈락";
    }

    function getStageResultRows() {
      const meta = getTournamentMeta();
      const rows = [];
      state.qualifierRounds.forEach(round => (round.stages || []).forEach((stage, stageIndex) => stage.groups.forEach(group => group.slots.forEach(player => {
        const score = stage.type === "points" && !player.isEmptyLane ? Number((group.points || {})[player.id] ?? 0) : "";
        const ident = resolvePlayerIdentity(player);
        const result = getQualifierStageResultV187(round, stage, stageIndex, group, player);
        rows.push({ ...meta, 경기장ID: currentVenueId(), 선수ID: ident.playerId, 선수번호: ident.no, 실명: ident.realName, 연락처: ident.contact, 차수: round.title, 단계: stage.name, 조: group.name, 레인: `${player.lane}LANE`, 선수명: player.name, 팀명: player.team || "", 점수: score, 결과: result, 비고: stage.type || "", 기록: player.isEmptyLane ? "" : timingRecordTextV312(group, player.id) });
      }))));
      const resultFinalGroups = [...(state.finalRace?.semiGroups || []), ...getFinalGroups()];
      if (state.finalRace) resultFinalGroups.forEach(group => group.slots.forEach(player => {
        const selected = (group.advanceIds || []).some(id => samePlayerIdV280(id, player.id));
        const ident = resolvePlayerIdentity(player);
        const savedSemi = (state.finalRace.semiGroups || []).includes(group);
        const isGgpSemi = state.finalRace.type === "ggpSemiFinal" || (savedSemi && state.finalRace.type === "ggpFinal");
        const isCrowSemi = state.finalRace.type === "crowSemi" || (savedSemi && state.finalRace.type === "crowFinal");
        const finalType = isGgpSemi ? "GGP최종준결" : isCrowSemi ? "9강준결" : "FINAL";
        rows.push({ ...meta, 경기장ID: currentVenueId(), 선수ID: ident.playerId, 선수번호: ident.no, 실명: ident.realName, 연락처: ident.contact, 차수: isGgpSemi ? "GGP 최종 준결승" : isCrowSemi ? "9강 최종 준결" : state.finalRace.name || "최종 결승", 단계: finalType, 조: group.name, 레인: `${player.lane}LANE`, 선수명: player.name, 팀명: player.team || "", 점수: "", 결과: player.isEmptyLane ? "빈 레인" : selected ? (isCrowSemi || isGgpSemi ? "결승진출" : "최종우승") : (!isCrowSemi && !isGgpSemi && getFinalPlaceV310(group, player.id)) || "결승참가", 비고: isGgpSemi ? "ggpSemiFinal" : isCrowSemi ? "crowSemi" : state.finalRace.type || "final", 기록: player.isEmptyLane ? "" : timingRecordTextV312(group, player.id) });
      }));
      return rows;
    }

/* boot deferred to v49 final call */



    /* v49 live lobby realtime + final stabilization overrides */
    let __liveLobbyRefsV49 = [];
    let __watchRefsV49 = [];
    let __publicLiveWatchToken = 0;
    let __publicLiveWatchFallbackTimer = null;
    let __publicLiveWatchPollTimerV268 = null;
    const PUBLIC_LIVE_WATCH_POLL_MS_V268 = 2500;

    function stopLiveLobbyRealtimeV49() {
      (__liveLobbyRefsV49 || []).forEach(item => {
        try { item.ref.off("value", item.cb); } catch (error) {}
      });
      __liveLobbyRefsV49 = [];
    }

    function stopPublicLiveWatchV49() {
      __publicLiveWatchToken += 1;
      if (__publicLiveWatchFallbackTimer) {
        clearTimeout(__publicLiveWatchFallbackTimer);
        __publicLiveWatchFallbackTimer = null;
      }
      if (__publicLiveWatchPollTimerV268) {
        clearInterval(__publicLiveWatchPollTimerV268);
        __publicLiveWatchPollTimerV268 = null;
      }
      (__watchRefsV49 || []).forEach(item => {
        try { item.ref.off("value", item.cb); } catch (error) {}
      });
      __watchRefsV49 = [];
    }

    function mergeVenueArraysV49(...arrays) {
      const map = new Map();
      arrays.flat().forEach(item => {
        if (!item) return;
        const name = String(item.venueName || item.name || item.displayName || item.venueId || "").trim();
        const id = String(item.venueId || item.id || normalizeKey(name) || "").trim();
        if (!name && !id) return;
        if (id === "all" || name === "전체") return;
        const key = normalizeKey(name || id);
        const current = map.get(key) || { venueId: id || key, venueName: name || id, updatedAt: item.updatedAt || "" };
        current.venueId = current.venueId || id || key;
        current.venueName = name || current.venueName || id;
        current.updatedAt = item.updatedAt || current.updatedAt || "";
        map.set(key, current);
      });
      return Array.from(map.values()).sort((a,b)=>String(a.venueName).localeCompare(String(b.venueName), "ko"));
    }

    function buildLobbySlots(venues = [], tournaments = [], records = []) {
      const venueMap = new Map();
      const venueKey = item => normalizeKey(item?.venueName || item?.venueId || "");

      // 상용화 기준: LIVE 로비는 승인된 경기장 계정/publicVenueDirectory 기준만 노출한다.
      // 관리자 계정 또는 기록에서 파생된 임시 경기장은 로비 카드로 만들지 않는다.
      mergeVenueArraysV49(venues || []).forEach(venue => {
        const venueName = String(venue?.venueName || "").trim();
        if (!venueName) return;
        const key = venueKey(venue);
        if (!key || key === "all" || venueName === "전체" || venue?.role === "admin") return;
        venueMap.set(key, {
          venueId: venue.venueId || key,
          venueName,
          approved: true,
          source: venue.source || "public-directory"
        });
      });

      // v370: with no approved venue listed (or none readable), still show running tournaments so TV can open them.
      if (!venueMap.size) {
        tournaments.forEach(item => {
          const key = venueKey(item);
          const venueName = String(item?.venueName || item?.venueId || "").trim();
          if (!key || key === "all" || !venueName || venueMap.has(key) || effectiveLiveStatus(item) !== "running") return;
          venueMap.set(key, { venueId: item.venueId || key, venueName, approved: true, source: "running-live" });
        });
      }

      const liveByVenue = new Map();
      tournaments.forEach(item => {
        const key = venueKey(item);
        if (!key || !venueMap.has(key)) return;
        const current = liveByVenue.get(key);
        if (!current || toTimeValue(item.updatedAt) > toTimeValue(current.updatedAt)) liveByVenue.set(key, item);
      });

      const latestRecordByVenue = new Map();
      records.forEach(record => {
        const key = venueKey(record);
        if (!key || !venueMap.has(key)) return;
        const current = latestRecordByVenue.get(key);
        if (!current || normalizeRecentTime(record) > normalizeRecentTime(current)) latestRecordByVenue.set(key, record);
      });

      const cards = Array.from(venueMap.entries()).map(([key, venue]) => {
        const liveItem = liveByVenue.get(key);
        const recentRecord = latestRecordByVenue.get(key);
        const status = liveItem ? effectiveLiveStatus(liveItem) : "waiting";
        const recentAt = recentRecord ? normalizeRecentTime(recentRecord) : 0;
        const updatedAt = liveItem ? toTimeValue(liveItem.updatedAt) : 0;
        const activityAt = Math.max(updatedAt || 0, recentAt || 0);
        return {
          id: liveItem?.id || "",
          venueId: venue.venueId,
          venueName: venue.venueName,
          tournamentName: liveItem?.tournamentName || "대기중",
          raceClass: normalizeRaceClassName(liveItem?.raceClass || recentRecord?.raceClass || ""),
          status,
          updatedAt,
          recentAt,
          activityAt,
          recentRecord,
          recentResult: recentRecord ? getRecordWinnerText(recentRecord) : "",
          recentTournamentName: recentRecord?.tournamentName || "",
          approved: venue.approved
        };
      });

      // 요청 기준: 최근 경기를 치른 순서. LIVE 여부보다 최근 활동/최근 결과 시간을 우선한다.
      cards.sort((a, b) => {
        return Number(b.activityAt || 0) - Number(a.activityAt || 0)
          || String(a.venueName).localeCompare(String(b.venueName), "ko");
      });

      const slots = cards.slice(0, LIVE_LOBBY_SLOT_COUNT);
      while (slots.length < LIVE_LOBBY_SLOT_COUNT) {
        slots.push({
          empty: true,
          venueId: `empty-${slots.length + 1}`,
          venueName: `빈 슬롯 ${slots.length + 1}`,
          tournamentName: "경기장 계정 승인 시 자동 표시",
          raceClass: "",
          status: "empty",
          updatedAt: 0,
          recentAt: 0,
          activityAt: 0
        });
      }
      return slots;
    }    
    function openLiveViewerV88(view, id) {
      const safeView = view === "tv-live" ? "tv-live" : "mobile-live";
      const safeId = encodeURIComponent(id || "");
      const url = `${location.origin}${location.pathname}#view=${safeView}&t=${safeId}`;
      openDetachedWindowV87(url, `mini4wd_${safeView}`);
    }

    function openLiveViewerV89(view, id) {
      return openLiveViewerV88(view, id);
    }

    function findLatestPublicLiveEntryV267(raw = {}) {
      return Object.entries(raw || {})
        .map(([id, item]) => ({
          id,
          item,
          status: item?.state?.tournament?.status || item?.status || "",
          live: item?.live !== false,
          protocolVersion: Number(item?.protocolVersion || item?.state?.remoteWriteProtocolV279 || 0),
          updatedAt: Number(item?.updatedAt || item?.state?.updatedAt || 0)
        }))
        .filter(entry => (
          entry.id
          && entry.live
          && entry.status === "running"
          && entry.protocolVersion >= RTDB_WRITE_PROTOCOL_V279
          && entry.updatedAt > 0
          && firebaseServerNowV279() - entry.updatedAt <= LIVE_STALE_MS
        ))
        .sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
    }

    // v301 broadcast overlay: transparent lower-third for OBS browser sources.
    // Read-only public viewer. Follows the venue's newest running LIVE so one URL keeps working across tournaments.
    let broadcastOverlayRefV301 = null;
    let broadcastOverlayHandlerV301 = null;
    let broadcastOverlayLastIdV301 = "";
    const BROADCAST_OVERLAY_STYLE_V301 = `
      html.overlay-v301, html.overlay-v301 body { background: transparent !important; background-image: none !important; margin: 0; overflow: hidden; }
      html.overlay-v301 #app { background: transparent !important; padding: 0 !important; margin: 0 !important; min-height: 0 !important; }
      .ovl-v301 { position: fixed; left: 0; right: 0; display: flex; justify-content: center; padding: 0 24px; font-family: "Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", Arial, sans-serif; }
      .ovl-v301.pos-bottom { bottom: 28px; }
      .ovl-v301.pos-top { top: 28px; }
      .ovl-v301-card { display: flex; align-items: stretch; flex: none; width: max-content; border-radius: 14px; overflow: hidden; background: rgba(14, 16, 22, .88); box-shadow: 0 8px 28px rgba(0,0,0,.45); color: #fff; transform: scale(var(--ovl-scale, 1)); transform-origin: center bottom; }
      .ovl-v301.pos-top .ovl-v301-card { transform-origin: center top; }
      .ovl-v301-head { display: flex; flex-direction: column; justify-content: center; gap: 4px; padding: 14px 20px; background: #4d7fd8; min-width: 150px; }
      .ovl-v301-head small { font-size: 15px; font-weight: 700; opacity: .9; white-space: nowrap; }
      .ovl-v301-head strong { font-size: 30px; font-weight: 900; line-height: 1.05; white-space: nowrap; }
      .ovl-v301-lanes { display: flex; }
      .ovl-v301-lane { flex: none; display: flex; align-items: center; gap: 12px; padding: 12px 22px; border-left: 1px solid rgba(255,255,255,.12); min-width: 170px; }
      .ovl-v301-no { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 10px; font-size: 26px; font-weight: 900; color: #111; background: #eee9df; flex: none; }
      .ovl-v301-lane[data-lane="1"] .ovl-v301-no { background: #ff6b6b; }
      .ovl-v301-lane[data-lane="2"] .ovl-v301-no { background: #ffd43b; }
      .ovl-v301-lane[data-lane="3"] .ovl-v301-no { background: #4dabf7; }
      .ovl-v301-lane[data-lane="4"] .ovl-v301-no { background: #69db7c; }
      .ovl-v301-lane[data-lane="5"] .ovl-v301-no { background: #da77f2; }
      .ovl-v301-name { display: flex; flex-direction: column; min-width: 0; }
      .ovl-v301-name strong { font-size: 30px; font-weight: 900; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 320px; }
      .ovl-v301-name span { font-size: 16px; font-weight: 600; opacity: .75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 320px; }
      .ovl-v301-lane.is-empty { opacity: .45; }
      .ovl-v301-lane.is-advanced .ovl-v301-name strong::after { content: " ✓"; color: #69db7c; }
      .ovl-v301-wait { padding: 16px 24px; font-size: 22px; font-weight: 800; }
      .ovl-v307-head { background: #f0b429; color: #111; }
      .ovl-v307-card .ovl-v301-lane { opacity: .6; }
      .ovl-v307-card .ovl-v301-lane.ovl-v307-winner { opacity: 1; background: rgba(240,180,41,.18); }
      .ovl-v307-win, .ovl-v307-pt { font-style: normal; font-size: 22px; font-weight: 900; padding: 4px 10px; border-radius: 8px; background: #f0b429; color: #111; white-space: nowrap; }
      .ovl-v307-pt { background: #eee9df; }
      .ovl-v307-card .ovl-v307-winner .ovl-v307-pt { background: #f0b429; }
    `;

    function getBroadcastOverlayOptionsV301() {
      const params = getHashParams();
      const scale = Number(params.get("scale"));
      // normalizeKey("") returns "default", so only normalize values that were actually given.
      const keyOrEmpty = value => String(value || "").trim() ? normalizeKey(value) : "";
      return {
        venueId: keyOrEmpty(params.get("venue")),
        tournamentId: keyOrEmpty(params.get("t") || params.get("tournamentId")),
        // The race look is the default; &style=basic asks for the plain lower-third bar.
        position: ["top", "bottom"].includes(params.get("pos")) ? params.get("pos") : (params.get("style") === "basic" ? "bottom" : "top"),
        scale: Number.isFinite(scale) && scale >= 0.3 && scale <= 3 ? scale : 1,
        showTitle: params.get("title") !== "0",
        showTeam: params.get("team") !== "0",
        // v374: the F1-style event bar is on by default (tournament name); &banner=문구 shows that text, &banner=0 hides it.
        banner: (() => { const raw = String(params.get("banner") || "").trim(); return raw === "0" ? "" : raw || "1"; })(),
        style: params.get("style") === "basic" ? "basic" : "race",
        board: params.get("board") === "1",
        // Seconds to show a finished group's result card before moving on; result=0 turns it off.
        resultSeconds: (() => { const raw = params.get("result"); if (raw == null || raw === "") return 10; const v = Number(raw); return Number.isFinite(v) && v >= 0 && v <= 120 ? v : 10; })(),
        // v377: seconds the winner's name stays big in the middle of the screen when a heat ends; &winner=0 turns it off.
        // v380: where the event bar sits (center is the default when the tower is on top).
        barSide: ["left", "right", "center"].includes(params.get("bar")) ? params.get("bar") : "",
        winnerSeconds: (() => { const raw = params.get("winner"); if (raw == null || raw === "") return 4; const v = Number(raw); return Number.isFinite(v) && v >= 0 && v <= 30 ? v : 4; })()
      };
    }

    function getBroadcastOverlayGroupV301(payload) {
      const target = payload ? getBroadcastTarget(payload) : null;
      if (!target || !(target.groups || []).length) return null;
      const groups = target.groups;
      let index = 0;
      if (!(target.isFinal && groups.length === 1)) {
        const savedPage = tvPage;
        const windowInfo = getTvWindowGroups(target);
        tvPage = savedPage;
        index = Math.max(0, Math.min(groups.length - 1, Number(windowInfo.currentIndex) || 0));
      }
      const group = groups[index];
      const laneCount = Number(target.laneCount || payload.settings?.laneCount || 3) || 3;
      return { target, group, laneCount };
    }

    // v307 result card: when a group finishes, show its winners and heat points for a few seconds.
    let overlayResultSeenV307 = null;
    let overlayResultShowV307 = null;
    let overlayResultTimerV307 = null;
    let overlayLastPayloadV307 = null;
    let overlayWinnerTimerV377 = null;

    // v377: when a heat ends, its winner's name pops up big in the middle of the screen for a few seconds.
    function overlayWinnerSplashV377(show) {
      if (!show || !(show.winnerUntil > Date.now())) return "";
      const { target, group } = show;
      const isPoints = target.stageType === "points";
      const laneCount = Number(target.laneCount || 3) || 3;
      const { rows } = raceHeatRowsV317(group, laneCount, isPoints);
      let winners = rows.filter(row => row.won);
      if (!winners.length && isPoints) {
        const top = Math.max(...rows.map(row => row.score ?? -Infinity));
        winners = Number.isFinite(top) ? rows.filter(row => row.score === top) : [];
      }
      if (!winners.length) return "";
      ensureWinnerSplashStyleV377();
      const isFinalBoard = target.isFinal && (target.groups || []).length === 1;
      const stageLabel = target.isFinal ? (target.title || "결승") : (target.stageName || target.stage?.name || "");
      const head = isFinalBoard ? "CHAMPION" : winners.length > 1 ? "QUALIFIED" : "WINNER";
      const where = [stageLabel, isFinalBoard ? "" : group.name || ""].filter(Boolean).join(" · ");
      const names = winners.slice(0, 3).map(row => `<div class="ovl-win-name"><b>${escapeHtml(row.player.name || "")}</b>${row.player.team ? `<small>${escapeHtml(row.player.team)}</small>` : ""}${isPoints && row.score != null ? `<em>${escapeHtml(row.score)}P</em>` : ""}</div>`).join("");
      // Re-renders during the splash keep the entrance animation's progress instead of replaying it.
      const elapsed = Math.max(0, (Date.now() - (Number(show.winnerAt) || Date.now())) / 1000);
      return `<div class="ovl-win${isFinalBoard ? " is-champ" : ""}${winners.length > 1 ? " is-multi" : ""}" style="--win-t:${elapsed.toFixed(2)}s"><div class="ovl-win-card"><div class="ovl-win-head"><span>${escapeHtml(head)}</span>${where ? `<small>${escapeHtml(where)}</small>` : ""}</div><div class="ovl-win-names">${names}</div><div class="ovl-win-flag"></div></div></div>`;
    }

    function ensureWinnerSplashStyleV377() {
      if (document.getElementById("winner-style-v377")) return;
      const style = document.createElement("style");
      style.id = "winner-style-v377";
      style.textContent = `
      .ovl-win { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 5; font-family: "Titillium Web", "Noto Sans KR", "Pretendard", Arial, sans-serif; }
      .ovl-win-card { position: relative; min-width: min(760px, 86vw); max-width: 92vw; padding: 0 0 18px; background: linear-gradient(180deg, rgba(16,16,20,.96), rgba(28,28,36,.94)); color: #fff; clip-path: polygon(28px 0, 100% 0, calc(100% - 28px) 100%, 0 100%); box-shadow: 0 24px 60px rgba(0,0,0,.6); animation: winInV377 .55s calc(0s - var(--win-t, 0s)) cubic-bezier(.2,.9,.25,1.2) both; text-align: center; }
      .ovl-win-head { display: flex; align-items: baseline; justify-content: center; gap: 14px; padding: 12px 40px; background: linear-gradient(90deg, #c80500, #ff1a12 50%, #c80500); }
      .ovl-win-head span { font-size: 30px; font-weight: 900; font-style: italic; letter-spacing: .14em; }
      .ovl-win-head small { font-size: 20px; font-weight: 800; opacity: .9; white-space: nowrap; }
      .ovl-win.is-champ .ovl-win-head { background: linear-gradient(90deg, #b8860b, #ffd24a 50%, #b8860b); color: #1b1300; }
      .ovl-win-names { display: flex; flex-direction: column; gap: 6px; padding: 18px 96px 6px; }
      .ovl-win-name { display: flex; align-items: baseline; justify-content: center; gap: 16px; }
      .ovl-win-name b { font-size: clamp(40px, 6.2vw, 96px); line-height: 1.05; font-weight: 900; font-style: italic; letter-spacing: .01em; color: #fff; text-shadow: 0 0 24px rgba(255,210,74,.45); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 78vw; animation: winNameV377 .7s calc(.15s - var(--win-t, 0s)) cubic-bezier(.2,.9,.25,1) both; }
      .ovl-win.is-multi .ovl-win-name b { font-size: clamp(30px, 4vw, 60px); }
      .ovl-win-name small { font-size: clamp(16px, 1.6vw, 26px); font-weight: 800; color: #c4c4cf; white-space: nowrap; }
      .ovl-win-name em { font-style: normal; font-size: clamp(16px, 1.6vw, 26px); font-weight: 900; padding: 2px 10px; border-radius: 4px; background: #f5b82e; color: #1b1b1b; }
      .ovl-win-flag { position: absolute; left: 0; right: 0; bottom: 0; height: 12px; background: repeating-conic-gradient(#f4f4f4 0 25%, #111 0 50%) 0 0 / 12px 12px; }
      @keyframes winInV377 { from { opacity: 0; transform: scale(.6) skewX(-8deg); } to { opacity: 1; transform: none; } }
      @keyframes winNameV377 { from { opacity: 0; transform: translateX(-60px); letter-spacing: .3em; } to { opacity: 1; transform: none; } }`;
      document.head.appendChild(style);
    }

    function overlayGroupFinishedV307(group, target) {
      const active = (group?.slots || []).filter(slot => slot && !slot.isEmptyLane);
      if (!active.length) return false;
      if (target?.stageType === "points") {
        const points = group.points || {};
        return active.every(slot => points[slot.id] !== "" && points[slot.id] != null && Number.isFinite(Number(points[slot.id])));
      }
      return (group.advanceIds || []).length > 0;
    }

    function overlayResultKeyV307(target, group) {
      return `${target?.title || ""}|${group?.id || group?.name || ""}`;
    }

    function updateOverlayResultV307(payload, options) {
      const target = payload ? getBroadcastTarget(payload) : null;
      const finished = (target?.groups || []).filter(group => overlayGroupFinishedV307(group, target));
      const keys = finished.map(group => overlayResultKeyV307(target, group));
      if (overlayResultSeenV307 === null) {
        // First data after opening: don't replay results that were already final.
        overlayResultSeenV307 = new Set(keys);
        return;
      }
      const fresh = finished.filter(group => !overlayResultSeenV307.has(overlayResultKeyV307(target, group)));
      keys.forEach(key => overlayResultSeenV307.add(key));
      if (!fresh.length || !options.resultSeconds) return;
      overlayResultShowV307 = { target, group: fresh[fresh.length - 1], until: Date.now() + options.resultSeconds * 1000, winnerAt: Date.now(), winnerUntil: Date.now() + Math.min(options.winnerSeconds, options.resultSeconds) * 1000 };
      clearTimeout(overlayResultTimerV307);
      clearTimeout(overlayWinnerTimerV377);
      if (options.winnerSeconds > 0 && options.winnerSeconds < options.resultSeconds) {
        overlayWinnerTimerV377 = setTimeout(() => renderBroadcastOverlayV301(overlayLastPayloadV307), options.winnerSeconds * 1000 + 50);
      }
      overlayResultTimerV307 = setTimeout(() => {
        overlayResultShowV307 = null;
        renderBroadcastOverlayV301(overlayLastPayloadV307);
      }, options.resultSeconds * 1000 + 50);
    }

    function renderOverlayResultCardV307(show, options) {
      const { target, group } = show;
      const isPoints = target.stageType === "points";
      const points = group.points || {};
      const advanced = new Set((group.advanceIds || []).map(String));
      const isFinalBoard = target.isFinal && (target.groups || []).length === 1;
      const players = (group.slots || []).filter(slot => slot && !slot.isEmptyLane).map(player => ({
        player,
        won: advanced.has(String(player.id)),
        score: isPoints ? Number(points[player.id]) : null
      }));
      if (isPoints) {
        // A points heat has no advancers; the top scorer of the heat is the winner.
        const top = Math.max(...players.map(item => Number.isFinite(item.score) ? item.score : -Infinity));
        players.forEach(item => { item.won = Number.isFinite(top) && item.score === top; });
      }
      players.sort((a, b) => (b.won - a.won) || ((b.score ?? 0) - (a.score ?? 0)) || (Number(a.player.lane) - Number(b.player.lane)));
      const winLabel = isFinalBoard ? "우승" : "진출";
      const cells = players.map(({ player, won, score }) => {
        const sub = options.showTeam ? String(player.team || "").trim() : "";
        const badge = isPoints ? `<em class="ovl-v307-pt">${escapeHtml(Number.isFinite(score) ? score : 0)}P</em>` : won ? `<em class="ovl-v307-win">${winLabel}</em>` : "";
        return `<div class="ovl-v301-lane${won ? " ovl-v307-winner" : ""}" data-lane="${escapeAttr(player.lane)}"><span class="ovl-v301-no">${escapeHtml(player.lane)}</span><div class="ovl-v301-name"><strong>${escapeHtml(player.name || "")}</strong>${sub ? `<span>${escapeHtml(sub)}</span>` : ""}</div>${badge}</div>`;
      }).join("");
      const stageLabel = target.isFinal ? (target.title || "결승") : (target.stageName || target.stage?.name || "");
      const head = `<div class="ovl-v301-head ovl-v307-head"><small>${escapeHtml(stageLabel)}</small><strong>${escapeHtml(isFinalBoard ? "FINAL 결과" : `${group.name || ""} 결과`)}</strong></div>`;
      return `<div class="ovl-v301 pos-${options.position}" style="--ovl-scale:${options.scale}"><div class="ovl-v301-card ovl-v307-card">${head}<div class="ovl-v301-lanes">${cells}</div></div></div>`;
    }

    // v317 race theme: a motorsport TV-style timing tower for the broadcast overlay (#view=overlay&style=race).
    // Shows positions, total time, gaps, course-outs and the fastest lap (purple) from the lane sensor results.
    // &board=1 shows the whole bracket of the stage with each heat's winner and the stage's fastest lap.
    const RACE_STYLE_V317 = `
      .ovl-rc { position: fixed; left: var(--ovl-edge-v376); --ovl-edge-v376: clamp(16px, 2.8vw, 54px); right: auto; display: block; padding: 0; font-family: "Titillium Web", "Noto Sans KR", "Pretendard", "Arial Narrow", Arial, sans-serif; }
      .ovl-rc.pos-bottom { bottom: var(--ovl-edge-v376); } .ovl-rc.pos-top { top: var(--ovl-edge-v376); }
      .ovl-rc .ovl-rc-card { display: block; width: max-content; min-width: 360px; background: rgba(12,12,16,.92); color: #fff; border-radius: 0 0 6px 6px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,.5); transform: scale(var(--ovl-scale, 1)); transform-origin: left bottom; }
      .ovl-rc.pos-top .ovl-rc-card { transform-origin: left top; }
      .ovl-rc-top { position: relative; display: flex; align-items: center; gap: 10px; padding: 8px 14px 8px 12px; background: linear-gradient(90deg, #e10600, #b30500); }
      .ovl-rc-top::after { content: ""; position: absolute; right: 0; top: 0; bottom: 0; width: 46px; background: repeating-linear-gradient(135deg, rgba(255,255,255,.18) 0 6px, transparent 6px 12px); }
      .ovl-rc-top b { font-size: 22px; font-weight: 900; letter-spacing: .02em; font-style: italic; text-transform: uppercase; white-space: nowrap; }
      .ovl-rc-top small { font-size: 16px; font-weight: 700; opacity: .85; white-space: nowrap; }
      .ovl-rc-sub { display: flex; justify-content: space-between; gap: 16px; padding: 6px 14px; background: #1d1d24; font-size: 16px; font-weight: 700; letter-spacing: .06em; color: #c9c9d3; text-transform: uppercase; }
      .ovl-rc-row { position: relative; display: grid; grid-template-columns: 38px 6px 1fr auto; align-items: center; gap: 10px; padding: 7px 14px 7px 10px; border-top: 1px solid rgba(255,255,255,.07); }
      .ovl-rc-row:nth-child(even) { background: rgba(255,255,255,.03); }
      .ovl-rc-pos { font-size: 22px; font-weight: 900; font-style: italic; text-align: center; color: #fff; }
      .ovl-rc-row.p1 .ovl-rc-pos { color: #111; background: #fff; border-radius: 3px; }
      .ovl-rc-bar { width: 6px; height: 28px; border-radius: 2px; background: #888; }
      .ovl-rc-row[data-lane="1"] .ovl-rc-bar { background: #ff3b3b; } .ovl-rc-row[data-lane="2"] .ovl-rc-bar { background: #ffd400; }
      .ovl-rc-row[data-lane="3"] .ovl-rc-bar { background: #2f8cff; } .ovl-rc-row[data-lane="4"] .ovl-rc-bar { background: #26d07c; } .ovl-rc-row[data-lane="5"] .ovl-rc-bar { background: #c86bff; }
      .ovl-rc-name { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
      .ovl-rc-name strong { font-size: 22px; font-weight: 900; white-space: nowrap; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
      .ovl-rc-name span { font-size: 16px; font-weight: 700; color: #c4c4cf; white-space: nowrap; max-width: 110px; overflow: hidden; text-overflow: ellipsis; }
      .ovl-rc-val { display: flex; align-items: center; gap: 6px; justify-content: flex-end; font-size: 19px; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .ovl-rc-val em { font-style: normal; font-size: 15px; font-weight: 800; color: #c4c4cf; }
      .ovl-rc-out { padding: 1px 8px; border-radius: 3px; background: #e10600; color: #fff; font-size: 15px; font-weight: 900; font-style: italic; letter-spacing: .06em; }
      /* v379: a car that left the course reads DNF like F1, and its row steps back so finishers stand out. */
      .ovl-rc-row.is-dnf .ovl-rc-pos, .ovl-rc-row.is-dnf .ovl-rc-name strong { color: #8d8d99; }
      .ovl-rc-row.is-dnf .ovl-rc-bar { opacity: .45; }
      .ovl-rc-adv { padding: 1px 7px; border-radius: 3px; background: #0f9d58; color: #fff; font-size: 13px; font-weight: 900; }
      .ovl-rc-fl { display: inline-flex; align-items: center; gap: 5px; padding: 1px 7px; border-radius: 3px; background: #8f2bd6; color: #fff; font-size: 14px; font-weight: 900; }
      .ovl-rc-fl::before { content: "⏱"; font-size: 12px; }
      .ovl-ev { --ovl-edge-v376: clamp(16px, 2.8vw, 54px); position: fixed; bottom: var(--ovl-edge-v376); display: flex; align-items: stretch; height: 62px; max-width: calc((100vw - 2 * var(--ovl-edge-v376)) / var(--ev-scale, 1)); scale: var(--ev-scale, 1); transform-origin: left bottom; filter: drop-shadow(0 10px 22px rgba(0,0,0,.55)); font-family: "Titillium Web", "Noto Sans KR", "Pretendard", Arial, sans-serif; animation: evInV373 .5s cubic-bezier(.2,.8,.2,1) both; }
      .ovl-ev.side-left { left: var(--ovl-edge-v376); } .ovl-ev.side-right { right: var(--ovl-edge-v376); transform-origin: right bottom; }
      .ovl-ev.side-center { left: 50%; translate: -50% 0; transform-origin: center bottom; }
      .ovl-ev-tag { display: flex; align-items: center; gap: 8px; padding: 0 22px 0 16px; background: linear-gradient(180deg, #ff1a12, #c80500); color: #fff; font-size: 20px; font-weight: 900; font-style: italic; letter-spacing: .08em; clip-path: polygon(0 0, 100% 0, calc(100% - 16px) 100%, 0 100%); }
      .ovl-ev-tag i { width: 9px; height: 9px; border-radius: 50%; background: #fff; animation: rcBlinkV318 1s steps(2) infinite; }
      .ovl-ev-main { display: flex; flex-direction: column; justify-content: center; min-width: 0; margin-left: -12px; padding: 0 40px 0 30px; background: linear-gradient(90deg, rgba(16,16,20,.96), rgba(30,30,38,.94)); color: #fff; clip-path: polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%); box-shadow: inset 0 -3px 0 #e10600; }
      .ovl-ev-main b { font-size: 27px; font-weight: 900; font-style: italic; letter-spacing: .01em; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ovl-ev-main small { margin-top: 2px; font-size: 16px; font-weight: 800; letter-spacing: .08em; color: #c9c9d3; text-transform: uppercase; white-space: nowrap; }
      .ovl-ev-flag { width: 46px; margin-left: -14px; background: repeating-conic-gradient(#f4f4f4 0 25%, #111 0 50%) 0 0 / 14px 14px; clip-path: polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%); }
      @keyframes evInV373 { from { opacity: 0; transform: translateX(-40px); } to { opacity: 1; transform: none; } }
      .ovl-rc-total { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 3px; background: #f5b82e; color: #1b1b1b; font-size: 14px; font-weight: 900; white-space: nowrap; }
      .ovl-rc-live { display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: #ff2d2d; animation: rcBlinkV318 1s steps(2) infinite; vertical-align: 1px; }
      @keyframes rcBlinkV318 { 50% { opacity: .2; } }
      .ovl-rc-foot { display: flex; align-items: center; gap: 10px; padding: 7px 14px; background: linear-gradient(90deg, #6a1fb0, #8f2bd6); font-size: 15px; font-weight: 800; white-space: nowrap; }
      .ovl-rc-foot b { font-size: 12px; letter-spacing: .14em; opacity: .9; }
      .ovl-rc-foot span { font-variant-numeric: tabular-nums; }
      .ovl-rc-board { display: grid; grid-template-columns: repeat(var(--rc-cols, 3), minmax(190px, auto)); gap: 0; background: rgba(12,12,16,.96); }
      .ovl-rc-heat { background: rgba(12,12,16,.96); padding: 6px 10px 8px; border-right: 1px solid rgba(255,255,255,.08); border-bottom: 1px solid rgba(255,255,255,.08); }
      .ovl-rc-heat.is-now { box-shadow: inset 3px 0 0 #e10600; background: rgba(40,12,14,.96); }
      .ovl-rc-heat h4 { margin: 0 0 3px !important; font-size: 13px !important; letter-spacing: .14em; color: #ff5a52 !important; font-style: italic; text-transform: uppercase; }
      .ovl-rc-heat p { display: flex; align-items: center; gap: 7px; margin: 2px 0 !important; font-size: 16px; font-weight: 800; color: #e7e7ee; white-space: nowrap; }
      .ovl-rc-heat p i { width: 4px; height: 16px; border-radius: 1px; background: #777; flex: none; }
      .ovl-rc-heat p[data-lane="1"] i { background: #ff3b3b; } .ovl-rc-heat p[data-lane="2"] i { background: #ffd400; } .ovl-rc-heat p[data-lane="3"] i { background: #2f8cff; } .ovl-rc-heat p[data-lane="4"] i { background: #26d07c; } .ovl-rc-heat p[data-lane="5"] i { background: #c86bff; }
      .ovl-rc-heat p.is-win { color: #fff; }
      .ovl-rc-heat p.is-win::after { content: "WIN"; margin-left: auto; padding: 0 5px; border-radius: 2px; background: #0f9d58; font-size: 11px; font-weight: 900; }
      .ovl-rc-heat p small { margin-left: auto; font-size: 13px; color: #b9b9c6; font-variant-numeric: tabular-nums; }
      .ovl-rc-heat p.is-win small { margin-left: 6px; }
      .ovl-rc-heat p .ovl-rc-fl { font-size: 12px; padding: 0 5px; }
      .ovl-rc-card.is-enter .ovl-rc-top { animation: rcWipeV317 .45s cubic-bezier(.2,.8,.2,1) both; }
      .ovl-rc-card.is-enter .ovl-rc-sub { animation: rcWipeV317 .45s .1s cubic-bezier(.2,.8,.2,1) both; }
      .ovl-rc-card.is-enter .ovl-rc-row, .ovl-rc-card.is-enter .ovl-rc-heat { animation: rcSlideV317 .4s cubic-bezier(.2,.8,.2,1) both; }
      .ovl-rc-card.is-enter .ovl-rc-row:nth-child(1), .ovl-rc-card.is-enter .ovl-rc-heat:nth-child(1) { animation-delay: .25s; }
      .ovl-rc-card.is-enter .ovl-rc-row:nth-child(2), .ovl-rc-card.is-enter .ovl-rc-heat:nth-child(2) { animation-delay: .33s; }
      .ovl-rc-card.is-enter .ovl-rc-row:nth-child(3), .ovl-rc-card.is-enter .ovl-rc-heat:nth-child(3) { animation-delay: .41s; }
      .ovl-rc-card.is-enter .ovl-rc-row:nth-child(4), .ovl-rc-card.is-enter .ovl-rc-heat:nth-child(4) { animation-delay: .49s; }
      .ovl-rc-card.is-enter .ovl-rc-row:nth-child(5), .ovl-rc-card.is-enter .ovl-rc-heat:nth-child(5) { animation-delay: .57s; }
      .ovl-rc-card.is-enter .ovl-rc-heat:nth-child(n+6) { animation-delay: .65s; }
      .ovl-rc-card.is-enter .ovl-rc-foot { animation: rcWipeV317 .5s .7s cubic-bezier(.2,.8,.2,1) both; }
      .ovl-rc-fl { animation: rcPulseV317 1.4s ease-in-out infinite; }
      @keyframes rcWipeV317 { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
      @keyframes rcSlideV317 { from { transform: translateX(-40px); opacity: 0; } to { transform: none; opacity: 1; } }
      @keyframes rcPulseV317 { 0%, 100% { box-shadow: 0 0 0 rgba(143,43,214,0); } 50% { box-shadow: 0 0 12px rgba(190,110,255,.9); } }
    `;
    let raceLastKeyV317 = "";

    function ensureRaceAssetsV317() {
      if (!document.getElementById("race-style-v317")) {
        const style = document.createElement("style");
        style.id = "race-style-v317";
        style.textContent = RACE_STYLE_V317;
        document.head.appendChild(style);
      }
      if (!document.getElementById("race-font-v317")) {
        const link = document.createElement("link");
        link.id = "race-font-v317";
        link.rel = "stylesheet";
        link.href = "https://fonts.googleapis.com/css2?family=Titillium+Web:ital,wght@0,700;0,900;1,900&family=Noto+Sans+KR:wght@700;900&display=swap";
        document.head.appendChild(link);
      }
    }

    function raceTimeV317(ms) {
      const value = Number(ms);
      if (!Number.isFinite(value) || value <= 0) return "";
      const total = value / 1000;
      const min = Math.floor(total / 60);
      const sec = total - min * 60;
      return min ? `${min}:${sec.toFixed(3).padStart(6, "0")}` : sec.toFixed(3);
    }

    // Rows of a heat in finishing order, with times from the lane sensor when the heat has them.
    function raceHeatRowsV317(group, laneCount, isPoints) {
      const timing = group?.timing && Array.isArray(group.timing.rows) ? group.timing : null;
      const byId = new Map((timing?.rows || []).map(row => [String(row.id), row]));
      const advanced = new Set((group?.advanceIds || []).map(String));
      const points = group?.points || {};
      const rows = tvLaneSlots(group, laneCount).filter(player => !player.isEmptyLane).map(player => {
        const t = byId.get(String(player.id)) || null;
        const best = t && Array.isArray(t.lapMs) && t.lapMs.length ? Math.min(...t.lapMs.map(Number).filter(v => v > 0)) : (Number(t?.best) || null);
        return { player, t, best: Number.isFinite(best) ? best : null, won: advanced.has(String(player.id)), score: isPoints && Number.isFinite(Number(points[player.id])) ? Number(points[player.id]) : null };
      });
      const hasTiming = rows.some(row => row.t);
      if (hasTiming) {
        rows.sort((a, b) => {
          const pa = Number(a.t?.place) || 0, pb = Number(b.t?.place) || 0;
          if (pa && pb) return pa - pb;
          if (pa !== pb) return pa ? -1 : 1;
          if (!!a.t?.co !== !!b.t?.co) return a.t?.co ? 1 : -1;
          return (Number(b.t?.laps) || 0) - (Number(a.t?.laps) || 0) || (Number(b.t?.coAtMs) || 0) - (Number(a.t?.coAtMs) || 0);
        });
      } else if (rows.some(row => row.won || row.score != null)) {
        rows.sort((a, b) => (b.won - a.won) || ((b.score ?? -1) - (a.score ?? -1)) || (Number(a.player.lane) - Number(b.player.lane)));
      }
      const fastest = rows.reduce((min, row) => row.best && (!min || row.best < min) ? row.best : min, null);
      return { rows, hasTiming, fastest, laps: Number(timing?.laps) || 0 };
    }

    function raceStageFastestV317(target, laneCount) {
      let best = null;
      (target.groups || []).forEach(group => {
        const { rows } = raceHeatRowsV317(group, laneCount, target.stageType === "points");
        rows.forEach(row => { if (row.best && (!best || row.best < best.ms)) best = { ms: row.best, name: row.player.name || "", group: group.name || "" }; });
      });
      return best;
    }

    function raceWrapV317(options, key, inner) {
      const enter = key !== raceLastKeyV317;
      raceLastKeyV317 = key;
      return `<div class="ovl-v301 ovl-rc pos-${options.position}" style="--ovl-scale:${options.scale}"><div class="ovl-v301-card ovl-rc-card${enter ? " is-enter" : ""}">${inner}</div></div>${raceEventBannerV373(options)}`;
    }

    // v373 F1-style event bar (lower third) for the race overlay; it sits apart from the tower so fit/scale leave it alone.
    let raceBannerInfoV373 = { name: "", sub: "" };
    function setRaceBannerInfoV373(payload) {
      if (!payload) return;
      const target = getBroadcastTarget(payload);
      const current = target ? getBroadcastOverlayGroupV301(payload) : null;
      const stageLabel = target ? (target.isFinal ? (target.title || "결승") : (target.stageName || target.stage?.name || "")) : "";
      const groupName = current && !(target.isFinal && (target.groups || []).length === 1) ? String(current.group?.name || "") : "";
      raceBannerInfoV373 = { name: String(payload.tournament?.name || target?.tournamentName || ""), sub: [stageLabel, groupName].filter(Boolean).join(" · ") };
    }
    function raceBannerShownV376(options) {
      if (!options?.banner) return false;
      return String(options.banner === "1" ? raceBannerInfoV373.name : options.banner).trim() !== "";
    }

    function raceEventBannerV373(options) {
      if (!options.banner) return "";
      const name = options.banner === "1" ? raceBannerInfoV373.name : options.banner;
      if (!String(name || "").trim()) return "";
      // v380: the bar sits bottom-centre by default; &bar=left or &bar=right puts it in a corner.
      const side = ["left", "right", "center"].includes(options.barSide) ? options.barSide : (options.position === "bottom" ? "right" : "center");
      // v380: the centred bar is drawn 1.4x larger than the corner bar.
      const evScale = side === "center" ? Math.round(options.scale * 1.4 * 100) / 100 : options.scale;
      return `<div class="ovl-ev side-${side}" style="--ev-scale:${evScale}" data-scale="${evScale}" data-side="${side}"><div class="ovl-ev-tag"><i></i>LIVE</div><div class="ovl-ev-main"><b>${escapeHtml(name)}</b>${raceBannerInfoV373.sub ? `<small>${escapeHtml(raceBannerInfoV373.sub)}</small>` : ""}</div><div class="ovl-ev-flag"></div></div>`;
    }

    function raceTowerV317(target, group, laneCount, options, mode) {
      const isPoints = target.stageType === "points";
      const { rows, hasTiming, fastest, laps } = raceHeatRowsV317(group, laneCount, isPoints);
      const leader = rows[0]?.t?.totalMs || null;
      const isFinalBoard = target.isFinal && (target.groups || []).length === 1;
      const settled = rows.some(row => row.won || row.score != null || row.t);
      const body = rows.map((row, index) => {
        const { player, t } = row;
        const team = options.showTeam ? String(player.team || "").trim() : "";
        let val = "";
        if (t && t.co) val = `<span class="ovl-rc-out">DNF</span><em>L${escapeHtml(Number(t.laps) || 0)}${t.coAtMs ? ` · ${escapeHtml(raceTimeV317(t.coAtMs))}` : ""}</em>`;
        else if (t && t.totalMs) val = index === 0 || !leader ? escapeHtml(raceTimeV317(t.totalMs)) : `+${escapeHtml(((Number(t.totalMs) - leader) / 1000).toFixed(3))}`;
        if (row.score != null) val += ` <em>${escapeHtml(row.score)}P</em>`;
        // v375: in a points race, also show the racer's points from today's tournament so far (not the season total).
        // Before anyone has scored it would read 0P for everyone, so it stays hidden until there is a point.
        const total = isPoints ? Number(target.pointTotalsMap?.[player.id]) : NaN;
        if (Number.isFinite(total) && !(row.score != null && total === row.score) && !(row.score == null && total === 0)) val += ` <span class="ovl-rc-total">오늘 ${escapeHtml(total)}P</span>`;
        if (row.best && fastest && row.best === fastest) val += ` <span class="ovl-rc-fl">${escapeHtml(raceTimeV317(row.best))}</span>`;
        if (row.won) val += ` <span class="ovl-rc-adv">${isFinalBoard ? "WIN" : "진출"}</span>`;
        const pos = settled ? `P${index + 1}` : `${player.lane}`;
        return `<div class="ovl-rc-row${settled && index === 0 ? " p1" : ""}${t && t.co ? " is-dnf" : ""}" data-lane="${escapeAttr(player.lane)}"><span class="ovl-rc-pos">${escapeHtml(pos)}</span><i class="ovl-rc-bar"></i><span class="ovl-rc-name"><strong>${escapeHtml(player.name || "")}</strong>${team ? `<span>${escapeHtml(team)}</span>` : ""}</span><span class="ovl-rc-val">${val}</span></div>`;
      }).join("");
      const stageLabel = target.isFinal ? (target.title || "결승") : (target.stageName || target.stage?.name || target.title || "");
      const title = isFinalBoard ? "FINAL" : group.name || "";
      const state = mode === "result" ? "CLASSIFICATION" : hasTiming ? `RESULT${laps ? ` · ${laps} LAPS` : ""}` : settled ? "RESULT" : "STARTING GRID";
      const top = `<div class="ovl-rc-top"><b>${escapeHtml(title)}</b><small>${escapeHtml(stageLabel)}</small></div>`;
      // v376: the event bar already names the tournament, so the tower shows which heat this is instead.
      const heatIndex = (target.groups || []).indexOf(group);
      const heatText = isFinalBoard ? "FINAL" : heatIndex >= 0 && (target.groups || []).length > 1 ? `HEAT ${heatIndex + 1}/${target.groups.length}` : "";
      const subRight = raceBannerShownV376(options) ? heatText : target.tournamentName || "";
      const sub = `<div class="ovl-rc-sub"><span>${escapeHtml(state)}</span><span>${escapeHtml(subRight)}</span></div>`;
      const stageBest = raceStageFastestV317(target, laneCount);
      const foot = stageBest ? `<div class="ovl-rc-foot"><b>FASTEST LAP</b><strong>${escapeHtml(stageBest.name)}</strong><span>${escapeHtml(raceTimeV317(stageBest.ms))}</span><small>${escapeHtml(stageBest.group)}</small></div>` : "";
      return `${options.showTitle ? top + sub : ""}<div class="ovl-rc-rows">${body}</div>${foot}`;
    }

    // v318: live lap data published by the operator while a heat is timed (publicTiming/{venueId}).
    let liveTimingV318 = null;
    let liveTimingWatchV318 = null;

    function ensureLiveTimingWatchV318(venueId) {
      const id = String(venueId || "").trim();
      if (!id || liveTimingWatchV318?.id === id) return;
      if (liveTimingWatchV318) { try { liveTimingWatchV318.ref.off("value", liveTimingWatchV318.cb); } catch (error) { /* ignore */ } }
      liveTimingV318 = null;
      const db = initFirebase();
      if (!db) return;
      const ref = db.ref(`${PUBLIC_TIMING_PATH_V318}/${id}`);
      const cb = snap => {
        liveTimingV318 = snap.val() || null;
        if ((getHashParams().get("view") || "") === "overlay") renderBroadcastOverlayV301(overlayLastPayloadV307);
      };
      liveTimingWatchV318 = { id, ref, cb };
      ref.on("value", cb, error => console.warn("live timing watch failed", error));
      if (!window.__liveTimingTickV318) window.__liveTimingTickV318 = setInterval(() => {
        if (liveTimingV318 && (getHashParams().get("view") || "") === "overlay") renderBroadcastOverlayV301(overlayLastPayloadV307);
      }, 5000);
    }

    function freshLiveTimingV318() {
      const live = liveTimingV318;
      if (!live || !Array.isArray(live.rows) || !live.rows.length) return null;
      const age = firebaseServerNowV279() - Number(live.at || 0);
      return age >= 0 && age < 15000 ? live : age < 0 && age > -60000 ? live : null;
    }

    function raceLiveTowerV318(live, options) {
      const rows = live.rows.slice().sort((a, b) => {
        const rank = row => row.finished ? 0 : row.co ? 2 : 1;
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        if (a.finished) return (a.place || 99) - (b.place || 99);
        return (b.laps || 0) - (a.laps || 0) || (Number(a.lastAtMs) || Infinity) - (Number(b.lastAtMs) || Infinity) || (Number(a.lane) || 0) - (Number(b.lane) || 0);
      });
      const best = rows.reduce((min, row) => row.bestMs && (!min || row.bestMs < min) ? row.bestMs : min, null);
      const leaderTotal = rows.find(row => row.finished)?.totalMs || null;
      const lapNow = Math.min(live.laps || 1, Math.max(1, ...rows.filter(row => !row.co).map(row => (row.laps || 0) + (row.finished ? 0 : 1))));
      const body = rows.map((row, index) => {
        let val = "";
        if (row.finished) val = !leaderTotal || row.totalMs === leaderTotal ? escapeHtml(raceTimeV317(row.totalMs)) : `+${escapeHtml(((row.totalMs - leaderTotal) / 1000).toFixed(3))}`;
        else if (row.co) val = `<span class="ovl-rc-out">DNF</span><em>L${escapeHtml(row.laps || 0)}${row.coAtMs ? ` · ${escapeHtml(raceTimeV317(row.coAtMs))}` : ""}</em>`;
        else val = row.laps ? `<em>L${escapeHtml(row.laps)}</em> ${escapeHtml(raceTimeV317(row.lastLapMs))}` : `<em>START</em>`;
        if (row.bestMs && best && row.bestMs === best) val += ` <span class="ovl-rc-fl">${escapeHtml(raceTimeV317(row.bestMs))}</span>`;
        return `<div class="ovl-rc-row${index === 0 ? " p1" : ""}${row.co ? " is-dnf" : ""}" data-lane="${escapeAttr(row.lane)}"><span class="ovl-rc-pos">P${index + 1}</span><i class="ovl-rc-bar"></i><span class="ovl-rc-name"><strong>${escapeHtml(row.name || "")}</strong></span><span class="ovl-rc-val">${val}</span></div>`;
      }).join("");
      const status = live.waiting ? "READY" : live.done ? "CHEQUERED FLAG" : `LAP ${lapNow}/${live.laps || "-"}`;
      const top = `<div class="ovl-rc-top"><b>${escapeHtml(live.groupName || "LIVE")}</b><small>LIVE</small></div>`;
      const sub = `<div class="ovl-rc-sub"><span><i class="ovl-rc-live"></i>${escapeHtml(status)}</span><span>${escapeHtml(raceTimeV317(live.elapsedMs) || "")}</span></div>`;
      const foot = best ? `<div class="ovl-rc-foot"><b>FASTEST LAP</b><strong>${escapeHtml(rows.find(row => row.bestMs === best)?.name || "")}</strong><span>${escapeHtml(raceTimeV317(best))}</span></div>` : "";
      return `${options.showTitle ? top + sub : ""}<div class="ovl-rc-rows">${body}</div>${foot}`;
    }

    function renderRaceOverlayV317(payload, message, options) {
      ensureRaceAssetsV317();
      setRaceBannerInfoV373(payload);
      ensureLiveTimingWatchV318(String(payload?.tournament?.venueId || "").trim() || options.venueId);
      const live = freshLiveTimingV318();
      if (live && !(overlayResultShowV307 && overlayResultShowV307.until > Date.now())) {
        app.innerHTML = raceWrapV317(options, `live|${live.groupId}`, raceLiveTowerV318(live, options));
        fitBroadcastOverlayV309(options);
        return;
      }
      if (overlayResultShowV307 && overlayResultShowV307.until > Date.now()) {
        const { target, group } = overlayResultShowV307;
        const laneCount = Number(target.laneCount || 3) || 3;
        app.innerHTML = raceWrapV317(options, `result|${overlayResultKeyV307(target, group)}`, raceTowerV317(target, group, laneCount, options, "result")) + overlayWinnerSplashV377(overlayResultShowV307);
        fitBroadcastOverlayV309(options);
        return;
      }
      const current = payload ? getBroadcastOverlayGroupV301(payload) : null;
      if (!current) {
        raceLastKeyV317 = "";
        app.innerHTML = message && getHashParams().get("debug") === "1" ? raceWrapV317(options, "wait", `<div class="ovl-rc-sub"><span>${escapeHtml(message)}</span></div>`) : "";
        return;
      }
      const { target, group, laneCount } = current;
      if (options.board && (target.groups || []).length > 1) {
        const groups = target.groups;
        const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(groups.length))));
        const stageBest = raceStageFastestV317(target, laneCount);
        const heats = groups.map(item => {
          const { rows } = raceHeatRowsV317(item, laneCount, target.stageType === "points");
          const lines = rows.map(row => {
            const fl = stageBest && row.best === stageBest.ms && row.player.name === stageBest.name;
            const time = row.t?.co ? "DNF" : row.t?.totalMs ? raceTimeV317(row.t.totalMs) : row.score != null ? `${row.score}P` : "";
            return `<p data-lane="${escapeAttr(row.player.lane)}" class="${row.won ? "is-win" : ""}"><i></i>${escapeHtml(row.player.name || "")}${time ? `<small>${escapeHtml(time)}</small>` : ""}${fl ? `<span class="ovl-rc-fl">${escapeHtml(raceTimeV317(row.best))}</span>` : ""}</p>`;
          }).join("");
          return `<div class="ovl-rc-heat${item === group ? " is-now" : ""}"><h4>${escapeHtml(item.name || "")}</h4>${lines}</div>`;
        }).join("");
        const stageLabel = target.isFinal ? (target.title || "결승") : (target.stageName || target.stage?.name || "");
        const top = `<div class="ovl-rc-top"><b>${escapeHtml(stageLabel)}</b><small>대진표</small></div><div class="ovl-rc-sub"><span>${escapeHtml(groups.length)} HEATS</span><span>${escapeHtml(raceBannerShownV376(options) ? "" : target.tournamentName || "")}</span></div>`;
        const foot = stageBest ? `<div class="ovl-rc-foot"><b>FASTEST LAP</b><strong>${escapeHtml(stageBest.name)}</strong><span>${escapeHtml(raceTimeV317(stageBest.ms))}</span><small>${escapeHtml(stageBest.group)}</small></div>` : "";
        app.innerHTML = raceWrapV317(options, `board|${target.title}|${groups.length}`, `${top}<div class="ovl-rc-board" style="--rc-cols:${cols}">${heats}</div>${foot}`);
        fitBroadcastOverlayV309(options);
        return;
      }
      app.innerHTML = raceWrapV317(options, `group|${target.title}|${group.id || group.name}`, raceTowerV317(target, group, laneCount, options, "live"));
      fitBroadcastOverlayV309(options);
    }

    function renderBroadcastOverlayV301(payload, message = "") {
      if ((getHashParams().get("view") || "") !== "overlay") return;
      // Inline !important beats page-level !important backgrounds, so OBS sees real transparency.
      document.documentElement.style.setProperty("background", "transparent", "important");
      document.body.style.setProperty("background", "transparent", "important");
      const options = getBroadcastOverlayOptionsV301();
      if (payload) overlayLastPayloadV307 = payload;
      const entryShow = activeEntryShowV363(payload || overlayLastPayloadV307);
      if (entryShow) {
        ensureEntryBoardStyleV363();
        app.innerHTML = renderEntryBoardV363(entryShow, "overlay");
        fitEntryBoardV363();
        scheduleEntryShowRerenderV363(entryShow, () => renderBroadcastOverlayV301(null, message));
        return;
      }
      if (options.style === "race") return renderRaceOverlayV317(payload || overlayLastPayloadV307, message, options);
      if (overlayResultShowV307 && overlayResultShowV307.until > Date.now()) {
        app.innerHTML = renderOverlayResultCardV307(overlayResultShowV307, options) + overlayWinnerSplashV377(overlayResultShowV307);
        fitBroadcastOverlayV309(options);
        return;
      }
      const wrapStart = `<div class="ovl-v301 pos-${options.position}" style="--ovl-scale:${options.scale}"><div class="ovl-v301-card">`;
      const wrapEnd = `</div></div>`;
      const current = payload ? getBroadcastOverlayGroupV301(payload) : null;
      if (!current) {
        // Nothing to show: stay fully transparent unless a debug message was requested.
        app.innerHTML = message && getHashParams().get("debug") === "1" ? `${wrapStart}<div class="ovl-v301-wait">${escapeHtml(message)}</div>${wrapEnd}` : "";
        return;
      }
      const { target, group, laneCount } = current;
      const advanced = new Set((group.advanceIds || []).map(String));
      const lanes = tvLaneSlots(group, laneCount).map(player => {
        const empty = !!player.isEmptyLane;
        const sub = options.showTeam && !empty ? String(player.team || "").trim() : "";
        const classes = ["ovl-v301-lane", empty ? "is-empty" : "", !empty && advanced.has(String(player.id)) ? "is-advanced" : ""].filter(Boolean).join(" ");
        return `<div class="${classes}" data-lane="${escapeAttr(player.lane)}"><span class="ovl-v301-no">${escapeHtml(player.lane)}</span><div class="ovl-v301-name"><strong>${escapeHtml(empty ? "-" : player.name || "")}</strong>${sub ? `<span>${escapeHtml(sub)}</span>` : ""}</div></div>`;
      }).join("");
      const stageLabel = target.isFinal ? (target.title || "결승") : (target.stageName || target.stage?.name || target.title || "");
      const head = options.showTitle
        ? `<div class="ovl-v301-head"><small>${escapeHtml(stageLabel)}</small><strong>${escapeHtml(target.isFinal && target.groups.length === 1 ? "FINAL" : group.name || "")}</strong></div>`
        : "";
      app.innerHTML = `${wrapStart}${head}<div class="ovl-v301-lanes">${lanes}</div>${wrapEnd}`;
      fitBroadcastOverlayV309(options);
    }

    // v309: phone streaming apps give a web widget a small viewport, so shrink the bar to fit its width.
    function fitBroadcastOverlayV309(options) {
      const wrap = app.querySelector(".ovl-v301");
      const card = wrap?.querySelector(".ovl-v301-card");
      if (!wrap || !card) return;
      const available = Math.max(100, window.innerWidth - 16);
      const natural = card.scrollWidth || card.offsetWidth || 0;
      const fit = natural ? Math.min(1, available / natural) : 1;
      wrap.style.setProperty("--ovl-scale", String(Math.max(0.2, Math.min(options.scale, options.scale * fit))));
      fitRaceEventBannerV376(card);
    }

    // v376: on a small canvas (a phone app's web widget, 640x360) a tall 5-lane tower reached down into the event bar
    // and hid the last lanes. Move the bar to the other side, then shrink it, until it clears the tower.
    function fitRaceEventBannerV376(card) {
      const bar = app.querySelector(".ovl-ev");
      if (!bar || !card) return;
      const base = Number(bar.dataset.scale) || 1;
      const home = `side-${["left", "right", "center"].includes(bar.dataset.side) ? bar.dataset.side : "left"}`;
      bar.classList.remove("side-left", "side-right", "side-center");
      bar.classList.add(home);
      bar.style.setProperty("--ev-scale", String(base));
      const overlaps = () => {
        const a = card.getBoundingClientRect();
        const b = bar.getBoundingClientRect();
        return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
      };
      if (!overlaps()) return;
      if (home === "side-center") {
        for (let next = base * 0.9; overlaps() && next >= Math.max(0.4, base * 0.4); next *= 0.9) bar.style.setProperty("--ev-scale", String(next));
        if (!overlaps()) return;
        bar.style.setProperty("--ev-scale", String(base));
        bar.classList.replace("side-center", "side-right");
        if (!overlaps()) return;
      }
      const flip = bar.classList.contains("side-left") ? ["side-left", "side-right"] : ["side-right", "side-left"];
      bar.classList.replace(flip[0], flip[1]);
      for (let next = base * 0.9; overlaps() && next >= Math.max(0.4, base * 0.4); next *= 0.9) bar.style.setProperty("--ev-scale", String(next));
    }

    function stopBroadcastOverlayWatchV301() {
      if (broadcastOverlayRefV301 && broadcastOverlayHandlerV301) {
        try { broadcastOverlayRefV301.off("value", broadcastOverlayHandlerV301); } catch (error) { /* ignore */ }
      }
      broadcastOverlayRefV301 = null;
      broadcastOverlayHandlerV301 = null;
    }

    function startBroadcastOverlayV301() {
      document.documentElement.classList.add("overlay-v301");
      document.body.classList.remove("tv-mode");
      if (!document.getElementById("overlay-style-v301")) {
        const style = document.createElement("style");
        style.id = "overlay-style-v301";
        style.textContent = BROADCAST_OVERLAY_STYLE_V301;
        document.head.appendChild(style);
      }
      if (!window.__overlayResizeBoundV309) {
        window.__overlayResizeBoundV309 = true;
        window.addEventListener("resize", () => {
          if ((getHashParams().get("view") || "") === "overlay") fitBroadcastOverlayV309(getBroadcastOverlayOptionsV301());
        });
      }
      stopBroadcastOverlayWatchV301();
      overlayResultSeenV307 = null;
      overlayResultShowV307 = null;
      clearTimeout(overlayResultTimerV307);
      renderBroadcastOverlayV301(null, "라이브 연결중");
      const db = initFirebase();
      if (!db) {
        renderBroadcastOverlayV301(null, "Firebase에 연결할 수 없습니다");
        return;
      }
      const options = getBroadcastOverlayOptionsV301();
      const normalize = raw => {
        if (!raw) return null;
        if (raw.state && raw.state.qualifierRounds) return raw.state;
        if (raw.qualifierRounds) return raw;
        return null;
      };
      if (options.tournamentId) {
        broadcastOverlayRefV301 = db.ref(`${PUBLIC_LIVE_PATH}/${options.tournamentId}`);
        broadcastOverlayHandlerV301 = snapshot => {
          const payload = normalize(snapshot.val());
          updateOverlayResultV307(payload, getBroadcastOverlayOptionsV301());
          renderBroadcastOverlayV301(payload, "송출 데이터가 아직 없습니다");
        };
      } else {
        broadcastOverlayRefV301 = db.ref(PUBLIC_LIVE_PATH).orderByChild("updatedAt").limitToLast(PUBLIC_LIVE_RECENT_LIMIT);
        broadcastOverlayHandlerV301 = snapshot => {
          const all = snapshot.val() || {};
          // v331: a venue account's venueId can differ from its display name, while the operator's
          // overlay URL is built from the name, so match the venue by id or by name.
          const wanted = compactVenueKeyV310(options.venueId);
          const venueKeysOf = item => [item?.venueId, item?.state?.tournament?.venueId, item?.venueName, item?.state?.tournament?.venue]
            .filter(value => String(value || "").trim())
            .flatMap(value => [compactVenueKeyV310(value), compactVenueKeyV310(normalizeKey(value))]);
          const scoped = options.venueId
            ? Object.fromEntries(Object.entries(all).filter(([, item]) => venueKeysOf(item).includes(wanted)))
            : all;
          const latest = findLatestPublicLiveEntryV267(scoped);
          let waitMessage = options.venueId ? "이 경기장에서 진행 중인 LIVE가 없습니다" : "진행 중인 LIVE가 없습니다";
          if (!latest && options.venueId) {
            const others = Object.values(all)
              .filter(item => findLatestPublicLiveEntryV267({ x: item }))
              .map(item => String(item?.venueName || item?.state?.tournament?.venue || item?.venueId || "").trim())
              .filter(Boolean);
            waitMessage += others.length ? ` (지금 진행 중인 경기장: ${[...new Set(others)].join(", ")})` : " (지금 진행 중인 대회가 하나도 없습니다. 운영 화면에서 대회를 시작해 주세요)";
          }
          if ((latest?.id || "") !== broadcastOverlayLastIdV301) overlayResultSeenV307 = null;
          broadcastOverlayLastIdV301 = latest?.id || "";
          const payload = latest ? normalize(latest.item) : null;
          updateOverlayResultV307(payload, getBroadcastOverlayOptionsV301());
          renderBroadcastOverlayV301(payload, waitMessage);
        };
      }
      broadcastOverlayRefV301.on("value", broadcastOverlayHandlerV301, error => {
        console.warn("broadcast overlay watch failed", error);
        renderBroadcastOverlayV301(null, "LIVE 데이터를 읽지 못했습니다");
      });
    }

    function getBroadcastOverlayUrlV301(venueName = "") {
      const base = `${location.origin}${location.pathname}`;
      const venueId = String(venueName || "").trim() ? normalizeKey(venueName) : "";
      return venueId ? `${base}#view=overlay&venue=${encodeURIComponent(venueId)}` : `${base}#view=overlay`;
    }

    // v306 season points: public leaderboard computed from publicHistory (public-read, allowlisted rows).
    // Admins edit the points table and named seasons stored at seasonSettings.
    const SEASON_SETTINGS_PATH = "seasonSettings";
    const SEASON_DEFAULT_POINTS_V306 = Object.freeze({ champion: 10, runnerUp: 7, third: 5, finalist: 3, participant: 1 });
    const seasonViewV306 = { records: [], settings: null, season: "", venue: "전체", raceClass: "전체", kind: "all", isAdmin: false, loading: true, error: "" };

    function openSeasonPage() {
      location.hash = "view=season";
    }

    function normalizeSeasonSettingsV306(raw) {
      let points = raw?.points || {};
      // v310: settings saved with the old 10/5/1 defaults (before 2nd/3rd existed) move to the new defaults.
      if (!Object.prototype.hasOwnProperty.call(points, "runnerUp") && Number(points.champion) === 10 && Number(points.finalist) === 5 && Number(points.participant) === 1) points = {};
      const num = (value, fallback) => {
        const n = Number(value);
        return Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 10) / 10 : fallback;
      };
      const seasons = (Array.isArray(raw?.seasons) ? raw.seasons : Object.values(raw?.seasons || {}))
        .filter(item => item && String(item.name || "").trim() && /^\d{4}-\d{2}-\d{2}$/.test(String(item.start || "")) && /^\d{4}-\d{2}-\d{2}$/.test(String(item.end || "")))
        .map(item => ({ name: String(item.name).trim().slice(0, 40), start: String(item.start), end: String(item.end) }));
      return {
        points: {
          champion: num(points.champion, SEASON_DEFAULT_POINTS_V306.champion),
          runnerUp: num(points.runnerUp, SEASON_DEFAULT_POINTS_V306.runnerUp),
          third: num(points.third, SEASON_DEFAULT_POINTS_V306.third),
          finalist: num(points.finalist, SEASON_DEFAULT_POINTS_V306.finalist),
          participant: num(points.participant, SEASON_DEFAULT_POINTS_V306.participant)
        },
        seasons
      };
    }

    function seasonRecordDateV306(record) {
      const raw = record?.endedAtISO || record?.createdAt || record?.startedAtISO || "";
      const date = new Date(raw);
      if (Number.isNaN(date.getTime())) return "";
      // Korean local date, so a tournament ending at 23:30 KST stays on that day.
      return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    }

    function getSeasonOptionsV306(records, settings) {
      const years = Array.from(new Set(records.map(seasonRecordDateV306).filter(Boolean).map(day => day.slice(0, 4))));
      const thisYear = String(new Date(Date.now() + 9 * 60 * 60 * 1000).getUTCFullYear());
      if (!years.includes(thisYear)) years.push(thisYear);
      years.sort((a, b) => b.localeCompare(a));
      const custom = (settings?.seasons || []).map(item => ({ id: `custom:${item.name}`, label: `${item.name} (${item.start} ~ ${item.end})`, start: item.start, end: item.end }));
      return [...custom, ...years.map(year => ({ id: `year:${year}`, label: `${year} 시즌`, start: `${year}-01-01`, end: `${year}-12-31` }))];
    }

    function seasonPlayerKeyV306(row, record = null) {
      const name = String(row?.선수명 || row?.닉네임 || "").trim();
      if (!name) return "";
      // v329: a roster number (per venue) keeps one player together even when the nickname changes.
      const no = Number(row?.선수번호);
      // v331: a member number is shared by every venue, so members add up across venues.
      if (Number.isInteger(no) && no > 0 && (row?.회원 === true || String(row?.선수ID || "") === `m${no}`)) return `member#${no}`;
      const venueId = String(record?.venueId || normalizeKey(record?.venueName || "") || "");
      if (Number.isInteger(no) && no > 0 && venueId) return `no:${venueId}#${no}`;
      return `${normalizeKey(name)}|${normalizeKey(row?.팀명 || "")}`;
    }

    function computeSeasonRankingV306(records, settings) {
      const points = settings?.points || SEASON_DEFAULT_POINTS_V306;
      const tierRank = { participant: 1, finalist: 2, third: 3, runnerUp: 4, champion: 5 };
      const players = new Map();
      records.forEach(record => {
        const best = new Map();
        (record.rows || []).forEach(row => {
          if (!row || row.결과 === "빈 레인") return;
          const key = seasonPlayerKeyV306(row, record);
          if (!key) return;
          const result = String(row.결과 || "");
          const tier = result === "최종우승" ? "champion"
            : result === "준우승" ? "runnerUp"
            : result === "3위" ? "third"
            : ["결승참가", "최종결승진출", "결승진출"].includes(result) ? "finalist"
            : "participant";
          const current = best.get(key);
          if (!current || tierRank[tier] > tierRank[current.tier]) best.set(key, { tier, row });
        });
        best.forEach(({ tier, row }, key) => {
          const rowName = String(row.선수명 || row.닉네임 || "").trim();
          const item = players.get(key) || { key, no: Number(row.선수번호) > 0 ? Number(row.선수번호) : 0, name: rowName, team: String(row.팀명 || "").trim(), names: [], points: 0, events: 0, champion: 0, finalist: 0, venues: new Set() };
          // v329: show the latest nickname; keep the others as aliases.
          if (rowName && !item.names.includes(rowName)) item.names.push(rowName);
          if (rowName && seasonRecordDateV306(record) >= (item.lastDay || "")) { item.lastDay = seasonRecordDateV306(record); item.name = rowName; item.team = String(row.팀명 || "").trim() || item.team; }
          item.points += Number(points[tier] || 0);
          item.events += 1;
          if (tier === "champion") item.champion += 1;
          if (tier !== "participant") item.finalist += 1;
          item.venues.add(record.venueName || record.venueId || "");
          players.set(key, item);
        });
      });
      const list = Array.from(players.values()).sort((a, b) => b.points - a.points || b.champion - a.champion || b.finalist - a.finalist || b.events - a.events || a.name.localeCompare(b.name, "ko"));
      let lastScore = null;
      let lastRank = 0;
      list.forEach((item, index) => {
        const score = `${item.points}|${item.champion}|${item.finalist}`;
        item.rank = score === lastScore ? lastRank : index + 1;
        lastScore = score;
        lastRank = item.rank;
      });
      return list;
    }

    function filterSeasonRecordsV306(records, option, venue, raceClass) {
      return records.filter(record => {
        const day = seasonRecordDateV306(record);
        if (!day || !option || day < option.start || day > option.end) return false;
        if (venue !== "전체" && (record.venueId || normalizeKey(record.venueName || "")) !== venue) return false;
        if (raceClass !== "전체" && normalizeRaceClassName(record.raceClass || "오픈") !== raceClass) return false;
        return true;
      });
    }

    function renderSeasonPageV306() {
      if ((getHashParams().get("view") || "") !== "season") return;
      setUiSurfaceV149("dashboard");
      document.body.classList.remove("tv-mode");
      const view = seasonViewV306;
      const settings = view.settings || normalizeSeasonSettingsV306(null);
      const options = getSeasonOptionsV306(view.records, settings);
      if (!options.some(item => item.id === view.season)) view.season = (options.find(item => item.id.startsWith("year:")) || options[0])?.id || "";
      const option = options.find(item => item.id === view.season);
      const venues = Array.from(new Map(view.records.map(record => [record.venueId || normalizeKey(record.venueName || ""), record.venueName || record.venueId || ""])).entries()).filter(([id, name]) => id && name);
      const classes = Array.from(new Set(view.records.map(record => normalizeRaceClassName(record.raceClass || "오픈"))));
      if (view.venue !== "전체" && !venues.some(([id]) => id === view.venue)) view.venue = "전체";
      if (view.raceClass !== "전체" && !classes.includes(view.raceClass)) view.raceClass = "전체";
      const periodFiltered = filterSeasonRecordsV306(view.records, option, view.venue, view.raceClass);
      // v345: 🏆 상패전 / 일반 따로 누적 포인트를 본다.
      const kind = ["trophy", "grand", "normal"].includes(view.kind) ? view.kind : "all";
      const trophyCount = periodFiltered.filter(isTrophyRecordV345).length;
      const grandCount = periodFiltered.filter(isGrandRecordV350).length;
      const filtered = kind === "trophy" ? periodFiltered.filter(isTrophyRecordV345) : kind === "grand" ? periodFiltered.filter(isGrandRecordV350) : kind === "normal" ? periodFiltered.filter(record => !isTrophyRecordV345(record)) : periodFiltered;
      ensureDashboardResultsStyleV345();
      const kindTabs = [["all", "전체", periodFiltered.length], ["trophy", "🏆 상패전", trophyCount], ["grand", "👑 왕중왕전", grandCount], ["normal", "일반", periodFiltered.length - trophyCount]]
        .map(([key, label, count]) => `<button type="button" class="dr-tab-v345 ${kind === key ? "is-on" : ""}" aria-pressed="${kind === key}" onclick="seasonViewV306.kind='${key}'; renderSeasonPageV306()">${label} <b>${count}</b></button>`).join("");
      const ranking = computeSeasonRankingV306(filtered, settings);
      const p = settings.points;
      // v345: 한 줄 순위표(순위 · 이름 · 포인트, 아래 작게 우승·대회 수).
      const rows = ranking.slice(0, 200).map(item => {
        const aliases = (item.names || []).filter(name => name !== item.name);
        const medal = item.rank === 1 ? "🥇" : item.rank === 2 ? "🥈" : item.rank === 3 ? "🥉" : "";
        return `<div class="sr-row-v345 ${item.rank <= 3 ? `top-${item.rank}` : ""}"><span class="sr-rank-v345">${medal || item.rank}</span><span class="sr-name-v345"><b>${escapeHtml(item.name)}</b>${item.no ? ` <small>#${escapeHtml(item.no)}</small>` : ""}<small class="sr-sub-v345">우승 ${item.champion}회 · 대회 ${item.events}회${aliases.length ? ` · 예전 이름 ${escapeHtml(aliases.join(", "))}` : ""}${item.team ? ` · ${escapeHtml(item.team)}` : ""}</small></span><strong class="sr-pt-v345">${escapeHtml(item.points)}<small>점</small></strong></div>`;
      }).join("");
      const status = view.loading ? "기록을 불러오는 중입니다." : view.error ? view.error : "";
      const adminPanel = view.isAdmin ? `
        <section class="card ui-panel-v212">
          <h3>시즌 설정 (관리자)</h3>
          <p class="meta">대회 하나에서 받은 가장 좋은 결과 하나만 점수로 들어갑니다. 바꾸면 순위표가 바로 다시 계산됩니다.</p>
          <div class="form-grid">
            <div><label for="seasonPtChampion">우승</label><input id="seasonPtChampion" class="mini-input" type="number" min="0" step="0.5" value="${escapeAttr(p.champion)}" /></div>
            <div><label for="seasonPtRunnerUp">2위 (준우승)</label><input id="seasonPtRunnerUp" class="mini-input" type="number" min="0" step="0.5" value="${escapeAttr(p.runnerUp)}" /></div>
            <div><label for="seasonPtThird">3위</label><input id="seasonPtThird" class="mini-input" type="number" min="0" step="0.5" value="${escapeAttr(p.third)}" /></div>
            <div><label for="seasonPtFinalist">결승 진출 (4위 이하)</label><input id="seasonPtFinalist" class="mini-input" type="number" min="0" step="0.5" value="${escapeAttr(p.finalist)}" /></div>
            <div><label for="seasonPtParticipant">참가</label><input id="seasonPtParticipant" class="mini-input" type="number" min="0" step="0.5" value="${escapeAttr(p.participant)}" /></div>
          </div>
          <h4 style="margin-top:14px;">직접 만든 시즌</h4>
          <div class="rank-list">${settings.seasons.map((item, index) => `<div class="rank-row"><span class="rank-name">${escapeHtml(item.name)} · ${escapeHtml(item.start)} ~ ${escapeHtml(item.end)}</span><button type="button" class="ghost" onclick="removeSeasonV306(${index})">삭제</button></div>`).join("") || `<div class="hint">없음. 기본으로 1년 단위 시즌이 자동으로 나옵니다.</div>`}</div>
          <div class="form-grid" style="margin-top:8px;">
            <div><label for="seasonNewName">시즌 이름</label><input id="seasonNewName" class="mini-input" maxlength="40" placeholder="예: 2027 상반기" /></div>
            <div><label for="seasonNewStart">시작일</label><input id="seasonNewStart" class="mini-input" type="date" /></div>
            <div><label for="seasonNewEnd">종료일</label><input id="seasonNewEnd" class="mini-input" type="date" /></div>
          </div>
          <div class="btnrow" style="margin-top:10px;"><button type="button" class="primary" onclick="saveSeasonSettingsV306()">설정 저장</button><button type="button" class="ghost" onclick="addSeasonV306()">시즌 추가</button></div>
        </section>` : "";
      app.innerHTML = `<div class="db-page dashboard-page-v132 app-shell-v212 dashboard-shell-v212">
        ${renderUnifiedPageHeaderV173({ className: "dashboard-titlebar-v132", kicker: "SEASON", title: "시즌 랭킹", description: `대회 결과로 쌓이는 시즌 포인트입니다. 우승 ${p.champion}점 · 2위 ${p.runnerUp}점 · 3위 ${p.third}점 · 결승 진출 ${p.finalist}점 · 참가 ${p.participant}점`, stats: [{ label: "대회", value: `${filtered.length}건` }, { label: "선수", value: `${ranking.length}명` }] })}
        ${currentAuthUser ? accountBadge("season") : renderPageNav()}
        <section class="card ui-panel-v212 dashboard-filter-panel-v212"><div class="dashboard-filter">
          <div><label for="seasonSelect">시즌</label><select id="seasonSelect" class="mini-input" onchange="seasonViewV306.season=this.value; renderSeasonPageV306()">${options.map(item => `<option value="${escapeAttr(item.id)}" ${item.id === view.season ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}</select></div>
          <div><label for="seasonVenue">경기장</label><select id="seasonVenue" class="mini-input" onchange="seasonViewV306.venue=this.value; renderSeasonPageV306()"><option value="전체">전체 경기장 통합</option>${venues.map(([id, name]) => `<option value="${escapeAttr(id)}" ${id === view.venue ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}</select></div>
          <div><label for="seasonClass">클래스</label><select id="seasonClass" class="mini-input" onchange="seasonViewV306.raceClass=this.value; renderSeasonPageV306()"><option value="전체">전체 클래스</option>${classes.map(item => `<option value="${escapeAttr(item)}" ${item === view.raceClass ? "selected" : ""}>${escapeHtml(item)}</option>`).join("")}</select></div>
        </div><div class="dr-tabs-v345 season-kind-v345" role="group" aria-label="대회 종류" style="margin-top:12px;max-width:460px">${kindTabs}</div>${status ? `<p class="hint" style="margin-top:10px;">${escapeHtml(status)}</p>` : ""}</section>
        <section class="card ui-panel-v212 season-rank-v345 ${kind === "trophy" || kind === "grand" ? "is-trophy" : ""}"><h3>${kind === "trophy" ? "🏆 상패전 누적 포인트" : kind === "grand" ? "👑 왕중왕전 누적 포인트" : kind === "normal" ? "일반 경기 누적 포인트" : "전체 누적 포인트"}</h3><div class="sr-list-v345">${rows || `<div class="hint">이 시즌에 저장된 대회 기록이 없습니다.</div>`}</div></section>
        ${renderSeasonResultsListV361(filtered, kind)}
        ${adminPanel}
        ${renderDashboardAccountFootV353()}
        <div class="admin-build-mark">${escapeHtml(mini4wdBuildLabel())}</div>
      </div>`;
    }

    /* v361: 공개 시즌 랭킹 화면에 대회별 결과(우승·준우승·3위) 목록. 로그인 없이 보이고, 관리 버튼은 넣지 않는다. */
    let seasonResultsLimitV361 = 20;
    function renderSeasonResultsListV361(records, kind) {
      const sorted = sortRecordsNewestV345(records || []);
      const shown = sorted.slice(0, seasonResultsLimitV361);
      const more = sorted.length > shown.length ? `<button type="button" class="ghost dr-more-v345" onclick="seasonResultsLimitV361 += 20; renderSeasonPageV306()">더 보기 (${sorted.length - shown.length}개)</button>` : "";
      const title = kind === "trophy" ? "🏆 상패전 결과" : kind === "grand" ? "👑 왕중왕전 결과" : kind === "normal" ? "일반 경기 결과" : "대회 결과";
      return `<section class="card ui-panel-v212 dashboard-results-v345 season-results-v361 ${kind === "trophy" || kind === "grand" ? "is-trophy" : ""}" id="seasonResultsV361"><div class="dr-head-v345"><h3>${title} <small style="font-weight:700;color:#64748b">${sorted.length}개</small></h3></div>${shown.length ? `<p class="dr-hint-v345">대회를 누르면 준우승·3위와 경기장·클래스가 나와요.</p><div class="dr-list-v361">${shown.map(record => renderDashboardResultRowV345(record, { readOnly: true })).join("")}</div>${more}` : `<div class="dr-empty-v345">이 조건에 맞는 대회가 없어요.</div>`}</section>`;
    }

    async function writeSeasonSettingsV306(next) {
      const db = initFirebase();
      if (!db || !isAdminUser()) { alert("관리자만 저장할 수 있습니다."); return false; }
      const clean = normalizeSeasonSettingsV306(next);
      try {
        await db.ref(SEASON_SETTINGS_PATH).set({ points: clean.points, seasons: clean.seasons, updatedAt: Date.now(), updatedBy: String(currentAuthUser?.uid || "") });
        seasonViewV306.settings = clean;
        renderSeasonPageV306();
        return true;
      } catch (error) {
        alert(`저장 실패: ${error.message || error}`);
        return false;
      }
    }

    function readSeasonPointInputsV306() {
      const base = seasonViewV306.settings || normalizeSeasonSettingsV306(null);
      return {
        ...base,
        points: {
          champion: document.getElementById("seasonPtChampion")?.value,
          runnerUp: document.getElementById("seasonPtRunnerUp")?.value,
          third: document.getElementById("seasonPtThird")?.value,
          finalist: document.getElementById("seasonPtFinalist")?.value,
          participant: document.getElementById("seasonPtParticipant")?.value
        }
      };
    }

    function saveSeasonSettingsV306() {
      return writeSeasonSettingsV306(readSeasonPointInputsV306());
    }

    function addSeasonV306() {
      const name = String(document.getElementById("seasonNewName")?.value || "").trim();
      const start = String(document.getElementById("seasonNewStart")?.value || "");
      const end = String(document.getElementById("seasonNewEnd")?.value || "");
      if (!name || !start || !end) return alert("시즌 이름, 시작일, 종료일을 모두 입력하세요.");
      if (start > end) return alert("시작일이 종료일보다 늦습니다.");
      const next = readSeasonPointInputsV306();
      next.seasons = [...(next.seasons || []).filter(item => item.name !== name), { name, start, end }];
      seasonViewV306.season = `custom:${name}`;
      return writeSeasonSettingsV306(next);
    }

    function removeSeasonV306(index) {
      const next = readSeasonPointInputsV306();
      next.seasons = (next.seasons || []).filter((_, i) => i !== index);
      return writeSeasonSettingsV306(next);
    }

    async function startSeasonPageV306() {
      const view = seasonViewV306;
      view.loading = true;
      view.error = "";
      renderSeasonPageV306();
      const db = initFirebase();
      if (!db) {
        view.loading = false;
        view.error = "Firebase에 연결할 수 없습니다.";
        renderSeasonPageV306();
        return;
      }
      try { await initAuthState(); } catch (error) { /* public page: viewing works without login */ }
      view.isAdmin = isAdminUser();
      const [records, settings] = await Promise.all([
        db.ref(PUBLIC_HISTORY_PATH).orderByChild("createdAt").limitToLast(2000).get()
          .then(snapshot => Object.values(snapshot.val() || {}).filter(item => item && Array.isArray(item.rows)))
          .catch(error => { view.error = `기록을 불러오지 못했습니다: ${error.message || error}`; return []; }),
        db.ref(SEASON_SETTINGS_PATH).get().then(snapshot => snapshot.val()).catch(() => null)
      ]);
      view.records = records;
      view.settings = normalizeSeasonSettingsV306(settings);
      view.loading = false;
      renderSeasonPageV306();
    }

    function connectLatestPublicLiveV267(viewType = "mobile-live") {
      const db = initFirebase();
      if (!db) {
        if (viewType === "mobile-live") renderLiveLobbyPage();
        return true;
      }
      const safeView = viewType === "tv-live" ? "tv-live" : "mobile-live";
      if (safeView === "tv-live") {
        setUiSurfaceV149("tv-live");
        document.body.classList.add("tv-mode");
        app.innerHTML = `<div class="tv-wrap"><div class="tv-empty"><div class="tv-brand-line"><small>MINI4WD TOURNAMENT MAKER</small></div><strong>라이브 연결중</strong></div></div>`;
      }
      setTimeout(async () => {
        const params = getHashParams();
        if ((params.get("t") || params.get("tournamentId")) || (params.get("view") || "") !== safeView) return;
        const raw = await readPublicOverRestV370(PUBLIC_LIVE_PATH, `?orderBy=${encodeURIComponent('"updatedAt"')}&limitToLast=${PUBLIC_LIVE_RECENT_LIMIT}`);
        const again = getHashParams();
        if ((again.get("t") || again.get("tournamentId")) || (again.get("view") || "") !== safeView) return;
        const latest = raw ? findLatestPublicLiveEntryV267(raw) : null;
        if (latest?.id) {
          try { localStorage.setItem(VIEWER_LONG_POLL_KEY_V370, "1"); } catch (error) {}
          location.hash = `view=${safeView}&t=${encodeURIComponent(latest.id)}`;
        }
      }, 4000);
      db.ref(PUBLIC_LIVE_PATH).orderByChild("updatedAt").limitToLast(PUBLIC_LIVE_RECENT_LIMIT).get()
        .then(snapshot => {
          const params = getHashParams();
          const currentView = params.get("view") || "";
          const currentId = params.get("t") || params.get("tournamentId") || "";
          const stillMissingId = !currentId && (currentView === safeView || (safeView === "mobile-live" && currentView === "live"));
          if (!stillMissingId) return;
          const latest = findLatestPublicLiveEntryV267(snapshot.val() || {});
          if (latest?.id) {
            location.hash = `view=${safeView}&t=${encodeURIComponent(latest.id)}`;
            return;
          }
          if (safeView === "mobile-live") {
            renderLiveLobbyPage();
            return;
          }
          app.innerHTML = `<div class="tv-wrap"><div class="empty"><div><h2>LIVE 대기중</h2><p>현재 송출 중인 경기를 찾지 못했습니다.</p></div></div><div class="tv-foot"><span>MINI4WD TOURNAMENT MAKER</span><span>${escapeHtml(mini4wdBuildLabel())}</span></div></div>`;
        })
        .catch(error => {
          console.warn("latest live lookup failed", error);
          if (safeView === "mobile-live") renderLiveLobbyPage();
        });
      return true;
    }

function renderLiveLobbyWithData(tournaments = [], records = [], venues = []) {
      setUiSurfaceV149("live-lobby");
      document.body.classList.remove("tv-mode");
      document.body.classList.remove("operator-light-page-v95");
      document.body.classList.remove("live-lobby-page-v88");
      document.body.classList.add("live-lobby-page-v89");

      const nowText = new Date().toLocaleString("ko-KR");
      const safeTournaments = Array.isArray(tournaments) ? tournaments : [];
      const safeRecords = Array.isArray(records) ? records : [];
      const safeVenues = Array.isArray(venues) ? venues : [];
      const slotCount = Number(LIVE_LOBBY_SLOT_COUNT || 20);
      const cards = buildLobbySlots(safeVenues, safeTournaments, safeRecords).slice(0, slotCount);
      while (cards.length < slotCount) {
        cards.push({ empty: true, status: "empty", id: "", venueName: `대기 슬롯 ${cards.length + 1}` });
      }

      const liveCount = cards.filter(item => item && item.status === "running" && !item.empty).length;
      const emptyCount = cards.filter(item => item && (item.empty || item.status === "empty")).length;
      const waitingCount = Math.max(0, cards.length - liveCount - emptyCount);
      const indexedCards = cards.map((item, index) => ({ item, index }));
      const visibleCards = indexedCards.filter(({ item }) => item && !item.empty && item.status !== "empty");
      const emptyCards = indexedCards.filter(({ item }) => !item || item.empty || item.status === "empty");
      const recent = [...safeRecords].sort((a, b) => getResultRecordDateMs(b) - getResultRecordDateMs(a)).slice(0, 10);

      const row = value => value ? `<span>${escapeHtml(value)}</span>` : "";
      const formatTime = value => value ? new Date(value).toLocaleString("ko-KR") : "";
      const cardHtml = (item = {}, index = 0) => {
        const empty = !!item.empty || item.status === "empty";
        const live = !empty && item.status === "running" && !!item.id;
        const recentState = !empty && !live && (item.status === "recent" || item.status === "stale");
        const waiting = !empty && !live && !recentState;
        const statusClass = live ? "on" : recentState ? "recent" : empty ? "empty" : "waiting";
        const statusText = live ? "송출" : recentState ? "최근" : empty ? "비어 있음" : "대기";
        const slotNo = String(index + 1).padStart(2, "0");
        const venueName = empty ? `대기 슬롯 ${index + 1}` : (item.venueName || item.venueId || "경기장 미지정");
        const title = empty ? "표시할 경기 없음" : (item.tournamentName || "대회명 미입력");
        const raceText = item.raceClass ? normalizeRaceClassName(item.raceClass) : "클래스 미지정";
        const updated = formatTime(item.updatedAt);
        const liveId = item.id || "";
        const meta = empty
          ? ["경기 시작 시 표시", "대기 중"]
          : live
            ? [raceText, updated || "송출 시간 확인 중"]
            : [raceText, updated ? `최근 갱신 ${updated}` : "진행 중인 송출 없음"];
        const recentTime = formatTime(item.recentAt || item.updatedAt);
        const resultTitle = item.recentRecord ? (item.recentResult || "결과 기록 없음") : empty ? "빈 슬롯" : "최근 결과 없음";
        const resultSub = item.recentRecord
          ? `${item.recentTournamentName || "최근 경기"}${recentTime ? ` · ${recentTime}` : ""}`
          : empty ? "경기가 시작되면 표시됩니다." : "경기 종료 후 표시됩니다.";
        const actions = live
          ? `<div class="live-lobby-actions-v89"><button type="button" class="primary" data-app-action="open-live-viewer" data-live-view="tv-live" data-live-id="${escapeAttr(liveId)}">TV 보기</button><button type="button" data-app-action="open-live-viewer" data-live-view="mobile-live" data-live-id="${escapeAttr(liveId)}">모바일 보기</button></div>`
          : `<div class="live-lobby-placeholder-v89"><span>${empty ? "비어 있음" : "대기 중"}</span></div>`;
        return `<article class="live-card-v89 ${live ? "is-live" : ""} ${recentState ? "is-recent" : ""} ${waiting ? "is-waiting" : ""} ${empty ? "is-empty" : ""}">
          <div class="live-card-status-v89"><span class="live-status-v89 ${statusClass}">${escapeHtml(statusText)}</span><b>${escapeHtml(slotNo)}</b></div>
          <div class="live-card-main-v89"><p class="live-venue-v89">${escapeHtml(venueName)}</p><h3>${escapeHtml(title)}</h3><div class="live-meta-v89">${meta.map(row).join("")}</div></div>
          <div class="live-result-v89 ${item.recentRecord ? "" : "is-muted"}"><span>최근 결과</span><b>${escapeHtml(resultTitle)}</b><small>${escapeHtml(resultSub)}</small></div>
          ${actions}
        </article>`;
      };

      const emptySlotsHtml = emptyCards.length
        ? `<details class="live-empty-slots-v283 ui-panel-v212" data-v283-empty-count="${emptyCards.length}">
          <summary><span>빈 슬롯</span><b>${emptyCards.length}개</b><small>슬롯 번호 보기</small></summary>
          <div class="live-empty-slot-grid-v283">${emptyCards.map(({ index }) => {
            const slotNo = String(index + 1).padStart(2, "0");
            return `<span class="live-empty-slot-v283" data-v283-empty-slot="${escapeAttr(slotNo)}"><b>${escapeHtml(slotNo)}</b><span>대기</span></span>`;
          }).join("")}</div>
        </details>`
        : "";

      const historyHtml = recent.map(record => `<div class="history-row-v89"><div><b>${escapeHtml(record.venueName || record.venueId || "경기장")}</b><span>${escapeHtml(normalizeRaceClassName(record.raceClass))}</span></div><div><b>${escapeHtml(record.tournamentName || "대회명 미입력")}</b><span>${escapeHtml(record.endedAtISO ? new Date(record.endedAtISO).toLocaleString("ko-KR") : record.createdAt ? new Date(record.createdAt).toLocaleString("ko-KR") : "")}</span></div><div><b>${escapeHtml(getRecordWinnerText(record))}</b><span>우승/상위 결과</span></div></div>`).join("");

      app.innerHTML = `<div class="live-lobby-shell-v89 live-lobby-shell-v212 app-shell-v212">
        ${renderUnifiedPageHeaderV173({
          className: "live-lobby-header-v89",
          kicker: "라이브",
          title: "라이브",
          description: "진행 중인 대회와 최근 결과를 한 화면에서 확인합니다.",
          stats: [
            { label: "송출", value: liveCount },
            { label: "대기", value: waitingCount },
            { label: "비어 있음", value: emptyCount }
          ],
          actions: [
            { label: "뒤로가기", onClick: "goBack()" },
            { label: "홈", onClick: "goHome()" },
            { label: "기록", onClick: "openDashboardPage()" },
            { label: "새로고침", onClick: "renderLiveLobbyPage()", className: "primary" }
          ]
        })}
        <section class="live-summary-v89 live-summary-compact-v173 ui-panel-v212 live-summary-panel-v212"><small>${escapeHtml(nowText)} 기준 · ${cards.length}개 슬롯</small></section>
        <main class="live-grid-v89 ui-workspace-v212 live-lobby-grid-v212" data-v283-visible-slots="${visibleCards.length}" data-v283-total-slots="${cards.length}">${visibleCards.length ? visibleCards.map(({ item, index }) => cardHtml(item, index)).join("") : `<div class="live-empty-note-v89 live-empty-note-v283">현재 표시할 경기장이 없습니다.</div>`}</main>
        ${emptySlotsHtml}
        <section class="live-history-v89 ui-panel-v212 live-history-panel-v212"><h2>최근 경기 히스토리</h2><div class="history-list-v89">${historyHtml || `<div class="live-empty-note-v89">최근 경기 기록이 없습니다.</div>`}</div></section>
        <footer class="live-footer-v89">${escapeHtml(mini4wdBuildLabel())}</footer>
      </div>`;
    }

/* v50 final fixes: public live publishing, realtime lobby, dashboard admin scope */
    function forcePublishPublicLiveV50(reason = "수동 LIVE 동기화") {
      try {
        ensureStateDefaults();
        if (isGenericTerminalRemoteSyncBlockedV278(state)) {
          persistCurrentState();
          return Promise.resolve(false);
        }
        // Public-only fallback can publish progression/aliases that have no
        // matching private root. Keep the same private-first transaction order
        // as every other v278 LIVE writer.
        return publishLiveStateFallbackV269(`${reason}-private-first-v278`);
      } catch (error) {
        console.warn("forcePublishPublicLiveV50 failed", error);
        return Promise.resolve(false);
      }
    }

    
    function openDetachedWindowV87(url, name = "mini4wd_live_lobby") {
      try {
        const win = window.open(url, "_blank", "noopener");
        if (win) {
          try { win.opener = null; } catch (_) {}
          return true;
        }
      } catch (error) {
        console.warn("open window failed", error);
      }
      navigator.clipboard?.writeText(url)
        .then(() => alert("팝업이 차단되어 링크를 복사했습니다. 새 탭에 붙여넣어 열어주세요."))
        .catch(() => prompt("새창으로 열 링크", url));
      return false;
    }

function stopLiveLobbyRealtimeV50() {
      if (typeof stopLiveLobbyRealtimeV49 === "function") stopLiveLobbyRealtimeV49();
      if (typeof stopPublicLiveWatchV49 === "function") stopPublicLiveWatchV49();
    }

    function renderLiveLobbyPage() {
      setUiSurfaceV149("live-lobby");
      document.body.classList.remove("tv-mode");
      document.body.classList.remove("live-lobby-page-v88");
      document.body.classList.add("live-lobby-page-v89");
      stopLiveLobbyRealtimeV50();
      app.innerHTML = `<div class="live-lobby-shell-v89 live-lobby-shell-v212 app-shell-v212"><div class="live-loading-v89 ui-panel-v212"><h2>라이브 연결 중</h2><p>경기장 송출 상태를 불러오는 중입니다.</p></div></div>`;
      const db = initFirebase();
      if (!db) {
        renderLiveLobbyWithData([], loadLocalResultLogs().map(makePublicRecord), []);
        return;
      }
      const cache = { live: {}, history: {}, venues: {}, directory: {} };
      let drawTimer = null;
      const draw = () => {
        clearTimeout(drawTimer);
        drawTimer = setTimeout(() => {
          const tournaments = normalizeLobbyTournaments(cache.live || {});
          const records = cache.history && Object.keys(cache.history).length ? Object.values(cache.history) : loadLocalResultLogs().map(makePublicRecord);
          const venues = mergeVenueArraysV49(normalizePublicVenues(cache.venues || {}), normalizePublicVenues(cache.directory || {}));
          renderLiveLobbyWithData(tournaments, records, venues);
        }, 80);
      };
      const bind = (key, path, queryFactory) => {
        const baseRef = db.ref(path);
        const ref = typeof queryFactory === "function" ? queryFactory(baseRef) : baseRef;
        const cb = snapshot => { cache[key] = snapshot.val() || {}; draw(); };
        ref.on("value", cb, error => { console.warn(`live lobby watch failed: ${path}`, error); cache[key] = {}; draw(); });
        if (typeof __liveLobbyRefsV49 !== "undefined") __liveLobbyRefsV49.push({ ref, cb });
      };
      bind("live", PUBLIC_LIVE_PATH, ref => ref.orderByChild("updatedAt").limitToLast(PUBLIC_LIVE_RECENT_LIMIT));
      bind("history", PUBLIC_HISTORY_PATH, ref => ref.orderByChild("createdAt").limitToLast(PUBLIC_HISTORY_RECENT_LIMIT));
      bind("venues", PUBLIC_VENUES_PATH);
      if (typeof PUBLIC_VENUE_DIRECTORY_PATH !== "undefined") bind("directory", PUBLIC_VENUE_DIRECTORY_PATH);
      // v370: some Wi-Fi blocks the realtime socket, so the lobby stays empty. If nothing arrived after
      // a few seconds, read the same public paths over plain HTTPS, and make the next viewer page
      // (TV 보기, 새로고침) connect by HTTPS polling instead of the socket.
      setTimeout(() => {
        const hasData = ["live", "history", "venues", "directory"].some(key => cache[key] && Object.keys(cache[key]).length);
        if (hasData || !document.querySelector(".live-lobby-shell-v89, .live-lobby-page-v89")) return;
        if (!document.body.classList.contains("live-lobby-page-v89")) return;
        try { localStorage.setItem(VIEWER_LONG_POLL_KEY_V370, "1"); } catch (error) {}
        loadLobbyOverRestV370(cache, draw);
      }, 5000);
    }

    async function readPublicOverRestV370(path, query = "") {
      const base = String(FIREBASE_CONFIG?.databaseURL || "").replace(/\/$/, "");
      if (!base || typeof fetch !== "function") return null;
      try {
        const response = await fetch(`${base}/${path}.json${query}`, { cache: "no-store" });
        if (!response.ok) return null;
        return await response.json();
      } catch (error) {
        console.warn(`public https read failed: ${path}`, error);
        return null;
      }
    }

    async function loadLobbyOverRestV370(cache, draw) {
      const read = async (key, path, query = "") => {
        const value = await readPublicOverRestV370(path, query);
        if (value && typeof value === "object" && !(cache[key] && Object.keys(cache[key]).length)) cache[key] = value;
      };
      await Promise.all([
        read("live", PUBLIC_LIVE_PATH, `?orderBy=${encodeURIComponent('"updatedAt"')}&limitToLast=${PUBLIC_LIVE_RECENT_LIMIT}`),
        read("history", PUBLIC_HISTORY_PATH, `?orderBy=${encodeURIComponent('"createdAt"')}&limitToLast=${PUBLIC_HISTORY_RECENT_LIMIT}`),
        read("venues", PUBLIC_VENUES_PATH),
        read("directory", PUBLIC_VENUE_DIRECTORY_PATH)
      ]);
      if (document.body.classList.contains("live-lobby-page-v89")) draw();
    }

    function watchFirebaseState(viewType) {
      stopLiveLobbyRealtimeV50();
      const db = initFirebase();
      if (!db) {
        if (viewType === "mobile-live") renderLiveLobbyPage();
        return;
      }
      const params = getHashParams();
      const requestedId = params.get("t") || params.get("tournamentId") || "";
      if ((viewType === "mobile-live" || viewType === "tv-live") && !requestedId) {
        connectLatestPublicLiveV267(viewType);
        return;
      }
      const tournamentId = normalizeKey(requestedId) || getCurrentTournamentId();
      const watchToken = ++__publicLiveWatchToken;
      const currentPublicLiveWatchMatchesRoute = () => {
        if (watchToken !== __publicLiveWatchToken) return false;
        const current = getHashParams();
        const currentView = current.get("view") || "";
        const currentId = normalizeKey(current.get("t") || current.get("tournamentId") || "");
        const viewMatches = viewType === "mobile-live"
          ? (currentView === "mobile-live" || currentView === "live")
          : currentView === "tv-live";
        return viewMatches && currentId === tournamentId;
      };
      let received = false;
      let lastAppliedUpdatedAt = 0;
      let restFeedingV370 = false;
      let lastRestApplyV370 = 0;
      __publicLiveWatchFallbackTimer = setTimeout(() => {
        if (received || !currentPublicLiveWatchMatchesRoute()) return;
        if (viewType === "tv-live") {
          setUiSurfaceV149("tv-live");
          document.body.classList.add("tv-mode");
          app.innerHTML = `<div class="tv-wrap"><div class="empty"><div><h2>LIVE 대기중</h2><p>해당 경기의 송출 데이터가 아직 없습니다.</p><p>${escapeHtml(tournamentId)}</p></div></div><div class="tv-foot"><span>MINI4WD TOURNAMENT MAKER</span><span>${escapeHtml(mini4wdBuildLabel())}</span></div></div>`;
        } else {
          renderLiveLobbyPage();
        }
      }, 4200);

      const normalizeLivePayload = raw => {
        if (!raw) return null;
        if (raw.state && raw.state.qualifierRounds) return raw.state;
        if (raw.qualifierRounds) return raw;
        return null;
      };
      const applyLivePayload = raw => {
        if (!currentPublicLiveWatchMatchesRoute()) return;
        const payload = normalizeLivePayload(raw);
        if (!payload) return;
        const updated = Number(payload.updatedAt || raw?.updatedAt || 0) || firebaseServerNowV279();
        if (lastAppliedUpdatedAt && updated < lastAppliedUpdatedAt) return;
        lastAppliedUpdatedAt = updated;
        received = true;
        if (__publicLiveWatchFallbackTimer) {
          clearTimeout(__publicLiveWatchFallbackTimer);
          __publicLiveWatchFallbackTimer = null;
        }
        if (viewType === "tv-live") {
          tvState = payload;
          document.body.classList.add("tv-mode");
          renderTvStage();
          return;
        }
        if (viewType === "mobile-live") {
          renderTvSnapshot(payload, "mobile");
        }
      };

      const refs = [
        db.ref(`${PUBLIC_LIVE_PATH}/${tournamentId}/state`),
        db.ref(`${PUBLIC_LIVE_PATH}/${tournamentId}`)
      ];
      const watchStartedAtV370 = Date.now();
      const pollLivePayloadV268 = () => {
        if (!currentPublicLiveWatchMatchesRoute()) return;
        // v370: socket blocked (some Wi-Fi) → nothing arrives; keep the screen fed over plain HTTPS.
        if (Date.now() - watchStartedAtV370 > 4000 && (!received || Date.now() - lastRestApplyV370 > 2400)) {
          if (!received) { try { localStorage.setItem(VIEWER_LONG_POLL_KEY_V370, "1"); } catch (error) {} }
          if (!received || restFeedingV370) {
            restFeedingV370 = true;
            readPublicOverRestV370(`${PUBLIC_LIVE_PATH}/${tournamentId}`).then(raw => {
              if (raw && currentPublicLiveWatchMatchesRoute()) { lastRestApplyV370 = Date.now(); applyLivePayload(raw); }
            });
          }
        }
        const updatedRef = db.ref(`${PUBLIC_LIVE_PATH}/${tournamentId}/updatedAt`);
        const liveRef = db.ref(`${PUBLIC_LIVE_PATH}/${tournamentId}`);
        updatedRef.get()
          .then(snapshot => {
            if (!currentPublicLiveWatchMatchesRoute()) return null;
            const remoteUpdatedAt = Number(snapshot.val() || 0);
            if (lastAppliedUpdatedAt && remoteUpdatedAt && remoteUpdatedAt <= lastAppliedUpdatedAt) return null;
            return liveRef.get();
          })
          .then(snapshot => {
            if (snapshot && currentPublicLiveWatchMatchesRoute()) applyLivePayload(snapshot.val());
          })
          .catch(error => {
            console.warn("live watch poll failed", error);
          });
      };
      refs.forEach(ref => {
        const cb = snapshot => applyLivePayload(snapshot.val());
        ref.on("value", cb, error => {
          console.warn("live watch failed", error);
        });
        if (typeof __watchRefsV49 !== "undefined") __watchRefsV49.push({ ref, cb });
      });
      __publicLiveWatchPollTimerV268 = setInterval(pollLivePayloadV268, PUBLIC_LIVE_WATCH_POLL_MS_V268);
      setTimeout(pollLivePayloadV268, 700);
    }


    function renderDashboardPage() {
      setUiSurfaceV149("dashboard");
      try {
        if (!currentAuthUser) return renderLoginPage("대시보드는 로그인 후 이용할 수 있습니다.");
        if (!canViewDashboard()) return renderRestrictedPage("대시보드 권한 없음", "관리자가 대시보드 권한을 부여해야 합니다.");
        if (isAdminUser()) dashboardFilter.venue = "전체";
        document.body.classList.remove("tv-mode");
        app.innerHTML = `<div class="wrap app-shell-v212 dashboard-shell-v212"><div class="empty ui-panel-v212"><div><h2>대시보드 불러오는 중</h2><p>전체 경기장 데이터를 확인합니다.</p></div></div></div>`;
        const db = initFirebase();
        const local = loadLocalResultLogs();
        if (!db) {
          window.__dashboardProfiles = {};
          window.__dashboardLegacyUsers = {};
          window.__dashboardPublicVenues = {};
          window.__dashboardVenueDirectory = {};
          window.__dashboardRecords = local;
          renderDashboardWithRecords(local);
          return;
        }
        const profilePromise = isAdminUser()
          ? db.ref(USER_PROFILE_PATH).get().then(s => s.val() || {}).catch(error => { console.warn("dashboard profiles read failed", error); return {}; })
          : Promise.resolve(currentUserProfile ? { [currentUserProfile.uid || currentAuthUser.uid]: currentUserProfile } : {});
        const legacyUserPromise = isAdminUser()
          ? db.ref("users").get().then(s => s.val() || {}).catch(error => { console.warn("dashboard legacy users read failed", error); return {}; })
          : Promise.resolve({});
        const publicVenuePromise = db.ref(PUBLIC_VENUES_PATH).get().then(s => s.val() || {}).catch(error => { console.warn("dashboard publicVenues read failed", error); return {}; });
        const venueDirectoryPromise = db.ref(PUBLIC_VENUE_DIRECTORY_PATH).get().then(s => s.val() || {}).catch(error => { console.warn("dashboard publicVenueDirectory read failed", error); return {}; });
        const privateLogsPromise = (isAdminUser() ? db.ref(RESULT_LOGS_PATH) : db.ref(`${RESULT_LOGS_PATH}/${currentVenueId()}`)).get()
          .then(s => isAdminUser() ? flattenPrivateResultLogs(s.val() || {}) : Object.values(s.val() || {}))
          .catch(error => { console.warn("dashboard private logs read failed", error); return []; });
        const publicHistoryPromise = db.ref(PUBLIC_HISTORY_PATH).orderByChild("createdAt").limitToLast(DASHBOARD_PUBLIC_HISTORY_LIMIT).get().then(s => s.val() ? Object.values(s.val()) : [])
          .catch(error => { console.warn("dashboard public history read failed", error); return []; });
        Promise.all([privateLogsPromise, publicHistoryPromise, profilePromise, publicVenuePromise, venueDirectoryPromise, legacyUserPromise])
          .then(([privateLogs, publicHistory, profiles, publicVenues, venueDirectory, legacyUsers]) => {
            const merged = [...privateLogs, ...publicHistory, ...local].filter((item, idx, arr) => item && arr.findIndex(x => x && x.id === item.id) === idx);
            window.__dashboardProfiles = profiles || {};
            window.__dashboardLegacyUsers = legacyUsers || {};
            window.__dashboardPublicVenues = publicVenues || {};
            window.__dashboardVenueDirectory = venueDirectory || {};
            window.__dashboardRecords = merged;
            renderDashboardWithRecords(merged);
          })
          .catch(error => {
            console.warn("dashboard render failed", error);
            renderDashboardErrorV55(error.message || String(error));
          });
      } catch (error) {
        console.warn("renderDashboardPage exception", error);
        renderDashboardErrorV55(error.message || String(error));
      }
    }

    /* v55 stability fix: button audit, live sync, dashboard guard */
    function enableLiveAutoSyncV55(reason = "LIVE 동기화") {
      try {
        ensureStateDefaults();
        if (state.tournament.status !== "running") {
          persistCurrentState();
          return false;
        }
        state.settings.firebaseAutoSave = true;
        activateAutoLiveSession(false);
        state.updatedAt = firebaseServerNowV279();
        state.activeRoundIndex = activeRoundIndex;
        persistCurrentState();
        queueFirebaseSave();
        return true;
      } catch (error) {
        console.warn("enableLiveAutoSync failed", error);
        window.__mini4wdFirebaseLastError = error?.message || String(error);
        return false;
      }
    }

    function syncLiveForViewerOpenV267(reason = "live-viewer-open-v267") {
      ensureStateDefaults();
      if (state.tournament.status !== "running") return "";
      state.settings.firebaseAutoSave = true;
      const id = getWritableTournamentIdV278(state) || getCurrentTournamentId();
      state.updatedAt = firebaseServerNowV279();
      state.activeRoundIndex = activeRoundIndex;
      persistCurrentState();
      try {
        const result = syncOperatorLiveStateV269(reason);
        Promise.resolve(result).then(ok => {
          if (!ok && typeof forcePublishPublicLiveV50 === "function") forcePublishPublicLiveV50(`${reason}-fallback`);
        }).catch(error => {
          console.warn("live viewer sync failed", error);
          if (typeof forcePublishPublicLiveV50 === "function") forcePublishPublicLiveV50(`${reason}-fallback`);
        });
      } catch (error) {
        console.warn("live viewer sync failed", error);
        if (typeof forcePublishPublicLiveV50 === "function") forcePublishPublicLiveV50(`${reason}-fallback`);
      }
      return id;
    }

    function openLiveLobbyPage() {
      ensureStateDefaults();
      const liveId = syncLiveForViewerOpenV267("live-button-open-v267");
      if (!liveId && state.tournament.status === "running") enableLiveAutoSyncV55("라이브 새창");
      const route = liveId ? `#view=mobile-live&t=${encodeURIComponent(liveId)}` : "#view=live-lobby";
      const url = `${location.origin}${location.pathname}${route}`;
      return openDetachedWindowV87(url, "mini4wd_live_lobby");
    }

    function renderDashboardErrorV55(message = "대시보드 데이터를 불러오지 못했습니다.") {
      setUiSurfaceV149("dashboard");
      document.body.classList.remove("tv-mode");
      app.innerHTML = `<div class="wrap app-shell-v212 dashboard-shell-v212"><section class="card auth-card ui-panel-v212"><h2>기록 오류</h2><p class="hint">${escapeHtml(message)}</p><div class="section-toolbar"><button class="ghost" onclick="goBack()">뒤로가기</button><button class="ghost" onclick="goHome()">홈</button><button class="primary" onclick="renderDashboardPage()">다시 불러오기</button></div><p class="privacy-note">로그인 권한과 기록 읽기 설정을 확인하세요.</p></section></div>`;
    }





    /* v58 stable mobile mode selection */
    function getModeRowAnchorV57() {
      return document.querySelector('.btnrow.mode-row.three') || document.querySelector('.btnrow.mode-row') || null;
    }

    function restoreModeRowPositionV57(anchorTopBefore, fallbackY) {
      requestAnimationFrame(() => {
        const row = getModeRowAnchorV57();
        if (!row) {
          window.scrollTo({ top: fallbackY || 0, behavior: 'auto' });
          return;
        }
        const topAfter = row.getBoundingClientRect().top;
        const diff = topAfter - anchorTopBefore;
        if (Number.isFinite(diff) && Math.abs(diff) > 1) {
          window.scrollBy({ top: diff, left: 0, behavior: 'auto' });
        }
      });
    }

    function setMatchMode(mode) {
      ensureStateDefaults();
      if (state.tournament?.status === "running" && !canModifyTournamentAction("경기 방식 변경")) return;
      const row = getModeRowAnchorV57();
      const anchorTopBefore = row ? row.getBoundingClientRect().top : 0;
      const fallbackY = window.scrollY || 0;
      const sameMode = normalizeMatchMode(state.settings.matchMode) === normalizeMatchMode(mode);
      if (sameMode) {
        restoreModeRowPositionV57(anchorTopBefore, fallbackY);
        return;
      }
      if (isTournamentLocked() && !confirm('대회가 시작/종료된 상태입니다. 경기 방식을 바꾸면 기록이 꼬일 수 있습니다. 계속할까요?')) return;
      if (state.qualifierRounds.some(round => round.stages.length) || state.finalRace) {
        if (!confirm('경기 방식을 바꾸면 현재 대진표가 라운드 초기화됩니다. 계속할까요?')) return;
      }
      const currentTournament = { ...state.tournament };
      if (mode !== "ggp") delete currentTournament.ggpSeeds;
      const inputText = state.inputText;
      const previousSettings = { ...state.settings, matchMode: mode };
      if (mode === 'crow') previousSettings.laneCount = 3;
      if (mode === 'ggp') Object.assign(previousSettings, { laneCount: 5, excludeFinalists: true, forcedGroupCount: '', nextGroupSize: '' });
      state = makeInitialState(previousSettings.laneCount || 3);
      state.inputText = inputText;
      state.tournament = currentTournament;
      state.settings = { ...state.settings, ...previousSettings, matchMode: mode };
      state.qualifierRounds = makeQualifierRounds(state.settings.laneCount, mode);
      state.finalRace = null;
      activeRoundIndex = 0;
      saveLiveState();
      renderOperator();
      restoreModeRowPositionV57(anchorTopBefore, fallbackY);
    }

    /* v135 active tournament backup loader + 60-minute auto close */
    (function installV135ActiveBackupAndAutoClose(){
      if (window.__mini4wdActiveBackupRuntimeInstalled) return;
      window.__mini4wdActiveBackupRuntimeInstalled = true;
      const AUTO_CLOSE_MS_V135 = 60 * 60 * 1000;
      const AUTO_CLOSE_PUBLISH_LEASE_MS_V278 = 10000;
      let activeListV135 = [];
      let activeListLoadingV135 = false;
      let activeListErrorV135 = "";
      let autoCloseBusyV135 = false;
      let remotePendingRecoveryBusyV278 = false;
      let remotePendingRecoveryTimerV278 = null;
      const remoteAutoCloseRetryTimersV278 = new Map();
      const remoteFinishSyncRetryTimersV278 = new Map();

      function nowV135(){ return firebaseServerNowV279(); }
      function elapsedTextV135(ms){
        const minutes = Math.max(0, Math.floor((Number(ms) || 0) / 60000));
        if (minutes < 60) return `${minutes}분 전`;
        const hours = Math.floor(minutes / 60);
        const rest = minutes % 60;
        return rest ? `${hours}시간 ${rest}분 전` : `${hours}시간 전`;
      }
      function currentVenueKeyV135(){
        try { return normalizeKey(currentVenueId() || currentVenueName() || ""); }
        catch (error) { return ""; }
      }
      function stateVenueKeysV135(sourceState){
        const t = sourceState?.tournament || {};
        return [t.venueId, t.venue, t.venueName].filter(Boolean).map(v => normalizeKey(v));
      }
      function isSameVenueV135(sourceState){
        const currentKey = currentVenueKeyV135();
        if (!currentKey) return false;
        return stateVenueKeysV135(sourceState).includes(currentKey);
      }
      function tournamentLastAtV135(record){
        const stateValue = record?.state || record || {};
        const protocolVersion = Number(
          record?.protocolVersion
          || stateValue?.remoteWriteProtocolV279
          || stateValue?.tournament?.remoteWriteProtocolV279
          || 0
        );
        const authoritativeUpdatedAt = Number(record?.updatedAt ?? stateValue?.updatedAt ?? 0);
        if (
          protocolVersion >= RTDB_WRITE_PROTOCOL_V279
          && Number.isFinite(authoritativeUpdatedAt)
          && authoritativeUpdatedAt > 0
        ) return authoritativeUpdatedAt;
        const candidates = [stateValue.updatedAt, record?.updatedAt, stateValue.tournament?.updatedAt, stateValue.tournament?.startedAtISO];
        let latest = 0;
        for (const item of candidates) {
          if (!item) continue;
          const numberValue = Number(item);
          if (Number.isFinite(numberValue) && numberValue > 0) {
            latest = Math.max(latest, numberValue);
            continue;
          }
          const parsed = Date.parse(item);
          if (Number.isFinite(parsed)) latest = Math.max(latest, parsed);
        }
        return latest;
      }
      function activeRoundLabelV135(sourceState){
        try {
          const rounds = sourceState.qualifierRounds || [];
          const idx = Math.max(0, Math.min(Number(sourceState.activeRoundIndex || 0), Math.max(0, rounds.length - 1)));
          const round = rounds[idx];
          if (!round) return "라운드 미생성";
          const currentStage = (round.stages || [])[Math.max(0, (round.stages || []).length - 1)];
          return currentStage ? `${round.title || "라운드"} · ${currentStage.name || "진행중"}` : `${round.title || "라운드"} · 대기`;
        } catch (error) { return "-"; }
      }
      function activeTournamentEntryV135(id, raw){
        const sourceState = raw?.state || raw || {};
        const status = sourceState?.tournament?.status || raw?.status || "draft";
        const protocolVersion = Number(
          raw?.protocolVersion
          || sourceState?.remoteWriteProtocolV279
          || sourceState?.tournament?.remoteWriteProtocolV279
          || 0
        );
        const lastAt = tournamentLastAtV135(raw);
        const publishPending = status === "finished" && sourceState?.tournament?.autoClosePublishPending === true;
        const finishSyncPending = status === "finished" && sourceState?.tournament?.finishSyncPending === true;
        const participants = (() => {
          try { return String(participantInputTextV274(sourceState) || "").split(/\n+/).map(v => v.trim()).filter(Boolean).length; }
          catch (error) { return 0; }
        })();
        return {
          id,
          state: sourceState,
          status,
          lastAt,
          participants,
          publishPending,
          finishSyncPending,
          protocolVersion,
          legacyReadOnly: protocolVersion < RTDB_WRITE_PROTOCOL_V279
        };
      }
      function activeTournamentLabelV135(entry){
        const t = entry.state?.tournament || {};
        const name = t.name || entry.state?.tournamentName || "대회명 미입력";
        const klass = t.raceClass || "오픈";
        const venue = t.venue || t.venueName || "경기장";
        return `${venue} · ${name} · ${klass}`;
      }
      function activeTournamentMetaV135(entry){
        if (entry.legacyReadOnly) return `${entry.participants || 0}명 · 구버전 기록(읽기 전용)`;
        if (entry.publishPending) return `${entry.participants || 0}명 · 종료 공개 동기화 재시도 대기`;
        if (entry.finishSyncPending) return `${entry.participants || 0}명 · 대회 종료 저장 재시도 대기`;
        const passed = entry.lastAt ? nowV135() - entry.lastAt : 0;
        const stale = entry.lastAt && passed >= AUTO_CLOSE_MS_V135;
        return `${entry.participants || 0}명 · ${activeRoundLabelV135(entry.state)} · 마지막 변경 ${entry.lastAt ? elapsedTextV135(passed) : "-"}${stale ? " · 자동종료 대상" : ""}`;
      }

      function scopedTournamentQueryV279(db) {
        const ref = db.ref("tournaments");
        if (isAdminUser()) return ref;
        return ref.orderByChild("venueId").equalTo(currentVenueKeyV135());
      }

      async function fetchActiveTournamentEntriesV135({ closeStale = false } = {}){
        const db = initFirebase();
        if (!db || !currentAuthUser) throw new Error("로그인 상태가 필요합니다.");
        const snap = await scopedTournamentQueryV279(db).get();
        const raw = snap.val() || {};
        const scopedEntries = Object.entries(raw).map(([id, value]) => activeTournamentEntryV135(id, value))
          .filter(entry => isSameVenueV135(entry.state) || isAdminUser())
          .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
        const entries = scopedEntries.filter(entry => entry.status === "running" || entry.publishPending || entry.finishSyncPending);
        if (closeStale) {
          let attemptedClose = false;
          for (const entry of scopedEntries.filter(item => !item.legacyReadOnly && item.finishSyncPending)) {
            attemptedClose = true;
            await repairRemoteFinishedSyncV278(entry.id, entry.state);
          }
          for (const entry of scopedEntries.filter(item => !item.legacyReadOnly && item.publishPending)) {
            attemptedClose = true;
            await closeRemoteTournamentV135(entry.id, entry.state, entry.state?.tournament?.autoCloseReason || "자동 종료 공개 동기화 재시도");
          }
          for (const entry of entries) {
            if (!entry.legacyReadOnly && entry.status === "running" && entry.lastAt && nowV135() - entry.lastAt >= AUTO_CLOSE_MS_V135) {
              attemptedClose = true;
              await closeRemoteTournamentV135(entry.id, entry.state, "60분 무변화 자동 종료");
            }
          }
          if (attemptedClose) {
            const snap2 = await scopedTournamentQueryV279(db).get();
            const raw2 = snap2.val() || {};
            return Object.entries(raw2).map(([id, value]) => activeTournamentEntryV135(id, value))
              .filter(entry => entry.status === "running" || entry.publishPending || entry.finishSyncPending)
              .filter(entry => isSameVenueV135(entry.state) || isAdminUser())
              .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
          }
        }
        return entries;
      }

      async function recoverRemotePendingFinishesV278(){
        if (remotePendingRecoveryBusyV278 || !currentAuthUser || !document.body.classList.contains("ui-page-operator")) return false;
        const db = initFirebase();
        if (!db) return false;
        remotePendingRecoveryBusyV278 = true;
        try {
          const snap = await scopedTournamentQueryV279(db).get();
          const records = snap.val() || {};
          const pendingEntries = Object.entries(records)
            .map(([id, value]) => activeTournamentEntryV135(id, value))
            .filter(entry => !entry.legacyReadOnly && (entry.finishSyncPending || entry.publishPending) && (isSameVenueV135(entry.state) || isAdminUser()));
          for (const entry of pendingEntries) {
            if (entry.finishSyncPending) await repairRemoteFinishedSyncV278(entry.id, entry.state);
            if (entry.publishPending) await closeRemoteTournamentV135(entry.id, entry.state, entry.state?.tournament?.autoCloseReason || "자동 종료 공개 동기화 재시도");
          }
          return true;
        } catch (error) {
          console.warn("v278 background pending-finish recovery failed", error);
          return false;
        } finally {
          remotePendingRecoveryBusyV278 = false;
        }
      }

      function scheduleRemotePendingRecoveryV278(delay = 250){
        clearTimeout(remotePendingRecoveryTimerV278);
        remotePendingRecoveryTimerV278 = setTimeout(() => {
          remotePendingRecoveryTimerV278 = null;
          recoverRemotePendingFinishesV278();
        }, delay);
      }
      function remoteRecordWithStateV278(currentRecord, nextState){
        return tournamentRecordWithStateV278(currentRecord, nextState);
      }

      function makeRemoteFinishedPublicLiveV278(id, privateState, reason){
        const publicState = makePublicStatePayload(privateState);
        return {
          protocolVersion: RTDB_WRITE_PROTOCOL_V279,
          id,
          liveSignature: privateState?.tournament?.liveSignature || id,
          registryGeneration: String(privateState?.tournament?.activeRegistryGeneration || ""),
          venueId: publicState.tournament?.venueId || "",
          venueName: publicState.tournament?.venue || "",
          tournamentName: publicState.tournament?.name || "대회명 미입력",
          raceClass: publicState.tournament?.raceClass || "오픈",
          status: "finished",
          live: false,
          liveKeyLabel: `${publicState.tournament?.venue || ""} · ${publicState.tournament?.name || "대회명 미입력"}`,
          updatedAt: publicState.updatedAt,
          expectedRunningUpdatedAtV278: Number(
            privateState?.tournament?.finishSyncPreviousUpdatedAt
            || privateState?.tournament?.autoClosePreviousUpdatedAt
            || 0
          ) || 0,
          terminalAttemptIdV278: terminalAttemptIdentityV278(privateState),
          state: publicState,
          syncReason: reason
        };
      }

      function mergeNewerPublicRunningStateV278(privateState, publicPayload){
        const incoming = publicPayload?.state || publicPayload || {};
        if (!privateState || liveFreshStatusV272(publicPayload) !== "running") return privateState;
        const clone = value => {
          try { return JSON.parse(JSON.stringify(value)); }
          catch (error) { return value; }
        };
        const merged = normalizeImportedState(clone(privateState));
        // A full broadcast represents the whole bracket. RTDB drops nulls and
        // empty collections, including all results cleared by an undo.
        const fullBracket = incoming.remoteWriteProtocolV279 === RTDB_WRITE_PROTOCOL_V279
          && Array.isArray(incoming.qualifierRounds) && Boolean(incoming.settings && incoming.tournament && incoming.broadcast);
        const publicToPrivateId = new Map();
        const privatePlayersById = new Map();
        const privateIdsByIdentity = new Map();
        const legacyPublicIdentities = new Map();
        const privateToPublicId = ensurePublicParticipantAliasesV278(merged);
        privateToPublicId.forEach((publicId, privateId) => publicToPrivateId.set(publicId, privateId));

        const identityKey = player => {
          if (!player || player.isEmptyLane) return "";
          const display = String(player.nickname || player.name || "").trim().toLocaleLowerCase("ko-KR");
          const team = String(player.team || "").trim().toLocaleLowerCase("ko-KR");
          if (!display || display === "참가자" || display === "빈 레인") return "";
          return `${display}\u0000${team}`;
        };
        const rememberPrivatePlayer = player => {
          if (!player || player.isEmptyLane) return;
          const privateId = String(player.id || "");
          if (!privateId) return;
          if (!privatePlayersById.has(privateId)) privatePlayersById.set(privateId, player);
          const key = identityKey(player);
          if (!key) return;
          const ids = privateIdsByIdentity.get(key) || new Set();
          ids.add(privateId);
          privateIdsByIdentity.set(key, ids);
        };
        const rememberPublicPlayer = player => {
          if (!player || player.isEmptyLane) return;
          const publicId = String(player.id || "");
          if (!/^pub-\d+$/.test(publicId) || publicToPrivateId.has(publicId)) return;
          const key = identityKey(player);
          if (!key) return;
          const identities = legacyPublicIdentities.get(publicId) || new Set();
          identities.add(key);
          legacyPublicIdentities.set(publicId, identities);
        };
        const visitParticipantState = (source, visitor) => {
          (source?.qualifierRounds || []).forEach(round => {
            (round?.stages || []).forEach(stage => {
              (stage?.groups || []).forEach(group => (group?.slots || []).forEach(visitor));
              (stage?.pointTreeRanking || []).forEach(visitor);
              (stage?.pointFinalSource || []).forEach(visitor);
            });
            visitor(round?.finalist);
            (round?.crowFinalists || []).forEach(visitor);
            (round?.ggpFinalists || []).forEach(visitor);
          });
          (source?.finalRace?.groups || []).forEach(group => (group?.slots || []).forEach(visitor));
          (source?.finalRace?.semiGroups || []).forEach(group => (group?.slots || []).forEach(visitor));
          (source?.finalRace?.group?.slots || []).forEach(visitor);
        };
        visitParticipantState(privateState, rememberPrivatePlayer);
        visitParticipantState(incoming, rememberPublicPlayer);
        legacyPublicIdentities.forEach((identities, publicId) => {
          if (identities.size !== 1) return;
          const [key] = identities;
          const privateIds = privateIdsByIdentity.get(key);
          if (privateIds?.size === 1) publicToPrivateId.set(publicId, [...privateIds][0]);
        });
        const privateIdFor = publicId => {
          const key = String(publicId || "");
          const known = publicToPrivateId.get(key);
          if (known) return known;
          // A v278 public racer that is genuinely absent from the stale private
          // copy has no recoverable PII by design. Preserve its opaque identity
          // (and alias) instead of assigning it to an existing racer by index.
          if (/^pub-[0-9a-f]{24}$/i.test(key)) {
            publicToPrivateId.set(key, key);
            const aliases = merged.tournament.publicParticipantAliases || (merged.tournament.publicParticipantAliases = []);
            if (!aliases.some(alias => alias?.privateId === key || alias?.publicId === key)) {
              aliases.push({ privateId: key, publicId: key });
            }
          }
          return key;
        };
        const rehydratePlayer = publicPlayer => {
          if (!publicPlayer) return publicPlayer;
          if (publicPlayer.isEmptyLane) {
            return {
              id: String(publicPlayer.id || `empty-${publicPlayer.lane || "lane"}`),
              lane: publicPlayer.lane || null,
              name: "빈 레인",
              team: "",
              isEmptyLane: true
            };
          }
          const privateId = privateIdFor(publicPlayer.id);
          const privatePlayer = privatePlayersById.get(privateId);
          const next = privatePlayer ? { ...privatePlayer } : {
            id: privateId,
            name: publicPlayer.name || "참가자",
            nickname: publicPlayer.nickname || publicPlayer.name || "참가자",
            team: publicPlayer.team || ""
          };
          if (Object.prototype.hasOwnProperty.call(publicPlayer, "lane")) next.lane = publicPlayer.lane;
          if (Object.prototype.hasOwnProperty.call(publicPlayer, "ggpRank")) next.ggpRank = publicPlayer.ggpRank;
          if (Object.prototype.hasOwnProperty.call(publicPlayer, "crowRank")) next.crowRank = publicPlayer.crowRank;
          if (Object.prototype.hasOwnProperty.call(publicPlayer, "sourceRoundIndex")) next.sourceRoundIndex = publicPlayer.sourceRoundIndex;
          return next;
        };
        const rehydratePointSummary = publicPlayer => {
          const privatePlayer = rehydratePlayer(publicPlayer) || {};
          return { ...privatePlayer, total: Number(publicPlayer?.total || 0) };
        };
        const mergeGroup = (privateGroup = {}, publicGroup = {}) => {
          const next = { ...privateGroup, ...publicGroup };
          if (fullBracket) {
            next.advanceIds = [];
            next.points = {};
            next.slots = [];
            if (!Object.hasOwn(publicGroup, "confirmationOrder")) delete next.confirmationOrder;
          }
          if (Array.isArray(publicGroup.slots)) next.slots = publicGroup.slots.map(rehydratePlayer);
          if (Array.isArray(publicGroup.advanceIds)) next.advanceIds = publicGroup.advanceIds.map(privateIdFor);
          if (publicGroup.points && typeof publicGroup.points === "object") {
            next.points = Object.fromEntries(Object.entries(publicGroup.points).map(([id, value]) => [privateIdFor(id), value]));
          }
          return next;
        };
        const matchingNode = (nodes, node, index) => node.id ? nodes?.find(item => item?.id === node.id) : nodes?.[index];
        const mergeGroups = (privateGroups = [], publicGroups = []) => publicGroups.map((group, index) =>
          mergeGroup(matchingNode(privateGroups, group, index), group));
        const mergeStage = (privateStage = {}, publicStage = {}) => {
          const next = { ...privateStage, ...publicStage };
          if (Array.isArray(publicStage.resultEntryIds)) next.resultEntryIds = publicStage.resultEntryIds.map(privateIdFor);
          else delete next.resultEntryIds;
          if (fullBracket && !Object.hasOwn(publicStage, "qualificationOrder")) delete next.qualificationOrder;
          if (fullBracket && !publicStage.groups) next.groups = [];
          if (Array.isArray(publicStage.groups)) next.groups = mergeGroups(privateStage.groups || [], publicStage.groups);
          if (Array.isArray(publicStage.pointTreeRanking)) next.pointTreeRanking = publicStage.pointTreeRanking.map(rehydratePointSummary);
          if (Array.isArray(publicStage.pointFinalSource)) next.pointFinalSource = publicStage.pointFinalSource.map(rehydratePointSummary);
          return next;
        };
        const mergeRound = (privateRound = {}, publicRound = {}) => {
          const next = { ...privateRound, ...publicRound };
          if (fullBracket || Array.isArray(publicRound.stages)) {
            next.stages = (publicRound.stages || []).map((stage, index) =>
              mergeStage(matchingNode(privateRound.stages, stage, index), stage));
          }
          if (fullBracket && !publicRound.stagePlan) next.stagePlan = [];
          if (fullBracket || Object.hasOwn(publicRound, "finalist")) next.finalist = rehydratePlayer(publicRound.finalist) || null;
          if (fullBracket || Array.isArray(publicRound.ggpFinalists)) next.ggpFinalists = (publicRound.ggpFinalists || []).map(rehydratePlayer);
          if (fullBracket || Array.isArray(publicRound.crowFinalists)) next.crowFinalists = (publicRound.crowFinalists || []).map(rehydratePlayer);
          return next;
        };

        if (incoming.settings) merged.settings = { ...(merged.settings || {}), ...incoming.settings };
        merged.tournament = {
          ...(merged.tournament || {}),
          ...(incoming.tournament || {}),
          status: "running",
          activeRegistryGeneration: String(publicPayload?.registryGeneration || merged.tournament?.activeRegistryGeneration || "")
        };
        if (Object.prototype.hasOwnProperty.call(incoming, "activeRoundIndex")) merged.activeRoundIndex = Number(incoming.activeRoundIndex || 0);
        if (incoming.broadcast) merged.broadcast = { ...(merged.broadcast || {}), ...incoming.broadcast };
        if (Array.isArray(incoming.qualifierRounds)) {
          merged.qualifierRounds = incoming.qualifierRounds.map((round, index) =>
            mergeRound(matchingNode(merged.qualifierRounds, round, index), round));
        }
        if (fullBracket || Object.hasOwn(incoming, "finalRace")) {
          if (!incoming.finalRace) merged.finalRace = null;
          else {
            const previous = merged.finalRace;
            const privateFinal = previous?.id === incoming.finalRace.id && previous?.type === incoming.finalRace.type ? previous || {} : {};
            merged.finalRace = { ...privateFinal, ...incoming.finalRace };
            if (fullBracket) {
              for (const key of ["group", "groups", "semiGroups"]) {
                if (!incoming.finalRace[key]) delete merged.finalRace[key];
              }
            }
            if (Array.isArray(incoming.finalRace.groups)) {
              merged.finalRace.groups = mergeGroups(privateFinal.groups || [], incoming.finalRace.groups);
            }
            if (Array.isArray(incoming.finalRace.semiGroups)) merged.finalRace.semiGroups = mergeGroups(previous?.semiGroups || previous?.groups, incoming.finalRace.semiGroups);
            if (incoming.finalRace.group) merged.finalRace.group = mergeGroup(privateFinal.group || {}, incoming.finalRace.group);
          }
        }
        merged.updatedAt = Math.max(Number(privateState.updatedAt || 0), liveFreshTimestampV272(publicPayload)) || nowV135();
        return merged;
      }
      try { window.__mini4wdMergeNewerPublicRunningStateV278 = mergeNewerPublicRunningStateV278; } catch (error) {}

      async function ensureActiveRegistryForRunningV278(db, id, sourceState, publicRunningPayload = null){
        const tournament = sourceState?.tournament || {};
        const venueId = normalizeOptionalKeyV278(tournament.venueId || tournament.venue || tournament.venueName);
        if (!venueId) return { committed: false, conflict: false, reason: "missing-venue", venueId: "" };
        const ref = db.ref(`activeTournaments/${venueId}`);
        let resolvedGeneration = "";
        const publicGeneration = String(publicRunningPayload?.registryGeneration || "");
        const privateGeneration = String(tournament.activeRegistryGeneration || "");
        const sourceGenerationCompatible = publicRunningPayload == null
          || (!publicGeneration && !privateGeneration)
          || Boolean(publicGeneration && privateGeneration && publicGeneration === privateGeneration);
        if (!sourceGenerationCompatible) {
          return {
            committed: false,
            conflict: false,
            generationConflict: true,
            active: null,
            venueId,
            registryGeneration: ""
          };
        }
        const sourceGeneration = publicGeneration || privateGeneration;
        const result = await ref.transaction(current => {
          if (current?.status === "running" && current?.tournamentId) {
            if (current.tournamentId !== id) {
              return;
            }
            const currentGeneration = String(current.registryGeneration || "");
            const generationCompatible = (!sourceGeneration && !currentGeneration)
              || Boolean(sourceGeneration && currentGeneration && sourceGeneration === currentGeneration);
            if (!generationCompatible) return;
            resolvedGeneration = sourceGeneration || currentGeneration;
          } else {
            // Keep all-legacy records all-legacy. Promoting only the private and
            // active roots would make strict freshness reject the unchanged
            // generation-less public root forever.
            resolvedGeneration = sourceGeneration;
          }
          return {
            protocolVersion: RTDB_WRITE_PROTOCOL_V279,
            venueId,
            venueName: tournament.venue || tournament.venueName || "",
            tournamentId: id,
            registryGeneration: resolvedGeneration,
            tournamentName: tournament.name || "",
            raceClass: tournament.raceClass || "오픈",
            status: "running",
            fenceToken: liveWriteFenceV278(sourceState),
            fenceSequence: liveWriteFenceSequenceV278(sourceState),
            uid: currentAuthUser?.uid || "",
            email: currentAuthUser?.email || "",
            updatedAt: firebase.database.ServerValue.TIMESTAMP
          };
        });
        const active = result?.snapshot?.val ? result.snapshot.val() : null;
        const committed = Boolean(result?.committed);
        const activeGeneration = String(active?.registryGeneration || "");
        const conflict = Boolean(!committed && active?.status === "running" && active?.tournamentId && active.tournamentId !== id);
        const generationConflict = Boolean(
          !committed
          && active?.status === "running"
          && active?.tournamentId === id
          && !((!sourceGeneration && !activeGeneration)
            || Boolean(sourceGeneration && activeGeneration && sourceGeneration === activeGeneration))
        );
        return {
          committed,
          conflict,
          generationConflict,
          active,
          venueId,
          registryGeneration: resolvedGeneration || String(active?.registryGeneration || "")
        };
      }
      try { window.__mini4wdEnsureActiveRegistryForRunningV278 = ensureActiveRegistryForRunningV278; } catch (error) {}

      async function retireSupersededPublicRunningV278(db, id, expectedFreshAt = 0){
        const result = await db.ref(`${PUBLIC_LIVE_PATH}/${id}`).transaction(current => {
          if (!current) return null;
          if (liveFreshStatusV272(current) !== "running") return;
          const currentAt = liveFreshTimestampV272(current);
          if (expectedFreshAt && currentAt > expectedFreshAt) return;
          return null;
        });
        if (result?.committed) return true;
        const current = result?.snapshot?.val ? result.snapshot.val() : null;
        return !current || liveFreshStatusV272(current) === "finished";
      }

      async function retireDivergentTerminalPendingV278(recordRef, options = {}){
        const kind = options.kind === "auto-close" ? "auto-close" : "finish";
        const pendingKey = kind === "auto-close" ? "autoClosePublishPending" : "finishSyncPending";
        const publisherTokenKey = kind === "auto-close" ? "autoClosePublisherToken" : "finishSyncPublisherToken";
        const publisherAtKey = kind === "auto-close" ? "autoClosePublisherAt" : "finishSyncPublisherAt";
        const errorKey = kind === "auto-close" ? "autoClosePublishError" : "finishSyncError";
        try {
          const result = await runExistingServerValueTransactionV289(recordRef, currentRecord => {
            const currentState = currentRecord?.state || currentRecord;
            const tournament = currentState?.tournament || {};
            if (tournament.status !== "finished" || tournament[pendingKey] !== true) return;
            if (String(tournament[publisherTokenKey] || "") !== String(options.publisherToken || "")) return;
            if (
              kind === "auto-close"
              && String(tournament.autoCloseAttemptId || "") !== String(options.attemptId || "")
            ) return;
            const privateAttemptId = terminalAttemptIdentityV278(currentState);
            if (options.privateAttemptId && privateAttemptId !== String(options.privateAttemptId)) return;
            const nextState = {
              ...currentState,
              tournament: {
                ...tournament,
                [pendingKey]: false,
                [publisherTokenKey]: "",
                [publisherAtKey]: 0,
                [errorKey]: "공개 LIVE에 다른 종료 시도가 이미 확정되어 자동 재시도를 중단했습니다.",
                terminalSyncConflictV278: {
                  kind,
                  reason: "divergent-terminal-public",
                  privateAttemptId,
                  publicAttemptId: String(options.publicAttemptId || ""),
                  publicUpdatedAt: Number(options.publicUpdatedAt || 0),
                  detectedAt: new Date().toISOString()
                }
              }
            };
            return remoteRecordWithStateV278(currentRecord, nextState);
          });
          if (result?.committed) return true;
          const record = result?.snapshot?.val ? result.snapshot.val() : null;
          const finalState = record?.state || record;
          return Boolean(finalState?.tournament?.status === "finished" && finalState?.tournament?.[pendingKey] !== true);
        } catch (error) {
          console.warn("v278 divergent terminal retirement failed", error);
          return false;
        }
      }

      function scheduleRemoteFinishedSyncRetryV278(id){
        if (!id || remoteFinishSyncRetryTimersV278.has(id)) return;
        const timer = setTimeout(async () => {
          remoteFinishSyncRetryTimersV278.delete(id);
          try {
            const db = initFirebase();
            if (!db || !currentAuthUser) return;
            const snap = await db.ref(`tournaments/${id}`).get();
            const record = snap.val();
            const pendingState = record?.state || record;
            if (pendingState?.tournament?.finishSyncPending === true) {
              const completed = await repairRemoteFinishedSyncV278(id, pendingState);
              if (!completed) scheduleRemoteFinishedSyncRetryV278(id);
            }
          } catch (error) {
            console.warn("v278 remote finished-sync retry failed", error);
            scheduleRemoteFinishedSyncRetryV278(id);
          }
        }, 15000);
        remoteFinishSyncRetryTimersV278.set(id, timer);
      }

      async function rollbackRemoteFinishedSyncV278(recordRef, publisherToken, newerPublicRunning){
        const rollback = await runExistingServerValueTransactionV289(recordRef, currentRecord => {
          const currentState = currentRecord?.state || currentRecord;
          const currentTournament = currentState?.tournament || {};
          if (currentTournament.status !== "finished" || currentTournament.finishSyncPending !== true || currentTournament.finishSyncPublisherToken !== publisherToken) return;
          const mergedRunningState = mergeNewerPublicRunningStateV278(currentState, newerPublicRunning);
          const tournament = mergedRunningState?.tournament || currentTournament;
          const {
            finishSyncPending,
            finishSyncError,
            finishSyncPublisherToken,
            finishSyncPublisherAt,
            finishSyncPreviousUpdatedAt,
            finishSyncPreviousEndedAtISO,
            finishSyncPreviousEndedAtDisplay,
            finishSyncPreviousLiveStopped,
            finishSyncPreviousFirebaseAutoSave,
            finishSyncTerminalUpdatedAt,
            finishSyncRecord,
            autoClosed,
            autoCloseReason,
            autoClosedAt,
            ...restoredTournament
          } = tournament;
          const nextState = {
            ...mergedRunningState,
            settings: {
              ...(mergedRunningState.settings || {}),
              firebaseAutoSave: finishSyncPreviousFirebaseAutoSave !== false
            },
            tournament: {
              ...restoredTournament,
              status: "running",
              endedAtISO: finishSyncPreviousEndedAtISO || "",
              endedAtDisplay: finishSyncPreviousEndedAtDisplay || "",
              liveStopped: Boolean(finishSyncPreviousLiveStopped)
            },
            // The newer running public value represents a resume/activity
            // signal. Carry its freshness into private state so the next
            // stale scan cannot immediately auto-close it again.
            updatedAt: Math.max(
              Number(finishSyncPreviousUpdatedAt || 0),
              Number(mergedRunningState.updatedAt || 0),
              liveFreshTimestampV272(newerPublicRunning)
            ) || nowV135()
          };
          return remoteRecordWithStateV278(currentRecord, nextState);
        });
        return rollback;
      }

      async function repairRemoteFinishedSyncV278(id, sourceState){
        const db = initFirebase();
        if (!db || !id || !sourceState) return false;
        if (!await refreshFirebaseServerTimeOffsetV279(db)) {
          scheduleRemoteFinishedSyncRetryV278(id);
          return false;
        }
        const recordRef = db.ref(`tournaments/${id}`);
        const publisherToken = `finish-publisher-${nowV135()}-${Math.random().toString(36).slice(2, 10)}`;
        let claimBlocked = false;
        let claim = null;
        try {
          claim = await runExistingServerValueTransactionV289(recordRef, currentRecord => {
            const currentState = currentRecord?.state || currentRecord;
            const tournament = currentState?.tournament || {};
            if (tournament.status !== "finished" || tournament.finishSyncPending !== true) return;
            const claimedAt = Number(tournament.finishSyncPublisherAt || 0);
            const claimNow = nowV135();
            const claimedByOther = tournament.finishSyncPublisherToken
              && tournament.finishSyncPublisherToken !== publisherToken
              && claimedAt
              && claimNow >= claimedAt
              && claimNow - claimedAt < AUTO_CLOSE_PUBLISH_LEASE_MS_V278;
            if (claimedByOther) {
              claimBlocked = true;
              return;
            }
            const nextState = {
              ...currentState,
              tournament: {
                ...tournament,
                finishSyncPublisherToken: publisherToken,
                finishSyncPublisherAt: claimNow
              }
            };
            return remoteRecordWithStateV278(currentRecord, nextState);
          });
        } catch (error) {
          console.warn("v278 remote finished-sync claim failed", error);
          scheduleRemoteFinishedSyncRetryV278(id);
          return false;
        }
        if (!claim?.committed) {
          if (claimBlocked) scheduleRemoteFinishedSyncRetryV278(id);
          return false;
        }
        const claimedRecord = claim.snapshot?.val();
        const claimedState = claimedRecord?.state || claimedRecord;
        if (!claimedState || claimedState?.tournament?.finishSyncPublisherToken !== publisherToken) return false;
        const publicLive = makeRemoteFinishedPublicLiveV278(id, claimedState, "finish-sync-repair-v278");
        try {
          await writeFreshLiveValueV272(db, `${PUBLIC_LIVE_PATH}/${id}`, publicLive, "finish-sync-repair-v278");
        } catch (error) {
          const currentPublicStatus = liveFreshStatusV272(error?.currentValue);
          let newerRunningSuperseded = false;
          if (error?.code === "FRESH_LIVE_REJECTED_V278" && currentPublicStatus === "running") {
            try {
               const freshPublicAt = liveFreshTimestampV272(error.currentValue);
               const registry = await ensureActiveRegistryForRunningV278(db, id, claimedState, error.currentValue);
               if (registry.generationConflict) {
                 scheduleRemoteFinishedSyncRetryV278(id);
                 return false;
               }
               if (registry.conflict) {
                 const retired = await retireSupersededPublicRunningV278(db, id, freshPublicAt);
                if (!retired) {
                  scheduleRemoteFinishedSyncRetryV278(id);
                  return false;
                }
                // A different tournament already owns the venue. Keep this
                // tournament terminal and remove its superseded public runner.
                newerRunningSuperseded = true;
              } else if (!registry.committed) {
                scheduleRemoteFinishedSyncRetryV278(id);
                return false;
               } else {
                 const rollbackPayload = {
                   ...(error.currentValue || {}),
                   registryGeneration: registry.registryGeneration || error.currentValue?.registryGeneration || ""
                 };
                 const rollback = await rollbackRemoteFinishedSyncV278(recordRef, publisherToken, rollbackPayload);
                if (!rollback?.committed) {
                  scheduleRemoteFinishedSyncRetryV278(id);
                  return false;
                }
                const retryTimer = remoteFinishSyncRetryTimersV278.get(id);
                if (retryTimer) clearTimeout(retryTimer);
                remoteFinishSyncRetryTimersV278.delete(id);
                return false;
              }
            } catch (rollbackError) {
              console.warn("v278 remote finished-sync freshness rollback failed", rollbackError);
              scheduleRemoteFinishedSyncRetryV278(id);
              return false;
            }
          }
          const sameTerminalAttempt = Boolean(
            currentPublicStatus === "finished"
            && terminalAttemptIdentityV278(error?.currentValue) === terminalAttemptIdentityV278(publicLive)
          );
          if (currentPublicStatus === "finished" && !sameTerminalAttempt && !newerRunningSuperseded) {
            const retiredConflict = await retireDivergentTerminalPendingV278(recordRef, {
              kind: "finish",
              publisherToken,
              privateAttemptId: terminalAttemptIdentityV278(claimedState),
              publicAttemptId: terminalAttemptIdentityV278(error?.currentValue),
              publicUpdatedAt: liveFreshTimestampV272(error?.currentValue)
            });
            if (!retiredConflict) {
              scheduleRemoteFinishedSyncRetryV278(id);
              return false;
            }
            const retryTimer = remoteFinishSyncRetryTimersV278.get(id);
            if (retryTimer) clearTimeout(retryTimer);
            remoteFinishSyncRetryTimersV278.delete(id);
            const activeVenueId = claimedState.tournament?.venueId || claimedState.tournament?.venue || claimedState.tournament?.venueName || "";
            if (activeVenueId && typeof cleanupActiveTournamentForVenueV151 === "function") {
              cleanupActiveTournamentForVenueV151(activeVenueId).catch(cleanupError => console.warn("v151 divergent finish cleanup skipped", cleanupError));
            }
            return true;
          }
          if (!sameTerminalAttempt && !newerRunningSuperseded) {
            console.warn("v278 remote finished-sync public repair failed", error);
            scheduleRemoteFinishedSyncRetryV278(id);
            return false;
          }
        }
        try {
          await publishFinishedTournamentRecordV278(db, claimedState?.tournament?.finishSyncRecord || null);
        } catch (error) {
          console.warn("v278 remote finished result publication failed", error);
          scheduleRemoteFinishedSyncRetryV278(id);
          return false;
        }
        let finalized = null;
        try {
          finalized = await runExistingServerValueTransactionV289(recordRef, currentRecord => {
            const currentState = currentRecord?.state || currentRecord;
            const tournament = currentState?.tournament || {};
            if (tournament.status !== "finished" || tournament.finishSyncPending !== true || tournament.finishSyncPublisherToken !== publisherToken) return;
            const {
              finishSyncPreviousUpdatedAt,
              finishSyncPreviousEndedAtISO,
              finishSyncPreviousEndedAtDisplay,
              finishSyncPreviousLiveStopped,
              finishSyncPreviousFirebaseAutoSave,
              finishSyncTerminalUpdatedAt,
              finishSyncPublisherToken,
              finishSyncPublisherAt,
              finishSyncRecord,
              ...finishedTournament
            } = tournament;
            const nextState = {
              ...currentState,
              tournament: {
                ...finishedTournament,
                finishSyncPending: false,
                finishSyncError: ""
              }
            };
            return remoteRecordWithStateV278(currentRecord, nextState);
          });
        } catch (error) {
          console.warn("v278 remote finished-sync finalize failed", error);
        }
        const finalizedRecord = finalized?.snapshot?.val ? finalized.snapshot.val() : null;
        const finalizedState = finalizedRecord?.state || finalizedRecord;
        const finalizeComplete = Boolean(finalized?.committed || (finalizedState?.tournament?.status === "finished" && finalizedState?.tournament?.finishSyncPending !== true));
        if (!finalizeComplete) {
          scheduleRemoteFinishedSyncRetryV278(id);
          return false;
        }
        const retryTimer = remoteFinishSyncRetryTimersV278.get(id);
        if (retryTimer) clearTimeout(retryTimer);
        remoteFinishSyncRetryTimersV278.delete(id);
        const activeVenueId = claimedState.tournament?.venueId || claimedState.tournament?.venue || claimedState.tournament?.venueName || "";
        if (activeVenueId && typeof cleanupActiveTournamentForVenueV151 === "function") {
          cleanupActiveTournamentForVenueV151(activeVenueId).catch(error => console.warn("v151 finished-sync active cleanup skipped", error));
        }
        return true;
      }
      try { window.__mini4wdRepairRemoteFinishedSyncV278 = repairRemoteFinishedSyncV278; } catch (error) {}

      async function finalizeRemoteAutoClosePublishV278(recordRef, attemptId, publisherToken){
        try {
          return await runExistingServerValueTransactionV289(recordRef, currentRecord => {
            const currentState = currentRecord?.state || currentRecord;
            const tournament = currentState?.tournament || {};
            if (tournament.status !== "finished" || tournament.autoCloseAttemptId !== attemptId || tournament.autoClosePublishPending !== true || tournament.autoClosePublisherToken !== publisherToken) return;
            const nextState = {
              ...currentState,
              tournament: {
                ...tournament,
                autoClosePublishPending: false,
                autoClosePublishedAt: new Date().toISOString(),
                autoClosePublisherToken: "",
                autoClosePublisherAt: 0
              }
            };
            return remoteRecordWithStateV278(currentRecord, nextState);
          });
        } catch (error) {
          console.warn("v278 remote auto-close finalize marker failed", error);
          return null;
        }
      }

      function remoteAutoCloseFinalizeCompleteV278(result){
        if (result?.committed) return true;
        const record = result?.snapshot?.val ? result.snapshot.val() : null;
        const finalState = record?.state || record;
        return finalState?.tournament?.status === "finished" && finalState?.tournament?.autoClosePublishPending !== true;
      }

      async function rollbackRemoteAutoCloseV278(recordRef, attemptId, publisherToken, newerPublicRunning = null){
        return runExistingServerValueTransactionV289(recordRef, currentRecord => {
          const currentState = currentRecord?.state || currentRecord;
          const tournament = currentState?.tournament || {};
          if (tournament.status !== "finished" || tournament.autoCloseAttemptId !== attemptId || tournament.autoClosePublishPending !== true || tournament.autoClosePublisherToken !== publisherToken) return;
          const mergedRunningState = mergeNewerPublicRunningStateV278(currentState, newerPublicRunning);
          const mergedTournament = mergedRunningState?.tournament || tournament;
          const {
            autoClosed,
            autoCloseReason,
            autoClosedAt,
            autoCloseAttemptId,
            autoClosePublishPending,
            autoClosePublishedAt,
            autoClosePreviousUpdatedAt,
            autoClosePreviousEndedAtISO,
            autoClosePreviousEndedAtDisplay,
            autoClosePreviousLiveStopped,
            autoClosePublisherToken,
            autoClosePublisherAt,
            ...restoredTournament
          } = mergedTournament;
          const restoredUpdatedAt = Math.max(
            Number(autoClosePreviousUpdatedAt || 0),
            Number(mergedRunningState?.updatedAt || 0),
            liveFreshTimestampV272(newerPublicRunning)
          ) || nowV135();
          const nextState = {
            ...mergedRunningState,
            tournament: {
              ...restoredTournament,
              status: "running",
              endedAtISO: autoClosePreviousEndedAtISO || "",
              endedAtDisplay: autoClosePreviousEndedAtDisplay || "",
              liveStopped: Boolean(autoClosePreviousLiveStopped)
            },
            updatedAt: restoredUpdatedAt
          };
          return remoteRecordWithStateV278(currentRecord, nextState);
        });
      }

      function scheduleRemoteAutoCloseRetryV278(id, reason){
        if (!id || remoteAutoCloseRetryTimersV278.has(id)) return;
        const timer = setTimeout(async () => {
          remoteAutoCloseRetryTimersV278.delete(id);
          try {
            const db = initFirebase();
            if (!db || !currentAuthUser) return;
            const snap = await db.ref(`tournaments/${id}`).get();
            const record = snap.val();
            const pendingState = record?.state || record;
            if (pendingState?.tournament?.autoClosePublishPending === true) {
              const completed = await closeRemoteTournamentV135(id, pendingState, reason || "자동 종료 공개 동기화 재시도");
              if (!completed) scheduleRemoteAutoCloseRetryV278(id, reason);
            }
          } catch (error) {
            console.warn("v278 remote auto-close retry failed", error);
            scheduleRemoteAutoCloseRetryV278(id, reason);
          }
        }, 15000);
        remoteAutoCloseRetryTimersV278.set(id, timer);
      }

      async function closeRemoteTournamentV135(id, sourceState, reason){
        const db = initFirebase();
        if (!db || !id || !sourceState) return false;
        if (!await refreshFirebaseServerTimeOffsetV279(db)) {
          scheduleRemoteAutoCloseRetryV278(id, reason);
          return false;
        }
        const endedISO = new Date(nowV135()).toISOString();
        let attemptId = `auto-close-${nowV135()}-${Math.random().toString(36).slice(2, 8)}`;
        const publisherToken = `publisher-${nowV135()}-${Math.random().toString(36).slice(2, 10)}`;
        const recordRef = db.ref(`tournaments/${id}`);
        let claimBlocked = false;
        // v278: decide from the current remote value. A stale list snapshot must
        // not close a tournament that another operator has just resumed. Use
        // the record root so legacy flat records are migrated safely as well.
        const result = await runExistingServerValueTransactionV289(recordRef, currentRecord => {
          if (!currentRecord) return;
          const currentState = currentRecord?.state || currentRecord;
          const tournament = currentState?.tournament || {};
          const currentStatus = tournament.status || currentRecord?.status || "draft";
          if (currentStatus === "finished" && tournament.autoClosePublishPending === true) {
            const claimedAt = Number(tournament.autoClosePublisherAt || 0);
            const claimNow = nowV135();
            const claimedByOther = tournament.autoClosePublisherToken
              && tournament.autoClosePublisherToken !== publisherToken
              && claimedAt
              && claimNow >= claimedAt
              && claimNow - claimedAt < AUTO_CLOSE_PUBLISH_LEASE_MS_V278;
            if (claimedByOther) {
              claimBlocked = true;
              return;
            }
            attemptId = tournament.autoCloseAttemptId || attemptId;
            const claimedState = {
              ...currentState,
              tournament: {
                ...tournament,
                recordId: tournament.recordId || `record-${tournament.autoCloseAttemptId || attemptId}`,
                autoClosePublisherToken: publisherToken,
                autoClosePublisherAt: claimNow
              }
            };
            return remoteRecordWithStateV278(currentRecord, claimedState);
          }
          if (currentStatus !== "running") return;
          const currentLastAt = tournamentLastAtV135(currentRecord);
          if (!currentLastAt || nowV135() - currentLastAt < AUTO_CLOSE_MS_V135) return;
          const nextState = normalizeImportedState(currentState);
          nextState.tournament = {
            ...(nextState.tournament || {}),
            status: "finished",
            endedAtISO: nextState.tournament?.endedAtISO || endedISO,
            endedAtDisplay: nextState.tournament?.endedAtDisplay || formatDateTimeLocal(new Date(nowV135())),
            liveStopped: true,
            autoClosed: true,
            autoCloseReason: reason,
            autoClosedAt: endedISO,
            autoCloseAttemptId: attemptId,
            recordId: nextState.tournament?.recordId || `record-${attemptId}`,
            autoClosePublishPending: true,
            autoClosePreviousUpdatedAt: currentLastAt,
            autoClosePreviousEndedAtISO: currentState?.tournament?.endedAtISO || "",
            autoClosePreviousEndedAtDisplay: currentState?.tournament?.endedAtDisplay || "",
            autoClosePreviousLiveStopped: Boolean(currentState?.tournament?.liveStopped),
            autoClosePublisherToken: publisherToken,
            autoClosePublisherAt: nowV135()
          };
          nextState.updatedAt = nowV135();
          return remoteRecordWithStateV278(currentRecord, nextState);
        });
        if (!result?.committed) {
          if (claimBlocked) scheduleRemoteAutoCloseRetryV278(id, reason);
          return false;
        }
        const committedRecord = result.snapshot?.val();
        const nextState = committedRecord?.state || committedRecord;
        if (!nextState) return false;
        attemptId = nextState.tournament?.autoCloseAttemptId || attemptId;
        if (nextState.tournament?.autoClosePublisherToken !== publisherToken) return false;
        const autoCloseRecord = makeTournamentRecordFromStateV278(nextState, `record-${attemptId}`);
        // publicLive is unauthenticated-readable. Always pass the committed
        // private state through the public DTO allowlist before publishing it.
        const publicState = makePublicStatePayload(nextState);
        const publicLive = {
          protocolVersion: RTDB_WRITE_PROTOCOL_V279,
          id,
          liveSignature: nextState.tournament?.liveSignature || id,
          registryGeneration: String(nextState.tournament?.activeRegistryGeneration || ""),
          venueId: publicState.tournament?.venueId || "",
          venueName: publicState.tournament?.venue || "",
          tournamentName: publicState.tournament?.name || "대회명 미입력",
          raceClass: publicState.tournament?.raceClass || "오픈",
          status: "finished",
          live: false,
          liveKeyLabel: `${publicState.tournament?.venue || ""} · ${publicState.tournament?.name || "대회명 미입력"}`,
          updatedAt: publicState.updatedAt,
          expectedRunningUpdatedAtV278: Number(nextState.tournament?.autoClosePreviousUpdatedAt || 0) || 0,
          terminalAttemptIdV278: terminalAttemptIdentityV278(nextState),
          state: publicState,
          autoCloseReason: reason
        };
        const activeVenueId = nextState.tournament?.venueId || nextState.tournament?.venue || nextState.tournament?.venueName || "";
        try {
          await writeFreshLiveValueV272(db, `${PUBLIC_LIVE_PATH}/${id}`, publicLive, "auto-close-60m-v278");
        } catch (error) {
          // A newer terminal public value already represents the desired state.
          // Only a running/newer value or an actual write failure needs rollback.
          if (
            liveFreshStatusV272(error?.currentValue) === "finished"
            && terminalAttemptIdentityV278(error.currentValue) === terminalAttemptIdentityV278(publicLive)
          ) {
            try {
              await publishFinishedTournamentRecordV278(db, autoCloseRecord);
            } catch (historyError) {
              console.warn("v278 remote auto-close result publication failed", historyError);
              scheduleRemoteAutoCloseRetryV278(id, reason);
              return false;
            }
            const finalized = await finalizeRemoteAutoClosePublishV278(recordRef, attemptId, publisherToken);
            if (!remoteAutoCloseFinalizeCompleteV278(finalized)) {
              scheduleRemoteAutoCloseRetryV278(id, reason);
              return false;
            }
            const retryTimer = remoteAutoCloseRetryTimersV278.get(id);
            if (retryTimer) clearTimeout(retryTimer);
            remoteAutoCloseRetryTimersV278.delete(id);
            if (activeVenueId && typeof cleanupActiveTournamentForVenueV151 === "function") {
              cleanupActiveTournamentForVenueV151(activeVenueId).catch(cleanupError => console.warn("v151 remote active cleanup skipped", cleanupError));
            }
            return true;
          }
          if (liveFreshStatusV272(error?.currentValue) === "finished") {
            const retiredConflict = await retireDivergentTerminalPendingV278(recordRef, {
              kind: "auto-close",
              publisherToken,
              attemptId,
              privateAttemptId: terminalAttemptIdentityV278(nextState),
              publicAttemptId: terminalAttemptIdentityV278(error?.currentValue),
              publicUpdatedAt: liveFreshTimestampV272(error?.currentValue)
            });
            if (!retiredConflict) {
              scheduleRemoteAutoCloseRetryV278(id, reason);
              return false;
            }
            const retryTimer = remoteAutoCloseRetryTimersV278.get(id);
            if (retryTimer) clearTimeout(retryTimer);
            remoteAutoCloseRetryTimersV278.delete(id);
            if (activeVenueId && typeof cleanupActiveTournamentForVenueV151 === "function") {
              cleanupActiveTournamentForVenueV151(activeVenueId).catch(cleanupError => console.warn("v151 divergent auto-close cleanup skipped", cleanupError));
            }
            return true;
          }
          if (error?.code === "FRESH_LIVE_REJECTED_V278" && liveFreshStatusV272(error?.currentValue) === "running") {
            try {
               const freshPublicAt = liveFreshTimestampV272(error.currentValue);
               const registry = await ensureActiveRegistryForRunningV278(db, id, nextState, error.currentValue);
               if (registry.generationConflict) {
                 scheduleRemoteAutoCloseRetryV278(id, reason);
                 return false;
               }
               if (registry.conflict) {
                const retired = await retireSupersededPublicRunningV278(db, id, freshPublicAt);
                if (!retired) {
                  scheduleRemoteAutoCloseRetryV278(id, reason);
                  return false;
                }
                try {
                  await publishFinishedTournamentRecordV278(db, autoCloseRecord);
                } catch (historyError) {
                  console.warn("v278 remote auto-close result publication failed", historyError);
                  scheduleRemoteAutoCloseRetryV278(id, reason);
                  return false;
                }
                const finalized = await finalizeRemoteAutoClosePublishV278(recordRef, attemptId, publisherToken);
                if (!remoteAutoCloseFinalizeCompleteV278(finalized)) {
                  scheduleRemoteAutoCloseRetryV278(id, reason);
                  return false;
                }
                const retryTimer = remoteAutoCloseRetryTimersV278.get(id);
                if (retryTimer) clearTimeout(retryTimer);
                remoteAutoCloseRetryTimersV278.delete(id);
                return true;
              }
              if (!registry.committed) {
                scheduleRemoteAutoCloseRetryV278(id, reason);
                return false;
              }
              const rollback = await rollbackRemoteAutoCloseV278(
               recordRef,
               attemptId,
                 publisherToken,
                 {
                   ...(error.currentValue || {}),
                   registryGeneration: registry.registryGeneration || error.currentValue?.registryGeneration || ""
                 }
               );
              if (!rollback?.committed) {
                scheduleRemoteAutoCloseRetryV278(id, reason);
                return false;
              }
              return false;
            } catch (rollbackError) {
              console.warn("v278 remote auto-close freshness rollback failed", rollbackError);
              scheduleRemoteAutoCloseRetryV278(id, reason);
              return false;
            }
          }
          // The pending marker makes a double failure discoverable on the next
          // active-list scan, and this timer retries while the operator remains
          // on the page.
          scheduleRemoteAutoCloseRetryV278(id, reason);
          throw error;
        }
        const retryTimer = remoteAutoCloseRetryTimersV278.get(id);
        try {
          await publishFinishedTournamentRecordV278(db, autoCloseRecord);
        } catch (historyError) {
          console.warn("v278 remote auto-close result publication failed", historyError);
          scheduleRemoteAutoCloseRetryV278(id, reason);
          return false;
        }
        const finalized = await finalizeRemoteAutoClosePublishV278(recordRef, attemptId, publisherToken);
        if (!remoteAutoCloseFinalizeCompleteV278(finalized)) {
          scheduleRemoteAutoCloseRetryV278(id, reason);
          return false;
        }
        if (retryTimer) clearTimeout(retryTimer);
        remoteAutoCloseRetryTimersV278.delete(id);
        if (activeVenueId && typeof cleanupActiveTournamentForVenueV151 === "function") {
          cleanupActiveTournamentForVenueV151(activeVenueId).catch(error => console.warn("v151 remote active cleanup skipped", error));
        }
        return true;
      }
      async function closeCurrentTournamentV135(reason = "60분 무변화 자동 종료"){
        if (autoCloseBusyV135 || isPublicViewerRoute() || !state?.tournament || state.tournament.status !== "running") return false;
        autoCloseBusyV135 = true;
        window.__mini4wdAutoCloseBusyV278 = true;
        try {
          if (typeof window.__mini4wdEnsureWritableLeaseForLiveSyncV270 === "function") {
            const writable = await window.__mini4wdEnsureWritableLeaseForLiveSyncV270("auto-close-current-v278");
            if (!writable) return false;
          }
          const id = getWritableTournamentIdV278(state);
          const db = initFirebase();
          if (db && currentAuthUser) {
            const verified = await readVerifiedRunningTournamentV278(db, id);
            if (!verified.valid || !liveGenerationsMatchV278(verified.privateState, state)) {
              if (verified.privateState) applyAuthoritativeTournamentStateV278(id, verified.privateState);
              return false;
            }
            const localUpdatedAt = Number(state.updatedAt || 0);
            const remoteUpdatedAt = liveFreshTimestampV272(verified.privateState);
            if (!remoteUpdatedAt || remoteUpdatedAt !== localUpdatedAt || nowV135() - remoteUpdatedAt < AUTO_CLOSE_MS_V135) {
              applyAuthoritativeTournamentStateV278(id, verified.privateState);
              return false;
            }
          }
          const renewed = db && currentAuthUser
            ? await renewExactRunningLeaseV279("auto-close-current-preflight-v279")
            : { tournamentId: id, remoteUpdatedAt: Number(state.updatedAt || 0) };
          const renewedRemoteUpdatedAt = Number(renewed?.remoteUpdatedAt || 0);
          if (
            !renewed
            || renewed.tournamentId !== id
            || !renewedRemoteUpdatedAt
            || renewedRemoteUpdatedAt !== Number(state.updatedAt || 0)
            || nowV135() - renewedRemoteUpdatedAt < AUTO_CLOSE_MS_V135
          ) return false;
          const registryGeneration = String(state.tournament?.activeRegistryGeneration || "");
          const venueId = currentVenueId();
          const endedAt = new Date(firebaseServerNowV279());
          const endedISO = endedAt.toISOString();
          if (typeof createAutoSnapshot === "function") createAutoSnapshot("자동 종료 전 백업");
          state.tournament.finishSyncPreviousUpdatedAt = Number(state.updatedAt || 0);
          state.tournament.finishSyncPreviousEndedAtISO = state.tournament.endedAtISO || "";
          state.tournament.finishSyncPreviousEndedAtDisplay = state.tournament.endedAtDisplay || "";
          state.tournament.finishSyncPreviousLiveStopped = Boolean(state.tournament.liveStopped);
          state.tournament.finishSyncPreviousFirebaseAutoSave = Boolean(state.settings.firebaseAutoSave);
          state.tournament.status = "finished";
          state.tournament.endedAtISO = state.tournament.endedAtISO || endedISO;
          state.tournament.endedAtDisplay = state.tournament.endedAtDisplay || formatDateTimeLocal(endedAt);
          state.tournament.liveStopped = true;
          state.tournament.autoClosed = true;
          state.tournament.autoCloseReason = reason;
          state.tournament.autoClosedAt = endedISO;
          state.tournament.finishSyncRecord = makeTournamentRecord();
          state.updatedAt = nowV135();
          persistCurrentState();
          if (typeof createAutoSnapshot === "function") createAutoSnapshot("대회 종료");
          if (typeof logTournamentAction === "function") logTournamentAction("자동 종료", reason);
          const synced = await syncFinishedTournamentStateV278("auto-close-60m-v278");
          if (!synced) {
            if (state.tournament.status === "running" && !state.tournament.finishSyncPending) {
              if (!document.body.classList.contains("tv-mode") && typeof renderOperator === "function") renderOperator();
              return false;
            }
            state.tournament.finishSyncError = state.tournament.finishSyncError || "자동 종료 상태를 서버에 저장하지 못했습니다.";
            if (!document.body.classList.contains("tv-mode") && typeof renderOperator === "function") renderOperator();
            return false;
          }
          try { await releaseActiveTournamentForVenue("finished-clear", id, registryGeneration, venueId); } catch (error) {}
          if (typeof window.releaseOperationLeaseV178 === "function") {
            await window.releaseOperationLeaseV178(false, venueId, {
              tournamentId: id,
              registryGeneration
            });
          }
          if (!document.body.classList.contains("tv-mode") && typeof renderOperator === "function") renderOperator();
          return true;
        } catch (error) {
          console.warn("v135 current tournament auto-close failed", error);
          if (state?.tournament?.status === "finished") {
            state.tournament.finishSyncPending = true;
            state.tournament.finishSyncError = error?.message || "자동 종료 상태를 서버에 저장하지 못했습니다.";
            persistCurrentState();
            if (!document.body.classList.contains("tv-mode") && typeof renderOperator === "function") renderOperator();
          }
          return false;
        } finally {
          autoCloseBusyV135 = false;
          window.__mini4wdAutoCloseBusyV278 = false;
        }
      }
      function checkCurrentTournamentAutoCloseV135(){
        try {
          if (isPublicViewerRoute() || !state?.tournament || state.tournament.status !== "running") return false;
          if (Number(state.remoteWriteProtocolV279 || state.tournament.remoteWriteProtocolV279 || 0) < RTDB_WRITE_PROTOCOL_V279) return false;
          const lastAt = Number(state.updatedAt || 0);
          if (!lastAt || nowV135() - lastAt < AUTO_CLOSE_MS_V135) return false;
          closeCurrentTournamentV135("60분 이상 상태 변화 없음");
          return true;
        } catch (error) {
          console.warn("v135 auto-close check failed", error);
          return false;
        }
      }
      async function ensureNoOtherRunningTournamentV135(){
        try {
          if (!state?.tournament || state.tournament.status === "running") return true;
          const currentId = getCurrentTournamentId();
          const entries = await fetchActiveTournamentEntriesV135({ closeStale: true });
          const other = entries.find(entry => !entry.legacyReadOnly && entry.id !== currentId);
          if (!other) return true;
          activeListV135 = entries;
          activeListErrorV135 = "";
          alert(`이미 진행중인 대회가 있습니다.\n${activeTournamentLabelV135(other)}\n\n먼저 진행중 대회를 불러오거나 종료한 뒤 새 대회를 시작하세요.`);
          if (typeof renderOperator === "function") renderOperator();
          return false;
        } catch (error) {
          console.warn("v135 active tournament guard failed", error);
          return true;
        }
      }

      function setActiveListBusyV153(isBusy, errorMessage = ""){
        activeListLoadingV135 = Boolean(isBusy);
        activeListErrorV135 = errorMessage || "";
        if (typeof renderOperator === "function") renderOperator();
      }

      async function refreshActiveListV153(){
        activeListV135 = await fetchActiveTournamentEntriesV135({ closeStale: true });
        return activeListV135;
      }

      function permissionDeniedActiveListMessageV153(){
        return "현재 계정 권한으로는 활성 목록을 직접 정리할 수 없습니다. 대회 시작/종료 처리는 계속 진행됩니다.";
      }

      function alertActiveCleanupResultV153(result){
        if (result?.removed) {
          alert("현재 경기장의 오래된 활성 대회 표시를 정리했습니다.");
        } else if (result?.reason === "permission-denied") {
          alert(permissionDeniedActiveListMessageV153());
        } else {
          alert("현재 경기장에 정리할 오래된 활성 대회 표시가 없습니다.");
        }
      }

      window.requestActiveTournamentListV135 = async function requestActiveTournamentListV135(){
        try {
          setActiveListBusyV153(true);
          if (typeof cleanupActiveTournamentForVenueV151 === "function") {
            await cleanupActiveTournamentForVenueV151().catch(error => console.warn("v151 active registry cleanup skipped", error));
          }
          await refreshActiveListV153();
        } catch (error) {
          activeListErrorV135 = error?.message || String(error);
          activeListV135 = [];
        } finally {
          setActiveListBusyV153(false, activeListErrorV135);
        }
      };
      window.cleanupActiveTournamentRegistryV151 = async function cleanupActiveTournamentRegistryV151(){
        try {
          setActiveListBusyV153(true);
          const result = typeof cleanupActiveTournamentForVenueV151 === "function"
            ? await cleanupActiveTournamentForVenueV151()
            : { removed: false, reason: "unsupported" };
          await refreshActiveListV153();
          alertActiveCleanupResultV153(result);
        } catch (error) {
          activeListErrorV135 = error?.message || String(error);
          if (isFirebasePermissionDeniedV151(error)) {
            alert(permissionDeniedActiveListMessageV153());
          } else {
            alert("활성 대회 자동정리 실패: " + activeListErrorV135);
          }
        } finally {
          setActiveListBusyV153(false, activeListErrorV135);
        }
      };
      window.loadActiveTournamentV135 = async function loadActiveTournamentV135(id){
        let claimedLeaseContext = null;
        try {
          const db = initFirebase();
          if (!db || !id) {
            alert("불러올 대회를 찾지 못했습니다.");
            return false;
          }
          const initial = await readVerifiedRunningTournamentV278(db, id);
          if (!initial.valid) {
            alert("서버에서 같은 진행 대회와 활성 레지스트리를 확인하지 못했습니다.");
            return false;
          }
          if (!confirm("선택한 진행중 대회를 현재 운영 화면으로 불러올까요?")) return false;
          if (typeof window.claimOperationLeaseV178 === "function") {
            const leaseClaimed = await window.claimOperationLeaseV178("load-active-tournament", true, {
              venueId: initial.venueId,
              venueName: initial.privateState?.tournament?.venue || initial.privateState?.tournament?.venueName || "",
              tournamentId: id,
              tournamentName: initial.privateState?.tournament?.name || "",
              status: "running",
              registryGeneration: initial.registryGeneration
            });
            if (!leaseClaimed) {
              alert("선택한 대회의 운영권을 가져오지 못했습니다.");
              return false;
            }
            claimedLeaseContext = {
              venueId: initial.venueId,
              tournamentId: id,
              registryGeneration: initial.registryGeneration
            };
          }
          // Re-read after the blocking confirmation dialog. A remote operator
          // can finish or replace this instance while the dialog is open.
          const verified = await readVerifiedRunningTournamentV278(db, id);
          if (
            !verified.valid
            || verified.venueId !== initial.venueId
            || verified.registryGeneration !== initial.registryGeneration
          ) {
            if (claimedLeaseContext) {
              await releaseClaimedOperationLeaseExactV278(
                claimedLeaseContext.venueId,
                claimedLeaseContext.tournamentId,
                claimedLeaseContext.registryGeneration
              );
            }
            alert("확인하는 동안 서버의 진행 대회가 변경되어 불러오기를 중단했습니다.");
            return false;
          }
          applyAuthoritativeTournamentStateV278(id, verified.privateState);
          if (typeof createAutoSnapshot === "function") createAutoSnapshot("진행중 대회 불러오기");
          if (typeof logTournamentAction === "function") logTournamentAction("진행중 대회 불러오기", id);
          if (typeof renderOperator === "function") renderOperator();
          return true;
        } catch (error) {
          if (claimedLeaseContext) {
            await releaseClaimedOperationLeaseExactV278(
              claimedLeaseContext.venueId,
              claimedLeaseContext.tournamentId,
              claimedLeaseContext.registryGeneration
            );
          }
          alert("진행중 대회 불러오기 실패: " + (error?.message || String(error)));
          return false;
        }
      };
      window.closeCurrentTournamentV135 = closeCurrentTournamentV135;
      window.checkCurrentTournamentAutoCloseV135 = checkCurrentTournamentAutoCloseV135;

      const originalStartAllFirstStagesV135 = typeof startAllFirstStages === "function" ? startAllFirstStages : null;
      if (originalStartAllFirstStagesV135 && !originalStartAllFirstStagesV135.__v135Wrapped) {
        const wrappedStartAllFirstStagesV135 = async function startAllFirstStagesV135(){
          const ok = await ensureNoOtherRunningTournamentV135();
          if (!ok) return false;
          return originalStartAllFirstStagesV135.apply(this, arguments);
        };
        wrappedStartAllFirstStagesV135.__v135Wrapped = true;
        try { startAllFirstStages = wrappedStartAllFirstStagesV135; window.startAllFirstStages = wrappedStartAllFirstStagesV135; } catch (error) {}
      }

      const originalRenderOperationPanelV135 = typeof renderOperationPanel === "function" ? renderOperationPanel : null;
      if (originalRenderOperationPanelV135 && !originalRenderOperationPanelV135.__v135Wrapped) {
        function renderOpsActionGroupsV152(lock, serverLeaseAuthoritative = false){
          const lockButton = serverLeaseAuthoritative
            ? ""
            : lock.on
              ? `<button class="ghost" onclick="releaseOperationLock(false)">운영권 해제</button>`
              : `<button class="primary" onclick="acquireOperationLock()">운영권 잡기</button>`;
          const lockActionGroup = lockButton
            ? `<div class="ops-action-group-v152">
                <span class="ops-action-title-v152">운영권</span>
                ${lockButton}
              </div>`
            : "";
          const forceEndAction = state?.tournament?.status === "running" && state?.tournament?.liveId
            ? `<div class="ops-action-group-v152 ops-danger-v152">
                <span class="ops-action-title-v152">종료</span>
                <button class="danger" onclick="forceEndTournament()">강제 종료</button>
              </div>`
            : "";
          return `
            <div class="ops-action-groups-v152">
              ${lockActionGroup}
              <div class="ops-action-group-v152">
                <span class="ops-action-title-v152">저장</span>
                <button class="ghost" onclick="createManualSnapshot()">현재 저장</button>
              </div>
              <div class="ops-action-group-v152">
                <span class="ops-action-title-v152">진행 대회</span>
                <button class="ghost" onclick="requestActiveTournamentListV135()">불러올 대회 확인</button>
                <button class="ghost" onclick="cleanupActiveTournamentRegistryV151()">목록 정리</button>
              </div>
              ${forceEndAction}
            </div>`;
        }

        function renderActiveBackupListV152(activeList){
          if (activeListLoadingV135) return `<div class="hint">불러올 대회를 확인하는 중입니다.</div>`;
          if (activeListErrorV135) return `<div class="hint">불러오기 실패: ${escapeHtml(activeListErrorV135)}</div>`;
          if (!activeList.length) return "";
          return `<div class="active-backup-list-v135">${activeList.map(entry => `<div class="active-backup-item-v135"><div class="active-backup-main-v135"><strong>${escapeHtml(activeTournamentLabelV135(entry))}</strong><span>${escapeHtml(activeTournamentMetaV135(entry))}</span></div><button class="ghost" onclick="loadActiveTournamentV135('${escapeAttr(entry.id)}')">불러오기</button></div>`).join("")}</div>`;
        }

        function renderSnapshotListV152(snapshots){
          if (!snapshots.length) return "";
          return `<div class="snapshot-list">${snapshots.map(s => `<div class="snapshot-item"><span>${escapeHtml(snapshotDisplayTextV278(s))}</span><button class="ghost" onclick="restoreSnapshot('${escapeAttr(s.id)}')">복구</button></div>`).join("")}</div>`;
        }

        const renderOperationPanelWrappedV135 = function renderOperationPanelWrappedV135(){
          const serverLeaseAuthoritative = serverOperationLeaseIsAuthoritativeV281();
          if (serverLeaseAuthoritative) retireLegacyOperationLockV281();
          const lock = typeof operationLockText === "function" ? operationLockText() : { on:false, text:"운영권 상태를 확인할 수 없습니다." };
          const snapshots = typeof loadSnapshots === "function" ? loadSnapshots().slice(0, 1) : [];
          const activeList = activeListV135 || [];
          const listHtml = renderActiveBackupListV152(activeList);
          const snapshotHtml = renderSnapshotListV152(snapshots);
          const actionGroups = renderOpsActionGroupsV152(lock, serverLeaseAuthoritative);
          const legacyLockStatus = serverLeaseAuthoritative ? "" : `<br><span class="${lock.on ? 'lock-on' : 'lock-off'}">${escapeHtml(lock.text)}</span>`;
          return `<section class="ops-panel active-backup-panel-v135"><div class="ops-row"><div><strong>저장과 복구</strong>${legacyLockStatus}<p class="auto-close-note-v135">진행 대회가 남아 있으면 여기서 확인하고 정리합니다.</p></div>${actionGroups}</div>${listHtml}${snapshotHtml}</section>`;
        };
        renderOperationPanelWrappedV135.__v135Wrapped = true;
        try { renderOperationPanel = renderOperationPanelWrappedV135; window.renderOperationPanel = renderOperationPanelWrappedV135; } catch (error) {}
      }

      const originalRenderOperatorV135 = typeof renderOperator === "function" ? renderOperator : null;
      if (originalRenderOperatorV135 && !originalRenderOperatorV135.__v135Wrapped) {
        const renderOperatorWrappedV135 = function renderOperatorWrappedV135(){
          checkCurrentTournamentAutoCloseV135();
          scheduleRemotePendingRecoveryV278(250);
          return originalRenderOperatorV135.apply(this, arguments);
        };
        renderOperatorWrappedV135.__v135Wrapped = true;
        try { renderOperator = renderOperatorWrappedV135; window.renderOperator = renderOperatorWrappedV135; } catch (error) {}
      }

      if (!window.__mini4wdActiveAutoCloseTimer) {
        window.__mini4wdActiveAutoCloseTimer = setInterval(() => {
          checkCurrentTournamentAutoCloseV135();
          recoverRemotePendingFinishesV278();
        }, 60 * 1000);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") {
            setTimeout(checkCurrentTournamentAutoCloseV135, 250);
            scheduleRemotePendingRecoveryV278(500);
          }
        });
      }
    })();

    async function reconcilePrivateAfterPublicFreshnessRejectV278(db, id, attemptedState, publicPayload) {
      if (!db || !id || !publicPayload) return false;
      const mergeRunning = window.__mini4wdMergeNewerPublicRunningStateV278;
      if (typeof mergeRunning !== "function") return false;
      const publicStatus = liveFreshStatusV272(publicPayload);
      if (!["running", "finished", "archived"].includes(publicStatus)) return false;
      const recordRef = db.ref(`tournaments/${id}`);
      const result = await runExistingServerValueTransactionV289(recordRef, currentRecord => {
        const currentState = currentRecord?.state || currentRecord;
        if (!currentState) return;
        if (!liveGenerationsMatchV278(currentState, attemptedState)) return;
        if (!liveGenerationsMatchV278(currentState, publicPayload)) return;
        // Compensate only the exact private value written by this two-phase
        // attempt. Another operator may have committed newer private progress
        // between our public rejection and this transaction callback.
        if (liveFreshTimestampV272(currentState) !== liveFreshTimestampV272(attemptedState)) return;
        const attemptedSyncId = String(attemptedState?.liveSyncAttemptIdV278 || "");
        if (!attemptedSyncId || String(currentState?.liveSyncAttemptIdV278 || "") !== attemptedSyncId) return;
        let nextState = currentState;
        if (publicStatus === "running") {
          nextState = mergeRunning(currentState, publicPayload);
        } else {
          const incoming = publicPayload?.state || publicPayload || {};
          const runningPayload = {
            ...(publicPayload || {}),
            status: "running",
            state: {
              ...incoming,
              tournament: { ...(incoming.tournament || {}), status: "running" }
            }
          };
          nextState = mergeRunning(currentState, runningPayload);
          nextState.tournament = {
            ...(nextState.tournament || {}),
            status: publicStatus,
            endedAtISO: incoming.tournament?.endedAtISO || nextState.tournament?.endedAtISO || "",
            endedAtDisplay: incoming.tournament?.endedAtDisplay || nextState.tournament?.endedAtDisplay || "",
            liveStopped: true,
            activeRegistryGeneration: liveRegistryGenerationV278(publicPayload)
          };
          nextState.settings = { ...(nextState.settings || {}), firebaseAutoSave: false };
          nextState.updatedAt = Math.max(
            Number(nextState.updatedAt || 0),
            liveFreshTimestampV272(publicPayload)
          ) || firebaseServerNowV279();
        }
        return tournamentRecordWithStateV278(currentRecord, nextState);
      });
      const finalRecord = result?.snapshot?.val ? result.snapshot.val() : null;
      const finalState = finalRecord?.state || finalRecord;
      if (finalState && localTournamentMatchesV278(id)) {
        applyAuthoritativeTournamentStateV278(id, finalState);
      }
      return Boolean(result?.committed);
    }

    async function writePrivateThenPublicLiveV278(db, id, privateState, publicPayload, reason = "manual", options = {}) {
      const liveSyncAttemptIdV278 = String(
        options.liveSyncAttemptIdV278
        || privateState?.tournament?.localMutationReplayIdV278
        || `live-sync-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
      );
      const attemptedPrivateState = { ...privateState, liveSyncAttemptIdV278 };
      try {
        await writeFreshTournamentStateV278(db, id, attemptedPrivateState, reason, options);
        if (typeof window.__mini4wdRecordPrivateLiveAckV278 === "function") {
          window.__mini4wdRecordPrivateLiveAckV278(id, attemptedPrivateState);
        }
      } catch (error) {
        if (error?.code === "FRESH_LIVE_REJECTED_V278" && error.currentValue && localTournamentMatchesV278(id)) {
          applyAuthoritativeTournamentStateV278(id, error.currentValue);
        }
        throw error;
      }
      try {
        await writeFreshLiveValueV272(db, `${PUBLIC_LIVE_PATH}/${id}`, publicPayload, reason);
        if (typeof window.__mini4wdRecordPublicLiveAckV278 === "function") {
          window.__mini4wdRecordPublicLiveAckV278(id, attemptedPrivateState);
        }
        return true;
      } catch (error) {
        if (error?.code === "FRESH_LIVE_REJECTED_V278" && error.currentValue) {
          try {
            await reconcilePrivateAfterPublicFreshnessRejectV278(db, id, attemptedPrivateState, error.currentValue);
          } catch (reconcileError) {
            console.warn("v278 private/public freshness reconciliation failed", reconcileError);
          }
        }
        throw error;
      }
    }

    bootV33();

    /* Race-day save batching runtime: mobile lag + live sync batching */
    (function(){
      let v104LocalTimer = null;
      let v104FirebaseTimer = null;
      let v104LastSnapshotAt = 0;
      let v104LastFirebaseAt = 0;
      let v104SyncInFlight = false;
      let v104PendingForce = false;
      let v104PendingQueued = false;
      const V104_LOCAL_DELAY = 120;
      const V104_FIREBASE_DELAY = 220;
      const V104_FIREBASE_MIN_INTERVAL = 320;
      const V104_PENDING_RETRY_DELAY = 70;
      const V104_SNAPSHOT_INTERVAL = 45000;
      const V278_PENDING_MUTATION_KEY = "mini4wdPendingLiveMutationV278";
      const V278_PRIVATE_ACK_KEY = "mini4wdPrivateLiveAckV278";
      const V278_MUTATION_REVISION_KEY = "mini4wdLiveMutationRevisionV278";
      const V278_CONFLICT_BACKUP_PREFIX = "mini4wdUnsyncedLiveConflictV278:";

      function v278ReadSessionJson(key) {
        try {
          const parsed = JSON.parse(sessionStorage.getItem(key) || "null");
          return parsed && typeof parsed === "object" ? parsed : null;
        } catch (error) {
          return null;
        }
      }

      function v278WriteSessionJson(key, value) {
        try {
          sessionStorage.setItem(key, JSON.stringify(value));
          return true;
        } catch (error) {
          return false;
        }
      }

      function v278MutationIdentity(id, sourceState) {
        const tournament = sourceState?.tournament || {};
        return {
          id: String(id || tournament.liveId || ""),
          venueId: normalizeKey(tournament.venueId || tournament.venue || tournament.venueName || ""),
          registryGeneration: String(tournament.activeRegistryGeneration || ""),
          fenceToken: liveWriteFenceV278(sourceState),
          fenceSequence: liveWriteFenceSequenceV278(sourceState)
        };
      }

      function v278SameMutationIdentity(left, right, { includeFence = true } = {}) {
        if (!left || !right) return false;
        if (
          String(left.id || "") !== String(right.id || "")
          || normalizeKey(left.venueId || "") !== normalizeKey(right.venueId || "")
          || String(left.registryGeneration || "") !== String(right.registryGeneration || "")
        ) return false;
        return !includeFence || (
          String(left.fenceToken || "") === String(right.fenceToken || "")
          && Number(left.fenceSequence || 0) === Number(right.fenceSequence || 0)
        );
      }

      function v278NavigationIsReload() {
        try {
          return performance.getEntriesByType("navigation")?.[0]?.type === "reload";
        } catch (error) {
          return false;
        }
      }

      function v278NextMutationRevision() {
        let current = 0;
        try { current = Number(sessionStorage.getItem(V278_MUTATION_REVISION_KEY) || 0) || 0; } catch (error) {}
        const next = current + 1;
        try { sessionStorage.setItem(V278_MUTATION_REVISION_KEY, String(next)); } catch (error) {}
        return next;
      }

      function v278MakeReplayId(revision) {
        try {
          if (typeof crypto?.randomUUID === "function") return `mutation-${revision}-${crypto.randomUUID()}`;
        } catch (error) {}
        return `mutation-${revision}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      }

      function v278MarkPendingLiveMutation(reason = "mutation") {
        try {
          if (isPublicViewerRoute() || state?.tournament?.status !== "running") return null;
          ensureStateDefaults();
          refreshLocalLiveWriteFenceV278(state);
          const id = getWritableTournamentIdV278(state);
          if (!id) return null;
          const identity = v278MutationIdentity(id, state);
          const existing = v278ReadSessionJson(V278_PENDING_MUTATION_KEY);
          const existingMatches = v278SameMutationIdentity(existing, identity);
          const ack = v278ReadSessionJson(V278_PRIVATE_ACK_KEY);
          const ackMatches = v278SameMutationIdentity(ack, identity);
          const baseRemoteUpdatedAt = existingMatches && !existing?.conflict
            ? Number(existing.baseRemoteUpdatedAt || 0)
            : (ackMatches ? Number(ack.remoteUpdatedAt || 0) : 0);
          const baseFenceToken = existingMatches && !existing?.conflict
            ? String(existing.baseFenceToken || "")
            : String(identity.fenceToken || "");
          const baseFenceSequence = existingMatches && !existing?.conflict
            ? Number(existing.baseFenceSequence || 0)
            : Number(identity.fenceSequence || 0);
          const revision = v278NextMutationRevision();
          const replayId = v278MakeReplayId(revision);
          const mutationAt = Math.max(firebaseServerNowV279(), baseRemoteUpdatedAt + 1);
          state.updatedAt = mutationAt;
          state.activeRoundIndex = activeRoundIndex;
          state.tournament.localMutationRevisionV278 = revision;
          state.tournament.localMutationReplayIdV278 = replayId;
          const pendingState = exportState();
          pendingState.updatedAt = mutationAt;
          const pending = {
            ...identity,
            revision,
            replayId,
            reason: String(reason || "mutation"),
            mutationAt,
            baseRemoteUpdatedAt,
            baseFenceToken,
            baseFenceSequence,
            eligible: Boolean(baseRemoteUpdatedAt),
            conflict: false,
            state: pendingState
          };
          v278WriteSessionJson(V278_PENDING_MUTATION_KEY, pending);
          return pending;
        } catch (error) {
          console.warn("v278 pending live mutation journal failed", error);
          return null;
        }
      }

      function v278RefreshPendingLiveMutation(reason = "refresh") {
        try {
          const pending = v278ReadSessionJson(V278_PENDING_MUTATION_KEY);
          if (!pending || pending.conflict || state?.tournament?.status !== "running") return pending;
          const identity = v278MutationIdentity(getWritableTournamentIdV278(state), state);
          if (!v278SameMutationIdentity(pending, identity)) return pending;
          if (
            Number(state.tournament?.localMutationRevisionV278 || 0) !== Number(pending.revision || 0)
            || String(state.tournament?.localMutationReplayIdV278 || "") !== String(pending.replayId || "")
          ) return pending;
          const refreshedAt = Math.max(Number(state.updatedAt || 0), Number(pending.mutationAt || 0));
          const pendingState = exportState();
          pendingState.updatedAt = refreshedAt;
          const refreshed = { ...pending, reason: String(reason || pending.reason || "refresh"), mutationAt: refreshedAt, state: pendingState };
          v278WriteSessionJson(V278_PENDING_MUTATION_KEY, refreshed);
          return refreshed;
        } catch (error) {
          return null;
        }
      }

      function v278WritePrivateAck(id, ackState) {
        if (!ackState || liveFreshStatusV272(ackState) !== "running") return null;
        const identity = v278MutationIdentity(id, ackState);
        const ack = {
          ...identity,
          remoteUpdatedAt: liveFreshTimestampV272(ackState),
          revision: Number(ackState.tournament?.localMutationRevisionV278 || 0),
          replayId: String(ackState.tournament?.localMutationReplayIdV278 || ""),
          acknowledgedAt: Date.now()
        };
        v278WriteSessionJson(V278_PRIVATE_ACK_KEY, ack);
        const pending = v278ReadSessionJson(V278_PENDING_MUTATION_KEY);
        if (!pending || !v278SameMutationIdentity(pending, ack, { includeFence: false })) return ack;
        const sameReplay = Boolean(
          ack.replayId
          && ack.replayId === String(pending.replayId || "")
          && ack.revision === Number(pending.revision || 0)
        );
        const pendingIsNewerOnSameFence = Boolean(
          Number(pending.revision || 0) > ack.revision
          && String(pending.baseFenceToken || "") === String(ack.fenceToken || "")
          && Number(pending.baseFenceSequence || 0) === Number(ack.fenceSequence || 0)
        );
        if (sameReplay || pendingIsNewerOnSameFence) {
          v278WriteSessionJson(V278_PENDING_MUTATION_KEY, {
            ...pending,
            baseRemoteUpdatedAt: ack.remoteUpdatedAt,
            baseFenceToken: ack.fenceToken,
            baseFenceSequence: ack.fenceSequence,
            eligible: Boolean(ack.remoteUpdatedAt),
            privateAcked: sameReplay || Boolean(pending.privateAcked)
          });
        }
        return ack;
      }

      function v278RecordPublicAck(id, ackState) {
        const ack = v278WritePrivateAck(id, ackState);
        const pending = v278ReadSessionJson(V278_PENDING_MUTATION_KEY);
        if (
          ack
          && pending
          && String(ack.replayId || "") === String(pending.replayId || "")
          && Number(ack.revision || 0) === Number(pending.revision || 0)
        ) {
          try { sessionStorage.removeItem(V278_PENDING_MUTATION_KEY); } catch (error) {}
        }
        return ack;
      }

      function v278ObservePrivateState(id, remoteState) {
        const pending = v278ReadSessionJson(V278_PENDING_MUTATION_KEY);
        if (!pending) return v278WritePrivateAck(id, remoteState);
        const remoteReplayId = String(remoteState?.tournament?.localMutationReplayIdV278 || "");
        if (remoteReplayId && remoteReplayId === String(pending.replayId || "")) {
          return v278WritePrivateAck(id, remoteState);
        }
        return null;
      }

      function v278GetPendingMutationForReplay(id, venueId, registryGeneration) {
        const pending = v278ReadSessionJson(V278_PENDING_MUTATION_KEY);
        if (!pending) return null;
        const expected = {
          id: String(id || ""),
          venueId: normalizeKey(venueId || ""),
          registryGeneration: String(registryGeneration || "")
        };
        if (!v278SameMutationIdentity(pending, expected, { includeFence: false })) return null;
        return {
          ...pending,
          eligible: Boolean(pending.eligible && !pending.conflict && v278NavigationIsReload())
        };
      }

      function v278MarkMutationConflict(pending, remoteState, reason = "remote-changed") {
        if (!pending) return false;
        const conflict = {
          ...pending,
          eligible: false,
          conflict: true,
          conflictReason: String(reason || "remote-changed"),
          conflictAt: new Date().toISOString(),
          observedRemoteUpdatedAt: liveFreshTimestampV272(remoteState)
        };
        v278WriteSessionJson(V278_PENDING_MUTATION_KEY, conflict);
        try {
          safeSetItem(`${V278_CONFLICT_BACKUP_PREFIX}${normalizeKey(pending.id || "unknown")}`, JSON.stringify(conflict));
        } catch (error) {}
        return true;
      }

      window.__mini4wdRefreshPendingLiveMutationV278 = v278RefreshPendingLiveMutation;
      window.__mini4wdMarkSemanticLiveMutationV278 = v278MarkPendingLiveMutation;
      window.__mini4wdRecordPrivateLiveAckV278 = v278WritePrivateAck;
      window.__mini4wdRecordPublicLiveAckV278 = v278RecordPublicAck;
      window.__mini4wdObservePrivateLiveV278 = v278ObservePrivateState;
      window.__mini4wdGetPendingLiveMutationV278 = v278GetPendingMutationForReplay;
      window.__mini4wdMarkPendingLiveMutationConflictV278 = v278MarkMutationConflict;
      window.__mini4wdPendingMutationRuntimeV278 = {
        pendingKey: V278_PENDING_MUTATION_KEY,
        ackKey: V278_PRIVATE_ACK_KEY,
        conflictPrefix: V278_CONFLICT_BACKUP_PREFIX
      };

      function v104FinishSyncPending(){
        // Kept under the historical name because the v104 wrappers reference
        // it, but every terminal state—not only pending finishes—is excluded
        // from generic remote synchronization.
        return isGenericTerminalRemoteSyncBlockedV278(state);
      }

      function v104ExportNow(){
        ensureStateDefaults();
        refreshLocalLiveWriteFenceV278(state);
        if (!v104FinishSyncPending()) state.updatedAt = firebaseServerNowV279();
        state.activeRoundIndex = activeRoundIndex;
        if (state.tournament && state.tournament.status === "running") {
          state.settings.firebaseAutoSave = true;
          activateAutoLiveSession();
        }
        return exportState();
      }

      function v104WriteLocal(reason="auto"){
        try {
          if (isPublicViewerRoute()) return exportState();
          const payload = v104ExportNow();
          safeSetItem(STORAGE_KEY, JSON.stringify(payload));
          safeSetItem("mini4wdTournamentLastSafeStateV95", JSON.stringify(payload));
          safeSetItem("mini4wdTournamentLastSafeStateV95Reason", `v104-${reason}`);
          safeSetItem("mini4wdTournamentLastSafeStateV95At", new Date().toISOString());
          return payload;
        } catch (error) {
          console.warn("v104 local backup failed", error);
          return exportState();
        }
      }

      function v104MaybeSnapshot(reason="자동 저장"){
        const now = Date.now();
        if (now - v104LastSnapshotAt < V104_SNAPSHOT_INTERVAL) return;
        v104LastSnapshotAt = now;
        try { createAutoSnapshot(reason); } catch (error) { console.warn("v104 snapshot skipped", error); }
      }

      function v104ScheduleLocal(reason="queued"){
        clearTimeout(v104LocalTimer);
        v104LocalTimer = setTimeout(() => {
          v104WriteLocal(reason);
          v104MaybeSnapshot("자동 저장");
        }, V104_LOCAL_DELAY);
      }

      async function v104FirebaseSync(reason="manual", immediate=false, options = {}){
        if (firebaseApplyingRemote) return false;
        if (isPublicViewerRoute()) return false;
        if (window.__mini4wdAutoCloseBusyV278 && state?.tournament?.status === "running") return false;
        if (v104FinishSyncPending()) {
          v104PendingForce = false;
          v104PendingQueued = false;
          clearTimeout(v104FirebaseTimer);
          v104WriteLocal("finish-sync-pending");
          return false;
        }
        if (v104SyncInFlight) {
          if (immediate) v104PendingForce = true;
          else v104PendingQueued = true;
          return false;
        }
        const now = Date.now();
        if (!immediate) {
          const remaining = V104_FIREBASE_MIN_INTERVAL - (now - v104LastFirebaseAt);
          if (remaining > 0) {
            v104PendingQueued = true;
            clearTimeout(v104FirebaseTimer);
            v104FirebaseTimer = setTimeout(() => {
              v104PendingQueued = false;
              v104FirebaseSync("throttled-tail", false);
            }, Math.max(V104_PENDING_RETRY_DELAY, remaining));
            return false;
          }
        }
        v104SyncInFlight = true;
        v104LastFirebaseAt = now;
        try {
          const privateState = v104WriteLocal(reason);
          const db = initFirebase();
          if (!db) return false;
          const id = getWritableTournamentIdV278(privateState);
          const publicLive = makePublicLivePayload(privateState);
          const publicMeta = {
            id: publicLive.id,
            liveSignature: publicLive.liveSignature,
            registryGeneration: publicLive.registryGeneration,
            venueId: publicLive.venueId,
            venueName: publicLive.venueName,
            tournamentName: publicLive.tournamentName,
            raceClass: publicLive.raceClass,
            status: publicLive.status,
            live: publicLive.live,
            liveKeyLabel: publicLive.liveKeyLabel,
            updatedAt: publicLive.updatedAt,
            ...(publicLive.expectedRunningUpdatedAtV278
              ? { expectedRunningUpdatedAtV278: publicLive.expectedRunningUpdatedAtV278 }
              : {}),
            ...(publicLive.terminalAttemptIdV278
              ? { terminalAttemptIdV278: publicLive.terminalAttemptIdV278 }
              : {}),
            syncReason: reason,
            state: publicLive.state
          };
          await writePrivateThenPublicLiveV278(db, id, privateState, publicMeta, reason, options);
          firebaseOnline = true;
          window.__mini4wdFirebaseLastSavedAt = Date.now();
          window.__mini4wdFirebaseLastError = "";
          return true;
        } catch (error) {
          firebaseOnline = false;
          window.__mini4wdFirebaseLastError = error?.message || String(error || "저장 실패");
          console.warn("v170 live sync failed", error);
          return false;
        } finally {
          v104SyncInFlight = false;
          if (v104FinishSyncPending()) {
            v104PendingForce = false;
            v104PendingQueued = false;
            clearTimeout(v104FirebaseTimer);
          } else if (v104PendingForce || v104PendingQueued) {
            const forceTrailingSync = v104PendingForce;
            v104PendingForce = false;
            v104PendingQueued = false;
            clearTimeout(v104FirebaseTimer);
            v104FirebaseTimer = setTimeout(
              () => v104FirebaseSync(forceTrailingSync ? "pending-force" : "pending-queued", forceTrailingSync),
              forceTrailingSync ? V104_PENDING_RETRY_DELAY : V104_FIREBASE_DELAY
            );
          }
        }
      }

      function v104QueueFirebaseSave(){
        if (firebaseApplyingRemote) return;
        if (v104FinishSyncPending()) {
          clearTimeout(v104FirebaseTimer);
          v104ScheduleLocal("finish-sync-pending");
          return;
        }
        if (!state.tournament || !["running","finished","archived"].includes(state.tournament.status)) {
          v104ScheduleLocal("not-running");
          return;
        }
        clearTimeout(v104FirebaseTimer);
        v104FirebaseTimer = setTimeout(() => v104FirebaseSync("queued", false), V104_FIREBASE_DELAY);
      }

      function v104SaveLiveState(){
        v278MarkPendingLiveMutation("saveLiveState");
        v104ScheduleLocal("saveLiveState");
        if (state.tournament && state.tournament.status === "running") v104QueueFirebaseSave();
      }

      function v104ForceLiveBroadcastSync(reason="manual", options = {}){
        clearTimeout(v104FirebaseTimer);
        if (v104FinishSyncPending()) {
          v104WriteLocal("finish-sync-pending");
          return Promise.resolve(false);
        }
        return v104FirebaseSync(reason, true, options);
      }

      function v104FlushBeforeExit(reason="exit"){
        try {
          if (isPublicViewerRoute()) return false;
          v278RefreshPendingLiveMutation(reason);
          clearTimeout(v104LocalTimer);
          clearTimeout(v104FirebaseTimer);
          v104WriteLocal(reason);
        } catch (error) { console.warn("v104 flush failed", error); }
      }

      try { void (window.saveLiveState = v104SaveLiveState); } catch (_) {}
      try { void (window.queueFirebaseSave = v104QueueFirebaseSave); } catch (_) {}
      try { void (window.forceLiveBroadcastSync = v104ForceLiveBroadcastSync); } catch (_) {}
      window.saveLiveState = v104SaveLiveState;
      window.queueFirebaseSave = v104QueueFirebaseSave;
      window.forceLiveBroadcastSync = v104ForceLiveBroadcastSync;
      window.addEventListener("pagehide", () => v104FlushBeforeExit("pagehide"));
      window.addEventListener("beforeunload", () => v104FlushBeforeExit("beforeunload"));
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") v104FlushBeforeExit("visibility-hidden"); });
    })();

    /* v178: operator session lease + refresh recovery guard */
    (function installV178OperatorSessionLease(){
      if (window.__mini4wdOperatorSessionLeaseRuntimeInstalled) return;
      window.__mini4wdOperatorSessionLeaseRuntimeInstalled = true;

      let v178SessionId = "";
      let v178SessionLineageId = "";
      let v178ReloadPredecessorSessionId = "";
      let v178HeartbeatTimer = null;
      let v178LastSessionPath = "";
      const v178LeasesByVenue = new Map();
      const v178LeaseClaimInFlightByVenue = new Map();
      const v288HeartbeatInFlightByPath = new Map();
      const v282LeaseAcquiredVenues = new Set();
      let v288SafeResumeSessionId = "";
      let v178RecoveryCandidate = null;
      let v178RecoveryBusy = false;
      let v178RecoverySignature = "";
      let v178RecoveryTimer = null;
      let v178LastHeartbeatAt = 0;
      let v178LineageResumeAvailable = (() => {
        try {
          return performance.getEntriesByType("navigation")?.[0]?.type === "reload";
        } catch (error) {
          return false;
        }
      })();

      function readSessionStorageV178(key) {
        try { return sessionStorage.getItem(key) || ""; } catch (error) { return ""; }
      }

      function writeSessionStorageV178(key, value) {
        try { sessionStorage.setItem(key, value); return true; } catch (error) { return false; }
      }

      function operatorSessionIdV178() {
        if (v178SessionId) return v178SessionId;
        // sessionStorage is copied by window.open/tab duplication. Keep a
        // lineage and predecessor hint, but give every document instance a
        // fresh lease ID so two visible tabs never share one write fence.
        const storedLineage = readSessionStorageV178(OPERATOR_SESSION_STORAGE_KEY_V178);
        const storedPredecessorSessionId = readSessionStorageV178(OPERATOR_SESSION_RESUME_STORAGE_KEY_V278);
        v178SessionLineageId = storedLineage || `op-family-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        writeSessionStorageV178(OPERATOR_SESSION_STORAGE_KEY_V178, v178SessionLineageId);
        const random = Math.random().toString(36).slice(2, 10);
        v178SessionId = `${v178SessionLineageId}-page-${Date.now().toString(36)}-${random}`;
        // Mobile Chrome/PWA re-entry is not always reported as a navigation
        // reload. Retain the predecessor for presence-checked recovery; a
        // duplicated tab is still blocked while the source session heartbeat
        // remains online and recent.
        v178ReloadPredecessorSessionId = storedPredecessorSessionId;
        writeSessionStorageV178(OPERATOR_SESSION_RESUME_STORAGE_KEY_V278, v178SessionId);
        return v178SessionId;
      }

      function operatorSessionLineageIdV278() {
        if (!v178SessionLineageId) operatorSessionIdV178();
        return v178SessionLineageId;
      }

      function shortSessionIdV178(value = operatorSessionIdV178()) {
        return String(value || "").slice(-8) || "-";
      }

      function operatorVenueIdV178() {
        try { return normalizeKey(currentVenueId() || currentVenueName() || "default"); }
        catch (error) { return "default"; }
      }

      function cachedOperationLeaseV278(venueId = operatorVenueIdV178()) {
        return v178LeasesByVenue.get(normalizeKey(venueId || "default")) || null;
      }

      function cacheOperationLeaseV278(venueId, lease) {
        const exactVenueId = normalizeKey(venueId || "default");
        v178LeasesByVenue.set(exactVenueId, lease || null);
        return lease || null;
      }

      function isOperationLeaseLoadedV278(venueId = operatorVenueIdV178()) {
        return v178LeasesByVenue.has(normalizeKey(venueId || "default"));
      }

      function operationLeasePathV178(venueIdOverride = "") {
        return `${OPERATION_LOCK_PATH}/leases/${normalizeKey(venueIdOverride || operatorVenueIdV178())}`;
      }

      function operationLeaseTournamentIdV278(context = {}) {
        const explicit = String(context.tournamentId || "");
        if (explicit) return explicit;
        if (state?.tournament?.status === "running") return getWritableTournamentIdV278(state);
        // A draft/manual venue lease has no tournament record to fence. Using
        // the canonical draft ID here can accidentally hydrate an unrelated
        // legacy terminal record into the draft.
        return "";
      }

      function operatorSessionPathForV288(sessionId, venueId = operatorVenueIdV178(), uid = currentAuthUser?.uid || "anonymous") {
        return `${OPERATION_LOCK_PATH}/sessions/${normalizeKey(venueId || "default")}/${uid}/${sessionId}`;
      }

      function operatorSessionPathV178() {
        return operatorSessionPathForV288(operatorSessionIdV178());
      }

      function canResumeSameAccountLeaseV288(lease, presence, expectedUid = currentAuthUser?.uid || "", now = firebaseServerNowV279()) {
        const uid = String(expectedUid || "");
        const ownerUid = String(lease?.uid || "");
        const ownerSessionId = String(lease?.sessionId || "");
        if (!uid || ownerUid !== uid || !ownerSessionId) return false;
        if (!presence) return true;
        if (presence.uid && String(presence.uid) !== uid) return false;
        if (presence.sessionId && String(presence.sessionId) !== ownerSessionId) return false;
        if (presence.online === false) return true;
        const updatedAt = Number(presence.updatedAt || 0);
        const serverNow = Number(now || 0);
        return Boolean(
          updatedAt > 0
          && serverNow >= updatedAt
          && serverNow - updatedAt >= OPERATOR_SESSION_STALE_MS_V288
        );
      }

      function sameLineageReloadResumeV288(lease) {
        return Boolean(
          v178LineageResumeAvailable
          && v178ReloadPredecessorSessionId
          && lease?.sessionId === v178ReloadPredecessorSessionId
          && lease?.sessionLineageId
          && lease.sessionLineageId === operatorSessionLineageIdV278()
          && (!lease.uid || lease.uid === currentAuthUser?.uid)
        );
      }

      function safeSessionResumeV288(lease) {
        if (sameLineageReloadResumeV288(lease)) return true;
        return Boolean(
          v288SafeResumeSessionId
          && lease?.sessionId === v288SafeResumeSessionId
          && lease?.uid === currentAuthUser?.uid
        );
      }

      async function refreshSafeSessionResumeV288(db, venueId, lease = cachedOperationLeaseV278(venueId)) {
        if (!db || !lease?.sessionId || lease.sessionId === operatorSessionIdV178()) return false;
        if (sameLineageReloadResumeV288(lease)) {
          v288SafeResumeSessionId = String(lease.sessionId || "");
          return true;
        }
        if (!currentAuthUser?.uid || String(lease.uid || "") !== String(currentAuthUser.uid)) {
          if (v288SafeResumeSessionId === lease.sessionId) v288SafeResumeSessionId = "";
          return false;
        }
        try {
          const presenceSnap = await db.ref(
            operatorSessionPathForV288(lease.sessionId, venueId, lease.uid)
          ).get();
          const allowed = canResumeSameAccountLeaseV288(
            lease,
            presenceSnap.val() || null,
            currentAuthUser.uid,
            firebaseServerNowV279()
          );
          if (allowed) v288SafeResumeSessionId = String(lease.sessionId || "");
          else if (v288SafeResumeSessionId === lease.sessionId) v288SafeResumeSessionId = "";
          return allowed;
        } catch (error) {
          console.warn("v288 predecessor presence check failed", error);
          return false;
        }
      }

      function isOperatorRouteV178() {
        try {
          const view = getHashParams().get("view") || "";
          if (view === "home" || (!view && typeof homeMenuSeenV326 === "function" && !homeMenuSeenV326())) return false;
          return !["db", "members", "admin", "admin-matches", "dashboard", "print", "tv-live", "mobile-live", "live", "live-list", "live-lobby", "lobby", "overlay", "season"].includes(view);
        } catch (error) {
          return true;
        }
      }

      function shouldRunOperatorPresenceV178() {
        try {
          return Boolean(currentAuthUser && canOperate() && isOperatorRouteV178() && !document.body.classList.contains("tv-mode"));
        } catch (error) {
          return false;
        }
      }

      function leaseUntilV178(lease = cachedOperationLeaseV278()) {
        return Number(lease?.leaseUntil || 0);
      }

      function isLeaseExpiredV178(lease = cachedOperationLeaseV278()) {
        const until = leaseUntilV178(lease);
        return !lease || !until || firebaseServerNowV279() > until;
      }

      function isLeaseMineV178(lease = cachedOperationLeaseV278()) {
        if (!lease || isLeaseExpiredV178(lease)) return false;
        if (normalizeKey(lease.venueId || "") !== operatorVenueIdV178()) return false;
        const foreignPendingFresh = Boolean(
          lease.pendingClaimToken
          && lease.pendingSessionId
          && lease.pendingSessionId !== operatorSessionIdV178()
          && Number(lease.pendingAt || 0) > 0
          && firebaseServerNowV279() - Number(lease.pendingAt || 0) < OPERATION_LEASE_MS_V178
        );
        if (foreignPendingFresh) return false;
        return lease.sessionId === operatorSessionIdV178() && (!lease.uid || lease.uid === currentAuthUser?.uid);
      }

      function isLeaseHeldByOtherV178(lease = cachedOperationLeaseV278()) {
        if (!lease || isLeaseExpiredV178(lease)) return false;
        if (normalizeKey(lease.venueId || "") !== operatorVenueIdV178()) return false;
        return Boolean(lease.sessionId && lease.sessionId !== operatorSessionIdV178());
      }

      function operationOwnerLabelV178(lease = cachedOperationLeaseV278()) {
        if (!lease || isLeaseExpiredV178(lease)) return "없음";
        return lease.email || lease.uid || "다른 운영자";
      }

      function leaseRemainingTextV178(lease = cachedOperationLeaseV278()) {
        if (!lease) return "없음";
        if (isLeaseExpiredV178(lease)) return "만료";
        const seconds = Math.max(0, Math.ceil((leaseUntilV178(lease) - firebaseServerNowV279()) / 1000));
        return `${seconds}초`;
      }

      function operationLeaseUiStateV282() {
        if (isLeaseMineV178()) return { text: "운영권 보유", className: "mine" };
        if (isLeaseHeldByOtherV178()) return { text: "다른 운영자 사용 중", className: "other" };
        if (v178LeaseClaimInFlightByVenue.has(operatorVenueIdV178())) {
          return { text: "운영권 획득 중", className: "open" };
        }
        if (isOperationLeaseLoadedV278()) return { text: "운영권 없음", className: "open" };
        return { text: "확인 중", className: "open" };
      }

      function buildLeasePayloadV178(reason = "manual", context = {}, leaseMeta = {}) {
        const now = firebaseServerNowV279();
        const venueId = normalizeKey(context.venueId || operatorVenueIdV178());
        return {
          protocolVersion: RTDB_WRITE_PROTOCOL_V279,
          scope: "venue",
          venueId,
          venueName: context.venueName || currentVenueName(),
          uid: currentAuthUser?.uid || "",
          email: currentAuthUser?.email || currentActorLabel(),
          sessionId: operatorSessionIdV178(),
          sessionLineageId: operatorSessionLineageIdV278(),
          claimSequence: Math.max(1, Number(leaseMeta.claimSequence || 1) || 1),
          fenceSequenceHighWater: Math.max(
            1,
            Number(leaseMeta.fenceSequenceHighWater || leaseMeta.claimSequence || 1) || 1
          ),
          fenceToken: String(leaseMeta.fenceToken || ""),
          tournamentId: operationLeaseTournamentIdV278(context),
          registryGeneration: String(context.registryGeneration || ""),
          tournamentName: context.tournamentName || state?.tournament?.name || "",
          status: context.status || state?.tournament?.status || "draft",
          reason,
          leaseUntil: now + OPERATION_LEASE_MS_V178,
          clientUpdatedAt: now,
          updatedAt: firebase.database.ServerValue.TIMESTAMP,
          build: mini4wdBuildLabel()
        };
      }

      function syncLeaseStateToDomV178() {
        try {
          document.documentElement.setAttribute("data-operator-session-id", shortSessionIdV178());
          document.documentElement.setAttribute("data-operator-lease", isLeaseMineV178() ? "mine" : isLeaseHeldByOtherV178() ? "other" : "open");
          document.body.classList.toggle("operator-readonly-v178", isLeaseHeldByOtherV178());
          updateSessionPanelDomV178();
        } catch (error) {}
      }

      function updateSessionPanelDomV178() {
        try {
          const panel = document.querySelector(".session-lease-panel-v178");
          if (!panel) return;
          const leaseUi = operationLeaseUiStateV282();
          const heartbeatText = v178LastHeartbeatAt ? formatDateTimeLocal(new Date(v178LastHeartbeatAt)) : "-";
          const chip = panel.querySelector("[data-v178-lease-chip]");
          const heartbeat = panel.querySelector("[data-v178-heartbeat]");
          const lease = panel.querySelector("[data-v178-lease-remaining]");
          const owner = panel.querySelector("[data-v178-owner]");
          const acquireButton = panel.querySelector("[data-v282-lease-acquire]");
          const releaseButton = panel.querySelector("[data-v282-lease-release]");
          const mine = isLeaseMineV178();
          if (chip) {
            chip.textContent = leaseUi.text;
            chip.className = `session-chip-v178 ${leaseUi.className}`;
          }
          if (heartbeat) heartbeat.textContent = heartbeatText;
          if (lease) lease.textContent = leaseRemainingTextV178();
          if (owner) owner.textContent = operationOwnerLabelV178();
          if (acquireButton) acquireButton.className = mine ? "ghost" : "primary";
          if (releaseButton) releaseButton.disabled = !mine;
        } catch (error) {}
      }

      async function refreshOperationLeaseV178() {
        const db = initFirebase();
        if (!db || !currentAuthUser) return null;
        const venueId = operatorVenueIdV178();
        try {
          const snap = await db.ref(operationLeasePathV178(venueId)).get();
          const lease = cacheOperationLeaseV278(venueId, snap.val() || null);
          syncLeaseStateToDomV178();
          return lease;
        } catch (error) {
          console.warn("v178 lease refresh failed", error);
          return cachedOperationLeaseV278(venueId);
        }
      }

      async function verifyOperationLeaseOwnershipV278(context = {}) {
        const db = initFirebase();
        if (!currentAuthUser || !canOperate()) return true;
        if (!db) return false;
        const venueId = normalizeKey(context.venueId || operatorVenueIdV178());
        try {
          const snap = await db.ref(operationLeasePathV178(venueId)).get();
          const lease = cacheOperationLeaseV278(venueId, snap.val() || null);
          syncLeaseStateToDomV178();
          if (!isLeaseMineV178(lease)) return false;
          const expectedTournamentId = String(context.tournamentId || "");
          const expectedHasGeneration = Object.prototype.hasOwnProperty.call(context, "registryGeneration");
          const targetMatches = !expectedTournamentId || String(lease?.tournamentId || "") === expectedTournamentId;
          const generationMatches = !expectedHasGeneration
            || String(lease?.registryGeneration || "") === String(context.registryGeneration || "");
          return targetMatches && generationMatches;
        } catch (error) {
          console.warn("v278 operation lease ownership verification failed", error);
          return false;
        }
      }

      async function preflightPendingMutationReplayV278(db, leaseVenueId, tournamentId, expectedGeneration, pending) {
        if (!pending?.eligible) return pending || null;
        try {
          const [activeSnap, publicSnap] = await Promise.all([
            db.ref(`activeTournaments/${leaseVenueId}`).get(),
            db.ref(`${PUBLIC_LIVE_PATH}/${tournamentId}`).get()
          ]);
          const active = activeSnap.val() || null;
          const publicLive = publicSnap.val() || null;
          const activeMatches = Boolean(
            active
            && active.status === "running"
            && String(active.tournamentId || active.id || "") === String(tournamentId || "")
            && String(active.registryGeneration || "") === String(expectedGeneration || "")
          );
          const publicMatches = Boolean(
            !publicLive
            || (
              liveFreshStatusV272(publicLive) === "running"
              && liveRegistryGenerationV278(publicLive) === String(expectedGeneration || "")
              && liveFreshTimestampV272(publicLive) <= Number(pending.baseRemoteUpdatedAt || 0)
            )
          );
          if (!activeMatches || !publicMatches) {
            return {
              ...pending,
              eligible: false,
              preflightRejected: true,
              preflightReason: !activeMatches ? "active-registry-changed" : "public-live-changed"
            };
          }
          return pending;
        } catch (error) {
          return {
            ...pending,
            eligible: true,
            preflightDeferred: true,
            preflightReason: "replay-preflight-failed"
          };
        }
      }

      async function rotateLiveWriteFenceForLeaseV278(db, leaseVenueId, leaseRecord, context = {}, pendingReplay = null) {
        const tournamentId = operationLeaseTournamentIdV278(context);
        if (!db || !tournamentId) return { ok: true, state: null, replayStatus: "none" };
        const hasExpectedGeneration = Object.prototype.hasOwnProperty.call(context, "registryGeneration");
        const expectedGeneration = String(context.registryGeneration || "");
        const claimSequence = Math.max(1, Number(leaseRecord?.claimSequence || 1) || 1);
        const fenceToken = String(leaseRecord?.fenceToken || "");
        if (!fenceToken) return { ok: false, state: null };
        const ref = db.ref(`tournaments/${tournamentId}`);
        try {
          const knownSnap = await ref.get();
          const knownRecord = knownSnap.val() || null;
          const result = await ref.transaction(currentRecord => {
            // A cold mobile cache can yield a provisional null on the first
            // transaction callback. A guarded abort here used to make an
            // otherwise valid lease claim fail before Firebase consulted the
            // server. Seed the just-read record for that provisional pass.
            currentRecord = currentRecord == null ? knownRecord : currentRecord;
            const currentState = currentRecord?.state || currentRecord;
            if (!currentState || liveFreshStatusV272(currentState) !== "running") return;
            const currentVenueId = normalizeOptionalKeyV278(
              currentState?.tournament?.venueId
              || currentState?.tournament?.venue
              || currentState?.tournament?.venueName
              || ""
            );
            if (!currentVenueId || currentVenueId !== leaseVenueId) return;
            if (hasExpectedGeneration && liveRegistryGenerationV278(currentState) !== expectedGeneration) return;
            const currentSequence = liveWriteFenceSequenceV278(currentState);
            const currentFence = liveWriteFenceV278(currentState);
            if (currentSequence > claimSequence) return;
            if (currentSequence === claimSequence && currentFence && currentFence !== fenceToken) return;
            let stateToFence = currentState;
            if (pendingReplay?.eligible) {
              const pendingState = pendingReplay.state;
              const pendingTournament = pendingState?.tournament || {};
              const pendingVenueId = normalizeKey(
                pendingTournament.venueId
                || pendingTournament.venue
                || pendingTournament.venueName
                || ""
              );
              const exactPendingIdentity = Boolean(
                pendingState
                && liveFreshStatusV272(pendingState) === "running"
                && String(pendingReplay.id || "") === tournamentId
                && pendingVenueId === leaseVenueId
                && String(pendingReplay.registryGeneration || "") === expectedGeneration
                && liveRegistryGenerationV278(pendingState) === expectedGeneration
              );
              const remoteAlreadyHasReplay = Boolean(
                exactPendingIdentity
                && String(currentState.tournament?.localMutationReplayIdV278 || "") === String(pendingReplay.replayId || "")
                && Number(currentState.tournament?.localMutationRevisionV278 || 0) === Number(pendingReplay.revision || 0)
              );
              const baseStillExact = Boolean(
                exactPendingIdentity
                && liveFreshTimestampV272(currentState) === Number(pendingReplay.baseRemoteUpdatedAt || 0)
                && currentFence === String(pendingReplay.baseFenceToken || "")
                && currentSequence === Number(pendingReplay.baseFenceSequence || 0)
              );
              if (remoteAlreadyHasReplay) {
                stateToFence = currentState;
              } else if (baseStillExact) {
                const replayState = normalizeImportedState(JSON.parse(JSON.stringify(pendingState)));
                replayState.tournament = {
                  ...(replayState.tournament || {}),
                  liveId: tournamentId,
                  venueId: currentState.tournament?.venueId || leaseVenueId,
                  activeRegistryGeneration: expectedGeneration,
                  localMutationRevisionV278: Number(pendingReplay.revision || 0),
                  localMutationReplayIdV278: String(pendingReplay.replayId || "")
                };
                replayState.updatedAt = Math.max(
                  Number(pendingReplay.mutationAt || 0),
                  Number(pendingReplay.baseRemoteUpdatedAt || 0) + 1
                );
                stateToFence = replayState;
              }
            }
            if (currentSequence === claimSequence && currentFence === fenceToken && stateToFence === currentState) return currentRecord;
            const nextState = {
              ...stateToFence,
              tournament: {
                ...(stateToFence.tournament || {}),
                liveWriteFenceV278: fenceToken,
                liveWriteFenceSequenceV278: claimSequence
              }
            };
            // Preserve the exact progress timestamp: this transaction fences
            // whatever running value is newest at commit time without turning
            // lease acquisition into semantic tournament activity.
            return tournamentRecordWithStateV278(currentRecord, nextState);
          }, null, false);
          const finalRecord = result?.snapshot?.val ? result.snapshot.val() : null;
          const finalState = finalRecord?.state || finalRecord;
          if (!finalState || liveFreshStatusV272(finalState) !== "running") {
            return {
              ok: Boolean(!finalState && (!hasExpectedGeneration || context.status === "starting")),
              state: finalState || null,
              replayStatus: pendingReplay?.eligible ? "rejected" : "none"
            };
          }
          const finalVenueId = normalizeOptionalKeyV278(
            finalState?.tournament?.venueId
            || finalState?.tournament?.venue
            || finalState?.tournament?.venueName
            || ""
          );
          const replayStatus = pendingReplay?.eligible
            ? (
              String(finalState.tournament?.localMutationReplayIdV278 || "") === String(pendingReplay.replayId || "")
              && Number(finalState.tournament?.localMutationRevisionV278 || 0) === Number(pendingReplay.revision || 0)
                ? "applied"
                : "rejected"
            )
            : "none";
          return {
            ok: Boolean(
              finalVenueId === leaseVenueId
              && (!hasExpectedGeneration || liveRegistryGenerationV278(finalState) === expectedGeneration)
              && liveWriteFenceV278(finalState) === fenceToken
              && liveWriteFenceSequenceV278(finalState) === claimSequence
            ),
            state: finalState,
            replayStatus
          };
        } catch (error) {
          console.warn("v278 live write fence rotation failed", error);
          return { ok: false, state: null, replayStatus: pendingReplay?.eligible ? "rejected" : "none" };
        }
      }
      try { window.__mini4wdRotateLiveWriteFenceForLeaseV278 = rotateLiveWriteFenceForLeaseV278; } catch (error) {}

      async function claimOperationLeaseV178(reason = "manual", force = false, context = {}) {
        const db = initFirebase();
        delete window.__mini4wdLastLeaseClaimFailureV286;
        if (!currentAuthUser || !canOperate()) return true;
        if (!db) {
          window.__mini4wdLastLeaseClaimFailureV286 = {
            reason: "firebase-unavailable",
            stage: "firebase-init",
            at: new Date().toISOString()
          };
          return false;
        }
        if (!await refreshFirebaseServerTimeOffsetV279(db)) {
          window.__mini4wdLastLeaseClaimFailureV286 = {
            reason: "server-clock-unavailable",
            stage: "server-clock",
            at: new Date().toISOString()
          };
          console.warn("v279 Firebase server clock is unavailable; lease claim stopped");
          return false;
        }
        const leaseVenueId = normalizeKey(context.venueId || operatorVenueIdV178());
        let targetId = operationLeaseTournamentIdV278(context);
        let effectiveContext = { ...context, tournamentId: targetId };
        // A draft browser taking the venue lease must still fence the exact
        // active remote tournament. Otherwise the previous operator keeps a
        // valid per-tournament fence until its next heartbeat even though the
        // venue lease has already moved.
        if (!targetId) {
          try {
            const activeSnap = await db.ref(`activeTournaments/${leaseVenueId}`).get();
            const active = activeSnap.val() || null;
            const activeId = String(active?.tournamentId || active?.id || "");
            if (active?.status === "running" && activeId) {
              const privateSnap = await db.ref(`tournaments/${activeId}`).get();
              const privateRecord = privateSnap.val();
              const privateState = privateRecord?.state || privateRecord;
              const privateVenueId = normalizeOptionalKeyV278(
                privateState?.tournament?.venueId
                || privateState?.tournament?.venue
                || privateState?.tournament?.venueName
                || ""
              );
              const activeGeneration = String(active.registryGeneration || "");
              if (
                !privateState
                || liveFreshStatusV272(privateState) !== "running"
                || privateVenueId !== leaseVenueId
                || liveRegistryGenerationV278(privateState) !== activeGeneration
              ) return false;
              targetId = activeId;
              effectiveContext = {
                ...context,
                venueId: leaseVenueId,
                venueName: active.venueName || privateState.tournament?.venue || "",
                tournamentId: activeId,
                tournamentName: active.tournamentName || privateState.tournament?.name || "",
                status: "running",
                registryGeneration: activeGeneration
              };
            }
          } catch (error) {
            console.warn("v278 active tournament lease target resolution failed", error);
            return false;
          }
        }
        if (
          !Object.prototype.hasOwnProperty.call(effectiveContext, "registryGeneration")
          && state?.tournament?.status === "running"
          && targetId === getWritableTournamentIdV278(state)
        ) {
          effectiveContext.registryGeneration = liveRegistryGenerationV278(state);
        }
        // The lease node has one pending-claim slot, so every reserve -> fence
        // -> finalize sequence for a venue must run serially even when callers
        // target different tournament IDs or generations.
        const previousClaim = v178LeaseClaimInFlightByVenue.get(leaseVenueId);
        const ref = db.ref(operationLeasePathV178(leaseVenueId));
        const pendingClaimToken = `lease-pending-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
        const stripPendingClaim = current => {
          const {
            pendingClaimToken: ignoredToken,
            pendingUid,
            pendingSessionId,
            pendingSessionLineageId,
            pendingClaimSequence,
            pendingFenceToken,
            pendingTournamentId,
            pendingRegistryGeneration,
            pendingVenueId,
            legacyMigrationV279,
            pendingReason,
            pendingAt,
            ...rest
          } = current || {};
          return rest;
        };
        const executeClaim = async () => {
          let reservationBlockedByOtherV286 = false;
          let abandonReservedClaimV288 = null;
          try {
            let resumeLease = cachedOperationLeaseV278(leaseVenueId);
            if (!isOperationLeaseLoadedV278(leaseVenueId)) {
              const resumeSnap = await ref.get();
              resumeLease = cacheOperationLeaseV278(leaseVenueId, resumeSnap.val() || null);
            }
            if (resumeLease?.sessionId && resumeLease.sessionId !== operatorSessionIdV178()) {
              await refreshSafeSessionResumeV288(db, leaseVenueId, resumeLease);
            }
            const reservation = await ref.transaction(current => {
              const sameSession = current?.sessionId === operatorSessionIdV178();
              const pendingOwnedByOther = Boolean(
                current?.pendingClaimToken
                && current.pendingSessionId !== operatorSessionIdV178()
              );
              const pendingFresh = Boolean(
                pendingOwnedByOther
                && Number(current.pendingAt || 0)
                && firebaseServerNowV279() - Number(current.pendingAt || 0) < OPERATION_LEASE_MS_V178
              );
              if (pendingFresh) return;
              const safeSessionResume = safeSessionResumeV288(current);
              if (
                current
                && current.sessionId
                && !sameSession
                && !isLeaseExpiredV178(current)
                && !force
                && !safeSessionResume
              ) {
                reservationBlockedByOtherV286 = true;
                return;
              }
              const currentSequence = Math.max(
                0,
                Number(current?.claimSequence || 0) || 0,
                Number(current?.fenceSequenceHighWater || 0) || 0,
                Number(current?.pendingClaimSequence || 0) || 0
              );
              const currentTargetId = String(current?.tournamentId || "");
              const requestedTargetId = String(targetId || "");
              const requestedHasGeneration = Object.prototype.hasOwnProperty.call(effectiveContext, "registryGeneration");
              const sameTargetIdentity = Boolean(
                currentTargetId === requestedTargetId
                && (
                  !requestedHasGeneration
                  || String(current?.registryGeneration || "") === String(effectiveContext.registryGeneration || "")
                )
              );
              if (sameSession && !pendingOwnedByOther && sameTargetIdentity) {
                const claimSequence = Math.max(1, Number(current?.claimSequence || 0) || 0);
                const fenceToken = String(current?.fenceToken || `lease-${claimSequence}-${operatorSessionIdV178()}`);
                return buildLeasePayloadV178(
                  reason,
                  { ...effectiveContext, venueId: leaseVenueId },
                  {
                    claimSequence,
                    fenceSequenceHighWater: Math.max(
                      claimSequence,
                      Number(current?.fenceSequenceHighWater || 0) || 0
                    ),
                    fenceToken
                  }
                );
              }
              const claimSequence = currentSequence + 1;
              const fenceToken = `lease-${claimSequence}-${operatorSessionIdV178()}`;
              return {
                ...(current || {
                  protocolVersion: RTDB_WRITE_PROTOCOL_V279,
                  scope: "venue",
                  venueId: leaseVenueId,
                  uid: currentAuthUser?.uid || "",
                  sessionId: "",
                  leaseUntil: 0,
                  claimSequence: currentSequence,
                  fenceSequenceHighWater: currentSequence,
                  fenceToken: "",
                  tournamentId: "",
                  registryGeneration: "",
                  status: "reserving",
                  updatedAt: firebase.database.ServerValue.TIMESTAMP
                }),
                protocolVersion: RTDB_WRITE_PROTOCOL_V279,
                scope: "venue",
                venueId: leaseVenueId,
                uid: String(current?.uid || currentAuthUser?.uid || ""),
                sessionId: String(current?.sessionId || ""),
                claimSequence: Math.max(0, Number(current?.claimSequence || 0) || 0),
                fenceToken: String(current?.fenceToken || ""),
                tournamentId: String(current?.tournamentId || ""),
                registryGeneration: String(current?.registryGeneration || ""),
                leaseUntil: Math.max(0, Number(current?.leaseUntil || 0) || 0),
                status: String(current?.status || "reserving"),
                legacyMigrationV279: Boolean(current && Number(current.protocolVersion || 0) < RTDB_WRITE_PROTOCOL_V279),
                pendingClaimToken,
                pendingUid: currentAuthUser?.uid || "",
                pendingSessionId: operatorSessionIdV178(),
                pendingSessionLineageId: operatorSessionLineageIdV278(),
                pendingClaimSequence: claimSequence,
                fenceSequenceHighWater: claimSequence,
                pendingFenceToken: fenceToken,
                pendingTournamentId: requestedTargetId,
                pendingRegistryGeneration: String(effectiveContext.registryGeneration || ""),
                pendingVenueId: leaseVenueId,
                pendingReason: reason,
                pendingAt: firebase.database.ServerValue.TIMESTAMP,
                updatedAt: firebase.database.ServerValue.TIMESTAMP
              };
            });
            const reservedLease = cacheOperationLeaseV278(leaseVenueId, reservation.snapshot?.val() || null);
            syncLeaseStateToDomV178();
            if (!reservation.committed) {
              window.__mini4wdLastLeaseClaimFailureV286 = {
                reason: reservationBlockedByOtherV286 ? "held-by-other" : "reservation-not-committed",
                stage: "reservation",
                at: new Date().toISOString()
              };
              return false;
            }
            // Firebase transactions may invoke a new transaction's updater
            // with null before the server value reaches the local cache. A
            // guarded updater that returns undefined for that provisional null
            // aborts immediately and leaves the reservation pending forever.
            // Seed only that provisional pass with the server-confirmed
            // reservation; the server hash then reruns the updater against the
            // authoritative value before anything can commit.
            const runReservedLeaseTransactionV287 = updateFn => ref.transaction(
              current => updateFn(current == null ? reservedLease : current),
              null,
              false
            );

            const directRenewal = Boolean(
              reservedLease?.sessionId === operatorSessionIdV178()
              && reservedLease?.pendingClaimToken !== pendingClaimToken
            );
            if (!directRenewal && reservedLease?.pendingClaimToken !== pendingClaimToken) return false;
            const sameLineageReload = Boolean(
              !directRenewal
              && v178LineageResumeAvailable
              && v178ReloadPredecessorSessionId
              && reservedLease?.sessionId === v178ReloadPredecessorSessionId
              && reservedLease?.sessionLineageId
              && reservedLease.sessionLineageId === operatorSessionLineageIdV278()
            );
            const abandonReservedClaim = async () => {
              if (!directRenewal) {
                await runReservedLeaseTransactionV287(current => (
                  current?.pendingClaimToken === pendingClaimToken
                    ? stripPendingClaim(current)
                    : undefined
                ));
              }
              return false;
            };
            abandonReservedClaimV288 = abandonReservedClaim;
            if (!directRenewal) {
              try {
                // The active registry can change between the draft preflight
                // and the lease reservation. Once our pending slot is present,
                // re-resolve the exact running target before rotating a fence.
                const activeSnap = await db.ref(`activeTournaments/${leaseVenueId}`).get();
                const active = activeSnap.val() || null;
                const activeId = String(active?.tournamentId || active?.id || "");
                const reservedTargetId = String(reservedLease?.tournamentId || "");
                const reservedTargetStillBusy = Boolean(
                  reservedTargetId
                  && reservedLease?.sessionId
                  && Number(reservedLease.leaseUntil || 0) > firebaseServerNowV279()
                  && ["running", "starting"].includes(String(reservedLease.status || ""))
                );
                if (active?.status === "running" && activeId) {
                  if (targetId && targetId !== activeId) return abandonReservedClaim();
                  const privateSnap = await db.ref(`tournaments/${activeId}`).get();
                  const privateRecord = privateSnap.val();
                  const privateState = privateRecord?.state || privateRecord;
                  const activeGeneration = String(active.registryGeneration || "");
                  const privateVenueId = normalizeOptionalKeyV278(
                    privateState?.tournament?.venueId
                    || privateState?.tournament?.venue
                    || privateState?.tournament?.venueName
                    || ""
                  );
                  if (
                    !privateState
                    || liveFreshStatusV272(privateState) !== "running"
                    || privateVenueId !== leaseVenueId
                    || liveRegistryGenerationV278(privateState) !== activeGeneration
                  ) return abandonReservedClaim();
                  targetId = activeId;
                  effectiveContext = {
                    ...effectiveContext,
                    venueId: leaseVenueId,
                    venueName: active.venueName || privateState.tournament?.venue || "",
                    tournamentId: activeId,
                    tournamentName: active.tournamentName || privateState.tournament?.name || "",
                    status: "running",
                    registryGeneration: activeGeneration
                  };
                } else if (reservedTargetStillBusy) {
                  // A previous owner may be between its lease claim and first
                  // active/private write. Do not replace it with a blank or
                  // cross-target lease that cannot fence that start attempt.
                  return abandonReservedClaim();
                }
              } catch (error) {
                console.warn("v278 post-reservation lease target verification failed", error);
                return abandonReservedClaim();
              }
            }
            const candidateLease = directRenewal
              ? reservedLease
              : buildLeasePayloadV178(
                reason,
                { ...effectiveContext, venueId: leaseVenueId },
                {
                  claimSequence: Number(reservedLease.pendingClaimSequence || 0),
                  fenceSequenceHighWater: Number(reservedLease.fenceSequenceHighWater || reservedLease.pendingClaimSequence || 0),
                  fenceToken: String(reservedLease.pendingFenceToken || "")
                }
              );
            let pendingReplay = sameLineageReload && targetId && typeof window.__mini4wdGetPendingLiveMutationV278 === "function"
              ? window.__mini4wdGetPendingLiveMutationV278(
                targetId,
                leaseVenueId,
                String(effectiveContext.registryGeneration || "")
              )
              : null;
            if (pendingReplay?.eligible) {
              pendingReplay = await preflightPendingMutationReplayV278(
                db,
                leaseVenueId,
                targetId,
                String(effectiveContext.registryGeneration || ""),
                pendingReplay
              );
            }
            if (pendingReplay?.preflightRejected && typeof window.__mini4wdMarkPendingLiveMutationConflictV278 === "function") {
              window.__mini4wdMarkPendingLiveMutationConflictV278(pendingReplay, null, pendingReplay.preflightReason);
            }
            if (pendingReplay?.preflightDeferred) {
              if (!directRenewal) {
                await runReservedLeaseTransactionV287(current => (
                  current?.pendingClaimToken === pendingClaimToken
                    ? stripPendingClaim(current)
                    : undefined
                ));
              }
              return false;
            }
            if (pendingReplay?.preflightRejected) {
              v178LineageResumeAvailable = false;
              if (!directRenewal) {
                await runReservedLeaseTransactionV287(current => (
                  current?.pendingClaimToken === pendingClaimToken
                    ? stripPendingClaim(current)
                    : undefined
                ));
              }
              return false;
            }
            const fenceResult = await rotateLiveWriteFenceForLeaseV278(
              db,
              leaseVenueId,
              candidateLease,
              effectiveContext,
              pendingReplay?.eligible ? pendingReplay : null
            );
            const remoteStatus = liveFreshStatusV272(fenceResult.state);
            if (!fenceResult.ok || (fenceResult.state && remoteStatus !== "running")) {
              if (fenceResult.state && localTournamentMatchesV278(targetId)) {
                applyAuthoritativeTournamentStateV278(targetId, fenceResult.state);
              }
              if (directRenewal) {
                await releaseOperationLeaseV178(false, leaseVenueId);
              } else {
                await runReservedLeaseTransactionV287(current => (
                  current?.pendingClaimToken === pendingClaimToken
                    ? stripPendingClaim(current)
                    : undefined
                ));
              }
              return false;
            }

            let claimedLease = candidateLease;
            if (!directRenewal) {
              const finalized = await runReservedLeaseTransactionV287(current => {
                if (current?.pendingClaimToken !== pendingClaimToken) return;
                return buildLeasePayloadV178(
                  reason,
                  { ...effectiveContext, venueId: leaseVenueId },
                  {
                    claimSequence: Number(current.pendingClaimSequence || 0),
                    fenceSequenceHighWater: Number(current.fenceSequenceHighWater || current.pendingClaimSequence || 0),
                    fenceToken: String(current.pendingFenceToken || "")
                  }
                );
              });
              claimedLease = cacheOperationLeaseV278(leaseVenueId, finalized.snapshot?.val() || null);
              if (!finalized.committed) {
                await abandonReservedClaim();
                window.__mini4wdLastLeaseClaimFailureV286 = {
                  reason: "finalize-not-committed",
                  stage: "finalize",
                  at: new Date().toISOString()
                };
                return false;
              }
            }

            const ownershipSnap = await ref.get();
            const confirmedLease = cacheOperationLeaseV278(leaseVenueId, ownershipSnap.val() || null);
            const ownershipConfirmed = Boolean(
              confirmedLease?.sessionId === operatorSessionIdV178()
              && Number(confirmedLease?.claimSequence || 0) === Number(claimedLease?.claimSequence || 0)
              && String(confirmedLease?.fenceToken || "") === String(claimedLease?.fenceToken || "")
            );
            if (!ownershipConfirmed) return false;
            if (targetId && fenceResult.state && liveFreshStatusV272(fenceResult.state) === "running") {
              const ensureActiveRegistry = window.__mini4wdEnsureActiveRegistryForRunningV278;
              if (typeof ensureActiveRegistry !== "function") {
                await releaseOperationLeaseV178(false, leaseVenueId, {
                  tournamentId: targetId,
                  registryGeneration: String(effectiveContext.registryGeneration || "")
                });
                return false;
              }
              const activeFenceSync = await ensureActiveRegistry(
                db,
                targetId,
                fenceResult.state
              );
              if (!activeFenceSync.committed) {
                await releaseOperationLeaseV178(false, leaseVenueId, {
                  tournamentId: targetId,
                  registryGeneration: String(effectiveContext.registryGeneration || "")
                });
                return false;
              }
            }
            if (!directRenewal) {
              v178LineageResumeAvailable = false;
              v288SafeResumeSessionId = "";
            }

            if (
              pendingReplay?.eligible
              && fenceResult.replayStatus === "rejected"
              && typeof window.__mini4wdMarkPendingLiveMutationConflictV278 === "function"
            ) {
              window.__mini4wdMarkPendingLiveMutationConflictV278(pendingReplay, fenceResult.state, "private-live-changed");
            }

            const localNeedsRemote = Boolean(
              fenceResult.state
              && localTournamentMatchesV278(targetId)
              && liveFreshStatusV272(state) === "running"
              && (
                !directRenewal
                || liveFreshTimestampV272(fenceResult.state) > liveFreshTimestampV272(state)
                || liveWriteFenceV278(state) !== String(confirmedLease.fenceToken || "")
                || liveWriteFenceSequenceV278(state) !== Number(confirmedLease.claimSequence || 0)
              )
            );
            if (localNeedsRemote) applyAuthoritativeTournamentStateV278(targetId, fenceResult.state);
            if (fenceResult.state && fenceResult.replayStatus === "applied") {
              if (typeof window.__mini4wdRecordPrivateLiveAckV278 === "function") {
                window.__mini4wdRecordPrivateLiveAckV278(targetId, fenceResult.state);
              }
              const replayPublished = await forceLiveBroadcastSync("reload-pending-replay-v278", {
                expectedCurrentUpdatedAt: liveFreshTimestampV272(fenceResult.state),
                liveSyncAttemptIdV278: String(pendingReplay?.replayId || "")
              });
              if (!replayPublished && typeof queueFirebaseSave === "function") queueFirebaseSave();
            } else if (fenceResult.state && typeof window.__mini4wdObservePrivateLiveV278 === "function") {
              window.__mini4wdObservePrivateLiveV278(targetId, fenceResult.state);
            }
            window.__mini4wdLastLeaseClaim = {
              reason,
              force,
              at: new Date().toISOString(),
              sessionId: operatorSessionIdV178(),
              venueId: leaseVenueId,
              claimSequence: Number(confirmedLease.claimSequence || 0)
            };
            delete window.__mini4wdLastLeaseClaimFailureV286;
            v282LeaseAcquiredVenues.add(leaseVenueId);
            syncLeaseStateToDomV178();
            return true;
          } catch (error) {
            if (typeof abandonReservedClaimV288 === "function") {
              try { await abandonReservedClaimV288(); }
              catch (cleanupError) { console.warn("v288 pending lease cleanup failed", cleanupError); }
            }
            const errorCode = String(error?.code || "").toLowerCase();
            window.__mini4wdLastLeaseClaimFailureV286 = {
              reason: errorCode.includes("permission") ? "permission-denied" : "claim-error",
              stage: "claim",
              code: errorCode,
              at: new Date().toISOString()
            };
            console.warn("v178 lease claim failed", error);
            return false;
          }
        };
        const rawClaimPromise = previousClaim
          ? previousClaim.catch(() => false).then(executeClaim)
          : executeClaim();
        const claimPromise = rawClaimPromise.finally(() => {
          if (v178LeaseClaimInFlightByVenue.get(leaseVenueId) === claimPromise) {
            v178LeaseClaimInFlightByVenue.delete(leaseVenueId);
          }
        });
        v178LeaseClaimInFlightByVenue.set(leaseVenueId, claimPromise);
        return claimPromise;
      }

      async function releaseOperationLeaseV178(force = false, venueIdOverride = "", expectedContext = {}) {
        const db = initFirebase();
        if (!db || !currentAuthUser) return false;
        const leaseVenueId = normalizeKey(venueIdOverride || operatorVenueIdV178());
        try {
          const ref = db.ref(operationLeasePathV178(leaseVenueId));
          const knownSnap = await ref.get();
          const knownLease = cacheOperationLeaseV278(leaseVenueId, knownSnap.val() || null);
          if (!knownLease) {
            syncLeaseStateToDomV178();
            return false;
          }
          const result = await ref.transaction(current => {
            current = current == null ? knownLease : current;
            if (!current) return;
            if (
              !force
              && current.pendingClaimToken
              && current.pendingSessionId !== operatorSessionIdV178()
            ) return;
            if (!force && current.sessionId !== operatorSessionIdV178()) return;
            const expectedTournamentId = String(expectedContext.tournamentId || "");
            const expectedHasGeneration = Object.prototype.hasOwnProperty.call(expectedContext, "registryGeneration");
            if (!force && expectedTournamentId && String(current.tournamentId || "") !== expectedTournamentId) return;
            if (
              !force
              && expectedHasGeneration
              && String(current.registryGeneration || "") !== String(expectedContext.registryGeneration || "")
            ) return;
            const {
              pendingClaimToken,
              pendingUid,
              pendingSessionId,
              pendingSessionLineageId,
              pendingClaimSequence,
              pendingFenceToken,
              pendingTournamentId,
              pendingRegistryGeneration,
              pendingVenueId,
              pendingReason,
              pendingAt,
              ...releasedLease
            } = current;
            return {
              ...releasedLease,
              protocolVersion: RTDB_WRITE_PROTOCOL_V279,
              scope: "venue",
              venueId: leaseVenueId,
              uid: String(current.uid || ""),
              sessionId: "",
              sessionLineageId: "",
              claimSequence: Math.max(0, Number(current.claimSequence || 0) || 0),
              fenceSequenceHighWater: Math.max(
                0,
                Number(current.claimSequence || 0) || 0,
                Number(current.fenceSequenceHighWater || 0) || 0
              ),
              fenceToken: String(current.fenceToken || ""),
              tournamentId: String(current.tournamentId || ""),
              registryGeneration: String(current.registryGeneration || ""),
              leaseUntil: 0,
              status: "released",
              legacyCleanupV279: Number(current.protocolVersion || 0) < RTDB_WRITE_PROTOCOL_V279,
              reason: force ? "force-release" : "release",
              releasedAt: Date.now(),
              updatedAt: firebase.database.ServerValue.TIMESTAMP
            };
          }, null, false);
          cacheOperationLeaseV278(leaseVenueId, result.snapshot?.val() || null);
          syncLeaseStateToDomV178();
          return result.committed;
        } catch (error) {
          console.warn("v178 lease release failed", error);
          return false;
        }
      }

      async function writeOperatorHeartbeatV178(reason = "heartbeat") {
        if (!shouldRunOperatorPresenceV178()) return false;
        const db = initFirebase();
        if (!db || !currentAuthUser) return false;
        const path = operatorSessionPathV178();
        const existing = v288HeartbeatInFlightByPath.get(path);
        if (existing) return existing;
        const operation = (async () => {
          const now = Date.now();
          const payload = {
            protocolVersion: RTDB_WRITE_PROTOCOL_V279,
            sessionId: operatorSessionIdV178(),
            uid: currentAuthUser.uid,
            email: currentAuthUser.email || "",
            venueId: operatorVenueIdV178(),
            venueName: currentVenueName(),
            tournamentId: getCurrentTournamentId(),
            tournamentName: state?.tournament?.name || "",
            tournamentStatus: state?.tournament?.status || "draft",
            page: getHashParams().get("view") || "operator",
            online: true,
            reason,
            clientUpdatedAt: now,
            updatedAt: firebase.database.ServerValue.TIMESTAMP,
            build: mini4wdBuildLabel()
          };
          try {
            const ref = db.ref(path);
            if (v178LastSessionPath !== path) {
              v178LastSessionPath = path;
              try { ref.onDisconnect().remove(); } catch (error) {}
            }
            await ref.update(payload);
            v178LastHeartbeatAt = now;
            updateSessionPanelDomV178();
            if (isLeaseMineV178()) await claimOperationLeaseV178("heartbeat", false);
            else {
              const lease = await refreshOperationLeaseV178();
              const venueId = operatorVenueIdV178();
              const safeResume = await refreshSafeSessionResumeV288(db, venueId, lease);
              const status = String(state?.tournament?.status || "draft");
              if (
                status === "running"
                && (!isLeaseHeldByOtherV178() || safeResume)
              ) {
                await claimOperationLeaseV178("auto-resume", false);
              } else if (
                status === "draft"
                && isVenueUser()
                && !v282LeaseAcquiredVenues.has(venueId)
                && (!isLeaseHeldByOtherV178() || safeResume)
              ) {
                await claimOperationLeaseV178("auto-enter-v282", false);
              }
            }
            return true;
          } catch (error) {
            console.warn("v178 heartbeat failed", error);
            return false;
          }
        })();
        v288HeartbeatInFlightByPath.set(path, operation);
        try {
          return await operation;
        } finally {
          if (v288HeartbeatInFlightByPath.get(path) === operation) {
            v288HeartbeatInFlightByPath.delete(path);
          }
        }
      }

      function scheduleRecoveryCheckV178(reason = "render") {
        clearTimeout(v178RecoveryTimer);
        v178RecoveryTimer = setTimeout(() => refreshRecoveryCandidateV178(reason), 420);
      }

      function recoverySignatureV178(candidate) {
        if (!candidate) return "";
        return `${candidate.id}|${candidate.remoteUpdatedAt}|${candidate.reason}`;
      }

      function setRecoveryCandidateV178(candidate) {
        const nextSig = recoverySignatureV178(candidate);
        const changed = nextSig !== v178RecoverySignature;
        v178RecoveryCandidate = candidate;
        v178RecoverySignature = nextSig;
        if (changed && shouldRunOperatorPresenceV178()) {
          setTimeout(() => {
            try { if (typeof renderOperator === "function") renderOperator(); } catch (error) {}
          }, 0);
        }
      }

      async function refreshRecoveryCandidateV178(reason = "manual") {
        if (v178RecoveryBusy || !shouldRunOperatorPresenceV178()) return v178RecoveryCandidate;
        const db = initFirebase();
        if (!db || !currentAuthUser) return null;
        v178RecoveryBusy = true;
        try {
          const activeSnap = await db.ref(`activeTournaments/${operatorVenueIdV178()}`).get();
          const active = activeSnap.val();
          const id = active?.tournamentId || active?.id || "";
          if (!id || active?.status !== "running") {
            setRecoveryCandidateV178(null);
            return null;
          }
          const stateSnap = await db.ref(`tournaments/${id}/state`).get();
          const payload = stateSnap.val();
          if (!payload || payload?.tournament?.status !== "running") {
            setRecoveryCandidateV178(null);
            return null;
          }
          const remoteUpdatedAt = Number(payload.updatedAt || 0);
          const localUpdatedAt = Number(state?.updatedAt || 0);
          const localId = getCurrentTournamentId();
          const sameTournament = id === localId;
          const remoteNewer = remoteUpdatedAt > localUpdatedAt + 1500;
          const shouldOffer = !sameTournament || state?.tournament?.status !== "running" || remoteNewer;
          if (!shouldOffer) {
            setRecoveryCandidateV178(null);
            return null;
          }
          const candidate = {
            id,
            active,
            payload,
            remoteUpdatedAt,
            localUpdatedAt,
            sameTournament,
            remoteNewer,
            reason,
            label: `${payload.tournament?.venue || active.venueName || "경기장"} · ${payload.tournament?.name || active.tournamentName || "대회명 미입력"}`
          };
          setRecoveryCandidateV178(candidate);
          return candidate;
        } catch (error) {
          console.warn("v178 recovery candidate check failed", error);
          return v178RecoveryCandidate;
        } finally {
          v178RecoveryBusy = false;
        }
      }

      function canWriteByLeaseV178(actionName = "이 작업") {
        if (!currentAuthUser || !canOperate()) return true;
        if (!state?.tournament || state.tournament.status !== "running") return true;
        if (!isOperationLeaseLoadedV278()) {
          refreshOperationLeaseV178().then(() => {
            if (!isLeaseHeldByOtherV178() && !isLeaseMineV178()) claimOperationLeaseV178("auto-check", false);
          });
          alert(`${actionName} 전 운영권을 확인하는 중입니다. 잠시 후 다시 눌러주세요.`);
          return false;
        }
        if (isLeaseHeldByOtherV178()) {
          alert(`${actionName}은 현재 다른 브라우저가 운영권을 가지고 있어 실행할 수 없습니다.\n운영자: ${operationOwnerLabelV178()}`);
          return false;
        }
        if (!isLeaseMineV178()) {
          claimOperationLeaseV178("auto-action", false).then(ok => {
            if (ok && typeof renderOperator === "function") renderOperator();
          });
          alert(`${actionName} 전 운영권을 가져오는 중입니다. 완료 후 다시 눌러주세요.`);
          return false;
        }
        return true;
      }

      function isBackgroundLiveSyncReasonV270(reason = "") {
        const text = String(reason || "");
        return /operator-render|operator-fallback|createPointNextStage|setBroadcastStage|activateNextRoundAfterFinalist|goToNextRoundAfterFinalist|confirmRoundFinalist|createFinalRace|createCrowSemiFinal|createCrowFinalFromSemi|toggleFinalWinner|live-button-open-v267|viewer-open-v267|queued|v269|v270|v271|v272/.test(text);
      }

      function canPublishLiveNowV270() {
        if (!currentAuthUser || !canOperate()) return true;
        if (!state?.tournament || state.tournament.status !== "running") return true;
        if (!isOperationLeaseLoadedV278()) return false;
        if (isLeaseHeldByOtherV178()) return false;
        return isLeaseMineV178();
      }

      async function ensureWritableLeaseForBackgroundSyncV270(reason = "background-live-sync") {
        if (!currentAuthUser || !canOperate()) return true;
        if (!state?.tournament || state.tournament.status !== "running") return true;
        try {
          if (!isOperationLeaseLoadedV278()) await refreshOperationLeaseV178();
          if (isLeaseHeldByOtherV178()) {
            syncLeaseStateToDomV178();
            return false;
          }
          if (!isLeaseMineV178()) {
            await claimOperationLeaseV178(`live-${String(reason || "sync").slice(0, 56)}`, false);
          }
          if (!isLeaseMineV178() && !isLeaseHeldByOtherV178()) await refreshOperationLeaseV178();
          syncLeaseStateToDomV178();
          return isLeaseMineV178();
        } catch (error) {
          console.warn("v270 background lease sync failed", error);
          return false;
        }
      }

      function runAfterWritableLeaseV270(reason, callback) {
        return ensureWritableLeaseForBackgroundSyncV270(reason).then(ok => {
          if (!ok) return false;
          return callback();
        }).catch(error => {
          console.warn("v270 leased live sync failed", error);
          return false;
        });
      }

      async function recoverRemoteTournamentV178(id = "") {
        const targetId = id || v178RecoveryCandidate?.id || "";
        if (!targetId) {
          alert("복구할 진행중 대회를 찾지 못했습니다.");
          return false;
        }
        const db = initFirebase();
        if (!db || !currentAuthUser) {
          alert("로그인 상태가 필요합니다.");
          return false;
        }
        const initial = await readVerifiedRunningTournamentV278(db, targetId);
        if (!initial.valid) {
          alert("원격 진행 상태와 활성 레지스트리가 일치하지 않습니다.");
          return false;
        }
        const label = `${initial.privateState?.tournament?.venue || "경기장"} · ${initial.privateState?.tournament?.name || "대회명 미입력"}`;
        if (!confirm(`${label}\n이 진행 상태를 현재 브라우저로 이어받을까요?`)) return false;
        const leaseClaimed = await claimOperationLeaseV178("remote-recovery", true, {
          venueId: initial.venueId,
          venueName: initial.privateState?.tournament?.venue || initial.privateState?.tournament?.venueName || "",
          tournamentId: targetId,
          tournamentName: initial.privateState?.tournament?.name || "",
          status: "running",
          registryGeneration: initial.registryGeneration
        });
        if (!leaseClaimed) {
          alert("진행 대회의 운영권을 가져오지 못했습니다.");
          return false;
        }
        let verified;
        try {
          verified = await readVerifiedRunningTournamentV278(db, targetId);
        } catch (error) {
          await releaseClaimedOperationLeaseExactV278(initial.venueId, targetId, initial.registryGeneration);
          alert("확인하는 동안 서버의 진행 대회를 다시 읽지 못해 복구를 중단했습니다.\n" + (error?.message || error));
          return false;
        }
        if (
          !verified.valid
          || verified.venueId !== initial.venueId
          || verified.registryGeneration !== initial.registryGeneration
        ) {
          await releaseClaimedOperationLeaseExactV278(initial.venueId, targetId, initial.registryGeneration);
          alert("확인하는 동안 서버의 진행 대회가 변경되어 복구를 중단했습니다.");
          return false;
        }
        applyAuthoritativeTournamentStateV278(targetId, verified.privateState);
        createAutoSnapshot("새로고침/다중접속 원격 복구");
        logTournamentAction("원격 진행 상태 복구", targetId);
        setRecoveryCandidateV178(null);
        renderOperator();
        return true;
      }

      function operationTakeoverFailureCopyV285(reason = "") {
        if (reason === "snapshot-save-failed") return "기존 로컬 진행 상태를 보관하지 못해 운영권 복구를 중단했습니다. 브라우저 저장 공간을 확인하세요.";
        if (reason === "server-transition") return "서버에서 대회 시작 또는 종료가 처리 중입니다. 잠시 뒤 새로고침하고 다시 시도하세요.";
        if (reason === "server-invalid") return "서버 진행 대회의 연결 정보가 일치하지 않습니다. 진행 대회 확인을 먼저 실행하세요.";
        if (reason === "server-read-failed") return "서버의 진행 대회 상태를 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.";
        if (reason === "claim-failed") return operationLeaseStartFailureMessageV286();
        return "운영권을 안전하게 확인하지 못했습니다. 새로고침한 뒤 다시 시도하세요.";
      }

      function rememberOperationTakeoverV285(payload = {}) {
        window.__mini4wdLastLeaseTakeoverV285 = {
          ok: Boolean(payload.ok),
          mode: String(payload.mode || ""),
          reason: String(payload.reason || ""),
          venueId: String(payload.venueId || ""),
          tournamentId: String(payload.tournamentId || ""),
          snapshotSaved: Boolean(payload.snapshotSaved),
          at: new Date().toISOString()
        };
      }

      async function resolveOperationTakeoverPreflightV285() {
        const venueId = normalizeKey(operatorVenueIdV178());
        const venueName = state?.tournament?.venue || state?.tournament?.venueName || currentVenueName() || "";
        const localRunning = state?.tournament?.status === "running";
        const localTournamentId = localRunning ? getWritableTournamentIdV278(state) : "";
        const localGeneration = localRunning ? liveRegistryGenerationV278(state) : "";
        const localContext = localRunning ? {
          venueId,
          venueName,
          tournamentId: localTournamentId,
          tournamentName: state?.tournament?.name || "",
          status: "running",
          registryGeneration: localGeneration
        } : { venueId, venueName, tournamentId: "", status: "draft" };
        const db = initFirebase();
        if (!currentAuthUser || !canOperate()) {
          return { ok: true, mode: "local-only", venueId, context: localContext };
        }
        if (!db) return { ok: false, reason: "server-read-failed", venueId };

        let active = null;
        try {
          const activeSnap = await db.ref(`activeTournaments/${venueId}`).get();
          active = activeSnap.val() || null;
        } catch (error) {
          console.warn("v285 operation takeover active lookup failed", error);
          return { ok: false, reason: "server-read-failed", venueId };
        }

        if (active) {
          const activeId = String(active.tournamentId || active.id || "");
          if (active.status !== "running" || !activeId) {
            return { ok: false, reason: "server-transition", venueId };
          }
          try {
            const verified = await readVerifiedRunningTournamentV278(db, activeId);
            if (!verified.valid || verified.venueId !== venueId) {
              return { ok: false, reason: "server-invalid", venueId, tournamentId: activeId };
            }
            const remoteGeneration = String(verified.registryGeneration || "");
            const localIdentityDiffers = Boolean(
              localRunning
              && (
                String(localTournamentId || "") !== activeId
                || String(localGeneration || "") !== remoteGeneration
              )
            );
            let snapshotSaved = false;
            if (localIdentityDiffers) {
              const proceed = confirm("이 브라우저의 진행 상태와 서버 진행 대회가 다릅니다.\n현재 로컬 상태를 자동 보관한 뒤 서버 진행 상태로 전환할까요?");
              if (!proceed) return { ok: false, reason: "cancelled", venueId, tournamentId: activeId };
              snapshotSaved = createAutoSnapshot("운영권 복구 전 로컬 진행 보관");
              if (!snapshotSaved) return { ok: false, reason: "snapshot-save-failed", venueId, tournamentId: activeId };
            }
            return {
              ok: true,
              mode: localIdentityDiffers ? "server-running-replace" : "server-running",
              venueId,
              tournamentId: activeId,
              snapshotSaved,
              context: {
                venueId,
                venueName: active.venueName || verified.privateState?.tournament?.venue || venueName,
                tournamentId: activeId,
                tournamentName: active.tournamentName || verified.privateState?.tournament?.name || "",
                status: "running",
                registryGeneration: remoteGeneration
              }
            };
          } catch (error) {
            console.warn("v285 operation takeover running verification failed", error);
            return { ok: false, reason: "server-read-failed", venueId, tournamentId: activeId };
          }
        }

        if (localRunning) {
          const proceed = confirm("서버에 등록된 진행 대회는 없지만 이 브라우저에는 이전 진행 상태가 남아 있습니다.\n현재 상태를 자동 보관한 뒤 새 대회 준비 상태로 전환하고 운영권을 가져올까요?");
          if (!proceed) return { ok: false, reason: "cancelled", venueId, tournamentId: localTournamentId };
          const snapshotSaved = createAutoSnapshot("서버 미등록 로컬 진행 자동 보관");
          if (!snapshotSaved) return { ok: false, reason: "snapshot-save-failed", venueId, tournamentId: localTournamentId };
          prepareNextTournamentDraftV116("stale-local-operation-recovery-v285");
          return {
            ok: true,
            mode: "stale-local-reset",
            venueId,
            tournamentId: "",
            snapshotSaved: true,
            context: {
              venueId,
              venueName: state?.tournament?.venue || venueName,
              tournamentId: "",
              tournamentName: state?.tournament?.name || "",
              status: "draft"
            }
          };
        }

        return { ok: true, mode: "draft", venueId, context: localContext };
      }

      async function takeoverOperationLeaseV178(force = true) {
        if (isLeaseHeldByOtherV178() && !confirm(`현재 운영권: ${operationOwnerLabelV178()}\n이 브라우저로 운영권을 가져올까요?`)) return false;
        const preflight = await resolveOperationTakeoverPreflightV285();
        if (!preflight.ok) {
          rememberOperationTakeoverV285({ ...preflight, ok: false });
          if (preflight.reason !== "cancelled") alert(operationTakeoverFailureCopyV285(preflight.reason));
          return false;
        }

        const ok = await claimOperationLeaseV178(force ? "manual-takeover-v285" : "manual-v285", force, preflight.context || {});
        if (!ok) {
          rememberOperationTakeoverV285({ ...preflight, ok: false, reason: "claim-failed" });
          alert(operationTakeoverFailureCopyV285("claim-failed"));
          return false;
        }

        const venueId = normalizeKey(preflight.venueId || operatorVenueIdV178());
        const claimedLease = cachedOperationLeaseV278(venueId);
        const claimedTournamentId = String(claimedLease?.tournamentId || "");
        const claimedGeneration = String(claimedLease?.registryGeneration || "");
        if (claimedTournamentId) {
          try {
            const db = initFirebase();
            const verified = await readVerifiedRunningTournamentV278(db, claimedTournamentId);
            if (
              !verified.valid
              || verified.venueId !== venueId
              || String(verified.registryGeneration || "") !== claimedGeneration
            ) {
              await releaseClaimedOperationLeaseExactV278(venueId, claimedTournamentId, claimedGeneration);
              rememberOperationTakeoverV285({ ...preflight, ok: false, reason: "server-invalid", tournamentId: claimedTournamentId });
              alert("운영권 확인 중 서버 진행 상태가 변경되었습니다. 진행 대회 확인 후 다시 시도하세요.");
              return false;
            }
            applyAuthoritativeTournamentStateV278(claimedTournamentId, verified.privateState);
          } catch (error) {
            await releaseClaimedOperationLeaseExactV278(venueId, claimedTournamentId, claimedGeneration);
            rememberOperationTakeoverV285({ ...preflight, ok: false, reason: "server-read-failed", tournamentId: claimedTournamentId });
            alert("운영권을 가져온 뒤 최신 진행 상태를 확인하지 못했습니다.");
            return false;
          }
        } else if (initFirebase() && currentAuthUser && canOperate() && state?.tournament?.status === "running") {
          await releaseOperationLeaseV178(false, venueId);
          rememberOperationTakeoverV285({ ...preflight, ok: false, reason: "server-invalid" });
          alert("서버 진행 대회 없이 로컬 진행 상태만 남아 있어 운영권을 중단했습니다. 다시 시도해 안전 복구를 완료하세요.");
          return false;
        }

        rememberOperationTakeoverV285({
          ...preflight,
          ok: true,
          mode: claimedTournamentId ? "server-running" : preflight.mode,
          tournamentId: claimedTournamentId
        });
        logTournamentAction(force ? "운영권 가져오기" : "운영권 확보", operatorSessionIdV178());
        renderOperator();
        return true;
      }

      async function releaseCurrentOperationLeaseV281() {
        if (!currentAuthUser || !canOperate()) return false;
        if (!isOperationLeaseLoadedV278()) await refreshOperationLeaseV178();
        if (!isLeaseMineV178()) {
          alert("이 브라우저가 보유한 운영권이 없습니다.");
          if (typeof renderOperator === "function") renderOperator();
          return false;
        }
        const released = await releaseOperationLeaseV178(false);
        if (!released) {
          alert("운영권을 해제하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도하세요.");
          return false;
        }
        retireLegacyOperationLockV281();
        if (typeof renderOperator === "function") renderOperator();
        return true;
      }

      function renderOperationSessionPanelV178() {
        const leaseUi = operationLeaseUiStateV282();
        const heartbeatText = v178LastHeartbeatAt ? formatDateTimeLocal(new Date(v178LastHeartbeatAt)) : "-";
        const recovery = v178RecoveryCandidate;
        return `<section class="ops-panel session-lease-panel-v178">
          <div class="session-lease-head-v178">
            <div>
              <strong>운영권 보호와 복구 상태</strong>
              <span class="session-chip-v178 ${leaseUi.className}" data-v178-lease-chip>${escapeHtml(leaseUi.text)}</span>
              <span class="hint">남은 시간 <span data-v178-lease-remaining>${escapeHtml(leaseRemainingTextV178())}</span></span>
            </div>
            <div class="session-actions-v178">
              <button class="${isLeaseMineV178() ? "ghost" : "primary"}" data-v282-lease-acquire onclick="takeoverOperationLeaseV178(true)">운영권 가져오기</button>
              <button class="ghost" data-v282-lease-release onclick="releaseCurrentOperationLeaseV281()" ${isLeaseMineV178() ? "" : "disabled"}>운영권 해제</button>
              <button class="ghost" onclick="refreshOperationLeaseV178().then(()=>renderOperator())">새로고침</button>
              <button class="ghost" onclick="refreshRecoveryCandidateV178('manual').then(()=>renderOperator())">진행 대회 확인</button>
            </div>
          </div>
          ${recovery ? `<div class="recovery-card-v178"><div><b>이어받을 진행 대회</b><span>${escapeHtml(recovery.label)} · ${escapeHtml(formatDateTimeLocal(new Date(recovery.remoteUpdatedAt || Date.now())))}</span></div><button class="primary" onclick="recoverRemoteTournamentV178('${escapeAttr(recovery.id)}')">이 상태로 복구</button></div>` : `<div class="hint recovery-empty-v178">복구할 진행 대회가 없습니다.</div>`}
        </section>`;
      }

      function startOperatorPresenceV178() {
        operatorSessionIdV178();
        if (!shouldRunOperatorPresenceV178()) return;
        if (!v178HeartbeatTimer) {
          v178HeartbeatTimer = setInterval(() => writeOperatorHeartbeatV178("interval"), OPERATOR_SESSION_HEARTBEAT_MS_V178);
        }
        writeOperatorHeartbeatV178("render");
        scheduleRecoveryCheckV178("render");
      }

      const originalCanModifyTournamentActionV178 = typeof canModifyTournamentAction === "function" ? canModifyTournamentAction : null;
      if (originalCanModifyTournamentActionV178 && !originalCanModifyTournamentActionV178.__v178Wrapped) {
        const wrappedCanModifyTournamentActionV178 = function canModifyTournamentActionV178(actionName = "이 작업"){
          if (!originalCanModifyTournamentActionV178.apply(this, arguments)) return false;
          return canWriteByLeaseV178(actionName);
        };
        wrappedCanModifyTournamentActionV178.__v178Wrapped = true;
        try { canModifyTournamentAction = wrappedCanModifyTournamentActionV178; window.canModifyTournamentAction = wrappedCanModifyTournamentActionV178; } catch (error) {}
      }

      const originalStartTournamentAsyncV178 = typeof startTournamentAsync === "function" ? startTournamentAsync : null;
      if (originalStartTournamentAsyncV178 && !originalStartTournamentAsyncV178.__v178Wrapped) {
        const wrappedStartTournamentAsyncV178 = async function startTournamentAsyncV178(){
          return originalStartTournamentAsyncV178.apply(this, arguments);
        };
        wrappedStartTournamentAsyncV178.__v178Wrapped = true;
        try { startTournamentAsync = wrappedStartTournamentAsyncV178; window.startTournamentAsync = wrappedStartTournamentAsyncV178; } catch (error) {}
      }

      const originalAcquireOperationLockV178 = typeof acquireOperationLock === "function" ? acquireOperationLock : null;
      if (originalAcquireOperationLockV178 && !originalAcquireOperationLockV178.__v178Wrapped) {
        const wrappedAcquireOperationLockV178 = async function acquireOperationLockV178(){
          const ok = await claimOperationLeaseV178("manual-lock", false);
          if (!ok) return alert("다른 브라우저가 운영권을 가지고 있어 잠금할 수 없습니다.");
          if (serverOperationLeaseIsAuthoritativeV281()) {
            retireLegacyOperationLockV281();
            if (typeof renderOperator === "function") renderOperator();
            return true;
          }
          return originalAcquireOperationLockV178.apply(this, arguments);
        };
        wrappedAcquireOperationLockV178.__v178Wrapped = true;
        try { acquireOperationLock = wrappedAcquireOperationLockV178; window.acquireOperationLock = wrappedAcquireOperationLockV178; } catch (error) {}
      }

      const originalReleaseOperationLockV178 = typeof releaseOperationLock === "function" ? releaseOperationLock : null;
      if (originalReleaseOperationLockV178 && !originalReleaseOperationLockV178.__v178Wrapped) {
        const wrappedReleaseOperationLockV178 = function releaseOperationLockV178(force = false){
          if (serverOperationLeaseIsAuthoritativeV281()) {
            retireLegacyOperationLockV281();
            return releaseOperationLeaseV178(Boolean(force)).then(released => {
              if (typeof renderOperator === "function") renderOperator();
              return released;
            });
          }
          const result = originalReleaseOperationLockV178.apply(this, arguments);
          releaseOperationLeaseV178(Boolean(force));
          return result;
        };
        wrappedReleaseOperationLockV178.__v178Wrapped = true;
        try { releaseOperationLock = wrappedReleaseOperationLockV178; window.releaseOperationLock = wrappedReleaseOperationLockV178; } catch (error) {}
      }

      const originalQueueFirebaseSaveV178 = typeof queueFirebaseSave === "function" ? queueFirebaseSave : null;
      if (originalQueueFirebaseSaveV178 && !originalQueueFirebaseSaveV178.__v178Wrapped) {
        const wrappedQueueFirebaseSaveV178 = function queueFirebaseSaveV178(){
          if (state?.tournament?.status === "running" && currentAuthUser && canOperate() && (!isOperationLeaseLoadedV278() || !isLeaseMineV178())) {
            const self = this;
            const args = arguments;
            runAfterWritableLeaseV270("queued-save", () => originalQueueFirebaseSaveV178.apply(self, args));
            return false;
          }
          if (state?.tournament?.status === "running" && !canWriteByLeaseV178("저장")) return false;
          return originalQueueFirebaseSaveV178.apply(this, arguments);
        };
        wrappedQueueFirebaseSaveV178.__v178Wrapped = true;
        try { queueFirebaseSave = wrappedQueueFirebaseSaveV178; window.queueFirebaseSave = wrappedQueueFirebaseSaveV178; } catch (error) {}
      }

      const originalForceLiveBroadcastSyncV178 = typeof forceLiveBroadcastSync === "function" ? forceLiveBroadcastSync : null;
      if (originalForceLiveBroadcastSyncV178 && !originalForceLiveBroadcastSyncV178.__v178Wrapped) {
        const wrappedForceLiveBroadcastSyncV178 = function forceLiveBroadcastSyncV178(reason = "manual"){
          if (state?.tournament?.status === "running" && currentAuthUser && canOperate() && (!isOperationLeaseLoadedV278() || !isLeaseMineV178()) && isBackgroundLiveSyncReasonV270(reason)) {
            const self = this;
            const args = arguments;
            return runAfterWritableLeaseV270(reason, () => originalForceLiveBroadcastSyncV178.apply(self, args));
          }
          if (state?.tournament?.status === "running" && !canWriteByLeaseV178("LIVE 동기화")) return Promise.resolve(false);
          return originalForceLiveBroadcastSyncV178.apply(this, arguments);
        };
        wrappedForceLiveBroadcastSyncV178.__v178Wrapped = true;
        try { forceLiveBroadcastSync = wrappedForceLiveBroadcastSyncV178; window.forceLiveBroadcastSync = wrappedForceLiveBroadcastSyncV178; } catch (error) {}
      }

      const originalRenderOperationPanelV178 = typeof renderOperationPanel === "function" ? renderOperationPanel : null;
      if (originalRenderOperationPanelV178 && !originalRenderOperationPanelV178.__v178Wrapped) {
        const wrappedRenderOperationPanelV178 = function renderOperationPanelV178(){
          return `${originalRenderOperationPanelV178.apply(this, arguments)}${renderOperationSessionPanelV178()}`;
        };
        wrappedRenderOperationPanelV178.__v178Wrapped = true;
        try { renderOperationPanel = wrappedRenderOperationPanelV178; window.renderOperationPanel = wrappedRenderOperationPanelV178; } catch (error) {}
      }

      const originalRenderOperatorV178 = typeof renderOperator === "function" ? renderOperator : null;
      if (originalRenderOperatorV178 && !originalRenderOperatorV178.__v178Wrapped) {
        const wrappedRenderOperatorV178 = function renderOperatorV178(){
          startOperatorPresenceV178();
          return originalRenderOperatorV178.apply(this, arguments);
        };
        wrappedRenderOperatorV178.__v178Wrapped = true;
        try { renderOperator = wrappedRenderOperatorV178; window.renderOperator = wrappedRenderOperatorV178; } catch (error) {}
      }

      const originalLoadActiveTournamentV135 = window.loadActiveTournamentV135;
      if (typeof originalLoadActiveTournamentV135 === "function" && !originalLoadActiveTournamentV135.__v178Wrapped) {
        window.loadActiveTournamentV135 = async function loadActiveTournamentV178(id){
          const loaded = await originalLoadActiveTournamentV135.apply(this, arguments);
          if (loaded !== true) return false;
          setRecoveryCandidateV178(null);
          if (typeof renderOperator === "function") renderOperator();
          return true;
        };
        window.loadActiveTournamentV135.__v178Wrapped = true;
      }

      window.claimOperationLeaseV178 = claimOperationLeaseV178;
      window.releaseOperationLeaseV178 = releaseOperationLeaseV178;
      window.refreshOperationLeaseV178 = refreshOperationLeaseV178;
      window.__mini4wdVerifyOperationLeaseV278 = verifyOperationLeaseOwnershipV278;
      window.takeoverOperationLeaseV178 = takeoverOperationLeaseV178;
      window.releaseCurrentOperationLeaseV281 = releaseCurrentOperationLeaseV281;
      window.recoverRemoteTournamentV178 = recoverRemoteTournamentV178;
      window.refreshRecoveryCandidateV178 = refreshRecoveryCandidateV178;
      window.__mini4wdCanPublishLiveNowV270 = canPublishLiveNowV270;
      window.__mini4wdEnsureWritableLeaseForLiveSyncV270 = ensureWritableLeaseForBackgroundSyncV270;
      window.__mini4wdWriteOperatorHeartbeatV178 = writeOperatorHeartbeatV178;
      window.__mini4wdLeaseReliabilityV288 = {
        stalePresenceMs: OPERATOR_SESSION_STALE_MS_V288,
        canResumeSameAccountLease: canResumeSameAccountLeaseV288
      };
      window.__mini4wdGetLiveWriteFenceV278 = () => {
        const lease = cachedOperationLeaseV278();
        return isLeaseMineV178(lease)
          ? { id: String(lease?.fenceToken || ""), sequence: Number(lease?.claimSequence || 0) }
          : "";
      };
      window.__mini4wdOperatorSession = {
        sessionId: operatorSessionIdV178(),
        lineageId: operatorSessionLineageIdV278(),
        authority: "server-lease-v281",
        leaseMs: OPERATION_LEASE_MS_V178,
        heartbeatMs: OPERATOR_SESSION_HEARTBEAT_MS_V178,
        paths: ["operationLocks/leases/{venueId}", "operationLocks/sessions/{venueId}/{uid}/{sessionId}"]
      };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          refreshOperationLeaseV178().then(() => writeOperatorHeartbeatV178("visible"));
          scheduleRecoveryCheckV178("visible");
        }
      });
      window.addEventListener("pagehide", () => {
        try {
          const db = initFirebase();
          if (db && currentAuthUser && v178LastSessionPath) db.ref(v178LastSessionPath).update({ online: false, hiddenAt: firebase.database.ServerValue.TIMESTAMP }).catch(() => {});
        } catch (error) {}
      });
      setTimeout(() => {
        startOperatorPresenceV178();
        if (shouldRunOperatorPresenceV178() && typeof renderOperator === "function") renderOperator();
      }, 0);
    })();

    /* v124 device UI audit runtime: apply mode immediately and after all render mutations */
    (function installDeviceUiModeRuntime(){
      if (window.__mini4wdDeviceUiModeRuntimeInstalled) return;
      window.__mini4wdDeviceUiModeRuntimeInstalled = true;
      const MODE_CLASSES = ["ui-mode-pc", "ui-mode-mobile", "ui-mode-tv"];
      const PAGE_CLASSES = Array.from(MINI4WD_PAGE_CLASSES);
      let pending = 0;

      function hashViewV124(){
        try { return (getHashParams().get("view") || "operator").trim(); }
        catch (error) { return "operator"; }
      }
      function isMobileViewportV124(){
        try {
          if (window.matchMedia && window.matchMedia("(max-width: 760px)").matches) return true;
          if (window.matchMedia && window.matchMedia("(pointer: coarse) and (max-width: 1024px)").matches) return true;
          return window.innerWidth <= 760;
        } catch (error) { return false; }
      }
      function pageClassV124(view){
        const surface = document.documentElement.getAttribute("data-ui-surface") || "";
        if (surface === "operator") return "ui-page-operator";
        if (surface === "player-management") return "ui-page-db";
        if (surface === "admin-accounts" || surface === "admin-matches") return "ui-page-admin";
        if (surface === "dashboard") return "ui-page-dashboard";
        if (surface === "live-lobby") return "ui-page-live-lobby";
        if (surface === "mobile-live") return "ui-page-mobile-live";
        if (surface === "tv-live") return "ui-page-tv-live";
        if (surface === "login") return "ui-page-login";
        if (surface === "restricted") return "ui-page-restricted";
        if (surface === "print") return "ui-page-print";
        if (surface === "error") return "ui-page-error";
        if (view === "db") return "ui-page-db";
        if (view === "admin") return "ui-page-admin";
        if (view === "admin-matches") return "ui-page-admin";
        if (view === "dashboard") return "ui-page-dashboard";
        if (view === "live-lobby" || view === "live-list" || view === "lobby") return "ui-page-live-lobby";
        if (view === "mobile" || view === "mobile-live" || view === "live") return "ui-page-mobile-live";
        if (view === "tv" || view === "tv-live") return "ui-page-tv-live";
        if (view === "print") return "ui-page-print";
        if (view === "login") return "ui-page-login";
        return "ui-page-operator";
      }
      function modeV124(view){
        const surface = document.documentElement.getAttribute("data-ui-surface") || "";
        if (surface === "tv-live") return "tv";
        if (surface === "mobile-live") return "mobile";
        if (surface === "print") return "pc";
        if (surface) return isMobileViewportV124() ? "mobile" : "pc";
        if (view === "tv" || view === "tv-live") return "tv";
        if (view === "mobile" || view === "mobile-live" || view === "live") return "mobile";
        return isMobileViewportV124() ? "mobile" : "pc";
      }
      function stampTableLabelsV124(root){
        try {
          (root || document).querySelectorAll("table.roster-table, table.admin-table").forEach(table => {
            const headers = Array.from(table.querySelectorAll("thead th")).map(th => (th.textContent || "").replace(/▲|▼/g, "").trim() || "항목");
            table.querySelectorAll("tbody tr").forEach(row => {
              Array.from(row.children).forEach((cell, idx) => {
                if (!cell.getAttribute("data-label")) cell.setAttribute("data-label", headers[idx] || "항목");
              });
            });
          });
        } catch (error) {}
      }
      function applyV124(){
        try {
          const view = hashViewV124();
          const mode = modeV124(view);
          const page = pageClassV124(view);
          MODE_CLASSES.forEach(cls => document.body.classList.remove(cls));
          PAGE_CLASSES.forEach(cls => document.body.classList.remove(cls));
          document.body.classList.add(`ui-mode-${mode}`, page);
          if (mode === "tv") document.body.classList.add("tv-mode");
          else document.body.classList.remove("tv-mode");
          document.documentElement.setAttribute("data-ui-mode", mode);
          document.documentElement.setAttribute("data-ui-page", page);
          stampTableLabelsV124(document);
        } catch (error) { console.warn("v124 UI mode apply failed", error); }
      }
      function scheduleV124(){
        clearTimeout(pending);
        pending = setTimeout(applyV124, 0);
      }
      window.applyDeviceUiModeV124 = applyV124;
      window.addEventListener("resize", () => setTimeout(applyV124, 80));
      window.addEventListener("orientationchange", () => setTimeout(applyV124, 160));
      window.addEventListener("hashchange", () => setTimeout(applyV124, 0));
      try {
        new MutationObserver(scheduleV124).observe(document.getElementById("app") || document.body, { childList: true, subtree: true });
      } catch (error) {}
      applyV124();
      setTimeout(applyV124, 0);
      setTimeout(applyV124, 250);
    })();

    /* v171: route hash refresh for LIVE viewer transitions */
    (function installLiveRouteRefreshRuntime(){
      if (window.__mini4wdLiveRouteRefreshRuntimeInstalled) return;
      window.__mini4wdLiveRouteRefreshRuntimeInstalled = true;
      let routeTimer = null;
      window.addEventListener("hashchange", () => {
        clearTimeout(routeTimer);
        routeTimer = setTimeout(() => {
          try {
            if (typeof bootV33 === "function") bootV33().catch(error => console.warn("v171 route refresh failed", error));
          } catch (error) {
            console.warn("v171 route refresh failed", error);
          }
        }, 0);
      });
    })();

    try {
      const currentReleaseVersion = Number(MINI4WD_BUILD.version || 0) || 0;
      document.documentElement.setAttribute("data-release-version", String(currentReleaseVersion));
      document.documentElement.setAttribute("data-release-label", mini4wdBuildLabel());
      window.__mini4wdCurrentRelease = {
        build: mini4wdBuildLabel(),
        version: currentReleaseVersion,
        rulesChanged: Boolean(MINI4WD_BUILD.rulesChanged),
        surfaces: Array.from(MINI4WD_SURFACES),
        activeRuntime: [
          "public-live-sanitized-state",
          "firebase-save-batching",
          "active-tournament-recovery",
          "operator-session-lease",
          "same-tab-live-route-guard",
          "mobile-operator-undo-v266",
          "bracket-advancement-guards-v280",
          "operation-lease-single-authority-v281",
          "draft-auto-operation-lease-v282",
          "live-lobby-usability-v283"
        ],
        removedLegacyRuntime: [
          "manual-live-session-stubs",
          "snapshot-share-url-helpers",
          "retired-tv-player-renderer",
          "retired-mobile-readonly-renderer",
          "historical-release-marker-chain"
        ]
      };
    } catch (error) {
      console.warn("current release state init failed", error);
    }
