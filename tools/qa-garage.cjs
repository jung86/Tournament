// Offline integration exercise. The database emulator suite separately tests authorization.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.MINI4WD_BROWSER_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", dialog => dialog.accept());
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://localhost") return route.abort();
      // The entrance 짤 resolves next to the page (/join/media/...): serve it from the site root.
      const file = path.join(root, url.pathname.replace(/^\/join\/media\//, "/media/"));
      return route.fulfill({ path: file });
    });
    await page.addInitScript(() => {
      const user = { uid: "parent" };
      const auth = { currentUser: user, onAuthStateChanged: cb => cb(user) };
      let seq = 0;
      const data = window.mockData = {
        memberAccounts: { parent: { primaryNo: 1001, nos: {1001:true,1002:true} } },
        members: {1001:{ownerUid:"parent",nickname:"썬더"},1002:{ownerUid:"parent",nickname:"스피드"}}
      };
      const keys = p => p.split("/").filter(Boolean);
      const read = p => keys(p).reduce((v,k) => v?.[k], data);
      const write = (p,v) => {
        const parts = keys(p), last = parts.pop();
        const parent = parts.reduce((o,k) => o[k] ||= {}, data);
        if (v === null) delete parent[last]; else parent[last] = v;
      };
      const snapshot = p => ({ val: () => structuredClone(read(p)), exists: () => !!read(p) });
      const db = window.mockDb = {ref: (p = "") => ({
        get: async () => snapshot(p),
        push: () => ({key:String(++seq).padStart(20,"-")}),
        update: async obj => Object.entries(obj).forEach(([k,v]) => write(k,v)),
        set: async v => write(p,v), remove: async () => write(p,null),
        on: (_,cb) => cb(snapshot(p)), off: () => {},
        orderByChild() { return this; }, equalTo() { return this; },
        transaction: async fn => {
          const v = fn(read(p));
          if (v) write(p,v);
          return { committed: !!v, snapshot:snapshot(p) };
        }
      })};
      if (location.pathname.includes("/join/")) window.firebase = {
        initializeApp: () => ({auth:()=>auth,database:()=>db}), database:{ServerValue:{TIMESTAMP:1}}
      };
    });
    await page.goto("http://localhost/join/index.html");
    for (const [no, nickname] of [[1001,"썬더"],[1002,"스피드"]]) {
      const buttons = page.locator(".mem-btns").filter({has:page.locator(`[data-zzal="${no}"]`)});
      await buttons.locator(`[data-garage="${no}"]`).click();
      assert.match(await page.innerText("dialog .top"), new RegExp(nickname));
      await page.click("dialog [data-close]");
    }
    await page.click('[data-garage="1001"]');
    for (const chassis of ["MA","MS"]) {
      await page.click("[data-add]");
      await page.setInputFiles("dialog input[type=file]", path.join(root,"media/racer.webp"));
      await page.fill("dialog input[name=chassis]",chassis);
      await page.click("dialog [type=submit]");
      await page.waitForSelector("dialog [role=status]");
    }
    assert.equal(await page.locator("dialog [data-id]").count(),2);
    await page.locator("[data-edit]").first().click();
    await page.fill("dialog input[name=chassis]","VZ");
    await page.click("dialog [type=submit]");
    await page.waitForSelector("dialog [role=status]");
    await page.locator("dialog [data-id]").filter({hasText:"MS 섀시"}).locator("[data-delete]").click();
    await page.click("[data-close]");
    const data = await page.evaluate(() => mockData);
    const cars = Object.values(data.garageCars[1001]);
    assert.equal(cars.length,1);
    assert.equal(cars[0].chassis,"VZ");
    assert.match(cars[0].photo,/^data:image\/jpeg;base64,/);
    const id = Object.keys(data.garageCars[1001])[0];
    await page.evaluate(() => { const app = document.createElement("div"); app.id = "app"; document.body.append(app); });
    // Share the same in-memory test database across the member and operator surfaces.
    await page.addScriptTag({path:path.join(root,"src/core/config.js")});
    await page.addScriptTag({path:path.join(root,"src/app.js")});
    await page.evaluate(async () => {
      initFirebase = () => mockDb;
      isAdminUser = () => true;
      memberCacheV331 = mockData.members;
      const box = document.createElement("div");
      box.id = "review";
      document.body.append(box);
      await loadGarageReviewV422(box);
    });
    // A replacement on a second phone invalidates the item already on the review page.
    await page.evaluate(() => { Object.values(mockData.garageCars[1001])[0].chassis = "MS"; });
    await page.click('[data-decision="approved"]');
    assert.equal(await page.evaluate(() => Object.values(mockData.garageCars[1001])[0].status), "pending");
    await page.evaluate(() => loadGarageReviewV422(document.getElementById("review")));
    await page.click('[data-decision="approved"]');
    await page.click('[data-garage="1001"]');
    await page.getByText(/승인 완료/).first().waitFor();
    await page.click("[data-close]");
    await page.evaluate(() => location.hash = "v=test&k=VenueKeyA1234");
    await page.check('input[value="1001"]');
    await page.check('input[value="1002"]');
    // v442: one car per race class; tapping the same class again takes it off.
    await page.click('[data-garage="1001"]');
    await page.click('dialog [data-id] [data-class="open"]');
    await page.click('dialog [data-id] [data-class="stock"]');
    await page.click('dialog [data-id] [data-class="etc"]');
    await page.click('dialog [data-id] [data-class="etc"]');
    assert.match(await page.innerText("dialog .class-sum-v442"), /스톡\s+MS 섀시/);
    await page.click("dialog [data-done]");
    assert.match(await page.innerText('[data-garage="1001"]'), /오픈 MS, 스톡 MS/);
    // v423: the second family member races with the first member's approved car.
    await page.click('[data-garage="1002"]');
    await page.click('dialog [data-from="1001"] [data-class="open"]');
    await page.click("dialog [data-done]");
    assert.match(await page.innerText('[data-garage="1002"]'), /오픈 MS/);
    await page.click('form[data-form=checkin] [type=submit]');
    const entries = await page.evaluate(() => Object.values(mockData.checkins.test)[0]);
    assert.equal(entries[1001].garageId,id);
    assert.equal(entries[1001].garageNo,undefined);
    assert.deepEqual(Object.keys(entries[1001].carsV442).sort(),["open","stock"]);
    assert.equal(entries[1002].garageId,id);
    assert.equal(entries[1002].garageNo,"1001");
    assert.equal(entries[1002].carsV442.open.no,1001);
    await page.evaluate(() => {
      const box = document.getElementById("app");
      const payload = obsDemoPayloadV392("win");
      const group = payload.qualifierRounds[0].stages[0].groups[0];
      group.slots[1].memberNo = 1001;
      group.slots[0].memberNo = 1002;
      group.advanceIds = [group.slots[1].id];
      const target = { laneCount: 3, groups: [group], stageName: "준결승" };
      const winner = overlayWinnerSplashV377({target,group,winnerUntil:Date.now()+5000});
      const tower = raceTowerV317(target,group,3,getBroadcastOverlayOptionsV301(),"result");
      box.innerHTML = tower + winner;
      syncGarageV422("test");
    });
    await page.waitForSelector(".ovl-win-name [data-car-no] img");
    await page.waitForFunction(() => document.querySelectorAll("[data-car-no] img").length === 3);
    assert.match(await page.innerText(".ovl-win-name [data-car-no]"),/MS/);
    // v423: the chosen (family) car appears next to the entrance 짤.
    await page.evaluate(() => {
      overlayLastPayloadV307 = { tournament: { venueId: "test" } };
      entranceCareerV402.byNo = {};
      entranceMapV399 = { 1002: { images: ["media/entrance/1066.jpg"], seconds: 6 } };
      const payload = obsDemoPayloadV392("pre");
      const group = payload.qualifierRounds[0].stages[0].groups[0];
      group.slots.forEach(slot => { slot.memberNo = 0; });
      group.slots[0].memberNo = 1002;
      queueEntranceGroupV399({ stageName: "예선" }, group);
    });
    await page.waitForSelector("#entranceV399 .ent-car-v423 img");
    assert.match(await page.innerText("#entranceV399 .ent-car-v423"), /MS 섀시/);
    // v442: 검차 OK picks the car of this tournament's class; no car for the class clears the broadcast car.
    const inspected = await page.evaluate(async () => {
      const day = Object.keys(mockData.checkins.test)[0];
      memberTodayKeyV331 = () => day;
      memberCheckinsV331 = structuredClone(mockData.checkins.test[day]);
      state.tournament.raceClass = "스톡";
      const label = checkinCarLabelV442(1002);
      await applyClassCarV442(mockDb, "test", 1001);
      await applyClassCarV442(mockDb, "test", 1002);
      state.tournament.raceClass = "오픈";
      const back = checkinClassCarV442(memberCheckinsV331[1002], 1002);
      return { label, label1001: checkinCarLabelV442(1001), rows: structuredClone(mockData.checkins.test[day]), back };
    });
    assert.match(inspected.label, /스톡 차 없음/);
    assert.match(inspected.label1001, /MS/);
    assert.equal(inspected.rows[1001].garageId, id);
    assert.equal(inspected.rows[1002].garageId, undefined);
    assert.equal(inspected.rows[1002].garageNo, undefined);
    assert.equal(inspected.back.owner, "1001");
    assert.deepEqual(errors,[]);
    console.log("Garage CRUD, approval, family car sharing, optional check-in, OBS and entrance car photo passed");
  } finally { await browser.close(); }
})().catch(e => {console.error(e);process.exitCode=1;});
