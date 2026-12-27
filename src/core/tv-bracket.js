/* v456: TV2 (#view=tv-live&screen=2) — 지금 라운드의 대진표 전체를 한 화면에 그린다.
   render(payload, options)는 공개 LIVE 데이터만 읽고 1920x1080 SVG 문자열을 돌려준다.
   이 사이트는 단계마다 승자를 다시 추첨하므로, 아직 추첨하지 않은 단계는 점선과 "추첨 전"으로만 보여준다. */
(function () {
  "use strict";

  const W = 1920;
  const LEFT = 40;
  const RIGHT = W - 40;
  const BODY_TOP = 236;
  const BODY_BOTTOM = 916;
  const CYAN = "#4dd8f0";
  const YELLOW = "#f3ec19";
  const FONT = "'Pretendard','Noto Sans KR','Malgun Gothic',Arial,sans-serif";

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const same = (a, b) => String(a ?? "") === String(b ?? "");
  const nameOf = player => String(player?.nickname || player?.name || "참가자").trim();
  const list = value => (Array.isArray(value) ? value : Object.values(value || {})).filter(Boolean);
  const racers = group => list(group?.slots).filter(player => !player.isEmptyLane);
  const r1 = value => Math.round(value * 10) / 10;

  // Rough advance width: Hangul/emoji are about one em wide, Latin letters a bit over half.
  function textWidth(text, size) {
    return Array.from(String(text)).reduce((sum, ch) => sum + (/[\u0000-\u024f]/.test(ch) ? (/[A-Z@MW]/.test(ch) ? 0.7 : /[ .,'il1|:]/.test(ch) ? 0.33 : 0.58) : 0.98), 0) * size;
  }

  // Shrinks first, then cuts with "…" so a name can never run into its neighbour.
  function text(x, y, value, { size = 20, max = Infinity, min = size * 0.62, fill = "#fff", weight = 800, anchor = "start", extra = "" } = {}) {
    let content = String(value ?? "");
    let fitted = size;
    const wide = textWidth(content, size);
    if (wide > max) fitted = Math.max(min, size * max / wide);
    if (textWidth(content, fitted) > max) {
      const chars = Array.from(content);
      while (chars.length > 1 && textWidth(`${chars.join("")}…`, fitted) > max) chars.pop();
      content = `${chars.join("")}…`;
    }
    return `<text x="${r1(x)}" y="${r1(y + fitted * 0.35)}" font-size="${r1(fitted)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" ${extra}>${esc(content)}</text>`;
  }

  function nodeFrom(group, index, extra = {}) {
    const advanceIds = list(group.advanceIds);
    return { label: String(group.name || `${index + 1}조`), players: racers(group).map((player, i) => ({ id: player.id, lane: Number(player.lane) || i + 1, name: nameOf(player), won: advanceIds.some(id => same(id, player.id)) })), decided: advanceIds.length > 0 || group.ggpResultConfirmed === true, ...extra };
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

  function drawNode(node, { now, final, stacked, count }) {
    const accent = final ? YELLOW : CYAN;
    const { x, w, cy } = node;
    const tab = Math.min(w * 0.26, node.label.length > 4 ? 84 : 58);
    if (node.planned) {
      const h = Math.max(34, Math.min(64, node.slot - 8));
      node.h = h;
      return `<g data-tv2-node="planned"><rect x="${r1(x)}" y="${r1(cy - h / 2)}" width="${r1(w)}" height="${r1(h)}" rx="8" fill="#141d2c" stroke="${final ? YELLOW : "#5f789c"}" stroke-width="2" stroke-dasharray="7 6"/>`
        + text(x + 12, cy, node.label, { size: Math.min(20, h * 0.5), max: w * 0.34, fill: final ? YELLOW : "#b9cbe4" })
        + text(x + w - 12, cy, node.seats ? (w < 150 ? `${node.seats}명` : `${node.seats}명 · 추첨 전`) : "추첨 전", { size: Math.min(18, h * 0.46), max: w * 0.56, fill: "#8ea3c0", weight: 700, anchor: "end" }) + "</g>";
    }
    const rowH = stacked ? Math.min(40, (node.slot - 10) / count) : Math.min(44, node.slot - 6);
    const h = stacked ? rowH * node.players.length + 4 : rowH;
    node.h = h;
    const top = cy - h / 2;
    const parts = [`<g data-tv2-node="${now ? "now" : node.decided ? "done" : "ready"}">`];
    parts.push(`<rect x="${r1(x)}" y="${r1(top)}" width="${r1(w)}" height="${r1(h)}" rx="8" fill="#141d2c" stroke="${now || final ? accent : "#5b7599"}" stroke-width="${now ? 5 : 2}"${now ? ' filter="url(#tv2glow)"' : ""}/>`);
    parts.push(`<path d="M${r1(x + 8)} ${r1(top)}h${r1(tab - 8)}v${r1(h)}h${r1(8 - tab)}a8 8 0 0 1 -8 -8v${r1(16 - h)}a8 8 0 0 1 8 -8z" fill="${now || final ? accent : "#26364f"}"/>`);
    parts.push(text(x + tab / 2, cy, `${now ? "▶" : ""}${node.label}`, { size: 21, max: tab - 8, min: 10, fill: now || final ? "#08131d" : "#dbe8f8", anchor: "middle", weight: 900 }));
    const inner = x + tab;
    const innerW = w - tab;
    const lane = stacked ? 26 : 17;
    // 한 줄에 여러 이름이 들어가면 글자 크기를 맞추고, 긴 이름에 칸을 더 준다.
    const roomy = Math.min(29, rowH * 0.74);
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
      if (player.won) parts.push(`<rect x="${r1(cx + 2)}" y="${r1(py - rowH / 2 + 2)}" width="${r1(cellW - 4)}" height="${r1(rowH - 4)}" rx="5" fill="${accent}"/>`);
      else if (i) parts.push(stacked ? `<path d="M${r1(cx + 6)} ${r1(py - rowH / 2)}h${r1(cellW - 12)}" stroke="#2c3d58" stroke-width="1"/>` : `<path d="M${r1(cx)} ${r1(top + 6)}v${r1(h - 12)}" stroke="#2c3d58" stroke-width="1"/>`);
      parts.push(text(cx + 6 + lane / 2, py, player.lane, { size: stacked ? size * 0.74 : 15, max: lane, fill: player.won ? "#08131d" : lost ? "#5d6f88" : CYAN, anchor: "middle", weight: 900 }));
      parts.push(text(cx + 10 + lane, py, player.name, { size, max: cellW - lane - 12, fill: player.won ? "#08131d" : lost ? "#71829a" : "#fff", weight: player.won ? 900 : 800 }));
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
    const weight = c => c === 0 ? (tight ? (twoSided ? 3.4 : 2.5) : 1.45) : columns[c].nodes[0]?.planned && c < depth ? (tight ? 0.62 : 0.85) : 1.15;
    const weights = columns.map((_, c) => weight(c) * (twoSided && c < depth ? 2 : 1));
    const unit = Math.min(usable / weights.reduce((a, b) => a + b, 0), 420);
    const total = unit * weights.reduce((a, b) => a + b, 0) + gap * (lanes - 1);
    const start = (W - total) / 2;
    const xs = { L: [], R: [] };
    let cursor = start;
    columns.forEach((_, c) => { xs.L[c] = cursor; cursor += unit * weight(c) + gap; });
    let mirror = W - start;
    for (let c = 0; c < depth; c += 1) { mirror -= unit * weight(c); xs.R[c] = mirror; mirror -= gap; }

    const now = model.columns.find(column => column.current)?.nodes.filter(node => !node.decided)
      .sort((a, b) => (parseInt(a.label, 10) || 0) - (parseInt(b.label, 10) || 0))[0];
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
        const fill = isLast && hasCenter ? YELLOW : CYAN;
        heads.push(`<rect x="${r1(x)}" y="184" width="${r1(w)}" height="36" rx="5" fill="${fill}" opacity="${column.planned ? 0.72 : 1}"/>`
          + text(x + w / 2, 202, column.name, { size: 22, max: w - 14, fill: "#08131d", anchor: "middle", weight: 900 }));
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
      lines.push(`<path data-tv2-line="${planned ? "planned" : "real"}" d="M${r1(x1)} ${r1(node.cy)}H${r1(mid)}V${r1(target.cy)}H${r1(x2)}" fill="none" stroke="${planned ? "#4a5f80" : CYAN}" stroke-width="${planned ? 2 : 3}"${planned ? ' stroke-dasharray="5 6"' : ""}/>`);
    })));

    if (hasCenter) {
      const node = columns.at(-1).nodes[0];
      const boxH = 92;
      const y = Math.max(BODY_TOP, node.cy - node.h / 2 - boxH - 22);
      out.push(`<g data-tv2-winner="${model.winner ? "1" : "0"}"><rect x="${r1(node.x)}" y="${r1(y)}" width="${r1(node.w)}" height="${boxH}" rx="8" fill="#1b2230" stroke="${YELLOW}" stroke-width="3"/><path d="M${r1(node.x)} ${r1(y + 34)}v-26a8 8 0 0 1 8 -8h${r1(node.w - 16)}a8 8 0 0 1 8 8v26z" fill="${YELLOW}"/>`
        + text(node.x + node.w / 2, y + 18, `🏆 ${model.prize}`, { size: 20, max: node.w - 14, fill: "#08131d", anchor: "middle", weight: 900 })
        + text(node.x + node.w / 2, y + 63, model.winner || "—", { size: 32, max: node.w - 18, fill: model.winner ? "#fff" : "#5d6f88", anchor: "middle", weight: 900 }) + "</g>");
    }
    return lines.join("") + heads.join("") + out.join("");
  }

  /* 포인트전은 탈락이 없어서 선으로 잇지 않고, 전체 조와 점수, 누적 순위를 같이 보여준다. */
  function drawPoints(model, totals) {
    const groups = list(model.stage.groups);
    const scoreOf = (group, player) => { const raw = group.points?.[player.id]; return raw === "" || raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw); };
    const complete = group => racers(group).every(player => scoreOf(group, player) != null);
    const nowIndex = groups.findIndex(group => !complete(group));
    const panelW = 470;
    const areaW = RIGHT - LEFT - panelW - 36;
    const cols = groups.length <= 4 ? 2 : groups.length <= 15 ? 3 : 4;
    const rows = Math.ceil(groups.length / cols);
    const gap = 16;
    const cellW = (areaW - gap * (cols - 1)) / cols;
    const cellH = Math.min(210, (BODY_BOTTOM - BODY_TOP - gap * (rows - 1)) / rows);
    const out = [`<rect x="${LEFT}" y="184" width="${areaW}" height="36" rx="5" fill="${CYAN}"/>`, text(LEFT + areaW / 2, 202, `${model.stage.name} · 전체 ${groups.length}개 조`, { size: 22, fill: "#08131d", anchor: "middle", weight: 900 })];
    groups.forEach((group, i) => {
      const x = LEFT + (i % cols) * (cellW + gap);
      const y = BODY_TOP + Math.floor(i / cols) * (cellH + gap);
      const now = i === nowIndex;
      const done = complete(group);
      const players = racers(group);
      const rowH = cellH / Math.max(players.length, 1);
      const best = done ? Math.max(...players.map(player => scoreOf(group, player))) : null;
      out.push(`<g data-tv2-node="${now ? "now" : done ? "done" : "ready"}"><rect x="${r1(x)}" y="${r1(y)}" width="${r1(cellW)}" height="${r1(cellH)}" rx="8" fill="#141d2c" stroke="${now ? CYAN : "#5b7599"}" stroke-width="${now ? 5 : 2}"${now ? ' filter="url(#tv2glow)"' : ""}/><path d="M${r1(x + 8)} ${r1(y)}h52v${r1(cellH)}h-52a8 8 0 0 1 -8 -8v${r1(16 - cellH)}a8 8 0 0 1 8 -8z" fill="${now ? CYAN : "#26364f"}"/>`);
      out.push(text(x + 30, y + cellH / 2, `${now ? "▶" : ""}${group.name || `${i + 1}조`}`, { size: 22, max: 54, min: 10, fill: now ? "#08131d" : "#dbe8f8", anchor: "middle", weight: 900 }));
      players.forEach((player, p) => {
        const py = y + rowH * (p + 0.5);
        const score = scoreOf(group, player);
        const top = done && best > 0 && score === best;
        const size = Math.min(32, rowH * 0.66);
        if (p) out.push(`<path d="M${r1(x + 68)} ${r1(y + rowH * p)}h${r1(cellW - 76)}" stroke="#2c3d58"/>`);
        out.push(text(x + 80, py, Number(player.lane) || p + 1, { size: size * 0.74, fill: CYAN, anchor: "middle", weight: 900 }));
        out.push(text(x + 98, py, nameOf(player), { size, max: cellW - 168, fill: done && !top ? "#a9b8cc" : "#fff" }));
        out.push(text(x + cellW - 12, py, score == null ? "-" : `${score}P`, { size: size * 0.92, max: 56, fill: score == null ? "#5d6f88" : top ? YELLOW : "#a9b8cc", anchor: "end", weight: 900 }));
      });
      out.push("</g>");
    });
    const px = RIGHT - panelW;
    out.push(`<rect x="${px}" y="184" width="${panelW}" height="36" rx="5" fill="${YELLOW}"/>`, text(px + panelW / 2, 202, "누적 포인트", { size: 22, fill: "#08131d", anchor: "middle", weight: 900 }));
    const shown = totals.length > 16 ? totals.slice(0, 15) : totals;
    const rowH = Math.min(52, (BODY_BOTTOM - BODY_TOP) / (shown.length + (shown.length < totals.length ? 1 : 0) || 1));
    shown.forEach((player, i) => {
      const rank = totals.findIndex(item => item.total === player.total) + 1;
      const py = BODY_TOP + rowH * (i + 0.5);
      out.push(`<g data-tv2-rank="${rank}"><rect x="${px}" y="${r1(py - rowH / 2 + 2)}" width="${panelW}" height="${r1(rowH - 4)}" rx="6" fill="${rank <= 3 ? "#2b3142" : "#141d2c"}"${rank <= 3 ? ` stroke="${YELLOW}" stroke-width="1.5"` : ""}/>`
        + text(px + 32, py, rank, { size: rowH * 0.56, fill: rank <= 3 ? YELLOW : "#8ea3c0", anchor: "middle", weight: 900 })
        + text(px + 66, py, nameOf(player), { size: rowH * 0.6, max: panelW - 160 })
        + text(px + panelW - 16, py, `${player.total}P`, { size: rowH * 0.6, fill: CYAN, anchor: "end", weight: 900 }) + "</g>");
    });
    if (shown.length < totals.length) out.push(text(px + panelW / 2, BODY_TOP + rowH * (shown.length + 0.5), `외 ${totals.length - shown.length}명`, { size: rowH * 0.46, fill: "#8ea3c0", anchor: "middle" }));
    return out.join("");
  }

  function entrantCount(payload) {
    const ids = new Set();
    list(payload.qualifierRounds).forEach(round => list(round.stages).forEach(stage => list(stage.groups).forEach(group => racers(group).forEach(player => ids.add(String(player.id))))));
    return ids.size;
  }

  function render(payload, { planGroups = count => Math.ceil(count / 3), pointTotals = () => [], treeNext = () => [], qr = "", clock = "" } = {}) {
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
    const guide = model.kind === "points" ? "이름 앞 숫자는 레인 번호예요. ▶ 표시가 지금 경기할 조예요."
      : `이름 앞 숫자는 레인 번호예요. ▶ 표시가 지금 경기할 조예요.${planned ? " 점선은 아직 추첨 전이라 상대가 바뀔 수 있어요." : ""}`;
    const footW = qr ? 1420 : RIGHT - LEFT;
    const chipW = Math.min(560, textWidth(model.title, 28) + 48);
    const chipX = RIGHT - 118 - chipW;
    return `<svg class="tv2-bracket-v456" data-tv2-kind="${model.kind}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid meet" font-family="${FONT}" role="img" aria-label="전체 대진표">
      <defs><linearGradient id="tv2bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#101a33"/><stop offset=".45" stop-color="#0c1220"/><stop offset="1" stop-color="#111c30"/></linearGradient>
      <pattern id="tv2check" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#dff6fb"/><path d="M0 0h8v8h-8zM8 8h8v8h-8z" fill="#3b6f8c"/></pattern>
      <filter id="tv2glow" x="-10%" y="-30%" width="120%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="7" flood-color="${CYAN}" flood-opacity=".8"/></filter></defs>
      <rect width="1920" height="1080" fill="url(#tv2bg)"/><path d="M560 1080L1920 420v96L760 1080z" fill="#7b3f8f" opacity=".22"/><path d="M900 1080L1920 590v34L970 1080z" fill="${CYAN}" opacity=".2"/><path d="M0 330L1010 0h170L0 390z" fill="#3650b8" opacity=".2"/>
      ${text(LEFT, 56, tournament.name || "토너먼트", { size: 58, max: 1060, weight: 900 })}
      ${text(LEFT, 116, sub || "MINI4WD TOURNAMENT", { size: 28, max: 1060, fill: "#ff7d72", weight: 900 })}
      ${text(chipX - 24, 62, `참가 ${entrantCount(payload)}명`, { size: 28, anchor: "end" })}
      <rect x="${r1(chipX)}" y="34" width="${r1(chipW)}" height="56" rx="4" fill="${CYAN}"/>${text(chipX + chipW / 2, 62, model.title, { size: 28, max: chipW - 24, fill: "#08131d", anchor: "middle", weight: 900 })}
      ${text(RIGHT, 62, clock, { size: 34, anchor: "end", weight: 900, extra: "data-tv2-clock" })}
      <rect y="148" width="1920" height="16" fill="url(#tv2check)"/>
      ${body}
      <path d="M${LEFT} 940H${RIGHT}" stroke="#2f4468" stroke-width="2"/>
      ${text(LEFT, 984, model.single ? (model.winner ? `🏆 우승   ${model.winner}` : model.title) : through ? `진출 확정   ${through}` : model.title, { size: 32, max: footW, fill: CYAN, weight: 900 })}
      ${text(LEFT, 1034, guide, { size: 25, max: footW, fill: "#dbe8f8", weight: 700 })}
      ${qr ? `<svg x="1500" y="952" width="116" height="116" viewBox="0 0 116 116"><rect width="116" height="116" rx="8" fill="#fff"/>${qr}</svg>${text(1632, 994, "QR 찍고 내 대진표 보기", { size: 24, max: 250 })}${text(1632, 1030, "핸드폰으로 볼 수 있어요", { size: 20, max: 250, fill: "#a9b8cc", weight: 700 })}` : ""}
    </svg>`;
  }

  const api = { render, buildColumns };
  if (typeof window !== "undefined") window.TvBracketV456 = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
