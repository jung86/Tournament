/* v438: 종목별 승률 — 공개 대회 기록(publicHistory)의 조 경기 결과를 야구 기록처럼 센다.
   메인 사이트(방송 화면)와 회원 사이트가 같은 계산을 쓰도록 둘 다 이 파일을 읽는다. 아무것도 쓰지 않는다.

   한 조 경기(heat) = 승 또는 패 하나:
   - 진출 · 최종결승진출 · 결승진출 · 최종우승 · 순위결정 1위 = 승
   - 탈락 · 준우승 · 3위 · 결승참가 · 순위결정 2위 이하 = 패
   - 포인트전 한 조 = 그 조에서 점수가 가장 높으면(1착, 공동 1착 포함) 승, 아니면 패
   빈 레인과 알 수 없는 결과는 세지 않는다. */
(function (root) {
  "use strict";

  const WIN = new Set(["진출", "최종결승진출", "결승진출", "최종우승", "순위결정 1위"]);
  const LOSS = new Set(["탈락", "준우승", "3위", "결승참가"]);
  const FINAL_RESULTS = new Set(["최종우승", "준우승", "3위", "결승참가", "최종결승진출", "결승진출"]);

  function list(value) {
    if (Array.isArray(value)) return value.filter(item => item != null);
    return value && typeof value === "object" ? Object.values(value).filter(item => item != null) : [];
  }
  function laneOf(row) {
    const n = parseInt(String(row?.레인 || ""), 10);
    return Number.isInteger(n) && n > 0 && n <= 8 ? n : 0;
  }
  function emptyStat() {
    return { g: 0, w: 0, l: 0, seq: [], lanes: {}, events: 0, champ: 0, podium: 0, finals: 0, ptHeats: 0, ptFirst: 0, ptSum: 0 };
  }

  // One record -> one line per player per heat: { key, row, win, lane, points, score }.
  function outcomes(record, keyOf) {
    const rows = list(record?.rows);
    const out = [];
    const pointGroups = new Map();
    rows.forEach(row => {
      const result = String(row?.결과 || "").trim();
      if (!result || result === "빈 레인" || String(row?.선수명 || "").trim() === "빈 레인") return;
      const key = keyOf(row, record);
      if (!key) return;
      if (result === "포인트") {
        const score = Number(row.점수);
        if (row.점수 === "" || row.점수 == null || !Number.isFinite(score)) return;
        const id = `${row.차수 || ""}|${row.단계 || ""}|${row.조 || ""}`;
        const item = { key, row, win: false, lane: laneOf(row), points: true, score };
        if (!pointGroups.has(id)) pointGroups.set(id, []);
        pointGroups.get(id).push(item);
        out.push(item);
        return;
      }
      let win = null;
      if (WIN.has(result)) win = true;
      else if (LOSS.has(result)) win = false;
      else {
        const m = /^순위결정\s*(\d+)위$/.exec(result);
        if (m) win = Number(m[1]) === 1;
      }
      if (win == null) return;
      out.push({ key, row, win, lane: laneOf(row), points: false, score: null });
    });
    pointGroups.forEach(items => {
      const top = Math.max(...items.map(item => item.score));
      // A heat where nobody scored (all 0) has no winner.
      items.forEach(item => { item.win = top > 0 && item.score === top; });
    });
    return out;
  }

  function tierOf(rows) {
    let tier = 0; // 0 참가, 1 결승, 2 3위, 3 준우승, 4 우승
    rows.forEach(row => {
      const r = String(row?.결과 || "");
      const t = r === "최종우승" ? 4 : r === "준우승" ? 3 : r === "3위" ? 2 : FINAL_RESULTS.has(r) ? 1 : 0;
      if (t > tier) tier = t;
    });
    return tier;
  }

  /* build(records, { keyOf(row, record), classOf(record), timeOf(record) })
     -> Map key -> { all: stat, classes: { 종목: stat } } */
  function build(records, opts) {
    const keyOf = opts.keyOf;
    const classOf = opts.classOf || (record => String(record?.raceClass || "").trim() || "오픈");
    const timeOf = opts.timeOf || (record => Date.parse(record?.endedAtISO || record?.createdAt || "") || 0);
    const map = new Map();
    const sorted = list(records).slice().sort((a, b) => timeOf(a) - timeOf(b));
    sorted.forEach(record => {
      const cls = classOf(record);
      const lines = outcomes(record, keyOf);
      if (!lines.length) return;
      const byKey = new Map();
      lines.forEach(line => {
        let entry = map.get(line.key);
        if (!entry) { entry = { all: emptyStat(), classes: {} }; map.set(line.key, entry); }
        const targets = [entry.all, entry.classes[cls] || (entry.classes[cls] = emptyStat())];
        targets.forEach(stat => {
          stat.g += 1;
          if (line.win) stat.w += 1; else stat.l += 1;
          stat.seq.push(line.win ? 1 : 0);
          if (line.lane) {
            const lane = stat.lanes[line.lane] || (stat.lanes[line.lane] = { g: 0, w: 0 });
            lane.g += 1;
            if (line.win) lane.w += 1;
          }
          if (line.points) {
            stat.ptHeats += 1;
            stat.ptSum += line.score;
            if (line.win) stat.ptFirst += 1;
          }
        });
        if (!byKey.has(line.key)) byKey.set(line.key, []);
        byKey.get(line.key).push(line.row);
      });
      byKey.forEach((rows, key) => {
        const entry = map.get(key);
        const tier = tierOf(rows);
        [entry.all, entry.classes[cls]].forEach(stat => {
          stat.events += 1;
          if (tier >= 1) stat.finals += 1;
          if (tier >= 2) stat.podium += 1;
          if (tier === 4) stat.champ += 1;
        });
      });
    });
    return map;
  }

  // Baseball style: .667, 1.000, .000
  function pct(w, g) {
    if (!g) return "-";
    const text = (w / g).toFixed(3);
    return text.startsWith("0") ? text.slice(1) : text;
  }
  function streak(stat) {
    const seq = stat?.seq || [];
    if (!seq.length) return { n: 0, win: false, text: "" };
    const last = seq[seq.length - 1];
    let n = 0;
    for (let i = seq.length - 1; i >= 0 && seq[i] === last; i--) n += 1;
    return { n, win: last === 1, text: n >= 2 ? `${n}${last ? "연승" : "연패"}` : "" };
  }
  function lastN(stat, n = 10) {
    const seq = (stat?.seq || []).slice(-n);
    const w = seq.filter(Boolean).length;
    return { g: seq.length, w, l: seq.length - w, seq };
  }
  function summary(stat) {
    if (!stat || !stat.g) return null;
    const lanes = Object.keys(stat.lanes).map(Number).sort((a, b) => a - b).map(lane => ({ lane, g: stat.lanes[lane].g, w: stat.lanes[lane].w, pct: pct(stat.lanes[lane].w, stat.lanes[lane].g) }));
    return {
      g: stat.g, w: stat.w, l: stat.l, pct: pct(stat.w, stat.g), rate: stat.w / stat.g,
      streak: streak(stat), last10: lastN(stat, 10), lanes,
      events: stat.events, champ: stat.champ, podium: stat.podium, finals: stat.finals,
      finalRate: stat.events ? Math.round((stat.finals / stat.events) * 100) : 0,
      ptHeats: stat.ptHeats, ptFirst: stat.ptFirst, ptAvg: stat.ptHeats ? Math.round((stat.ptSum / stat.ptHeats) * 10) / 10 : 0
    };
  }

  root.RaceStatsV438 = { outcomes, build, pct, streak, lastN, summary };
})(typeof window !== "undefined" ? window : globalThis);
