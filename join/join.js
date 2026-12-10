/* MINI4WD player sign-up site (v331).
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
    view: "loading",      // loading | signup | login | reset | done | family | checkin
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
    qrNick: ""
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
    const account = (await db.ref(`memberAccounts/${uid}`).get()).val() || {};
    ui.primaryNo = Number(account.primaryNo) || 0;
    const nos = Object.keys(account.nos || {}).map(Number).filter(Boolean).sort((a, b) => a - b);
    const rows = await Promise.all(nos.map(async no => {
      const [m, p] = await Promise.all([
        db.ref(`members/${no}`).get().then(s => s.val()).catch(() => null),
        db.ref(`memberPrivate/${no}`).get().then(s => s.val()).catch(() => null)
      ]);
      if (!m || m.ownerUid !== uid) return null;
      return { no, nickname: m.nickname || "", team: m.team || "", realName: p?.realName || "", parentNo: m.parentNo || "" };
    }));
    ui.family = rows.filter(Boolean).sort((a, b) => (a.no === ui.primaryNo ? -1 : b.no === ui.primaryNo ? 1 : a.no - b.no));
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
    const team = cleanName(form.team.value, 20);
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
      await db.ref(`memberAccounts/${uid}`).set({ primaryNo: no, nos: { [no]: true } });
      ui.newNo = no;
      await loadFamily();
      go("done");
    });
  }

  async function login(form) {
    const no = Number(String(form.no.value || "").replace(/\D/g, ""));
    const pin = String(form.pin.value || "").trim();
    const wait = lockedFor();
    if (wait) return fail(`여러 번 틀려서 ${wait}분 동안 막혔어요.`);
    if (!no) return fail("회원번호를 써 주세요.");
    if (!/^\d{4}$/.test(pin)) return fail("비밀번호 숫자 4자리를 써 주세요.");
    await busy(async () => {
      const login = (await db.ref(`memberLogin/${no}`).get()).val();
      if (!login?.email) {
        noteFail();
        return fail("회원번호나 비밀번호가 맞지 않아요.");
      }
      try {
        await auth.signInWithEmailAndPassword(login.email, pinPassword(pin));
      } catch (error) {
        const code = String(error?.code || "");
        if (code.includes("too-many-requests")) return fail(friendlyError(error));
        if (code.includes("network")) return fail(friendlyError(error));
        const locked = noteFail();
        return fail(locked ? "5번 틀려서 5분 동안 막혔어요. 자녀 번호가 아니라 보호자 번호로 로그인하세요." : "회원번호나 비밀번호가 맞지 않아요. 자녀는 보호자 번호로 로그인해요.");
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
    const team = cleanName(form.team.value, 20);
    if (!realName) return fail("자녀 본명을 써 주세요.");
    if (!nickname) return fail("자녀 닉네임을 써 주세요.");
    if (!ui.primaryNo) return fail("보호자 정보를 못 찾았어요. 다시 로그인해 주세요.");
    if (ui.family.length >= 10) return fail("한 계정에 10명까지 넣을 수 있어요.");
    await busy(async () => {
      const uid = auth.currentUser.uid;
      const no = await claimMemberNo({ nickname, ownerUid: uid, parentNo: String(ui.primaryNo), ...(team ? { team } : {}) });
      await db.ref(`memberPrivate/${no}`).set({ realName });
      await db.ref(`members/${ui.primaryNo}/children/${no}`).set(true);
      await db.ref(`memberAccounts/${uid}/nos/${no}`).set(true);
      await loadFamily();
      ui.message = `${nickname} 추가 완료 · 회원번호 ${no}`;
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
          await db.ref(`checkins/${ui.checkin.venueId}/${date}/${no}`).set({ ownerUid: uid, nickname, k: ui.checkin.key, at: TS });
          ui.checkedIn[no] = { nickname };
          done.push(no);
        } catch (error) {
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
  }

  async function changeTeam(no) {
    const member = ui.family.find(item => item.no === no);
    if (!member) return;
    const answer = window.prompt(`${member.nickname} 팀명 (팀이 없으면 비워 두세요)`, member.team || "");
    if (answer === null) return;
    const team = cleanName(answer, 20);
    await busy(async () => {
      await db.ref(`members/${no}/team`).set(team || null);
      member.team = team;
      ui.message = team ? `${member.nickname} 팀명: ${team}` : `${member.nickname} 팀명을 지웠어요.`;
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
    go("login");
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
        <label for="team">팀명</label><input class="in" id="team" name="team" maxlength="20" autocomplete="off" placeholder="팀이 없으면 비워 두세요" />
        <div class="hint">같은 팀끼리는 되도록 같은 조에 안 붙게 대진을 짜요.</div>
        ${pinInput("pin", "비밀번호 (숫자 4자리)", "new-password")}
        ${pinInput("pin2", "비밀번호 확인", "new-password")}
        ${notes()}
        <button class="btn" type="submit" ${dis()}>${ui.busy ? "가입하는 중…" : "가입하고 회원번호 받기"}</button>
        <div class="hint c" style="margin-top:12px">자녀는 보호자가 가입한 뒤 "자녀 추가"로 넣어요.</div>
      </form>`;
  }

  function viewLogin() {
    return `${header("선수 로그인")}${venueBox()}${tabs()}
      <form data-form="login" novalidate>
        <label for="no">회원번호</label><input class="in" id="no" name="no" inputmode="numeric" pattern="[0-9]*" maxlength="7" autocomplete="username" placeholder="예: 1024" required />
        <div class="hint">자녀는 보호자 회원번호로 로그인해요.</div>
        ${pinInput("pin", "비밀번호 (숫자 4자리)", "current-password")}
        ${notes()}
        <button class="btn" type="submit" ${dis()}>${ui.busy ? "확인하는 중…" : "로그인"}</button>
      </form>
      <div class="c"><button type="button" class="link" data-go="reset">비밀번호를 잊었어요</button></div>`;
  }

  function viewReset() {
    return `${header("비밀번호 새로 만들기")}
      <div class="card muted">경기장 관리자에게 회원번호를 말하면 <b>8자리 코드</b>를 줘요. 코드는 하루 동안 쓸 수 있어요. 자녀 번호도 같이 옮겨져요.</div>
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
      <div class="muted" style="margin-top:14px">로그인할 때 <b style="color:#eee9df">회원번호 + 비밀번호 4자리</b>를 써요.<br>대회 때 <b style="color:#eee9df">#${esc(ui.newNo)}</b>로 불러요. 꼭 기억해 두세요.</div></div>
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

  function familyRows(withCheck) {
    return ui.family.map(member => {
      const role = member.no === ui.primaryNo ? "보호자" : "자녀";
      const checked = ui.checkedIn[member.no];
      const right = withCheck
        ? (checked ? `<span class="tag ok">참석 ✓</span><button type="button" class="small-btn" data-cancel="${member.no}" ${dis()}>취소</button>` : "")
        : "";
      const box = withCheck && !checked ? `<input type="checkbox" name="who" value="${member.no}" aria-label="${esc(member.nickname)} 참석" />` : "";
      const tag = withCheck && !checked ? "label" : "div";
      const teamText = member.team ? ` · ${esc(member.team)}팀` : "";
      const edit = withCheck ? "" : `<div class="mem-btns"><button type="button" class="small-btn" data-qr="${member.no}">내 QR</button><button type="button" class="small-btn" data-nick="${member.no}">오늘 닉네임</button><button type="button" class="small-btn" data-team="${member.no}" ${dis()}>팀 ${member.team ? "바꾸기" : "넣기"}</button></div>`;
      const shownToday = checked ? checked.nickname : (withCheck ? "" : getTodayNick(member.no));
      const todayName = shownToday && shownToday !== member.nickname ? ` → 오늘 <b class="today">${esc(shownToday)}</b>` : "";
      const row = `<${tag} class="mem ${box ? "pick" : ""}">${box}<div class="no">${member.no}</div><div class="nm"><b>${esc(member.nickname)}</b><span>${esc(member.realName)} · ${role}${teamText}${todayName}</span></div>${right}${edit}</${tag}>`;
      const nick = withCheck && !checked ? `<input class="in today-nick" name="nick-${member.no}" maxlength="20" autocomplete="off" value="${esc(getTodayNick(member.no))}" placeholder="오늘 닉네임 (그대로면 비워 두세요)" aria-label="${esc(member.nickname)} 오늘 닉네임" />` : "";
      return row + nick;
    }).join("");
  }

  function addChildCard() {
    return `<form class="card dash" data-form="child" novalidate><b>+ 자녀 추가</b>
      <label for="childReal">자녀 본명</label><input class="in" id="childReal" name="realName" maxlength="30" placeholder="예: 김하준" />
      <label for="childNick">자녀 닉네임</label><input class="in" id="childNick" name="nickname" maxlength="20" placeholder="예: 하준" />
      <label for="childTeam">자녀 팀명</label><input class="in" id="childTeam" name="team" maxlength="20" value="${esc(ui.family.find(item => item.no === ui.primaryNo)?.team || "")}" placeholder="팀이 없으면 비워 두세요" />
      <button class="btn" type="submit" style="margin-top:14px;padding:12px" ${dis()}>추가하고 회원번호 받기</button>
      <div class="hint">자녀는 보호자 비밀번호로 같이 관리해요. 회원번호는 따로 나와요.</div></form>`;
  }

  function viewFamily() {
    return `${header("내 가족", `<button type="button" class="small-btn" data-act="logout">로그아웃</button>`)}
      ${ui.checkin ? `<button type="button" class="btn gold" data-go="checkin" style="margin:0 0 6px">${esc(ui.checkin.venueName)} 오늘 참석하기</button>` : ""}
      ${notes()}
      <div class="card">${familyRows(false) || `<div class="muted">회원 정보를 못 불러왔어요. 다시 로그인해 주세요.</div>`}</div>
      ${addChildCard()}
      ${ui.checkin ? "" : `<div class="card muted">경기장에 가면 붙어 있는 <b>참석 QR</b>을 찍어서 참석을 눌러요. 참석한 사람만 그날 경기에 나갈 수 있어요.</div>`}`;
  }

  function viewCheckin() {
    const open = ui.family.filter(member => !ui.checkedIn[member.no]).length;
    return `${header("오늘 참석", `<button type="button" class="small-btn" data-go="family">내 가족</button>`)}${venueBox()}
      <form data-form="checkin" novalidate>
        <label>오늘 경기 나갈 사람</label>
        <div class="card">${familyRows(true)}</div>
        ${notes()}
        ${open ? `<button class="btn gold" type="submit" ${dis()}>${ui.busy ? "참석 중…" : "고른 사람 참석하기"}</button>` : `<div class="ok-msg">모두 참석했어요. 오늘 대회 참가자에 자동으로 들어가요.</div>`}
      </form>
      <div class="hint c" style="margin-top:12px">참석한 사람만 오늘 대회 참가자로 넣을 수 있어요.</div>`;
  }

  function render() {
    const views = { signup: viewSignup, login: viewLogin, reset: viewReset, done: viewDone, family: viewFamily, checkin: viewCheckin };
    const view = views[ui.view];
    root.innerHTML = (view ? view() : `<div class="loading">불러오는 중…</div>`) + `<div class="foot">MINI4WD TOURNAMENT · 선수 회원</div>` + (ui.qrNo && ui.view === "family" ? qrOverlay() : "");
  }

  root.addEventListener("click", event => {
    const target = event.target.closest("[data-go],[data-act],[data-cancel],[data-team],[data-qr],[data-close-qr],[data-nick]");
    if (!target || ui.busy) return;
    if (target.dataset.go) {
      const view = target.dataset.go;
      if ((view === "family" || view === "checkin") && !auth.currentUser) return go("login");
      return go(view === "family" && ui.checkin && ui.view === "done" ? "checkin" : view);
    }
    if (target.dataset.act === "logout") return logout();
    if (target.dataset.act === "install") { if (window.mtmInstallV342) window.mtmInstallV342.prompt().then(outcome => { if (outcome === "accepted") ui.installed = true; render(); }); return; }
    if (target.dataset.cancel) return cancelCheckin(Number(target.dataset.cancel));
    if (target.dataset.team) return changeTeam(Number(target.dataset.team));
    if (target.dataset.qr) return showMemberQr(Number(target.dataset.qr), getTodayNick(Number(target.dataset.qr)));
    if (target.dataset.nick) return changeTodayNick(Number(target.dataset.nick));
    if (target.dataset.closeQr !== undefined) { ui.qrNo = 0; return render(); }
  });

  window.addEventListener("mtm-install-change", () => { if (ui.view === "done") render(); });

  root.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.target;
    const handlers = { signup, login, reset: resetPin, child: addChild, checkin: doCheckin, qrnick: form => { const member = ui.family.find(item => item.no === ui.qrNo); const nick = cleanName(form.nick.value, 20); setTodayNick(ui.qrNo, member && nick === member.nickname ? "" : nick); showMemberQr(ui.qrNo, nick); } };
    const handler = handlers[form.dataset.form];
    if (handler) handler(form);
  });

  root.addEventListener("input", event => {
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
