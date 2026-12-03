// 2027 Mock Draft: setup, draft room, results and history. The draft logic lives in mockengine.js.
(() => {
  const E = window.MockEngine;
  const KEY_CUR = 'dnfl-mock-current', KEY_HIST = 'dnfl-mock-history', KEY_SET = 'dnfl-mock-settings';
  const POS_ORDER = ['QB', 'RB', 'WR', 'TE', 'DST', 'K'];
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const btn = (cls, txt, fn) => { const b = el('button', 'mk-btn ' + (cls || ''), txt); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; };
  const store = {
    get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const posTag = (pos) => el('span', 'mk-pos p-' + pos, pos);
  const fmt1 = (v) => (v == null ? '—' : (Math.round(v * 10) / 10).toString());
  const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const short = (name) => { const p = name.split(' '); return p.length > 1 && !/D\/ST/.test(name) ? p[0][0] + '. ' + p.slice(1).join(' ') : name.replace(' D/ST', ' DST'); };
  const useCap = (name) => (window.claude && typeof window.claude.use === 'function' ? window.claude.use(name).catch(() => null) : Promise.resolve(null));

  dash.draw('mk-app', {
    mount(root) {
      const st = {view: 'setup', draft: null, pool: [], byId: new Map(), timer: 0, paused: false, filters: {pos: 'ALL', team: '', show: 'avail', q: '', sort: 'rank'}, sel: null, boardMode: null, tab: 'players', confirm: '', history: [], db: null, uid: null, reviewing: false};
      st.settings = E.normalizeSettings(store.get(KEY_SET) || {});
      st.wrap = el('div', 'mk-wrap');
      root.replaceChildren(st.wrap);
      st.root = root;

      // ---------- persistence ----------
      st.saveCur = () => store.set(KEY_CUR, st.draft && !st.draft.done && !st.reviewing ? st.draft : null);
      st.loadHistory = async () => {
        const local = store.get(KEY_HIST) || [];
        let remote = [];
        try {
          const db = await useCap('db'), user = await useCap('user');
          if (db && user) { const id = await user.id(); if (id) { st.db = db; st.uid = id; const snap = await db.collection('data/users/' + id).doc('mockdrafts').get(); if (snap.exists) remote = (snap.data().items || []); } }
        } catch (e) {}
        const seen = new Set(), all = [];
        remote.concat(local).forEach((h) => { if (h && !seen.has(h.id)) { seen.add(h.id); all.push(h); } });
        all.sort((a, b) => b.completedAt - a.completedAt);
        st.history = all.slice(0, 20);
        if (st.view === 'setup' || st.view === 'history') st.render();
      };
      st.saveHistory = async (entry) => {
        st.history = [entry].concat(st.history.filter((h) => h.id !== entry.id)).slice(0, 20);
        store.set(KEY_HIST, st.history);
        if (st.db && st.uid) { try { await st.db.collection('data/users/' + st.uid).doc('mockdrafts').set({items: st.history}); } catch (e) {} }
      };

      // ---------- data ----------
      st.setPool = (rows) => {
        st.pool = rows.map((r) => Object.assign({}, r, {id: +r.id, rank: +r.rank, pos_rank: +r.pos_rank, est17: +r.est17, vor: +r.vor, games26: +r.games26 || 0, pts26: +r.pts26 || 0, rec26: +r.rec26 || 0, tgt26: +r.tgt26 || 0, adp26: r.adp26 == null || r.adp26 === '' ? null : +r.adp26, age: r.age == null || r.age === '' ? null : +r.age})).filter((r) => r.id && r.name && r.pos);
        st.byId = new Map(st.pool.map((p) => [p.id, p]));
        const cur = store.get(KEY_CUR);
        if (!st.draft && cur && cur.picks && cur.picks.every((id) => st.byId.has(id))) st.resumable = cur;
        st.render();
      };

      // ---------- draft flow ----------
      st.stop = () => { clearTimeout(st.timer); st.timer = 0; };
      st.tick = () => {
        st.stop();
        const d = st.draft; if (!d || d.done || st.paused || st.reviewing) { st.renderRoom(); return; }
        if (E.isUserTurn(d) && !st.autoAll) { st.renderRoom(); return; }
        const c = E.current(d);
        const p = E.chooseAI(d, st.pool, c.team, c.team === d.settings.slot - 1 ? 'balanced' : null);
        st.draft = E.makePick(d, p.id); st.lastPick = p.id; st.saveCur();
        if (st.draft.done) { st.finish(); return; }
        st.renderRoom();
        st.timer = setTimeout(st.tick, st.autoAll ? 70 : (E.isUserTurn(st.draft) ? 0 : 260));
      };
      st.start = (settings) => {
        st.stop();
        const s = E.normalizeSettings(settings); store.set(KEY_SET, s); st.settings = s;
        const seed = (crypto && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 4294967295)) >>> 0;
        st.draft = E.createDraft(s, st.pool, seed); st.paused = false; st.autoAll = false; st.reviewing = false; st.sel = null; st.confirm = ''; st.resumable = null;
        st.filters = {pos: 'ALL', team: '', show: 'avail', q: '', sort: 'rank'}; st.tab = 'players'; st.boardMode = null; st.roundPinned = false;
        st.view = 'room'; st.saveCur(); st.render(); st.timer = setTimeout(st.tick, 400);
      };
      st.resume = () => { st.draft = st.resumable; st.settings = st.draft.settings; st.resumable = null; st.paused = false; st.autoAll = false; st.reviewing = false; st.view = 'room'; st.render(); st.timer = setTimeout(st.tick, 300); };
      st.userPick = (id) => {
        const d = st.draft; if (!d || d.done || !E.isUserTurn(d) || st.reviewing) return;
        if (d.picks.includes(id)) return;
        st.draft = E.makePick(d, id); st.lastPick = id; st.sel = null; st.saveCur();
        if (st.draft.done) { st.finish(); return; }
        st.renderRoom(); st.timer = setTimeout(st.tick, 350);
      };
      st.finish = () => {
        st.stop(); st.autoAll = false; store.set(KEY_CUR, null);
        const d = st.draft, g = E.grade(d, st.pool);
        const entry = {id: d.seed + '-' + d.startedAt, completedAt: d.completedAt || Date.now(), season: 2027, scoring: 'Full PPR', teams: d.settings.teams, slot: d.settings.slot, rounds: d.settings.rounds, starters: d.settings.starters, seed: d.seed, strategies: d.strategies, picks: d.picks, startedAt: d.startedAt, grade: g.letter, place: g.place, pts: g.pts};
        st.saveHistory(entry);
        st.view = 'results'; st.render();
      };
      st.fromHistory = (h) => {
        const s = E.normalizeSettings({teams: h.teams, slot: h.slot, rounds: h.rounds, starters: h.starters});
        return {v: 1, settings: s, seed: h.seed, strategies: h.strategies, picks: h.picks.filter((id) => st.byId.has(id)), startedAt: h.startedAt, completedAt: h.completedAt, done: true};
      };

      // ---------- views ----------
      st.render = () => {
        if (!st.pool.length) { st.wrap.replaceChildren(el('p', 'mk-note', 'Loading the player pool…')); return; }
        if (st.view === 'room') st.buildRoom();
        else if (st.view === 'results') st.wrap.replaceChildren(st.results());
        else if (st.view === 'history') st.wrap.replaceChildren(st.historyView());
        else st.wrap.replaceChildren(st.setup());
      };

      // Setup screen
      st.setup = () => {
        const s = st.settings, box = el('div', 'mk-setup');
        if (st.resumable) {
          const r = st.resumable, c = E.current(r);
          const ban = el('div', 'mk-banner');
          ban.append(el('span', null, 'You have a draft in progress: ' + r.settings.teams + ' teams, pick ' + r.settings.slot + (c ? ', round ' + c.round + ', pick ' + c.overall : '') + '.'), btn('mk-gold', 'Resume draft', st.resume), btn('mk-ghost', 'Discard it', () => { store.set(KEY_CUR, null); st.resumable = null; st.render(); }));
          box.append(ban);
        }
        const grid = el('div', 'mk-form');
        const row = (label, ctl, hint) => { const r = el('div', 'mk-row'); const l = el('div', 'mk-label', label); r.append(l, ctl); if (hint) r.append(el('div', 'mk-hint', hint)); grid.append(r); };
        const chips = (vals, cur, fn, fmt) => { const g = el('div', 'mk-chips'); vals.forEach((v) => { const b = btn('mk-chip', fmt ? fmt(v) : String(v), () => fn(v)); b.setAttribute('aria-pressed', String(v === cur)); g.append(b); }); return g; };
        const set = (p) => { st.settings = E.normalizeSettings(Object.assign({}, st.settings, p)); store.set(KEY_SET, st.settings); st.render(); };
        row('Season', el('div', 'mk-fixed', '2027 NFL season'), 'Rankings use 2026 production: 2027 projections and ADP are not published yet.');
        row('Scoring', el('div', 'mk-fixed', 'Full PPR · 1 point per reception'), 'Fixed for every mock draft.');
        row('Teams', chips([8, 10, 12, 14, 16], s.teams, (v) => set({teams: v, slot: Math.min(s.slot, v)})));
        const slotWrap = el('div', 'mk-slot');
        const sel = el('select', 'mk-select'); sel.setAttribute('aria-label', 'Draft position');
        for (let i = 1; i <= s.teams; i++) { const o = new Option('Pick ' + i, String(i)); sel.append(o); }
        sel.value = String(s.slot); sel.addEventListener('change', () => set({slot: +sel.value}));
        slotWrap.append(sel, btn('mk-ghost', 'Randomize', () => set({slot: 1 + Math.floor(Math.random() * s.teams)})));
        row('Draft position', slotWrap, 'Snake draft: the order reverses every round.');
        row('Rounds', chips([10, 12, 15, 16], s.rounds, (v) => set({rounds: v})));
        const ros = el('div', 'mk-roster-set');
        ['QB', 'RB', 'WR', 'TE', 'FLEX', 'DST', 'K'].forEach((p) => {
          const c = el('div', 'mk-step'); c.append(el('span', 'mk-step-l', p));
          const minus = btn('mk-step-b', '−', () => set({starters: Object.assign({}, s.starters, {[p]: s.starters[p] - 1})})); minus.setAttribute('aria-label', 'Fewer ' + p); minus.disabled = s.starters[p] <= 0;
          const plus = btn('mk-step-b', '+', () => set({starters: Object.assign({}, s.starters, {[p]: s.starters[p] + 1})})); plus.setAttribute('aria-label', 'More ' + p); plus.disabled = s.starters[p] >= 4;
          c.append(minus, el('b', 'mk-step-v', String(s.starters[p])), plus); ros.append(c);
        });
        const bench = s.rounds - E.starterCount(s.starters);
        row('Starting lineup', ros, 'FLEX takes a RB, WR or TE. Bench: ' + Math.max(0, bench) + ' spots (rounds minus starters).');
        box.append(grid);
        const err = E.validate(s);
        const go = el('div', 'mk-go');
        const sb = btn('mk-gold mk-big', 'Start mock draft', () => { if (!E.validate(st.settings)) st.start(st.settings); }); sb.disabled = !!err;
        go.append(sb);
        if (err) go.append(el('span', 'mk-err', err));
        if (st.history.length) go.append(btn('mk-ghost', 'Mock draft history (' + st.history.length + ')', () => { st.view = 'history'; st.render(); }));
        box.append(go);
        box.append(st.dataNote());
        return box;
      };
      st.dataNote = () => {
        const d = dash.data('mock_players'), m = d.meta || [], upd = (m.find((x) => x.label === 'Updated') || {}).value;
        const p = el('p', 'mk-note', 'Player data: ESPN 2026 season through week 12, recalculated at Full PPR. ADP is from ESPN 2026 drafts. ' + st.pool.length + ' players' + (upd ? ', updated ' + new Date(upd).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}) : '') + '. 2027 rookies join once data exists.');
        return p;
      };

      // Draft room: built once per visit, then its parts are redrawn after every pick
      st.buildRoom = () => {
        const R = {};
        R.top = el('div', 'mk-top');
        R.status = el('div', 'mk-status');
        R.ctrl = el('div', 'mk-ctrl');
        R.top.append(R.status, R.ctrl);
        R.confirm = el('div', 'mk-confirm'); R.confirm.hidden = true;
        R.tabs = el('div', 'mk-mtabs');
        [['players', 'Players'], ['board', 'Board'], ['team', 'My team']].forEach(([k, l]) => { const b = btn('mk-mtab', l, () => { st.tab = k; st.renderRoom(); }); b.dataset.k = k; R.tabs.append(b); });
        R.grid = el('div', 'mk-room');
        // A: players
        R.left = el('section', 'mk-col mk-players'); R.left.append(el('h3', 'mk-h', 'Available players'));
        const f = el('div', 'mk-filters');
        R.posChips = el('div', 'mk-chips');
        ['ALL', 'QB', 'RB', 'WR', 'TE', 'DST', 'K'].forEach((p) => { const b = btn('mk-chip', p === 'ALL' ? 'All' : p, () => { st.filters.pos = p; st.renderPlayers(); }); b.dataset.pos = p; R.posChips.append(b); });
        R.search = el('input', 'mk-input'); R.search.type = 'search'; R.search.placeholder = 'Search players'; R.search.setAttribute('aria-label', 'Search players'); R.search.value = st.filters.q;
        R.search.addEventListener('input', () => { st.filters.q = R.search.value; st.renderPlayers(); });
        R.team = el('select', 'mk-select'); R.team.setAttribute('aria-label', 'NFL team');
        R.team.append(new Option('All teams', ''), ...[...new Set(st.pool.map((p) => p.team))].filter((t) => t !== 'FA').sort().map((t) => new Option(t, t)));
        R.team.value = st.filters.team; R.team.addEventListener('change', () => { st.filters.team = R.team.value; st.renderPlayers(); });
        R.show = el('select', 'mk-select'); R.show.setAttribute('aria-label', 'Which players');
        R.show.append(new Option('Available', 'avail'), new Option('Drafted', 'drafted'), new Option('All players', 'all'));
        R.show.value = st.filters.show; R.show.addEventListener('change', () => { st.filters.show = R.show.value; st.renderPlayers(); });
        R.sort = el('select', 'mk-select'); R.sort.setAttribute('aria-label', 'Sort by');
        R.sort.append(new Option('Sort: Rank', 'rank'), new Option('Sort: Position rank', 'pos_rank'), new Option('Sort: ADP 2026', 'adp'), new Option('Sort: 2026 points', 'pts'), new Option('Sort: 2027 projection', 'proj'));
        R.sort.value = st.filters.sort; R.sort.addEventListener('change', () => { st.filters.sort = R.sort.value; st.renderPlayers(); });
        const f2 = el('div', 'mk-frow'); f2.append(R.search, R.team, R.show, R.sort);
        f.append(R.posChips, f2);
        R.detail = el('div', 'mk-detail'); R.detail.hidden = true;
        R.listHead = el('div', 'mk-lhead');
        ['#', 'Player', 'Pos rk', 'ADP 26', '2026 pts', 'Proj 27', ''].forEach((t) => R.listHead.append(el('span', null, t)));
        R.list = el('div', 'mk-list');
        R.left.append(f, R.detail, R.listHead, R.list);
        // B: board
        R.mid = el('section', 'mk-col mk-boardcol');
        const bh = el('div', 'mk-bhead'); bh.append(el('h3', 'mk-h', 'Draft board'));
        R.boardToggle = el('div', 'mk-chips');
        [['round', 'By round'], ['full', 'Grid'], ['mine', 'My picks']].forEach(([k, l]) => { const b = btn('mk-chip', l, () => { st.boardMode = k; st.renderBoard(); }); b.dataset.k = k; R.boardToggle.append(b); });
        bh.append(R.boardToggle); R.board = el('div', 'mk-board'); R.mid.append(bh, R.board);
        // C: roster and tips
        R.right = el('section', 'mk-col mk-side');
        R.recs = el('div', 'mk-recs'); R.more = el('div', 'mk-more'); R.roster = el('div', 'mk-rosterbox');
        R.right.append(R.recs, R.more, R.roster);
        R.grid.append(R.left, R.mid, R.right);
        st.R = R;
        st.wrap.replaceChildren(R.top, R.confirm, R.tabs, R.grid);
        st.renderRoom();
      };
      st.renderRoom = () => {
        if (st.view !== 'room' || !st.R) return;
        const R = st.R, d = st.draft, c = E.current(d), mine = d.settings.slot - 1, my = E.isUserTurn(d) && !d.done;
        st.narrow = (st.root.clientWidth || 999) < 700;
        if (!st.boardMode) st.boardMode = st.narrow ? 'round' : 'full';
        st.wrap.classList.toggle('mk-myturn', my && !st.reviewing);
        st.wrap.classList.toggle('mk-narrow', st.narrow);
        // status
        R.status.replaceChildren();
        if (st.reviewing || d.done) R.status.append(el('b', 'mk-clock', 'Draft complete'), el('span', null, 'Review the full board'));
        else {
          const who = c.team === mine ? 'You are on the clock' : 'Team ' + (c.team + 1) + ' is picking (' + E.STRATEGIES[d.strategies[c.team]].name + ')';
          R.status.append(el('b', 'mk-clock' + (my ? ' me' : ''), who), el('span', null, 'Round ' + c.round + ' of ' + d.settings.rounds + ' · pick ' + c.overall + ' of ' + d.settings.teams * d.settings.rounds));
          const nx = E.userNextPick(d);
          if (nx && !my) R.status.append(el('span', 'mk-next', 'Your next pick: ' + nx.overall + ' (in ' + (nx.overall - c.overall) + ')'));
          if (st.paused) R.status.append(el('span', 'mk-paused', 'Paused'));
          const lp = st.lastPick && st.byId.get(st.lastPick), lk = lp ? d.picks.indexOf(lp.id) : -1;
          if (lp && lk >= 0) { const lo = E.snakeOrder(d.settings.teams, d.settings.rounds)[lk]; const t = el('span', 'mk-lastp'); t.append(document.createTextNode('Last pick: '), posTag(lp.pos), document.createTextNode(' ' + lp.name + ' · ' + (lo.team === mine ? 'you' : 'T' + (lo.team + 1)))); R.status.append(t); }
        }
        // controls
        R.ctrl.replaceChildren();
        if (st.reviewing || d.done) { R.ctrl.append(btn('mk-ghost', 'Back to results', () => { st.view = 'results'; st.render(); })); }
        else {
          R.ctrl.append(btn('mk-ghost', st.paused ? 'Resume' : 'Pause', () => { st.paused = !st.paused; if (!st.paused) st.timer = setTimeout(st.tick, 150); else st.stop(); st.renderRoom(); }));
          const u = btn('mk-ghost', st.narrow ? 'Undo' : 'Undo my pick', () => { st.stop(); st.draft = E.undo(st.draft); st.saveCur(); st.paused = false; st.renderRoom(); });
          u.disabled = !d.picks.some((id, k) => E.snakeOrder(d.settings.teams, d.settings.rounds)[k].team === mine);
          R.ctrl.append(u, btn('mk-ghost', st.narrow ? 'Auto' : 'Auto-finish', () => { st.autoAll = true; st.paused = false; st.tick(); }), btn('mk-ghost mk-danger', 'Restart', () => { st.confirm = 'restart'; st.renderRoom(); }));
        }
        R.confirm.hidden = st.confirm !== 'restart';
        if (st.confirm === 'restart') {
          R.confirm.replaceChildren(el('span', null, 'Restart this mock draft? Your picks so far are lost.'), btn('mk-gold', 'Yes, restart', () => { st.confirm = ''; st.start(d.settings); }), btn('mk-ghost', 'Keep drafting', () => { st.confirm = ''; st.renderRoom(); }));
        }
        R.tabs.querySelectorAll('.mk-mtab').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === st.tab)));
        R.grid.dataset.tab = st.tab;
        st.renderPlayers(); st.renderBoard(); st.renderSide();
      };
      const sortKey = {rank: (p) => p.rank, pos_rank: (p) => p.pos_rank * 10 + POS_ORDER.indexOf(p.pos), adp: (p) => p.adp26 || 999, pts: (p) => -p.pts26, proj: (p) => p.rank};
      st.renderPlayers = () => {
        const R = st.R, d = st.draft, F = st.filters, taken = new Set(d.picks), my = E.isUserTurn(d) && !d.done && !st.reviewing;
        R.posChips.querySelectorAll('.mk-chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pos === F.pos)));
        const q = F.q.trim().toLowerCase();
        let rows = st.pool.filter((p) => (F.pos === 'ALL' || p.pos === F.pos) && (!F.team || p.team === F.team) && (F.show === 'all' || (F.show === 'avail' ? !taken.has(p.id) : taken.has(p.id))) && (!q || p.name.toLowerCase().includes(q)));
        rows.sort((a, b) => sortKey[F.sort](a) - sortKey[F.sort](b));
        const keepScroll = R.list.scrollTop;
        R.list.replaceChildren(...rows.slice(0, 200).map((p) => {
          const r = el('div', 'mk-prow' + (taken.has(p.id) ? ' gone' : '') + (st.sel === p.id ? ' sel' : ''));
          r.tabIndex = 0;
          const nm = el('span', 'mk-pname'); nm.append(el('b', null, p.name)); const sub = el('small', null, null); sub.append(posTag(p.pos), document.createTextNode(' ' + p.team + (p.injury ? ' · ' : '')), p.injury ? el('i', 'mk-inj', p.injury) : ''); nm.append(sub);
          nm.append(el('small', 'mk-pmeta', p.pos + p.pos_rank + ' · ADP ' + (p.adp26 ? Math.round(p.adp26) : '—') + ' · ' + Math.round(p.pts26) + " pts '26"));
          r.append(el('span', 'mk-rk', String(p.rank)), nm, el('span', 'mk-num', p.pos + p.pos_rank), el('span', 'mk-num', p.adp26 ? fmt1(p.adp26) : '—'), el('span', 'mk-num', fmt1(p.pts26)), el('span', 'mk-num dim', '—'));
          const b = btn('mk-draft', taken.has(p.id) ? 'Taken' : 'Draft', (e) => { e.stopPropagation(); st.userPick(p.id); });
          b.disabled = !my || taken.has(p.id); r.append(b);
          r.addEventListener('click', () => { st.sel = st.sel === p.id ? null : p.id; st.renderPlayers(); });
          r.addEventListener('keydown', (e) => { if (e.key === 'Enter') { st.sel = st.sel === p.id ? null : p.id; st.renderPlayers(); } });
          return r;
        }));
        if (!rows.length) R.list.append(el('p', 'mk-note', 'No players match these filters.'));
        R.list.scrollTop = keepScroll;
        // detail
        const p = st.sel && st.byId.get(st.sel);
        R.detail.hidden = !p;
        if (p) {
          const t = taken.has(p.id), head = el('div', 'mk-dhead');
          const ti = el('div'); ti.append(el('b', 'mk-dname', p.name)); const sub = el('div', 'mk-dsub'); sub.append(posTag(p.pos), document.createTextNode(' ' + p.team + (p.age ? ' · age ' + p.age : '') + (p.injury ? ' · injury: ' + p.injury : ''))); ti.append(sub);
          head.append(ti, btn('mk-ghost mk-x', 'Close', () => { st.sel = null; st.renderPlayers(); }));
          const gpg = p.games26 ? p.rec26 / p.games26 : 0;
          const stats = el('div', 'mk-dstats');
          const cell = (k, v, cls) => { const c = el('div', 'mk-dcell' + (cls ? ' ' + cls : '')); c.append(el('span', null, k), el('b', null, v)); stats.append(c); };
          cell('2026 Full PPR points', fmt1(p.pts26)); cell('2026 games', String(p.games26)); cell('Points per game', fmt1(p.ppg26)); cell('2026 pace, 17 games', fmt1(p.est17));
          if (p.pos !== 'K' && p.pos !== 'DST') { cell('Receptions', String(p.rec26)); cell('Targets', String(p.tgt26)); cell('Receptions per game', fmt1(gpg)); }
          cell('Board rank', p.rank + ' (' + p.pos + p.pos_rank + ')'); cell('ESPN 2026 ADP', p.adp26 ? fmt1(p.adp26) : 'Undrafted'); cell('ESPN 2026 preseason rank', p.espn_rank26 ? String(p.espn_rank26) : '—');
          cell('2027 projection', 'Not published yet', 'dim');
          const act = el('div', 'mk-dact');
          if (t) { const k = d.picks.indexOf(p.id), o = E.snakeOrder(d.settings.teams, d.settings.rounds)[k]; act.append(el('span', 'mk-note', 'Drafted at pick ' + (k + 1) + ' by ' + (o.team === d.settings.slot - 1 ? 'you' : 'Team ' + (o.team + 1)) + '.')); }
          else { const b = btn('mk-gold', 'Draft ' + p.name, () => st.userPick(p.id)); b.disabled = !my; act.append(b); if (!my) act.append(el('span', 'mk-note', 'Wait for your pick.')); }
          R.detail.replaceChildren(head, stats, act, el('p', 'mk-fine', 'Historical: ESPN 2026 season through week 12, Full PPR. Pace and rank are estimates from 2026 production, not 2027 projections.'));
        }
      };
      st.renderBoard = () => {
        const R = st.R, d = st.draft, s = d.settings, order = E.snakeOrder(s.teams, s.rounds), mine = s.slot - 1, c = E.current(d), nx = E.userNextPick(d);
        R.boardToggle.querySelectorAll('.mk-chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === st.boardMode)));
        if (st.boardMode === 'round') {
          const cr = c ? c.round : s.rounds;
          if (!st.roundPinned || st.boardRound == null) st.boardRound = cr;
          const rd = Math.min(s.rounds, Math.max(1, st.boardRound));
          const nav = el('div', 'mk-rnav');
          const prev = btn('mk-ghost mk-rbtn', '‹', () => { st.boardRound = rd - 1; st.roundPinned = true; st.renderBoard(); }); prev.disabled = rd <= 1; prev.setAttribute('aria-label', 'Previous round');
          const next = btn('mk-ghost mk-rbtn', '›', () => { st.boardRound = rd + 1; st.roundPinned = true; st.renderBoard(); }); next.disabled = rd >= s.rounds; next.setAttribute('aria-label', 'Next round');
          const lbl = el('b', 'mk-rlabel', 'Round ' + rd + ' of ' + s.rounds);
          nav.append(prev, lbl, next);
          if (st.roundPinned && rd !== cr && c) nav.append(btn('mk-ghost mk-rnow', 'Back to now', () => { st.roundPinned = false; st.renderBoard(); }));
          const list = el('div', 'mk-rlist');
          order.filter((o) => o.round === rd).forEach((o) => {
            const k = o.overall - 1, id = d.picks[k], p = id && st.byId.get(id), me = o.team === mine;
            const row = el('div', 'mk-rrow' + (me ? ' me' : '') + (p ? ' p-' + p.pos : '') + (c && c.overall === o.overall ? ' now' : '') + (id && id === st.lastPick ? ' last' : ''));
            const who = el('span', 'mk-rwho'); who.append(el('b', null, me ? 'You' : 'T' + (o.team + 1)), el('small', null, me ? 'Pick ' + s.slot : E.STRATEGIES[d.strategies[o.team]].name));
            row.append(el('span', 'mk-rno', String(o.overall)), who);
            if (p) { const n = el('span', 'mk-pname'); n.append(el('b', null, p.name)); const sm = el('small'); sm.append(posTag(p.pos), document.createTextNode(' ' + p.team)); n.append(sm); row.append(n); }
            else row.append(el('span', 'mk-note', c && c.overall === o.overall ? (me ? 'Your pick' : 'On the clock…') : me ? 'Your pick, coming up' : ''));
            list.append(row);
          });
          R.board.replaceChildren(nav, list); return;
        }
        if (st.boardMode === 'mine') {
          const list = el('div', 'mk-mylist');
          order.forEach((o, k) => {
            if (o.team !== mine) return;
            const id = d.picks[k], p = id && st.byId.get(id);
            const row = el('div', 'mk-myrow' + (c && c.overall === o.overall ? ' now' : '') + (p ? ' done' : ''));
            row.append(el('span', 'mk-num', 'R' + o.round + ' · ' + o.overall));
            if (p) { const n = el('span', 'mk-pname'); n.append(el('b', null, p.name)); const sm = el('small'); sm.append(posTag(p.pos), document.createTextNode(' ' + p.team)); n.append(sm); row.append(n); }
            else row.append(el('span', 'mk-note', c && c.overall === o.overall ? 'On the clock' : 'Upcoming'));
            list.append(row);
          });
          R.board.replaceChildren(list); return;
        }
        const tbl = el('div', 'mk-grid'); tbl.style.setProperty('--n', s.teams);
        const corner = el('div', 'mk-gh corner', 'Rd'); tbl.append(corner);
        for (let t = 0; t < s.teams; t++) { const h = el('div', 'mk-gh' + (t === mine ? ' me' : ''), t === mine ? 'You' : 'T' + (t + 1)); h.title = t === mine ? 'Your team' : 'Team ' + (t + 1) + ': ' + E.STRATEGIES[d.strategies[t]].name; tbl.append(h); }
        const cells = new Map(); order.forEach((o, k) => cells.set(o.round + ':' + o.team, k));
        for (let r = 1; r <= s.rounds; r++) {
          tbl.append(el('div', 'mk-gr', String(r)));
          for (let t = 0; t < s.teams; t++) {
            const k = cells.get(r + ':' + t), id = d.picks[k], p = id && st.byId.get(id);
            const cl = 'mk-cell' + (t === mine ? ' me' : '') + (p ? ' p-' + p.pos : '') + (c && c.overall === k + 1 ? ' now' : '') + (!p && nx && nx.overall === k + 1 && !(c && c.overall === k + 1) ? ' next' : '') + (id && id === st.lastPick ? ' last' : '');
            const cell = el('div', cl);
            if (p) { cell.append(el('b', null, short(p.name)), el('small', null, p.pos + ' · ' + p.team)); cell.title = (k + 1) + '. ' + p.name; }
            else cell.append(el('small', null, String(k + 1)));
            tbl.append(cell);
          }
        }
        const sc = R.board.querySelector('.mk-grid'); const keep = sc ? [R.board.scrollLeft, R.board.scrollTop] : null;
        R.board.replaceChildren(tbl);
        if (keep) { R.board.scrollLeft = keep[0]; R.board.scrollTop = keep[1]; }
        const now = tbl.querySelector('.mk-cell.now');
        if (now && !st.reviewing && st.tab !== 'players') { const bx = R.board.getBoundingClientRect(), nb = now.getBoundingClientRect(); if (nb.top < bx.top || nb.bottom > bx.bottom) R.board.scrollTop += nb.top - bx.top - bx.height / 2; }
      };
      st.renderSide = () => {
        const R = st.R, d = st.draft, s = d.settings, mine = E.rosters(d, st.pool)[s.slot - 1];
        // recommendations
        R.recs.replaceChildren(); R.more.replaceChildren();
        const rec = !d.done && !st.reviewing ? E.recommend(d, st.pool) : null;
        if (rec) {
          const my = E.isUserTurn(d);
          R.recs.append(el('h3', 'mk-h', my ? 'Your pick: suggestions' : 'Suggestions for your next pick'));
          const tops = el('div', 'mk-tops');
          rec.top.forEach((p, i) => {
            const why = [];
            if (rec.need[p.pos] > 0) why.push('fills ' + p.pos); else if ((p.pos === 'RB' || p.pos === 'WR' || p.pos === 'TE') && rec.need.FLEX > 0) why.push('fills FLEX');
            if (rec.bestOverall && rec.bestOverall.id === p.id) why.push('best on the board');
            const fall = Math.round(E.current(d).overall - E.market(p)); if (fall >= 3) why.push('falling ' + fall + ' picks');
            const rpg = p.games26 ? p.rec26 / p.games26 : 0; if (rpg >= 5) why.push(fmt1(rpg) + ' catches/game');
            const card = el('div', 'mk-top3'); card.tabIndex = 0;
            const n = el('div', 'mk-pname'); n.append(el('b', null, (i + 1) + '. ' + p.name)); const sm = el('small'); sm.append(posTag(p.pos), document.createTextNode(' ' + p.team + ' · rank ' + p.rank)); n.append(sm);
            card.append(n, el('span', 'mk-why', why.join(' · ') || 'strong value'));
            const b = btn('mk-draft', 'Draft', (e) => { e.stopPropagation(); st.userPick(p.id); }); b.disabled = !my; card.append(b);
            card.addEventListener('click', () => { st.sel = p.id; st.tab = 'players'; st.renderRoom(); });
            tops.append(card);
          });
          R.recs.append(tops);
          rec.insights.forEach((t) => R.recs.append(el('p', 'mk-insight', t)));
          const bb = el('div', 'mk-bestby');
          ['QB', 'RB', 'WR', 'TE'].forEach((pos) => { const p = rec.bestBy[pos]; if (!p) return; const r = el('div', 'mk-bb'); r.append(posTag(pos), el('span', null, short(p.name)), el('small', null, '#' + p.rank)); r.addEventListener('click', () => { st.sel = p.id; st.tab = 'players'; st.renderRoom(); }); bb.append(r); });
          R.more.replaceChildren(el('h3', 'mk-h mk-more-h', 'Draft insights'));
          R.more.append(el('div', 'mk-sub', 'Best available by position'), bb);
          if (rec.values.length) { const v = el('div', 'mk-values'); rec.values.forEach((p) => { const r = el('div', 'mk-bb'); r.append(posTag(p.pos), el('span', null, short(p.name)), el('small', null, 'market ' + Math.round(E.market(p)))); r.addEventListener('click', () => { st.sel = p.id; st.tab = 'players'; st.renderRoom(); }); v.append(r); }); R.more.append(el('div', 'mk-sub', 'Value: going later than usual'), v); }
          const sc = el('div', 'mk-scar');
          rec.scarcity.forEach((x) => { const r = el('div', 'mk-scrow'); const bar = el('span', 'mk-scbar'); const f = el('i'); f.style.width = Math.min(100, x.demand ? (x.good / Math.max(1, x.demand * 2)) * 100 : 100) + '%'; f.className = x.ratio < 1.3 ? 'tight' : x.ratio < 2 ? 'mid' : ''; bar.append(f); r.append(posTag(x.pos), bar, el('small', null, x.good + ' starters left · ' + x.demand + ' spots open')); sc.append(r); });
          R.more.append(el('div', 'mk-sub', 'Positional scarcity'), sc);
          R.more.append(el('p', 'mk-fine', 'Bye weeks for 2027 are not released yet, so bye conflicts are not checked.'));
        }
        // roster
        const lu = E.lineup(mine, s), nd = E.needs(mine, s);
        R.roster.replaceChildren(el('h3', 'mk-h', 'Your roster'));
        const counts = el('div', 'mk-counts');
        ['QB', 'RB', 'WR', 'TE', 'DST', 'K'].forEach((p) => { const c = el('span', 'mk-count'); c.append(posTag(p), el('b', null, String(nd.cnt[p] || 0))); counts.append(c); });
        R.roster.append(counts);
        const tbl = el('div', 'mk-lineup');
        lu.slots.forEach((x) => { const r = el('div', 'mk-lrow' + (x.player ? '' : ' empty')); r.append(el('span', 'mk-slotl', x.slot)); if (x.player) { r.append(el('span', null, x.player.name), el('small', null, x.player.pos + ' · ' + fmt1(x.player.est17))); } else r.append(el('span', 'mk-note', 'Empty')); tbl.append(r); });
        const benchN = Math.max(0, s.rounds - E.starterCount(s.starters));
        for (let i = 0; i < benchN; i++) { const p = lu.bench[i]; const r = el('div', 'mk-lrow bench' + (p ? '' : ' empty')); r.append(el('span', 'mk-slotl', 'BN')); if (p) r.append(el('span', null, p.name), el('small', null, p.pos + ' · ' + fmt1(p.est17))); else r.append(el('span', 'mk-note', 'Empty')); tbl.append(r); }
        R.roster.append(tbl);
        const left = s.rounds - mine.length;
        const summary = el('div', 'mk-rsum');
        summary.append(el('span', null, left + ' roster spot' + (left === 1 ? '' : 's') + ' left'), el('span', null, 'Starters: ' + Math.round(lu.starterPts) + ' pts on 2026 pace'));
        R.roster.append(summary);
        // strengths and weaknesses against the rest of the league so far
        if (mine.length >= 3) {
          const all = E.rosters(d, st.pool).map((r) => E.lineup(r, s));
          const sw = el('div', 'mk-sw');
          ['QB', 'RB', 'WR', 'TE'].forEach((pos) => {
            const val = all.map((l) => l.slots.filter((x) => x.player && (x.slot === pos || (x.slot === 'FLEX' && x.player.pos === pos))).reduce((a, x) => a + x.player.est17, 0));
            const avg = val.reduce((a, b) => a + b, 0) / val.length, me = val[s.slot - 1], diff = me - avg;
            const tag = el('span', 'mk-swtag ' + (diff > 25 ? 'up' : diff < -25 ? 'down' : ''), pos + (diff > 25 ? ' strength' : diff < -25 ? ' weak spot' : ' on par'));
            sw.append(tag);
          });
          R.roster.append(el('div', 'mk-sub', 'Compared with the other teams so far'), sw);
        }
        R.roster.append(el('p', 'mk-fine', 'Points are 2026 Full PPR production over a 17-game pace: an estimate, not a 2027 projection.'));
      };

      // Results
      st.results = () => {
        const d = st.draft, s = d.settings, g = E.grade(d, st.pool), box = el('div', 'mk-results');
        const hero = el('div', 'mk-hero');
        const gr = el('div', 'mk-grade g-' + g.letter[0], g.letter);
        const ht = el('div'); ht.append(el('h3', 'mk-h big', 'Your 2027 mock draft'), el('p', null, 'Pick ' + s.slot + ' of ' + s.teams + ' · ' + s.rounds + ' rounds · Full PPR'), el('p', 'mk-place', ord(g.place) + ' of ' + s.teams + ' by projected starting lineup · ' + g.pts + ' pts vs league average ' + g.leagueAvg));
        hero.append(gr, ht); box.append(hero);
        const pg = el('div', 'mk-pgrades'); g.posGrades.forEach((x) => { const c = el('div', 'mk-pg'); c.append(posTag(x.pos), el('b', 'g-' + x.grade[0], x.grade), el('small', null, x.pts + ' vs avg ' + x.avg)); pg.append(c); });
        box.append(el('div', 'mk-sub', 'Position grades'), pg);
        const cards = el('div', 'mk-cards');
        const card = (title, body) => { const c = el('div', 'mk-card'); c.append(el('div', 'mk-sub', title)); body.forEach((b) => c.append(b)); cards.append(c); };
        if (g.bestValue) card('Best value pick', [el('b', null, g.bestValue.p.name), el('p', null, 'Pick ' + g.bestValue.p.pick + ', usually goes around ' + g.bestValue.mkt + (g.bestValue.diff > 0 ? '' : ' (' + Math.round(-g.bestValue.diff) + ' picks later than usual)'))]);
        if (g.reach && g.reach.diff > 3) card('Biggest reach', [el('b', null, g.reach.p.name), el('p', null, 'Pick ' + g.reach.p.pick + ', usually goes around ' + g.reach.mkt + ' (' + Math.round(g.reach.diff) + ' picks early)')]);
        else card('Biggest reach', [el('p', null, 'No real reaches: every pick was close to where the player usually goes.')]);
        if (g.passed.length) card('Passed over', g.passed.map((x) => el('p', null, 'At pick ' + x.pick.pick + ' you took ' + x.pick.name + ' (#' + x.pick.rank + '); ' + x.alt.name + ' (#' + x.alt.rank + ') was still there.')));
        const bal = el('p', null, ['QB', 'RB', 'WR', 'TE', 'K', 'DST'].map((p) => g.counts[p] + ' ' + p).join(' · '));
        card('Positional balance', [bal]);
        card('Potential weaknesses', [el('p', null, g.weak.length ? g.weak.join(', ') + ' grade below the league.' : 'No position grades below a B-.')]);
        box.append(cards);
        const ros = el('div', 'mk-lineup wide');
        g.lineup.slots.forEach((x) => { const r = el('div', 'mk-lrow'); r.append(el('span', 'mk-slotl', x.slot)); if (x.player) r.append(el('span', null, x.player.name + ' (' + x.player.team + ')'), el('small', null, 'R' + x.player.round + ' · ' + fmt1(x.player.est17))); else r.append(el('span', 'mk-note', 'Empty')); ros.append(r); });
        g.lineup.bench.forEach((p) => { const r = el('div', 'mk-lrow bench'); r.append(el('span', 'mk-slotl', 'BN'), el('span', null, p.name + ' (' + p.pos + ', ' + p.team + ')'), el('small', null, 'R' + p.round + ' · ' + fmt1(p.est17))); ros.append(r); });
        box.append(el('div', 'mk-sub', 'Complete roster'), ros);
        box.append(el('p', 'mk-fine', 'Grades and points are estimates from 2026 Full PPR production, compared with the AI teams in this draft. They are not 2027 projections and do not guarantee how the season goes.'));
        const act = el('div', 'mk-go');
        act.append(btn('mk-gold', 'Run it again, same settings', () => st.start(s)), btn('mk-ghost', 'Change draft position', () => { st.settings = s; st.view = 'setup'; st.render(); }), btn('mk-ghost', 'Review full board', () => { st.reviewing = true; st.boardMode = null; st.roundPinned = true; st.boardRound = 1; st.tab = 'board'; st.view = 'room'; st.render(); }), btn('mk-ghost', 'Mock draft history', () => { st.view = 'history'; st.render(); }));
        box.append(act, el('p', 'mk-saved', 'Saved to your mock draft history.'));
        return box;
      };
      st.historyView = () => {
        const box = el('div', 'mk-history');
        const head = el('div', 'mk-go'); head.append(el('h3', 'mk-h', 'Mock draft history'), btn('mk-ghost', 'New mock draft', () => { st.view = 'setup'; st.render(); }));
        box.append(head);
        if (!st.history.length) box.append(el('p', 'mk-note', 'No completed mock drafts yet.'));
        const list = el('div', 'mk-hlist');
        st.history.forEach((h) => {
          const r = el('div', 'mk-hrow');
          const t = el('div'); t.append(el('b', null, new Date(h.completedAt).toLocaleString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'})), el('small', null, h.season + ' · Full PPR · ' + h.teams + ' teams · pick ' + h.slot + ' · ' + h.rounds + ' rounds'));
          r.append(el('span', 'mk-grade small g-' + String(h.grade)[0], h.grade), t, el('span', 'mk-note', ord(h.place) + ' of ' + h.teams), btn('mk-ghost', 'Open', () => { st.draft = st.fromHistory(h); st.view = 'results'; st.render(); }));
          list.append(r);
        });
        box.append(list, el('p', 'mk-fine', 'Mock drafts are kept apart from the real league rosters. They are saved for you only.'));
        return box;
      };

      st.loadHistory();
      return st;
    },
    update(root, st) {
      const d = dash.data('mock_players');
      if (d.status !== 'ok') { if (!st.pool.length) st.wrap.replaceChildren(el('p', 'mk-note', d.status === 'loading' ? 'Loading the player pool…' : 'The player pool could not be loaded.')); return; }
      if (st.poolRef !== d.data) { st.poolRef = d.data; st.setPool(d.data); return; }
      if (st.view === 'room' && st.R && ((root.clientWidth || 999) < 700) !== !!st.narrow) st.renderRoom();
    },
    unmount(root, st) { clearTimeout(st.timer); }
  });
})();
