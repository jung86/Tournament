// v456: TV2 (#view=tv-live&screen=2) must show every heat of the round, only real links, and keep its screen flag.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.resolve(process.env.QA_ROOT || path.join(__dirname, ".."));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.MINI4WD_BROWSER_PATH || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://localhost") return route.abort();
      return route.fulfill({ path: path.join(root, url.pathname) });
    });
    await page.goto("http://localhost/index.html#view=tv-live&screen=2&t=qa-tv2");
    await page.waitForFunction(() => typeof renderTvStage === "function" && window.TvBracketV456);

    const result = await page.evaluate(async () => {
      const player = (n, lane) => ({ id: `p${n}`, lane, name: `선수${n}`, team: "" });
      const heat = (i, ids, won) => ({ id: `g${i}`, name: `${i + 1}조`, slots: ids.map((n, lane) => player(n, lane + 1)), advanceIds: won == null ? [] : [].concat(won).map(n => `p${n}`), points: {} });
      const chunk = (count, size) => Array.from({ length: Math.ceil(count / size) }, (_, i) => Array.from({ length: Math.min(size, count - i * size) }, (_, k) => i * size + k));
      const payload = (stages, extra = {}, round = {}) => ({ tournament: { name: "QA 대회", venue: "QA" }, settings: { laneCount: 3, matchMode: "basic" }, broadcast: { mode: "stage", roundIndex: 0, stageIndex: stages.length - 1 }, qualifierRounds: [{ title: "1차 라운드", stagePlan: [], stages, finalist: null, ...round }], ...extra });
      const show = data => {
        tvState = data;
        renderTvStage();
        const svg = document.querySelector(".tv2-bracket-v456");
        const boxes = [...document.querySelectorAll(".tv2-bracket-v456 text")].map(node => node.getBoundingClientRect());
        return {
          kind: svg?.dataset.tv2Kind,
          text: svg?.textContent || "",
          drawn: document.querySelectorAll('[data-tv2-node]:not([data-tv2-node="planned"])').length,
          planned: document.querySelectorAll('[data-tv2-node="planned"]').length,
          now: document.querySelectorAll('[data-tv2-node="now"]').length,
          focus: [...document.querySelectorAll('[data-tv2-focus]')].map(node => node.textContent),
          real: document.querySelectorAll('[data-tv2-line="real"]').length,
          dashed: document.querySelectorAll('[data-tv2-line="planned"]').length,
          outside: boxes.filter(box => box.left < -1 || box.right > 1921 || box.top < -1 || box.bottom > 1081).length,
          nan: /NaN|undefined|Infinity/.test(svg?.outerHTML || "")
        };
      };
      const out = {};
      const first = won => ({ id: "s1", name: "예선", groups: chunk(27, 3).map((ids, i) => heat(i, ids, won ? ids[1] : null)) });
      out.first = show(payload([first(false)]));
      // 조 미루기: 1조는 끝났고 2조를 맨 뒤로 보냈다. 이름은 그대로고 순서만 바뀐다.
      const moved = first(false);
      moved.groups[0].advanceIds = ["p1"];
      moved.groups.push(moved.groups.splice(1, 1)[0]);
      out.postponed = show(payload([moved]));
      const movedPoints = [heat(0, [1, 2, 3]), heat(1, [4, 5, 6]), heat(2, [7, 8, 9])];
      movedPoints.push(movedPoints.shift());
      out.postponedPoints = show(payload([{ id: "s1", name: "포인트 1차전", type: "points", groups: movedPoints }]));
      // 다시 추첨된 준결승: 1조가 앞 단계 1·2·3조가 아닌 1·5·9조 승자로 짜인 경우.
      out.redrawn = show(payload([first(true), { id: "s2", name: "준결승", groups: [[1, 13, 25], [4, 16, 19], [7, 10, 22]].map((ids, i) => heat(i, ids)) }]));
      out.twoAdvance = show(payload([{ id: "s1", name: "준결승", groups: [heat(0, [1, 2, 3], [1, 2]), heat(1, [4, 5, 6], [4, 5])] }, { id: "s2", name: "준결승", groups: [heat(0, [1, 4]), heat(1, [2, 5])] }]));
      out.big = show(payload([{ id: "s1", name: "예선", groups: chunk(86, 3).map((ids, i) => heat(i, ids)) }]));
      const scored = heat(0, [1, 2, 3]);
      scored.points = { p1: 3, p2: 1, p3: 0 };
      out.points = show(payload([{ id: "s1", name: "포인트 1차전", type: "points", groups: [scored, heat(1, [4, 5, 6])] }]));
      const semis = [heat(0, [1, 2, 3], 1), heat(1, [4, 5, 6], 4), heat(2, [7, 8, 9], 7)];
      out.crowFinal = show(payload([{ id: "s1", name: "라운드 결승", groups: [heat(0, [1, 4, 7], 1)] }], { settings: { laneCount: 3, matchMode: "crow" }, broadcast: { mode: "final" }, finalRace: { type: "crowFinal", name: "결승", semiGroups: semis, group: heat(0, [1, 4, 7], 4) } }, { crowFinalists: [player(1, 1), player(4, 2), player(7, 3)] }));
      out.crowSemi = show(payload([], { broadcast: { mode: "final" }, finalRace: { type: "crowSemi", name: "준결승", groups: semis } }));
      const evil = heat(0, [1, 2]);
      evil.slots[0].name = `<img src=x onerror="window.__tv2Xss=1">`;
      out.escaped = show(payload([{ id: "s1", name: "라운드 결승", groups: [evil] }]));
      out.injected = Boolean(window.__tv2Xss || document.querySelector(".tv2-bracket-v456 img"));
      // Skins: every broadcast skin draws, a click on the picker keeps the choice, and the address wins over it.
      out.skins = {};
      for (const id of ["", ...Object.keys(tv2SkinsV457())]) {
        document.querySelector(`[data-tv2-skin="${id}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const svg = document.querySelector(".tv2-bracket-v456");
        out.skins[id || "base"] = { ok: tv2SkinIdV456() === id && !/NaN|undefined/.test(svg.outerHTML), fx: document.getElementById("ovlFxV430")?.dataset.fx || "", look: svg.querySelector("#tv2head").outerHTML + svg.querySelector("#tv2bg").outerHTML };
      }
      history.replaceState(null, "", "#view=tv-live&screen=2&theme=neon&t=qa-tv2");
      out.addressSkin = tv2SkinIdV456();
      localStorage.setItem(TV2_SKIN_KEY_V456, "xmas");
      history.replaceState(null, "", "#view=tv-live&screen=2&t=qa-tv2");
      renderTvStage();
      location.hash = "view=tv-live&t=qa-tv2";
      tvState = payload([first(false)]);
      renderTvStage();
      out.tv1 = { grid: Boolean(document.querySelector(".tv90-screen")), tv2: Boolean(document.querySelector(".tv2-bracket-v456")), skin: document.documentElement.hasAttribute("data-ovl-theme") || Boolean(document.getElementById("ovlFxV430")) };
      return out;
    });

    for (const [name, scene] of Object.entries(result)) {
      if (!scene || typeof scene !== "object" || !scene.kind) continue;
      assert.equal(scene.nan, false, `${name}: broken numbers in the drawing`);
      assert.equal(scene.outside, 0, `${name}: text outside the screen`);
    }
    assert.deepEqual([result.first.drawn, result.first.planned, result.first.now, result.first.real], [9, 4, 1, 0], "first stage: 9 heats, 3 semis + 1 final still to be drawn");
    assert.match(result.first.focus[0], /지금 경기1조.*선수0.*선수1.*선수2/, "the bottom bar must name the heat to run now");
    assert.match(result.first.focus[1], /다음2조.*선수3/, "the bottom bar must name the next heat");
    assert.match(result.postponed.focus[0], /지금 경기3조/, "a postponed heat must not be shown as the one to run now");
    assert.match(result.postponed.focus[1], /다음4조/);
    assert.match(result.postponedPoints.focus[0], /지금 경기2조/);
    assert.match(result.points.focus[0], /지금 경기2조.*선수4/);
    assert.equal(result.crowFinal.focus.length, 0, "a decided final has no heat waiting");
    for (let n = 0; n < 27; n += 1) assert.ok(result.first.text.includes(`선수${n}`), `first stage hides 선수${n}`);
    assert.deepEqual([result.redrawn.real, result.redrawn.dashed], [9, 3], "each winner needs one real line to the heat they were drawn into");
    assert.equal(result.twoAdvance.real, 4, "a heat with two qualifiers feeds two heats");
    assert.equal(result.big.drawn, 29, "86 racers: every heat must be on the screen");
    assert.equal(result.points.kind, "points");
    assert.match(result.points.text, /오늘의 포인트/);
    assert.equal(result.crowFinal.drawn, 5);
    assert.match(result.crowFinal.text, /🏆 우승\s?선수4/);
    assert.equal(result.crowSemi.drawn, 3);
    assert.equal(result.injected, false, "names must be escaped");
    assert.deepEqual(result.tv1, { grid: true, tv2: false, skin: false }, "the first TV must stay as it was");

    const skins = Object.entries(result.skins);
    assert.equal(skins.length, 9);
    skins.forEach(([id, skin]) => assert.ok(skin.ok, `skin ${id} did not apply`));
    assert.equal(new Set(skins.map(([, skin]) => skin.look)).size, 9, "each skin must look different");
    assert.equal(result.skins.xmas.fx, "snow");
    assert.equal(result.skins.base.fx, "");
    assert.equal(result.addressSkin, "neon");

    // The address without a tournament id finds the running one and must not fall back to the first TV's screen.
    await page.evaluate(() => {
      window.firebase = undefined;
      const snapshot = { val: () => ({ "qa-latest": { status: "running", protocolVersion: 279, updatedAt: Date.now(), state: { updatedAt: Date.now(), tournament: { status: "running" }, qualifierRounds: [] } } }) };
      const ref = { orderByChild: () => ref, equalTo: () => ref, get: async () => snapshot, on() {}, off() {}, once: async () => snapshot };
      firebaseDb = { ref: () => ref };
      location.hash = "view=tv-live&screen=2&theme=gold";
      connectLatestPublicLiveV267("tv-live");
    });
    await page.waitForFunction(() => location.hash.includes("qa-latest"), null, { timeout: 8000 });
    assert.match(await page.evaluate(() => location.hash), /screen=2&theme=gold/, "auto-connect dropped the TV2 flag or skin");
    assert.deepEqual(errors, [], errors.join("\n"));
    console.log("TV2 bracket QA passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
