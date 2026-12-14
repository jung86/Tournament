/* v414: which members should get a "my turn" push for one publicLive record.
   Mirrors join/join.js (groupDone, liveTarget, liveStatus) so the phone and the push agree.
   Pure: no Firebase here, so tools/qa-push-turns.cjs can test it. */
"use strict";

const SOON_HEATS = 2; // "곧 내 차례" when the member's heat is this many heats (or fewer) after the one racing now

function arr(value) {
  if (Array.isArray(value)) return value.filter(item => item != null);
  if (value && typeof value === "object") return Object.keys(value).sort((a, b) => Number(a) - Number(b)).map(key => value[key]).filter(item => item != null);
  return [];
}

function groupDone(group, stageType) {
  const slots = arr(group && group.slots).filter(slot => !slot.isEmptyLane);
  const advance = arr(group && group.advanceIds);
  if (String(stageType || "").startsWith("ggp")) return group && group.ggpResultConfirmed === true;
  if (!slots.length) return true;
  if (stageType === "points") { const pts = (group && group.points) || {}; return slots.every(slot => Object.prototype.hasOwnProperty.call(pts, slot.id)); }
  if (stageType === "pointTieBreak") return advance.length >= slots.length;
  return advance.length > 0;
}

function liveTarget(state) {
  const b = (state && state.broadcast) || {};
  const fr = state && state.finalRace;
  if ((b.mode === "final" && fr) || (fr && !arr(state && state.qualifierRounds).length)) {
    return { key: "final", title: fr.name || "최종 결승", type: fr.type || "final", groups: arr(fr.groups).length ? arr(fr.groups) : [fr.group].filter(Boolean) };
  }
  const rounds = arr(state && state.qualifierRounds);
  const ri = Number(b.roundIndex) || 0;
  const round = rounds[ri];
  const stages = arr(round && round.stages);
  const si = stages[Number(b.stageIndex) || 0] ? Number(b.stageIndex) || 0 : stages.length - 1;
  const stage = stages[si];
  if (!round || !stage) return null;
  return { key: `r${ri}s${si}`, title: `${round.title || "라운드"} · ${stage.name || ""}`, type: stage.type || "stage", groups: arr(stage.groups) };
}

function isRunning(live) {
  return Boolean(live) && (live.status === "running" || (live.state && live.state.tournament && live.state.tournament.status === "running"));
}

/* -> [{ key, memberNo, kind: "now" | "soon", left, title, body, tag }] */
function turnNotices(live) {
  if (!isRunning(live)) return [];
  const state = live.state || {};
  const target = liveTarget(state);
  if (!target || !target.groups.length) return [];
  const current = target.groups.findIndex(group => !groupDone(group, target.type));
  if (current < 0) return [];
  const out = [];
  const tournament = String(live.tournamentName || "대회");
  for (let idx = current; idx <= Math.min(current + SOON_HEATS, target.groups.length - 1); idx++) {
    const group = target.groups[idx];
    if (groupDone(group, target.type)) continue;
    const left = idx - current;
    const kind = left === 0 ? "now" : "soon";
    const groupName = String(group.name || `${idx + 1}조`);
    arr(group.slots).forEach(slot => {
      const memberNo = Number(slot && !slot.isEmptyLane && slot.memberNo);
      if (!Number.isInteger(memberNo) || memberNo < 1000) return;
      const nick = String(slot.nickname || slot.name || `#${memberNo}`);
      const where = `${groupName}${slot.lane ? ` · ${slot.lane}레인` : ""}`;
      // "soon" is sent once per heat (whether first seen 2 or 1 heats away); "now" once more when it starts.
      const key = `${target.key}_g${idx}_${memberNo}_${kind}`;
      out.push({
        key, memberNo, kind, left,
        title: kind === "now" ? "🏁 지금 내 차례예요!" : left === 1 ? "⏱ 다음이 내 차례예요" : `⏱ 곧 내 차례예요 (${left}조 남음)`,
        body: `${nick} · ${where} · ${target.title} · ${tournament}`,
        tag: `turn-${memberNo}`
      });
    });
  }
  return out;
}

/* Notices in `after` that `before` did not already ask for. */
function newTurnNotices(before, after) {
  const seen = new Set(turnNotices(before).map(item => item.key));
  return turnNotices(after).filter(item => !seen.has(item.key));
}

module.exports = { SOON_HEATS, arr, groupDone, liveTarget, turnNotices, newTurnNotices };
