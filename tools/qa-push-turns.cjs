/* v414 QA: functions/turns.js picks who gets a "my turn" push from a publicLive record. Pure, no Firebase. */
"use strict";
const assert = require("assert");
const path = require("path");
const { turnNotices, liveTarget } = require(path.join(__dirname, "..", "functions", "turns.js"));

const slot = (id, lane, memberNo, nickname) => ({ id, lane, nickname: nickname || id, name: nickname || id, ...(memberNo ? { memberNo } : {}) });
const heat = (name, slots, advanceIds) => ({ name, slots, ...(advanceIds ? { advanceIds } : {}) });
function live(groups, extra = {}) {
  return {
    id: "qa-live", status: "running", tournamentName: "QA컵",
    state: { tournament: { status: "running" }, broadcast: { roundIndex: 0, stageIndex: 0 }, qualifierRounds: [{ title: "1라운드", stages: [{ name: "예선", type: "stage", groups }] }], ...extra }
  };
}
const keys = list => list.map(item => item.key).sort();

// Heat 1 racing now, heats 2 and 3 are "soon", heat 4 is too far away. Guests (no memberNo) and empty lanes are skipped.
const groups = [
  heat("1조", [slot("a", 1, 1001, "가나"), slot("b", 2, null, "손님"), { id: "e", lane: 3, isEmptyLane: true, memberNo: 1009 }]),
  heat("2조", [slot("c", 1, 1002)]),
  heat("3조", [slot("d", 2, 1003)]),
  heat("4조", [slot("f", 1, 1004)])
];
let out = turnNotices(live(groups));
assert.deepStrictEqual(keys(out), ["r0s0_g0_1001_now", "r0s0_g1_1002_soon", "r0s0_g2_1003_soon"].sort(), "window now + 2 heats");
const first = out.find(item => item.memberNo === 1001);
assert.strictEqual(first.kind, "now");
assert.ok(first.body.includes("가나") && first.body.includes("1조 · 1레인") && first.body.includes("QA컵"), first.body);
assert.ok(out.find(item => item.memberNo === 1003).title.includes("2조 남음"));
assert.ok(out.find(item => item.memberNo === 1002).title.includes("다음"));

// Heat 1 done -> 1002 now, 1004 soon. 1003's soon key is unchanged, so it is not sent twice.
groups[0].advanceIds = ["a"];
out = turnNotices(live(groups));
assert.deepStrictEqual(keys(out), ["r0s0_g1_1002_now", "r0s0_g2_1003_soon", "r0s0_g3_1004_soon"].sort(), "window moves");

// Firebase may store arrays as objects; finished, draft and fully done stages send nothing.
const asObject = live(Object.assign({}, groups));
assert.strictEqual(turnNotices(asObject).length, 3, "object-shaped groups");
assert.strictEqual(turnNotices({ ...live(groups), status: "finished", state: { ...live(groups).state, tournament: { status: "finished" } } }).length, 0, "finished");
groups.forEach(g => { g.advanceIds = [arrFirst(g)]; });
assert.strictEqual(turnNotices(live(groups)).length, 0, "all done");
function arrFirst(g) { return g.slots[0].id; }

// Points stage: done when every racer has points.
const pts = live([heat("1조", [slot("p", 1, 1101)]), heat("2조", [slot("q", 1, 1102)])]);
pts.state.qualifierRounds[0].stages[0].type = "points";
pts.state.qualifierRounds[0].stages[0].groups[0].points = { p: 3 };
assert.deepStrictEqual(keys(turnNotices(pts)), ["r0s0_g1_1102_now"], "points");

// Final race view uses its own key.
const fin = live([], { finalRace: { name: "최종 결승", type: "final", group: heat("결승", [slot("z", 3, 1201)]) } });
fin.state.broadcast.mode = "final";
assert.strictEqual(liveTarget(fin.state).key, "final");
assert.deepStrictEqual(keys(turnNotices(fin)), ["final_g0_1201_now"], "final");

// The join site's copy of the turn logic must stay the same as the function's.
const fs = require("fs");
const joinJs = fs.readFileSync(path.join(__dirname, "..", "join", "join.js"), "utf8");
assert.ok(joinJs.includes("memberAccounts/${uid}/pushV414/${key}") && joinJs.includes("pushTestV414"), "join.js push token paths");
const fnJs = fs.readFileSync(path.join(__dirname, "..", "functions", "index.js"), "utf8");
assert.ok(fnJs.includes("memberAccounts/${uid}/pushV414") && fnJs.includes("/memberAccounts/{uid}/pushTestV414") && fnJs.includes("members/${notice.memberNo}/ownerUid"), "function paths match join.js");

console.log("qa-push-turns: all checks passed");
