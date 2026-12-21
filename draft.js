// 2027 Draft: a seeded horse race whose finishing order sets next season's draft order.
// The whole race follows from one random seed, so every viewer who gets the seed sees the same race.
(() => {
  const DIST = 800, DT = 1 / 20, COUNT = 8000, SLOW = 0.4, GLB = '/_blob/44d7d79a8fb2b447edbc8871fabecfcb', VIEW_KEY = 'dnfl-raceview', PATH_B = 'draft2027/broadcast', PATH_O = 'draft2027/official';
  // Racecourse names for each manager's horse (same list as the 3D race).
  const HORSE = {"André": "Fast & Flurrious", "Carlier": "Hay There Delilah", "Connor": "Neigh Sayer", "Darryl": "Mane Attraction", "Dennis": "Usain Colt", "Eric-Jan": "Deja Neigh", "Gevers": "Mount and Do", "Matt": "Hoof Hearted", "Melvin": "Sir Gallopsalot", "Thijs": "Stable Genius", "Wesley": "Glue Factory Reject", "Ylon": "Fifty Shades of Hay"};
  const SILKS = ['#c8102e', '#f46036', '#ffcf2e', '#138a7e', '#1f6fd1', '#6a2cb0', '#ff5fa2', '#05b386', '#f3f3f3', '#0b2f7a', '#f58200', '#7cbf1e'];
  const COATS = ['#7a4520', '#4a2a14', '#94612f', '#2b1a10', '#6b3a1c', '#5c3a1e', '#3d2617', '#8a5a2b', '#a0522d', '#33211a', '#704214', '#4e3524'];
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const sv = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.append(n); return n; };
  const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  const MINE_KEY = 'dnfl-myhorse';
  const loadMine = () => { try { return localStorage.getItem(MINE_KEY) || ''; } catch (e) { return ''; } };
  const saveMine = (v) => { try { if (v) localStorage.setItem(MINE_KEY, v); else localStorage.removeItem(MINE_KEY); } catch (e) {} };
  const btn = (cls, txt) => { const b = el('button', 'dr-btn ' + cls, txt); b.type = 'button'; return b; };

  // Deterministic random numbers (mulberry32): same seed, same sequence, in every browser.
  const rng = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const newSeed = () => { try { return crypto.getRandomValues(new Uint32Array(1))[0] >>> 0; } catch (e) { return Math.floor(Math.random() * 4294967295); } };

  // The race: every horse has the same base speed. Form swings, a pull towards the pack and a late kick
  // are random and apply to all horses alike, so each manager has the same chance. Only + - * / are used,
  // so all browsers compute identical numbers.
  const simulate = (seed, runners) => {
    const R = rng(seed), N = runners.length;
    const H = runners.map(() => ({pos: 0, f: 0, tgt: R() * 2 - 1, next: 1 + R() * 2, react: R() * 0.35, kick: -0.05 + R() * 0.13, fin: null}));
    const frames = []; let t = 0;
    while (t < 240) {
      let mean = 0; for (const h of H) mean += h.pos; mean /= N;
      for (const h of H) {
        if (t >= h.next) { h.tgt = R() * 2 - 1; h.next = t + 1.2 + R() * 2.2; }
        h.f += (h.tgt - h.f) * 0.06;
        let v = 0;
        if (t >= h.react) {
          v = 15.4 * (1 + 0.11 * h.f);
          let rb = (mean - h.pos) * 0.0012; rb = rb > 0.04 ? 0.04 : rb < -0.04 ? -0.04 : rb;
          v *= 1 + rb;
          if (h.pos > DIST * 0.72) v *= 1 + h.kick;
          const ramp = (t - h.react) / 2; if (ramp < 1) v *= 0.35 + 0.65 * ramp;
          if (h.fin !== null) { const e = 1 - (t - h.fin) / 2.5; v *= e > 0.2 ? e : 0.2; }
        }
        const p0 = h.pos; h.pos += v * DT;
        if (h.fin === null && h.pos >= DIST) h.fin = t + DT * (DIST - p0) / (h.pos - p0);
      }
      frames.push(H.map((h) => h.pos));
      t += DT;
      if (H.every((h) => h.fin !== null && h.pos > DIST + 30)) break;
    }
    const order = H.map((h, i) => i).sort((a, b) => H[a].fin - H[b].fin);
    return {frames, fin: H.map((h) => h.fin), order, N};
  };

  // Wall clock vs race clock: the last stretch runs in slow motion for everyone alike.
  // The 3D race page uses this exact timeline, so the map, the standings and the 3D view stay in step.
  const sstep = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const timeline = (S) => {
    let k = S.frames.findIndex((fr) => Math.max(...fr) >= DIST - 45); if (k < 0) k = 0;
    const Ts = k * DT, so = S.fin.slice().sort((a, b) => a - b);
    const Te = Math.min(so[Math.min(2, S.N - 1)] + 0.35, Ts + 4.5), last = so[S.N - 1] + 2.5;
    const rate = (u) => 1 - (1 - SLOW) * (sstep(Ts - 0.5, Ts + 0.15, u) - sstep(Te, Te + 0.6, u)), dU = 0.004, X = [0]; let x = 0;
    for (let u = dU; u <= last + dU; u += dU) { x += dU / rate(u - dU / 2); X.push(x); }
    const s = (r) => { if (r <= 0) return r; if (r >= x) return last + (r - x); let lo = 0, hi = X.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= r) lo = m; else hi = m; } return (lo + (r - X[lo]) / (X[hi] - X[lo])) * dU; };
    return {Ts, Te, end: x, s};
  };
  const posAt = (S, t) => {
    const f = t / DT, i = Math.max(0, Math.min(S.frames.length - 1, Math.floor(f))), j = Math.min(S.frames.length - 1, i + 1), a = Math.max(0, Math.min(1, f - i));
    return S.frames[i].map((p, n) => p + (S.frames[j][n] - p) * a);
  };

  // Race calls, worked out once from the race itself, so every viewer reads the same lines.
  const calls = (S, names) => {
    const ev = [{t: 0, x: "And they're off!"}], lead = (fr) => { let L = 0; for (let i = 1; i < S.N; i++) if (fr[i] > fr[L]) L = i; return L; };
    let said = -1, cand = -1, candT = 0, lastT = -9, half = false, str = false, close = false;
    for (let k = 0; k < S.frames.length; k += 5) {
      const fr = S.frames[k], t = k * DT, L = lead(fr);
      if (fr[L] >= DIST) break;
      if (L !== cand) { cand = L; candT = t; }
      if (cand !== said && t - candT >= 1 && t - lastT >= 2.5 && t > 2.5) { ev.push({t, x: (said < 0 ? names[cand] + ' breaks best and leads' : names[cand] + ' takes the lead!')}); said = cand; lastT = t; }
      const by = fr.map((p, i) => i).sort((a, b) => fr[b] - fr[a]);
      if (!half && fr[L] >= DIST / 2) { half = true; ev.push({t, x: 'Halfway: ' + names[by[0]] + ' in front, ' + names[by[1]] + ' on their heels'}); lastT = t; }
      if (!str && fr[L] >= DIST * 0.75) { str = true; ev.push({t, x: 'Into the home straight!'}); lastT = t; }
      if (!close && fr[L] >= DIST - 45) { close = true; ev.push({t, x: fr[by[0]] - fr[by[1]] < 2.5 ? 'Neck and neck to the line!' : names[by[0]] + ' is pulling clear!'}); }
    }
    const o = S.order, f = S.fin;
    ev.push({t: f[o[0]], x: (f[o[1]] - f[o[0]] < 0.08 ? 'Photo finish! ' + names[o[0]] + ' by a nose' : names[o[0]] + ' wins it') + ' and picks first in 2027!'});
    if (S.N > 1) ev.push({t: f[o[S.N - 1]] + 0.2, x: names[o[S.N - 1]] + ' comes home last: pick ' + S.N + '.'});
    return ev;
  };

  const LABEL = {practice: 'Practice', test: 'Test race', official: 'Official'};

  dash.draw('dr-race', {
    mount(root) {
      const st = {mine: loadMine(), race: null, raf: 0, w: 0, official: null, canEdit: false, db: null, unlocked: false, lastKey: '', subs: []};
      const wrap = el('div', 'dr-wrap');
      const top = el('div', 'dr-top'); st.badge = el('span', 'dr-badge'); st.status = el('span', 'dr-status');
      const seg = el('div', 'dr-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Race view');
      st.v3 = btn('', '3D race'); st.v2 = btn('', 'Map'); seg.append(st.v3, st.v2); top.append(st.badge, st.status);
      let gl = false; try { const c = document.createElement('canvas'); gl = !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) {}
      let saved = ''; try { saved = localStorage.getItem(VIEW_KEY) || ''; } catch (e) {}
      st.view = '3d'; st.noGl = !gl;
      st.frameWrap = el('div', 'dr-3dwrap');
      st.stage = el('div', 'dr-stage'); st.svg = sv('svg', {class: 'dr-svg', role: 'img', 'aria-label': 'Race track'}); st.count = el('div', 'dr-count'); st.count.hidden = true; st.stage.append(st.svg, st.count);
      st.hint = el('p', 'dr-hint');
      st.call = el('p', 'dr-call'); st.call.setAttribute('aria-live', 'polite');
      st.board = el('ol', 'dr-board');
      const ctrl = el('div', 'dr-ctrl');
      st.bPractice = btn('dr-go', 'Practice race'); st.bIntro = btn('', 'Practice race + introductions'); st.bReplay = btn('', 'Replay'); st.bReplay.hidden = true;
      ctrl.append(st.bPractice, st.bIntro, st.bReplay);
      st.org = el('div', 'dr-org'); st.org.hidden = true;
      st.org.append(el('p', 'dr-org-h', 'Organiser controls (only you see these)'));
      const orow = el('div', 'dr-ctrl');
      st.bTest = btn('', 'Test race for everyone'); st.bUnlock = btn('dr-ghost', 'Unlock the official race'); st.bOfficial = btn('dr-gold', 'Start the official race'); st.bOfficial.hidden = true;
      orow.append(st.bTest, st.bUnlock, st.bOfficial);
      st.confirm = el('div', 'dr-confirm'); st.confirm.hidden = true;
      st.bYes = btn('dr-gold', 'Yes, start it'); st.bNo = btn('dr-ghost', 'Cancel');
      st.confirm.append(el('p', null, 'This race sets the 2027 draft order for everyone and is saved for good. Everyone with the page open sees it start in 8 seconds.'), st.bYes, st.bNo);
      st.orgMsg = el('p', 'dr-org-msg');
      st.org.append(orow, st.confirm, st.orgMsg);
      st.result = el('div', 'dr-result'); st.result.hidden = true;
      st.foot = el('p', 'dr-foot');
      wrap.append(top, st.frameWrap, st.stage, st.hint, st.call, st.board, ctrl, st.org, st.result, st.foot);
      // 3D view: the race page runs in a frame and plays the same seed; this tab stays in charge of the race.
      const post = (m) => { try { st.frame && st.frame.contentWindow && st.frame.contentWindow.postMessage(m, '*'); } catch (e) {} };
      // The race page is loaded as a script and shown through srcdoc: the dashboard host refuses to frame its own pages by url.
      const loadStakes = () => st.stakesP || (st.stakesP = new Promise((ok, no) => {
        if (window.DNFL_STAKES_HTML) return ok(window.DNFL_STAKES_HTML);
        const sc = document.createElement('script'); sc.src = 'draft-stakes.js'; sc.onload = () => (window.DNFL_STAKES_HTML ? ok(window.DNFL_STAKES_HTML) : no()); sc.onerror = no; document.head.append(sc);
      }));
      // The 3D race is the only view. If a device cannot show it, say so; the result still appears below when the race ends.
      const noRace = (why) => { const m = el('div', 'dr-3dfail'); m.append(el('b', null, 'The 3D race cannot play on this device'), el('span', null, why + ' The finishing order still appears below when the race ends.')); st.frameWrap.replaceChildren(m); };
      const fallback = (f) => { if (st.frameReady || st.frame !== f) return; st.frame = null; st.failed = true; noRace('It did not load in time. Try reloading the page.'); };
      st.ensureFrame = (n) => {
        if (st.view !== '3d' || !n.length || st.failed) return;
        if (st.noGl) { if (!st.frameWrap.firstChild) noRace('This browser has 3D graphics (WebGL) turned off.'); return; }
        const key = n.join('|'); if (st.frame && st.frameKey === key) return; st.frameKey = key;
        const f = el('iframe', 'dr-3d'); f.title = 'Draft Stakes, 3D race'; f.setAttribute('allow', 'fullscreen; autoplay'); f.allowFullscreen = true;
        f.name = JSON.stringify({embed: 1, h: new URLSearchParams({r: key, me: st.mine, glb: GLB}).toString()});
        st.frame = f; st.frameReady = false; st.frameWrap.replaceChildren(f);
        const go = () => {
          loadStakes().then((html) => { if (st.frame !== f) return; f.srcdoc = html; clearTimeout(st.fbT); st.fbT = setTimeout(() => fallback(f), 30000); }, () => fallback(f));
        };
        // Only fetch three.js and the horses once the race area is actually on screen.
        if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }); io.observe(st.frameWrap); st.io = io; } else go();
      };
      st.sendRun = () => { const R = st.race; if (!R || st.view !== '3d') return; const delay = R.startPerf - performance.now(); if (delay < -(R.T.end * 1000 + 2000)) return; post({dnfl: 'run', seed: R.seed, mode: R.mode, delay, intro: !!R.intro}); };
      st.onMsg = (e) => { if (!st.frame || e.source !== st.frame.contentWindow) return; const d = e.data || {}; if (d.dnfl === 'ready') { st.frameReady = true; post({dnfl: 'me', me: st.mine}); st.sendRun(); }
        // Introductions skipped inside the race view: move the start forward here too, so the result appears on time.
        if (d.dnfl === 'retime' && st.race && st.race.seed === d.seed && st.race.mode === 'practice') st.race.startPerf = performance.now() + (+d.startIn || 0); };
      window.addEventListener('message', st.onMsg);
      st.applyView = () => {
        const three = st.view === '3d';
        st.v3.setAttribute('aria-pressed', three); st.v2.setAttribute('aria-pressed', !three);
        st.frameWrap.hidden = !three; st.stage.hidden = three; st.call.hidden = three; st.board.hidden = three;
        st.hint.textContent = three ? 'Drag to move the camera, pinch to zoom, tap a name to follow that horse. Sound is off until you tap it.' : '';
        if (!three) st.hintText();
        if (three) { st.ensureFrame(names()); if (st.frameReady) st.sendRun(); }
      };
      const setView = (v) => { st.view = v; try { localStorage.setItem(VIEW_KEY, v); } catch (e) {} st.applyView(); if (v === 'map') { st.geo = null; st.build(st.race ? st.race.runners : names()); } };
      st.v3.addEventListener('click', () => setView('3d')); st.v2.addEventListener('click', () => setView('map'));
      root.replaceChildren(wrap);

      st.hintText = () => { if (st.view === '3d') return; st.hint.textContent = st.mine ? 'Following ' + st.mine + '. Tap the name again to stop.' : 'Tap your name on the left to follow your horse.'; };
      const names = () => { const d = dash.data('league_managers'); return d.status === 'ok' ? d.data.map((r) => r.manager).sort((a, b) => a.localeCompare(b, 'en')) : []; };
      st.names = names;
      st.hintText(); st.applyView();

      // Track drawing, sized from the element's width
      st.build = (runners) => {
        const w = Math.max(300, root.clientWidth || 600), narrow = w < 560, N = runners.length || 12;
        const gut = narrow ? 70 : 104, lh = narrow ? 24 : 30, top = 34, h = top + N * lh + 10;
        const x0 = gut + 4;
        st.geo = {w, h, lh, top, x0, hw: lh * 1.55, runners};
        const s = st.svg; s.replaceChildren(); s.setAttribute('viewBox', '0 0 ' + w + ' ' + h); s.setAttribute('height', h);
        const defs = sv('defs', {}, s), pat = sv('pattern', {id: 'dr-chk', width: 6, height: 6, patternUnits: 'userSpaceOnUse'}, defs);
        sv('rect', {width: 6, height: 6, fill: '#fff'}, pat); sv('rect', {width: 3, height: 3, fill: '#111'}, pat); sv('rect', {x: 3, y: 3, width: 3, height: 3, fill: '#111'}, pat);
        sv('rect', {x: gut, y: top - 4, width: w - gut, height: N * lh + 8, rx: 10, class: 'dr-turf'}, s);
        runners.forEach((m, i) => {
          sv('rect', {x: gut, y: top + i * lh, width: w - gut, height: lh, class: i % 2 ? 'dr-lane b' : 'dr-lane'}, s);
          sv('rect', {x: gut, y: top + i * lh, width: w - gut, height: lh, fill: SILKS[i % 12], class: 'dr-tint' + (m === st.mine ? ' mine' : '')}, s);
          sv('rect', {x: gut, y: top + i * lh + 1, width: 3, height: lh - 2, fill: SILKS[i % 12]}, s);
        });
        // Camera: a window of the track that follows the leader; a mini map shows the whole race.
        const xr = w - 6, V = narrow ? 90 : 130;
        Object.assign(st.geo, {xr, V});
        const map = sv('g', {}, s);
        sv('line', {x1: x0, x2: xr, y1: 8, y2: 8, class: 'dr-map'}, map);
        sv('rect', {x: xr - 2, y: 3, width: 4, height: 10, fill: 'url(#dr-chk)'}, map);
        st.mapDots = runners.map((m, i) => sv('circle', {cx: x0, cy: 8, r: narrow ? 3 : 3.5, fill: SILKS[i % 12], class: 'dr-mapdot'}, map));
        const field = sv('g', {}, s);
        st.marks = [];
        for (let k = 0; k < 8; k++) { const g = sv('g', {}, field); const ln = sv('line', {y1: top - 4, y2: top + N * lh + 4, class: 'dr-post'}, g); const tx = sv('text', {y: top - 6, class: 'dr-dist'}, g); st.marks.push({g, ln, tx}); }
        st.startLn = sv('line', {y1: top - 4, y2: top + N * lh + 4, class: 'dr-start'}, field);
        st.finRect = sv('rect', {y: top - 4, width: 8, height: N * lh + 8, fill: 'url(#dr-chk)'}, field);
        st.finTx = sv('text', {y: top - 6, class: 'dr-dist fin'}, field); st.finTx.textContent = 'Finish';
        runners.forEach((m, i) => {
          const row = sv('g', {class: 'dr-pick' + (m === st.mine ? ' mine' : ''), role: 'button', tabindex: 0, 'aria-label': 'Follow ' + m}, s);
          sv('rect', {x: 0, y: top + i * lh, width: gut - 2, height: lh, rx: 6, class: 'dr-pick-bg'}, row);
          sv('circle', {cx: 9, cy: top + i * lh + lh / 2, r: narrow ? 4 : 5, fill: SILKS[i % 12]}, row);
          const t = sv('text', {x: narrow ? 18 : 20, y: top + i * lh + lh / 2 + 4, class: 'dr-name'}, row); t.textContent = m;
          const pick = () => { st.mine = st.mine === m ? '' : m; saveMine(st.mine); st.build(st.geo.runners); st.hintText(); post({dnfl: 'me', me: st.mine}); };
          row.addEventListener('click', pick); row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
        });
        st.horses = runners.map((m, i) => {
          const g = sv('g', {class: 'dr-h'}, s), sc = lh / 26, coat = COATS[i % 12], silk = SILKS[i % 12];
          const inner = sv('g', {transform: 'scale(' + sc + ')'}, g), legs = [];
          [[10, 'b'], [13, 'f'], [26, 'b'], [29, 'f']].forEach(([x]) => { const lg = sv('g', {}, inner); sv('line', {x1: x, y1: 15, x2: x, y2: 25, stroke: coat, 'stroke-width': 2.4, 'stroke-linecap': 'round'}, lg); legs.push([lg, x]); });
          sv('path', {d: 'M8 11 C3 12 2 17 1 21', stroke: coat, 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round'}, inner);
          sv('ellipse', {cx: 18, cy: 13, rx: 11, ry: 5.4, fill: coat}, inner);
          sv('path', {d: 'M24 11 L31 3 L35 3.5 L30 14 Z', fill: coat}, inner);
          sv('ellipse', {cx: 35.5, cy: 5.5, rx: 4.8, ry: 2.4, fill: coat, transform: 'rotate(22 35.5 5.5)'}, inner);
          sv('rect', {x: 12.5, y: 9.5, width: 8, height: 5.5, rx: 1, fill: silk}, inner);
          sv('path', {d: 'M15.5 9 L21 9 L20 2.6 L16.4 3.1 Z', fill: silk}, inner);
          sv('circle', {cx: 19, cy: 1.8, r: 2.3, fill: silk, stroke: 'rgba(0,0,0,.35)', 'stroke-width': 0.6}, inner);
          const crown = sv('path', {d: 'M14.5 -1.2 L15.6 -6.2 L18 -3 L19.6 -7 L21.2 -3 L23.6 -6.2 L24.4 -1.2 Z', class: 'dr-crown', visibility: 'hidden'}, inner);
          const mine = m === st.mine, fs = narrow ? 10 : 11, th = Math.round(lh * 0.62);
          const tag = sv('g', {class: 'dr-tag' + (mine ? ' mine' : '')}, s);
          const tr = sv('rect', {height: th, rx: th / 2, fill: silk}, tag);
          const tt = sv('text', {y: th / 2 + fs * 0.36, 'font-size': fs, fill: lum(silk) > 0.6 ? '#111' : '#fff', class: 'dr-tag-t'}, tag);
          tt.textContent = mine ? m + ' · you' : m;
          let tw = 0; try { tw = tt.getComputedTextLength(); } catch (e) {} if (!tw) tw = tt.textContent.length * fs * 0.58;
          const pw = Math.ceil(tw + 12); tr.setAttribute('width', pw); tt.setAttribute('x', 6);
          return {g, legs, crown, tag, tw: pw, ty: top + i * lh + (lh - th) / 2, y: top + i * lh};
        });
        st.place(st.race ? posAt(st.race.S, st.lastSim || 0) : runners.map(() => 0));
      };
      st.place = (pos, leader) => {
        const G = st.geo; if (!G || !st.horses) return;
        const lead = Math.max(...pos), V = G.V, sx = (G.xr - G.x0) / V;
        const cam = Math.max(-(G.hw / sx) - 4, Math.min(DIST - 0.7 * V, lead - 0.74 * V)), X = (p) => G.x0 + (p - cam) * sx;
        const first = Math.ceil(cam / 25) * 25;
        st.marks.forEach((m, k) => {
          const d = first + k * 25, x = X(d), on = d > 0 && d < DIST && x <= G.xr && x >= G.x0;
          m.g.setAttribute('visibility', on ? 'visible' : 'hidden'); if (!on) return;
          m.ln.setAttribute('x1', x); m.ln.setAttribute('x2', x); m.ln.setAttribute('class', d % 100 ? 'dr-post minor' : 'dr-post');
          m.tx.setAttribute('x', x); m.tx.textContent = d % 100 ? '' : (DIST - d) + 'm';
        });
        const xs = X(0); st.startLn.setAttribute('x1', xs); st.startLn.setAttribute('x2', xs); st.startLn.setAttribute('visibility', xs >= G.x0 ? 'visible' : 'hidden');
        const xf = X(DIST); st.finRect.setAttribute('x', xf - 4); st.finTx.setAttribute('x', xf);
        st.finRect.setAttribute('visibility', xf <= G.xr + 4 ? 'visible' : 'hidden'); st.finTx.setAttribute('visibility', xf <= G.xr - 10 ? 'visible' : 'hidden');
        st.horses.forEach((hh, i) => {
          const p = pos[i] || 0; let x = Math.min(X(p), G.xr); const behind = x < G.x0 + G.hw; if (behind) x = G.x0 + G.hw;
          const ph = p * 0.55, run = p > 0.5 && p < DIST + 28, bob = run ? Math.sin(ph * 2) * 0.8 : 0;
          hh.g.setAttribute('transform', 'translate(' + (x - G.hw) + ',' + (hh.y + 1 + bob) + ')');
          hh.g.setAttribute('opacity', behind ? 0.45 : 1);
          const room = x - G.hw - 4 - hh.tw >= G.x0, tx = room ? x - G.hw - 4 - hh.tw : Math.min(x + 3, G.xr - hh.tw);
          hh.tag.setAttribute('transform', 'translate(' + tx + ',' + hh.ty + ')');
          hh.tag.setAttribute('opacity', behind ? 0.6 : 1);
          hh.crown.setAttribute('visibility', i === leader ? 'visible' : 'hidden');
          hh.legs.forEach(([lg, lx], k) => { const a = run ? Math.sin(ph + (k % 2 ? 0 : Math.PI) + (k > 1 ? 0.8 : 0)) * 28 : 0; lg.setAttribute('transform', 'rotate(' + a.toFixed(1) + ' ' + lx + ' 15)'); });
          st.mapDots[i].setAttribute('cx', G.x0 + Math.min(1, p / DIST) * (G.xr - G.x0));
        });
      };
      st.drawBoard = (order, names) => {
        const key = order.join(',') + '|' + st.mine;
        if (key === st.boardKey) return; st.boardKey = key;
        st.board.replaceChildren(...order.map((i, k) => { const li = el('li', 'dr-chip' + (names[i] === st.mine ? ' mine' : '')); const dot = el('span', 'dr-dot'); dot.style.background = SILKS[i % 12]; li.append(el('b', null, String(k + 1)), dot, document.createTextNode(names[i])); return li; }));
      };
      st.showResult = (r) => {
        const {S, names, mode, seed, when} = r, o = S.order;
        const title = mode === 'official' ? 'Official 2027 draft order' : mode === 'test' ? 'Test race result (not official)' : 'Practice result (not saved)';
        const list = el('ol', 'dr-res');
        o.forEach((i, k) => { const li = el('li', k === 0 ? 'win' : null); const dot = el('span', 'dr-dot'); dot.style.background = SILKS[i % 12]; const gap = k ? '+' + (S.fin[i] - S.fin[o[0]]).toFixed(2) + 's' : 'Winner'; const nm = el('span', 'nm', HORSE[names[i]] || names[i]); if (HORSE[names[i]]) nm.append(el('em', 'dr-mgr', ' ' + names[i])); li.append(el('b', null, 'Pick ' + (k + 1)), dot, nm, el('small', null, gap)); list.append(li); });
        st.result.replaceChildren(el('h3', 'dr-res-h', title), list);
        if (when) st.result.append(el('p', 'dr-foot', 'Raced ' + new Date(when).toLocaleString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'})));
        st.result.hidden = false;
        st.foot.textContent = 'Seed ' + seed.toLocaleString('en-US') + ' · the race follows from this number alone, so anyone can replay it and get the same order.';
      };

      // Start (or join) a race. startPerf: performance.now() value when the gates open.
      st.run = (r) => {
        cancelAnimationFrame(st.raf); clearTimeout(st.tick);
        const S = simulate(r.seed, r.runners), T = timeline(S);
        st.race = {...r, S, T, names: r.runners, ev: calls(S, r.runners)};
        st.result.hidden = true; st.boardKey = ''; st.bReplay.hidden = true;
        if (st.geo && st.geo.runners.join() !== r.runners.join()) st.build(r.runners); else if (!st.geo) st.build(r.runners);
        st.badge.textContent = LABEL[r.mode]; st.badge.dataset.mode = r.mode;
        const loop = () => {
          const R = st.race; if (!R) return;
          const now = (performance.now() - R.startPerf) / 1000;
          if (now < 0) {
            const s = Math.ceil(-now); st.count.hidden = false; st.count.textContent = s <= 5 ? String(s) : 'Starts in ' + s + 's';
            st.status.textContent = R.mode === 'practice' ? 'Practice race, only on your screen' : 'Live for everyone with the page open';
            st.call.textContent = 'The horses are going into the gates…'; if (st.view !== '3d') { st.place(R.S.frames[0].map(() => 0)); st.drawBoard(R.names.map((n, i) => i), R.names); }
          } else {
            st.count.hidden = now > 1.2; if (!st.count.hidden) st.count.textContent = 'Go!';
            const t = R.T.s(Math.min(now, R.T.end)); st.lastSim = t;
            const pos = posAt(R.S, t);
            const fin = R.S.fin, order = pos.map((p, i) => i).sort((a, b) => (fin[a] <= t && fin[b] <= t ? fin[a] - fin[b] : fin[a] <= t ? -1 : fin[b] <= t ? 1 : pos[b] - pos[a]));
            if (st.view !== '3d') { st.place(pos, order[0]); st.drawBoard(order, R.names); }
            let c = R.ev[0].x; for (const e of R.ev) if (e.t <= t) c = e.x; st.call.textContent = c;
            st.stage.classList.toggle('slow', now >= R.T.Ts && t < R.T.Te);
            if (now >= R.T.end) { st.stage.classList.remove('slow'); st.status.textContent = R.mode === 'official' ? 'The official race is done' : 'Race finished'; st.showResult(R); st.bReplay.hidden = false; return; }
          }
          // With the 3D view on, this loop only keeps time for the result panel, so it ticks slowly.
          if (st.view === '3d') st.tick = setTimeout(loop, 250); else st.raf = requestAnimationFrame(loop);
        };
        loop();
        st.sendRun();
      };

      st.idle = () => {
        if (st.race) return;
        const n = names(); if (!n.length) return;
        if (!st.geo || st.geo.runners.join() !== n.join()) st.build(n);
        st.ensureFrame(n);
        if (st.official) {
          const o = st.official, S = simulate(o.seed, o.runners);
          st.badge.textContent = LABEL.official; st.badge.dataset.mode = 'official';
          st.status.textContent = 'The 2027 draft order is set';
          st.call.textContent = 'Watch it again with Replay.'; st.bReplay.hidden = false;
          st.showResult({S, names: o.runners, mode: 'official', seed: o.seed, when: o.startAt});
          st.lastRace = {mode: 'official', seed: o.seed, runners: o.runners};
          st.place(S.frames[S.frames.length - 1], S.order[0]); st.drawBoard(S.order, o.runners);
        } else {
          st.badge.textContent = 'Not raced yet'; st.badge.dataset.mode = 'idle';
          st.status.textContent = st.db ? 'The official race has not been run' : 'Shared races run on the Claude dashboard';
          st.call.textContent = 'Twelve horses in the gates. Try a practice race while you wait.';
          st.drawBoard(n.map((x, i) => i), n);
        }
      };

      st.bPractice.addEventListener('click', () => { const n = names(); if (!n.length) return; const r = {mode: 'practice', seed: newSeed(), runners: n, startPerf: performance.now() + 3200}; st.lastRace = r; st.run(r); });
      // Every runner gets a 5-second introduction in front of the grandstand, then the usual 6-second start.
      st.bIntro.addEventListener('click', () => { const n = names(); if (!n.length) return; const r = {mode: 'practice', seed: newSeed(), runners: n, intro: true, startPerf: performance.now() + n.length * 5000 + 6000}; st.lastRace = r; st.run(r); });
      st.bReplay.addEventListener('click', () => { const r = st.lastRace || st.race; if (!r) return; st.run({mode: r.mode, seed: r.seed, runners: r.runners, startPerf: performance.now() + 3200, startAt: r.startAt}); });

      // Shared races: the organiser writes one document; everyone's page plays it from the seed.
      const broadcast = async (mode) => {
        if (!st.db) return;
        const n = names(); if (!n.length) return;
        const seed = newSeed(), S = simulate(seed, n), armedAt = Date.now();
        const doc = {mode, seed, runners: n, order: S.order.map((i) => n[i]), armedAt, startAt: armedAt + COUNT, v: 1};
        st.orgMsg.textContent = 'Sending the race to everyone…';
        try {
          await st.db.doc(PATH_B).set(doc);
          if (mode === 'official') await st.db.doc(PATH_O).set(doc);
          st.orgMsg.textContent = mode === 'official' ? 'The official race is on. It is saved for good.' : 'Test race sent. Anyone with the page open sees it; nothing is saved as the draft order.';
        } catch (e) { st.orgMsg.textContent = 'That did not go through (' + ((e && e.code) || 'error') + '). Nothing was saved.'; }
      };
      st.bTest.addEventListener('click', () => broadcast('test'));
      st.bUnlock.addEventListener('click', () => { st.unlocked = !st.unlocked; st.bOfficial.hidden = !st.unlocked; st.bUnlock.textContent = st.unlocked ? 'Lock it again' : 'Unlock the official race'; st.confirm.hidden = true; });
      st.bOfficial.addEventListener('click', () => { st.confirm.hidden = false; st.bOfficial.hidden = true; });
      st.bNo.addEventListener('click', () => { st.confirm.hidden = true; st.bOfficial.hidden = !st.unlocked; });
      st.bYes.addEventListener('click', () => { st.confirm.hidden = true; st.unlocked = false; st.bUnlock.textContent = 'Unlock the official race'; st.bOfficial.hidden = true; broadcast('official'); });

      const useCap = (name) => (window.claude && typeof window.claude.use === 'function' ? window.claude.use(name).catch(() => null) : Promise.resolve(null));
      (async () => {
        const db = await useCap('db'); if (!db) { st.idle(); return; }
        st.db = db;
        const user = await useCap('user');
        try { st.canEdit = !!(user && await user.canEdit()); } catch (e) { st.canEdit = false; }
        let firstB = true;
        st.subs.push(db.doc(PATH_O).onSnapshot((snap) => {
          st.official = snap.exists ? snap.data() : null;
          st.org.hidden = !st.canEdit;
          st.bUnlock.hidden = !!st.official; if (st.official) { st.bOfficial.hidden = true; st.confirm.hidden = true; }
          if (st.official && !st.orgMsg.textContent) st.orgMsg.textContent = 'The official race has been run; test races still work.';
          st.idle();
        }, () => {}));
        st.subs.push(db.doc(PATH_B).onSnapshot((snap) => {
          const live = !firstB || snap.metadata.hasPendingWrites; if (!snap.metadata.fromCache) firstB = false;
          const d = snap.exists ? snap.data() : null; if (!d || !d.seed || !Array.isArray(d.runners)) return;
          const key = d.seed + ':' + d.startAt; if (key === st.lastKey) return;
          // A race that just arrived counts down from its own arrival, so devices whose clocks differ still start together.
          // A page opened mid-race goes by its own clock and joins where the race is.
          const S = simulate(d.seed, d.runners), endMs = timeline(S).end * 1000;
          const startPerf = live ? performance.now() + Math.max(0, Math.min(COUNT, d.startAt - d.armedAt)) : performance.now() + (d.startAt - Date.now());
          if (!live && Date.now() > d.startAt + endMs + 5000) return;
          st.lastKey = key; st.lastRace = {mode: d.mode, seed: d.seed, runners: d.runners, startAt: d.startAt};
          st.run({mode: d.mode === 'official' ? 'official' : 'test', seed: d.seed, runners: d.runners, startPerf, startAt: d.startAt});
        }, () => {}));
        st.org.hidden = !st.canEdit;
      })();
      return st;
    },
    update(root, st) {
      const w = root.clientWidth;
      if (st.race) { if (Math.abs(w - st.w) > 4) { st.w = w; st.build(st.race.runners); } return; }
      if (Math.abs(w - st.w) > 4) { st.w = w; st.geo = null; }
      st.idle();
    },
    unmount(root, st) { cancelAnimationFrame(st.raf); clearTimeout(st.tick); clearTimeout(st.fbT); if (st.io) st.io.disconnect(); window.removeEventListener('message', st.onMsg); st.subs.forEach((u) => { try { u(); } catch (e) {} }); }
  });
})();
