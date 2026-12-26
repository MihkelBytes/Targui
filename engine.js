// Soolatuul: mängumootor. Ei tea ekraanist midagi.
// Seis on tavaline JSON, käik on tavaline JSON, apply(seis, käik) annab uue seisu.
// Sama algseis + samad käigud = alati sama tulemus (juhuslikkus tuleb seisus olevast seemnest).
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Soolatuul = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RULES = {
    radius: 3, actions: 3, firstActions: 1, targets: { 2: 20, 3: 18, 4: 15 }, maxRounds: 20, claimsPerTurn: 1,
    startSalt: 4, startWater: 2, startGuards: 3, seatBonus: 1,
    waterCap: 8, stack: 5, guardCost: 2, recruitMax: 3,
    postCosts: [3, 4, 5, 6], marchWater: 2, battleWaterMax: 2,
    hit: 5, hitRock: 4, ruinGlory: 2, raidGlory: 2, raidSalt: 2, stormStep: 2
  };
  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const HOMES = {
    2: [[3, 0], [-3, 0]],
    3: [[3, 0], [0, -3], [-3, 3]],
    4: [[3, 0], [0, 3], [-3, 0], [0, -3]]
  };
  const SYM = {
    2: [(q, r) => [q, r], (q, r) => [-q, -r]],
    3: [(q, r) => [q, r], (q, r) => [r, -q - r], (q, r) => [-q - r, q]],
    4: [(q, r) => [q, r], (q, r) => [-q, -r], (q, r) => [r, q], (q, r) => [-r, -q]]
  };

  const key = (q, r) => q + ',' + r;
  const parse = k => k.split(',').map(Number);
  const inside = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= RULES.radius;
  const neighbors = k => {
    const [q, r] = parse(k);
    return DIRS.filter(d => inside(q + d[0], r + d[1])).map(d => key(q + d[0], r + d[1]));
  };
  const clone = s => JSON.parse(JSON.stringify(s));

  // Juhuslikkus (mulberry32); loendur elab seisus.
  function rnd(s) {
    s.rng = (s.rng + 0x6D2B79F5) | 0;
    let t = s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const die = s => 1 + Math.floor(rnd(s) * 6);
  function shuffle(s, a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd(s) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildMap(s, n) {
    const R = RULES.radius, homes = HOMES[n].map(h => key(...h)), seen = {}, orbits = [];
    for (let q = -R; q <= R; q++) for (let r = -R; r <= R; r++) {
      if (!inside(q, r)) continue;
      const k = key(q, r);
      s.hexes[k] = { t: 'dune', owner: null, guards: 0, post: false, find: false };
      if (seen[k] || (q === 0 && r === 0) || homes.includes(k)) continue;
      const orb = [...new Set(SYM[n].map(f => key(...f(q, r))))];
      orb.forEach(x => { seen[x] = 1; });
      orbits.push(orb);
    }
    homes.forEach((k, i) => Object.assign(s.hexes[k], { t: 'home', home: i, owner: i, guards: RULES.startGuards }));
    const paint = (orb, t) => orb.forEach(k => { s.hexes[k].t = t; });
    // Iga kodulaagri kõrval on kindlasti üks soolaväli ja üks oaas.
    const near = neighbors(homes[0]);
    const nearOrbits = shuffle(s, orbits.filter(o => o.some(k => near.includes(k))));
    paint(nearOrbits[0], 'salt');
    paint(nearOrbits[1], 'oasis');
    const quota = { salt: 9 - nearOrbits[0].length, oasis: 6 - nearOrbits[1].length, ruin: 4, rock: 6 };
    const rest = shuffle(s, orbits.filter(o => o !== nearOrbits[0] && o !== nearOrbits[1]));
    for (const o of rest) {
      const isNear = nearOrbits.includes(o);
      const t = ['ruin', 'salt', 'oasis', 'rock'].find(x => quota[x] >= o.length && !(isNear && x === 'ruin'));
      if (!t) continue;
      paint(o, t);
      quota[t] -= o.length;
    }
    for (const k in s.hexes) if (s.hexes[k].t === 'ruin') s.hexes[k].find = true;
  }

  function createGame(opts) {
    const names = opts.players, n = names.length;
    if (n < 2 || n > 4) throw new Error('Mängijaid peab olema 2–4');
    const s = {
      v: 1, rng: (opts.seed || 1) | 0, round: 1, turn: 0, actions: RULES.firstActions, marched: false, claims: 0,
      target: RULES.targets[n], maxRounds: RULES.maxRounds, storm: '0,0', wind: 0, hexes: {}, winner: null, over: false,
      players: names.map((name, i) => ({
        name, salt: RULES.startSalt + i * RULES.seatBonus, water: RULES.startWater, glory: 0
      }))
    };
    buildMap(s, n);
    s.wind = die(s) - 1;
    return s;
  }

  // --- Abiküsimused seisu kohta ---
  const hexList = (s, p) => Object.keys(s.hexes).filter(k => s.hexes[k].owner === p);
  const postList = (s, p) => hexList(s, p).filter(k => s.hexes[k].post);
  const postCost = (s, p) => RULES.postCosts[postList(s, p).length] || null;

  // Karavanitee: kodulaagrist mööda oma ruute kättesaadavad telgid. Torm katkestab tee.
  function network(s, p) {
    const start = Object.keys(s.hexes).find(k => s.hexes[k].home === p);
    if (start === s.storm) return { posts: [], hexes: [] };
    const seen = new Set([start]), q = [start];
    while (q.length) for (const n of neighbors(q.pop())) {
      if (!seen.has(n) && s.hexes[n].owner === p && n !== s.storm) { seen.add(n); q.push(n); }
    }
    return { posts: [...seen].filter(k => s.hexes[k].post), hexes: [...seen] };
  }
  function income(s, p) {
    const out = { salt: 0, water: 0, glory: network(s, p).posts.length };
    for (const k of hexList(s, p)) {
      if (k === s.storm) continue;
      const h = s.hexes[k];
      if (h.t === 'home') { out.salt += 2; out.water += 1; }
      if (h.t === 'salt') out.salt += 1;
      if (h.t === 'oasis') out.water += 1;
      if (h.post) out.salt += 1;
    }
    return out;
  }
  // Käigus saab juurde ainult ühe ruudu, olgu tühja või vallutatud.
  const canClaim = s => (s.claims || 0) < RULES.claimsPerTurn;
  // Kuhu saab ruudult liikuda: kõrvalruut, või 2 sammu, kui vahepealne ruut on oma.
  function targets(s, from) {
    const h = s.hexes[from], p = s.turn, out = {};
    if (!h || h.owner !== p || !h.guards || from === s.storm || s.over || s.actions < 1) return out;
    const visit = (k, kind) => { if (!out[k]) out[k] = kind; };
    const kindOf = k => {
      const t = s.hexes[k];
      if (k === s.storm || k === from) return null;
      if (t.home !== undefined && t.home !== p) return null;
      if (t.owner !== p && !canClaim(s)) return null;
      if (t.owner !== null && t.owner !== p && t.guards) return 'attack';
      if (t.owner === p && t.guards >= RULES.stack) return null;
      return 'move';
    };
    for (const n of neighbors(from)) { const kd = kindOf(n); if (kd) visit(n, kd); }
    for (const n of neighbors(from)) {
      if (n === s.storm || s.hexes[n].owner !== p) continue;
      for (const m of neighbors(n)) if (kindOf(m) === 'move') visit(m, 'move');
    }
    return out;
  }
  function canRecruit(s, k) {
    const h = s.hexes[k], p = s.turn;
    if (!h || s.over || s.actions < 1 || h.owner !== p || k === s.storm || !(h.t === 'home' || h.post)) return 0;
    return Math.max(0, Math.min(RULES.recruitMax, RULES.stack - h.guards, Math.floor(s.players[p].salt / RULES.guardCost)));
  }
  function postProblem(s, k) {
    const h = s.hexes[k], p = s.turn, c = postCost(s, p);
    if (!h || h.owner !== p || h.t === 'home' || h.post) return 'Telk käib oma tühjale ruudule.';
    if (k === s.storm) return 'Tormi sees ei saa ehitada.';
    if (!h.guards) return 'Telgi püstitamiseks peab ruudul olema valvur.';
    if (neighbors(k).some(n => s.hexes[n].t === 'home' || s.hexes[n].post)) return 'Telk ei tohi olla teise telgi ega kodulaagri kõrval.';
    if (c === null) return 'Kõik neli telki on juba püsti.';
    if (s.players[p].salt < c) return `Telk maksab ${c} soola.`;
    if (s.actions < 1) return 'Tegevused on otsas.';
    return null;
  }
  const canMarch = s => !s.over && !s.marched && s.players[s.turn].water >= RULES.marchWater;

  function legalMoves(s) {
    if (s.over) return [];
    const out = [], p = s.turn;
    for (const k of hexList(s, p)) {
      const h = s.hexes[k], t = targets(s, k);
      for (const to in t) for (let n = 1; n <= h.guards; n++) {
        if (t[to] === 'attack') {
          for (let w = 0; w <= Math.min(RULES.battleWaterMax, s.players[p].water); w++) out.push({ type: 'attack', from: k, to, n, water: w });
        } else if (s.hexes[to].owner !== p || s.hexes[to].guards + n <= RULES.stack) out.push({ type: 'move', from: k, to, n });
      }
      for (let n = 1; n <= canRecruit(s, k); n++) out.push({ type: 'recruit', at: k, n });
      if (!postProblem(s, k)) out.push({ type: 'post', at: k });
    }
    if (canMarch(s)) out.push({ type: 'march' });
    out.push({ type: 'end' });
    return out;
  }

  // --- Käigu täitmine ---
  function enter(s, k, p, n, ev) {
    const h = s.hexes[k], pl = s.players[p];
    if (h.owner !== p) {
      if (h.post) {
        h.post = false; pl.glory += RULES.raidGlory; pl.salt += RULES.raidSalt;
        ev.push({ e: 'raid', p, at: k, from: h.owner });
      }
      h.owner = p; h.guards = 0; s.claims = (s.claims || 0) + 1;
    }
    h.guards += n;
    if (!h.find) return;
    h.find = false;
    if (h.t === 'ruin') { pl.glory += RULES.ruinGlory; ev.push({ e: 'ruin', p, at: k, glory: RULES.ruinGlory }); return; }
    const d = die(s);
    let got;
    if (d <= 2) { got = 'salt'; pl.salt += 3; }
    else if (d <= 4) { got = 'water'; pl.water = Math.min(RULES.waterCap, pl.water + 3); }
    else if (d === 5 && h.guards < RULES.stack) { got = 'guard'; h.guards++; }
    else { got = 'glory'; pl.glory += 1; }
    ev.push({ e: 'find', p, at: k, got });
  }

  // Kuhu torm järgmise vooru alguses liigub (tuul on kõigile teada).
  function stormNext(s) {
    const d = DIRS[s.wind];
    let [q, r] = parse(s.storm);
    for (let i = 0; i < RULES.stormStep; i++) {
      if (inside(q + d[0], r + d[1])) { q += d[0]; r += d[1]; }
      else { // üle serva: torm ilmub sama joone teisest otsast
        while (inside(q - d[0], r - d[1])) { q -= d[0]; r -= d[1]; }
      }
    }
    return key(q, r);
  }
  function moveStorm(s, ev) {
    const from = s.storm;
    s.storm = stormNext(s);
    const had = s.hexes[from].find;
    if (s.hexes[from].t === 'dune' && !s.hexes[from].guards) s.hexes[from].find = true;
    const h = s.hexes[s.storm];
    const lost = h.guards > 1 ? 1 : 0;
    h.guards -= lost;
    s.wind = die(s) - 1;
    ev.push({ e: 'storm', from, to: s.storm, lost, p: h.owner, uncovered: !had && s.hexes[from].find, wind: s.wind });
  }

  function collect(s, ev) {
    const p = s.players[s.turn], inc = income(s, s.turn);
    p.salt += inc.salt;
    p.water = Math.min(RULES.waterCap, p.water + inc.water);
    p.glory += inc.glory;
    ev.push({ e: 'income', p: s.turn, ...inc });
  }

  function standings(s) {
    return s.players.map((p, i) => ({ i, glory: p.glory, hexes: hexList(s, i).length, salt: p.salt }))
      .sort((a, b) => b.glory - a.glory || b.hexes - a.hexes || b.salt - a.salt || b.i - a.i);
  }

  // Ründaja võidu tõenäosus (täpne arvutus, 0–1).
  function odds(s, m) {
    const b = s.hexes[m.to], need = b.t === 'rock' || b.post ? RULES.hitRock : RULES.hit;
    const bin = (n, pr, ok) => {
      let sum = 0;
      for (let k = 0, c = 1; k <= n; c = c * (n - k) / (k + 1), k++) if (ok(k)) sum += c * pr ** k * (1 - pr) ** (n - k);
      return sum;
    };
    return bin(m.n + m.water, (7 - RULES.hit) / 6, k => k >= b.guards) * bin(b.guards, (7 - need) / 6, k => k < m.n);
  }

  function check(s, m) {
    if (s.over) return 'Mäng on läbi.';
    const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
    const has = k => typeof k === 'string' && Object.prototype.hasOwnProperty.call(s.hexes, k);
    const p = s.players[s.turn];
    switch (m && m.type) {
      case 'end': return null;
      case 'march': return canMarch(s) ? null : `Janune marss maksab ${RULES.marchWater} vett ja käib kord käigus.`;
      case 'post': return has(m.at) ? postProblem(s, m.at) : 'Sellist ruutu pole.';
      case 'recruit': return has(m.at) && int(m.n, 1, canRecruit(s, m.at)) ? null : 'Siia ei saa nii palju valvureid palgata.';
      case 'move': case 'attack': {
        if (!has(m.from) || !has(m.to)) return 'Sellist ruutu pole.';
        const a = s.hexes[m.from], b = s.hexes[m.to];
        if (targets(s, m.from)[m.to] !== m.type || !int(m.n, 1, a.guards)) return 'Nii ei saa liikuda.';
        if (m.type === 'move' && b.owner === s.turn && b.guards + m.n > RULES.stack) return `Ruudule mahub ${RULES.stack} valvurit.`;
        if (m.type === 'attack' && !int(m.water, 0, Math.min(RULES.battleWaterMax, p.water))) return 'Nii palju vett ei ole.';
        return null;
      }
      default: return 'Tundmatu käik.';
    }
  }

  function apply(state, m) {
    const err = check(state, m);
    if (err) return { state, events: [], error: err };
    const s = clone(state), ev = [], p = s.turn, pl = s.players[p];
    if (m.type === 'move') {
      s.actions--;
      s.hexes[m.from].guards -= m.n;
      ev.push({ e: 'move', p, from: m.from, to: m.to, n: m.n, claimed: s.hexes[m.to].owner !== p });
      enter(s, m.to, p, m.n, ev);
    } else if (m.type === 'attack') {
      s.actions--;
      const a = s.hexes[m.from], b = s.hexes[m.to], foe = b.owner;
      pl.water -= m.water;
      const need = b.t === 'rock' || b.post ? RULES.hitRock : RULES.hit;
      const att = Array.from({ length: m.n + m.water }, () => die(s));
      const def = Array.from({ length: b.guards }, () => die(s));
      const defLost = Math.min(b.guards, att.filter(x => x >= RULES.hit).length);
      const attLost = Math.min(m.n, def.filter(x => x >= need).length);
      a.guards -= attLost; b.guards -= defLost;
      const left = m.n - attLost, won = b.guards === 0 && left > 0;
      ev.push({ e: 'battle', p, foe, from: m.from, to: m.to, att, def, need, attLost, defLost, won });
      if (won) { a.guards -= left; enter(s, m.to, p, left, ev); }
    } else if (m.type === 'recruit') {
      s.actions--; pl.salt -= m.n * RULES.guardCost; s.hexes[m.at].guards += m.n;
      ev.push({ e: 'recruit', p, at: m.at, n: m.n });
    } else if (m.type === 'post') {
      s.actions--; pl.salt -= postCost(s, p); s.hexes[m.at].post = true;
      ev.push({ e: 'post', p, at: m.at });
    } else if (m.type === 'march') {
      pl.water -= RULES.marchWater; s.actions++; s.marched = true;
      ev.push({ e: 'march', p });
    } else if (m.type === 'end') {
      s.turn = (s.turn + 1) % s.players.length;
      s.actions = RULES.actions; s.marched = false; s.claims = 0;
      ev.push({ e: 'end', p });
      if (s.turn === 0) {
        if (s.players.some(x => x.glory >= s.target) || s.round >= s.maxRounds) {
          s.over = true; s.winner = standings(s)[0].i; s.actions = 0;
          ev.push({ e: 'over', winner: s.winner });
          return { state: s, events: ev };
        }
        s.round++;
        moveStorm(s, ev);
      }
      if (s.round > 1) collect(s, ev);
    }
    return { state: s, events: ev };
  }

  return { RULES, DIRS, key, parse, neighbors, createGame, apply, check, legalMoves, targets, canRecruit, postProblem, postCost, canMarch, canClaim, network, income, standings, stormNext, odds, hexList, postList };
});
