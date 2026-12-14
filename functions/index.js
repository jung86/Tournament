/* v414: 내 차례 알림. Watches publicLive (asia-southeast1 RTDB) and sends web push to members' phones.
   Tokens: memberAccounts/{uid}/pushV414/{key} = { token, at, ua } written by join/join.js (알림 켜기).
   members/{memberNo}/ownerUid says which account (phone) gets a member's notice; a parent's phone gets the children's.
   Sent marks: pushSentV414/{liveId}/{noticeKey} (admin only; removed with the publicLive record).
   Deploy: firebase deploy --only functions  (needs the Blaze plan). */
"use strict";

const { initializeApp } = require("firebase-admin/app");
const { getDatabase } = require("firebase-admin/database");
const { getMessaging } = require("firebase-admin/messaging");
const { onValueWritten } = require("firebase-functions/v2/database");
const { setGlobalOptions, logger } = require("firebase-functions/v2");
const { turnNotices } = require("./turns");

initializeApp();
setGlobalOptions({ region: "asia-southeast1", maxInstances: 10, memory: "256MiB" });

const INSTANCE = "jung86-tournament-default-rtdb";
const OPEN_URL = "https://jung86.github.io/Tournament/join/?go=live";
const DEAD_TOKEN = /registration-token-not-registered|invalid-registration-token|invalid-argument/;

async function tokensOfAccount(uid) {
  const snap = await getDatabase().ref(`memberAccounts/${uid}/pushV414`).get();
  const val = snap.val() || {};
  return Object.keys(val).filter(key => val[key] && typeof val[key].token === "string").map(key => ({ key, token: val[key].token }));
}

async function sendToAccount(uid, message) {
  const tokens = await tokensOfAccount(uid);
  if (!tokens.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: tokens.map(item => item.token),
    data: { title: message.title, body: message.body, tag: message.tag, url: OPEN_URL },
    webpush: { headers: { Urgency: "high", TTL: "900" } }
  });
  const dead = [];
  res.responses.forEach((r, i) => { if (!r.success && DEAD_TOKEN.test(String(r.error && r.error.code))) dead.push(tokens[i].key); });
  if (dead.length) await Promise.all(dead.map(key => getDatabase().ref(`memberAccounts/${uid}/pushV414/${key}`).remove()));
  return res.successCount;
}

// Claims a notice once even when two invocations race (transaction on the sent mark).
async function claim(liveId, key) {
  const result = await getDatabase().ref(`pushSentV414/${liveId}/${key}`).transaction(current => (current ? undefined : Date.now()));
  return result.committed;
}

exports.turnNoticeV414 = onValueWritten({ ref: "/publicLive/{liveId}", instance: INSTANCE }, async event => {
  const liveId = event.params.liveId;
  const after = event.data.after.val();
  if (!after) {
    await getDatabase().ref(`pushSentV414/${liveId}`).remove();
    return;
  }
  // Every write re-checks the whole "now / soon" window against the sent marks (one read), so a missed or
  // failed invocation is caught up by the next publicLive write instead of being lost.
  const all = turnNotices(after);
  if (!all.length) return;
  const sentSnap = await getDatabase().ref(`pushSentV414/${liveId}`).get();
  const sentMarks = sentSnap.val() || {};
  const notices = all.filter(notice => !sentMarks[notice.key]);
  if (!notices.length) return;
  const owners = new Map();
  for (const notice of notices) {
    if (!(await claim(liveId, notice.key))) continue;
    if (!owners.has(notice.memberNo)) {
      const snap = await getDatabase().ref(`members/${notice.memberNo}/ownerUid`).get();
      owners.set(notice.memberNo, snap.val());
    }
    const uid = owners.get(notice.memberNo);
    if (!uid) continue;
    try {
      const sent = await sendToAccount(uid, notice);
      logger.info("turn notice", { liveId, key: notice.key, sent });
    } catch (error) {
      logger.warn("turn notice failed", { liveId, key: notice.key, error: String(error && error.message) });
    }
  }
});

// 회원 사이트 "시험 알림" button.
exports.testNoticeV414 = onValueWritten({ ref: "/memberAccounts/{uid}/pushTestV414", instance: INSTANCE }, async event => {
  if (!event.data.after.exists()) return;
  const uid = event.params.uid;
  try {
    await sendToAccount(uid, { title: "🔔 알림이 잘 와요!", body: "대회 날 내 차례 2조 전과 내 차례에 이렇게 알려 드려요.", tag: "turn-test" });
  } finally {
    await getDatabase().ref(`memberAccounts/${uid}/pushTestV414`).remove();
  }
});
