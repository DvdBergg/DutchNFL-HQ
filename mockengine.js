// Mock draft engine: draft order, AI opponents, recommendations and grades. No UI in here.
// Works in the browser (window.MockEngine) and in Node (module.exports) so it can be tested on its own.
(function (root) {
  const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DST'];
  const FLEX_OK = {RB: 1, WR: 1, TE: 1};
  const DEFAULTS = {season: 2027, scoring: 'PPR', teams: 12, slot: 1, rounds: 15, starters: {QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, DST: 1, K: 1}};
  const STRATEGIES = {
    balanced: {name: 'Balanced', blurb: 'Follows the rankings and fills needs'},
    zeroRB: {name: 'Zero RB', blurb: 'Loads up on receivers early, running backs later'},
    heroRB: {name: 'Hero RB', blurb: 'One elite running back early, then receivers'},
    robustRB: {name: 'Robust RB', blurb: 'Several running backs early'},
    zeroWR: {name: 'Zero WR', blurb: 'Running backs and tight ends before receivers'},
    bpa: {name: 'Best Available', blurb: 'Takes the highest-value player on the board'},
    aggressive: {name: 'Aggressive', blurb: 'Reaches for players before their ADP'},
    conservative: {name: 'Conservative', blurb: 'Waits for players to fall to their ADP'}
  };
  const STRAT_KEYS = Object.keys(STRATEGIES);

  // Seeded random numbers (mulberry32) so a draft can be replayed and undone exactly.
  const rng = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rngFor = (seed, n) => rng((seed ^ Math.imul(n + 1, 2654435761)) >>> 0);

  // Market: where a player usually goes. No 2027 ADP exists yet, so ESPN's 2026 ADP is blended with the board ranking.
  const market = (p) => (p.adp26 ? 0.45 * p.adp26 + 0.55 * p.rank : p.rank * 1.1 + 8);

  // Snake order: round 1 goes 1..N, round 2 goes N..1, and so on.
  function snakeOrder(teams, rounds) {
    const out = [];
    for (let r = 0; r < rounds; r++) for (let i = 0; i < teams; i++) {
      const team = r % 2 === 0 ? i : teams - 1 - i;
      out.push({overall: out.length + 1, round: r + 1, inRound: i + 1, team});
    }
    return out;
  }

  function normalizeSettings(s) {
    const o = Object.assign({}, DEFAULTS, s || {});
    o.starters = Object.assign({}, DEFAULTS.starters, (s && s.starters) || {});
    o.teams = [8, 10, 12, 14, 16].includes(+o.teams) ? +o.teams : 12;
    o.rounds = [10, 12, 15, 16].includes(+o.rounds) ? +o.rounds : 15;
    o.slot = Math.min(o.teams, Math.max(1, +o.slot || 1));
    for (const k in o.starters) o.starters[k] = Math.max(0, Math.min(4, +o.starters[k] || 0));
    o.scoring = 'PPR';
    o.season = 2027;
    return o;
  }
  const starterCount = (st) => Object.values(st).reduce((a, b) => a + b, 0);
  function validate(s) {
    const n = starterCount(s.starters);
    if (n < 1) return 'Pick at least one starting spot.';
    if (n > s.rounds) return 'There are more starting spots (' + n + ') than rounds (' + s.rounds + ').';
    return '';
  }
  // Most a team may roster at a position, so no one ends up with four kickers.
  function posCap(s, pos) {
    const st = s.starters, bench = s.rounds - starterCount(st);
    if (pos === 'K' || pos === 'DST') return st[pos];
    if (pos === 'QB') return st.QB + Math.min(2, Math.max(1, Math.floor(bench / 4)));
    if (pos === 'TE') return st.TE + Math.min(2, Math.max(1, Math.floor(bench / 4)));
    return st[pos] + st.FLEX + bench; // RB and WR can fill FLEX and bench freely
  }

  // Fill the lineup: starters at each position, then FLEX, then bench.
  function lineup(players, s) {
    const st = s.starters, byPos = {};
    POSITIONS.forEach((p) => { byPos[p] = players.filter((x) => x.pos === p).sort((a, b) => b.est17 - a.est17); });
    const slots = [], used = new Set();
    ['QB', 'RB', 'WR', 'TE'].forEach((p) => { for (let i = 0; i < st[p]; i++) { const x = byPos[p].find((y) => !used.has(y.id)); if (x) used.add(x.id); slots.push({slot: p, player: x || null}); } });
    for (let i = 0; i < st.FLEX; i++) { const x = players.filter((y) => FLEX_OK[y.pos] && !used.has(y.id)).sort((a, b) => b.est17 - a.est17)[0]; if (x) used.add(x.id); slots.push({slot: 'FLEX', player: x || null}); }
    ['DST', 'K'].forEach((p) => { for (let i = 0; i < st[p]; i++) { const x = byPos[p].find((y) => !used.has(y.id)); if (x) used.add(x.id); slots.push({slot: p, player: x || null}); } });
    const bench = players.filter((x) => !used.has(x.id));
    return {slots, bench, starterPts: slots.reduce((a, x) => a + (x.player ? x.player.est17 : 0), 0)};
  }
  // Starting spots a roster still has to fill, per position (FLEX counted separately).
  function needs(players, s) {
    const st = s.starters, cnt = {}; POSITIONS.forEach((p) => { cnt[p] = players.filter((x) => x.pos === p).length; });
    const need = {}; POSITIONS.forEach((p) => { need[p] = Math.max(0, st[p] - cnt[p]); });
    const flexHave = ['RB', 'WR', 'TE'].reduce((a, p) => a + Math.max(0, cnt[p] - st[p]), 0);
    need.FLEX = Math.max(0, st.FLEX - flexHave);
    return {need, cnt, total: POSITIONS.reduce((a, p) => a + need[p], 0) + need.FLEX};
  }

  // A draft is its settings, a seed, each team's strategy and the list of picks so far.
  function createDraft(settings, pool, seed) {
    const s = normalizeSettings(settings);
    const r = rng(seed >>> 0);
    const strategies = [];
    const bag = [];
    while (bag.length < s.teams) bag.push(...STRAT_KEYS.slice().sort(() => r() - 0.5));
    for (let i = 0; i < s.teams; i++) strategies.push(i === s.slot - 1 ? 'user' : bag[i]);
    return {v: 1, settings: s, seed: seed >>> 0, strategies, picks: [], startedAt: Date.now(), done: false};
  }
  function index(pool) { const m = new Map(); pool.forEach((p) => m.set(p.id, p)); return m; }
  function rosters(state, pool) {
    const byId = index(pool), order = snakeOrder(state.settings.teams, state.settings.rounds), out = [];
    for (let i = 0; i < state.settings.teams; i++) out.push([]);
    state.picks.forEach((id, k) => { const p = byId.get(id); if (p) out[order[k].team].push(Object.assign({pick: k + 1, round: order[k].round}, p)); });
    return out;
  }
  function available(state, pool) { const taken = new Set(state.picks); return pool.filter((p) => !taken.has(p.id)); }
  function current(state) {
    const order = snakeOrder(state.settings.teams, state.settings.rounds), k = state.picks.length;
    return k < order.length ? order[k] : null;
  }
  const isUserTurn = (state) => { const c = current(state); return !!c && c.team === state.settings.slot - 1; };
  function userNextPick(state) {
    const order = snakeOrder(state.settings.teams, state.settings.rounds);
    for (let k = state.picks.length; k < order.length; k++) if (order[k].team === state.settings.slot - 1) return order[k];
    return null;
  }

  // How much a team wants a player: value over replacement (Full PPR), shaped by needs, strategy, ADP and a little luck.
  function scorePlayer(p, ctx) {
    const {s, team, strat, round, pickNo, need, cnt, picksLeft, recent, r} = ctx;
    if (cnt[p.pos] >= posCap(s, p.pos)) return -Infinity;
    if (!s.starters[p.pos] && p.pos !== 'RB' && p.pos !== 'WR' && p.pos !== 'TE') return -Infinity; // no slot for it at all
    const lateRounds = s.rounds - round; // 0 in the last round
    if ((p.pos === 'K' || p.pos === 'DST') && lateRounds > 2 && !(picksLeft <= need.total + 1)) return -Infinity;
    if (p.pos === 'QB' && cnt.QB >= s.starters.QB && round < Math.ceil(s.rounds * 0.6)) return -Infinity;
    if (p.pos === 'TE' && cnt.TE >= s.starters.TE && round < Math.ceil(s.rounds * 0.6)) return -Infinity;
    let v = Math.max(1, p.vor + 40); // keep deep players comparable
    // Full PPR: reward reception volume, above all for running backs and tight ends
    const rpg = p.games26 ? p.rec26 / p.games26 : 0;
    if (p.pos === 'RB' && rpg >= 3) v *= 1.06; else if (p.pos === 'RB' && rpg < 1.5) v *= 0.95;
    if ((p.pos === 'WR' || p.pos === 'TE') && rpg >= 5.5) v *= 1.05;
    // Needs: open starting spots matter more as the draft goes on
    const open = need[p.pos] > 0 || (FLEX_OK[p.pos] && need.FLEX > 0);
    const needW = strat === 'bpa' ? 0.5 : 1;
    if (open) v *= 1 + needW * (0.08 + 0.02 * round);
    else if (cnt[p.pos] >= s.starters[p.pos] + 2) v *= 0.82;
    // Must fill: when picks run out, only open spots count
    if (picksLeft <= need.total && !open) return -Infinity;
    // Don't hoard a backup at a position the rest of the league still needs to fill
    if (!open && ctx.scarce && ctx.scarce[p.pos] <= 2) return -Infinity;
    // Strategy
    const early = round <= 5;
    if (strat === 'zeroRB') { if (p.pos === 'RB' && early) v *= 0.55; if (p.pos === 'WR' && early) v *= 1.15; if (p.pos === 'TE' && round <= 6) v *= 1.1; }
    if (strat === 'heroRB') { if (p.pos === 'RB' && round <= 2 && cnt.RB === 0) v *= 1.3; else if (p.pos === 'RB' && round <= 6) v *= 0.62; if (p.pos === 'WR' && round <= 7) v *= 1.12; }
    if (strat === 'robustRB') { if (p.pos === 'RB' && round <= 4) v *= 1.25; if (p.pos === 'WR' && round <= 3) v *= 0.9; }
    if (strat === 'zeroWR') { if (p.pos === 'WR' && early) v *= 0.6; if ((p.pos === 'RB' || p.pos === 'TE') && early) v *= 1.15; }
    // ADP: the market. Conservative teams won't reach; aggressive ones do.
    const reach = market(p) - pickNo; // positive = taking him earlier than his ADP
    const tol = strat === 'aggressive' ? 14 : strat === 'conservative' ? 2 : strat === 'bpa' ? 10 : 5;
    if (reach > tol) v *= Math.max(0.3, 1 - (reach - tol) * (strat === 'conservative' ? 0.045 : strat === 'aggressive' ? 0.018 : 0.028));
    if (reach < -6) v *= 1 + Math.min(0.2, (-reach - 6) * 0.01); // falling past his ADP
    // Positional runs: when three of the last four picks were one position, others join in
    const run = recent.filter((x) => x === p.pos).length;
    if (run >= 3 && open) v *= 1.08;
    // Luck: aggressive drafters are wilder
    const noise = strat === 'aggressive' ? 0.22 : strat === 'bpa' ? 0.06 : strat === 'conservative' ? 0.08 : 0.12;
    v *= 1 + (r() * 2 - 1) * noise;
    return v;
  }
  function chooseAI(state, pool, teamIdx, stratOverride) {
    const s = state.settings, c = current(state), avail = available(state, pool);
    const mine = rosters(state, pool)[teamIdx];
    const {need, cnt, total} = needs(mine, s);
    const picksLeft = s.rounds - mine.length;
    const r = rngFor(state.seed, state.picks.length);
    const recent = state.picks.slice(-4).map((id) => { const p = pool.find((x) => x.id === id); return p ? p.pos : ''; });
    const scarce = leagueSlack(state, pool, avail);
    const strat = stratOverride || state.strategies[teamIdx];
    const ctx = {s, team: teamIdx, strat: strat === 'user' ? 'balanced' : strat, round: c.round, pickNo: c.overall, need: Object.assign({total}, need), cnt, picksLeft, recent, r, scarce};
    // Look at the realistic part of the board: the best ~40 by market and by our ranking
    const cand = avail.slice().sort((a, b) => market(a) - market(b)).slice(0, 40);
    avail.slice().sort((a, b) => a.rank - b.rank).slice(0, 25).forEach((p) => { if (!cand.includes(p)) cand.push(p); });
    if (picksLeft <= total + 1) avail.forEach((p) => { if (!cand.includes(p) && (need[p.pos] > 0)) cand.push(p); });
    let best = null, bv = -Infinity;
    for (const p of cand) { const v = scorePlayer(p, ctx); if (v > bv) { bv = v; best = p; } }
    if (!best) best = avail.sort((a, b) => a.rank - b.rank).find((p) => cnt[p.pos] < posCap(s, p.pos)) || avail[0];
    return best;
  }
  // Players left at each position minus the starting spots still open across the league.
  function leagueSlack(state, pool, avail) {
    const s = state.settings, R = rosters(state, pool), out = {};
    POSITIONS.forEach((pos) => { out[pos] = avail.filter((p) => p.pos === pos).length - R.reduce((a, r) => a + needs(r, s).need[pos], 0); });
    return out;
  }
  function makePick(state, playerId) {
    if (state.done) throw new Error('draft is over');
    if (state.picks.includes(playerId)) throw new Error('already drafted');
    const next = Object.assign({}, state, {picks: state.picks.concat([playerId])});
    next.done = next.picks.length >= next.settings.teams * next.settings.rounds;
    if (next.done) next.completedAt = Date.now();
    return next;
  }
  // Let the AI pick until it's the user's turn (or the draft ends). autoUser also picks for the user.
  function runAI(state, pool, opts) {
    let st = state; const max = (opts && opts.max) || Infinity; let n = 0;
    while (!st.done && n < max) {
      const c = current(st);
      if (c.team === st.settings.slot - 1 && !(opts && opts.autoUser)) break;
      const p = chooseAI(st, pool, c.team, c.team === st.settings.slot - 1 ? 'balanced' : null);
      st = makePick(st, p.id); n++;
    }
    return st;
  }
  // Undo: back to just before the user's most recent pick.
  function undo(state) {
    const order = snakeOrder(state.settings.teams, state.settings.rounds);
    for (let k = state.picks.length - 1; k >= 0; k--) if (order[k].team === state.settings.slot - 1) return Object.assign({}, state, {picks: state.picks.slice(0, k), done: false, completedAt: undefined});
    return state;
  }

  // Recommendations for the user, from the real board and roster.
  function recommend(state, pool) {
    const s = state.settings, c = current(state); if (!c) return null;
    const avail = available(state, pool), mine = rosters(state, pool)[s.slot - 1];
    const {need, cnt, total} = needs(mine, s), picksLeft = s.rounds - mine.length;
    const ctx = {s, team: s.slot - 1, strat: 'balanced', round: c.round, pickNo: c.overall, need: Object.assign({total}, need), cnt, picksLeft, recent: [], r: () => 0.5, scarce: leagueSlack(state, pool, avail)};
    const scored = avail.map((p) => ({p, v: scorePlayer(p, ctx)})).filter((x) => x.v > -Infinity).sort((a, b) => b.v - a.v);
    const top = scored.slice(0, 3).map((x) => x.p);
    const bestBy = {}; POSITIONS.forEach((pos) => { bestBy[pos] = avail.filter((p) => p.pos === pos).sort((a, b) => a.rank - b.rank)[0] || null; });
    const bestOverall = avail.slice().sort((a, b) => a.rank - b.rank)[0] || null;
    const values = avail.filter((p) => market(p) < c.overall - 2).sort((a, b) => market(a) - market(b)).slice(0, 4);
    // Scarcity: starter-quality players left at a position versus teams that still need one
    const allR = rosters(state, pool), N = s.teams;
    const scarcity = ['QB', 'RB', 'WR', 'TE'].filter((pos) => s.starters[pos] || (FLEX_OK[pos] && s.starters.FLEX)).map((pos) => {
      const goodLine = pos === 'QB' || pos === 'TE' ? N : Math.round(N * (s.starters[pos] + s.starters.FLEX / 2) * 1.0);
      const good = avail.filter((p) => p.pos === pos && p.pos_rank <= goodLine + 4).length;
      const demand = allR.reduce((a, r) => a + needs(r, s).need[pos], 0);
      return {pos, good, demand, ratio: demand ? good / demand : 9};
    }).sort((a, b) => a.ratio - b.ratio);
    const ins = insights(mine, need, cnt, scarcity, avail, c, s, userNextPick(state));
    return {top, bestBy, bestOverall, values, scarcity, insights: ins, need, cnt};
  }
  function insights(mine, need, cnt, scarcity, avail, c, s, nextUser) {
    const out = [];
    const tight = scarcity.find((x) => x.ratio < 1.3 && (need[x.pos] > 0 || (FLEX_OK[x.pos] && need.FLEX > 0)));
    const have = ['QB', 'RB', 'WR', 'TE'].filter((p) => cnt[p]).map((p) => cnt[p] + ' ' + p + (cnt[p] > 1 ? 's' : '')).join(', ');
    if (tight) out.push((have ? 'You have ' + have + '. ' : '') + 'Only ' + tight.good + ' starter-level ' + tight.pos + 's are left for ' + tight.demand + ' open ' + tight.pos + ' spots across the league. Consider a ' + tight.pos + ' with this pick.');
    const open = ['QB', 'RB', 'WR', 'TE'].filter((p) => need[p] > 0);
    if (!tight && open.length) out.push('Open starting spots: ' + open.map((p) => need[p] + ' ' + p).join(', ') + (need.FLEX ? ', ' + need.FLEX + ' FLEX' : '') + '.');
    if (nextUser && nextUser.overall !== c.overall) {
      const gap = nextUser.overall - c.overall;
      if (gap > 0) {
        const gone = avail.filter((p) => market(p) < nextUser.overall).length;
        out.push('Your next pick is ' + gap + ' picks away; about ' + gone + ' of the players on the board are usually gone by then.');
      }
    } else if (nextUser && nextUser.overall === c.overall) {
      const after = snakeAfter(c, s);
      if (after) out.push('After this pick you wait ' + after + ' picks, so take the player you would least like to lose.');
    }
    const te = avail.filter((p) => p.pos === 'TE' && p.pos_rank <= 6).length;
    if (need.TE && te <= 2 && c.round <= 8) out.push('Only ' + te + ' of the top-6 tight ends are left. In Full PPR a high-target tight end is a big edge.');
    return out.slice(0, 3);
  }
  function snakeAfter(c, s) { // picks until this team picks again
    const order = snakeOrder(s.teams, s.rounds);
    for (let k = c.overall; k < order.length; k++) if (order[k].team === c.team) return order[k].overall - c.overall;
    return 0;
  }

  // Grades after the draft. All estimates, based on 2026 production at Full PPR.
  function grade(state, pool) {
    const s = state.settings, R = rosters(state, pool), L = R.map((r) => lineup(r, s));
    const pts = L.map((l) => l.starterPts + l.bench.slice().sort((a, b) => b.est17 - a.est17).slice(0, 3).reduce((a, p) => a + p.est17 * 0.12, 0));
    const u = s.slot - 1, sorted = pts.map((v, i) => ({v, i})).sort((a, b) => b.v - a.v), place = sorted.findIndex((x) => x.i === u) + 1;
    const avg = pts.reduce((a, b) => a + b, 0) / pts.length, sd = Math.sqrt(pts.reduce((a, b) => a + (b - avg) * (b - avg), 0) / pts.length) || 1;
    const z = (pts[u] - avg) / sd;
    const letter = (zz) => zz >= 1.4 ? 'A+' : zz >= 0.9 ? 'A' : zz >= 0.5 ? 'B+' : zz >= 0.15 ? 'B' : zz >= -0.2 ? 'B-' : zz >= -0.55 ? 'C+' : zz >= -0.9 ? 'C' : zz >= -1.3 ? 'D' : 'F';
    const mine = R[u], order = snakeOrder(s.teams, s.rounds);
    // Position grades: this team's starters at a position against the league's
    const posGrades = ['QB', 'RB', 'WR', 'TE', 'K', 'DST'].filter((p) => s.starters[p] || (FLEX_OK[p] && s.starters.FLEX)).map((pos) => {
      const val = L.map((l) => l.slots.filter((x) => x.player && (x.slot === pos || (x.slot === 'FLEX' && x.player.pos === pos))).reduce((a, x) => a + x.player.est17, 0));
      const m = val.reduce((a, b) => a + b, 0) / val.length, d = Math.sqrt(val.reduce((a, b) => a + (b - m) * (b - m), 0) / val.length) || 1;
      return {pos, grade: letter((val[u] - m) / d), pts: Math.round(val[u]), avg: Math.round(m)};
    });
    const withAdp = mine.filter((p) => p.pos !== 'K' && p.pos !== 'DST').map((p) => ({p, diff: market(p) - p.pick, mkt: Math.round(market(p))}));
    const bestValue = withAdp.slice().sort((a, b) => a.diff - b.diff)[0];
    const reach = withAdp.slice().sort((a, b) => b.diff - a.diff)[0];
    // Passed over: at each of your picks, the best-ranked player you left who was clearly better than your pick
    const passed = [];
    mine.forEach((p) => {
      const taken = new Set(state.picks.slice(0, p.pick - 1));
      if (p.pos === 'K' || p.pos === 'DST') return;
      const alt = pool.filter((x) => !taken.has(x.id) && x.id !== p.id && x.pos !== 'K' && x.pos !== 'DST' && x.rank < p.rank - 8).sort((a, b) => a.rank - b.rank)[0];
      if (alt) passed.push({pick: p, alt});
    });
    passed.sort((a, b) => (a.alt.rank - a.pick.rank) - (b.alt.rank - b.pick.rank));
    const cnt = {}; POSITIONS.forEach((pp) => { cnt[pp] = mine.filter((x) => x.pos === pp).length; });
    const weak = posGrades.filter((g) => /^[CDF]/.test(g.grade)).map((g) => g.pos);
    const lu = L[u];
    if (lu.slots.some((x) => !x.player)) weak.push('empty starting spot');
    return {letter: letter(z), place, teams: s.teams, pts: Math.round(pts[u]), leagueAvg: Math.round(avg), posGrades, bestValue, reach, passed: passed.slice(0, 3), counts: cnt, weak, lineup: lu, allPts: pts.map(Math.round)};
  }

  const api = {market, POSITIONS, DEFAULTS, STRATEGIES, snakeOrder, normalizeSettings, validate, posCap, lineup, needs, createDraft, rosters, available, current, isUserTurn, userNextPick, chooseAI, makePick, runAI, undo, recommend, grade, starterCount, rng};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MockEngine = api;
})(typeof window !== 'undefined' ? window : this);
