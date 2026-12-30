/* Live map. In the app it shows what the server mod "Piloto's Live Admin Map" reports (LIVE). In index.html?demo it is a preview
   with made-up players, vehicles and owners; ?demo&live uses DEMO_API.live_map instead. */
(() => {
if (!window.PANEL || !window.MapGL) return;
const { $, esc, dur, av, ic, S, NAV, VIEWS, A2, side, go, toast, api, call, isMod, kickDlg } = window.PANEL, { W, E, hAt, gnd, rnd, clamp, lerp } = MapGL;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), TAU = Math.PI * 2, LIVE = !/[?&]demo\b/.test(location.search) || /[?&]live\b/.test(location.search);

/* ---------- Everdead's real objectives and links; who holds them is made up ---------- */
const O = []; let roads = [], CT, HELD, vec;
function objectives() {
  vec.bases.forEach(([name, x, y], i) => O.push({ t: 'o', id: 'o' + i, name, kind: i < 2 ? 'Main base' : 'Objective', x, y, pts: i < 2 ? 0 : 100, own: i < 2 ? 'f' : 'e', prog: 0, sup: 300 + Math.round(rnd() * 1700), r: 100, since: 600 + Math.round(rnd() * 9000), next: [] }));
  vec.links.forEach(([a, b]) => { O[a].next.push(O[b]); O[b].next.push(O[a]) });
  const grow = (from, n) => { const q = [from], seen = new Set(q); while (q.length && seen.size < n) { q.sort((a, b) => dist(a, from) - dist(b, from)); for (const o of q.shift().next) if (!seen.has(o) && seen.size < n) { seen.add(o); o.own = 'f'; q.push(o) } } };
  grow(O[1], 27); grow(O[0], 5);
  const front = () => O.filter(o => o.own === 'e' && o.next.some(x => x.own === 'f')), F = front().sort((a, b) => dist(a, O[1]) - dist(b, O[1])); CT = F[F.length >> 1]; CT.own = 'c'; CT.prog = 38; CT.since = 41;
  HELD = O.filter(o => o.own === 'f' && o.pts).sort((a, b) => dist(a, CT) - dist(b, CT));
}

/* ---------- made-up units ---------- */
const P = [], V = [], OFF = [];   // OFF: online but not in the world (choosing a spawn, Game Master)
function units() {
  const by = (o, not = []) => roads.filter(r => !not.includes(r)).map(r => { let b = 1e9, at = 0; r.p.forEach((q, i) => { const d = dist(q, o); if (d < b) { b = d; at = r.cum[i] / r.len } }); return { r, b, at } }).sort((a, b) => a.b - b.b)[0], used = [];
  const v = (name, kind, o, off, x = {}) => { const n = o ? by(o, used) : { at: 0 }; if (o) used.push(n.r); V.push({ t: 'v', id: 'v' + V.length, name, kind, road: n.r, at: clamp(n.at + off, 0, 1), dir: 1, sp: 0, fuel: 40 + rnd() * 60 | 0, dmg: rnd() * 30 | 0, x: 0, y: 0, h: 0, ...x }) }, H = HELD;
  v('M1025 Humvee', 'car', CT, .2, { sp: 14 }); v('M923A1 truck', 'truck', H[1], .3, { sp: 11 }); v('UH-1H', 'heli', null, 0, { sp: 42, cx: (CT.x + H[3].x) / 2, cy: (CT.y + H[3].y) / 2, rad: 1100 }); v('M1A1 Abrams', 'tank', CT, -.1, { sp: 7 });
  v('M151A2 jeep', 'car', H[6], .1); v('M923A1 truck', 'truck', O[1], .02); v('LAV-25', 'tank', H[0], .05, { dmg: 64 }); v('M1025 Humvee', 'car', H[4], .2, { fuel: 6, idle: 47 });
  const names = ['DonPiloto', 'Kestrel', 'mikko_fi', 'Ravenhart', 'SgtBanana', 'Lumi', 'Otso', 'Vex', 'Tanager', 'Birk', 'NoScopeNan', 'Halvard', 'Quill', 'Marlow'];
  const where = [CT, CT, CT, 'v0', 'v0', 'v2', 'v2', 'v3', CT, H[0], H[2], O[1], 'v1', H[5]], sq = ['Alpha', 'Alpha', 'Alpha', 'Bravo', 'Bravo', 'Eagle', 'Eagle', 'Hammer', 'Alpha', 'Bravo', '', '', 'Supply', 'Alpha'];
  names.forEach((name, i) => { const w = where[i], p = { t: 'p', id: 'p' + i, name, squad: sq[i], hp: i === 8 ? 34 : i === 13 ? 62 : 80 + rnd() * 20 | 0, ping: 24 + rnd() * 60 | 0, since: 600 + rnd() * 9000 | 0, staff: i < 2, trail: [], h: 0, sp: 0, x: 0, y: 0 };
    if (typeof w === 'string') p.veh = V.find(z => z.id === w); else { const a = rnd() * 6.3, r = 20 + rnd() * 110; p.home = w; p.x = w.x + Math.cos(a) * r; p.y = w.y + Math.sin(a) * r }
    if (i === 8) Object.assign(p, { blood: 71, hurt: 'bleeding,left leg 20' }); P.push(p) });
}
const along = (R, t) => { const d = clamp(t, 0, 1) * R.len; let i = 1; while (i < R.cum.length - 1 && R.cum[i] < d) i++; const a = R.p[i - 1], b = R.p[i], f = (d - R.cum[i - 1]) / (R.cum[i] - R.cum[i - 1] || 1); return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), h: Math.atan2(b.y - a.y, b.x - a.x) } };
function step(dt, warm) {
  if (LIVE) return glide();
  for (const v of V) {
    if (!v.road) { v.ang = (v.ang || 0) + v.sp / v.rad * dt; v.x = v.cx + Math.cos(v.ang) * v.rad * 1.25; v.y = v.cy + Math.sin(v.ang) * v.rad * .8; v.h = Math.atan2(Math.cos(v.ang) * .8, -Math.sin(v.ang) * 1.25); continue }
    const R = v.road; v.at += v.dir * v.sp * dt / R.len; if (v.at > 1 || v.at < 0) { v.dir *= -1; v.at = clamp(v.at, 0, 1) }
    const q = along(R, v.at); if (!v.moved) { v.x = q.x; v.y = q.y } v.h = q.h + (v.dir < 0 ? Math.PI : 0);
  }
  for (const p of P) {
    if (p.veh) { p.x = p.veh.x; p.y = p.veh.y; p.h = p.veh.h; p.sp = p.veh.sp }
    else { if (!p.go || dist(p, p.go) < 4) { if (p.wait === undefined || p.wait <= 0) { const a = Math.random() * 6.3, r = 15 + Math.random() * 110, c = p.home; p.go = { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }; p.wait = Math.random() * 14 } else { p.wait -= dt; p.sp = 0 } }
      if (p.go && dist(p, p.go) >= 4) { const a = Math.atan2(p.go.y - p.y, p.go.x - p.x); p.sp = 3.6; p.h += Math.atan2(Math.sin(a - p.h), Math.cos(a - p.h)) * Math.min(1, dt * 5); p.x += Math.cos(a) * p.sp * dt; p.y += Math.sin(a) * p.sp * dt } }
    const L = p.trail[p.trail.length - 1]; if (!L || dist(L, p) > 12) { p.trail.push({ x: p.x, y: p.y }); if (p.trail.length > 90) p.trail.shift() }
  }
  if (warm) return;
  for (const o of O) if (o.own === 'c') { o.prog += dt * .55; if (o.prog >= 100) { o.own = 'f'; o.prog = 0; o.since = 0; score += o.pts; say('ok', `${o.name} captured, +${o.pts} points`, o); const n = o.next.find(x => x.own === 'e') || O.find(x => x.own === 'e' && x.next.some(y => y.own === 'f')); if (n) { n.own = 'c'; n.prog = 4; n.since = 0; say('warn', `${n.name} is under attack`, n) } } }
  score += O.reduce((a, o) => a + (o.own === 'f' ? o.pts : 0), 0) / 100 * dt / 60;
}
/* ---------- the server's own data: one text a second, format in the mod's COC_LiveMap.c ---------- */
const LS = { state: 'wait', n: -1, got: 0, raw: '', side: 'US', first: true, timer: 0, warm: false };
const plain = s => s[0] !== '#' ? s : s.replace(/^#\w+?-/, '').replace(/^(Campaign_)?(MapLocation|Vehicle)_/, '').replace(/_Name.*$/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
const kindOf = p => /Helicopter|UH1|Mi8/i.test(p) ? 'heli' : /Tracked|BTR|LAV|BRDM|BMP|Abrams|M1A|T-?72|Tank/i.test(p) ? 'tank' : /M923|Ural|Zil|Truck|Kamaz/i.test(p) ? 'truck' : 'car';
const KIND = { hq: 'Main base', base: 'Base', relay: 'Radio relay', point: 'Objective' };
function sync(list, got) { for (let i = list.length - 1; i >= 0; i--) if (!got.has(list[i].id)) { if (st.sel === list[i].id) { st.follow = false; select(null) } list.splice(i, 1) } }
function place(u, x, y, deg, kmh) {
  const now = performance.now(); u.sp = kmh / 3.6;
  if (u.nx === undefined || Math.hypot(x - u.x, y - u.y) > 250) { u.x = x; u.y = y; u.trail = [] }           // new, or teleported
  u.fx = u.x; u.fy = u.y; u.nx = x; u.ny = y; u.t0 = now; const h = (deg - 90) * Math.PI / 180; if (u.h === undefined) u.h = h; u.fh = u.h; u.dh = Math.atan2(Math.sin(h - u.h), Math.cos(h - u.h));
}
function glide() {                                          // moves everything smoothly to where the last update put it
  const now = performance.now();
  for (const u of [...V, ...P]) { const k = Math.min(1, (now - u.t0) / 1300); u.x = lerp(u.fx, u.nx, k); u.y = lerp(u.fy, u.ny, k); u.h = u.fh + u.dh * k }
  for (const p of P) { if (p.veh) { p.x = p.veh.x; p.y = p.veh.y } const L = p.trail[p.trail.length - 1]; if (!L || dist(L, p) > 12) { p.trail.push({ x: p.x, y: p.y }); if (p.trail.length > 90) p.trail.shift() } }
}
function take(raw) {
  const L = raw.split('\n').map(l => l.replace(/\r$/, '').split('\t')), rows = k => L.filter(l => l[0] === k), num = s => parseFloat(s) || 0;
  const fresh = LS.first, old = (list, id) => list.find(u => u.id === id); LS.world = L[0][4] || ''; const hour = parseFloat(L[0][3]); if (hour >= 0) st.time = hour;
  const by = {}; rows('P').forEach(l => { if (l[3]) by[l[3]] = (by[l[3]] || 0) + 1 }); const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0]; if (top) LS.side = top[0];
  let got = new Set(); rows('V').forEach(l => { const id = 'v' + l[1]; got.add(id); let v = old(V, id); if (!v) V.push(v = { t: 'v', id, key: l[1] }); const on = +l[12] || 0;
    if (on || v.empty === undefined) v.empty = Date.now(); Object.assign(v, { name: plain(l[3]) || l[2].split('/').pop().replace(/\.et$/, '').replace(/_/g, ' '), kind: kindOf(l[2]), side: l[4], dmg: 100 - (+l[10] < 0 ? 100 : +l[10]), fuel: +l[11], eng: l[13] === undefined ? undefined : l[13] === '1', aboard: on, idle: Math.floor((Date.now() - v.empty) / 6e4) }); place(v, num(l[5]), W - num(l[6]), num(l[8]), num(l[9])) }); sync(V, got);
  got = new Set(); const names = new Set(P.map(p => p.id).concat(OFF.map(p => p.id))); OFF.length = 0;
  rows('P').forEach(l => { const id = 'p' + l[1]; if (!fresh && !names.has(id)) say('info', l[2] + ' joined'); names.delete(id); if (l[11] === 'none' || !l[5]) return OFF.push({ id, name: l[2] });
    got.add(id); let p = old(P, id); if (!p) P.push(p = { t: 'p', id, key: l[1], trail: [], since: 0 }); const was = p.state; Object.assign(p, { name: l[2], side: l[3], squad: plain(l[4]), hp: +l[10] < 0 ? 100 : +l[10], blood: l[13] === undefined ? -1 : +l[13], hurt: l[14] || '', state: l[11], veh: V.find(v => v.key === l[12]) || null }); place(p, num(l[5]), W - num(l[6]), num(l[8]), num(l[9]));
    if (!fresh && was && was !== p.state) { if (p.state === 'dead') say('warn', p.name + ' died', p); else if (p.state === 'down') say('warn', p.name + ' is unconscious', p) } }); sync(P, got);
  got = new Set(); rows('B').forEach(l => { const id = 'o' + l[1], name = plain(l[2]); got.add(id); let o = old(O, id); if (!o) O.push(o = { t: 'o', id, next: [], since: 0 }); const was = o.own, had = o.side, own = l[10] && l[10] !== l[3] ? 'c' : !l[3] ? 'n' : l[3] === LS.side ? 'f' : 'e';
    Object.assign(o, { name, side: l[3], by: l[10], kind: KIND[l[4]] || 'Base', pts: l[4] === 'hq' ? 0 : 1, x: +l[5], y: W - l[6], r: +l[7], sup: +l[8], max: +l[9], prog: +l[11], own });
    if (!fresh && was) { if (own === 'c' && was !== 'c') say('warn', `${name} is being captured by ${o.by}`, o); else if (had !== o.side && o.side) say(own === 'f' ? 'ok' : 'warn', `${name} is now held by ${o.side}`, o) } }); if (got.size || !rows('V').length) sync(O, got);
  const e = rows('E')[0]; LiveIntel(e ? e[1] : ''); LS.first = false; if (fresh) { list(); hud() }
}
const SAY = { wait: 'Waiting for the server…', nomod: 'The mod Piloto\'s Live Admin Map isn\'t running on the server yet. The map starts by itself once it is.', down: 'The server isn\'t answering right now. The map keeps trying.' };
function note() { const el = $('#lmload'), f = $('.lmlive'); if (!el) return; const age = (Date.now() - LS.got) / 1e3, on = LIVE && LS.got && age < 10, far = LIVE && LS.world && !/eden|everdead/i.test(LS.world);
  const m = !ready ? 'Loading Everon…' : !LIVE ? '' : LS.err || (far ? 'The server is on another map. Only Everon can be shown so far.' : LS.got ? '' : SAY[LS.state] || SAY.wait); el.hidden = !m; if (m) el.textContent = m;
  if (LIVE && f) { f.classList.toggle('on', !!on); put(f, `<i></i>${on ? 'Live' : LS.got ? `No new data for ${age < 90 ? Math.round(age) + ' s' : Math.round(age / 60) + ' min'}` : 'Not connected'}`) } }
async function poll() {                                     // runs only while the map is open; the mod stops 45 s after the last ask
  LS.timer = 0; if (LS.busy || !cv || !cv.isConnected) return; LS.busy = true; let wait = 1000; const t = Date.now(), r = await api('live_map').catch(e => ({ ok: false, error: String(e) }));
  if (!r.ok) { LS.err = r.error || 'The live data could not be read.'; wait = 10000 } else { LS.err = ''; LS.state = r.state; if (r.state === 'on') { const n = r.text.split('\t', 3)[2]; if (n !== LS.n) { LS.n = n; LS.got = Date.now(); try { take(r.text) } catch (e) { console.error(e) } } } else if (r.state === 'nomod' || r.state === 'down') wait = 10000 }
  LS.busy = false; note(); LS.timer = setTimeout(poll, Math.max(250, wait - (Date.now() - t)));
}
let score = 2140, feed = [];
function say(k, msg, at, ago = 0) { feed.unshift({ k, msg, at, t: Date.now() - ago * 1e3 }); feed = feed.slice(0, 20); paintFeed() }

/* ---------- view state ---------- */
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const st = { x: W * .5, y: W * .5, z: .05, pitch: 0, yaw: 0, ox: 0, oy: 0, gh: 0, tx: W * .5, ty: W * .5, tz: .05, tp: .82, tw: 0, flat: localStorage.lmMap === '2d', tab: 'players', q: '', sel: null, follow: false, mode: null, style: 'night', panel: innerWidth > 1000, ruler: null, time: 16.2, clock: true,
  lay: { players: true, vehicles: true, objectives: true, areas: false, rings: true, trails: true, names: true, contours: true, grid: true } };
const LAY = [['players', 'Players'], ['vehicles', 'Vehicles'], ['objectives', 'Objectives'], ['rings', 'Capture areas'], ['areas', 'Front line'], ['trails', 'Trails'], ['names', 'Names'], ['contours', 'Height lines', 1], ['grid', 'Grid']];
let cv, cx, glv, ren, cam, cw = 0, ch = 0, dpr = 1, hits = [], C = {}, ckey = '', built = false, last = 0, raf = 0, lastPaint = 0, sig = '', settle = 0, font = 'Inter,sans-serif', hfont = font;
const OWN = { f: 'Ours', e: 'Enemy', c: 'Being captured', n: 'Neutral' }, ZMAX = 3.2, ZMIN = .03;
const gridRef = p => String(Math.floor(clamp(p.x, 0, W - 1) / 10)).padStart(4, '0') + ' ' + String(Math.floor(clamp(W - p.y, 0, W - 1) / 10)).padStart(4, '0');
const all = () => [...P, ...V, ...O], find = id => all().find(u => u.id === id), crew = v => P.filter(p => p.veh === v);
const clockTxt = () => { const m = Math.floor(st.time * 60) % 1440; return String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') };

function colors() {
  const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue('--' + n).trim(), light = cs.colorScheme === 'light', look = st.flat && MapGL.looks.includes(st.style) ? st.style : '', paper = st.style === 'paper' || st.style === 'terrain' || (st.style === 'auto' && light);
  const k = document.documentElement.dataset.theme + st.style + st.flat; if (k === ckey) return; ckey = k; sig = ''; font = g('f') || font; hfont = g('h') || font;
  document.documentElement.classList.toggle('lmnight', st.style === 'dark'); C = { paper, look, gl: paper ? 2 : ['auto', 'paper'].includes(st.style) ? 0 : 1, accent: g('rose'), f: paper ? '#1f6fc4' : '#62b0ff', e: paper ? '#c9302c' : '#ff6a5e', c: paper ? '#b86a00' : '#ffb93f', n: paper ? '#5d6268' : '#aeb4bb', text: paper ? '#1b1a14' : '#f3f5f2', halo: paper ? '#f6f0dcee' : '#0a0d0cdd', body: paper ? '#fffaf0' : '#10140f' };
}
function build() {
  if (built) return; built = true; if (LIVE) return; objectives(); roads = vec.lines.filter(l => l.c > 0 && l.c < 4 && l.len > 700);
  units(); for (let i = 0; i < 160; i++) step(1, true);
  // made up, in the limiter mod's own format
  LiveIntel(`2;CREATURES ARE HUNTING AT ${CT.name.toUpperCase()};${CT.x | 0};${W - CT.y | 0};240#30|82|196|2418|7|3|1|0|0|2|50|30|0|1|${CT.name} / Camurac / Laruns|${CT.x | 0},${W - CT.y | 0}~0,0~0,0|1~1~0|4~1~0|3|14||1|4`);
  feed = []; say('ok', HELD[2].name + ' captured, +100 points', HELD[2], 1260); say('warn', 'LAV-25 is badly damaged', V[6], 420); say('info', 'M1025 Humvee left empty for 47 min', V[7], 180); say('warn', CT.name + ' is under attack', CT, 40);
}

/* ---------- drawing on top of the terrain ---------- */
let boxes = [];
const free = (x, y, w, h) => { for (const b of boxes) if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]) return false; return true };
function text(txt, x, y, o = {}) {
  cx.font = `${o.w || 600} ${o.s || 12}px ${o.f || font}`; const w = cx.measureText(txt).width, X = o.mid ? x - w / 2 : x; if (!o.force && !free(X - 2, y - 11, w + 4, 14)) return false; boxes.push([X - 2, y - 11, w + 4, 14]);
  cx.lineWidth = 3.5; cx.lineJoin = 'round'; cx.strokeStyle = C.halo; cx.strokeText(txt, X, y); cx.fillStyle = o.c || C.text; cx.fillText(txt, X, y); return true;
}
function ringOnGround(x, y, r, col, dash, w = 1.5, fill = 0) {
  cx.beginPath(); let ok = 0; for (let i = 0; i <= 56; i++) { const a = i / 56 * TAU, p = cam.pr(x + Math.cos(a) * r, y + Math.sin(a) * r, 2); if (!p) return; ok++ ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]) }
  if (fill) { cx.globalAlpha = fill; cx.fillStyle = col; cx.fill() } cx.globalAlpha = .9; cx.setLineDash(dash || []); cx.strokeStyle = col; cx.lineWidth = w; cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1;
}
let later = [], names = [], big = [];   // names go on in this order: big places, players, other places, empty vehicles
function objective(o, now) {
  const p = cam.pr(o.x, o.y); if (!p || p[0] < -40 || p[0] > cw + 40 || p[1] < -40 || p[1] > ch + 60) return; const [x, y] = p, c = C[o.own], on = st.sel === o.id, k = on || o.own === 'c' || !o.pts ? 1 : clamp(p[2] / .15, .42, 1);   // 84 of them: small from far away
  if (st.lay.rings && o.r * p[2] > 14) ringOnGround(o.x, o.y, o.r, c, o.own === 'f' ? null : [6, 5], 1.3, .1);
  if (o.own === 'c' && !still) { const t = now / 1600 % 1; cx.beginPath(); cx.arc(x, y, 15 + t * 24, 0, 7); cx.strokeStyle = c; cx.globalAlpha = 1 - t; cx.lineWidth = 2; cx.stroke(); cx.globalAlpha = 1 }
  cx.save(); cx.translate(x, y); cx.scale(k, k); cx.beginPath(); if (o.own === 'e') { cx.moveTo(0, -14); cx.lineTo(14, 0); cx.lineTo(0, 14); cx.lineTo(-14, 0); cx.closePath() } else if (o.own === 'c') cx.arc(0, 0, 12, 0, 7); else cx.rect(o.own === 'f' ? -15 : -11, -11, o.own === 'f' ? 30 : 22, 22);
  cx.fillStyle = C.body; cx.fill(); cx.fillStyle = c; cx.globalAlpha = .28; cx.fill(); cx.globalAlpha = 1; cx.lineWidth = (on ? 3 : 2) / Math.sqrt(k); cx.strokeStyle = on ? C.text : c; cx.stroke();
  if (o.own === 'c') { cx.beginPath(); cx.arc(0, 0, 17, -Math.PI / 2, -Math.PI / 2 + TAU * o.prog / 100); cx.lineWidth = 4; cx.strokeStyle = c; cx.stroke() }
  cx.strokeStyle = C.paper ? c : C.text; cx.lineWidth = 1.7; cx.beginPath(); if (!o.pts) { cx.moveTo(-6, 5); cx.lineTo(0, -6); cx.lineTo(6, 5); cx.closePath(); cx.stroke() } else if (k > .6) { cx.moveTo(-3.5, 6); cx.lineTo(-3.5, -6); cx.lineTo(5, -3); cx.lineTo(-3.5, 0); cx.stroke() } cx.restore();
  boxes.push([x - 16 * k, y - 14 * k, 32 * k, 28 * k]); hits.push({ u: o, x: x - 16 * k, y: y - 15 * k, w: 32 * k, h: 30 * k });
  const main = on || o.own === 'c' || !o.pts, name = () => { if (text(o.name, x, y + 9 + 21 * k, { mid: 1, s: main || k === 1 ? 12.5 : 12, w: main || k === 1 ? 700 : 600, force: main }) && (main || p[2] > .13)) text(o.own === 'c' ? `${Math.round(o.prog)}% captured` : o.pts && !LIVE ? o.pts + ' pts' : o.kind, x, y + 23 + 21 * k, { mid: 1, s: 12, w: 500, c }) }; if (main) big.push(name); else if (p[2] > .055 && st.lay.names) names.push(name);
}
const HULL = (() => { const h = new Path2D(), t = new Path2D(), k = new Path2D(), c = new Path2D(); h.ellipse(2, 0, 9, 4.6, 0, 0, 7); h.rect(-15, -1.2, 9, 2.4); h.rect(-16, -4, 2.4, 8); t.rect(-9, -6.5, 18, 13); t.rect(7, -1.2, 10, 2.4); k.rect(-11, -5, 15, 10); k.rect(5.5, -4.5, 6, 9); c.roundRect(-9, -5, 18, 10, 3); return { heli: h, tank: t, truck: k, car: c } })();
function vehicle(v, now) {
  const up = v.kind === 'heli' && v.sp && !st.flat ? 95 * E : 0, g0 = cam.pr(v.x, v.y), p = up ? cam.pr(v.x, v.y, up) : g0; if (!p || !g0) return; const [x, y] = p, n = crew(v).length, on = st.sel === v.id, c = v.dmg > 60 ? C.c : n ? C.f : C.n, B = HULL[v.kind];
  if (up) { cx.strokeStyle = c; cx.globalAlpha = .6; cx.lineWidth = 1.3; cx.setLineDash([3, 3]); cx.beginPath(); cx.moveTo(x, y); cx.lineTo(g0[0], g0[1]); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1 }
  cx.save(); cx.translate(x, y); cx.rotate(v.h + cam.yaw); cx.lineJoin = 'round'; const s = (v.kind === 'heli' ? 1.15 : 1) * clamp(p[2] * .9, 1, 2); cx.scale(s, s); cx.lineWidth = on ? 6 : 4; cx.strokeStyle = on ? C.accent : C.body; cx.stroke(B); cx.fillStyle = c; cx.fill(B);
  if (v.kind === 'heli') { cx.rotate(still || !(v.eng === undefined ? v.sp > 1.5 : v.eng) ? .6 : now / 90);   /* mods before 1.0.2 don't send the engine: moving counts */ cx.globalAlpha = .8; cx.lineWidth = 1.6; cx.strokeStyle = c; cx.beginPath(); cx.moveTo(-14, 0); cx.lineTo(14, 0); cx.moveTo(0, -14); cx.lineTo(0, 14); cx.stroke() } cx.restore();
  if (n) { cx.beginPath(); cx.arc(x + 12, y - 11, 7.5, 0, 7); cx.fillStyle = C.body; cx.fill(); cx.lineWidth = 1.5; cx.strokeStyle = c; cx.stroke(); cx.fillStyle = C.paper ? C.f : C.text; cx.font = `700 11px ${font}`; cx.textAlign = 'center'; cx.fillText(n, x + 12, y - 7.1); cx.textAlign = 'left' }
  boxes.push([x - 13, y - 13, 32, 26]); hits.push({ u: v, x: x - 15, y: y - 15, w: 34, h: 30 }); if (st.lay.names) { if (!n) later.push(() => text(v.name, x + 22, y + 5, { w: 500, s: 12, force: on })); else { const c = crew(v); who.push([2, () => label('v' + v.id, [{ x, y }], [{ t: c.slice(0, 3).map(p => p.name).join(', ') + (n > 3 ? ` +${n - 3}` : ''), u: n === 1 ? c[0] : v }, { t: v.name, u: v, w: 500, s: 12 }], 22)]) } }
}
function man(p, x, y, on) {
  const r = 8; cx.save(); cx.translate(x, y); cx.rotate(p.h + cam.yaw); cx.beginPath(); cx.moveTo(r + 3, 0); cx.lineTo(-r * .8, r * .85); cx.lineTo(-r * .35, 0); cx.lineTo(-r * .8, -r * .85); cx.closePath(); cx.lineJoin = 'round'; cx.lineWidth = on ? 6 : 4; cx.strokeStyle = on ? C.accent : C.body; cx.stroke(); cx.fillStyle = tint(p); cx.fill(); cx.restore();
}
const tint = p => p.state === 'dead' ? C.n : LIVE && p.side && p.side !== LS.side ? C.e : p.hp < 40 || p.state === 'down' ? C.c : C.f;
// Everyone keeps their own arrow and name. Arrows on the same spot are pushed apart just enough to tell them apart, with a thin line to the real spot.
const GAP = 23, ROWS = 12, sides = new Map(); let who = [], eased = 0;
function spread(L, icons) {
  L.sort((a, b) => a.p.id < b.p.id ? -1 : 1).forEach((q, i) => { q.x += Math.cos(i * 2.4) * .5; q.y += Math.sin(i * 2.4) * .5 });
  for (let n = L.length > 60 ? 30 : 0; n < 50; n++) { let hit = false; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], dx = b.x - a.x, dy = b.y - a.y; if (dx > GAP || dx < -GAP || dy > GAP || dy < -GAP) continue; const d = Math.hypot(dx, dy) || .01; if (d >= GAP - .3) continue; const k = (GAP - d) / d / 2; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; hit = true }
    for (const a of L) for (const o of icons) { const dx = a.x - o.x, dy = a.y - o.y, d = Math.hypot(dx, dy) || .01; if (d < o.r - .3) { a.x += dx * (o.r - d) / d; a.y += dy * (o.r - d) / d; hit = true } } if (!hit) break }
  const now = performance.now(), ease = 1 - Math.pow(.0001, Math.min(1, (now - eased) / 1e3)); eased = now;
  for (const q of L) { const p = q.p, k = still || !p.off ? 1 : ease; p.off = [lerp(p.off ? p.off[0] : 0, q.x - q.tx, k), lerp(p.off ? p.off[1] : 0, q.y - q.ty, k)]; q.x = q.tx + p.off[0]; q.y = q.ty + p.off[1]; p.at = [q.x, q.y] }
}
// One line per name beside the arrows, on the first side with room; it stays on that side while there is room, so it doesn't jump around
function label(key, dots, rows, gap = 15, side = -1, dry = false) {
  const h = 16, H = rows.length * h, w = Math.max(...rows.map(r => { cx.font = `${r.w || 600} ${r.s || 12.5}px ${font}`; return cx.measureText(r.t).width })), X = dots.map(d => d.x), Y = dots.map(d => d.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), my = (y0 + y1) / 2, mx = (x0 + x1) / 2;
  const l = cw > 1000 && st.panel ? 300 : 4, R = cw - (cw > 760 && st.sel ? 376 : 4), opts = [], many = dots.length > 1;
  [0, 24, 56, 96].forEach((e, n) => { const g = gap + e; for (const s of many ? [0, 1] : [0, 1, 2, 3]) for (const v of many ? [0, -.45, .45] : [0]) opts.push({ s, n, k: s + '/' + n + '/' + v, cost: n * 10 + (v ? 6 : 0) + (side >= 0 && s !== side ? 34 : 0), x: s === 0 ? x1 + g : s === 1 ? x0 - g - w : mx - w / 2, y: s === 2 ? y1 + g : s === 3 ? y0 - g - H : my - H / 2 + v * H }) });
  const bad = o => { let a = 0; if (o.x < l || o.x + w > R || o.y < 4 || o.y + H > ch - 4) a += 4e3; for (const b of boxes) { const i = Math.min(o.x + w + 3, b[0] + b[2]) - Math.max(o.x - 3, b[0]), j = Math.min(o.y + H, b[1] + b[3]) - Math.max(o.y, b[1]); if (i > 0 && j > 0) a += i * j } return a };
  opts.sort((a, b) => a.cost - b.cost); let o = opts.find(q => !bad(q)); if (!o) { let least = 1e9; for (const q of opts) { const a = bad(q) + q.cost * 4; if (a < least) { least = a; o = q } } } else { const had = opts.find(q => q.k === sides.get(key)); if (had && had !== o && had.cost <= o.cost + 6 && !bad(had)) o = had }
  if (dry) return o.s === side && !bad(o);
  sides.set(key, o.k); const { x, y } = o, i = o.s, left = i === 1;
  if (many || o.n) rows.forEach((r, n) => { const d = r.d || dots[0], a = left ? x + w + 4 : i === 0 ? x - 4 : x + w / 2, b = i < 2 ? y + n * h + 8 : i === 2 ? y : y + H, L = Math.hypot(a - d.x, b - d.y); if (L < 24 || r.many || (n && !r.d)) return; for (const [c, t] of [[C.halo, 2.6], [r.c || C.text, 1]]) { cx.strokeStyle = c; cx.lineWidth = t; cx.beginPath(); cx.moveTo(a, b); cx.lineTo(d.x + (a - d.x) / L * 11, d.y + (b - d.y) / L * 11); cx.stroke() } });
  rows.forEach((r, n) => { cx.font = `${r.w || 600} ${r.s || 12.5}px ${font}`; const W2 = cx.measureText(r.t).width, X2 = left ? x + w - W2 : i === 0 ? x : x + (w - W2) / 2; text(r.t, X2, y + n * h + 12, { force: 1, w: r.w, s: r.s || 12.5, c: r.c }); hits.push({ u: r.u, many: r.many, x: X2, y: y + n * h + 1, w: W2, h: h - 2 }) });
  boxes.push([x - 3, y, w + 6, H]);
}
function people(sel) {
  const icons = hits.map(h => ({ x: h.x + h.w / 2, y: h.y + h.h / 2, r: h.w / 2 + 10 }));   // vehicles and objectives, drawn before
  const L = []; for (const p of P) { p.at = null; if (p.veh && st.lay.vehicles) continue; const q = cam.pr(p.x, p.y, 1); if (q && q[0] > -30 && q[0] < cw + 30 && q[1] > -30 && q[1] < ch + 30) L.push({ p, x: q[0], y: q[1], tx: q[0], ty: q[1] }) } spread(L, icons);
  for (const q of L) if (Math.hypot(q.x - q.tx, q.y - q.ty) > 7) { cx.strokeStyle = tint(q.p); cx.globalAlpha = .65; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(q.x, q.y); cx.lineTo(q.tx, q.ty); cx.stroke(); cx.globalAlpha = 1 }
  for (const q of L.sort((a, b) => (a.p === sel) - (b.p === sel))) { man(q.p, q.x, q.y, sel === q.p); hits.push({ u: q.p, x: q.x - 9, y: q.y - 9, w: 18, h: 18 }); boxes.push([q.x - 9, q.y - 9, 18, 18]) } if (!st.lay.names) return;
  const left = new Set(L); for (const q of L) { if (!left.delete(q)) continue; const G = [q]; for (const a of G) for (const b of left) if (Math.hypot(a.x - b.x, a.y - b.y) < 34) { left.delete(b); G.push(b) }
    // half the names left of the group, half right, so the lines stay short and don't cross
    const col = (key, H, side, dry) => { H.sort((a, b) => (b.p === sel) - (a.p === sel)); const show = H.length > ROWS ? H.slice(0, ROWS - 1) : H, rest = H.length - show.length, rows = [...show].sort((a, b) => a.y - b.y).map(z => ({ t: z.p.name, u: z.p, d: z, c: tint(z.p) === C.f ? C.text : tint(z.p) })); if (rest) rows.push({ t: `+${rest} more`, many: G.map(z => z.p), w: 500 }); return label(key, H, rows, 15, side, dry) };
    const key = G.map(z => z.p.id).sort()[0]; if (G.length === 1) { who.push([1, () => col(key, G)]); continue }
    const X = [...G].sort((a, b) => a.x - b.x), A = X.slice(0, X.length >> 1), B = X.slice(X.length >> 1);   // no room on one side: all in one column
    who.push([G.length, () => { if (col(key + 'l', A, 1, true) && col(key + 'r', B, 0, true)) { col(key + 'l', A, 1); col(key + 'r', B, 0) } else col(key, G) }]);
  }
}
function overlay(now) {
  const g = cx; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cw, ch); boxes = []; hits = []; later = []; names = []; big = []; who = []; const sel = st.sel && find(st.sel);
  if (st.lay.trails && st.lay.players) for (const p of P) { if (p.veh && crew(p.veh)[0] !== p) continue; const on = sel === p || (sel && sel === p.veh), T = p.trail, up = p.veh && p.veh.kind === 'heli' ? 95 * E : 1; let a = null; g.lineCap = 'round'; g.strokeStyle = on ? C.accent : C.f; for (let i = 0; i < T.length; i++) { const b = cam.pr(T[i].x, T[i].y, up); if (a && b) { const f = i / T.length; g.globalAlpha = f * f * (on ? .95 : .7); g.lineWidth = 1 + f * (on ? 3 : 1.8); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke() } a = b } } g.globalAlpha = 1;
  if (st.lay.objectives) [...O].sort((a, b) => (a.id === st.sel) - (b.id === st.sel) || (a.own === 'c') - (b.own === 'c')).forEach(o => objective(o, now));
  if (st.lay.vehicles) [...V].sort((a, b) => a.y - b.y).forEach(v => vehicle(v, now));
  if (st.lay.players) people(sel);
  big.forEach(f => f()); who.sort((a, b) => b[0] - a[0]).forEach(f => f[1]()); names.forEach(f => f()); later.forEach(f => f());
  const sp = sel && sel.t === 'p' && sel.at || sel && cam.pr(sel.x, sel.y, sel.kind === 'heli' && sel.sp ? 95 * E : 0); if (sp) { const r = 23 + (still ? 0 : Math.sin(now / 260) * 1.5); g.strokeStyle = C.accent; g.lineWidth = 2.5; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(sp[0], sp[1], r, i * Math.PI / 2 + .35, (i + 1) * Math.PI / 2 - .35); g.stroke() } }
  if (st.ruler) { const a = st.ruler.a, b = st.ruler.b || st.mouse || a, n = 60; let z = null; g.lineCap = 'round'; for (const [c, w] of [[C.halo, 6], [C.accent, 2.6]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = 0; i <= n; i++) { z = cam.pr(lerp(a.x, b.x, i / n), lerp(a.y, b.y, i / n), 3) || z; if (z) i ? g.lineTo(z[0], z[1]) : g.moveTo(z[0], z[1]) } g.stroke() } if (z) { const d = dist(a, b), br = (Math.atan2(b.x - a.x, a.y - b.y) * 180 / Math.PI + 360) % 360, up = Math.round(hAt(b.x, b.y) - hAt(a.x, a.y)); text(`${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(2) + ' km'}   ${Math.round(br)}°   ${up >= 0 ? '+' : ''}${up} m`, z[0], z[1] - 16, { force: 1, s: 14, mid: 1 }) } }
}
const low = () => cw < 760 && st.sel;
function frame(now) {
  raf = 0; if (!cv || !cv.isConnected) { cv = null; if (ren) ren.free(); ren = null; return }
  const dt = Math.min(.25, (now - last) / 1e3 || 0); last = now; step(dt); if (st.clock && !LIVE) st.time = (st.time + dt / 360) % 24;
  const s = st.sel && find(st.sel); if (s && st.follow) { st.tx = s.x; st.ty = s.y; if (!st.flat && s.sp > 1.5) { const w = -(s.h + Math.PI / 2); st.tw += Math.atan2(Math.sin(w - st.tw), Math.cos(w - st.tw)) * Math.min(1, dt * .9) } }
  const e = still ? 1 : 1 - Math.pow(st.intro ? .16 : .0009, dt); if (st.intro && Math.abs(st.pitch - st.tp) < .02) st.intro = false;
  const wide = cw > 1000; st.ox = lerp(st.ox, ((wide && st.panel ? 290 : 0) - (wide && st.sel ? 300 : 0)) / 2, e); st.oy = lerp(st.oy, low() ? -ch * .2 : wide && !st.flat ? 20 : 0, e);
  st.z = Math.exp(lerp(Math.log(st.z), Math.log(st.tz), e)); st.pitch = lerp(st.pitch, st.flat ? 0 : st.tp, e); st.yaw += (st.tw - st.yaw) * e; st.gh = lerp(st.gh, gnd(st.x, st.y), Math.min(1, e * .7));
  if (st.pin) { cam = eye(); const q = cam.plane(st.pin.x, st.pin.y, st.pin.g); st.x = st.tx = clamp(st.x + st.pin.w.x - q.x, 0, W); st.y = st.ty = clamp(st.y + st.pin.w.y - q.y, 0, W); if (Math.abs(st.z / st.tz - 1) < .001) st.pin = null } else { st.x = lerp(st.x, st.tx, e); st.y = lerp(st.y, st.ty, e) }
  colors(); cam = eye();
  // the terrain is only drawn again when the view, the light or an owner changes
  const L = st.lay, k = [st.x.toFixed(1), st.y.toFixed(1), st.z.toFixed(4), st.pitch.toFixed(3), st.yaw.toFixed(3), st.ox | 0, st.oy | 0, st.gh.toFixed(1), st.flat ? 0 : Math.floor(st.time * 30), cw, ch, C.gl, L.areas, L.contours, L.grid, O.map(o => o.own).join('')].join();
  const moving = k !== sig; if (ren && ready) { if (k !== sig) { settle = now; st.fresh = false } if (!st.fresh && ren.stale(cam) && now - settle > (sig ? 120 : 0) || (st.intro !== true && ren.stale(cam) && now - (st.locAt || 0) > 700)) { ren.local(cam, C.gl); st.locAt = now; sig = '' } if (k !== sig) { sig = k; ren.draw(cam, { style: C.gl, look: C.look, time: st.time, obj: O, colors: [C.f, C.c, C.n, C.e], areas: L.areas, contours: L.contours, grid: L.grid }) } }
  overlay(now); const cp = $('#lmcomp svg'); if (cp) cp.style.transform = `rotate(${st.yaw}rad)`; if (now - lastPaint > 1000) { lastPaint = now; live() }
  // full speed while the view moves; about 10 frames a second while another window is in use
  const away = !document.hasFocus() && now - used > 5000; if ((moving || drag2) && !away) raf = requestAnimationFrame(frame); else idle = setTimeout(() => { idle = 0; raf = requestAnimationFrame(frame) }, away ? 100 : 24);
}
let idle = 0, drag2 = false, ready = false, used = -1e9;   // used: when the mouse or a key last did something here, which counts even without focus
const eye = () => (st.flat ? MapGL.camera2 : MapGL.camera)(st, cw, ch), wake = () => { if (idle) { clearTimeout(idle); idle = 0; raf = requestAnimationFrame(frame) } };

/* ---------- panels ---------- */
const RUL = n => `<svg class="i" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 16.5 16.5 3 21 7.5 7.5 21zM7 12.5l2 2M10.5 9l2.5 2.5M14 5.5l2 2"/></svg>`;
const mine = o => o === 'f' ? 'ok' : o === 'e' ? 'bad' : o === 'c' ? 'warn' : '';
const near = u => O.reduce((a, o) => dist(o, u) < dist(a, u) ? o : a, O[0]);
const km = d => d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km';
VIEWS.map = () => { setTimeout(attach, 0); return `<div class="lm" id="lm"><canvas id="lmg" aria-hidden="true"></canvas><canvas id="lmc" tabindex="0" aria-label="Live map. Everything on it is also in the list."></canvas>
 <div class="lmtop"><button class="btn ico lmp" data-a="lmPanel" title="Show or hide the list" aria-label="Show or hide the list">${ic('menu', 18)}</button><div class="lmhud lmp" id="lmhud"></div><div class="lmp lmsty" id="lmsty" role="group" aria-label="Map style"></div></div>
 <aside class="lmside lmp" id="lmside"><div class="seg lmseg" id="lmseg"></div><div class="lmq">${ic('search', 15)}<input id="lmq" placeholder="Find on the map" aria-label="Find on the map" autocomplete="off"></div><div class="lmlist" id="lmlist"></div></aside>
 <div class="lmmode lmp" id="lmmode" hidden></div>
 <section class="lmcard lmp" id="lmcard" hidden></section><section class="lmintel lmp" id="lmintel" aria-label="Round Intel" hidden></section>
 <div class="lmfeed" id="lmfeed" aria-live="polite"></div>
 <div class="lmtools"><div class="lmp lmlay" id="lmlay" hidden></div><div class="lmp lmbar"><div id="lm3d" role="group" aria-label="Map type"></div><button id="lmcomp" data-a="lmNorth" title="Turn north up" aria-label="Turn north up"><svg width="22" height="22" viewBox="0 0 26 26" aria-hidden="true"><path d="M13 2l4.5 11h-9z" fill="var(--e1)"/><path d="M13 24l4.5-11h-9z" fill="currentColor" opacity=".55"/></svg></button><button data-a="lmLay" title="What the map shows" aria-label="Layers">${ic('layers', 18)}</button><button data-a="lmRule" title="Measure distance and direction" aria-label="Measure">${RUL(18)}</button><button data-a="lmFit" title="Show the whole island" aria-label="Show the whole island">${ic('expand', 18)}</button><button data-a="lmZ" data-v="1.6" title="Zoom in" aria-label="Zoom in">+</button><button data-a="lmZ" data-v="0.625" title="Zoom out" aria-label="Zoom out">−</button></div></div>
 <div class="lmfoot lmp"><span class="lmscale" id="lmscale"><i></i><b></b></span><span id="lmpos"></span><span class="lmlive"><i></i>${LIVE ? 'Not connected' : 'Preview: real Everon, made-up players'}</span></div><div class="lmload lmp" id="lmload">Loading Everon…</div>
 <div class="lmmenu lmp" id="lmmenu" role="menu" hidden></div></div>` };

const put = (el, h) => { if (el && el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h } };
function hud() { const n = k => O.filter(o => o.own === k && o.pts).length, r = O.reduce((a, o) => a + (o.own === 'f' ? o.pts : 0), 0), tot = O.filter(o => o.pts).length, el = $('#lmhud'); if (!el) return;
  put(el, `<div><span>Objectives</span><b>${n('f')}<small> of ${tot}</small></b></div><div class="lmown" title="${n('f')} ours, ${n('c')} being captured, ${n('n')} neutral, ${n('e')} enemy">${['f', 'c', 'n', 'e'].map(k => `<i class="${k}" style="flex:${n(k)}"></i>`).join('')}</div>${LIVE ? '' : `<div><span>Points</span><b>${Math.floor(score).toLocaleString('en')}<small> +${r / 100 | 0}/min</small></b></div>`}<div class="lmhp"><span>Players</span><b>${P.length + OFF.length}${LIVE ? '' : '<small> of 24</small>'}</b></div>${intel ? `<button class="lmthr t${intel.level}" data-a="lmThreat" aria-expanded="${!!st.intel}" title="Threat level ${intel.level} of 4. Click for Round Intel"><span>Threat</span><b>${THREAT[intel.level]}</b><i>${[1, 2, 3, 4].map(k => `<u class="${k <= intel.level ? 'on' : ''}"></u>`).join('')}</i></button>` : ''}`) }
/* Round Intel of the mod "COC Vehicle Limiter - Everdead", in the text that mod itself sends to players: "level;event;x;z;seconds#held|all|minutes|…".
   Without that mod there is no text, and nothing of this shows. */
const THREAT = ['Calm', 'Stirring', 'Surge', 'Invasion', 'Extinction']; let intel = null, intelRaw = '';
const say1 = t => (t = String(t || '').trim(), /[a-z]/.test(t) ? t : t.charAt(0) + t.slice(1).toLowerCase());
function readIntel(raw) { if (!raw) return null; const [a, b = ''] = raw.split('#'), p = a.split(';'), s = b.split('|'), n = i => parseInt(s[i], 10) || 0, at = (s[15] || '').split('~'), th = (s[17] || '').split('~');
  return { level: clamp(parseInt(p[0], 10) || 0, 0, 4), event: p.length >= 5 ? { text: p[1], x: +p[2], y: W - p[3], left: +p[4], got: Date.now() } : null, stats: b ? [['Round time', n(2) >= 60 ? `${n(2) / 60 | 0} h ${n(2) % 60} min` : n(2) + ' min'], ['Time of day', s[12] === '1' ? 'Night' : 'Day'], ['Infected killed', n(3).toLocaleString('en')], ['Hordes', n(4)], ['Creature surges', n(5)], ['Tripods destroyed', n(6)], ['Armadas', n(7)], ['Abductions', n(8)], ['Mini bosses killed', n(9)], ['Nights', n(13)]] : [],
    need: Math.max(1, n(18)), open: (s[14] || '').split(' / ').filter(Boolean).map((name, i) => ({ name, there: parseInt(th[i], 10) || 0, at: at[i] })) } }
function threat() { const el = $('#lmintel'), I = intel; if (!el) return; if (!I || !st.intel) { el.hidden = true; return } const left = I.event ? I.event.left - (Date.now() - I.event.got) / 1000 : 0; el.hidden = false;
  put(el, `<header><span class="grow"><b>Threat: ${THREAT[I.level]}</b><small>Level ${I.level} of 4</small></span><button class="btn ico" data-a="lmThreat" title="Close" aria-label="Close">${ic('x', 16)}</button></header>${left > 0 ? `<button class="lmev" data-a="lmEvent">${ic('alert', 16)}<span class="grow">${esc(say1(I.event.text))}</span><small>${left > 60 ? Math.ceil(left / 60) + ' min' : 'now'}</small></button>` : ''}${I.open.length ? `<h4>Open points</h4>${I.open.map((o, i) => `<button class="lmop" data-a="lmOpen" data-v="${i}"><span class="grow">${esc(o.name)}</span><small>${o.there} there${o.there < I.need ? `, needs ${I.need}` : ''}</small></button>`).join('')}` : ''}${I.stats.length ? `<h4>This round</h4><dl>${I.stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}`) }
window.LiveIntel = raw => { if (raw === intelRaw) return; intelRaw = raw; intel = readIntel(raw); $('#lm')?.classList.toggle('hasintel', !!intel); hud(); threat() };
function list() {
  const el = $('#lmlist'); if (!el) return; const q = st.q.toLowerCase(), f = u => !q || [u.name, u.squad, u.kind, u.t === 'o' ? OWN[u.own] : ''].join(' ').toLowerCase().includes(q);
  put($('#lmseg'), [['players', 'Players'], ['objectives', 'Objectives'], ['vehicles', 'Vehicles']].map(([k, l]) => `<button class="${st.tab === k ? 'on' : ''}" data-a="lmTab" data-v="${k}">${l}</button>`).join(''));
  const row = (u, l, sub, r) => `<button class="lmr ${st.sel === u.id ? 'on' : ''}" data-a="lmSel" data-v="${u.id}">${l}<span class="grow"><b>${esc(u.name)}</b><small>${sub}</small></span>${r}</button>`;
  const y = el.scrollTop; let h = '';
  if (st.tab === 'players') { const by = {}; P.filter(f).forEach(p => (by[p.squad || 'No squad'] = by[p.squad || 'No squad'] || []).push(p)); h = Object.entries(by).map(([s, a]) => `<div class="lmg">${esc(s)}<span>${a.length}</span></div>` + a.map(p => row(p, av(p.name, 28), p.state === 'dead' ? 'Dead' : p.veh ? 'In ' + esc(p.veh.name) : near(p) ? `${km(dist(near(p), p))} from ${esc(near(p).name)}` : 'Grid ' + gridRef(p), `<span class="lmhpb" title="Health ${p.hp}%"><i class="${p.hp < 40 ? 'warn' : ''}" style="width:${p.hp}%"></i></span>`)).join('')).join(''); const off = OFF.filter(f); if (off.length) h += `<div class="lmg">Not in the world<span>${off.length}</span></div>` + off.map(p => `<div class="lmr off">${av(p.name, 28)}<span class="grow"><b>${esc(p.name)}</b><small>Choosing a spawn or in Game Master</small></span></div>`).join('') }
  else if (st.tab === 'objectives') h = ['c', 'f', 'e', 'n'].map(k => { const a = O.filter(o => o.own === k && f(o)); return a.length ? `<div class="lmg">${OWN[k]}<span>${a.length}</span></div>` + a.map(o => row(o, `<span class="lmo ${k}"></span>`, k === 'c' ? `${Math.round(o.prog)}% captured` : o.pts ? (LIVE ? o.kind + ' · ' : 'Grid ') + gridRef(o) : 'Main base', o.pts && !LIVE ? `<span class="lmpts">${o.pts} pts</span>` : '')).join('') : '' }).join('');
  else h = V.filter(f).map(v => row(v, `<span class="lmvi">${ic(v.kind === 'heli' ? 'heli' : 'car', 17)}</span>`, crew(v).length ? crew(v).map(p => esc(p.name)).join(', ') : v.idle ? `Empty for ${v.idle} min` : 'Empty', v.dmg >= 100 ? '<span class="chip warn">Wreck</span>' : v.dmg > 60 ? '<span class="chip warn">Damaged</span>' : v.fuel >= 0 && v.fuel < 15 ? '<span class="chip warn">Low fuel</span>' : '')).join('');
  el.innerHTML = h || `<div class="lmnone">${q ? 'Nothing matches.' : 'Nothing here yet.'}</div>`; el.scrollTop = y;
}
const bar = (l, v, warn) => `<div class="lmb"><span>${l}</span><div><i class="${warn ? 'warn' : ''}" style="width:${v}%"></i></div><b>${Math.round(v)}%</b></div>`;
const wounds = s => { const t = s.split(',').map(w => w.replace(/ (\d+)$/, ' $1%')).join(', '); return t[0].toUpperCase() + t.slice(1) };   // the mod's "bleeding,left leg 20"
const facts = a => `<dl>${a.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const act = (a, l, i, c = '') => `<button class="btn sm ${c}" data-a="${a}">${ic(i, 15)}${l}</button>`;
const link = u => `<button class="lmlink" data-a="lmSel" data-v="${u.id}">${esc(u.name)}</button>`;
function card(full) {
  const el = $('#lmcard'), u = st.sel && find(st.sel); if (!el) return; el.hidden = !u; $('#lm').classList.toggle('hascard', !!u); if (!u) return;
  if (!full && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  let head, body, acts; const fol = u.t !== 'o' ? act('lmFollow', st.follow ? 'Following' : 'Follow', 'crosshair', st.follow ? 'on' : '') : '';
  if (u.t === 'p') { head = [av(u.name, 38), u.squad ? 'Squad ' + u.squad : 'No squad'];
    body = bar('Health', u.hp, u.hp < 40) + (u.blood >= 0 && u.blood < 100 ? bar('Blood', u.blood, u.blood < 60) : '') + facts([...u.hurt ? [['Wounds', esc(wounds(u.hurt))]] : [], ['Grid', gridRef(u)], ['Speed', Math.round(u.sp * 3.6) + ' km/h'], ['Near', near(u) ? link(near(u)) : 'Nothing'], ['Vehicle', u.veh ? link(u.veh) : 'On foot'], ...LIVE ? [['State', { alive: 'Alive', dead: 'Dead', down: 'Unconscious' }[u.state]], ['Side', esc(u.side || 'None')]] : [['Online for', dur(u.since)], ['Ping', u.ping + ' ms']]]);
    acts = fol + (LIVE ? '' : act('lmMsg', 'Message', 'msg')) + act('lmTp', 'Teleport', 'pin') + (u.state === 'dead' ? '' : act('lmHeal', 'Heal', 'heart')) + act('lmKick', 'Kick', 'kick', 'dan') }
  else if (u.t === 'v') { const c = crew(u); head = [`<span class="lmvi big">${ic(u.kind === 'heli' ? 'heli' : 'car', 22)}</span>`, c.length ? `${c.length} on board` : u.idle ? `Empty for ${u.idle} min` : 'Empty'];
    body = (u.fuel < 0 ? '' : bar('Fuel', u.fuel, u.fuel < 15)) + bar('Condition', 100 - u.dmg, u.dmg > 60) + facts([['Grid', gridRef(u)], ['Speed', Math.round(u.sp * 3.6) + ' km/h'], ['Near', near(u) ? link(near(u)) : 'Nothing'], ['Crew', c.map(link).join(', ') || (u.aboard ? `${u.aboard} on board` : 'Nobody')]]);
    acts = fol + act('lmFix', 'Repair and refuel', 'tools') + act('lmDel', st.sure === u.id ? 'Really delete?' : 'Delete', 'trash', 'dan') }
  else { const at = P.filter(p => dist(p, u) < u.r + 150); head = [`<span class="lmo big ${u.own}"></span>`, `${esc(u.kind)} · ${OWN[u.own]}`];
    body = (u.own === 'c' ? bar('Captured', u.prog, 1) : '') + facts([...LIVE ? [['Held by', esc(u.side || 'Nobody')]] : [['Worth', u.pts ? u.pts + ' points' : 'No points']], ['Supplies', u.sup.toLocaleString('en') + (u.max ? ' of ' + u.max.toLocaleString('en') : '')], ['Grid', gridRef(u)], LIVE ? [u.own === 'c' ? 'Captured by' : 'Radius', u.own === 'c' ? esc(u.by) : u.r + ' m'] : [u.own === 'c' ? 'Under attack for' : 'Held for', u.own === 'n' ? 'Nobody holds it' : dur(u.since)], ['Players here', at.map(link).join(', ') || 'Nobody']]);
    acts = (LIVE ? '' : act('lmMsg', 'Message players here', 'msg')) + act('lmBring', 'Teleport a player here', 'pin') }
  const h = `<header>${head[0]}<div class="grow"><b>${esc(u.name)}</b><small>${head[1]}</small></div><button class="btn ico sm gh" data-a="lmClose" aria-label="Close">${ic('x', 17)}</button></header><div class="lmcb">${body}</div>${st.msg ? `<div class="lmsg"><input class="in" id="lmtxt" placeholder="Message to ${u.t === 'o' ? 'players at ' + esc(u.name) : esc(u.name)}" maxlength="120"><button class="btn sm pri" data-a="lmSend">Send</button></div>` : ''}<footer>${acts}</footer>`;
  if (el.dataset.h !== h || full) { const f = document.activeElement && el.contains(document.activeElement) && document.activeElement.dataset.a; el.innerHTML = h; el.dataset.h = h; if (f) { const b = $(`[data-a=${f}]`, el); b && b.focus({ preventScroll: true }) } }
}
function paintFeed() { const el = $('#lmfeed'); if (!el) return; const n = Date.now(); el.innerHTML = feed.slice(0, 2).map((x, i) => `<button class="lmp" data-a="lmFeed" data-v="${i}"><i class="${x.k}"></i><span>${esc(x.msg)}</span><small>${n - x.t < 60000 ? 'now' : Math.round((n - x.t) / 6e4) + ' min'}</small></button>`).join('') }
function live() { styles(); threat(); if (LIVE) note(); P.forEach(p => p.since++); O.forEach(o => o.since++); hud(); if (!$('#lmlist')?.matches(':active')) list(); if (!$('#lmcard')?.matches(':active')) card(); paintFeed(); }
function foot() { const s = [20, 50, 100, 250, 500, 1000, 2000, 5000].find(m => m * st.tz > 60) || 5000, el = $('#lmscale'); if (!el) return; el.firstChild.style.width = s * st.tz + 'px'; el.lastChild.textContent = s < 1000 ? s + ' m' : s / 1000 + ' km'; if (st.mouse) $('#lmpos').textContent = `${gridRef(st.mouse)} · ${Math.max(0, Math.round(hAt(st.mouse.x, st.mouse.y)))} m`; }
function mode(m, txt) { st.mode = m; const el = $('#lmmode'); if (!el) return; el.hidden = !m; el.innerHTML = m ? `${ic('crosshair', 16)}<span>${txt}</span><button class="btn sm" data-a="lmCancel">Cancel</button>` : ''; cv.style.cursor = m ? 'crosshair' : '' }
function closeMenu() { const m = $('#lmmenu'); if (m) m.hidden = true }
const fly = (x, y, z, p) => { st.pin = null; st.intro = false; st.tx = x; st.ty = y; if (z) st.tz = clamp(z, ZMIN, ZMAX); if (p) st.tp = p; foot(); wake() };
function select(id, go2) { st.sel = id; st.sure = null; st.msg = false; if (st.follow) { st.follow = false } closeMenu(); const u = id && find(id); if (u) { if (go2) fly(u.x, u.y, Math.max(st.tz, u.t === 'o' ? .42 : .6), Math.max(st.tp, .95)); st.tab = { p: 'players', o: 'objectives', v: 'vehicles' }[u.t] } list(); hud(); card(true); const r = $('.lmr.on'); r && r.scrollIntoView({ block: 'nearest' }) }
function fit(jump) { st.follow = false; const w = cw - (cw > 1000 && st.panel ? 290 : 0); fly(W * (st.flat ? .5 : .53), W * (st.flat ? .5 : .55), st.flat ? Math.min(w / 12300, ch / 12700) : Math.min(w / 13000, ch / 9600), .86); st.tw = 0; if (jump) { Object.assign(st, { x: st.tx, y: st.ty, z: st.tz * (st.flat ? 1 : .62), pitch: 0, yaw: st.flat ? 0 : -.5, intro: !st.flat }); st.gh = gnd(st.x, st.y); if (still) Object.assign(st, { z: st.tz, pitch: st.flat ? 0 : st.tp, yaw: 0 }) } card(true) }
function zoomAt(x, y, k) { st.intro = false; const z = clamp(st.tz * k, ZMIN, ZMAX); if (!st.follow) { const w = cam.pick(x, y), g = gnd(w.x, w.y); st.pin = { x, y, g, w: cam.plane(x, y, g) } } st.tz = z; foot(); wake() }
async function order(what, u, to, done) { const r = await call('live_act', what, u.key, to ? to.x : 0, to ? W - to.y : 0); if (r.ok) done(r); return r.ok }   // call() shows the server's reason when it refuses
function tele(p, to) { if (LIVE) { const old = { x: p.x, y: p.y }; mode(null); select(p.id); return order('tp', p, to, () => toast(`${p.name} moved to ${gridRef(to)}`, { undo: () => order('tp', p, old, () => toast(`${p.name} is back at ${gridRef(old)}`)) })) } const old = { x: p.x, y: p.y, veh: p.veh, home: p.home }; p.veh = null; p.x = to.x; p.y = to.y; p.home = { x: to.x, y: to.y }; p.go = null; p.trail = []; mode(null); select(p.id); toast(`${p.name} moved to ${gridRef(to)}`, { undo: () => { Object.assign(p, old); p.trail = []; p.go = null; card(true) } }) }
function size() { const el = $('#lm'); if (!el || !cv) return; el.style.height = Math.max(380, innerHeight - el.getBoundingClientRect().top - scrollY) + 'px'; const r = el.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); cw = r.width; ch = r.height; cv.width = cw * dpr; cv.height = ch * dpr; const q = Math.min(1.5, dpr); glv.width = cw * q; glv.height = ch * q; sig = ''; wake() }
function menu(X, Y, p, u) {
  const m = $('#lmmenu'), it = (a, l, i) => `<button role="menuitem" data-a="${a}">${i === 'ruler' ? RUL(16) : ic(i, 16)}${l}</button>`; st.at = p; const s = st.sel && find(st.sel);
  m.innerHTML = `<div class="lmmh">${u ? esc(u.name) : 'Grid ' + gridRef(p)}</div>${s && s.t === 'p' && s !== u ? it('lmHere', `Teleport ${esc(s.name)} here`, 'pin') : ''}${LIVE ? '' : it('lmNear', 'Message players nearby', 'msg') + it('lmSpawn', 'Spawn a vehicle here', 'car')}${it('lmRuleAt', 'Measure from here', 'ruler')}${it('lmCopy', 'Copy grid', 'copy')}`;
  m.hidden = false; m.style.left = Math.min(X, cw - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(Y, ch - m.offsetHeight - 8) + 'px';
}
async function engine() {                                  // 3D needs a graphics card; 2D runs on anything
  if (ren) ren.free(); ren = null; ready = false; const n = document.createElement('canvas'); n.id = 'lmg'; n.setAttribute('aria-hidden', 'true'); glv.replaceWith(n); glv = n; size(); colors(); styles();
  let r = st.flat ? MapGL.flat(glv) : MapGL.create(glv); if (!r) { st.flat = true; toast("This PC can't show the 3D map, so you see the 2D one.", { k: 'info' }); return engine() }
  ren = r; $('#lm').classList.toggle('is2d', st.flat); if (st.flat) Object.assign(st, { yaw: 0, tw: 0, pitch: 0 }); foot(); bar2(); await r.ready(); if (ren !== r) return; ready = true; sig = ''; note(); wake(); if (LIVE && !LS.timer) poll();
}
const bar2 = () => put($('#lm3d'), ['2D', '3D'].map(k => `<button data-a="lmFlat" data-v="${k}" class="${(k === '2D') === st.flat ? 'on' : ''}" aria-pressed="${(k === '2D') === st.flat}" title="${k === '2D' ? 'Flat map, light on the PC' : '3D terrain'}">${k}</button>`).join(''));
// the pictures of Everon are not part of the public app: Panelito fetches them once from our own server
async function pictures(c) {
  const here = () => c.isConnected && c !== cv, say = t => { const el = $('#lmload'); if (here() && el) { el.hidden = false; put(el, esc(t)) } }, mb = n => (n / 1e6).toFixed(n < 1e7 ? 1 : 0);
  if (!LIVE || !(window.pywebview || (window.DEMO_API || {}).map_files)) return true;
  while (here()) {
    const r = await api('map_files'); let wait = 500; if (r.ok && r.state === 'ready') return here();
    if (r.ok && r.state === 'loading') say(r.size ? r.got < r.size ? `Downloading the map of Everon, only needed once: ${mb(r.got)} of ${mb(r.size)} MB` : 'Unpacking the map…' : 'Getting the map of Everon…');
    else { wait = 15000; say(r.ok && r.state === 'none' ? 'The map of Everon isn\'t on the server yet. It gets there by itself when someone on the team who has it opens this page.' : `The map couldn't be downloaded, trying again soon. ${r.why || r.error || ''}`) }
    await new Promise(k => setTimeout(k, wait));
  }
  return false;
}
async function attach() {
  const c = $('#lmc'); if (!c || c === cv || !await pictures(c)) return; try { vec = await MapGL.load() } catch (e) { console.error(e); const el = $('#lmload'); if (el) el.textContent = 'The map of Everon couldn\'t be opened. Everything else works as normal.'; return } if (!c.isConnected || c === cv) return; const first = !built; build(); cv = c; cx = c.getContext('2d'); glv = $('#lmg'); size(); colors(); styles(); engine();
  $('#lm').classList.toggle('nopanel', !st.panel); if (first) fit(true); cam = eye(); hud(); list(); card(true); paintFeed(); foot();
  $('#lmq').value = st.q; $('#lmq').oninput = e => { st.q = e.target.value; list() };
  const hit = e => { for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (e.offsetX >= h.x - 2 && e.offsetX <= h.x + h.w + 2 && e.offsetY >= h.y - 2 && e.offsetY <= h.y + h.h + 2) return h } }, at = e => cam.pick(e.offsetX, e.offsetY);
  let drag = null; const touch = new Map();
  c.onpointerdown = e => { closeMenu(); st.intro = false; c.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.offsetX, e.offsetY]); drag2 = true; wake(); const turn = !st.flat && (e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey), w = at(e); drag = { x: e.offsetX, y: e.offsetY, turn, b: e.button, far: false, g: gnd(w.x, w.y), yaw: st.yaw, pitch: st.pitch }; drag.w = cam.plane(e.offsetX, e.offsetY, drag.g) };
  c.onpointermove = e => { st.mouse = at(e); foot(); if (st.mode === 'rule') wake();
    if (touch.size === 2 && touch.has(e.pointerId)) { const [a, b] = [...touch.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); touch.set(e.pointerId, [e.offsetX, e.offsetY]); const [p, q] = [...touch.values()]; zoomAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.hypot(p[0] - q[0], p[1] - q[1]) / d0); drag = null; return }
    if (drag) { const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.hypot(dx, dy) > 4) drag.far = true; if (!drag.far) return; st.pin = null;
      if (drag.turn) { st.tw = st.yaw = drag.yaw - dx * .006; st.tp = st.pitch = clamp(drag.pitch - dy * .006, 0, 1.32); c.style.cursor = 'move'; return }
      if (st.follow) { st.follow = false; card(true) } const q = cam.plane(e.offsetX, e.offsetY, drag.g); st.x = st.tx = clamp(st.x + drag.w.x - q.x, 0, W); st.y = st.ty = clamp(st.y + drag.w.y - q.y, 0, W); cam = eye(); c.style.cursor = 'grabbing'; return }
    if (!st.mode) c.style.cursor = hit(e) ? 'pointer' : '' };
  c.onpointerup = c.onpointercancel = e => { touch.delete(e.pointerId); drag2 = false; wake(); const d = drag; drag = null; if (!st.mode) c.style.cursor = ''; if (!d || d.far || e.type === 'pointercancel') return; const p = at(e), h = hit(e);
    if (d.b === 2) return menu(e.offsetX, e.offsetY, h && h.u ? { x: h.u.x, y: h.u.y } : p, h && h.u); if (d.b) return;
    if (st.mode === 'rule') { if (!st.ruler || st.ruler.b) st.ruler = { a: p }; else { st.ruler.b = p; mode(null) } return }
    if (st.mode === 'tp') return tele(find(st.sel), p);
    if (st.mode === 'bring') { if (h && h.u && h.u.t === 'p') tele(h.u, st.to); return }
    st.ruler = null; if (!h) return select(null); if (h.many) { const m = h.many; return fly(m.reduce((a, q) => a + q.x, 0) / m.length, m.reduce((a, q) => a + q.y, 0) / m.length, st.tz * 2.6) } select(h.u.id) };
  c.ondblclick = e => { if (!st.mode) zoomAt(e.offsetX, e.offsetY, 2.2) };
  c.onwheel = e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * .0017)) }; c.oncontextmenu = e => e.preventDefault();
  c.onkeydown = e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (k) { e.preventDefault(); if (e.shiftKey && !st.flat) { wake(); st.tw += k[0] * .26; st.tp = clamp(st.tp - k[1] * .15, 0, 1.32) } else { st.follow = false; const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), d = 110 / st.z; fly(clamp(st.tx + (k[0] * cy + k[1] * sy) * d, 0, W), clamp(st.ty + (k[1] * cy - k[0] * sy) * d, 0, W)) } } else if (e.key === '+' || e.key === '=') zoomAt(st.ox + cw / 2, ch / 2, 1.7); else if (e.key === '-') zoomAt(st.ox + cw / 2, ch / 2, .59) };
  last = performance.now(); if (!raf) raf = requestAnimationFrame(frame);
}
const segs = (a, cur, act) => `<div class="lmseg2">${a.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-a="${act}" data-v="${k}">${l}</button>`).join('')}</div>`;
function styles() { const now = !st.flat && MapGL.looks.includes(st.style) ? (st.style === 'terrain' ? 'paper' : 'dark') : st.style === 'auto' && C.paper ? 'paper' : st.style; put($('#lmsty'), [['auto', 'Real'], ['dark', 'Dark'], ['paper', 'Paper'], ...st.flat ? [['night', 'Night'], ['steel', 'Steel'], ['slate', 'Slate'], ['terrain', 'Terrain']] : []].map(([k, l]) => `<button class="${now === k ? 'on' : ''}" aria-pressed="${now === k}" data-a="lmSty" data-v="${k}">${l}</button>`).join('')) }
function layers() { const el = $('#lmlay'); el.innerHTML = `<b>Show</b>${LAY.filter(l => !st.flat || !l[2]).map(([k, l]) => `<button class="lml" role="switch" aria-checked="${st.lay[k]}" data-a="lmL" data-v="${k}"><span>${l}</span><i></i></button>`).join('')}` }
const goTo = (x, y) => { st.follow = false; st.intro = false; Object.assign(st, { tx: x, ty: y, tz: Math.max(st.tz, .6) }); wake() };
const pre = m => toast('Preview only: ' + m, { k: 'info' });
Object.assign(A2, {
  lmPanel() { st.panel = !st.panel; $('#lm').classList.toggle('nopanel', !st.panel) }, lmTab: t => { st.tab = t.dataset.v; if (!st.panel) A2.lmPanel(); list(); $('#lmlist').scrollTop = 0 },
  lmSel: t => { if (cw <= 1000) { st.panel = false; $('#lm').classList.add('nopanel') } const id = t.dataset.v; if (st.mode === 'bring' && find(id).t === 'p') return tele(find(id), st.to); mode(null); select(id, 1) }, lmClose: () => { mode(null); select(null) },
  lmFollow() { st.follow = !st.follow; st.pin = null; st.intro = false; const u = find(st.sel); if (st.follow) { st.tz = Math.max(st.tz, u.t === 'v' && u.kind === 'heli' ? .8 : 1.3); st.tp = 1.16 } foot(); card(true) }, lmMsg() { st.msg = !st.msg; card(true); $('#lmtxt') && $('#lmtxt').focus() },
  lmSend() { const v = $('#lmtxt').value.trim(); if (!v) return $('#lmtxt').focus(); const u = find(st.sel); st.msg = false; card(true); pre(`“${v}” would be sent to ${u.t === 'o' ? 'players at ' : ''}${u.name}.`) },
  lmTp() { mode('tp', `Click where to put ${esc(find(st.sel).name)}`) }, lmBring() { st.to = { x: find(st.sel).x + 40, y: find(st.sel).y + 60 }; st.tab = 'players'; st.panel = true; $('#lm').classList.remove('nopanel'); list(); mode('bring', `Pick the player to move to ${esc(find(st.sel).name)}`) },
  lmHere() { closeMenu(); tele(find(st.sel), st.at) }, lmKick() { if (!LIVE) return pre('this would open the normal kick window.'); const u = find(st.sel), p = S.players.find(q => q.name === u.name); p ? kickDlg([p.id]) : toast('The player list is still loading. Try again in a few seconds.', { k: 'info' }) }, lmNear() { closeMenu(); const n = P.filter(p => dist(p, st.at) < 500).length; pre(`${n} ${n === 1 ? 'player is' : 'players are'} within 500 m and would get your message.`) },
  lmSpawn() { closeMenu(); pre('a list of vehicles to spawn would open here.') }, lmRuleAt() { closeMenu(); st.ruler = { a: st.at }; mode('rule', 'Click the second point') }, lmRule() { if (st.mode === 'rule') { st.ruler = null; return mode(null) } st.ruler = null; mode('rule', 'Click two points to measure') },
  lmCopy() { closeMenu(); const g = gridRef(st.at); navigator.clipboard?.writeText(g).then(() => toast('Copied ' + g), () => toast('Grid ' + g, { k: 'info' })) },
  lmHeal() { const p = find(st.sel); if (LIVE) return order('heal', p, null, () => toast(p.name + ' healed')); Object.assign(p, { hp: 100, blood: 100, hurt: '' }); card(true); list(); toast(p.name + ' healed') },
  lmFix() { const v = find(st.sel); if (LIVE) return order('fix', v, null, () => toast(v.name + ' repaired and refuelled')); v.fuel = 100; v.dmg = 0; card(true); list(); toast(v.name + ' repaired and refuelled') }, lmDel() { const v = find(st.sel), i = V.indexOf(v); if (crew(v).length) return toast('Someone is inside. It can only be deleted when empty.', { k: 'bad' }); if (LIVE) { if (st.sure !== v.id) { st.sure = v.id; setTimeout(() => { if (st.sure === v.id) { st.sure = null; card(true) } }, 5000); return card(true) } st.sure = null; return order('del', v, null, () => { select(null); toast(v.name + ' deleted') }) } V.splice(i, 1); select(null); toast(v.name + ' deleted', { undo: () => { V.push(v); list() } }) },
  lmCancel() { st.ruler = null; mode(null) }, lmFit: () => fit(), lmZ: t => zoomAt(cw / 2 + st.ox, ch / 2 + st.oy, +t.dataset.v), lmNorth() { st.follow = false; st.tw = Math.round(st.yaw / TAU) * TAU; card(true) }, lmFlat: t => { const f = t.dataset.v === '2D'; if (f === st.flat) return; st.flat = f; localStorage.lmMap = f ? '2d' : '3d'; st.intro = false; if (!f && st.tp < .3) st.tp = .86; engine(); if (st.tz < .11) fit(); if (!$('#lmlay').hidden) layers() },
  lmLay() { const el = $('#lmlay'); el.hidden = !el.hidden; $('#lm').classList.toggle('haslay', !el.hidden); if (!el.hidden) layers() }, lmL: t => { const k = t.dataset.v; st.lay[k] = !st.lay[k]; layers(); $(`[data-a=lmL][data-v=${k}]`).focus() }, lmSty: t => { st.style = t.dataset.v; ckey = ''; colors(); styles(); wake(); $(`[data-a=lmSty][data-v=${st.style}]`).focus() },
  lmThreat() { st.intel = !st.intel; hud(); threat(); $(st.intel ? '#lmintel button' : '.lmthr')?.focus() }, lmEvent() { goTo(intel.event.x, intel.event.y) }, lmOpen: t => { const o = intel.open[+t.dataset.v], b = O.find(q => q.name === o.name); if (b) return select(b.id, 1); const [x, z] = String(o.at || '').split(','); if (z) goTo(+x, W - z) },
  lmFeed: t => { const f = feed[+t.dataset.v]; f && f.at && select(f.at.id, 1) },
});
addEventListener('resize', size);
for (const t of ['pointermove', 'pointerdown', 'wheel', 'keydown']) addEventListener(t, () => { const slow = performance.now() - used > 5000; used = performance.now(); if (slow) wake() }, { passive: true, capture: true });
addEventListener('focus', () => wake());
document.addEventListener('keydown', e => { if (S.view !== 'map') return; if (e.key === 'Escape') { if (st.mode) A2.lmCancel(); else if (!$('#lmmenu').hidden) closeMenu(); else if (!$('#lmlay').hidden) A2.lmLay(); else if (st.msg) { st.msg = false; card(true) } else if (st.intel) A2.lmThreat(); else if (st.sel) select(null) } else if (e.key === 'Enter' && e.target.id === 'lmtxt') A2.lmSend() });
NAV[0][1].splice(3, 0, ['map', 'Live map', 'map', () => !LIVE || isMod()]); if (S.me) side();
if ((window.MAPGO || location.hash === '#map') && S.me) go('map');
})();
