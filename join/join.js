/* MINI4WD player sign-up site (v331; v357 adds 내 성적 and today's running order).
   Players sign up with real name, nickname and a 4-digit PIN and get a member number (1001+).
   A parent adds children under the same account; each child gets its own member number.
   Check-in ("참석") only opens from a venue QR (#v=venueId&k=key&n=venueName).
   Uses a named Firebase app so this login never mixes with the operator site's login. */
(function () {
  "use strict";

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBaogvDzhOG20urIVwtmYeW38URk9C9Vxw",
    authDomain: "jung86-tournament.firebaseapp.com",
    databaseURL: "https://jung86-tournament-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "jung86-tournament",
    storageBucket: "jung86-tournament.firebasestorage.app",
    messagingSenderId: "681869949450",
    appId: "1:681869949450:web:25382fa00c864842ba7df3"
  };
  const FIRST_MEMBER_NO = 1001;
  const LOCK_KEY = "mtmJoinPinLock";
  const CHECKIN_KEY = "mtmJoinCheckin";
  const MAX_FAILS = 5;
  const LOCK_MS = 5 * 60 * 1000;

  const root = document.getElementById("join");
  const fbApp = firebase.initializeApp(FIREBASE_CONFIG, "members");
  const auth = fbApp.auth();
  const db = fbApp.database();
  const TS = firebase.database.ServerValue.TIMESTAMP;
  // Local QA only: http://127.0.0.1:.../join/?emulator talks to the Firebase emulators.
  if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && new URLSearchParams(location.search).has("emulator")) {
    auth.useEmulator("http://127.0.0.1:9099");
    db.useEmulator("127.0.0.1", 9000);
  }

  const ui = {
    view: "loading",      // loading | signup | login | reset | done | family | checkin | stats | live | season
    tab: "signup",
    error: "",
    message: "",
    busy: false,
    family: [],           // [{ no, nickname, realName, parentNo }]
    primaryNo: 0,
    newNo: 0,
    checkin: readCheckinParams(),
    checkedIn: {},        // no -> { nickname } for today at the QR venue
    qrNo: 0,
    qrSvg: "",
    qrNick: "",
    statsNo: 0,           // v357: whose records the "stats" view shows
    statsMore: false,
    records: null,        // publicHistory, loaded on first "성적"
    recordsLoading: false,
    recordsError: "",
    seasonSettings: null,
    seasonClass: "",      // v362: 전체 순위 종목 필터 ("" = 전체)
    seasonMore: false,
    resultsMore: {},
    resultsOpen: {},
    lives: null,          // running publicLive tournaments (polled on the family view)
    orderOpen: true,
    liveRound: {},        // v437: picked round for 라운드 기록, per tournament
    zzalNo: 0,            // v405: whose broadcast 짤 the "zzal" view shows
    zzal: null,           // { live: [src], request: { images, status, at } }
    zzalPick: []          // pictures chosen on this phone, not sent yet (data URLs)
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function todayKST() {
    return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }

  function todayLabel() {
    const d = new Date(Date.now() + 9 * 3600 * 1000);
    return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${"일월화수목금토"[d.getUTCDay()]})`;
  }

  function readCheckinParams() {
    const params = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
    let v = params.get("v"), k = params.get("k"), n = params.get("n");
    if (v && k) {
      try { sessionStorage.setItem(CHECKIN_KEY, JSON.stringify({ v, k, n, at: Date.now() })); } catch (e) { /* private mode */ }
      history.replaceState(null, "", location.pathname + location.search);
    } else {
      try {
        const saved = JSON.parse(sessionStorage.getItem(CHECKIN_KEY) || "null");
        if (saved && Date.now() - saved.at < 6 * 3600 * 1000) ({ v, k, n } = saved);
      } catch (e) { /* ignore */ }
    }
    if (!v || !k || !/^[A-Za-z0-9_-]{1,80}$/.test(v) || !/^[A-Za-z0-9]{6,40}$/.test(k)) return null;
    return { venueId: v, key: k, venueName: String(n || v).slice(0, 40) };
  }

  function pinPassword(pin) {
    // Firebase needs 6+ characters; the person only ever types the 4 digits.
    return `mtm-${pin}-pin`;
  }

  function randomToken(length) {
    const chars = "abcdefghijkmnpqrstuvwxyz23456789";
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => chars[b % chars.length]).join("");
  }

  function syntheticEmail() {
    return `p${randomToken(16)}@members.mtm-join.invalid`;
  }

  /* ---------- v426: 본명 로그인 ----------
     memberNameLogin/{sha256 of the name}/{no} = { email }, only for guardian (login) accounts.
     The key is a hash, so nobody can list the real names; only someone who already knows a name can look it up.
     Two people can share a name: login tries each of them with the typed PIN. */
  function nameKeyText(value) {
    return String(value || "").normalize("NFC").replace(/\s+/g, "").toLowerCase();
  }
  async function nameLoginKey(realName) {
    const text = nameKeyText(realName);
    if (!text || !(window.crypto && crypto.subtle)) return "";
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`mtm-name-login:${text}`));
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
  }
  async function saveNameLogin(realName, no, email) {
    try {
      const key = await nameLoginKey(realName);
      if (!key || !no || !email) return;
      const ref = db.ref(`memberNameLogin/${key}/${no}`);
      const current = (await ref.get()).val();
      if (current?.email !== email) await ref.set({ email });
    } catch (error) {
      console.warn("name login index skipped", error);
    }
  }
  // Members who signed up before v426 get their name entry the first time they log in on this site.
  async function ensureNameLogin() {
    const me = ui.family.find(member => member.no === ui.primaryNo && !member.parentNo);
    if (!me?.realName) return;
    try {
      const login = (await db.ref(`memberLogin/${me.no}`).get()).val();
      if (login?.email) await saveNameLogin(me.realName, me.no, login.email);
    } catch (error) { /* not important for the person */ }
  }

  /* ---------- PIN lock (on top of Firebase's own sign-in throttling) ---------- */
  function lockState() {
    try { return JSON.parse(localStorage.getItem(LOCK_KEY) || "{}"); } catch (e) { return {}; }
  }
  function lockedFor() {
    const s = lockState();
    return s.until && s.until > Date.now() ? Math.ceil((s.until - Date.now()) / 60000) : 0;
  }
  function noteFail() {
    const s = lockState();
    const fails = (s.until && s.until < Date.now() ? 0 : (s.fails || 0)) + 1;
    const next = fails >= MAX_FAILS ? { fails: 0, until: Date.now() + LOCK_MS } : { fails, until: 0 };
    try { localStorage.setItem(LOCK_KEY, JSON.stringify(next)); } catch (e) { /* ignore */ }
    return fails >= MAX_FAILS;
  }
  function clearFails() {
    try { localStorage.removeItem(LOCK_KEY); } catch (e) { /* ignore */ }
  }

  /* ---------- validation ---------- */
  function cleanName(value, max) {
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
  }
  function checkPin(pin, pin2) {
    if (!/^\d{4}$/.test(pin)) return "비밀번호는 숫자 4자리로 써 주세요.";
    if (pin2 !== undefined && pin !== pin2) return "비밀번호 확인이 달라요.";
    return "";
  }
  function friendlyError(error) {
    const code = String(error?.code || "");
    if (code.includes("too-many-requests")) return "여러 번 틀려서 잠시 막혔어요. 몇 분 뒤에 다시 해 주세요.";
    if (code.includes("network")) return "인터넷 연결을 확인해 주세요.";
    if (code.includes("PERMISSION_DENIED") || code.includes("permission")) return "저장 권한이 없어요. 경기장 운영자에게 알려 주세요.";
    if (error?.zzal) return error.message;
    return "잠시 문제가 생겼어요. 다시 해 주세요.";
  }

  /* ---------- data ---------- */
  async function claimMemberNo(record) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const result = await db.ref("memberSeq").transaction(current => (Number(current) >= FIRST_MEMBER_NO ? Number(current) : FIRST_MEMBER_NO - 1) + 1);
      const no = Number(result.snapshot.val());
      try {
        await db.ref(`members/${no}`).set({ ...record, createdAt: TS });
        return no;
      } catch (error) {
        // someone else took this number between the counter and the write: take the next one
        if (!String(error?.code || error?.message || "").toUpperCase().includes("PERMISSION")) throw error;
      }
    }
    throw new Error("member number busy");
  }

  async function loadFamily() {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    // v405: read only the number list; the account also holds the members' entrance 짤 requests (pictures).
    const [primaryNo, accountNos] = await Promise.all(["primaryNo", "nos"].map(key => db.ref(`memberAccounts/${uid}/${key}`).get().then(s => s.val())));
    const account = { primaryNo, nos: accountNos };
    ui.primaryNo = Number(account.primaryNo) || 0;
    const nos = Object.keys(account.nos || {}).map(Number).filter(Boolean).sort((a, b) => a - b);
    const rows = await Promise.all(nos.map(async no => {
      const [m, p] = await Promise.all([
        db.ref(`members/${no}`).get().then(s => s.val()).catch(() => null),
        db.ref(`memberPrivate/${no}`).get().then(s => s.val()).catch(() => null)
      ]);
      if (!m || m.ownerUid !== uid) return null;
      return { no, nickname: m.nickname || "", team: m.team || "", realName: p?.realName || "", parentNo: m.parentNo || "", relation: m.relation || "" };
    }));
    ui.family = rows.filter(Boolean).sort((a, b) => (a.no === ui.primaryNo ? -1 : b.no === ui.primaryNo ? 1 : a.no - b.no));
    ensureNameLogin();
    if (ui.checkin) await loadCheckedIn();
  }

  async function loadCheckedIn() {
    ui.checkedIn = {};
    const date = todayKST();
    await Promise.all(ui.family.map(member => db.ref(`checkins/${ui.checkin.venueId}/${date}/${member.no}`).get()
      .then(s => { if (s.exists()) ui.checkedIn[member.no] = { nickname: String(s.val()?.nickname || member.nickname) }; })
      .catch(() => null)));
  }

  /* ---------- actions ---------- */
  async function signup(form) {
    const realName = cleanName(form.realName.value, 30);
    const nickname = cleanName(form.nickname.value, 20);
    const team = cleanName(canonicalTeamV418(form.team.value), 20);
    const pin = String(form.pin.value || "").trim();
    const pin2 = String(form.pin2.value || "").trim();
    if (!realName) return fail("본명을 써 주세요.");
    if (!nickname) return fail("닉네임을 써 주세요.");
    const pinError = checkPin(pin, pin2);
    if (pinError) return fail(pinError);
    await busy(async () => {
      const email = syntheticEmail();
      const cred = await auth.createUserWithEmailAndPassword(email, pinPassword(pin));
      const uid = cred.user.uid;
      const no = await claimMemberNo({ nickname, ownerUid: uid, ...(team ? { team } : {}) });
      await db.ref(`memberPrivate/${no}`).set({ realName });
      await db.ref(`memberLogin/${no}`).set({ email });
      await saveNameLogin(realName, no, email);
      await db.ref(`memberAccounts/${uid}`).set({ primaryNo: no, nos: { [no]: true } });
      ui.newNo = no;
      await loadFamily();
      go("done");
    });
  }

  async function login(form) {
    const id = cleanName(form.id.value, 30);
    const pin = String(form.pin.value || "").trim();
    const wait = lockedFor();
    if (wait) return fail(`여러 번 틀려서 ${wait}분 동안 막혔어요.`);
    if (!id) return fail("본명을 써 주세요.");
    if (!/^\d{4}$/.test(pin)) return fail("비밀번호 숫자 4자리를 써 주세요.");
    // v426: 본명으로 로그인. Only digits still means the old 회원번호 login.
    const byNo = /^#?\d{3,7}$/.test(id.replace(/\s+/g, ""));
    const wrong = byNo ? "회원번호나 비밀번호가 맞지 않아요." : "본명이나 비밀번호가 맞지 않아요.";
    await busy(async () => {
      let emails = [];
      if (byNo) {
        const no = Number(id.replace(/\D/g, ""));
        const entry = (await db.ref(`memberLogin/${no}`).get()).val();
        if (entry?.email) emails = [entry.email];
      } else {
        const key = await nameLoginKey(id);
        const found = key ? ((await db.ref(`memberNameLogin/${key}`).get().catch(() => null))?.val() || {}) : {};
        emails = [...new Set(Object.keys(found).sort((a, b) => Number(a) - Number(b)).map(no => found[no]?.email).filter(email => typeof email === "string"))];
      }
      let signedIn = false;
      for (const email of emails) {
        try {
          await auth.signInWithEmailAndPassword(email, pinPassword(pin));
          signedIn = true;
          break;
        } catch (error) {
          const code = String(error?.code || "");
          if (code.includes("too-many-requests") || code.includes("network")) return fail(friendlyError(error));
          // wrong PIN for this person: a same-name member may be next
        }
      }
      if (!signedIn) {
        const locked = noteFail();
        if (locked) return fail("5번 틀려서 5분 동안 막혔어요. 가족은 보호자 본명으로 로그인하세요.");
        if (!byNo && !emails.length) return fail(`${wrong} 가족은 보호자 본명으로 로그인해요. 처음 한 번은 회원번호로 로그인해야 할 수도 있어요.`);
        return fail(`${wrong} 가족은 보호자 본명으로 로그인해요.`);
      }
      clearFails();
      await loadFamily();
      go(ui.checkin ? "checkin" : "family");
    });
  }

  async function resetPin(form) {
    const no = Number(String(form.no.value || "").replace(/\D/g, ""));
    const code = String(form.code.value || "").trim().toUpperCase();
    const pin = String(form.pin.value || "").trim();
    const pin2 = String(form.pin2.value || "").trim();
    if (!no) return fail("회원번호를 써 주세요.");
    if (!/^[A-Z0-9]{8}$/.test(code)) return fail("관리자에게 받은 8자리 코드를 써 주세요.");
    const pinError = checkPin(pin, pin2);
    if (pinError) return fail(pinError);
    await busy(async () => {
      const email = syntheticEmail();
      const cred = await auth.createUserWithEmailAndPassword(email, pinPassword(pin));
      const uid = cred.user.uid;
      try {
        await db.ref(`members/${no}`).update({ ownerUid: uid, resetCode: code });
      } catch (error) {
        await cred.user.delete().catch(() => null);
        return fail("코드가 맞지 않거나 시간이 지났어요. 관리자에게 새 코드를 받아 주세요.");
      }
      const primary = (await db.ref(`members/${no}`).get()).val() || {};
      const nos = { [no]: true };
      await db.ref(`members/${no}/resetCode`).remove();
      await db.ref(`memberResets/${no}`).remove().catch(() => null);
      for (const childNo of Object.keys(primary.children || {})) {
        try {
          await db.ref(`members/${childNo}`).update({ ownerUid: uid, resetCode: code });
          await db.ref(`members/${childNo}/resetCode`).remove();
          await db.ref(`memberResets/${childNo}`).remove().catch(() => null);
          nos[childNo] = true;
        } catch (error) { /* child not part of this reset */ }
      }
      await db.ref(`memberLogin/${no}`).set({ email });
      await db.ref(`memberAccounts/${uid}`).set({ primaryNo: no, nos });
      clearFails();
      await loadFamily();
      ui.message = "새 비밀번호로 바꿨어요.";
      go(ui.checkin ? "checkin" : "family");
    });
  }

  async function addChild(form) {
    const realName = cleanName(form.realName.value, 30);
    const nickname = cleanName(form.nickname.value, 20);
    const team = cleanName(canonicalTeamV418(form.team.value), 20);
    const relation = cleanName(form.relation.value, 10) || "자녀";
    if (!realName) return fail("가족 본명을 써 주세요.");
    if (!nickname) return fail("가족 닉네임을 써 주세요.");
    if (!ui.primaryNo) return fail("보호자 정보를 못 찾았어요. 다시 로그인해 주세요.");
    if (ui.family.length >= 10) return fail("한 계정에 10명까지 넣을 수 있어요.");
    await busy(async () => {
      const uid = auth.currentUser.uid;
      const no = await claimMemberNo({ nickname, ownerUid: uid, parentNo: String(ui.primaryNo), relation, ...(team ? { team } : {}) });
      await db.ref(`memberPrivate/${no}`).set({ realName });
      await db.ref(`members/${ui.primaryNo}/children/${no}`).set(true);
      await db.ref(`memberAccounts/${uid}/nos/${no}`).set(true);
      await loadFamily();
      ui.message = `${nickname}(${relation}) 추가 완료 · 회원번호 ${no}`;
      go(ui.checkin ? "checkin" : "family");
    });
  }

  async function doCheckin(form) {
    const picked = Array.from(form.querySelectorAll("input[name=who]:checked")).map(input => Number(input.value));
    if (!picked.length) return fail("오늘 경기 나갈 사람을 골라 주세요.");
    await busy(async () => {
      const uid = auth.currentUser.uid;
      const date = todayKST();
      const done = [];
      for (const no of picked) {
        const member = ui.family.find(item => item.no === no);
        const todayNick = cleanName(form.querySelector(`[name="nick-${no}"]`)?.value, 20);
        const nickname = todayNick || member?.nickname || "";
        try {
          const garageButtonEl = form.querySelector(`[data-garage="${no}"]`);
          const carsV442 = classPicksV442(garageButtonEl);
          // v442: 종목마다 고른 차는 carsV442에 두고, 검차 때 운영 화면이 그 대회 종목의 차를 garageId로 정한다.
          // 고른 차가 한 대뿐이면 지금 바로 garageId에도 넣어 둔다(검차 전에도 방송에 나오게).
          const distinct = Array.from(new Set(Object.values(carsV442).map(pick => `${pick.no || ""}|${pick.id}`)));
          const only = distinct.length === 1 ? Object.values(carsV442)[0] : null;
          const garageId = only?.id || "";
          const garageNo = only?.no ? String(only.no) : "";
          await db.ref(`checkins/${ui.checkin.venueId}/${date}/${no}`).set({ ownerUid: uid, nickname, k: ui.checkin.key, at: TS, ...(garageId ? { garageId } : {}), ...(garageNo ? { garageNo } : {}), ...(distinct.length ? { carsV442 } : {}) });
          ui.checkedIn[no] = { nickname };
          done.push(no);
        } catch (error) {
          if (form.querySelector(`[data-garage="${no}"]`)?.dataset.picks) return fail("참석하지 못했어요. 차량 승인 상태와 경기장 QR을 확인한 뒤 다시 선택하세요.");
          return fail("참석이 안 됐어요. QR이 바뀌었을 수 있어요. 경기장에 붙은 QR을 다시 찍어 주세요.");
        }
      }
      ui.message = `${done.length}명 참석 완료! 이제 오늘 경기에 나갈 수 있어요.`;
      render();
    });
  }

  async function cancelCheckin(no) {
    await busy(async () => {
      await db.ref(`checkins/${ui.checkin.venueId}/${todayKST()}/${no}`).remove();
      delete ui.checkedIn[no];
      ui.message = "참석을 취소했어요.";
      render();
    });
  }

  // v340: a nickname for the day, kept on this phone for today only. The QR and the venue check-in use it.
  function todayNickKey(no) {
    return `mtmTodayNick_${no}_${todayKST()}`;
  }
  function getTodayNick(no) {
    try { return localStorage.getItem(todayNickKey(no)) || ""; } catch (e) { return ""; }
  }
  function setTodayNick(no, nick) {
    try {
      if (nick) localStorage.setItem(todayNickKey(no), nick);
      else localStorage.removeItem(todayNickKey(no));
    } catch (e) { /* private mode */ }
  }

  function changeTodayNick(no) {
    const member = ui.family.find(item => item.no === no);
    if (!member) return;
    const answer = window.prompt(`${member.nickname} 오늘 쓸 닉네임 (원래대로 하려면 비워 두세요)`, getTodayNick(no));
    if (answer === null) return;
    const nick = cleanName(answer, 20);
    setTodayNick(no, nick === member.nickname ? "" : nick);
    ui.error = "";
    ui.message = nick && nick !== member.nickname ? `${member.nickname} → 오늘은 "${nick}"(으)로 나가요. 내 QR과 참석에 같이 들어가요.` : `${member.nickname} 오늘 닉네임을 원래대로 했어요.`;
    render();
    sendTodayNick(no, nick || member.nickname);
  }

  // v438: 이미 참석을 누른 뒤 오늘 닉네임을 바꾸면 경기장 참석 기록에도 새 이름을 보낸다. 운영 화면이 그 이름으로
  // 대회 명단과 진행 중인 경기 이름을 바꾼다. 참석 기록은 경기장 QR 키가 있어야 쓸 수 있어서, QR로 들어온 때만 보낼 수 있다.
  async function sendTodayNick(no, nickname) {
    const uid = auth.currentUser?.uid;
    if (!uid || !nickname) return;
    if (!ui.checkin) {
      ui.message += " 이미 참석을 눌렀다면 경기장 QR을 다시 찍고 바꿔 주세요. 그래야 오늘 경기에 바로 들어가요.";
      return render();
    }
    const path = `checkins/${ui.checkin.venueId}/${todayKST()}/${no}`;
    try {
      const current = await db.ref(path).get().then(snap => snap.val()).catch(() => null);
      if (!current) return;
      if (String(current.nickname || "") === nickname) return;
      const next = { ownerUid: uid, nickname, k: ui.checkin.key, at: TS };
      ["garageId", "garageNo", "inspected", "carsV442"].forEach(key => { if (current[key] != null) next[key] = current[key]; });
      await db.ref(path).set(next);
      ui.checkedIn[no] = { nickname };
      ui.message = `오늘 경기에 "${nickname}"(으)로 바꿔 보냈어요.`;
    } catch (error) {
      console.warn("today nick send failed", error);
      ui.message += " 경기장에 보내지 못했어요. 경기장 QR을 다시 찍고 바꿔 주세요.";
    }
    render();
  }

  /* v418: team-name autocomplete. Any input with data-team-suggest shows the team names already in use
     (public results + this family) as tappable buttons once one letter is typed, and on change a name that
     only differs by spaces or letter case snaps to the spelling already in use, so one team is written one way. */
  function teamKeyV418(name) {
    return String(name || "").replace(/\s+/g, "").toLowerCase();
  }

  // Team names come from the public results (members cannot read other members) plus this account's family.
  let teamSourceV418 = null;
  function loadTeamNamesV418() {
  if (teamSourceV418) return teamSourceV418;
  const from = new Date(Date.now() - 400 * 864e5).toISOString();
  teamSourceV418 = db.ref("publicHistory").orderByChild("createdAt").startAt(from).get()
    .then(s => { ui.teamRowsV418 = arr(s.val()).flatMap(item => arr(item?.rows).map(row => row?.팀명)); })
    .catch(error => { console.warn("team names load failed", error); teamSourceV418 = null; });
  return teamSourceV418;
  }

  function knownTeamsV418() {
  const counts = new Map();
  const add = name => {
    const team = String(name || "").replace(/\s+/g, " ").trim();
    if (!team) return;
    const key = teamKeyV418(team);
    const slot = counts.get(key) || new Map();
    slot.set(team, (slot.get(team) || 0) + 1);
    counts.set(key, slot);
  };
  (ui.teamRowsV418 || []).forEach(add);
  (ui.records || []).forEach(record => arr(record.rows).forEach(row => add(row?.팀명)));
  (ui.family || []).forEach(member => add(member.team));
  return Array.from(counts.values()).map(slot => {
    const [best] = Array.from(slot.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
    return { name: best[0], uses: Array.from(slot.values()).reduce((sum, n) => sum + n, 0) };
  }).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name, "ko"));
  }

  function canonicalTeamV418(value) {
    const team = String(value || "").replace(/\s+/g, " ").trim();
    if (!team) return "";
    const key = teamKeyV418(team);
    return knownTeamsV418().find(item => teamKeyV418(item.name) === key)?.name || team;
  }

  function teamMatchesV418(text) {
    const key = teamKeyV418(text);
    if (!key) return [];
    const all = knownTeamsV418();
    const starts = all.filter(item => teamKeyV418(item.name).startsWith(key));
    const inside = all.filter(item => !teamKeyV418(item.name).startsWith(key) && teamKeyV418(item.name).includes(key));
    return [...starts, ...inside].filter(item => teamKeyV418(item.name) !== key || item.name !== String(text).trim()).slice(0, 6);
  }

  function closeTeamSuggestV418() {
    document.getElementById("teamSuggestV418")?.remove();
  }

  function showTeamSuggestV418(input) {
    const matches = teamMatchesV418(input.value);
    if (!matches.length || document.activeElement !== input) return closeTeamSuggestV418();
    if (!document.getElementById("teamSuggestStyleV418")) {
      const style = document.createElement("style");
      style.id = "teamSuggestStyleV418";
      style.textContent = `.team-suggest-v418{position:fixed;z-index:2147483000;background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 8px 24px rgba(15,23,42,.18);padding:4px;display:flex;flex-direction:column;gap:2px;max-height:260px;overflow:auto;font-family:inherit}
.team-suggest-v418 .team-suggest-head-v418{font-size:12px;color:#64748b;padding:4px 8px 2px}
html body .team-suggest-v418 button.team-suggest-item-v418{all:unset;box-sizing:border-box;display:block;width:100%;min-height:40px;padding:9px 10px;border-radius:8px;font-size:15px;font-weight:700;color:#0f172a;cursor:pointer;text-align:left}
html body .team-suggest-v418 button.team-suggest-item-v418:hover,html body .team-suggest-v418 button.team-suggest-item-v418:focus-visible{background:#eff6ff;color:#1d4ed8}`;
      document.head.appendChild(style);
    }
    let box = document.getElementById("teamSuggestV418");
    if (!box) {
      box = document.createElement("div");
      box.id = "teamSuggestV418";
      box.className = "team-suggest-v418";
      box.setAttribute("role", "listbox");
      // pointerdown keeps the input focused so the tap lands on the button.
      box.addEventListener("pointerdown", event => event.preventDefault());
      box.addEventListener("mousedown", event => event.preventDefault());
      box.addEventListener("click", event => {
        const button = event.target.closest("[data-team-pick]");
        const target = box.targetInput;
        if (!button || !target) return;
        target.value = button.dataset.teamPick;
        closeTeamSuggestV418();
        target.dispatchEvent(new Event("change", { bubbles: true }));
      });
      document.body.appendChild(box);
    }
    box.targetInput = input;
    box.innerHTML = `<div class="team-suggest-head-v418">등록된 팀</div>${matches.map(item => `<button type="button" role="option" class="team-suggest-item-v418" data-team-pick="${esc(item.name)}">${esc(item.name)}</button>`).join("")}`;
    const rect = input.getBoundingClientRect();
    box.style.left = `${Math.max(8, rect.left)}px`;
    box.style.width = `${Math.max(160, rect.width)}px`;
    const below = window.innerHeight - rect.bottom;
    if (below < 200 && rect.top > below) { box.style.top = ""; box.style.bottom = `${window.innerHeight - rect.top + 4}px`; }
    else { box.style.bottom = ""; box.style.top = `${rect.bottom + 4}px`; }
  }

  document.addEventListener("input", event => {
    if (event.target?.matches?.("[data-team-suggest]")) showTeamSuggestV418(event.target);
  });
  document.addEventListener("focusin", event => {
    if (event.target?.matches?.("[data-team-suggest]")) { const input = event.target; showTeamSuggestV418(input); loadTeamNamesV418()?.then(() => { if (document.activeElement === input) showTeamSuggestV418(input); }); }
    else if (!event.target?.closest?.("#teamSuggestV418")) closeTeamSuggestV418();
  });
  document.addEventListener("focusout", event => {
    if (event.target?.matches?.("[data-team-suggest]")) setTimeout(() => { if (!document.activeElement?.matches?.("[data-team-suggest]")) closeTeamSuggestV418(); }, 150);
  });
  document.addEventListener("keydown", event => { if (event.key === "Escape") closeTeamSuggestV418(); });
  // Phones scroll when the keyboard opens: move the list with the field instead of closing it.
  const followTeamSuggestV418 = () => { const box = document.getElementById("teamSuggestV418"); if (box?.targetInput && document.activeElement === box.targetInput) showTeamSuggestV418(box.targetInput); else closeTeamSuggestV418(); };
  window.addEventListener("scroll", event => { if (event.target?.id !== "teamSuggestV418") followTeamSuggestV418(); }, true);
  window.addEventListener("resize", followTeamSuggestV418);
  // Capture phase: runs before the field's own onchange, so the saved value already has the shared spelling.
  document.addEventListener("change", event => {
    const input = event.target;
    if (!input?.matches?.("[data-team-suggest]")) return;
    const team = canonicalTeamV418(input.value);
    if (team !== input.value) input.value = team;
  }, true);

  // Team edit on the family page: a small dialog instead of prompt(), so the suggestions can show.
  function askTeamV418(title, current) {
    return new Promise(resolve => {
      document.getElementById("askTeamV418")?.remove();
      const box = document.createElement("div");
      box.id = "askTeamV418";
              box.style.cssText = "position:fixed;inset:0;z-index:2147482000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px";
      box.innerHTML = `<form style="background:#fff;color:#111827;border-radius:16px;padding:18px;width:min(380px,100%);display:flex;flex-direction:column;gap:10px;box-shadow:0 12px 40px rgba(0,0,0,.3)">
        <h3 style="margin:0;font-size:18px">${esc(title)}</h3>
        <input name="team" class="in" maxlength="20" autocomplete="off" data-team-suggest placeholder="팀이 없으면 비워 두세요" value="${esc(current || "")}" style="min-height:44px;font-size:16px" />
        <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="small-btn" data-close>취소</button><button type="submit" class="btn">저장</button></div>
      </form>`;
      document.body.appendChild(box);
      const form = box.querySelector("form");
      const finish = value => { closeTeamSuggestV418(); box.remove(); resolve(value); };
      box.addEventListener("click", event => { if (event.target === box || event.target.closest("[data-close]")) finish(null); });
      form.addEventListener("submit", event => { event.preventDefault(); finish(canonicalTeamV418(form.team.value)); });
      setTimeout(() => { form.team.focus(); form.team.select(); }, 0);
    });
  }

  async function changeTeam(no) {
    const member = ui.family.find(item => item.no === no);
    if (!member) return;
    const answer = await askTeamV418(`${member.nickname} 팀명`, member.team || "");
    if (answer === null) return;
    const team = cleanName(answer, 20);
    if (team === member.team) return;
    await busy(async () => {
      await db.ref(`members/${no}/team`).set(team || null);
      member.team = team;
      ui.message = team ? `${member.nickname} 팀명: ${team}` : `${member.nickname} 팀명을 지웠어요.`;
      render();
    });
  }

  // v399: family members carry a relation (자녀, 배우자, 형제 …) shown instead of the fixed "자녀".
  async function changeRelation(no) {
    const member = ui.family.find(item => item.no === no);
    if (!member || no === ui.primaryNo) return;
    const answer = window.prompt(`${member.nickname} 관계 (예: 자녀, 배우자, 형제)`, member.relation || "자녀");
    if (answer === null) return;
    const relation = cleanName(answer, 10) || "자녀";
    await busy(async () => {
      await db.ref(`members/${no}/relation`).set(relation);
      member.relation = relation;
      ui.message = `${member.nickname} 관계: ${relation}`;
      render();
    });
  }

  /* v338: a personal QR (member card). The operator scans it to check the member in; a phone camera that
     scans it just opens this site. Only the member number is inside: the operator sees the person in front of them. */
  function memberQrUrl(no, todayNick = "") {
    const nick = cleanName(todayNick, 20);
    return `${location.origin}${location.pathname.replace(/[^/]*$/, "")}#m=${no}${nick ? `&n=${encodeURIComponent(nick)}` : ""}`;
  }

  function loadQrLib() {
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

  // v339: the QR can carry a nickname for the day; a printed card without one keeps the usual nickname.
  async function showMemberQr(no, todayNick = "") {
    ui.qrNo = no;
    ui.qrNick = cleanName(todayNick, 20);
    ui.qrSvg = "";
    render();
    try {
      await loadQrLib();
      const qr = window.qrcode(0, "M");
      qr.addData(memberQrUrl(no, ui.qrNick));
      qr.make();
      ui.qrSvg = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
    } catch (error) {
      ui.qrSvg = "";
      ui.error = "QR을 못 만들었어요. 인터넷 연결을 확인해 주세요.";
    }
    if (ui.qrNo === no) render();
  }

  function qrOverlay() {
    const member = ui.family.find(item => item.no === ui.qrNo);
    if (!member) return "";
    return `<div class="qr-card" role="dialog" aria-label="${esc(member.nickname)} QR">
      <div class="qr-inner"><div class="qr-name">${esc(member.nickname)}</div><div class="qr-no">#${member.no}</div>
      ${ui.qrNick ? `<div class="qr-today">오늘 닉네임: <b>${esc(ui.qrNick)}</b></div>` : ""}
      <div class="qr-img">${ui.qrSvg || "QR 만드는 중…"}</div>
      <form class="qr-nick no-print" data-form="qrnick" novalidate><input class="in" name="nick" maxlength="20" autocomplete="off" value="${esc(ui.qrNick)}" placeholder="오늘 쓸 닉네임 (그대로면 비워 두세요)" aria-label="오늘 닉네임" /><button type="submit" class="small-btn">QR에 넣기</button></form>
      <div class="qr-hint">경기장 운영자에게 이 QR을 보여 주면 참석이 돼요.<br>인쇄한 카드는 원래 닉네임으로 참석돼요.</div>
      <div class="qr-actions no-print"><button type="button" class="btn" onclick="window.print()">인쇄</button><button type="button" class="btn g" data-close-qr>닫기</button></div></div></div>`;
  }

  async function logout() {
    await auth.signOut();
    ui.family = [];
    ui.primaryNo = 0;
    ui.lives = null;
    go("login");
  }

  /* ---------- v357: my records and today's running order ---------- */
  // Both read public data only: publicHistory (results, member rows carry 선수번호 + 회원) and publicLive
  // (running tournaments; v357 slots carry memberNo). Nothing here writes.
  const SEASON_POINTS = { champion: 10, runnerUp: 7, third: 5, finalist: 3, participant: 1 };
  const TIER_RANK = { participant: 1, finalist: 2, third: 3, runnerUp: 4, champion: 5 };
  const TIER_LABEL = { champion: "🥇 우승", runnerUp: "🥈 준우승", third: "🥉 3위", finalist: "결승", participant: "참가" };
  const LIVE_RETRY_MS = 20000;
  const LIVE_MAX_AGE_MS = 14 * 3600 * 1000;

  function arr(value) {
    if (Array.isArray(value)) return value.filter(item => item != null);
    return value && typeof value === "object" ? Object.values(value).filter(item => item != null) : [];
  }
  function normKey(text) {
    return String(text || "").trim().toLowerCase().replace(/[^a-z0-9가-힣]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "default";
  }
  function recordDay(record) {
    const date = new Date(record?.endedAtISO || record?.createdAt || record?.startedAtISO || "");
    return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }
  function recordTime(record) {
    const time = new Date(record?.endedAtISO || record?.createdAt || record?.startedAtISO || "").getTime();
    return Number.isNaN(time) ? 0 : time;
  }
  function rowTier(row) {
    const result = String(row?.결과 || "");
    return result === "최종우승" ? "champion" : result === "준우승" ? "runnerUp" : result === "3위" ? "third"
      : ["결승참가", "최종결승진출", "결승진출"].includes(result) ? "finalist" : "participant";
  }
  // Two member numbers of one person (seasonSettings/merges/{removed} = kept) add up as the kept number.
  function mergedNo(no) {
    let current = Number(no);
    const merges = ui.seasonSettings?.merges || {};
    for (let i = 0; i < 10 && Number.isInteger(Number(merges[current])) && Number(merges[current]) >= 1001; i++) current = Number(merges[current]);
    return current;
  }
  function rowKey(row, record) {
    const name = String(row?.선수명 || "").trim();
    if (!name) return "";
    const no = Number(row?.선수번호);
    if (Number.isInteger(no) && no > 0 && row?.회원 === true) return `member#${mergedNo(no)}`;
    const venueId = String(record?.venueId || normKey(record?.venueName || ""));
    if (Number.isInteger(no) && no > 0 && venueId) {
      // A venue-registered player linked to a member (seasonSettings/links) counts as that member.
      const linked = Number(ui.seasonSettings?.links?.[`${venueId}__${no}`]);
      if (Number.isInteger(linked) && linked >= 1001) return `member#${mergedNo(linked)}`;
      return `no:${venueId}#${no}`;
    }
    return `${normKey(name)}|${normKey(row?.팀명 || "")}`;
  }
  function seasonPoints(raw) {
    const points = raw?.points || {};
    const out = {};
    Object.keys(SEASON_POINTS).forEach(key => {
      const n = Number(points[key]);
      out[key] = Object.prototype.hasOwnProperty.call(points, "runnerUp") && Number.isFinite(n) && n >= 0 && n <= 1000 ? n : SEASON_POINTS[key];
    });
    return out;
  }
  // The main site's 시즌 랭킹 opens on this year's season, so the points and rank here match what it shows first.
  function currentSeason() {
    const year = todayKST().slice(0, 4);
    return { name: `${year} 시즌`, start: `${year}-01-01`, end: `${year}-12-31` };
  }

  // First load: only this season's records (enough for points and rank). "지난 기록도 보기" loads the rest once.
  async function loadRecords(force, all = false) {
    if (ui.records && !force && !(all && !ui.recordsAll)) return;
    ui.recordsLoading = true;
    ui.recordsError = "";
    render();
    try {
      // v401: read only the parts used here; seasonSettings also holds the broadcast entrance images.
      const settings = ui.seasonSettings || await Promise.all(["points", "seasons", "links", "merges"].map(key => db.ref(`seasonSettings/${key}`).get().then(s => s.val()).catch(() => null)))
        .then(([points, seasons, links, merges]) => (points == null && seasons == null && links == null && merges == null ? null : { points, seasons, links, merges }));
      const season = currentSeason(settings);
      // createdAt is an ISO time; a day early covers KST tournaments that ended just after midnight.
      const from = new Date(Date.parse(`${season.start}T00:00:00Z`) - 864e5).toISOString();
      const query = all ? db.ref("publicHistory").orderByChild("createdAt").limitToLast(2000) : db.ref("publicHistory").orderByChild("createdAt").startAt(from);
      const history = await query.get().then(s => arr(s.val()).filter(item => Array.isArray(item.rows) || (item.rows && typeof item.rows === "object")));
      ui.records = history.map(item => ({ ...item, rows: arr(item.rows) }));
      ui.recordsAll = all;
      ui.seasonSettings = settings;
    } catch (error) {
      console.warn("records load failed", error);
      ui.recordsError = "기록을 못 불러왔어요. 인터넷 연결을 확인해 주세요.";
    }
    ui.recordsLoading = false;
    render();
  }

  // Season rank: the same rule as the main site's 시즌 랭킹 (best result per tournament, member numbers add up across venues).
  function seasonTotals(records) {
    const points = seasonPoints(ui.seasonSettings);
    const season = currentSeason(ui.seasonSettings);
    const totals = new Map();
    records.forEach(record => {
      const day = recordDay(record);
      if (!day || day < season.start || day > season.end) return;
      const best = new Map();
      record.rows.forEach(row => {
        if (!row || row.결과 === "빈 레인") return;
        const key = rowKey(row, record);
        if (!key) return;
        const t = rowTier(row);
        if (!best.has(key) || TIER_RANK[t] > TIER_RANK[best.get(key).t]) best.set(key, { t, row });
      });
      best.forEach(({ t, row }, key) => {
        const item = totals.get(key) || { points: 0, champion: 0, finalist: 0, events: 0, name: "", team: "", no: 0, day: "" };
        item.points += points[t];
        item.events += 1;
        if (t === "champion") item.champion += 1;
        if (t !== "participant") item.finalist += 1;
        if (!item.name || day >= item.day) { item.name = String(row.선수명 || "").trim(); item.team = String(row.팀명 || "").trim(); item.day = day; }
        if (key.startsWith("member#")) item.no = Number(key.slice(7));
        totals.set(key, item);
      });
    });
    return totals;
  }
  function byPoints(a, b) {
    return b[1].points - a[1].points || b[1].champion - a[1].champion || b[1].finalist - a[1].finalist;
  }
  function recordClass(record) {
    const text = String(record?.raceClass || "").trim();
    return !text ? "오픈" : text === "기타" ? "기타 클래스" : text;
  }
  function podiumOf(record) {
    const pick = result => Array.from(new Set(record.rows.filter(row => row && row.결과 === result).map(row => String(row.선수명 || "").trim()).filter(Boolean)));
    return { first: pick("최종우승"), second: pick("준우승"), third: pick("3위") };
  }

  // v362: 전체 순위 — 이번 시즌 전체 회원 순위와 대회별 결과 (종목으로 골라 보기).
  function openSeason() {
    ui.seasonMore = false;
    ui.resultsMore = {};
    ui.resultsOpen = {};
    go("season");
    loadRecords(false);
  }
  function viewSeason() {
    const title = `${header("전체 순위")}${navBar()}`;
    if (ui.recordsError) return `${title}<div class="err">${esc(ui.recordsError)}</div><button type="button" class="btn g" data-act="reload-records">다시 불러오기</button>`;
    if (!ui.records) return `${title}<div class="loading">기록 불러오는 중…</div>`;
    const season = currentSeason(ui.seasonSettings);
    const inSeason = ui.records.filter(record => { const day = recordDay(record); return day && day >= season.start && day <= season.end; });
    const classes = Array.from(new Set(inSeason.map(recordClass)));
    if (ui.seasonClass && !classes.includes(ui.seasonClass)) ui.seasonClass = "";
    const records = ui.seasonClass ? inSeason.filter(record => recordClass(record) === ui.seasonClass) : inSeason;
    const chips = classes.length > 1 ? `<div class="who-pick">${[["", "전체 종목"], ...classes.map(c => [c, c])].map(([key, label]) => `<button type="button" class="${ui.seasonClass === key ? "on" : ""}" data-class="${esc(key)}">${esc(label)}</button>`).join("")}</div>` : "";
    if (!records.length) return `${title}${chips}<div class="card c stat-empty"><div style="font-size:34px">🏁</div><b>${esc(season.name)} 대회 기록이 아직 없어요</b><div class="muted" style="margin-top:6px">대회가 끝나면 여기에 순위가 쌓여요.</div></div>`;
    const mine = new Set(ui.family.map(item => `member#${mergedNo(item.no)}`));
    const list = Array.from(seasonTotals(records).entries()).sort(byPoints);
    let rank = 0;
    const ranked = list.map(([key, item], index) => {
      const prev = list[index - 1]?.[1];
      if (!prev || byPoints([key, item], list[index - 1]) !== 0) rank = index + 1;
      return { key, item, rank };
    });
    const shown = ui.seasonMore ? ranked : ranked.slice(0, 30);
    const medal = r => r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : String(r);
    const rankRows = shown.map(({ key, item, rank: r }) => `<div class="rk ${mine.has(key) ? "me" : ""} ${r <= 3 ? "rk-podium" : ""}"><span class="rk-no">${medal(r)}</span><div class="ev-main"><b>${esc(item.name)}${item.no ? ` <small>#${item.no}</small>` : ""}${mine.has(key) ? ` <em>나</em>` : ""}</b><span>${item.team ? `${esc(item.team)} · ` : ""}우승 ${item.champion} · 대회 ${item.events}</span></div><div class="rk-pt"><b>${item.points}</b>점</div></div>`).join("");
    // v427: 대회 결과를 월별로 묶어 보여 준다. 가장 최근 달은 펼치고, 지난달은 눌러서 펼친다.
    const results = records.slice().sort((a, b) => recordDay(b).localeCompare(recordDay(a)) || recordTime(b) - recordTime(a));
    const months = [];
    results.forEach(record => {
      const key = recordDay(record).slice(0, 7);
      let month = months[months.length - 1];
      if (!month || month.key !== key) { month = { key, list: [] }; months.push(month); }
      month.list.push(record);
    });
    const MONTH_TOP = 8;
    const resultRow = record => {
      const p = podiumOf(record);
      const pod = [`<b class="g1">🥇 ${p.first.length ? p.first.map(esc).join(", ") : "-"}</b>`, p.second.length ? `🥈 ${p.second.map(esc).join(", ")}` : "", p.third.length ? `🥉 ${p.third.map(esc).join(", ")}` : ""].filter(Boolean).join(" · ");
      const day = recordDay(record);
      const dow = day ? "일월화수목금토"[new Date(`${day}T00:00:00Z`).getUTCDay()] : "";
      return `<div class="ev res-v362"><div class="res-day-v427"><b>${esc(String(Number(day.slice(8, 10)) || ""))}</b><span>${esc(dow)}</span></div><div class="ev-main"><b>${esc(record.tournamentName || "대회")}</b><span class="pod">${pod}</span><span>${esc(record.venueName || "")} · ${esc(recordClass(record))}${record.grand === true ? " · 👑 왕중왕전" : record.trophy === true ? " · 🏆 상패전" : ""}</span></div></div>`;
    };
    const monthBlocks = months.map((month, index) => {
      const open = ui.resultsOpen[month.key] ?? index === 0;
      const [y, m] = month.key.split("-");
      const name = month.key ? `${y}년 ${Number(m)}월` : "날짜 없음";
      const head = `<button type="button" class="res-month-v427 ${open ? "on" : ""}" data-month="${esc(month.key)}" aria-expanded="${open}"><b>${esc(name)}</b><span>${month.list.length}개</span><i aria-hidden="true">${open ? "▾" : "▸"}</i></button>`;
      if (!open) return head;
      const more = ui.resultsMore[month.key];
      const shownList = more ? month.list : month.list.slice(0, MONTH_TOP);
      return `${head}<div class="card ev-list res-list-v427">${shownList.map(resultRow).join("")}</div>${!more && month.list.length > MONTH_TOP ? `<button type="button" class="btn g" data-act="results-more" data-month="${esc(month.key)}">${month.list.length - MONTH_TOP}개 더 보기</button>` : ""}`;
    }).join("");
    // v393: the latest tournament results come first, then the season ranking.
    return `${title}${chips}
      <label>대회 결과 <span class="muted" style="font-weight:600">· ${results.length}개</span></label>
      <div class="res-months-v427">${monthBlocks}</div>
      <label>${esc(season.name)} 순위 <span class="muted" style="font-weight:600">· ${ranked.length}명${ui.seasonClass ? ` · ${esc(ui.seasonClass)}` : ""}</span></label>
      <div class="card ev-list">${rankRows}</div>
      ${!ui.seasonMore && ranked.length > 30 ? `<button type="button" class="btn g" data-act="season-more">${ranked.length - 30}명 더 보기</button>` : ""}
      ${seasonRateBoardV438(records, ranked, mine)}`;
  }

  // v438: 승률 순위 — 야구의 규정타석처럼 조 경기를 RATE_MIN_GAMES번 넘게 뛴 선수만 줄 세운다.
  const RATE_MIN_GAMES = 10;
  function seasonRateBoardV438(records, ranked, mine) {
    const RS = window.RaceStatsV438;
    if (!RS || !ranked.length) return "";
    const stats = RS.build(records, { keyOf: rowKey, classOf: recordClass, timeOf: recordTime });
    const rows = ranked.map(({ key, item }) => {
      const entry = stats.get(key);
      const stat = entry ? (ui.seasonClass ? entry.classes[ui.seasonClass] : entry.all) : null;
      const sum = stat ? RS.summary(stat) : null;
      return sum && sum.g >= RATE_MIN_GAMES ? { key, item, sum } : null;
    }).filter(Boolean).sort((a, b) => b.sum.rate - a.sum.rate || b.sum.g - a.sum.g).slice(0, 10);
    const label = `<label>승률 순위 <span class="muted" style="font-weight:600">· 조 경기 ${RATE_MIN_GAMES}번 이상${ui.seasonClass ? ` · ${esc(ui.seasonClass)}` : ""}</span></label>`;
    if (!rows.length) return `${label}<div class="card muted c">아직 ${RATE_MIN_GAMES}경기 넘게 뛴 선수가 없어요.</div>`;
    return `${label}<div class="card ev-list">${rows.map(({ key, item, sum }, index) => `<div class="rk ${mine.has(key) ? "me" : ""}"><span class="rk-no">${index + 1}</span><div class="ev-main"><b>${esc(item.name)}${item.no ? ` <small>#${item.no}</small>` : ""}${mine.has(key) ? ` <em>나</em>` : ""}</b><span>${sum.g}경기 ${sum.w}승 ${sum.l}패${sum.streak.text ? ` · ${esc(sum.streak.text)}` : ""}</span></div><div class="rk-pt"><b>${esc(sum.pct)}</b></div></div>`).join("")}</div>`;
  }

  function memberStats(no) {
    const records = ui.records || [];
    const myKey = `member#${mergedNo(no)}`;
    const points = seasonPoints(ui.seasonSettings);
    const season = currentSeason(ui.seasonSettings);
    const events = [];
    let heats = 0;
    let heatWins = 0;
    records.forEach(record => {
      // v402: rows count as mine when they are this member number, a merged number, or a venue player linked to it.
      const mine = record.rows.filter(row => row && row.결과 !== "빈 레인" && rowKey(row, record) === myKey);
      if (!mine.length) return;
      let tier = "participant";
      mine.forEach(row => {
        const t = rowTier(row);
        if (TIER_RANK[t] > TIER_RANK[tier]) tier = t;
        if (["진출", "탈락", "최종결승진출", "결승진출"].includes(row.결과) || /^9강|^GGP/.test(String(row.결과 || ""))) {
          heats += 1;
          if (row.결과 !== "탈락") heatWins += 1;
        }
      });
      const day = recordDay(record);
      events.push({ day, name: record.tournamentName || "대회", venue: record.venueName || "", raceClass: recordClass(record), tier, trophy: record.trophy === true, grand: record.grand === true, points: points[tier], inSeason: day >= season.start && day <= season.end });
    });
    events.sort((a, b) => b.day.localeCompare(a.day));
    const totals = seasonTotals(records);
    const list = Array.from(totals.entries()).sort(byPoints);
    const mine = totals.get(myKey);
    let rank = 0;
    if (mine) rank = 1 + list.filter(([, v]) => v.points > mine.points || (v.points === mine.points && (v.champion > mine.champion || (v.champion === mine.champion && v.finalist > mine.finalist)))).length;
    const seasonEvents = events.filter(item => item.inSeason);
    // v396: the same season rank inside each 종목 (class) this member raced in.
    const classRanks = Array.from(new Set(seasonEvents.map(item => item.raceClass))).map(raceClass => {
      const classTotals = seasonTotals(records.filter(record => recordClass(record) === raceClass));
      const classList = Array.from(classTotals.values());
      const me = classTotals.get(myKey);
      if (!me) return null;
      const r = 1 + classList.filter(v => v.points > me.points || (v.points === me.points && (v.champion > me.champion || (v.champion === me.champion && v.finalist > me.finalist)))).length;
      return { raceClass, points: me.points, rank: r, ranked: classList.length, events: me.events };
    }).filter(Boolean).sort((a, b) => b.points - a.points);
    // v438: 종목별 승률 — 조 경기마다 승/패를 세어 야구 기록처럼 보여 준다 (src/core/race-stats.js).
    const RS = window.RaceStatsV438;
    const statEntry = RS ? RS.build(records, { keyOf: rowKey, classOf: recordClass, timeOf: recordTime }).get(myKey) : null;
    const classStats = statEntry ? Object.entries(statEntry.classes).map(([raceClass, stat]) => ({ raceClass, ...RS.summary(stat) })).filter(item => item.g).sort((a, b) => b.g - a.g) : [];
    const allStat = statEntry ? RS.summary(statEntry.all) : null;
    return {
      classRanks, classStats, allStat,
      season, rank, ranked: list.length, seasonPoints: mine ? mine.points : 0,
      seasonEvents: seasonEvents.length, total: events.length,
      champion: events.filter(item => item.tier === "champion").length,
      podium: events.filter(item => TIER_RANK[item.tier] >= TIER_RANK.third).length,
      finals: events.filter(item => item.tier !== "participant").length,
      heats, heatWins, events
    };
  }

  function openStats(no) {
    ui.statsNo = no || ui.statsNo || ui.primaryNo || ui.family[0]?.no || 0;
    ui.statsMore = false;
    go("stats");
    loadRecords(false);
  }

  function viewStats() {
    const member = ui.family.find(item => item.no === ui.statsNo);
    if (!member) return `${header("내 성적")}${navBar()}<div class="card muted">회원을 못 찾았어요.</div>`;
    const picker = ui.family.length > 1 ? `<div class="who-pick">${ui.family.map(item => `<button type="button" class="${item.no === member.no ? "on" : ""}" data-stats="${item.no}">${esc(item.nickname)}<small>#${item.no}</small></button>`).join("")}</div>` : "";
    const title = `${header("내 성적")}${navBar()}${picker}<div class="stat-who"><b>${esc(member.nickname)}</b><span class="no">${member.no}</span><span>${member.team ? esc(member.team) : ""}</span></div>`;
    if (ui.recordsError) return `${title}<div class="err">${esc(ui.recordsError)}</div><button type="button" class="btn g" data-act="reload-records">다시 불러오기</button>`;
    if (!ui.records) return `${title}<div class="loading">기록 불러오는 중…</div>`;
    const s = memberStats(member.no);
    const olderBtn = ui.recordsAll ? "" : `<button type="button" class="btn g" data-act="older-records" ${ui.recordsLoading ? "disabled" : ""}>${ui.recordsLoading ? "불러오는 중…" : "지난 시즌 기록도 보기"}</button>`;
    if (!s.total) {
      return `${title}<div class="card c stat-empty"><div style="font-size:34px">🏁</div><b>${ui.recordsAll ? "아직 기록이 없어요" : "이번 시즌 기록이 없어요"}</b><div class="muted" style="margin-top:6px">대회에 <b style="color:#eee9df">#${member.no}</b>로 나가면<br>대회가 끝난 뒤 여기에 성적이 쌓여요.<br>이름만 적고 나가면 안 쌓여요.</div></div>${olderBtn}`;
    }
    const list = ui.statsMore ? s.events : s.events.slice(0, 10);
    const rows = list.map(item => `<div class="ev ev-${item.tier}"><div class="ev-main"><b>${esc(item.name)}</b><span>${esc(item.day.slice(5).replace("-", "."))} · ${esc(item.venue)} · ${esc(item.raceClass)}${item.grand ? " · 👑 왕중왕전" : item.trophy ? " · 🏆 상패전" : ""}</span></div><div class="ev-res"><b>${TIER_LABEL[item.tier]}</b>${item.inSeason ? `<span>+${item.points}점</span>` : ""}</div></div>`).join("");
    const heatRate = s.heats ? Math.round((s.heatWins / s.heats) * 100) : 0;
    return `${title}
      <div class="card season-card"><div class="muted">${esc(s.season.name)} 포인트</div>
        <div class="season-row"><div><span class="big">${s.seasonPoints}</span>점</div><div class="rank">${s.rank ? `전체 <b>${s.rank}위</b><span>/ ${s.ranked}명</span>` : "<span>아직 순위 없음</span>"}</div></div>
        ${s.classRanks.length ? `<div class="class-ranks-v396">${s.classRanks.map(c => `<button type="button" class="class-rank-v396" data-seasonclass="${esc(c.raceClass)}"><span class="cr-name">${esc(c.raceClass)}</span><span class="cr-pt"><b>${c.points}</b>점</span><span class="cr-rank"><b>${c.rank}위</b> / ${c.ranked}명</span></button>`).join("")}</div>` : ""}
        <button type="button" class="link" data-menu="season">전체 순위 보기 →</button></div>
      <div class="stat-grid">
        <div><b>${s.total}</b><span>${ui.recordsAll ? "대회" : "시즌 대회"}</span></div>
        <div><b>${s.champion}</b><span>우승</span></div>
        <div><b>${s.podium}</b><span>3위 안</span></div>
        <div><b>${s.heats ? `${heatRate}%` : "-"}</b><span>조 진출률</span></div>
      </div>
      ${s.heats ? `<div class="hint c">조 경기 ${s.heats}번 중 ${s.heatWins}번 진출 · 결승 ${s.finals}번</div>` : ""}
      ${renderClassStatsV438(s)}
      <label>대회 기록</label>
      <div class="card ev-list">${rows}</div>
      ${!ui.statsMore && s.events.length > 10 ? `<button type="button" class="btn g" data-act="stats-more">${s.events.length - 10}개 더 보기</button>` : ""}
      ${olderBtn}`;
  }

  // v438: 종목별 기록표 — 경기·승·패·승률·우승, 그 아래 최근 10경기, 연승/연패, 레인별 승률, 결승 진출률.
  function renderClassStatsV438(s) {
    if (!s.classStats || !s.classStats.length) return "";
    const lines = s.classStats.length > 1 && s.allStat ? [...s.classStats, { raceClass: "전체", total: true, ...s.allStat }] : s.classStats;
    const dots = item => item.last10.seq.map(v => `<i class="${v ? "w" : "l"}">${v ? "승" : "패"}</i>`).join("");
    const rows = lines.map(item => `<tr class="${item.total ? "tot" : ""}"><th>${esc(item.raceClass)}</th><td>${item.g}</td><td>${item.w}</td><td>${item.l}</td><td class="pct">${esc(item.pct)}</td><td>${item.champ}</td></tr>`).join("");
    const details = s.classStats.map(item => {
      const bits = [
        `최근 ${item.last10.g}경기 <b>${item.last10.w}승 ${item.last10.l}패</b>`,
        item.streak.text ? `<b class="${item.streak.win ? "up" : "down"}">${esc(item.streak.text)}</b>` : "",
        `결승 진출 <b>${item.finals}/${item.events}</b>대회 (${item.finalRate}%)`,
        item.ptHeats ? `포인트전 1착 <b>${item.ptFirst}/${item.ptHeats}</b> · 평균 <b>${item.ptAvg}</b>점` : ""
      ].filter(Boolean).join(" · ");
      const lanes = item.lanes.length ? `<div class="cs-lanes-v438">${item.lanes.map(l => `<span><small>${l.lane}레인</small><b>${esc(l.pct)}</b><em>${l.w}-${l.g - l.w}</em></span>`).join("")}</div>` : "";
      return `<div class="cs-detail-v438"><div class="cs-head-v438"><b>${esc(item.raceClass)}</b><span class="cs-dots-v438" aria-label="최근 경기">${dots(item)}</span></div><div class="cs-bits-v438">${bits}</div>${lanes}</div>`;
    }).join("");
    return `<label>종목별 승률 <span class="muted" style="font-weight:600">· ${ui.recordsAll ? "전체 기록" : "이번 시즌"}</span></label>
      <div class="card cs-card-v438">
        <table class="cs-table-v438"><thead><tr><th>종목</th><th>경기</th><th>승</th><th>패</th><th>승률</th><th>우승</th></tr></thead><tbody>${rows}</tbody></table>
        ${details}
        <div class="cs-note-v438">조 경기 1번 = 1경기 · 진출·1착·우승은 승, 탈락은 패</div>
      </div>`;
  }

  /* running order: find my heat in today's running tournaments */
  function groupDone(group, stageType) {
    const slots = arr(group?.slots).filter(slot => !slot.isEmptyLane);
    const advance = arr(group?.advanceIds);
    if (String(stageType || "").startsWith("ggp")) return group?.ggpResultConfirmed === true;
    if (!slots.length) return true;
    if (stageType === "points") { const pts = group?.points || {}; return slots.every(slot => Object.prototype.hasOwnProperty.call(pts, slot.id)); }
    if (stageType === "pointTieBreak") return advance.length >= slots.length;
    return advance.length > 0;
  }
  function liveTarget(state) {
    const b = state?.broadcast || {};
    const fr = state?.finalRace;
    if ((b.mode === "final" && fr) || (fr && !arr(state?.qualifierRounds).length)) {
      return { title: fr.name || "최종 결승", type: fr.type || "final", groups: arr(fr.groups).length ? arr(fr.groups) : [fr.group].filter(Boolean) };
    }
    const rounds = Array.isArray(state?.qualifierRounds) ? state.qualifierRounds : arr(state?.qualifierRounds);
    const round = rounds[Number(b.roundIndex) || 0];
    const stages = Array.isArray(round?.stages) ? round.stages : arr(round?.stages);
    const stage = stages[Number(b.stageIndex) || 0] || stages[stages.length - 1];
    if (!round || !stage) return null;
    return { title: `${round.title || "라운드"} · ${stage.name || ""}`, type: stage.type || "stage", groups: arr(stage.groups) };
  }
  function slotIsMember(slot, member, todayNick) {
    if (!slot || slot.isEmptyLane) return false;
    if (slot.memberNo != null) return Number(slot.memberNo) === member.no;
    const name = String(slot.nickname || slot.name || "");
    return Boolean(name) && (name === todayNick || name === member.nickname);
  }
  function lastAppearance(state, member, todayNick) {
    let found = null;
    arr(state?.qualifierRounds).forEach(round => arr(round.stages).forEach(stage => arr(stage.groups).forEach(group => {
      const slot = arr(group.slots).find(item => slotIsMember(item, member, todayNick));
      if (slot) found = { where: `${round.title || ""} ${stage.name || ""} ${group.name || ""}`.trim(), advanced: arr(group.advanceIds).includes(slot.id), done: groupDone(group, stage.type), type: stage.type };
    })));
    return found;
  }

  function applyLives(snap) {
    const before = ui.view === "family" ? liveBanner() + navBar() : "";
    try {
      const now = Date.now();
      ui.lives = arr(snap.val()).filter(item => item && (item.status === "running" || item.state?.tournament?.status === "running") && (!Number(item.updatedAt) || now - Number(item.updatedAt) < LIVE_MAX_AGE_MS));
      // A v357+ operator sends memberNo for members. Then a slot without one is a guest: never match it by nickname.
      ui.lives.forEach(live => {
        const slots = [];
        const st = live.state || {};
        arr(st.qualifierRounds).forEach(round => arr(round.stages).forEach(stage => arr(stage.groups).forEach(group => slots.push(...arr(group.slots)))));
        if (st.finalRace) [...arr(st.finalRace.groups), st.finalRace.group].filter(Boolean).forEach(group => slots.push(...arr(group.slots)));
        if (slots.some(slot => slot.memberNo != null)) slots.forEach(slot => { if (slot.memberNo == null) slot.memberNo = 0; });
      });
    } catch (error) {
      console.warn("live load failed", error);
      ui.lives = ui.lives || [];
    }
    if (ui.qrNo) return;
    if (ui.view === "live") return render();
    // On 내 가족 the 가족 추가 form may be half typed: redraw only when the banner changed and nobody is typing.
    if (ui.view === "family" && liveBanner() + navBar() !== before && !(document.activeElement && root.contains(document.activeElement) && document.activeElement.matches("input")) && !Array.from(root.querySelectorAll('form[data-form="child"] input[name="realName"], form[data-form="child"] input[name="nickname"]')).some(input => input.value)) render();
  }
  // v448: one realtime listener instead of re-downloading every running tournament each 20 seconds; Firebase then
  // sends only what changed. Only running tournaments (status is indexed). No limit: ties on status come back in key
  // order, not time order, so a limit could drop today's tournament.
  let liveQuery = null;
  let liveSnap = null;
  let liveRetryAt = 0;
  function stopLives() {
    if (liveQuery) liveQuery.off("value");
    liveQuery = null;
    liveSnap = null;
  }
  function watchLives() {
    const query = db.ref("publicLive").orderByChild("status").equalTo("running");
    liveQuery = query;
    query.on("value", snap => {
      if (liveQuery !== query) return;
      liveSnap = snap;
      applyLives(snap);
    }, error => {
      console.warn("live watch failed", error);
      if (liveQuery !== query) return;
      liveQuery = null;
      liveRetryAt = Date.now() + LIVE_RETRY_MS;
      ui.lives = ui.lives || [];
      setTimeout(syncLivePolling, LIVE_RETRY_MS);
      if (ui.view === "live") render();
    });
  }
  function syncLivePolling() {
    const want = (ui.view === "family" || ui.view === "live") && Boolean(auth.currentUser);
    if (want && !liveQuery && Date.now() >= liveRetryAt) watchLives();
    // Keep listening on the other tabs: closing and reopening would download everything again.
    else if (!auth.currentUser && liveQuery) stopLives();
  }
  // A phone that comes back after hours: drop tournaments that went stale meanwhile.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && liveQuery && liveSnap) applyLives(liveSnap); });

  function myLiveEntries() {
    const out = [];
    (ui.lives || []).forEach(live => {
      const state = live.state || {};
      const target = liveTarget(state);
      ui.family.forEach(member => {
        const todayNick = getTodayNick(member.no);
        const inAny = target && target.groups.some(group => arr(group.slots).some(slot => slotIsMember(slot, member, todayNick)));
        const last = inAny ? null : lastAppearance(state, member, todayNick);
        if (!inAny && !last) return;
        out.push({ live, target, member, todayNick, last });
      });
    });
    return out;
  }

  // v357: the member menu (내 가족 · 오늘 경기 · 내 성적).
  function navBar() {
    const tabs = [["family", "👪", "내 가족"], ["live", "🏁", "오늘 경기"], ["stats", "📊", "내 성적"], ["season", "🏆", "전체 순위"]];
    const liveCount = ui.lives ? ui.lives.length : 0;
    return `<nav class="menu-v357">${tabs.map(([view, ic, label]) => `<button type="button" class="${ui.view === view ? "on" : ""}" data-menu="${view}"><span class="ic">${ic}</span>${label}${view === "live" && liveCount ? `<i class="dot"></i>` : ""}</button>`).join("")}</nav>`;
  }

  function viewLive() {
    const body = !ui.lives ? `<div class="loading">경기 불러오는 중…</div>` : liveCard();
    return `${header("오늘 경기")}${navBar()}${body}`;
  }

  // On 내 가족: one line that points to 오늘 경기 while someone in the family is in a running tournament.
  function liveBanner() {
    if (!ui.lives) return "";
    const entries = myLiveEntries();
    if (!entries.length) {
      // v436: nobody in the family is racing, but a tournament is on: point to 오늘 경기 anyway.
      const live = ui.lives[0];
      if (!live) return "";
      const target = liveTarget(live.state || {});
      const cur = target ? target.groups.find(group => !groupDone(group, target.type) && realSlots(group).length) : null;
      return `<button type="button" class="live-banner" data-menu="live"><span class="live-dot">LIVE</span><span class="lb-text"><b>${esc(live.tournamentName || "대회")}</b> 진행 중${target ? ` · ${esc(target.title)}${cur ? ` ${esc(cur.name || "")} 경기 중` : ""}` : ""}${ui.lives.length > 1 ? ` 외 ${ui.lives.length - 1}개` : ""}</span><span class="lb-go">›</span></button>`;
    }
    const first = entries[0];
    const shown = first.todayNick && first.todayNick !== first.member.nickname ? first.todayNick : first.member.nickname;
    const status = liveStatus(first);
    return `<button type="button" class="live-banner ${status.cls}" data-menu="live"><span class="live-dot">LIVE</span><span class="lb-text"><b>${esc(shown)}</b> ${esc(status.where)} · ${esc(status.text)}${entries.length > 1 ? ` 외 ${entries.length - 1}명` : ""}</span><span class="lb-go">›</span></button>`;
  }

  function liveStatus({ target, member, todayNick, last }) {
    if (!target || last) {
      const text = last ? (last.done ? (last.type === "points" ? "점수 입력 끝" : last.advanced ? "진출 ✓ · 다음 단계를 기다려요" : "이번 대회는 여기까지예요") : "기다리는 중") : "기다리는 중";
      return { where: last?.where || "", text, cls: "" };
    }
    const groups = target.groups;
    const current = groups.findIndex(group => !groupDone(group, target.type));
    const idx = groups.findIndex(group => arr(group.slots).some(slot => slotIsMember(slot, member, todayNick)));
    const group = groups[idx];
    const slot = arr(group.slots).find(item => slotIsMember(item, member, todayNick));
    const where = `${group.name || `${idx + 1}조`}${slot.lane ? ` · ${slot.lane}레인` : ""}`;
    if (groupDone(group, target.type)) {
      const pts = group.points || {};
      return { where, text: target.type === "points" ? `끝 · ${Number(pts[slot.id] ?? 0)}점` : arr(group.advanceIds).includes(slot.id) ? "끝 · 진출 ✓" : "끝", cls: "done" };
    }
    if (idx === current) return { where, text: "지금 내 차례예요!", cls: "now" };
    if (current >= 0 && idx === current + 1) return { where, text: "다음 차례 · 준비하세요", cls: "next" };
    return { where, text: `내 차례까지 ${Math.max(0, idx - Math.max(current, 0))}조 남음`, cls: "wait" };
  }

  /* v436: 오늘 경기 shows every running tournament, not only the family's heats:
     where the tournament is (round/stage steps), the heat on track, what is next and each finished heat's result. */
  function slotName(slot) { return String(slot?.nickname || slot?.name || ""); }
  function realSlots(group) { return arr(group?.slots).filter(slot => !slot.isEmptyLane); }
  function nameById(group, id) { const slot = arr(group?.slots).find(item => String(item.id) === String(id)); return slot ? slotName(slot) : ""; }
  function stageDone(groups, type) { const list = arr(groups); return list.length > 0 && list.every(group => groupDone(group, type)); }
  function groupResult(group, type) {
    if (!groupDone(group, type)) return "";
    if (type === "points") {
      const pts = group.points || {};
      return realSlots(group).slice().sort((a, b) => Number(pts[b.id] ?? 0) - Number(pts[a.id] ?? 0)).map(slot => `${slotName(slot)} ${Number(pts[slot.id] ?? 0)}점`).join(" · ");
    }
    const places = group.placeIds || {};
    const winners = arr(group.advanceIds).map(id => nameById(group, id)).filter(Boolean);
    if (places["2"] != null || places["3"] != null) {
      return [["🥇", winners[0]], ["🥈", nameById(group, places["2"])], ["🥉", nameById(group, places["3"])]].filter(([, name]) => name).map(([medal, name]) => `${medal} ${name}`).join("  ");
    }
    return winners.length ? `진출 ${winners.join(" · ")}` : "끝";
  }
  function liveSteps(state, liveId = "", picked = -1) {
    const b = state?.broadcast || {};
    const fr = state?.finalRace;
    const inFinal = Boolean((b.mode === "final" && fr) || (fr && !arr(state?.qualifierRounds).length));
    const rounds = arr(state?.qualifierRounds);
    const curRound = inFinal ? -1 : Number(b.roundIndex) || 0;
    const roundChips = rounds.map((round, i) => {
      const stages = arr(round.stages);
      const done = stages.length > 0 && stages.every(stage => stageDone(stage.groups, stage.type));
      const cls = i === curRound ? "now" : done || inFinal || i < curRound ? "done" : "";
      return `<button type="button" class="step-v436 ${cls} ${i === picked ? "picked" : ""}" data-lround="${i}" data-lid="${esc(liveId)}">${cls === "done" ? "✓ " : ""}${esc(round.title || `${i + 1}라운드`)}</button>`;
    });
    if (fr) roundChips.push(`<span class="step-v436 ${inFinal ? "now" : ""}">🏆 ${esc(fr.name || "최종 결승")}</span>`);
    let stageChips = "";
    if (!inFinal && rounds[curRound]) {
      const stages = arr(rounds[curRound].stages);
      const curStage = Math.min(Number(b.stageIndex) || 0, Math.max(0, stages.length - 1));
      if (stages.length > 1) stageChips = stages.map((stage, i) => `<span class="sub-v436 ${i === curStage ? "now" : stageDone(stage.groups, stage.type) || i < curStage ? "done" : ""}">${esc(stage.name || `${i + 1}단계`)}</span>`).join(`<i>›</i>`);
    }
    return `<div class="steps-v436">${roundChips.join("")}</div>${stageChips ? `<div class="subs-v436">${stageChips}</div>` : ""}`;
  }
  // v437: 라운드 기록. Tap a round chip to see every heat of that round (players, who advanced, points, medals).
  function defaultRecordRound(state) {
    const b = state?.broadcast || {};
    const rounds = arr(state?.qualifierRounds);
    if (!rounds.length) return -1;
    if (b.mode === "final" && state?.finalRace) return rounds.length - 1;
    const cur = Math.min(Number(b.roundIndex) || 0, rounds.length - 1);
    const curStage = Number(b.stageIndex) || 0;
    const earlierDone = arr(rounds[cur].stages).some((stage, si) => si !== curStage && arr(stage.groups).some(group => groupDone(group, stage.type) && realSlots(group).length));
    return earlierDone || cur === 0 ? cur : cur - 1;
  }
  function groupNo(group) { return parseInt(String(group?.name || "").replace(/\D+/g, ""), 10) || 0; }
  function recordGroup(group, type) {
    const done = groupDone(group, type);
    const pts = group.points || {};
    const places = group.placeIds || {};
    const adv = arr(group.advanceIds).map(String);
    const medal = id => String(places["2"]) === String(id) ? "🥈 " : String(places["3"]) === String(id) ? "🥉 " : (places["2"] != null || places["3"] != null) && adv[0] === String(id) ? "🥇 " : "";
    let slots = realSlots(group).slice();
    if (done && type === "points") slots.sort((x, y) => Number(pts[y.id] ?? 0) - Number(pts[x.id] ?? 0));
    else slots.sort((x, y) => Number(x.lane || 0) - Number(y.lane || 0));
    const people = slots.map(slot => {
      const win = done && type !== "points" && adv.includes(String(slot.id));
      const extra = done && type === "points" ? ` <i>${Number(pts[slot.id] ?? 0)}점</i>` : "";
      return `<span class="rp-v437 ${win ? "win" : ""}">${win ? (medal(slot.id) || "✓ ") : medal(slot.id)}${esc(slotName(slot))}${extra}</span>`;
    }).join("");
    return `<div class="rg-v437 ${done ? "" : "wait"}"><b>${esc(group.name || "")}</b><div class="rg-people">${people || "-"}${done ? "" : `<span class="rg-wait">경기 전</span>`}</div></div>`;
  }
  function roundRecords(live, state) {
    const rounds = arr(state?.qualifierRounds);
    if (!rounds.length) return "";
    const id = String(live.id || live.tournamentName || "");
    const saved = ui.liveRound?.[id];
    const ri = saved != null && rounds[saved] ? saved : defaultRecordRound(state);
    const round = rounds[ri];
    if (!round) return "";
    const b = state?.broadcast || {};
    const isCurRound = b.mode !== "final" && ri === (Number(b.roundIndex) || 0);
    const blocks = arr(round.stages).map((stage, si) => {
      if (isCurRound && si === (Number(b.stageIndex) || 0)) return "";
      const groups = arr(stage.groups).filter(group => realSlots(group).length);
      if (!groups.length) return "";
      const rows = groups.slice().sort((x, y) => groupNo(x) - groupNo(y)).map(group => recordGroup(group, stage.type)).join("");
      return `<div class="rs-v437">${esc(stage.name || `${si + 1}단계`)}</div>${rows}`;
    }).filter(Boolean).reverse().join("");
    const tabs = rounds.map((r, i) => `<button type="button" class="${i === ri ? "on" : ""}" data-lround="${i}" data-lid="${esc(id)}">${esc(r.title || `${i + 1}라운드`)}</button>`).join("");
    return `<div class="rec-v437"><div class="rec-head">📋 라운드 기록</div><div class="rec-tabs">${tabs}</div>
      ${blocks || `<div class="muted rec-empty">${isCurRound ? "이 라운드는 지금 단계가 첫 경기예요. 위 진행 순서를 보세요." : "아직 끝난 경기가 없어요."}</div>`}</div>`;
  }
  function agoText(ms) {
    const sec = Math.max(0, Math.round((Date.now() - Number(ms || 0)) / 1000));
    if (!Number(ms)) return "";
    if (sec < 60) return "방금 갱신";
    if (sec < 3600) return `${Math.floor(sec / 60)}분 전 갱신`;
    return `${Math.floor(sec / 3600)}시간 전 갱신`;
  }

  function liveCard() {
    if (!ui.lives) return "";
    if (!ui.lives.length) return `<div class="card c stat-empty"><div style="font-size:34px">🏁</div><b>지금 진행 중인 경기가 없어요</b><div class="muted" style="margin-top:6px">대회가 시작되면 여기에<br><b style="color:#eee9df">지금 경기 · 다음 경기 · 결과</b>가 바로 나와요.</div></div>`;
    const entries = myLiveEntries();
    return ui.lives.map(live => {
      const state = live.state || {};
      const target = liveTarget(state);
      const type = target?.type;
      const groups = target ? target.groups : [];
      const current = groups.findIndex(group => !groupDone(group, type) && realSlots(group).length);
      const mineList = entries.filter(entry => entry.live === live);
      const lines = mineList.map(entry => {
        const shown = entry.todayNick && entry.todayNick !== entry.member.nickname ? entry.todayNick : entry.member.nickname;
        const st = liveStatus(entry);
        return `<div class="me-line ${st.cls}"><b>${esc(shown)}</b><span class="me-where">${esc(st.where)}</span><span class="me-state">${esc(st.text)}</span></div>`;
      }).join("");
      const mine = new Set();
      mineList.forEach(({ member, todayNick }) => groups.forEach((group, i) => { if (arr(group.slots).some(slot => slotIsMember(slot, member, todayNick))) mine.add(i); }));
      const isMineSlot = slot => mineList.some(({ member, todayNick }) => slotIsMember(slot, member, todayNick));
      let nowBox = "";
      if (current >= 0) {
        const group = groups[current];
        const lanes = arr(group.slots).filter(slot => !slot.isEmptyLane).slice().sort((a, b) => Number(a.lane || 0) - Number(b.lane || 0)).map(slot => `<div class="lane-v436 ${isMineSlot(slot) ? "mine" : ""}"><span class="ln">${slot.lane ? `${Number(slot.lane)}` : "-"}</span><b>${esc(slotName(slot))}</b>${slot.team ? `<span class="tm">${esc(slot.team)}</span>` : ""}</div>`).join("");
        const next = groups.slice(current + 1).find(item => !groupDone(item, type) && realSlots(item).length);
        nowBox = `<div class="now-v436"><div class="now-title"><span class="pulse"></span>지금 경기 · <b>${esc(group.name || `${current + 1}조`)}</b></div>${lanes}</div>
          ${next ? `<div class="next-v436"><span>다음</span><b>${esc(next.name || "")}</b><span class="nm">${realSlots(next).map(slot => esc(slotName(slot))).join(" · ")}</span></div>` : ""}`;
      } else if (target) {
        nowBox = `<div class="next-v436"><span>대기</span><b>${esc(target.title)} 끝</b><span class="nm">다음 단계 준비 중이에요</span></div>`;
      }
      const order = groups.map((group, i) => {
        const done = groupDone(group, type);
        const result = done ? groupResult(group, type) : "";
        const names = realSlots(group).map(slot => esc(slotName(slot))).join(" · ");
        const mark = done ? "✓" : i === current ? "▶" : "";
        return `<div class="ord ${done ? "done" : i === current ? "now" : ""} ${mine.has(i) ? "mine" : ""}"><span class="ord-mark">${mark}</span><b>${esc(group.name || `${i + 1}조`)}</b><span class="ord-names">${names || "-"}${result ? `<em class="ord-res">${esc(result)}</em>` : ""}</span></div>`;
      }).join("");
      const doneCount = groups.filter(group => groupDone(group, type)).length;
      return `<div class="card live-card"><div class="live-head"><span class="live-dot">LIVE</span><b>${esc(live.tournamentName || "대회")}</b><span>${esc([live.venueName, live.raceClass].filter(Boolean).join(" · "))}</span></div>
        ${liveSteps(state, String(live.id || live.tournamentName || ""), ui.liveRound?.[String(live.id || live.tournamentName || "")] ?? defaultRecordRound(state))}
        ${target ? `<div class="live-stage">지금 단계: <b>${esc(target.title)}</b> · ${doneCount}/${groups.length}조 끝</div>` : ""}
        ${lines}
        ${nowBox}
        ${groups.length ? `<details class="ord-box"${ui.orderOpen ? " open" : ""}><summary>이 단계 진행 순서·결과 (${groups.length}개 조)</summary>${order}</details>` : ""}
        ${roundRecords(live, state)}
        <div class="live-foot"><span>${esc(agoText(live.updatedAt))} · 20초마다 새로고침</span><a class="link" href="../#view=mobile-live&t=${encodeURIComponent(live.id || "")}">LIVE 화면 →</a></div></div>`;
    }).join("");
  }

  /* ---------- helpers ---------- */
  function fail(message) {
    ui.error = message;
    ui.message = "";
    ui.busy = false;
    render();
  }
  async function busy(task) {
    if (ui.busy) return;
    ui.busy = true;
    ui.error = "";
    render();
    try {
      await task();
    } catch (error) {
      console.warn("join action failed", error);
      ui.error = friendlyError(error);
    }
    ui.busy = false;
    render();
  }
  function go(view) {
    ui.view = view;
    ui.error = "";
    if (view !== "family" && view !== "checkin") ui.message = "";
    render();
    window.scrollTo(0, 0);
  }

  /* ---------- views ---------- */
  function header(title, right = "") {
    return `<div class="top"><div class="brand"><small>MINI4WD</small>${esc(title)}</div>${right}</div>`;
  }
  function notes() {
    return `${ui.error ? `<div class="err" role="alert">${esc(ui.error)}</div>` : ""}${ui.message ? `<div class="ok-msg">${esc(ui.message)}</div>` : ""}`;
  }
  function venueBox() {
    if (!ui.checkin) return "";
    return `<div class="venue"><span>경기장 QR로 들어왔어요</span><b>${esc(ui.checkin.venueName)}</b><span>${esc(todayLabel())}</span></div>`;
  }
  function pinInput(name, label, auto) {
    return `<label for="${name}">${label}</label><input class="in pin" id="${name}" name="${name}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="${auto}" required />`;
  }
  function tabs() {
    return `<div class="tabs" role="tablist"><button type="button" role="tab" class="${ui.view === "signup" ? "on" : ""}" data-go="signup">가입하기</button><button type="button" role="tab" class="${ui.view === "login" ? "on" : ""}" data-go="login">로그인</button></div>`;
  }
  const dis = () => (ui.busy ? "disabled" : "");

  function viewSignup() {
    return `${header("선수 회원가입")}${venueBox()}${tabs()}
      <form data-form="signup" novalidate>
        <label for="realName">본명</label><input class="in" id="realName" name="realName" maxlength="30" autocomplete="name" required />
        <div class="hint">🔒 본명은 관리자만 봐요. 대진표와 방송에는 닉네임만 나와요.</div>
        <label for="nickname">닉네임</label><input class="in" id="nickname" name="nickname" maxlength="20" autocomplete="nickname" required />
        <label for="team">팀명</label><input class="in" id="team" name="team" maxlength="20" autocomplete="off" data-team-suggest placeholder="팀이 없으면 비워 두세요" />
        <div class="hint">같은 팀끼리는 되도록 같은 조에 안 붙게 대진을 짜요.</div>
        ${pinInput("pin", "비밀번호 (숫자 4자리)", "new-password")}
        ${pinInput("pin2", "비밀번호 확인", "new-password")}
        ${notes()}
        <button class="btn" type="submit" ${dis()}>${ui.busy ? "가입하는 중…" : "가입하고 회원번호 받기"}</button>
        <div class="hint c" style="margin-top:12px">가족은 보호자가 가입한 뒤 "가족 추가"로 넣어요.</div>
      </form>
      ${shareCard()}`;
  }

  function viewLogin() {
    return `${header("선수 로그인")}${venueBox()}${tabs()}
      <form data-form="login" novalidate>
        <label for="loginId">본명</label><input class="in" id="loginId" name="id" maxlength="30" autocomplete="username" autocapitalize="off" placeholder="예: 김민수" required />
        <div class="hint">가입할 때 쓴 본명이에요. 가족은 보호자 본명으로 로그인해요. 회원번호를 써도 돼요.</div>
        ${pinInput("pin", "비밀번호 (숫자 4자리)", "current-password")}
        ${notes()}
        <button class="btn" type="submit" ${dis()}>${ui.busy ? "확인하는 중…" : "로그인"}</button>
      </form>
      <div class="c"><button type="button" class="link" data-go="reset">비밀번호를 잊었어요</button></div>
      ${shareCard()}`;
  }

  function viewReset() {
    return `${header("비밀번호 새로 만들기")}
      <div class="card muted">경기장 관리자에게 회원번호를 말하면 <b>8자리 코드</b>를 줘요. 코드는 하루 동안 쓸 수 있어요. 가족 번호도 같이 옮겨져요.</div>
      <form data-form="reset" novalidate>
        <label for="no">보호자 회원번호</label><input class="in" id="no" name="no" inputmode="numeric" pattern="[0-9]*" maxlength="7" required />
        <label for="code">관리자에게 받은 코드</label><input class="in" id="code" name="code" maxlength="8" autocapitalize="characters" autocomplete="one-time-code" required />
        ${pinInput("pin", "새 비밀번호 (숫자 4자리)", "new-password")}
        ${pinInput("pin2", "새 비밀번호 확인", "new-password")}
        ${notes()}
        <button class="btn" type="submit" ${dis()}>${ui.busy ? "바꾸는 중…" : "비밀번호 바꾸기"}</button>
      </form>
      <button type="button" class="btn g" data-go="login">로그인으로 돌아가기</button>`;
  }

  function viewDone() {
    const me = ui.family.find(item => item.no === ui.newNo) || { nickname: "" };
    return `${header("가입 완료")}
      <div class="card c" style="padding:26px 14px"><div class="muted">내 회원번호</div><div class="num">${esc(ui.newNo)}</div><div style="font-size:18px;font-weight:800">${esc(me.nickname)}</div>
      <div class="muted" style="margin-top:14px">로그인할 때 <b style="color:#eee9df">본명 + 비밀번호 4자리</b>를 써요.<br>대회 때 <b style="color:#eee9df">#${esc(ui.newNo)}</b>로 불러요. 꼭 기억해 두세요.</div></div>
      <div class="card"><b>관리자 사이트에 자동 등록됨 ✓</b><div class="muted" style="margin-top:6px">운영자 명부에 바로 보여요. 따로 말할 필요 없어요.</div></div>
      ${installCard()}
      <button type="button" class="btn" data-go="family">${ui.checkin ? "오늘 참석하러 가기" : "내 가족 화면으로"}</button>`;
  }

  // v343: after the first sign-up, offer to install the site as an app (the phone always asks once; it cannot be silent).
  function installCard() {
    const inst = window.mtmInstallV342;
    if (!inst || inst.standalone()) return "";
    let body;
    if (ui.installed) {
      body = `<div class="ok-msg" style="margin-top:8px">설치됐어요 ✓ 홈 화면 아이콘으로 열면 돼요.</div>`;
    } else if (inst.available()) {
      body = `<div class="muted" style="margin:6px 0 10px">다음부터 홈 화면 아이콘으로 바로 열려요.</div><button type="button" class="btn gold" data-act="install">📲 앱 설치하기</button>`;
    } else if (inst.inApp()) {
      body = `<div class="muted" style="margin:6px 0 10px">카카오톡·네이버 앱 안에서는 설치가 안 돼요. 크롬으로 열어서 설치해 주세요.</div><a class="btn" href="${esc(inst.openExternalUrl())}">크롬으로 열기</a>`;
    } else if (inst.ios()) {
      body = `<div class="muted" style="margin-top:6px">사파리 아래 <b style="color:#eee9df">공유 버튼 → 홈 화면에 추가</b>를 누르면 앱처럼 쓸 수 있어요.</div>`;
    } else {
      body = `<div class="muted" style="margin-top:6px">브라우저 메뉴(⋮)에서 <b style="color:#eee9df">앱 설치</b> 또는 <b style="color:#eee9df">홈 화면에 추가</b>를 눌러 주세요.</div>`;
    }
    return `<div class="card install-v343"><b>📲 앱으로 설치하기</b>${body}</div>`;
  }

  // v394: share the sign-up site (link or QR). Opened inside KakaoTalk etc., the page offers (and for KakaoTalk
  // tries once) to move to Chrome, where the app can be installed.
  function shareUrl() {
    return location.origin + location.pathname;
  }
  function inAppBrowser() {
    return /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp|BAND\//i.test(navigator.userAgent || "");
  }
  function chromeUrl() {
    const ua = navigator.userAgent || "";
    if (/KAKAOTALK/i.test(ua)) return "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href);
    if (/Android/i.test(ua)) return "intent://" + (location.host + location.pathname + location.search) + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" + encodeURIComponent(location.href) + ";end";
    return location.href;
  }
  function shareCard() {
    const inst = window.mtmInstallV342;
    const standalone = inst ? inst.standalone() : false;
    let install = "";
    if (inAppBrowser()) {
      install = `<a class="btn" href="${esc(chromeUrl())}">🌐 크롬으로 열어서 앱 설치</a><div class="hint">카카오톡 같은 앱 안에서는 설치가 안 돼요.</div>`;
    } else if (!standalone && inst && inst.available()) {
      install = `<button type="button" class="btn gold" data-act="install">📲 앱 설치하기</button>`;
    } else if (!standalone && inst && inst.ios()) {
      install = `<div class="hint">아이폰은 사파리 아래 공유 버튼 → <b>홈 화면에 추가</b>를 누르면 앱처럼 써요.</div>`;
    } else if (!standalone) {
      install = `<div class="hint">크롬 메뉴(⋮) → <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>로 설치할 수 있어요.</div>`;
    }
    return `<div class="card share-v394"><b>📤 친구에게 알려 주기</b>
      <div class="share-btns-v394"><button type="button" class="btn g" data-act="share">🔗 링크 공유</button><button type="button" class="btn g" data-act="shareqr">▦ QR 보여 주기</button></div>
      ${install}</div>`;
  }
  async function shareLink() {
    const url = shareUrl();
    const data = { title: "MINI4WD 선수 회원가입", text: "미니카 대회 선수 회원가입 · 가입하고 회원번호 받기", url };
    try {
      if (navigator.share) { await navigator.share(data); return; }
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      ui.message = "링크를 복사했어요. 카카오톡에 붙여 넣어 보내 주세요.";
    } catch (error) {
      window.prompt("이 링크를 복사해서 보내 주세요", url);
    }
    render();
  }
  async function showShareQr() {
    ui.shareQr = true;
    ui.shareQrSvg = "";
    render();
    try {
      await loadQrLib();
      const qr = window.qrcode(0, "M");
      qr.addData(shareUrl());
      qr.make();
      ui.shareQrSvg = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
    } catch (error) {
      ui.shareQr = false;
      ui.error = "QR을 못 만들었어요. 인터넷 연결을 확인해 주세요.";
    }
    render();
  }
  function shareQrOverlay() {
    return `<div class="qr-card" role="dialog" aria-label="회원가입 QR">
      <div class="qr-inner"><div class="qr-name">선수 회원가입</div><div class="qr-hint" style="margin-top:4px">휴대폰 카메라로 찍으면 가입 화면이 열려요.</div>
      <div class="qr-img">${ui.shareQrSvg || "QR 만드는 중…"}</div>
      <div class="qr-actions"><button type="button" class="btn" data-act="share">🔗 링크 공유</button><button type="button" class="btn g" data-act="closeshare">닫기</button></div></div></div>`;
  }

  function familyRows(withCheck) {
    return ui.family.map(member => {
      const role = member.no === ui.primaryNo ? "보호자" : (member.relation || "자녀");
      const checked = ui.checkedIn[member.no];
      const right = withCheck
        ? (checked ? `<span class="tag ok">참석 ✓</span><button type="button" class="small-btn" data-cancel="${member.no}" ${dis()}>취소</button>` : "")
        : "";
      const box = withCheck && !checked ? `<input type="checkbox" name="who" value="${member.no}" aria-label="${esc(member.nickname)} 참석" />` : "";
      const tag = withCheck && !checked ? "label" : "div";
      const teamText = member.team ? ` · ${esc(member.team)}` : "";
      const edit = withCheck ? "" : `<div class="mem-btns"><button type="button" class="small-btn" data-qr="${member.no}">내 QR</button><button type="button" class="small-btn" data-nick="${member.no}">오늘 닉네임</button><button type="button" class="small-btn" data-team="${member.no}" ${dis()}>팀 ${member.team ? "바꾸기" : "넣기"}</button>${member.no === ui.primaryNo ? "" : `<button type="button" class="small-btn" data-relation="${member.no}" ${dis()}>관계 바꾸기</button>`}${garageButton(member.no, false)}<button type="button" class="small-btn zzal-btn-v405" data-zzal="${member.no}">🎬 방송 짤</button></div>`;
      const shownToday = checked ? checked.nickname : (withCheck ? "" : getTodayNick(member.no));
      const todayName = shownToday && shownToday !== member.nickname ? ` → 오늘 <b class="today">${esc(shownToday)}</b>` : "";
      const row = `<${tag} class="mem ${box ? "pick" : ""}">${box}<div class="no">${member.no}</div><div class="nm"><b>${esc(member.nickname)}</b><span>${esc(member.realName)} · ${role}${teamText}${todayName}</span></div>${right}${edit}</${tag}>`;
      const nick = withCheck && !checked ? `<input class="in today-nick" name="nick-${member.no}" maxlength="20" autocomplete="off" value="${esc(getTodayNick(member.no))}" placeholder="오늘 닉네임 (그대로면 비워 두세요)" aria-label="${esc(member.nickname)} 오늘 닉네임" />` : "";
      return row + nick + (withCheck && !checked ? garageButton(member.no, true) : "");
    }).join("");
  }

  function addChildCard() {
    return `<form class="card dash" data-form="child" novalidate><b>+ 가족 추가</b>
      <label for="childReal">본명</label><input class="in" id="childReal" name="realName" maxlength="30" placeholder="예: 김하준" />
      <label for="childNick">닉네임</label><input class="in" id="childNick" name="nickname" maxlength="20" placeholder="예: 하준" />
      <label for="childRel">관계</label><input class="in" id="childRel" name="relation" maxlength="10" list="relationsV399" autocomplete="off" placeholder="예: 자녀, 배우자, 형제" />
      <datalist id="relationsV399"><option value="자녀"><option value="배우자"><option value="형제"><option value="자매"><option value="남매"><option value="부모"><option value="친척"><option value="지인"></datalist>
      <label for="childTeam">팀명</label><input class="in" id="childTeam" name="team" maxlength="20" autocomplete="off" data-team-suggest value="${esc(ui.family.find(item => item.no === ui.primaryNo)?.team || "")}" placeholder="팀이 없으면 비워 두세요" />
      <button class="btn" type="submit" style="margin-top:14px;padding:12px" ${dis()}>추가하고 회원번호 받기</button>
      <div class="hint">가족은 보호자 비밀번호로 같이 관리해요. 회원번호는 따로 나와요.</div></form>`;
  }

  function viewFamily() {
    return `${header("내 가족", `<button type="button" class="small-btn" data-act="logout">로그아웃</button>`)}${navBar()}
      ${ui.checkin ? `<button type="button" class="btn gold" data-go="checkin" style="margin:0 0 6px">${esc(ui.checkin.venueName)} 오늘 참석하기</button>` : ""}
      ${notes()}
      ${liveBanner()}
      <div class="card">${familyRows(false) || `<div class="muted">회원 정보를 못 불러왔어요. 다시 로그인해 주세요.</div>`}</div>
      ${ui.checkin ? "" : `<div class="card muted">경기장에 가면 붙어 있는 <b>참석 QR</b>을 찍어서 참석을 눌러요. 참석한 사람만 그날 경기에 나갈 수 있어요.</div>`}
      ${shareCard()}
      ${addChildCard()}`;
  }

  // The dialog lives outside the check-in form so opening it preserves picks and nicknames.
  /* v442: 종목별 출전 차량. 참석할 때 회원이 종목(오픈·스톡·어드&비맥스·기타)마다 나갈 차를 고른다.
     그날 어떤 종목 대회에 나가는지는 검차 때 정해지므로, 운영 화면에서 "검차 OK"를 누르면 그 대회 종목의 차가 방송 출전 차량이 된다.
     고른 내용은 버튼의 data-picks(JSON)에 { open: { id, no?, chassis } } 모양으로 둔다. */
  const RACE_CLASSES_V442 = [["open", "오픈"], ["stock", "스톡"], ["admax", "어드&비맥스"], ["etc", "기타 클래스"]];
  function classPicksV442(button) {
    try {
      const raw = JSON.parse(button?.dataset.picks || "{}");
      const out = {};
      RACE_CLASSES_V442.forEach(([key]) => {
        const pick = raw[key];
        if (!pick || !/^[-_A-Za-z0-9]{20}$/.test(String(pick.id || ""))) return;
        out[key] = { id: String(pick.id), chassis: String(pick.chassis || "").slice(0, 16), ...(pick.no ? { no: Number(pick.no) } : {}) };
      });
      return out;
    } catch (error) { return {}; }
  }
  function classPicksTextV442(picks) {
    const parts = RACE_CLASSES_V442.filter(([key]) => picks[key]).map(([key, label]) => `${label} ${picks[key].chassis}`);
    return parts.length ? `출전 차량 · ${parts.join(", ")} (변경)` : "종목별 출전 차량 고르기 (선택 사항)";
  }

  function garageButton(no, checkin) {
    return `<button type="button" class="small-btn garage-btn" data-garage="${no}" ${dis()}>${checkin ? "종목별 출전 차량 고르기 (선택 사항)" : "🏎 내 차고"}</button>`;
  }

  async function openGarage(no, button) {
    const member = ui.family.find(item => item.no === no);
    if (!member || !auth.currentUser || ui.busy) return;
    const uid = auth.currentUser.uid;
    const atCheckin = ui.view === "checkin";
    const dialog = document.createElement("dialog");
    dialog.className = "garage-dialog";
    dialog.setAttribute("aria-label", "내 차고");
    document.body.append(dialog);
    dialog.addEventListener("close", () => dialog.remove());
    dialog.showModal();
    const cars = db.ref(`garageCars/${no}`);
    let records = {};
    // v423: approved cars of the other family members can be picked too (read-only here).
    let shared = [];
    let locked = false;
    const status = { pending: "승인 대기", approved: "승인 완료", rejected: "반려 · 사진 수정 가능" };
    const close = '<button type="button" class="small-btn" data-close>닫기</button>';
    // v442: 종목마다 한 대. 같은 종목 버튼을 다시 누르면 빼고, 다른 차에서 누르면 그 차로 옮긴다.
    let picks = classPicksV442(button);
    function samePick(pick, id, from) { return pick && pick.id === id && Number(pick.no || 0) === Number(from || 0); }
    function toggleClass(cls, id, from) {
      const car = from ? shared.find(item => item.no === from && item.id === id)?.car : records[id];
      if (!car || car.status !== "approved") return;
      if (samePick(picks[cls], id, from)) delete picks[cls];
      else picks[cls] = { id, chassis: car.chassis, ...(from ? { no: from } : {}) };
      paint();
    }
    function finish(clear) {
      if (clear) picks = {};
      if (Object.keys(picks).length) button.dataset.picks = JSON.stringify(picks); else delete button.dataset.picks;
      button.textContent = classPicksTextV442(picks);
      dialog.close();
    }
    function classChips(id, from) {
      return `<div class="class-pick-v442" role="group" aria-label="이 차로 나갈 종목">${RACE_CLASSES_V442.map(([key, label]) => {
        const on = samePick(picks[key], id, from);
        return `<button type="button" class="${on ? "on" : ""}" aria-pressed="${on}" data-class="${key}">${on ? "✓ " : ""}${esc(label)}</button>`;
      }).join("")}</div>`;
    }
    function pickSummary() {
      return `<div class="class-sum-v442"><b>종목별 출전 차량</b>${RACE_CLASSES_V442.map(([key, label]) => `<div><span>${esc(label)}</span><em>${picks[key] ? esc(picks[key].chassis) + " 섀시" : "—"}</em></div>`).join("")}
        <p class="hint">검차 때 그날 대회 종목에 맞는 차가 방송에 나가요. 아래 차 사진에서 나갈 종목을 눌러 주세요.</p></div>`;
    }
    function paint(message = "") {
      dialog.innerHTML = `<div class="top"><b>${esc(member.nickname)} · 내 차고</b>${close}</div>
        <div class="hint">승인된 사진과 섀시는 공개되며 출전 차량으로 고르면 방송에 표시됩니다. 종목마다 다른 차를 고를 수 있고, 가족이 등록한 승인 차량도 고를 수 있어요. 차량 없이도 참석할 수 있어요. 참석 후 차량 변경은 참석 취소 후 다시 선택하세요.</div>
        ${message ? `<p role="status">${esc(message)}</p>` : ""}
        ${atCheckin ? pickSummary() + '<button type="button" class="btn g" data-skip>차량 없이 참석</button>' : ""}
        ${Object.entries(records).map(([id, car]) => `<div class="card" data-id="${esc(id)}">
          <img class="garage-img" alt="차량" src="${esc(car.photo)}">
          <b>${esc(car.chassis)} 섀시</b> · ${status[car.status] || "확인 중"}
          ${atCheckin && car.status === "approved" ? classChips(id, 0) : ""}
          <div class="garage-actions"><button class="small-btn" data-edit>수정</button><button class="small-btn" data-delete>삭제</button></div>
        </div>`).join("")}
        <button class="btn" data-add>+ 차량 등록</button>
        ${shared.length ? `<div class="hint garage-family-title">가족 차량 · 승인된 차만 보여요</div>` : ""}
        ${shared.map(item => `<div class="card" data-id="${esc(item.id)}" data-from="${item.no}">
          <img class="garage-img" alt="가족 차량" src="${esc(item.car.photo)}">
          <b>${esc(item.car.chassis)} 섀시</b> · ${esc(item.nickname)}의 차
          ${atCheckin ? classChips(item.id, item.no) : ""}
        </div>`).join("")}
        ${atCheckin ? '<button type="button" class="btn gold done-v442" data-done>선택 완료</button>' : ""}`;
    }
    function edit(id) {
      const car = records[id];
      dialog.innerHTML = `<div class="top"><b>차량 ${car ? "수정" : "등록"}</b>${close}</div>
        <form data-edit-id="${esc(id)}">
          <img class="garage-img" alt="차량 미리보기" ${car ? `src="${esc(car.photo)}"` : "hidden"}>
          <label>차량 사진<input type="file" class="in" accept="image/jpeg,image/png,image/webp" ${car ? "" : "required"}></label>
          <label>섀시<input class="in" name="chassis" maxlength="16" required placeholder="MA, MS, VZ 등" value="${esc(car?.chassis || "")}"></label>
          <p class="hint">저장하면 관리자가 검토합니다. 승인 후 사진과 섀시는 공개됩니다. 수정하면 다시 승인받고 출전 차량을 다시 선택해야 해요.</p>
          <button class="btn" type="submit">저장하고 승인 요청</button>
          <button type="button" class="btn g" data-back>돌아가기</button>
        </form>`;
    }
    async function run(task) {
      if (locked) return;
      locked = true;
      dialog.setAttribute("aria-busy", "true");
      try { await task(); }
      catch (error) { paint(friendlyError(error)); }
      finally { locked = false; dialog.removeAttribute("aria-busy"); }
    }
    async function save(id, car) {
      if (auth.currentUser?.uid !== uid) return dialog.close();
      // A replacement gets a new key so a past check-in cannot point to a different car.
      const key = car ? cars.push().key : id;
      const changes = { [`garageCars/${no}/${key}`]: car, [`garageQueue/${no}/${key}`]: car ? true : null };
      if (id && id !== key) {
        changes[`garageCars/${no}/${id}`] = null;
        changes[`garageQueue/${no}/${id}`] = null;
      }
      await db.ref().update(changes);
      if (id) delete records[id];
      if (car) records[key] = car;
      if (id && Object.values(picks).some(pick => samePick(pick, id, 0))) {
        Object.keys(picks).forEach(key => { if (samePick(picks[key], id, 0)) delete picks[key]; });
        if (Object.keys(picks).length) button.dataset.picks = JSON.stringify(picks); else delete button.dataset.picks;
        button.textContent = classPicksTextV442(picks);
      }
      paint(car ? "사진 승인 요청을 보냈어요." : "삭제했어요.");
    }
    dialog.onclick = event => {
      const target = event.target.closest("button");
      if (!target || locked) return;
      const id = target.closest("[data-id]")?.dataset.id;
      if (target.hasAttribute("data-close")) dialog.close();
      if (target.hasAttribute("data-back")) paint();
      if (target.hasAttribute("data-skip")) finish(true);
      if (target.hasAttribute("data-done")) finish(false);
      if (target.dataset.class) toggleClass(target.dataset.class, id, Number(target.closest("[data-from]")?.dataset.from) || 0);
      if (target.hasAttribute("data-add")) edit("");
      if (target.hasAttribute("data-edit")) edit(id);
      if (target.hasAttribute("data-delete") && confirm("차량 사진과 섀시를 삭제할까요?")) run(() => save(id, null));
    };
    dialog.onchange = event => {
      const file = event.target.files?.[0];
      if (!file) return;
      const preview = dialog.querySelector("img");
      const url = URL.createObjectURL(file);
      preview.onload = preview.onerror = () => URL.revokeObjectURL(url);
      preview.src = url;
      preview.hidden = false;
    };
    dialog.onsubmit = event => {
      event.preventDefault();
      const form = event.target;
      const id = form.dataset.editId;
      const chassis = form.elements.chassis.value.trim();
      if (!chassis) return alert("섀시를 입력하세요.");
      const file = form.querySelector("input[type=file]").files[0];
      run(async () => {
        if (file && !/^image\/(jpeg|png|webp)$/.test(file.type)) return alert("JPG, PNG, WebP 사진을 선택하세요.");
        const photo = file ? await zzalFileData(file, 720) : records[id]?.photo;
        if (!photo || photo.length > 400000) return alert("더 작은 사진을 골라 주세요.");
        await save(id, { photo, chassis, status: "pending" });
      });
    };
    dialog.textContent = "차량을 불러오는 중…";
    await run(async () => {
      records = (await cars.get()).val() || {};
      const others = ui.family.filter(item => item.no !== no);
      const lists = await Promise.all(others.map(item => db.ref(`garageCars/${item.no}`).get().then(snap => snap.val() || {}, () => ({}))));
      shared = others.flatMap((item, index) => Object.entries(lists[index])
        .filter(([, car]) => car?.status === "approved")
        .map(([id, car]) => ({ no: item.no, nickname: item.nickname, id, car })));
      paint();
    });
  }

  function viewCheckin() {
    const open = ui.family.filter(member => !ui.checkedIn[member.no]).length;
    return `${header("오늘 참석")}${navBar()}${venueBox()}
      <form data-form="checkin" novalidate>
        <label>오늘 경기 나갈 사람</label>
        <div class="card">${familyRows(true)}</div>
        ${notes()}
        ${open ? `<button class="btn gold" type="submit" ${dis()}>${ui.busy ? "참석 중…" : "고른 사람 참석하기"}</button>` : `<div class="ok-msg">모두 참석했어요. 오늘 대회 참가자에 자동으로 들어가요.</div>`}
      </form>
      <div class="hint c" style="margin-top:12px">참석한 사람만 오늘 대회 참가자로 넣을 수 있어요.</div>`;
  }


  /* v405: 방송 짤 — 회원이 가족마다 방송 등장 짤(사진·GIF, 3장까지)을 올려 승인 요청을 보낸다.
     요청은 memberAccounts/{uid}/entranceV405/{no} = { images: [data URL], status: "pending", at }에 두고,
     관리자 목록용 표시로 members/{no}/entranceAtV405 = at을 적는다. 관리자가 승인해야 방송에 나온다(운영 사이트 "선수 등장 짤").
     지금 방송에 나오는 짤은 공개된 seasonSettings/entranceV399/{no}와 entranceMediaV401에서 읽는다. */
  const ZZAL_MAX = 3;
  const ZZAL_GIF_MAX = 3 * 1024 * 1024;
  const ZZAL_GIF_SLIM = 800 * 1024;
  async function openZzal(no) {
    const member = ui.family.find(item => item.no === no);
    if (!member) return;
    ui.zzalNo = no;
    ui.zzal = null;
    ui.zzalPick = [];
    go("zzal");
    await loadZzal();
  }
  async function loadZzal() {
    const no = ui.zzalNo;
    const uid = auth.currentUser?.uid;
    if (!no || !uid) return;
    try {
      const [entry, request, musicReq] = await Promise.all([
        db.ref(`seasonSettings/entranceV399/${no}`).get().then(s => s.val()).catch(() => null),
        db.ref(`memberAccounts/${uid}/entranceV405/${no}`).get().then(s => s.val()).catch(() => null),
        db.ref(`memberAccounts/${uid}/musicV435/${no}`).get().then(s => s.val()).catch(() => null)
      ]);
      // Built into the site (the operator app's ENTRANCE_DEFAULTS_V399) unless the admin turned it off or replaced it.
      const builtIn = { 1066: ["media/entrance/1066.gif", "media/entrance/1066.jpg"] };
      const refs = entry ? (entry.off ? [] : (Array.isArray(entry.images) ? entry.images : Object.values(entry.images || {}))) : (builtIn[no] || []);
      const live = (await Promise.all(refs.slice(0, 6).map(ref => {
        const key = String(ref || "").match(/^db:([\w-]{1,40})$/);
        if (key) return db.ref(`seasonSettings/entranceMediaV401/${key[1]}/data`).get().then(s => String(s.val() || "")).catch(() => "");
        if (/^https:\/\//i.test(ref)) return ref;
        if (/^media\/entrance\/[\w.-]+$/.test(ref)) return `../${ref}`;
        return "";
      }))).filter(src => /^(data:image\/|https:\/\/|\.\.\/media\/)/.test(src));
      // v435: the entrance music on air now (built-in song name, uploaded clip, or web address) and this member's music request.
      const music = String(entry && !entry.off ? entry.music || "" : "");
      const musicKey = music.match(/^db:([\w-]{1,40})$/);
      const liveMusic = MUSIC_STYLES[music] ? { style: music } : musicKey
        ? { src: await db.ref(`seasonSettings/entranceMediaV401/${musicKey[1]}/data`).get().then(s => String(s.val() || "")).catch(() => "") }
        : /^https:\/\//i.test(music) ? { src: music } : null;
      ui.zzal = { live, request: request || null, music: liveMusic && (liveMusic.style || /^(data:audio\/|https:)/.test(liveMusic.src)) ? liveMusic : null, musicReq: musicReq || null };
    } catch (error) {
      ui.zzal = { live: [], request: null, music: null, musicReq: null };
      ui.error = "짤 정보를 못 불러왔어요. 인터넷 연결을 확인해 주세요.";
    }
    if (ui.view === "zzal" && ui.zzalNo === no) render();
  }
  let gifShrinkLoading = null;
  function loadGifShrink() {
    if (window.mtmShrinkGifV412) return Promise.resolve(window.mtmShrinkGifV412);
    if (!gifShrinkLoading) {
      gifShrinkLoading = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "../src/core/gif-shrink.js?v=451";
        script.onload = () => (window.mtmShrinkGifV412 ? resolve(window.mtmShrinkGifV412) : reject(new Error("GIF 줄이는 도구를 못 불러왔어요.")));
        script.onerror = () => { gifShrinkLoading = null; reject(new Error("GIF 줄이는 도구를 못 불러왔어요. 인터넷 연결을 확인해 주세요.")); };
        document.head.appendChild(script);
      });
    }
    return gifShrinkLoading;
  }
  function zzalFileData(file, limit = 1080) {
    return new Promise((resolve, reject) => {
      const type = String(file?.type || "");
      if (!/^image\//.test(type)) return reject(Object.assign(new Error("사진이나 GIF만 올릴 수 있어요."), { zzal: true }));
      if (type === "image/gif") {
        // v451: a GIF is shrunk toward 800KB; if this browser cannot, a file up to 3MB is sent as is.
        const ready = file.size > ZZAL_GIF_SLIM
          ? loadGifShrink().then(
            () => window.mtmSlimGifV451(file, ZZAL_GIF_SLIM, ZZAL_GIF_MAX, text => { ui.message = text; render(); }),
            error => { if (file.size <= ZZAL_GIF_MAX) return file; throw error; })
          : Promise.resolve(file);
        ready.then(gif => {
          if (gif !== file) ui.message = `GIF를 ${(gif.size / 1048576).toFixed(1)}MB로 줄였어요.`;
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("파일을 읽지 못했어요."));
          reader.readAsDataURL(gif);
        }, error => reject(Object.assign(error instanceof Error ? error : new Error(String(error)), { zzal: true })));
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, limit / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(Object.assign(new Error("이 사진은 열 수 없어요. 다른 사진을 골라 주세요."), { zzal: true })); };
      img.src = url;
    });
  }
  async function pickZzalFiles(input) {
    const files = [...(input.files || [])];
    input.value = "";
    if (!files.length) return;
    ui.error = "";
    if (ui.zzalPick.length + files.length > ZZAL_MAX) { ui.error = `짤은 ${ZZAL_MAX}장까지 고를 수 있어요.`; return render(); }
    await busy(async () => {
      for (const file of files) ui.zzalPick.push(await zzalFileData(file));
      render();
    });
  }
  async function sendZzal() {
    const no = ui.zzalNo;
    const uid = auth.currentUser?.uid;
    const member = ui.family.find(item => item.no === no);
    if (!member || !uid || !ui.zzalPick.length) return;
    await busy(async () => {
      const at = Date.now();
      await db.ref(`memberAccounts/${uid}/entranceV405/${no}`).set({ images: ui.zzalPick.slice(0, ZZAL_MAX), status: "pending", at });
      await db.ref(`members/${no}`).update({ entranceAtV405: at });
      ui.zzalPick = [];
      ui.message = `${member.nickname} 짤을 보냈어요. 관리자가 승인하면 방송에 나와요.`;
      await loadZzal();
    });
  }
  async function cancelZzal() {
    const no = ui.zzalNo;
    const uid = auth.currentUser?.uid;
    if (!no || !uid || !window.confirm("보낸 짤 요청을 취소할까요?")) return;
    await busy(async () => {
      await db.ref(`memberAccounts/${uid}/entranceV405/${no}`).remove();
      await db.ref(`members/${no}`).update({ entranceAtV405: null });
      ui.message = "짤 요청을 취소했어요.";
      await loadZzal();
    });
  }
  /* v435: 등장 음악 — 회원이 노래 파일을 고르면 파형과 노란 5초 칸이 나오고, 칸을 옮기며 들어본 뒤 그 5초만 잘라
     (모노 22kHz WAV, 약 220KB) 승인 요청을 보낸다. memberAccounts/{uid}/musicV435/{no} = { data, status, at, note }와
     members/{no}/musicAtV435 = at. 관리자가 운영 사이트 "짤 승인"에서 들어보고 승인하면 그 선수 짤이 나올 때 5초 동안 나온다. */
  const MUSIC_SECONDS = 5;
  const MUSIC_FILE_MAX = 30 * 1024 * 1024;
  const MUSIC_STYLES = { fanfare: "팡파르", rock: "록", edm: "EDM" };
  const music = { ctx: null, src: null, raf: 0, draft: null, audio: null };
  function musicCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!music.ctx) music.ctx = new AC();
    if (music.ctx.state === "suspended") music.ctx.resume().catch(() => {});
    return music.ctx;
  }
  function musicTime(sec) {
    const t = Math.max(0, Number(sec) || 0);
    return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}${t % 1 >= 0.05 ? `.${Math.floor((t % 1) * 10)}` : ""}`;
  }
  function musicMax(d = music.draft) {
    return d ? Math.max(0, d.buffer.duration - Math.min(MUSIC_SECONDS, d.buffer.duration)) : 0;
  }
  function musicRange(d = music.draft) {
    return `${musicTime(d.start)} ~ ${musicTime(d.start + Math.min(MUSIC_SECONDS, d.buffer.duration))}`;
  }
  async function pickMusicFile(input) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    ui.error = "";
    if (!/^audio\//.test(String(file.type || "")) && !/\.(mp3|m4a|aac|wav|ogg)$/i.test(file.name)) { ui.error = "음악 파일(mp3, m4a 등)만 고를 수 있어요."; return render(); }
    if (file.size > MUSIC_FILE_MAX) { ui.error = "음악 파일이 너무 커요. 30MB까지 고를 수 있어요."; return render(); }
    const ctx = musicCtx();
    if (!ctx) { ui.error = "이 브라우저에서는 음악을 열 수 없어요. 크롬에서 해 주세요."; return render(); }
    stopMusic();
    await busy(async () => {
      let buffer;
      try { buffer = await new Promise((resolve, reject) => file.arrayBuffer().then(data => ctx.decodeAudioData(data, resolve, reject), reject)); }
      catch (error) { throw Object.assign(new Error("이 음악 파일은 열 수 없어요. mp3나 m4a 파일로 골라 주세요."), { zzal: true }); }
      const ch = buffer.getChannelData(0);
      const bins = 160, per = Math.max(1, Math.floor(ch.length / bins)), peaks = [];
      for (let i = 0; i < bins; i += 1) {
        let max = 0;
        for (let j = i * per; j < Math.min(ch.length, (i + 1) * per); j += 16) max = Math.max(max, Math.abs(ch[j]));
        peaks.push(max);
      }
      const top = Math.max(0.01, ...peaks);
      music.draft = { no: ui.zzalNo, name: String(file.name || "노래").slice(0, 60), buffer, peaks: peaks.map(v => v / top), start: 0 };
    });
  }
  function drawMusicWave(playAt = -1) {
    const d = music.draft;
    const canvas = root.querySelector("[data-music-wave]");
    if (!d || !canvas) return;
    const g = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height, dur = d.buffer.duration || 1;
    g.fillStyle = "#09132a"; g.fillRect(0, 0, w, h);
    const x0 = d.start / dur * w, x1 = Math.min(dur, d.start + MUSIC_SECONDS) / dur * w;
    g.fillStyle = "rgba(248,213,107,.25)"; g.fillRect(x0, 0, Math.max(2, x1 - x0), h);
    const bw = w / d.peaks.length;
    d.peaks.forEach((v, i) => {
      const x = i * bw;
      g.fillStyle = x + bw > x0 && x < x1 ? "#f8d56b" : "#4b6690";
      const bh = Math.max(2, v * (h - 10));
      g.fillRect(x + 0.5, (h - bh) / 2, Math.max(1, bw - 1), bh);
    });
    g.strokeStyle = "#f8d56b"; g.lineWidth = 3; g.strokeRect(x0 + 1.5, 1.5, Math.max(2, x1 - x0 - 3), h - 3);
    if (playAt >= 0) { g.fillStyle = "#fff"; g.fillRect(playAt / dur * w - 1, 0, 3, h); }
  }
  function setMusicStart(value, fromCode = false) {
    const d = music.draft;
    if (!d) return;
    d.start = Math.round(Math.max(0, Math.min(musicMax(d), Number(value) || 0)) * 10) / 10;
    const label = root.querySelector("[data-music-range]");
    if (label) label.textContent = musicRange(d);
    const range = root.querySelector("[data-music-start]");
    if (range && fromCode) range.value = d.start.toFixed(1);
    if (music.src) playDraft(); else drawMusicWave();
  }
  function stopMusic() {
    cancelAnimationFrame(music.raf);
    if (music.src) { try { music.src.onended = null; music.src.stop(); } catch (error) {} }
    music.src = null;
    if (music.audio) { music.audio.pause(); music.audio = null; }
    const btn = root.querySelector('[data-act="music-play"]');
    if (btn) btn.textContent = `▶ ${MUSIC_SECONDS}초 들어보기`;
    drawMusicWave();
  }
  function playDraft() {
    const d = music.draft;
    const ctx = musicCtx();
    if (!d || !ctx) return;
    stopMusic();
    const len = Math.min(MUSIC_SECONDS, d.buffer.duration - d.start);
    const src = ctx.createBufferSource(), gain = ctx.createGain(), t = ctx.currentTime;
    src.buffer = d.buffer;
    gain.gain.setValueAtTime(1, t); gain.gain.setValueAtTime(1, t + Math.max(0, len - 0.6)); gain.gain.linearRampToValueAtTime(0, t + len);
    src.connect(gain); gain.connect(ctx.destination);
    src.start(t, d.start, len);
    src.onended = () => { if (music.src === src) stopMusic(); };
    music.src = src;
    const btn = root.querySelector('[data-act="music-play"]');
    if (btn) btn.textContent = "⏹ 멈추기";
    const from = d.start;
    const frame = () => { if (music.src !== src) return; drawMusicWave(from + ctx.currentTime - t); music.raf = requestAnimationFrame(frame); };
    frame();
  }
  // Plays a saved clip (on air or sent) the way the broadcast does: 5 seconds from the start.
  function playClip(src) {
    stopMusic();
    if (!src) return;
    const audio = music.audio = new Audio(src);
    audio.play().catch(() => {});
    setTimeout(() => { if (music.audio === audio) stopMusic(); }, MUSIC_SECONDS * 1000);
  }
  async function cutMusic(d) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) throw Object.assign(new Error("이 브라우저에서는 음악을 자를 수 없어요. 크롬에서 해 주세요."), { zzal: true });
    const len = Math.min(MUSIC_SECONDS, d.buffer.duration - d.start), rate = 22050;
    const off = new OAC(1, Math.ceil(len * rate), rate);
    const src = off.createBufferSource(), g = off.createGain();
    src.buffer = d.buffer;
    g.gain.setValueAtTime(1, 0); g.gain.setValueAtTime(1, Math.max(0, len - 0.6)); g.gain.linearRampToValueAtTime(0, len);
    src.connect(g); g.connect(off.destination);
    src.start(0, d.start, len);
    const pcm = (await off.startRendering()).getChannelData(0);
    const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const text = (at, str) => [...str].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF"); view.setUint32(4, 36 + pcm.length * 2, true); text(8, "WAVE"); text(12, "fmt ");
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    text(36, "data"); view.setUint32(40, pcm.length * 2, true);
    pcm.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    const u8 = new Uint8Array(view.buffer);
    let bin = "";
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return `data:audio/wav;base64,${btoa(bin)}`;
  }
  async function sendMusic() {
    const d = music.draft;
    const no = ui.zzalNo;
    const uid = auth.currentUser?.uid;
    const member = ui.family.find(item => item.no === no);
    if (!d || d.no !== no || !member || !uid) return;
    stopMusic();
    await busy(async () => {
      const data = await cutMusic(d);
      const at = Date.now();
      await db.ref(`memberAccounts/${uid}/musicV435/${no}`).set({ data, status: "pending", at });
      await db.ref(`members/${no}`).update({ musicAtV435: at });
      music.draft = null;
      ui.message = `${member.nickname} 등장 음악을 보냈어요. 관리자가 승인하면 방송에 나와요.`;
      await loadZzal();
    });
  }
  async function cancelMusicRequest() {
    const no = ui.zzalNo;
    const uid = auth.currentUser?.uid;
    if (!no || !uid || !window.confirm("보낸 음악 요청을 취소할까요?")) return;
    stopMusic();
    await busy(async () => {
      await db.ref(`memberAccounts/${uid}/musicV435/${no}`).remove();
      await db.ref(`members/${no}`).update({ musicAtV435: null });
      ui.message = "음악 요청을 취소했어요.";
      await loadZzal();
    });
  }
  function viewMusic(z) {
    const d = music.draft && music.draft.no === ui.zzalNo ? music.draft : null;
    const req = z.musicReq;
    const live = z.music;
    if (d) setTimeout(drawMusicWave, 0);
    const status = !req ? "" : req.status === "pending"
      ? `<div class="zzal-status wait music-req"><b>⏳ 보낸 음악 · 승인 기다리는 중</b><div class="music-row"><button type="button" class="btn g" data-act="music-req-play" ${dis()}>▶ 들어보기</button><button type="button" class="btn g" data-act="music-req-cancel" ${dis()}>요청 취소</button></div></div>`
      : req.status === "approved" ? `<div class="zzal-status ok music-req"><b>✅ 음악이 승인됐어요</b></div>`
      : req.status === "rejected" ? `<div class="zzal-status no music-req"><b>❌ 음악이 승인되지 않았어요</b><div class="muted">${esc(req.note || "다른 음악으로 다시 보내 주세요.")}</div></div>` : "";
    return `<div class="card dash music-card"><b>🎵 등장 음악</b>
      <div class="muted" style="margin-top:4px">짤이 나올 때 ${MUSIC_SECONDS}초 동안 나오는 음악이에요. 방송 짤이 있어야 음악도 나와요.</div>
      <div class="music-row" style="margin-top:8px"><span class="muted">지금 방송: <b>${live ? (live.style ? `기본 곡 · ${MUSIC_STYLES[live.style]}` : "올린 음악") : "없음"}</b></span>${live && live.src ? `<button type="button" class="btn g" data-act="music-live-play">▶ 들어보기</button>` : ""}</div>
      ${status}
      ${d ? `<div class="music-draft">
          <div class="music-row"><b class="music-name">🎵 ${esc(d.name)}</b><span class="muted">전체 ${musicTime(d.buffer.duration)}</span></div>
          <canvas data-music-wave width="640" height="90" aria-label="노래 파형, 눌러서 위치 고르기"></canvas>
          <input type="range" data-music-start min="0" max="${musicMax(d).toFixed(1)}" step="0.1" value="${d.start.toFixed(1)}" aria-label="시작 위치" />
          <div class="music-time"><button type="button" class="btn g" data-act="music-nudge" data-step="-1">◀ 1초</button><b data-music-range>${musicRange(d)}</b><button type="button" class="btn g" data-act="music-nudge" data-step="1">1초 ▶</button></div>
          <button type="button" class="btn g" data-act="music-play">▶ ${MUSIC_SECONDS}초 들어보기</button>
          <button type="button" class="btn gold" data-act="music-send" ${dis()}>${ui.busy ? "보내는 중…" : "이 구간으로 보내기"}</button>
          <button type="button" class="link" data-act="music-drop">취소</button>
        </div>` : ""}
      <label class="btn g zzal-pick">🎵 노래 파일 고르기<input type="file" accept="audio/*,.mp3,.m4a" data-music-file ${dis()} /></label>
      <div class="hint">노래 전체를 골라도 돼요. 노란 칸을 옮기며 들어보고, 마음에 드는 ${MUSIC_SECONDS}초만 잘라서 보내요. 저작권이 있는 노래는 유튜브 방송에서 소리가 막힐 수 있어요.</div>
    </div>`;
  }
  function viewZzal() {
    const member = ui.family.find(item => item.no === ui.zzalNo);
    if (!member) return `${header("방송 짤")}<button type="button" class="btn g" data-go="family">‹ 내 가족</button>`;
    const z = ui.zzal;
    const thumbs = (list, drop = false) => `<div class="zzal-thumbs">${list.map((src, index) => `<div class="zzal-thumb"><img src="${esc(src)}" alt="" />${drop ? `<button type="button" class="zzal-x" data-zzal-drop="${index}" aria-label="빼기">✕</button>` : ""}<span>${index + 1}</span></div>`).join("")}</div>`;
    const req = z?.request;
    const status = !req ? "" : req.status === "pending"
      ? `<div class="card zzal-status wait"><b>⏳ 승인 기다리는 중</b><div class="muted">관리자가 확인하면 방송에 나와요.</div>${Array.isArray(req.images) ? thumbs(req.images) : ""}<button type="button" class="btn g" data-act="zzal-cancel" ${dis()}>요청 취소</button></div>`
      : req.status === "approved" ? `<div class="card zzal-status ok"><b>✅ 승인됐어요</b><div class="muted">이제 이 선수가 경기에 나오면 방송에 짤이 나와요.</div></div>`
      : req.status === "rejected" ? `<div class="card zzal-status no"><b>❌ 승인되지 않았어요</b><div class="muted">${esc(req.note || "다른 짤로 다시 보내 주세요.")}</div></div>` : "";
    const pending = req?.status === "pending";
    return `${header("방송 짤")}
      <button type="button" class="link" data-go="family">‹ 내 가족</button>
      <div class="card"><div class="zzal-who"><div class="no">${member.no}</div><div class="nm"><b>${esc(member.nickname)}</b><span>이 선수가 경기에 나오면 유튜브 방송 화면 가운데에 짤이 나와요.</span></div></div></div>
      ${notes()}
      ${!z ? `<div class="loading">불러오는 중…</div>` : `
      <div class="card"><b>📺 지금 방송에 나오는 짤</b>${z.live.length ? thumbs(z.live) : `<div class="muted" style="margin-top:6px">아직 없어요.</div>`}</div>
      ${status}
      <div class="card dash"><b>${pending ? "새 짤로 바꿔 보내기" : "+ 새 짤 보내기"}</b>
        <div class="muted" style="margin-top:4px">사진이나 GIF를 ${ZZAL_MAX}장까지 골라요. 고른 순서대로 나와요. 보내면 관리자가 확인한 뒤에 방송에 나와요.</div>
        ${ui.zzalPick.length ? thumbs(ui.zzalPick, true) : ""}
        <label class="btn g zzal-pick">📷 사진 · GIF 고르기<input type="file" accept="image/*" multiple data-zzal-file ${dis()} /></label>
        <button type="button" class="btn gold" data-act="zzal-send" ${ui.zzalPick.length && !ui.busy ? "" : "disabled"}>${ui.busy ? "보내는 중…" : "관리자에게 승인 요청 보내기"}</button>
        <div class="hint">사진은 자동으로 줄여서 보내요. 큰 GIF도 작게 줄여서 보내요. 조금 걸릴 수 있어요. 다른 사람이 불쾌할 수 있는 짤은 승인되지 않아요.</div>
      </div>
      ${viewMusic(z)}`}`;
  }

  function render() {
    const views = { signup: viewSignup, login: viewLogin, reset: viewReset, done: viewDone, family: viewFamily, checkin: viewCheckin, stats: viewStats, live: viewLive, season: viewSeason, zzal: viewZzal };
    const view = views[ui.view];
    root.innerHTML = (view ? view() : `<div class="loading">불러오는 중…</div>`) + `<div class="foot">MINI4WD TOURNAMENT · 선수 회원</div>` + (ui.qrNo && ui.view === "family" ? qrOverlay() : "") + (ui.shareQr ? shareQrOverlay() : "");
    syncLivePolling();
  }

  root.addEventListener("click", event => {
    const wave = event.target.closest("[data-music-wave]");
    if (wave && music.draft) {
      const rect = wave.getBoundingClientRect();
      // The tap point becomes the middle of the 5-second window.
      return setMusicStart((event.clientX - rect.left) / Math.max(1, rect.width) * music.draft.buffer.duration - MUSIC_SECONDS / 2, true);
    }
    const garage = event.target.closest("[data-garage]");
    if (garage) return openGarage(Number(garage.dataset.garage), garage);
    const target = event.target.closest("[data-go],[data-act],[data-cancel],[data-team],[data-qr],[data-close-qr],[data-nick],[data-stats],[data-menu],[data-class],[data-seasonclass],[data-relation],[data-zzal],[data-zzal-drop],[data-month],[data-lround]");
    if (!target || ui.busy) return;
    if (target.dataset.go) {
      const view = target.dataset.go;
      if ((view === "family" || view === "checkin") && !auth.currentUser) return go("login");
      return go(view === "family" && ui.checkin && ui.view === "done" ? "checkin" : view);
    }
    if (target.dataset.act === "logout") return logout();
    if (target.dataset.act === "share") return shareLink();
    if (target.dataset.act === "shareqr") return showShareQr();
    if (target.dataset.act === "closeshare") { ui.shareQr = false; return render(); }
    if (target.dataset.stats) return openStats(Number(target.dataset.stats));
    if (target.dataset.lround != null) {
      ui.liveRound[target.dataset.lid || ""] = Number(target.dataset.lround);
      render();
      const rec = root.querySelector(`.rec-v437 [data-lid="${CSS.escape(target.dataset.lid || "")}"]`)?.closest(".rec-v437");
      if (rec && target.classList.contains("step-v436")) rec.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (target.dataset.menu) {
      if (!auth.currentUser) return go("login");
      if (target.dataset.menu === "stats") return openStats(0);
      if (target.dataset.menu === "season") return openSeason();
      return go(target.dataset.menu);
    }
    if (target.dataset.act === "reload-records") return loadRecords(true, ui.recordsAll);
    if (target.dataset.act === "stats-more") { ui.statsMore = true; return render(); }
    if (target.dataset.act === "season-more") { ui.seasonMore = true; return render(); }
    if (target.dataset.act === "results-more") { ui.resultsMore = { ...ui.resultsMore, [target.dataset.month || ""]: true }; return render(); }
    if (target.classList.contains("res-month-v427")) { ui.resultsOpen = { ...ui.resultsOpen, [target.dataset.month || ""]: target.getAttribute("aria-expanded") !== "true" }; return render(); }
    if (target.dataset.seasonclass !== undefined) { ui.seasonClass = target.dataset.seasonclass; return openSeason(); }
    if (target.dataset.class !== undefined) { ui.seasonClass = target.dataset.class; ui.seasonMore = false; ui.resultsMore = {}; ui.resultsOpen = {}; return render(); }
    if (target.dataset.act === "older-records") return loadRecords(true, true);
    if (target.dataset.act === "install") { if (window.mtmInstallV342) window.mtmInstallV342.prompt().then(outcome => { if (outcome === "accepted") ui.installed = true; render(); }); return; }
    if (target.dataset.cancel) return cancelCheckin(Number(target.dataset.cancel));
    if (target.dataset.team) return changeTeam(Number(target.dataset.team));
    if (target.dataset.relation) return changeRelation(Number(target.dataset.relation));
    if (target.dataset.zzal) return openZzal(Number(target.dataset.zzal));
    if (target.dataset.zzalDrop !== undefined) { ui.zzalPick.splice(Number(target.dataset.zzalDrop), 1); return render(); }
    if (target.dataset.act === "zzal-send") return sendZzal();
    if (target.dataset.act === "zzal-cancel") return cancelZzal();
    if (target.dataset.act === "music-nudge") return music.draft && setMusicStart(music.draft.start + Number(target.dataset.step || 0), true);
    if (target.dataset.act === "music-play") return music.src ? stopMusic() : playDraft();
    if (target.dataset.act === "music-send") return sendMusic();
    if (target.dataset.act === "music-drop") { stopMusic(); music.draft = null; return render(); }
    if (target.dataset.act === "music-req-play") return playClip(ui.zzal?.musicReq?.data);
    if (target.dataset.act === "music-live-play") return playClip(ui.zzal?.music?.src);
    if (target.dataset.act === "music-req-cancel") return cancelMusicRequest();
    if (target.dataset.qr) return showMemberQr(Number(target.dataset.qr), getTodayNick(Number(target.dataset.qr)));
    if (target.dataset.nick) return changeTodayNick(Number(target.dataset.nick));
    if (target.dataset.closeQr !== undefined) { ui.qrNo = 0; return render(); }
  });

  // v357: keep the "진행 순서 전체" box open across the 20-second refresh.
  root.addEventListener("toggle", event => { if (event.target.classList?.contains("ord-box")) ui.orderOpen = event.target.open; }, true);

  window.addEventListener("mtm-install-change", () => { if (["done", "signup", "login", "family"].includes(ui.view)) render(); });

  root.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.target;
    const handlers = { signup, login, reset: resetPin, child: addChild, checkin: doCheckin, qrnick: form => { const member = ui.family.find(item => item.no === ui.qrNo); const nick = cleanName(form.nick.value, 20); setTodayNick(ui.qrNo, member && nick === member.nickname ? "" : nick); showMemberQr(ui.qrNo, nick); } };
    const handler = handlers[form.dataset.form];
    if (handler) handler(form);
  });

  root.addEventListener("change", event => {
    if (event.target.matches?.("[data-zzal-file]")) pickZzalFiles(event.target);
    if (event.target.matches?.("[data-music-file]")) pickMusicFile(event.target);
  });

  root.addEventListener("input", event => {
    if (event.target.matches?.("[data-music-start]")) return setMusicStart(event.target.value);
    if (event.target.classList.contains("pin") || event.target.name === "no") {
      event.target.value = event.target.value.replace(/\D/g, "").slice(0, event.target.classList.contains("pin") ? 4 : 7);
    }
  });

  window.addEventListener("hashchange", () => {
    const next = readCheckinParams();
    if (!next) return;
    ui.checkin = next;
    if (!auth.currentUser) return go("login");
    loadCheckedIn().catch(() => null).then(() => go("checkin"));
  });

  try {
    if (/KAKAOTALK/i.test(navigator.userAgent || "") && sessionStorage.getItem("mtmJoinExternalV394") !== "1") {
      sessionStorage.setItem("mtmJoinExternalV394", "1");
      location.href = chromeUrl();
    }
  } catch (error) { /* stay in the in-app browser; the share card still shows the button */ }
  render();
  let first = true;
  auth.onAuthStateChanged(async user => {
    if (!first) return;
    first = false;
    if (user) {
      try { await loadFamily(); } catch (error) { console.warn("family load failed", error); }
      if (ui.family.length) return go(ui.checkin ? "checkin" : "family");
    }
    go(ui.checkin ? "login" : "signup");
  });
})();
