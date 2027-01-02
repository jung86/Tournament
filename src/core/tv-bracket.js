/* v456: TV2 (#view=tv-live&screen=2) — 지금 라운드의 대진표 전체를 한 화면에 그린다.
   render(payload, options)는 공개 LIVE 데이터만 읽고 1920x1080 SVG 문자열을 돌려준다.
   이 사이트는 단계마다 승자를 다시 추첨하므로, 아직 추첨하지 않은 단계는 점선과 "추첨 전"으로만 보여준다. */
(function () {
  "use strict";

  const W = 1920;
  const LEFT = 40;
  const RIGHT = W - 40;
  const BODY_TOP = 178;
  const BODY_BOTTOM = 916;
  const FONT = "'Titillium Web','Noto Sans KR','Pretendard','Malgun Gothic',Arial,sans-serif";
  const WON = "#f5f5f7";
  const LANE_COLORS = ["#64748b", "#ff3b3b", "#ffd400", "#2f8cff", "#26d07c", "#c86bff"];
  // 방송 화면의 기본 레이싱 스킨(빨강·검정). 다른 스킨은 app.js의 overlayThemesV430() 값을 그대로 받는다.
  const BASE_SKIN = { icon: "🏁", h: ["#e10600", "#b30500"], ht: "#fff", card: "11,11,15", main: "30,30,38", sub: "#24242d", subt: "#e4e4ec", s: ["#f4f4f4", "#111"], tag: ["#ffcf4a", "#d69e12"], tagt: "#1b1300", line: "#ff3b30", acc: "#ffe3e0", now: "#e10600" };
  let T = BASE_SKIN;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const same = (a, b) => String(a ?? "") === String(b ?? "");
  const nameOf = player => String(player?.nickname || player?.name || "참가자").trim();
  const list = value => (Array.isArray(value) ? value : Object.values(value || {})).filter(Boolean);
  const racers = group => list(group?.slots).filter(player => !player.isEmptyLane);
  const r1 = value => Math.round(value * 10) / 10;

  // 상자 안 글자·선 색: 어두운 스킨은 흰색, 흰색 스킨(light)은 검정 계열.
  function fg(alpha = 1) {
    return T.light ? `rgba(14,17,24,${alpha})` : `rgba(255,255,255,${alpha})`;
  }

  // 글자색은 바탕 밝기에 맞춰 고른다(스킨마다 강조색 밝기가 달라서).
  function ink(hex) {
    const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, "$&$&") : hex;
    const [r, g, b] = [1, 3, 5].map(i => parseInt(full.slice(i, i + 2), 16));
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#141008" : "#fff";
  }

  // 레이싱 스킨의 기울어진 제목 막대.
  function plate(x, y, w, h, fill, extra = "") {
    const cut = Math.min(12, h * 0.34);
    return `<path d="M${r1(x + cut)} ${r1(y)}H${r1(x + w)}L${r1(x + w - cut)} ${r1(y + h)}H${r1(x)}z" fill="${fill}" ${extra}/>`;
  }

  // 멀리서도 레인을 색으로 알아보게, 레인 번호를 레인 색 칸에 넣는다.
  function laneChip(x, cy, size, lane) {
    if (!lane) return "";
    const fill = LANE_COLORS[lane] || LANE_COLORS[0];
    return `<rect x="${r1(x)}" y="${r1(cy - size / 2)}" width="${r1(size)}" height="${r1(size)}" rx="3" fill="${fill}"/>${text(x + size / 2, cy, lane, { size: size * 0.8, fill: ink(fill), anchor: "middle", weight: 900, italic: false })}`;
  }

  // Rough advance width: Hangul/emoji are about one em wide, Latin letters a bit over half.
  function textWidth(text, size) {
    return Array.from(String(text)).reduce((sum, ch) => sum + (/[\u0000-\u024f]/.test(ch) ? (/[A-Z@MW]/.test(ch) ? 0.7 : /[ .,'il1|:]/.test(ch) ? 0.33 : 0.58) : 0.98), 0) * size;
  }

  // Shrinks first, then cuts with "…" so a name can never run into its neighbour.
  function text(x, y, value, { size = 20, max = Infinity, min = size * 0.62, fill = fg(), weight = 800, anchor = "start", italic = weight >= 900, extra = "" } = {}) {
    let content = String(value ?? "");
    let fitted = size;
    const wide = textWidth(content, size);
    if (wide > max) fitted = Math.max(min, size * max / wide);
    if (textWidth(content, fitted) > max + 0.5) {
      const chars = Array.from(content);
      while (chars.length > 1 && textWidth(`${chars.join("")}…`, fitted) > max) chars.pop();
      content = `${chars.join("")}…`;
    }
    return `<text x="${r1(x)}" y="${r1(y + fitted * 0.35)}" font-size="${r1(fitted)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${italic ? ' font-style="italic"' : ""} ${extra}>${esc(content)}</text>`;
  }

  function nodeFrom(group, index, extra = {}) {
    const advanceIds = list(group.advanceIds);
    // order: 운영자가 정한 경기 순서. 조를 미루면 이름은 그대로고 이 순서만 바뀐다.
    return { order: index, label: String(group.name || `${index + 1}조`), players: racers(group).map((player, i) => ({ id: player.id, lane: Number(player.lane) || i + 1, name: nameOf(player), won: advanceIds.some(id => same(id, player.id)) })), decided: advanceIds.length > 0 || group.ggpResultConfirmed === true, ...extra };
  }

  /* 진행한 단계는 실제 조, 남은 단계는 예상 조 수(planGroups)로 열(column)을 만든다. */
  function buildColumns(payload, planGroups, treeNext = () => []) {
    const broadcast = payload?.broadcast || {};
    const rounds = list(payload?.qualifierRounds);
    if (broadcast.mode === "final" && payload.finalRace) {
      const race = payload.finalRace;
      const groups = list(race.groups).length ? list(race.groups) : [race.group].filter(Boolean);
      const isSemi = ["crowSemi", "ggpSemiFinal"].includes(race.type);
      const columns = [];
      const feeders = rounds.map(round => {
        const last = list(round.stages).at(-1);
        if (!last || last.type === "points" || list(last.groups).length !== 1) return null;
        const node = nodeFrom(list(last.groups)[0], 0, { label: String(round.title || "") });
        const through = [round.finalist, ...list(round.crowFinalists), ...list(round.ggpFinalists)].filter(Boolean);
        node.players.forEach(player => { player.won = through.some(item => same(item.id, player.id)); });
        node.decided = true;
        return node;
      }).filter(Boolean);
      if (feeders.length) columns.push({ name: "라운드 결승", nodes: feeders });
      const semis = isSemi ? groups : list(race.semiGroups);
      if (semis.length) columns.push({ name: "준결승", nodes: semis.map((group, i) => nodeFrom(group, i)), current: isSemi });
      if (isSemi) columns.push({ name: "최종 결승", nodes: [{ label: "결승", planned: true, seats: 0, players: [] }], planned: true });
      else columns.push({ name: "최종 결승", nodes: groups.map((group, i) => nodeFrom(group, i, { label: groups.length > 1 ? String(group.name || "") : "결승" })), current: true });
      const winners = isSemi ? [] : columns.at(-1).nodes.flatMap(node => node.players.filter(player => player.won));
      return { kind: "bracket", columns, title: race.name || "최종 결승", prize: "우승", winner: winners.map(player => player.name).join(" · ") };
    }

    const round = rounds[Number(broadcast.roundIndex) || 0];
    const stages = list(round?.stages);
    const stage = stages[Number(broadcast.stageIndex) || 0] || stages.at(-1);
    if (!round || !stage) return null;
    const title = [round.title, stage.name].filter(Boolean).join(" · ");
    if (stage.type === "points") return { kind: "points", round, stage, stageIndex: stages.indexOf(stage), title };

    const drawn = stages.filter(item => item.type !== "points" && list(item.groups).length);
    const columns = drawn.map(item => ({ name: item.name, nodes: list(item.groups).map((group, i) => nodeFrom(group, i)), current: item === stage }));
    const mode = payload.settings?.matchMode || "basic";
    const last = drawn.at(-1);
    // 패자부활·GGP·트리타기는 다음 조 수가 결과에 따라 달라져서 예상하지 않는다.
    if (!last.type && !["revival", "ggp"].includes(mode) && !round.finalist) {
      const plan = list(round.stagePlan);
      const counts = [];
      let count = columns.at(-1).nodes.length;
      while (count > 1 && counts.length < 6) {
        const next = Math.max(1, Math.min(count - 1, Number(planGroups(count)) || 1));
        counts.push({ entrants: count, groups: next });
        count = next;
      }
      const fallback = ["라운드 결승", "준결승", "준준결승", "본선"];
      counts.forEach((item, i) => {
        const fromEnd = counts.length - 1 - i;
        columns.push({
          name: plan.at(-1 - fromEnd) || fallback[fromEnd] || "다음 단계",
          planned: true,
          nodes: Array.from({ length: item.groups }, (_, g) => ({ label: `${g + 1}조`, planned: true, players: [], seats: Math.floor((g + 1) * item.entrants / item.groups) - Math.floor(g * item.entrants / item.groups) }))
        });
      });
    }
    // 트리타기는 남은 단계에 누가 기다리는지 이미 정해져 있다. 마지막 자리만 앞 단계 승자다.
    list(treeNext(last)).forEach(heat => {
      const players = list(heat.players).map(player => ({ id: player.id, lane: "", name: nameOf(player), won: false }));
      columns.push({ name: `트리타기 ${heat.label}`, planned: true, nodes: [{ label: "대기", players: [...players, { id: "", lane: "", name: "앞 단계 승자", won: false }], decided: false }] });
    });
    if (columns.length > 8) columns.splice(0, columns.length - 8);
    const crowned = [round.finalist, ...list(round.crowFinalists), ...list(round.ggpFinalists)].filter(Boolean);
    const winner = [...new Map(crowned.map(player => [String(player.id), nameOf(player)])).values()].join(" · ");
    const single = ["revival", "points5Tree"].includes(mode);
    return { kind: "bracket", columns, title, single, prize: single ? "우승" : `${round.title || "라운드"} 진출`, winner };
  }

  /* 선수 이름으로 실제 이동을 잇는다. 추첨 전 열은 자리만 순서대로 나눠 잇는다. */
  function linkColumns(columns) {
    let tree = true;
    columns.forEach(column => column.nodes.forEach(node => { node.next = []; }));
    for (let c = 0; c < columns.length - 1; c += 1) {
      const from = columns[c].nodes;
      const to = columns[c + 1].nodes;
      from.forEach((node, i) => {
        if (columns[c + 1].planned) {
          node.next = [to[Math.min(to.length - 1, Math.floor(i * to.length / from.length))]];
          return;
        }
        node.next = to.filter(target => target.players.some(player => node.players.some(mine => same(mine.id, player.id))));
        if (node.next.length > 1) tree = false;
      });
    }
    // 선이 엇갈리지 않게, 다음 조의 순서대로 앞 단계 조를 모은다(조 이름은 그대로).
    for (let c = columns.length - 2; c >= 0; c -= 1) {
      const order = new Map(columns[c + 1].nodes.map((node, i) => [node, i]));
      let previous = 0;
      const keyed = columns[c].nodes.map((node, i) => {
        if (node.next.length) previous = Math.min(...node.next.map(target => order.get(target)));
        return { node, i, key: previous };
      });
      columns[c].nodes = keyed.sort((a, b) => a.key - b.key || a.i - b.i).map(item => item.node);
    }
    return tree;
  }

  function splitSides(columns) {
    const center = columns.at(-1).nodes[0];
    const feeders = columns.at(-2).nodes;
    const leaves = (node, c) => c === 0 ? 1 : columns[c - 1].nodes.filter(child => child.next[0] === node).reduce((sum, child) => sum + leaves(child, c - 1), 0) || 1;
    const sizes = feeders.map(node => leaves(node, columns.length - 2));
    const total = sizes.reduce((a, b) => a + b, 0);
    let best = 1;
    let running = 0;
    let gap = Infinity;
    sizes.slice(0, -1).forEach((size, i) => {
      running += size;
      const diff = Math.abs(total - running * 2);
      if (diff < gap) { gap = diff; best = i + 1; }
    });
    const mark = (node, side, c) => {
      node.side = side;
      if (c > 0) columns[c - 1].nodes.filter(child => child.next[0] === node).forEach(child => mark(child, side, c - 1));
    };
    feeders.forEach((node, i) => mark(node, i < best ? "L" : "R", columns.length - 2));
    // 다음 단계에 아무도 못 올린 조도 화면에서 빠지면 안 된다.
    columns.slice(0, -1).forEach(column => {
      let side = "L";
      column.nodes.forEach(node => { if (node.side) side = node.side; else node.side = side; });
    });
    center.side = "C";
  }

  function placeColumn(nodes, c, top, bottom, previous) {
    if (!nodes.length) return;
    const span = (bottom - top) / nodes.length;
    nodes.forEach((node, i) => {
      const children = previous.filter(child => child.next.includes(node) && child.side === node.side);
      node.slot = span;
      node.cy = c > 0 && children.length ? children.reduce((sum, child) => sum + child.cy, 0) / children.length : top + span * (i + 0.5);
    });
    // 너무 붙은 상자는 아래로 밀고, 넘치면 위로 되민다.
    const need = Math.min(span, 132);
    for (let i = 1; i < nodes.length; i += 1) nodes[i].cy = Math.max(nodes[i].cy, nodes[i - 1].cy + need);
    for (let i = nodes.length - 1; i >= 0; i -= 1) nodes[i].cy = Math.min(nodes[i].cy, i === nodes.length - 1 ? bottom - need / 2 : nodes[i + 1].cy - need);
    nodes.forEach((node, i) => {
      node.slot = Math.min(i ? node.cy - nodes[i - 1].cy : Infinity, i < nodes.length - 1 ? nodes[i + 1].cy - node.cy : Infinity, bottom - top);
    });
  }

  function boxShape(x, y, w, h, now) {
    return `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="rgba(${T.card},.9)" stroke="${now ? T.now : fg(.16)}" stroke-width="${now ? 4 : 1.5}"${now ? ' filter="url(#tv2glow)"' : ""}/>`;
  }

  function drawNode(node, { now, final, stacked, count }) {
    const accent = final ? T.tag[0] : T.now;
    const { x, w, cy } = node;
    const tab = Math.min(w * 0.26, node.label.length > 4 ? 84 : 58);
    if (node.planned) {
      const h = Math.max(34, Math.min(60, node.slot - 8));
      node.h = h;
      return `<g data-tv2-node="planned"><rect x="${r1(x)}" y="${r1(cy - h / 2)}" width="${r1(w)}" height="${r1(h)}" fill="rgba(${T.card},.72)" stroke="${fg(.22)}" stroke-width="1.5" stroke-dasharray="7 6"/><rect x="${r1(x)}" y="${r1(cy - h / 2)}" width="5" height="${r1(h)}" fill="${final ? T.tag[0] : fg(.28)}"/>`
        + text(x + 15, cy, node.label, { size: Math.min(20, h * 0.5), max: w * 0.34, fill: final ? T.acc : T.subt, weight: 900 })
        + text(x + w - 12, cy, node.seats ? (w < 150 ? `${node.seats}명` : `${node.seats}명 · 추첨 전`) : "추첨 전", { size: Math.min(18, h * 0.46), max: w * 0.54, fill: fg(.7), weight: 700, anchor: "end" }) + "</g>";
    }
    const rowH = stacked ? Math.min(48, (node.slot - 10) / count) : Math.min(44, node.slot - 6);
    const h = stacked ? rowH * node.players.length + 4 : rowH;
    node.h = h;
    const top = cy - h / 2;
    const tabFill = now ? T.now : final ? T.tag[0] : T.sub;
    const parts = [`<g data-tv2-node="${now ? "now" : node.decided ? "done" : "ready"}">`, boxShape(x, top, w, h, now)];
    parts.push(`<rect x="${r1(x)}" y="${r1(top)}" width="${r1(tab)}" height="${r1(h)}" fill="${tabFill}"/><rect x="${r1(x)}" y="${r1(top)}" width="5" height="${r1(h)}" fill="${now || final ? "rgba(255,255,255,.75)" : T.line}"/>`);
    parts.push(text(x + 3 + tab / 2, cy, `${now ? "▶" : ""}${node.label}`, { size: 22, max: tab - 12, min: 10, fill: now || final ? ink(tabFill) : T.subt, anchor: "middle", weight: 900 }));
    const inner = x + tab;
    const innerW = w - tab;
    const chip = Math.min(30, rowH * (stacked ? 0.72 : 0.6));
    const lane = chip + 5;
    // 한 줄에 여러 이름이 들어가면 글자 크기를 맞추고, 긴 이름에 칸을 더 준다.
    const roomy = Math.min(40, rowH * 0.84);
    const [wonFill, wonInk] = T.light ? ["#141925", "#fff"] : [WON, "#101014"];
    const pad = lane + 14;
    const natural = node.players.reduce((sum, player) => sum + textWidth(player.name, roomy), 0);
    const size = stacked ? roomy : Math.max(14, Math.min(roomy, roomy * (innerW - pad * node.players.length) / (natural || 1)));
    const spare = (innerW - pad * node.players.length - natural * size / roomy) / (node.players.length || 1);
    let offset = 0;
    node.players.forEach((player, i) => {
      const cellW = stacked ? innerW : Math.max(pad + 20, pad + textWidth(player.name, size) + spare);
      const cx = stacked ? inner : inner + offset;
      offset += cellW;
      const py = stacked ? top + 2 + rowH * (i + 0.5) : cy;
      const lost = node.decided && !player.won;
      const fill = player.won ? (final ? ink(T.tag[0]) : wonInk) : lost ? fg(T.light ? 0.6 : 0.55) : fg();
      if (player.won) parts.push(`<rect x="${r1(cx + 2)}" y="${r1(py - rowH / 2 + 2)}" width="${r1(cellW - 4)}" height="${r1(rowH - 4)}" fill="${final ? T.tag[0] : wonFill}"/>`);
      else if (i) parts.push(stacked ? `<path d="M${r1(cx + 6)} ${r1(py - rowH / 2)}h${r1(cellW - 12)}" stroke="${fg(.1)}"/>` : `<path d="M${r1(cx)} ${r1(top + 6)}v${r1(h - 12)}" stroke="${fg(.14)}"/>`);
      parts.push(`<g${lost ? ' opacity=".5"' : ""}>${laneChip(cx + 6, py, chip, player.lane)}</g>`);
      parts.push(text(cx + 8 + lane, py, player.name, { size, min: Math.min(size, 17), max: cellW - lane - 12, fill, weight: 800 }));
    });
    return parts.join("") + "</g>";
  }

  function drawBracket(model) {
    const { columns } = model;
    const tree = linkColumns(columns);
    const hasCenter = columns.at(-1).nodes.length === 1;
    const twoSided = tree && hasCenter && columns.length >= 3 && columns[0].nodes.length > 5 && columns.at(-2).nodes.length > 1;
    const depth = columns.length - 1;
    const gap = columns.length > 6 ? 26 : 38;
    const sides = twoSided ? ["L", "R"] : ["L"];
    if (twoSided) splitSides(columns);
    else columns.forEach(column => column.nodes.forEach(node => { node.side = "L"; }));

    const lanes = twoSided ? 2 * depth + 1 : columns.length;
    const usable = RIGHT - LEFT - gap * (lanes - 1);
    const maxRows = Math.max(...sides.map(side => columns[0].nodes.filter(node => node.side === side).length));
    const tight = maxRows > 8;
    const weight = c => c === 0 ? (tight ? (twoSided ? 3.4 : 2.5) : 1.9) : columns[c].nodes[0]?.planned && c < depth ? (tight ? 0.58 : 0.6) : 1.2;
    const weights = columns.map((_, c) => weight(c) * (twoSided && c < depth ? 2 : 1));
    const unit = Math.min(usable / weights.reduce((a, b) => a + b, 0), 420);
    const total = unit * weights.reduce((a, b) => a + b, 0) + gap * (lanes - 1);
    const start = (W - total) / 2;
    const xs = { L: [], R: [] };
    let cursor = start;
    columns.forEach((_, c) => { xs.L[c] = cursor; cursor += unit * weight(c) + gap; });
    let mirror = W - start;
    for (let c = 0; c < depth; c += 1) { mirror -= unit * weight(c); xs.R[c] = mirror; mirror -= gap; }

    const waiting = (model.columns.find(column => column.current)?.nodes || []).filter(node => !node.decided && node.players.length)
      .sort((a, b) => a.order - b.order);
    const now = waiting[0];
    model.focus = waiting.slice(0, 2).map(node => ({ label: node.label, players: node.players }));
    const out = [];
    const heads = [];
    columns.forEach((column, c) => {
      const isLast = c === depth;
      (twoSided && !isLast ? sides : ["L"]).forEach(side => {
        const nodes = twoSided && isLast ? column.nodes : column.nodes.filter(node => node.side === side);
        const x = xs[side][c];
        const w = unit * weight(c);
        const previous = c ? columns[c - 1].nodes : [];
        if (twoSided && isLast) { nodes[0].cy = (BODY_TOP + BODY_BOTTOM) / 2 + 40; nodes[0].slot = 170; }
        else placeColumn(nodes, c, BODY_TOP, BODY_BOTTOM, previous.filter(node => node.side === side));
        nodes.forEach(node => { node.x = x; node.w = w; });
        const count = Math.max(1, ...nodes.map(node => node.players.length));
        const slot = Math.min(...nodes.map(node => node.slot));
        const stacked = slot >= count * 23 + 10;
        if (isLast && hasCenter && nodes[0].label === "1조") nodes[0].label = "결승";
        const fill = isLast && hasCenter ? T.tag[0] : column.current ? T.now : T.sub;
        heads.push(plate(x, 128, w, 38, fill, column.planned ? 'opacity=".78"' : "")
          + text(x + w / 2, 147, column.name, { size: 23, max: w - 30, fill: ink(fill), anchor: "middle", weight: 900 }));
        out.push(...nodes.map(node => drawNode(node, { now: node === now, final: isLast && hasCenter, stacked, count })));
      });
    });

    const lines = [];
    columns.slice(0, -1).forEach((column, c) => column.nodes.forEach(node => node.next.forEach(target => {
      const planned = columns[c + 1].planned;
      const right = node.side === "R";
      const x1 = right ? node.x : node.x + node.w;
      const x2 = right ? target.x + target.w : target.x;
      const mid = right ? x1 - gap / 2 : x1 + gap / 2;
      lines.push(`<path data-tv2-line="${planned ? "planned" : "real"}" d="M${r1(x1)} ${r1(node.cy)}H${r1(mid)}V${r1(target.cy)}H${r1(x2)}" fill="none" stroke="${planned ? fg(.26) : T.line}" stroke-width="${planned ? 2 : 4}"${planned ? ' stroke-dasharray="5 6"' : ""}/>`);
    })));

    if (hasCenter) {
      const node = columns.at(-1).nodes[0];
      const boxH = 92;
      const y = Math.max(BODY_TOP, node.cy - node.h / 2 - boxH - 22);
      out.push(`<g data-tv2-winner="${model.winner ? "1" : "0"}">${plate(node.x - 4, y, node.w + 8, 36, "url(#tv2tag)")}<rect x="${r1(node.x + 2)}" y="${r1(y + 36)}" width="${r1(node.w - 4)}" height="${boxH - 36}" fill="rgba(${T.card},.96)"/><rect x="${r1(node.x + 2)}" y="${r1(y + boxH - 6)}" width="${r1(node.w - 4)}" height="6" fill="url(#tv2stripe)"/>`
        + text(node.x + node.w / 2, y + 18, `🏆 ${model.prize}`, { size: 21, max: node.w - 24, fill: T.tagt === "#fff" ? "#fff" : ink(T.tag[0]), anchor: "middle", weight: 900 })
        + text(node.x + node.w / 2, y + 61, model.winner || "—", { size: 34, max: node.w - 18, fill: model.winner ? fg() : fg(.35), anchor: "middle", weight: 900 }) + "</g>");
    }
    return lines.join("") + heads.join("") + out.join("");
  }

  /* 포인트전은 탈락이 없어서 선으로 잇지 않고, 전체 조와 점수, 누적 순위를 같이 보여준다. */
  function drawPoints(model, totals) {
    const groups = list(model.stage.groups);
    const scoreOf = (group, player) => { const raw = group.points?.[player.id]; return raw === "" || raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw); };
    const complete = group => racers(group).every(player => scoreOf(group, player) != null);
    const nowIndex = groups.findIndex(group => !complete(group));
    model.focus = groups.map((group, i) => ({ group, i })).filter(item => !complete(item.group)).slice(0, 2)
      .map(({ group, i }) => ({ label: String(group.name || `${i + 1}조`), players: racers(group).map((player, p) => ({ lane: Number(player.lane) || p + 1, name: nameOf(player) })) }));
    const panelW = 470;
    const areaW = RIGHT - LEFT - panelW - 36;
    const cols = groups.length <= 4 ? 2 : groups.length <= 15 ? 3 : 4;
    const rows = Math.ceil(groups.length / cols);
    const gap = 16;
    const cellW = (areaW - gap * (cols - 1)) / cols;
    const cellH = Math.min(210, (BODY_BOTTOM - BODY_TOP - gap * (rows - 1)) / rows);
    const out = [plate(LEFT, 128, areaW, 38, T.now), text(LEFT + areaW / 2, 147, `${model.stage.name} · 전체 ${groups.length}개 조`, { size: 23, fill: ink(T.now), anchor: "middle", weight: 900 })];
    groups.forEach((group, i) => {
      const x = LEFT + (i % cols) * (cellW + gap);
      const y = BODY_TOP + Math.floor(i / cols) * (cellH + gap);
      const now = i === nowIndex;
      const done = complete(group);
      const players = racers(group);
      const rowH = cellH / Math.max(players.length, 1);
      const best = done ? Math.max(...players.map(player => scoreOf(group, player))) : null;
      out.push(`<g data-tv2-node="${now ? "now" : done ? "done" : "ready"}">${boxShape(x, y, cellW, cellH, now)}<rect x="${r1(x)}" y="${r1(y)}" width="60" height="${r1(cellH)}" fill="${now ? T.now : T.sub}"/><rect x="${r1(x)}" y="${r1(y)}" width="5" height="${r1(cellH)}" fill="${now ? "rgba(255,255,255,.75)" : T.line}"/>`);
      out.push(text(x + 33, y + cellH / 2, `${now ? "▶" : ""}${group.name || `${i + 1}조`}`, { size: 22, max: 50, min: 10, fill: now ? ink(T.now) : T.subt, anchor: "middle", weight: 900 }));
      players.forEach((player, p) => {
        const py = y + rowH * (p + 0.5);
        const score = scoreOf(group, player);
        const top = done && best > 0 && score === best;
        const size = Math.min(38, rowH * 0.8);
        if (p) out.push(`<path d="M${r1(x + 68)} ${r1(y + rowH * p)}h${r1(cellW - 76)}" stroke="${fg(.1)}"/>`);
        out.push(laneChip(x + 69, py, Math.min(30, rowH * 0.7), Number(player.lane) || p + 1));
        out.push(text(x + 108, py, nameOf(player), { size, max: cellW - 180, fill: done && !top ? fg(.68) : fg() }));
        out.push(text(x + cellW - 12, py, score == null ? "-" : `${score}P`, { size: size * 0.92, max: 56, fill: score == null ? fg(.35) : top ? (T.light ? T.now : T.tag[0]) : fg(.68), anchor: "end", weight: 900 }));
      });
      out.push("</g>");
    });
    const px = RIGHT - panelW;
    out.push(plate(px, 128, panelW, 38, T.tag[0]), text(px + panelW / 2, 147, "오늘의 포인트", { size: 23, fill: ink(T.tag[0]), anchor: "middle", weight: 900 }));
    const shown = totals.length > 16 ? totals.slice(0, 15) : totals;
    const rowH = Math.min(52, (BODY_BOTTOM - BODY_TOP) / (shown.length + (shown.length < totals.length ? 1 : 0) || 1));
    shown.forEach((player, i) => {
      const rank = totals.findIndex(item => item.total === player.total) + 1;
      const py = BODY_TOP + rowH * (i + 0.5);
      out.push(`<g data-tv2-rank="${rank}"><rect x="${px}" y="${r1(py - rowH / 2 + 2)}" width="${panelW}" height="${r1(rowH - 4)}" fill="rgba(${rank <= 3 ? T.main : T.card},.92)"/><rect x="${px}" y="${r1(py - rowH / 2 + 2)}" width="54" height="${r1(rowH - 4)}" fill="${rank <= 3 ? (T.light ? T.tag[0] : WON) : T.sub}"/>`
        + text(px + 26, py, rank, { size: rowH * 0.56, fill: rank <= 3 ? "#101014" : T.subt, anchor: "middle", weight: 900 })
        + text(px + 70, py, nameOf(player), { size: rowH * 0.6, max: panelW - 170 })
        + text(px + panelW - 16, py, `${player.total}P`, { size: rowH * 0.6, anchor: "end", weight: 900 }) + "</g>");
    });
    if (shown.length < totals.length) out.push(text(px + panelW / 2, BODY_TOP + rowH * (shown.length + 0.5), `외 ${totals.length - shown.length}명`, { size: rowH * 0.46, fill: fg(.7), anchor: "middle" }));
    return out.join("");
  }

  /* 맨 아래 큰 띠: 지금 경기할 조와 다음 조. 멀리서는 대진표보다 이 줄이 먼저 보여야 한다. */
  function drawFocus(model, right) {
    const top = 928;
    const h = 100;
    const cy = top + h / 2;
    const [now, next] = model.focus || [];
    if (!now) {
      const message = model.winner ? `🏆 ${model.prize}\u2003${model.winner}` : `${model.title} · 경기 끝`;
      return `<rect x="0" y="${top}" width="${right}" height="${h}" fill="${T.tag[0]}"/>${text(LEFT, cy, message, { size: 56, max: right - LEFT - 30, fill: ink(T.tag[0]), weight: 900 })}`;
    }
    const section = (heat, x, w, tag, tagW, fill, bg, size, color) => {
      const chip = size * 0.82;
      const pad = chip + 34;
      const natural = heat.players.reduce((sum, player) => sum + textWidth(player.name, size), 0) || 1;
      const room = w - tagW - 24 - pad * heat.players.length;
      const fitted = Math.min(size, size * room / natural);
      let cursor = x + tagW + 24;
      return `<g data-tv2-focus="${esc(heat.label)}"><rect x="${r1(x)}" y="${top}" width="${r1(w)}" height="${h}" fill="${bg}"/><path d="M${r1(x)} ${top}H${r1(x + tagW)}L${r1(x + tagW - 22)} ${top + h}H${r1(x)}z" fill="${fill}"/>`
        + text(x + (tagW - 14) / 2, cy - 22, tag, { size: 24, max: tagW - 40, fill: ink(fill), anchor: "middle", weight: 900 })
        + text(x + (tagW - 14) / 2, cy + 18, heat.label, { size: 44, max: tagW - 40, min: 14, fill: ink(fill), anchor: "middle", weight: 900 })
        + heat.players.map(player => {
          const at = cursor;
          cursor += pad + textWidth(player.name, fitted);
          return laneChip(at, cy, chip, player.lane) + text(at + chip + 9, cy, player.name, { size: fitted, fill: color, weight: 900, italic: false });
        }).join("") + "</g>";
    };
    const split = next ? Math.round(right * 0.62) : right;
    return section(now, 0, split, "지금 경기", 190, T.now, T.light ? "#141925" : `rgb(${T.main})`, 50, "#fff")
      + (next ? section(next, split, right - split, "다음", 130, T.sub, `rgb(${T.card})`, 34, fg()) : "");
  }

  function entrantCount(payload) {
    const ids = new Set();
    list(payload.qualifierRounds).forEach(round => list(round.stages).forEach(stage => list(stage.groups).forEach(group => racers(group).forEach(player => ids.add(String(player.id))))));
    return ids.size;
  }

  function render(payload, { planGroups = count => Math.ceil(count / 3), pointTotals = () => [], treeNext = () => [], qr = "", clock = "", skin = null, skinPicker = [] } = {}) {
    T = skin ? { ...BASE_SKIN, ...skin } : BASE_SKIN;
    // 챔피언 골드의 태그는 검정 바탕이라, 결승 강조색은 금색으로 쓴다.
    if (T.metal) T = { ...T, tag: [T.h[0], T.h[1]], tagt: T.ht };
    const model = buildColumns(payload, planGroups, treeNext);
    if (!model) return "";
    const tournament = payload.tournament || {};
    const sub = [tournament.venue, tournament.raceClass].filter(Boolean).join(" · ");
    const body = model.kind === "points" ? drawPoints(model, pointTotals(model.round, model.stageIndex)) : drawBracket(model);
    const through = list(payload.qualifierRounds).map(round => {
      const names = [...new Map([round.finalist, ...list(round.crowFinalists), ...list(round.ggpFinalists)].filter(Boolean).map(player => [String(player.id), nameOf(player)])).values()];
      return names.length ? `${round.title} ${names.join(", ")}` : "";
    }).filter(Boolean).join("   /   ");
    const planned = model.kind === "bracket" && model.columns.some(column => column.nodes.some(node => node.planned));
    const focusRight = qr ? 1624 : W;
    const footnote = [through && !model.single ? `🏆 진출 확정\u2003${through}` : "", planned ? "점선은 추첨 전 (상대 미정)" : ""].filter(Boolean).join("\u2003·\u2003") || "이름 앞 색깔 숫자는 레인 번호예요.";
    const count = `참가 ${entrantCount(payload)}명`;
    const nameMax = 640;
    const metal = T.metal ? `<stop offset="0" stop-color="#7a5a0c"/><stop offset=".16" stop-color="#c9971a"/><stop offset=".3" stop-color="#ffeaa6"/><stop offset=".44" stop-color="#d9a520"/><stop offset=".6" stop-color="#a87c14"/><stop offset=".78" stop-color="#e8c25a"/><stop offset="1" stop-color="#b58a1c"/>` : `<stop offset="0" stop-color="${T.h[0]}"/><stop offset="1" stop-color="${T.h[1]}"/>`;
    const pickW = 146;
    const pickX = (W - pickW * skinPicker.length) / 2;
    const picker = skinPicker.length ? `<g data-tv2-picker style="display:none"><rect x="${pickX - 16}" y="940" width="${pickW * skinPicker.length + 32}" height="104" fill="#0b0b0fee" stroke="#fff" stroke-opacity=".4"/>${text(W / 2, 962, "스킨 고르기", { size: 20, anchor: "middle", fill: "#fff" })}${skinPicker.map((item, i) => `<g data-tv2-skin="${esc(item.id)}" style="cursor:pointer"><rect x="${pickX + i * pickW + 4}" y="980" width="${pickW - 8}" height="50" fill="${item.color}" stroke="#fff" stroke-width="${item.on ? 4 : 0}"/>${text(pickX + i * pickW + pickW / 2, 1005, `${item.icon} ${item.name}`, { size: 20, max: pickW - 18, anchor: "middle", fill: ink(item.color) })}</g>`).join("")}</g>` : "";
    return `<svg class="tv2-bracket-v456" data-tv2-kind="${model.kind}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid meet" font-family="${FONT}" role="img" aria-label="전체 대진표">
      <defs><linearGradient id="tv2bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(${T.main})"/><stop offset="1" stop-color="rgb(${T.card})"/></linearGradient>
      <linearGradient id="tv2head" x1="0" x2="1">${metal}</linearGradient>
      <linearGradient id="tv2tag" x1="0" x2="1"><stop offset="0" stop-color="${T.tag[0]}"/><stop offset="1" stop-color="${T.tag[1]}"/></linearGradient>
      <pattern id="tv2stripe" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="24" height="24" fill="${T.s[1]}"/><rect width="12" height="24" fill="${T.s[0]}"/></pattern>
      <pattern id="tv2check" width="20" height="20" patternUnits="userSpaceOnUse"><rect width="20" height="20" fill="#f4f4f4"/><path d="M0 0h10v10h-10zM10 10h10v10h-10z" fill="#111"/></pattern>
      <filter id="tv2glow" x="-10%" y="-30%" width="120%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="8" flood-color="${T.now}" flood-opacity=".85"/></filter></defs>
      <rect width="1920" height="1080" fill="url(#tv2bg)"/>
      <path d="M0 0H1920V108H26L0 82z" fill="url(#tv2head)"/><path d="M1840 0H1920V108H1804z" fill="url(#tv2stripe)" opacity="${T.metal ? 0.35 : 0.9}"/><rect y="108" width="1920" height="5" fill="${T.line}"/>
      ${T.cap ? `<path d="M0 0H1920V10${Array.from({ length: 40 }, () => "q-24 26 -48 0").join("")}z" fill="#fff"/>` : ""}
      ${text(LEFT, 56, `${T.icon || ""} ${model.title}`.trim(), { size: 60, max: 1000, fill: T.ht, weight: 900 })}
      ${text(1630, 38, tournament.name || "토너먼트", { size: 34, max: nameMax - 80, fill: T.ht, weight: 900, anchor: "end" })}
      ${text(1630, 80, [sub, count].filter(Boolean).join(" · "), { size: 24, max: nameMax - 80, fill: T.ht, anchor: "end" })}
      <path d="M1652 24V88" stroke="${T.ht}" stroke-opacity=".5" stroke-width="2"/>
      ${text(1784, 56, clock, { size: 44, anchor: "end", fill: T.ht, weight: 900, extra: "data-tv2-clock" })}
      ${body}
      <rect y="1028" width="1920" height="52" fill="rgb(${T.card})"/>${drawFocus(model, focusRight)}<rect y="925" width="1920" height="3" fill="${T.line}"/><rect y="1070" width="1920" height="10" fill="url(#${skin && !T.metal ? "tv2stripe" : T.metal ? "tv2head" : "tv2check"})"/>
      ${text(LEFT, 1049, footnote, { size: 25, max: focusRight - LEFT - 20, fill: T.acc, weight: 700 })}
      ${qr ? `<rect x="${focusRight}" y="928" width="${W - focusRight}" height="142" fill="rgb(${T.card})"/><svg x="${focusRight + 14}" y="934" width="130" height="130" viewBox="0 0 116 116"><rect width="116" height="116" fill="#fff"/>${qr}</svg>${text(focusRight + 156, 982, "내 대진표", { size: 26, max: 124, weight: 900 })}${text(focusRight + 156, 1018, "QR 찍기", { size: 24, max: 124, fill: fg(0.7), weight: 700 })}` : ""}
      ${picker}
    </svg>`;
  }

  const api = { render, buildColumns };
  if (typeof window !== "undefined") window.TvBracketV456 = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
