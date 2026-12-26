// v454: on the broadcast overlay the next heat's lanes must be on screen before that heat's entrance 짤 starts.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.resolve(process.env.QA_ROOT || path.join(__dirname, ".."));

async function runScene(browser, { name, query, liveTiming }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost") return route.abort();
    return route.fulfill({ path: path.join(root, url.pathname) });
  });
  await page.goto(`http://localhost/index.html#view=overlay&venue=test&${query}`);
  await page.waitForFunction(() => typeof queueEntranceGroupV399 === "function" && document.documentElement.classList.contains("overlay-v301"));
  const log = await page.evaluate(async liveTiming => {
    entranceCareerV402.byNo = {};
    entranceMapV399 = { 1002: { images: ["media/entrance/1066.jpg"], seconds: 4 }, 1003: { images: ["media/entrance/1066.jpg"], seconds: 4 } };
    const payload = obsDemoPayloadV392("pre");
    const [first, second] = payload.qualifierRounds[0].stages[0].groups;
    second.slots[0].memberNo = 1002;
    second.slots[1].memberNo = 1003;
    const feed = data => {
      const options = getBroadcastOverlayOptionsV301();
      updateOverlayResultV307(data, options);
      renderBroadcastOverlayV301(data);
      checkEntranceV399(data, options);
    };
    const log = [];
    const started = Date.now();
    const note = () => {
      const lanes = app.innerText;
      const row = {
        lanes: lanes.includes(second.slots[0].name) ? "next" : lanes.includes(first.slots[0].name) ? "last" : "none",
        zzal: !!document.getElementById("entranceV399"),
        who: document.querySelector("#entranceV399 .ent-who-v399 strong")?.textContent || "",
        winner: !!document.querySelector(".ovl-win-card")
      };
      const last = log[log.length - 1];
      if (!last || JSON.stringify({ ...last, at: 0 }) !== JSON.stringify({ ...row, at: 0 })) log.push({ ...row, at: Date.now() - started });
    };
    feed(structuredClone(payload));
    note();
    first.advanceIds = [first.slots[0].id];
    if (liveTiming) liveTimingV318 = { at: firebaseServerNowV279() + 5000, groupId: first.id, groupName: first.name, done: true, laps: 3, rows: first.slots.map((slot, i) => ({ lane: slot.lane, name: slot.name, laps: 3, finished: true, place: i + 1, totalMs: 20000 + i })) };
    feed(structuredClone(payload));
    // Another save arrives while the entrance is waiting; it must not drop or repeat a 짤.
    setTimeout(() => feed(structuredClone(payload)), 2000);
    const timer = setInterval(note, 40);
    await new Promise(resolve => setTimeout(resolve, 14500));
    clearInterval(timer);
    return log;
  }, liveTiming);
  await page.close();
  console.log(name, JSON.stringify(log));
  assert.deepEqual(errors, [], name);
  const zzal = log.findIndex(row => row.zzal);
  assert.ok(zzal > 0, `${name}: the entrance 짤 never showed`);
  const lanes = log.findIndex(row => row.lanes === "next");
  assert.ok(lanes >= 0 && lanes < zzal, `${name}: the next heat's lanes must show before the 짤`);
  assert.ok(log[zzal].at - log[lanes].at >= 1300, `${name}: the new lanes need a moment on screen before the 짤`);
  assert.ok(log.slice(lanes).every(row => row.lanes === "next"), `${name}: the last heat must not come back`);
  const shown = log.filter((row, i) => row.who && row.who !== log[i - 1]?.who).map(row => row.who);
  assert.equal(shown.length, 2, `${name}: each player's 짤 shows once`);
  assert.ok(log[lanes].at >= 3900, `${name}: the last result still gets its few seconds`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.MINI4WD_BROWSER_PATH });
  try {
    const scenes = [
      { name: "race style", query: "style=race" },
      { name: "basic style", query: "style=bar" },
      { name: "winner screen off", query: "style=race&winner=0" },
      { name: "lap timing on", query: "style=race", liveTiming: true }
    ];
    const results = await Promise.allSettled(scenes.map(scene => runScene(browser, scene)));
    const failed = results.filter(result => result.status === "rejected");
    failed.forEach(result => console.error(result.reason));
    assert.equal(failed.length, 0, `${failed.length} overlay entrance scenes failed`);
    console.log("Overlay entrance order passed");
  } finally { await browser.close(); }
})().catch(e => { console.error(e.message || e); process.exitCode = 1; });
