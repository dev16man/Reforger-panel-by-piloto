/* Music page: songs for the Piloto Music Radio mod. Converts on this PC (the browser part can read all the usual formats), then hands the samples to music.py. */
(() => {
const { $, esc, dur, ic, S, NAV, VIEWS, A2, side, go, toast, api, call, isMod, modal, closeModal, size, pop, closePop } = window.PANEL;
const TYPES = ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac', 'wav', 'webm', 'mp4'], RATE = 48000, MAX = 75, PIECE = RATE * 5;   // RATE: the most the game plays; songs with less keep their own, that saves space
const M = { tab: 'lib', cur: null, ro: 0, plays: null, perr: '', days: 30, sort: 0, pf: '*', r: null, rerr: '', rt: 0, rp: '', rf: '', data: null, error: '', q: [], busy: false, poll: 0, n: 0, find: '', sel: new Set(), ss: new Set(), fs: new Map(), rs: new Set(), ps: new Set(), even: localStorage.getItem('rp.mueven') !== '0' };   // q: songs of this session, newest last
const ext = n => (/\.([^.]+)$/.exec(n) || ['', ''])[1].toLowerCase(), bare = n => n.replace(/\.[^.]+$/, '');
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const WORK = ['queue', 'convert', 'wait', 'send'], active = () => M.q.filter(j => WORK.includes(j.state));

/* ---- view ---- */
const TABS = [['lib', 'Library', 'music'], ['st', 'Radio stations', 'globe'], ['live', 'Live', 'radio'], ['top', 'Most played', 'heart'], ['set', 'Settings', 'sliders']];
const SUBS = { lib: 'Each channel plays your songs on the in-game radio. Everyone on a channel hears the same song at the same moment.', st: 'Real radio from the internet, live in the game. Players tune in like to any channel.', live: 'What is playing on the server right now, and who may use radios.', top: 'What players really listen to, so you know what to keep.', set: 'Rules for radios in the game. Changes work at once, without a restart.' };
VIEWS.music = () => {
  const live = M.tab === 'live' || M.tab === 'set'; setTimeout(() => { if (!live || !M.data) load(); if (live) radioPoll(); if (M.tab === 'top') loadPlays(); if (M.tab === 'st') { stationPaint(); if (!ST2.found) find() } alls() }, 0);
  return `<div class="ph"><div class="grow"><h1>Music</h1><div class="sub">${SUBS[M.tab]}</div></div>${M.tab === 'lib' ? `<label class="srch">${ic('search', 15)}<input class="in" id="mufind" placeholder="Search all songs" value="${esc(M.find)}" aria-label="Search all songs"></label>` : ''}${live ? '' : `<button class="btn ico" data-a="muLoad" aria-label="Refresh" title="Refresh">${ic('restart', 16)}</button>`}</div>
 <div class="tabs" role="tablist">${TABS.map(([k, l, i]) => `<button role="tab" class="${M.tab === k ? 'on' : ''}" aria-selected="${M.tab === k}" data-a="muTab" data-v="${k}">${ic(i, 15)}${l}</button>`).join('')}</div>
 <div id="muq">${queue()}</div>${live ? `<div id="mur">${M.tab === 'set' ? settings() : radios()}</div>` : `<div id="mul">${body()}</div>`}<div id="musel">${selbar()}</div><div id="mupl">${player()}</div><input type="file" id="mufile" multiple hidden accept="${TYPES.map(t => '.' + t).join(',')}">` };
const noMod = `<div class="issue warn">${ic('alert', 17)}<span>The Piloto Music Radio mod isn't on the server's mod list, so players can't hear this yet. You can already add music.</span></div>`;
const body = () => M.tab === 'top' ? top() : M.tab !== 'st' ? list() : M.error ? fail(M.error, 'muLoad') : M.data ? stations() : wait('Loading…');
function paint() { if (S.view !== 'music') return; if (M.tab === 'st' && M.data && $('#sta')) { $('#muq').innerHTML = queue(); return stationPaint() } const q = $('#muq'), l = $('#mul'); if (q) q.innerHTML = queue(); if (l) { const at = {}; l.querySelectorAll('[data-c]').forEach(u => { if (u.scrollTop) at[u.dataset.c] = u.scrollTop }); l.innerHTML = body(); l.querySelectorAll('[data-c]').forEach(u => { if (at[u.dataset.c]) u.scrollTop = at[u.dataset.c] }) } const b = $('#musel'); if (b) put(b, selbar()); mark(); if (M.tab === 'st') stationPaint() }
const NONE = 'No channel', cn = n => n || NONE;      // songs without a channel have the channel name ''
const kid = (c, s) => c + '/' + s, hit = s => s.name.toLowerCase().includes(M.find.toLowerCase()), time = n => n < 60 ? `${Math.round(n)}s` : dur(n);
const sw = (on, label, data, x = '') => `<button class="sw" role="switch" aria-checked="${!!on}" aria-label="${label}" ${data} ${x}></button>`;
const fail = (t, again = '') => `<div class="card empty">${ic('alert', 22)}<p>${esc(t)}</p>${again ? `<button class="btn" data-a="${again}">Try again</button>` : ''}</div>`, wait = t => `<div class="loading">${ic('restart', 16, 'spin')}${t}</div>`;

/* ---- library: channels on the left, the songs of one on the right ---- */
function list() {
  if (M.error) return fail(M.error, 'muLoad'); if (!M.data) return wait('Loading…');
  const d = M.data, cs = d.channels, named = cs.filter(c => c.name);
  const st = own();
  if (M.cur !== '*' && !cs.some(c => c.name === M.cur)) M.cur = named.length ? named[0].name : '';
  const note = d.mod ? '' : noMod;
  if (!named.length && !st.length && !cs.some(c => c.songs.length)) return note + `<div class="card empty mue">${ic('music', 30)}<h2>No music yet</h2><p>Make a channel, for example Rock or 80s, then drop songs on it.</p><div class="row wrap g8"><button class="btn pri" data-a="muNew">${ic('plus', 16)}New channel</button><button class="btn" data-a="muTab" data-v="st">${ic('globe', 16)}Add radio stations</button></div></div>`;
  const total = cs.reduce((a, c) => a + c.songs.length, 0), item = (v, icon, name, n, i, x = '') => `<button class="muri ${i === undefined ? '' : 'much'} ${!M.find && M.cur === v ? 'on' : ''}" data-a="muOpen" data-v="${esc(v)}" ${i === undefined ? '' : `data-ch="${i}"`} ${!M.find && M.cur === v ? 'aria-current="true"' : ''}>${ic(icon, 16)}<span class="grow">${esc(name)}</span>${x}<small>${n}</small></button>`;
  return note + `<div class="mulib"><nav class="card flush murail" aria-label="Channels"><div class="murs1" data-c="rail">${item('*', 'layers', 'All songs', total)}<h3>Channels</h3>${cs.map((c, i) => c.name ? item(c.name, 'music', c.name, c.songs.length, i, c.shuffle ? `<i title="Shuffled">${ic('shuffle', 13)}</i>` : '') : '').join('')}${cs.map((c, i) => c.name ? '' : `<h3>Only by search</h3>` + item('', 'search', NONE, c.songs.length, i)).join('')}<h3>Live from the internet</h3><button class="muri" data-a="muTab" data-v="st">${ic('globe', 16)}<span class="grow">Radio stations</span><small>${st.length}</small></button></div><button class="btn sm" data-a="muNew">${ic('plus', 15)}New channel</button></nav>${M.find || M.cur === '*' ? every() : channel(cs.findIndex(c => c.name === M.cur))}</div>`;
}
/* ---- radio stations: yours and the search for more, side by side ---- */
const ST2 = { rows: {}, t: 0, url: '', name: '', busy: false, el: null, q: '', found: null, err: '', run: 0, adding: new Map(), todo: [], bad: new Map(), work: false };
const KINDS = ['Rock', 'Pop', 'Jazz', 'Electronic', 'Hip hop', 'Country', 'Classical', '80s', 'News'], own = () => (M.data && M.data.stations) || [], near2 = () => own().some(s => s.url === ST2.url) ? own() : urls() || ST2.found || [];
const urls = () => { const l = ST2.q.split(/\s+/).filter(Boolean); return l.length && l.every(x => /^https?:\/\/\S+$/i.test(x)) ? [...new Set(l)].map(url => ({ url, name: '', label: url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] })) : null };
const earB = (s, n) => `<button class="mupb" data-a="stPlay" data-u="${esc(s.url)}" data-n="${esc(n)}" aria-label="${ST2.url === s.url ? 'Stop' : 'Listen to'} ${esc(n)}" title="${ST2.url === s.url ? 'Stop' : 'Listen here, only you hear it'}">${ic(ST2.url === s.url ? 'pause' : 'play', 14)}</button>`;
function stations() {
  return (M.data.mod ? '' : noMod) + `<div class="stg"><section class="card flush"><header class="sth"><div class="grow"><h2>Your stations</h2><div class="dim sm" id="stn"></div></div></header><div id="sta"></div><p class="dim sm mufoot">A station plays while a teammate with file access has Panelito open. That PC uploads about 1.5 Mbit/s for each station someone listens to.</p></section>
  <section class="card flush"><header class="sth"><div class="grow"><h2>Add stations</h2><div class="dim sm">Play one to hear it first. Tick several to add them together.</div></div></header><div class="stf"><label class="srch">${ic('search', 15)}<input class="in" id="stq" value="${esc(ST2.q)}" placeholder="Name, music or web address" aria-label="Search stations by name or music, or paste web addresses" autocomplete="off"></label><div class="stc" id="stc"></div></div><div id="stl"></div><p class="dim sm mufoot">Some stations need a licence before you may play them on a public server.</p></section></div>`;
}
const noPic = n => /[\u0530-\u10ff\u2190-\u2bff]|[\u{1f000}-\u{1faff}]/u.test(n) ? 'The game can\'t show all letters of this name' : '';      // its font has no Arabic, Hebrew, Thai, Hindi, Georgian or emoji
function stateOf(s) {
  const x = ST2.rows[s.id] || {}, t = x.title ? esc(x.title) : '';
  if (x.problem) return ['warn', 'Problem', esc(x.problem)]; if (!x.wanted) return ['', '', 'Nobody in the game listens now'];
  if (x.by) return ['ok', 'On air', `${t ? t + ' · ' : ''}sent from ${x.here ? 'this PC' : esc(x.by) + '\'s PC'}`]; return M.data.send === false ? ['warn', 'Not sent', 'No open Panelito sends it. This PC isn\'t allowed to, see Settings'] : ['', 'Connecting', 'Someone in the game wants to hear it'];
}
function ownList() {
  const l = own(); if (!l.length) return `<div class="empty stmt">${ic('radio', 26)}<p>No stations yet. Add some from the list ${innerWidth > 1100 ? 'on the right' : 'below'}.</p></div>`;
  return `${l.length > 1 ? `<label class="stall"><input type="checkbox" class="muall">Select all</label>` : ''}<ul class="plain stls" data-c="own">${l.map(s => { const [k, chip, text] = stateOf(s), n = esc(s.name), on = M.ss.has(s.id); return `<li class="strow ${ST2.url === s.url ? 'play' : ''} ${on ? 'on' : ''}"><input type="checkbox" class="muck" data-w="own" data-id="${s.id}" ${on ? 'checked' : ''} aria-label="Select ${n}">${earB(s, s.name)}<span class="mut1" title="${esc(s.url)}">${n}<small>${noPic(s.name) ? `<em>${noPic(s.name)}. Rename it</em>` : text}</small></span>${chip ? `<span class="chip ${k}">${chip}</span>` : '<span></span>'}<span class="stb"><button class="btn sm ico gh" data-a="stRen" data-id="${s.id}" aria-label="Rename ${n}" title="Rename">${ic('edit', 15)}</button><button class="btn sm ico gh" data-a="stDel" data-id="${s.id}" aria-label="Remove ${n}" title="Remove">${ic('trash', 15)}</button></span></li>` }).join('')}</ul>`;
}
function foundList() {
  const mine = urls(), l = mine || ST2.found; if (!mine && ST2.err) return `<p class="dim murp">${esc(ST2.err)}</p>`; if (!l) return wait('Searching…'); if (!l.length) return '<p class="dim murp">No station found. Try another word, or paste its web address.</p>';
  const have = new Set(own().map(s => s.url)), free = l.filter(s => !have.has(s.url) && !ST2.adding.has(s.url));
  return `${free.length > 1 ? `<label class="stall"><input type="checkbox" class="muall">Select all ${free.length}</label>` : ''}<ul class="plain stls" data-c="found${esc(ST2.q)}">${l.map(s => { const raw = s.name || s.label, n = esc(raw), on = M.fs.has(s.url), bad = ST2.bad.get(s.url), busy = ST2.adding.has(s.url), got = have.has(s.url), u = `data-u="${esc(s.url)}"`;
    return `<li class="strow found ${ST2.url === s.url ? 'play' : ''} ${on ? 'on' : ''}">${got || busy ? '<span></span>' : `<input type="checkbox" class="muck" data-w="found" data-id="${esc(s.url)}" ${on ? 'checked' : ''} aria-label="Select ${n}">`}${earB(s, raw)}<span class="mut1" title="${esc(s.url)}">${n}<small>${bad ? `<em>${esc(bad)}</em>` : esc(s.label ? s.url : [s.country, s.tags, s.kbit ? s.kbit + ' kbit/s' : ''].filter(Boolean).join(' · '))}</small></span>${got ? `<span class="stok">${ic('check', 15)}Added</span>` : busy ? `<span class="dim sm stok">${ic('restart', 14, 'spin')}Adding</span>` : `<button class="btn sm" data-a="stAdd" ${u} aria-label="Add ${n}">${ic('plus', 14)}${bad ? 'Try again' : 'Add'}</button>`}</li>` }).join('')}</ul>`;
}
function put(el, html) {            // only what changed, and the place in the list and the keyboard stay where they are
  if (!el || el._h === html) return; const u = el.querySelector('[data-c]'), c = u && u.dataset.c, y = u ? u.scrollTop : 0, f = document.activeElement, k = f && el.contains(f) ? ['a', 'u', 'w', 'id', 'v'].filter(x => f.dataset[x] !== undefined).map(x => `[data-${x}="${CSS.escape(f.dataset[x])}"]`).join('') : '';
  el._h = html; el.innerHTML = html; const v = el.querySelector('[data-c]'); if (v && v.dataset.c === c) v.scrollTop = y; const n = k && el.querySelector(k); if (n) n.focus({ preventScroll: true });
}
function stationPaint() {
  if (M.tab !== 'st' || !$('#sta')) return; const n = own().length, on = own().filter(s => (ST2.rows[s.id] || {}).by).length;
  put($('#stn'), n ? `${many(n, 'station')}${on ? `, ${on} on air` : ''}` : 'Real radio, live in the game'); put($('#sta'), ownList()); put($('#stl'), foundList());
  put($('#stc'), ['', ...KINDS].map(k => `<button class="${ST2.q.toLowerCase() === k.toLowerCase() ? 'on' : ''}" aria-pressed="${ST2.q.toLowerCase() === k.toLowerCase()}" data-a="stKind" data-v="${k}">${k || 'Popular'}</button>`).join('')); put($('#musel'), selbar()); alls();
}
async function stationPoll() {
  clearTimeout(ST2.t); if (S.view !== 'music' || M.tab !== 'st' || !M.data) return;
  if (!document.hidden) { const r = await api('music_stations'); if (r.ok) { ST2.rows = r.rows; stationPaint() } }
  clearTimeout(ST2.t); ST2.t = setTimeout(stationPoll, 3000);
}
function hush() { if (ST2.el) { const el = ST2.el; ST2.el = null; el.pause(); el.removeAttribute('src'); el.load() } ST2.url = '' }
function hear(url, name) {
  const same = ST2.url === url; quit(); if (!same) { const el = ST2.el = new Audio(url); Object.assign(ST2, { url, name, busy: true }); el.volume = (P.vol / 100) ** 2;
    const bad = () => { if (ST2.el === el) { hush(); bar(); stationPaint(); toast(`${name} can't be played here right now.`, { k: 'bad' }) } }; el.onerror = bad; el.onplaying = () => { ST2.busy = false; bar() }; el.play().catch(bad);
    const t = setInterval(() => { if (ST2.el !== el) clearInterval(t); else if (S.view !== 'music') { hush(); clearInterval(t) } }, 500) }
  bar(); stationPaint();
}
async function find() {
  const run = ++ST2.run; if (urls()) return stationPaint(); ST2.err = ''; ST2.found = null; stationPaint();
  const r = await api('music_station_find', ST2.q); if (run !== ST2.run) return; if (r.ok) ST2.found = r.rows; else ST2.err = r.error; stationPaint();
}
async function addStations(rows) {             // more can be added while the first ones are still being checked
  const have = new Set(own().map(s => s.url)); rows = rows.filter(r => !have.has(r.url) && !ST2.adding.has(r.url)); rows.forEach(r => { ST2.adding.set(r.url, 1); ST2.bad.delete(r.url); M.fs.delete(r.url) }); ST2.todo.push(...rows); stationPaint();
  if (ST2.work) return; ST2.work = true; let n = 0, bad = 0, name = '';
  while (ST2.todo.length) { const part = ST2.todo.splice(0, 12), r = await api('music_station_add', part.map(({ name, url }) => ({ name, url })));
    if (r.ok) { for (const a of r.added) { n++; name = a.name; if (M.data && !own().some(s => s.id === a.id)) M.data.stations = [...own(), a] } for (const f of r.failed) { bad++; ST2.bad.set(f.url, f.error) } } else { bad += part.length; part.forEach(p => ST2.bad.set(p.url, r.error)) }
    part.forEach(p => ST2.adding.delete(p.url)); stationPaint() }
  ST2.work = false; if (bad) toast(`${n ? many(n, 'station') + ' added, ' : ''}${bad} couldn't be added`, { k: 'bad' }); else if (n) toast(n === 1 ? `${name} added` : `${n} stations added`);
}
async function dropStations(ids) {             // gone at once, with a way back
  const gone = own().filter(s => ids.includes(s.id)); if (!gone.length) return; if (gone.some(s => s.url === ST2.url)) { hush(); bar() }
  M.data.stations = own().filter(s => !ids.includes(s.id)); ids.forEach(i => M.ss.delete(i)); stationPaint(); const r = await call('music_station_delete', ids); if (!r.ok) return load();
  toast(gone.length === 1 ? `${gone[0].name} removed` : `${gone.length} stations removed`, { undo: async () => { await call('music_station_restore', r.rows); load() } });
}

/* ---- ticking several things: songs, stations, radios, players ---- */
const PICK = { song: () => M.sel, own: () => M.ss, found: () => M.fs, radio: () => M.rs, player: () => M.ps }, APART = [['own', 'found'], ['radio', 'player']];
const kindB = b => b.dataset.w || 'song', keyB = b => b.dataset.id || b.closest('li').dataset.id, boxes = b => [...(b.closest('section') || document).querySelectorAll('.muck')];
let last = null, shift = false;
function tick(list, on) {
  const w = kindB(list[0]), set = PICK[w](); for (const b of list) { const k = keyB(b); b.checked = on; if (w === 'song') b.closest('li').classList.toggle('on', on); if (!on) set.delete(k); else if (w === 'found') set.set(k, (urls() || ST2.found || []).find(s => s.url === k) || { url: k, name: '' }); else set.add(k) }
  if (on) for (const p of APART) if (p.includes(w)) p.filter(x => x !== w).forEach(x => PICK[x]().clear());
  if (w === 'own' || w === 'found') stationPaint(); else { if (w !== 'song') radioPaint(); put($('#musel'), selbar()); alls() }
}
function alls() { document.querySelectorAll('#app .muall').forEach(a => { const l = boxes(a), n = l.filter(b => b.checked).length; a.checked = n > 0 && n === l.length; a.indeterminate = n > 0 && n < l.length; a.disabled = !l.length }) }
document.addEventListener('click', e => { if (e.target.classList && e.target.classList.contains('muck')) shift = e.shiftKey }, true);
document.addEventListener('change', e => {
  const t = e.target; if (t.classList.contains('muall')) { const l = boxes(t); if (l.length) tick(l, t.checked); return } if (!t.classList.contains('muck')) return;
  const l = boxes(t), i = l.indexOf(t), j = shift && last && last.w === kindB(t) ? l.findIndex(b => keyB(b) === last.k) : -1; last = { w: kindB(t), k: keyB(t) }; shift = false; tick(j < 0 ? [t] : l.slice(Math.min(i, j), Math.max(i, j) + 1), t.checked);
});
const selBar = (label, n, what, btns) => `<div class="mubar musb" role="group" aria-label="${label}"><b>${many(n, what)} selected</b><span class="grow"></span>${btns}<button class="btn sm gh" data-a="muNone">Clear</button></div>`;
function selMore() {
  if (M.tab === 'st') { if (M.fs.size) return selBar('Selected stations', M.fs.size, 'station', `<button class="btn sm pri" data-a="stAddSel">${ic('plus', 15)}Add ${M.fs.size === 1 ? 'it' : 'all ' + M.fs.size}</button>`); return M.ss.size ? selBar('Selected stations', M.ss.size, 'station', `<button class="btn sm dan" data-a="stDelSel">${ic('trash', 15)}Remove</button>`) : '' }
  if (M.tab !== 'live' || !M.r || !M.r.radios) return ''; const b = (k, w, v, t, i) => `<button class="btn sm" data-a="murSel" data-k="${k}" data-w="${w}" data-v="${v}">${i ? ic(i, 15) : ''}${t}</button>`;
  if (M.rs.size) return selBar('Selected radios', M.rs.size, 'radio', b('radio', 0, 1, 'Turn on', 'power') + b('radio', 0, 0, 'Turn off') + `<button class="btn sm dan" data-a="murSelDel">${ic('trash', 15)}Remove…</button>`);
  return M.ps.size ? selBar('Selected players', M.ps.size, 'player', b('rule', 5, 1, 'Approve', 'check') + MODES.map((m, i) => b('rule', 0, i, m)).join('')) : '';
}
const HEAD = `<div class="muhd"><input type="checkbox" class="muall" aria-label="Select all" title="Select all"><span>#</span><span></span><span>Song</span><span>Length</span><span>On</span><span></span></div>`;
function row(c, i, s, k, nr, from, drags) {
  const id = kid(c.name, s.name), on = M.sel.has(id), n = esc(bare(s.name)), at = `data-i="${i}" data-k="${k}"`, sub = [from ? esc(cn(c.name)) : '', s.problem ? `<em>${esc(s.problem)}</em>` : s.off ? 'Off, players can\'t play it' : noPic(s.name)].filter(Boolean).join(' · ');
  return `<li class="${s.problem ? 'bad' : ''} ${s.off ? 'off' : ''} ${on ? 'on' : ''}" draggable="${!!drags}" ${at} data-id="${esc(id)}"><input type="checkbox" class="muck" ${on ? 'checked' : ''} aria-label="Select ${n}"><span class="mun">${nr}</span>${s.problem ? `<span class="mubad">${ic('alert', 16)}</span>` : `<button class="mupb" data-a="muPlay" ${at} aria-label="Listen to ${n}" title="Listen here, only you hear it">${ic('play', 14)}</button>`}<span class="mut1" title="${esc(s.name)}, ${size(s.size)}">${n}${sub ? `<small>${sub}</small>` : ''}</span><span class="dim sm mono">${s.problem ? '' : mmss(s.seconds)}</span>${s.problem ? '<span></span>' : sw(!s.off, `Players can play ${n}`, `data-a="muOff" ${at}`, `title="${s.off ? 'Off: players can\'t play it' : 'On: players can play it'}"`)}<button class="btn sm ico gh" data-a="muSong" ${at} aria-label="More for ${n}">${ic('more', 17)}</button></li>`;
}
function every() {
  const all = M.data.channels.flatMap((c, i) => c.songs.map((s, k) => ({ c, i, s, k }))).filter(x => !M.find || hit(x.s)).sort((a, b) => a.s.name.localeCompare(b.s.name, undefined, { numeric: true })), shown = all.slice(0, M.more ? undefined : 200);
  return `<section class="card flush muchan"><header><div class="grow"><h2>${M.find ? `Songs with “${esc(M.find)}”` : 'All songs'}</h2><div class="dim sm">${many(all.length, 'song')}${M.find ? ' in all channels' : ' · open a channel to add songs or change their order'}</div></div>${M.find ? '<button class="btn sm" data-a="muNoFind">Clear search</button>' : ''}</header>${all.length ? HEAD + `<ul class="plain muls" data-c="*">${shown.map((x, n) => row(x.c, x.i, x.s, x.k, n + 1, true)).join('')}</ul>${shown.length < all.length ? `<button class="btn gh sm mumore" data-a="muMore">Show all ${all.length}</button>` : ''}` : '<div class="empty">Nothing found.</div>'}</section>`;
}
function channel(i) {
  const c = M.data.channels[i], good = c.songs.filter(s => !s.problem && !s.off), off = c.songs.filter(s => s.off).length, bad = c.songs.filter(s => s.problem).length, secs = good.reduce((a, s) => a + s.seconds, 0), bytes = c.songs.reduce((a, s) => a + s.size, 0);
  const about = [c.songs.length ? many(good.length, 'song') : '', secs ? `${time(secs)} until it repeats` : '', off ? `${off} off` : '', bad ? `<span class="mubad">${bad} can't be played</span>` : '', bytes ? size(bytes) : ''].filter(Boolean).join(' · ');
  return `<section class="card flush muchan much" data-ch="${i}"><header><div class="grow"><h2>${esc(cn(c.name))}</h2><div class="dim sm">${c.name ? about || 'No songs yet' : 'Not on any station. Players find these with the search in the radio.'}</div></div>
   ${c.name ? `<label class="mush" title="A new order every round, the same for everyone">${ic('shuffle', 15)}Shuffle${sw(c.shuffle, 'Shuffle this channel', `data-a="muShuffle" data-i="${i}"`)}</label>` : ''}<button class="btn sm pri" data-a="muAdd" data-i="${i}">${ic('upload', 15)}Add songs</button>${c.name ? `<button class="btn sm ico gh" data-a="muMenu" data-i="${i}" aria-label="More for ${esc(c.name)}">${ic('more', 17)}</button>` : ''}</header>
   ${c.songs.length ? HEAD + `<ul class="plain muls" data-c="${esc(c.name)}">${c.songs.map((s, k) => row(c, i, s, k, k + 1, false, true)).join('')}</ul><p class="dim sm mufoot">${c.name ? c.shuffle && c.songs.length > 2 ? 'Shuffle is on, so the order here isn\'t used. ' : 'Plays from top to bottom. Drag songs to change the order. ' : ''}Drag songs onto a channel on the left to move them, or drop files here to add them.</p>` : `<button class="mudrop" data-a="muAdd" data-i="${i}">${ic('upload', 22)}<b>Drop songs here</b><span>or click to choose files. ${TYPES.slice(0, 7).filter(t => t !== 'oga').map(t => t.toUpperCase()).join(', ')} and WAV, up to ${MAX} minutes each.</span></button>`}</section>`;
}

/* ---- most played ---- */
const COLS = [['Listens', 'Players who heard at least 30 seconds of it', v => v.toLocaleString('en')], ['Time', 'How long all players together listened', time], ['Picked', 'How often someone chose this song', v => v.toLocaleString('en')], ['Skipped', 'How often someone went on to the next song', v => v.toLocaleString('en')]];
function top() {
  if (M.error || M.perr) return fail(M.error || M.perr, 'muLoad'); if (!M.data || !M.plays) return wait('Counting…');
  const P = M.plays, ctl = `<div class="row wrap mutb"><div class="seg" role="group" aria-label="Period">${[7, 30, 90].map(n => `<button class="${M.days === n ? 'on' : ''}" aria-pressed="${M.days === n}" data-a="muDays" data-v="${n}">${n} days</button>`).join('')}</div><select class="in" id="mupf" aria-label="Channel"><option value="*">All channels</option>${M.data.channels.map(c => `<option value="${esc(c.name)}" ${M.pf === c.name ? 'selected' : ''}>${esc(cn(c.name))}</option>`).join('')}</select></div>`;
  const all = M.data.channels.flatMap((c, i) => c.songs.map((s, k) => ({ c, i, s, k, n: P.songs[c.name ? c.name + '/' + s.name : s.name] || [0, 0, 0, 0] }))).filter(x => M.pf === '*' || x.c.name === M.pf), by = M.sort;
  const live = (M.pf === '*' && M.data.stations || []).map(s => ({ s, n: P.songs[s.name + '/Live'] || [0, 0, 0, 0] })).filter(x => x.n[1]).sort((a, b) => b.n[1] - a.n[1]), lives = live.length ? `<section class="card flush murc"><header><h2>Radio stations</h2></header><ul class="plain murl">${live.map(x => line2(esc(x.s.name), '', `<span class="mono sm">${many(x.n[0], 'listen')}</span><span class="mono sm">${time(x.n[1])}</span>`)).join('')}</ul></section>` : '';
  const heard = all.filter(x => x.n.some(Boolean)).sort((a, b) => b.n[by] - a.n[by] || b.n[1] - a.n[1]), never = all.filter(x => !x.n.some(Boolean) && !x.s.problem && !x.s.off), sum = k => heard.reduce((a, x) => a + x.n[k], 0);
  if (!heard.length) return ctl + lives + `<div class="card empty mue">${ic('music', 30)}<h2>Nothing counted yet</h2><p>${P.ready ? 'Nobody listened to this in the chosen time.' : 'Counting starts when the server runs with the Piloto Music Radio mod.'} New numbers arrive about once a minute.</p></div>`;
  const per = {}; heard.forEach(x => per[x.c.name] = (per[x.c.name] || 0) + x.n[1]); const best = Object.entries(per).sort((a, b) => b[1] - a[1])[0], max = heard[0].n[by] || 1, shown = heard.slice(0, M.more ? undefined : 50);
  return ctl + `<div class="stats mustats"><div class="stat"><span>Time listened</span><b>${time(sum(1))}</b></div><div class="stat"><span>Listens</span><b>${sum(0).toLocaleString('en')}</b></div><div class="stat"><span>Songs heard</span><b>${heard.length} of ${heard.length + never.length}</b></div>${M.pf === '*' ? `<div class="stat"><span>Favourite channel</span><b class="mutx" title="${esc(cn(best[0]))}">${esc(cn(best[0]))}</b></div>` : ''}</div>
  <section class="card flush mutop"><div class="muhd"><span>#</span><span></span><span>Song</span>${COLS.map(([l, tip], k) => `<button class="${by === k ? 'on' : ''}" aria-pressed="${by === k}" data-a="muSort" data-v="${k}" title="${tip}">${l}${by === k ? ic('down', 12) : ''}</button>`).join('')}<span>On</span></div>
   <ul class="plain muls" data-c="top">${shown.map((x, r) => { const n = esc(bare(x.s.name)), at = `data-i="${x.i}" data-k="${x.k}"`; return `<li class="${x.s.off ? 'off' : ''}" data-id="${esc(kid(x.c.name, x.s.name))}"><span class="mun">${r + 1}</span>${x.s.problem ? '<span></span>' : `<button class="mupb" data-a="muPlay" ${at} aria-label="Listen to ${n}" title="Listen here, only you hear it">${ic('play', 14)}</button>`}<span class="mut1">${n}<small>${esc(cn(x.c.name))}</small><i class="mubr"><b style="width:${(x.n[by] / max * 100).toFixed(1)}%"></b></i></span>${COLS.map((c, k) => `<span class="mono sm ${by === k ? 'is' : 'dim'}">${c[2](x.n[k])}</span>`).join('')}${sw(!x.s.off, `Players can play ${n}`, `data-a="muOff" ${at}`)}</li>` }).join('')}</ul>${shown.length < heard.length ? `<button class="btn gh sm mumore" data-a="muMore">Show all ${heard.length}</button>` : ''}</section>
  ${lives}${never.length ? `<section class="card flush muchan"><header><div class="grow"><h2>Never heard</h2><div class="dim sm">${many(never.length, 'song')} nobody listened to in ${M.days} days${P.since > new Date(Date.now() - (M.days - 1) * 864e5).toISOString().slice(0, 10) ? `. Counting began ${esc(P.since)}` : ''}</div></div><button class="btn sm" data-a="muNever">Select all</button></header><ul class="plain muls" data-c="never">${never.map((x, n) => row(x.c, x.i, x.s, x.k, n + 1, true)).join('')}</ul></section>` : ''}`;
}
async function loadPlays() { const d = M.days, r = await api('music_plays', d); if (d !== M.days) return; M.perr = r.ok ? '' : r.error; if (r.ok) M.plays = r; if (M.tab === 'top') paint() }

/* ---- radios in the running game: what admins can do in the radio's menu ---- */
const MODES = ['Allowed', 'Headphones only', 'Blocked'], ROOT = '$profile:RadioChannels/';
const rb = (k, id, w, v, icon, label, x = '') => `<button class="btn sm ico" data-a="murDo" data-k="${k}" data-id="${esc(id)}" data-w="${w}" data-v="${v}" aria-label="${label}" title="${label}" ${x}>${ic(icon, 15)}</button>`;
const step = (k, id, w, v, d, lo, hi, text, label) => `<span class="murs" role="group" aria-label="${label}">${rb(k, id, w, Math.max(lo, v - d), 'minus', label + ' down', v <= lo ? 'disabled' : '')}<b>${text}</b>${rb(k, id, w, Math.min(hi, v + d), 'plus', label + ' up', v >= hi ? 'disabled' : '')}</span>`;
const notYet = () => { const d = M.r; return M.rerr ? fail(M.rerr) : !d || d.state === 'wait' ? wait('Waiting for the server. It has to be running with the Piloto Music Radio mod.') : d.state === 'nomod' ? `<div class="card empty mue">${ic('radio', 30)}<h2>No radios yet</h2><p>This works once the server has started with the Piloto Music Radio mod.</p></div>` : '' };
const flip = (k, id, w, on, label) => sw(on, label, `data-a="murDo" data-k="${k}" data-id="${esc(id)}" data-w="${w}" data-v="${on ? 0 : 1}"`);
const line2 = (title, about, x) => `<li class="murse"><span class="murn">${title}${about ? `<small>${about}</small>` : ''}</span>${x}</li>`;
function radios() {
  const no = notYet(); if (no) return no; const d = M.r, on = d.radios.filter(r => r.on), rows = on.concat(d.radios.filter(r => !r.on)), pl = d.players.filter(p => p.name.toLowerCase().includes(M.rf.toLowerCase())), air = d.air || [];
  const head = d.lines.findIndex(l => l.head), stat = d.lines.slice(0, head < 0 ? undefined : head), rest = head < 0 ? [] : d.lines.slice(head), ok = stat[0] && !stat[0].warn;
  return `<div class="mustrip ${ok ? '' : 'warn'}">${stat.length ? `<b>${ic(ok ? 'check' : 'alert', 16)}${esc(stat[0].value)}</b>` : ''}${stat.slice(1).filter(l => l.value).map(l => `<span><small>${esc(l.label)}</small>${esc(l.value)}</span>`).join('')}</div>
  ${air.length ? `<section class="card flush murc"><header><h2>On air</h2><span class="dim sm">${many(air.length, 'channel')}, ${many(air.reduce((a, x) => a + x.ears, 0), 'listener')}</span></header><ul class="plain muair" data-c="air">${air.slice().sort((a, b) => b.ears - a.ears || a.channel.localeCompare(b.channel)).map(a => `<li class="${a.ears ? 'on' : ''}">${ic(own().some(s => s.name === a.channel) ? 'globe' : 'music', 15)}<b title="${esc(a.channel)}">${esc(a.channel)}</b><span title="${esc(a.title)}">${esc(a.title)}</span><small title="${a.ears ? many(a.ears, 'player') + ' listening' : 'Nobody is listening'}">${ic('users', 14)}${a.ears}</small></li>`).join('')}</ul></section>` : ''}
  <div class="murg"><section class="card flush murc"><header><input type="checkbox" class="muall" aria-label="Select all radios" title="Select all"><h2>Radios</h2><span class="dim sm">${on.length} on, ${d.radios.length - on.length} off</span></header>${rows.length ? `<ul class="plain murl" data-c="radios">${rows.map(r => { const o = M.ro === r.id, n = esc(r.owner); return `<li class="murpl ${o ? 'open' : ''} ${r.on ? '' : 'off'}"><div class="murtop"><input type="checkbox" class="muck" data-w="radio" data-id="${r.id}" ${M.rs.has(String(r.id)) ? 'checked' : ''} aria-label="Select ${n}"><button class="btn sm ico ${r.on ? 'pri' : ''}" data-a="murDo" data-k="radio" data-id="${r.id}" data-w="0" data-v="${r.on ? 0 : 1}" aria-pressed="${r.on}" aria-label="${r.on ? 'Turn off' : 'Turn on'}" title="${r.on ? 'Turn off' : 'Turn on'}">${ic('power', 15)}</button><button class="murb" data-a="murRadio" data-id="${r.id}" aria-expanded="${o}"><span class="murn"><b>${n}</b><small>${r.waiting ? 'Waiting, another loudspeaker is close. ' : ''}${esc(r.plays)}</small></span><span class="chip ${r.loud ? 'rose' : ''}">${r.loud ? `Loud, ${r.range} m` : 'Headphones'}</span>${ic('down', 15, o ? 'up' : '')}</button></div>${o ? `<div class="murx"><div class="row wrap g8">${rb('radio', r.id, 6, -1, 'left', 'Previous song')}${rb('radio', r.id, 6, 1, 'right', 'Next song')}<button class="btn sm pri" data-a="murPick" data-id="${r.id}">${ic('music', 15)}Choose what plays…</button></div>
     <div class="seg" role="group" aria-label="Sound comes from">${['Headphones', 'Loudspeaker'].map((m, i) => `<button class="${+r.loud === i ? 'on' : ''}" aria-pressed="${+r.loud === i}" data-a="murDo" data-k="radio" data-id="${r.id}" data-w="1" data-v="${i}" ${r.loud && !r.switch ? 'disabled title="Nobody carries it, so it plays out loud"' : ''}>${m}</button>`).join('')}</div>
     <ul class="plain mukv">${line2('Volume', '', step('radio', r.id, 2, r.volume, 1, 1, 10, r.volume, 'Volume'))}${line2('Heard up to', '', step('radio', r.id, 3, r.range, 10, 10, 150, r.range + ' m', 'Range'))}${[['stay', 9, 'Stays here', 'It never disappears, also not after a restart'], ['fixed', 10, 'Players can\'t pick it up', 'Game Masters still can'], ['locked', 11, 'Players can\'t change it', 'Only admins and Game Masters can']].map(([f, w, t, tip]) => line2(t, tip, flip('radio', r.id, w, r[f], t))).join('')}</ul><button class="btn sm dan" data-a="murDel" data-id="${r.id}">${ic('trash', 15)}Remove this radio…</button></div>` : ''}</li>` }).join('')}</ul>` : '<p class="dim murp">There are no radios in the game.</p>'}</section>
  <section class="card flush murc"><header><input type="checkbox" class="muall" aria-label="Select all players" title="Select all"><h2>Players</h2><label class="srch">${ic('search', 15)}<input class="in" id="murf" placeholder="Search players" value="${esc(M.rf)}" aria-label="Search players"></label></header>${pl.length ? `<ul class="plain murl" data-c="players">${pl.map(p => { const o = M.rp === p.id, id = esc(p.id), lim = [p.priority ? 'Priority' : '', p.mode ? MODES[p.mode] : '', p.volume < 10 ? `volume up to ${p.volume}` : '', p.range < 150 ? `range up to ${p.range} m` : '', p.may ? '' : 'not approved'].filter(Boolean).join(', ').replace(/^./, x => x.toUpperCase());
    return `<li class="murpl ${o ? 'open' : ''}"><div class="murtop"><input type="checkbox" class="muck" data-w="player" data-id="${id}" ${M.ps.has(p.id) ? 'checked' : ''} aria-label="Select ${esc(p.name)}"><button class="murb" data-a="murOpen" data-id="${id}" aria-expanded="${o}"><span class="murn"><b>${esc(p.name)}</b><small>${p.here ? '' : 'Not on the server. '}${esc(lim || 'No limits')}</small></span>${ic('down', 15, o ? 'up' : '')}</button></div>${o ? `<div class="murx"><div class="seg" role="group" aria-label="Radios">${MODES.map((m, i) => `<button class="${p.mode === i ? 'on' : ''}" aria-pressed="${p.mode === i}" data-a="murDo" data-k="rule" data-id="${id}" data-w="0" data-v="${i}">${m}</button>`).join('')}</div>
      <ul class="plain mukv">${line2('Loudest volume', '', step('rule', p.id, 1, p.volume, 1, 1, 10, p.volume, 'Loudest volume'))}${line2('Longest range', '', step('rule', p.id, 2, p.range, 10, 10, 150, p.range + ' m', 'Longest range'))}${line2('Approved', 'Only matters while radios are for approved players', flip('rule', p.id, 5, p.approved, 'Approved'))}${line2('Priority', 'Their loudspeaker plays before those of others', flip('rule', p.id, 6, p.priority, 'Priority'))}</ul>
      <div class="row wrap g8">${p.here ? `<button class="btn sm" data-a="murDo" data-k="rule" data-id="${id}" data-w="4" data-v="0">Give a radio</button>` : ''}<button class="btn sm gh" data-a="murDo" data-k="rule" data-id="${id}" data-w="3" data-v="0">Remove all limits</button></div></div>` : ''}</li>` }).join('')}</ul>` : `<p class="dim murp">${M.rf ? 'No player with this name.' : 'Nobody is on the server.'}</p>`}</section></div>
  ${rest.length ? `<section class="card flush murc"><header><h2>Log</h2></header><ul class="plain murl" data-c="log">${rest.map(l => l.head ? (/^log$/i.test(l.label) ? '' : `<li class="murh">${esc(l.label[0] + l.label.slice(1).toLowerCase())}</li>`) : `<li class="murse ${l.warn ? 'warn' : ''}"><span class="murn">${esc(l.label)}</span><span>${esc(l.value)}</span></li>`).join('')}</ul></section>` : ''}`;
}
const GROUPS = [['Players and their radios', { 9: '0 is no limit. Admins never have one', 10: 'When nobody uses them. 0 is never', 8: 'Everyone else can\'t use them' }], ['Loudspeakers', { 7: 'How far a loudspeaker can be set to reach', 5: 'Closer ones wait, so they don\'t play over each other', 6: 'One more turns the oldest off' }], ['Sound quality and data', { 0: 'How radios on loudspeaker sound', 1: 'Stereo needs the most data', 2: 'Above this, all radios sound a bit simpler', 4: 'Lower quality by itself when connections get worse', 3: 'When this many have one, quality goes down for everyone' }]];
function settings() {
  const no = notYet(), up = `<section class="card flush murc"><header><h2>Adding songs</h2></header><ul class="plain murl">${line2('Even out loudness', 'Quiet songs get louder and loud ones softer. For songs you add from now on, on this PC', sw(M.even, 'Even out loudness', 'data-a="muEven"'))}</ul></section>` + `<section class="card flush murc"><header><h2>Radio stations</h2></header><ul class="plain murl">${line2('Send stations from this PC', 'While Panelito is open and someone in the game listens. Uses about 1.5 Mbit/s of upload per station', sw(!M.data || M.data.send !== false, 'Send stations from this PC', 'data-a="stSend"'))}</ul></section>`;
  if (no) return no + `<div class="murset">${up}</div>`;
  const by = new Map(M.r.settings.map(s => [s.id, s])), one = (s, about) => s ? line2(esc(s.title), about, s.min === 0 && s.max === 1 && /^(on|off)$/.test(s.text) ? flip('set', s.id, 0, s.value, esc(s.title)) : step('set', s.id, 0, s.value, s.step, s.min, s.max, esc(s.text), esc(s.title))) : '', order = [[9, 10, 8], [7, 5, 6], [0, 1, 2, 4, 3]];
  return `<div class="murset">${[[0, 2], [1]].map((col, n) => `<div>${col.map(g => `<section class="card flush murc"><header><h2>${GROUPS[g][0]}</h2></header><ul class="plain murl">${order[g].map(i => one(by.get(i), GROUPS[g][1][i])).join('')}</ul></section>`).join('')}${n ? up : ''}</div>`).join('')}</div>`;
}
function radioPaint() {
  const b = $('#mur'); if (!b) return; const html = M.tab === 'set' ? settings() : radios(); if (b._h === html) return; const at = {}; b.querySelectorAll('[data-c]').forEach(u => at[u.dataset.c] = u.scrollTop);
  const f = document.activeElement, id = f && f.id === 'murf' ? [f.selectionStart, f.selectionEnd] : null, key = f && f.dataset && f.dataset.a && b.contains(f) ? ['a', 'k', 'id', 'w'].filter(k => f.dataset[k] !== undefined).map(k => `[data-${k}="${CSS.escape(f.dataset[k])}"]`).join('') + (f.ariaLabel ? `[aria-label="${CSS.escape(f.ariaLabel)}"]` : '') : '';
  b._h = html; b.innerHTML = html; alls(); b.querySelectorAll('[data-c]').forEach(u => { if (at[u.dataset.c]) u.scrollTop = at[u.dataset.c] }); if (id) { const n = $('#murf'); n.focus(); n.setSelectionRange(...id) } else if (key) { const n = b.querySelector(key); if (n) n.focus() }
}
async function radioPoll() {
  clearTimeout(M.rt); if (S.view !== 'music' || !$('#mur')) return;
  if (!document.hidden) { const r = await api('music_radios'); M.rerr = r.ok ? '' : r.error || 'The radios could not be read.'; if (r.ok) { M.r = r; for (const [set, l] of [[M.rs, r.radios], [M.ps, r.players]]) if (l) set.forEach(x => l.some(y => String(y.id) === x) || set.delete(x)) } radioPaint(); put($('#musel'), selbar()) }
  clearTimeout(M.rt); M.rt = setTimeout(radioPoll, M.r && M.r.state === 'wait' ? 800 : 2000);
}
async function radioDo(k, id, w, v, text = '') {
  const r = await call('music_radio_do', k, id, +w, +v, text); if (!r.ok) return;
  clearTimeout(M.rt); M.rt = setTimeout(radioPoll, 1300);
}
function pickList() {
  const live = (M.data && M.data.stations) || [];
  const q = ($('#murq') ? $('#murq').value : '').toLowerCase().split(/\s+/).filter(Boolean), cs = M.data ? M.data.channels.filter(c => c.songs.some(s => !s.problem && !s.off)) : [], fits = t => q.every(w => t.toLowerCase().includes(w));
  const a = cs.filter(c => c.name && fits(c.name)).map(c => `<button class="mitem" data-a="murSet" data-w="4" data-t="${esc(c.name)}">${ic('music', 16)}<span class="grow">${esc(c.name)}</span><small class="dim">Channel</small></button>`).concat(live.filter(s => fits(s.name)).map(s => `<button class="mitem" data-a="murSet" data-w="4" data-t="${esc(s.name)}">${ic('radio', 16)}<span class="grow">${esc(s.name)}</span><small class="dim">Radio station</small></button>`));
  const s = cs.flatMap(c => c.songs.filter(x => !x.problem && !x.off && fits(x.name + ' ' + cn(c.name))).map(x => `<button class="mitem" data-a="murSet" data-w="5" data-t="${esc(ROOT + (c.name ? c.name + '/' : '') + x.name)}">${ic('play', 16)}<span class="grow">${esc(bare(x.name))}</span><small class="dim">${esc(cn(c.name))}</small></button>`));
  return a.concat(s.slice(0, 100)).join('') + (s.length > 100 ? `<p class="dim sm murp">${s.length - 100} more. Type to find them.</p>` : '') || '<p class="dim murp">Nothing found.</p>';
}
const ST = { queue: 'Waiting', convert: 'Converting', wait: 'Waiting to upload', send: 'Uploading', done: 'Added', failed: 'Failed', stopped: 'Stopped' };
function queue() {
  if (!M.q.length) return ''; const left = active().length, bad = M.q.filter(j => j.state === 'failed').length, done = M.q.filter(j => j.state === 'done').length;
  const order = { send: 0, convert: 1, wait: 2, queue: 3, failed: -1, stopped: 4, done: 5 }, rows = M.q.slice().sort((a, b) => order[a.state] - order[b.state]);
  return `<section class="card flush muqc"><header><div class="grow"><h2>${left ? `Adding songs: ${done} of ${M.q.length} done` : bad ? `${many(done, 'song')} added, ${bad} failed` : `${many(done, 'song')} added`}</h2><div class="dim sm">${left ? 'You can use other pages meanwhile. Keep Panelito open.' : 'The radio picks them up by itself.'}</div></div>${left ? '<button class="btn sm" data-a="muStop">Stop all</button>' : '<button class="btn sm" data-a="muClear">Close</button>'}</header>
   <ul class="plain muls">${rows.map(j => { const p = j.state === 'send' && j.total ? j.done / j.total : 0;
    return `<li class="${j.state === 'failed' ? 'bad' : ''}"><span class="mun">${j.state === 'done' ? ic('check', 15) : j.state === 'failed' ? ic('alert', 14) : WORK.includes(j.state) && !/queue|wait/.test(j.state) ? ic('restart', 13, 'spin') : ''}</span><span class="mut1">${esc(bare(j.name))}<small>${j.error ? esc(j.error) : esc(cn(j.channel))}</small></span>
     <span class="mupg">${j.state === 'send' ? `<i role="progressbar" aria-valuenow="${Math.round(p * 100)}" aria-label="${esc(j.name)}"><b style="width:${(p * 100).toFixed(1)}%"></b></i>` : ''}<span class="sm ${j.state === 'done' ? 'muok' : j.state === 'failed' ? 'mubad' : 'dim'}">${ST[j.state]}${j.state === 'send' ? ` ${Math.round(p * 100)}%` : ''}</span></span>
     <span class="mua">${WORK.includes(j.state) ? `<button class="btn sm ico gh" data-a="muCancel" data-n="${j.n}" aria-label="Stop ${esc(j.name)}" title="Stop">${ic('x', 15)}</button>` : ''}</span></li>` }).join('')}</ul></section>`;
}

/* ---- data ---- */
async function load() { const r = await api('music_list'); if (r.ok) { M.data = r; const all = new Set(r.channels.flatMap(c => c.songs.map(s => kid(c.name, s.name)))); M.sel.forEach(x => all.has(x) || M.sel.delete(x)); M.ss.forEach(x => own().some(s => s.id === x) || M.ss.delete(x)); M.error = ''; stationPoll() } else if (M.data) toast(r.error, { k: 'bad' }); else M.error = r.error; paint() }
async function poll() {
  const r = await api('music_jobs'); if (r.ok) { let fresh = false; for (const x of r.rows) { const j = M.q.find(y => y.id === x.id); if (!j || !WORK.includes(j.state) || (j.state === 'convert' && x.state === 'convert')) continue; if (x.state === 'done') fresh = true; Object.assign(j, { state: x.state, done: x.done, total: x.total, error: x.error }) }
    if (S.view === 'music') { const q = $('#muq'); if (q) q.innerHTML = queue() } if (fresh) await load() }
  if (active().length) M.poll = setTimeout(poll, 600); else { M.poll = 0; finished() }
}
function finished() { if (S.view === 'music' || !M.q.length) return; const bad = M.q.filter(j => j.state === 'failed').length, ok = M.q.filter(j => j.state === 'done').length; if (bad) toast(`${many(ok, 'song')} added, ${bad} failed. See the Music page.`, { k: 'bad' }); else if (ok) toast(`${many(ok, 'song')} added to the radio`) }

/* ---- convert ---- */
function add(files, channel) {
  const wrong = []; let n = 0;
  for (const f of files) { if (!TYPES.includes(ext(f.name))) { wrong.push(f.name); continue } M.q.push({ n: ++M.n, file: f, name: f.name, channel, state: 'queue', done: 0, total: 0, error: '' }); n++ }
  if (wrong.length) toast(`Not a song format Panelito can read: ${wrong.slice(0, 3).join(', ')}${wrong.length > 3 ? ` and ${wrong.length - 3} more` : ''}`, { k: 'bad' });
  if (n) { paint(); work(); if (!M.poll) M.poll = setTimeout(poll, 600) }
}
async function work() {                 // one at a time: a song needs a lot of memory while it is converted
  if (M.busy) return; M.busy = true;
  try { let j; while ((j = M.q.find(x => x.state === 'queue'))) { j.state = 'convert'; paint(); try { await convert(j) } catch (e) { if (j.id) api('music_cancel', j.id); if (j.state === 'convert') { j.state = 'failed'; j.error = String(e && e.message || e) } } j.file = null; paint() } } finally { M.busy = false }
}
// 0 = unknown: the browser doesn't load this while the window is minimized; the length is checked again after converting
function length(file) { if (document.hidden) return Promise.resolve(0); return new Promise(ok => { const a = new Audio(), u = URL.createObjectURL(file), end = v => { clearTimeout(t); URL.revokeObjectURL(u); a.removeAttribute('src'); ok(v) }, t = setTimeout(() => end(0), 1500); a.preload = 'metadata'; a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(0); a.src = u }) }
async function rateOf(file) {
  const b = new Uint8Array(await file.slice(0, 65536).arrayBuffer()), v = new DataView(b.buffer), tag = (o, t) => [...t].every((c, i) => b[o + i] === c.charCodeAt(0)); let r = 0, at = 0;
  if (tag(0, 'fLaC')) r = (b[18] << 12) | (b[19] << 4) | (b[20] >> 4);
  else if (tag(0, 'RIFF')) for (at = 12; at + 16 < b.length; at += 8 + v.getUint32(at + 4, true)) if (tag(at, 'fmt ')) { r = v.getUint32(at + 12, true); break }
  if (!r && ext(file.name) === 'mp3') {
    if (tag(0, 'ID3')) at = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
    const h = new Uint8Array(await file.slice(at, at + 4).arrayBuffer()); if (h[0] === 255 && (h[1] & 0xE6) === 0xE2) r = ([44100, 48000, 32000][(h[2] >> 2) & 3] || 0) / ({ 3: 1, 2: 2, 0: 4 }[(h[1] >> 3) & 3] || 1e9);
  }
  return r >= 16000 && r <= RATE ? r : RATE;
}
const gone = j => { if (j.state !== 'convert') throw new Error('stopped') };
const b64 = u8 => { if (u8.toBase64) return u8.toBase64(); let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s) };
const must = r => { if (!r.ok) throw new Error(r.error); return r };
async function convert(j) {
  const long = () => { throw new Error(`Songs can be up to ${MAX} minutes long.`) };
  while (document.hidden && j.file.size > 4e7) { await new Promise(r => setTimeout(r, 1000)); gone(j) }   // long ones wait until the window is open again, see length()
  const secs = await length(j.file); if (j.file.size > 1.6e9 || secs > MAX * 60 + 1) long(); gone(j);
  const rate = await rateOf(j.file); gone(j);
  if (secs > 600) { const r = must(await api('music_room', secs / 60 * rate / RATE)); if (!r.fits) throw new Error(`Converting this needs ${(r.need / 1e9).toFixed(1)} GB of free memory and ${(r.free / 1e9).toFixed(1)} GB is free. Close other programs, or split the song.`); gone(j) }
  let b; try { b = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await j.file.arrayBuffer()) } catch (e) { throw new Error('This file is damaged or has no sound that can be read.') } gone(j);
  if (b.duration > MAX * 60 + 1) long(); if (b.duration < 1) throw new Error('This is shorter than a second.');
  if (b.numberOfChannels > 2) { const c = new OfflineAudioContext(2, b.length, rate), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(); b = await c.startRendering(); gone(j) }
  const ch = Array.from({ length: b.numberOfChannels }, (_, k) => b.getChannelData(k)), n = ch.length;
  let peak = 1; for (const c of ch) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > peak) peak = v }   // louder than possible would crackle
  const g = 32767 * (M.even ? level(b, ch, peak) : 1 / peak), id = must(await api('music_begin', j.channel, bare(j.name), n, rate)).id; j.id = id;
  for (let at = 0; at < b.length; at += PIECE) { gone(j); const len = Math.min(PIECE, b.length - at), out = new Int16Array(len * n); for (let k = 0; k < n; k++) { const c = ch[k]; for (let i = 0; i < len; i++) out[i * n + k] = Math.round(c[at + i] * g) } must(await api('music_piece', id, b64(new Uint8Array(out.buffer)))) }
  gone(j); must(await api('music_finish', id)); j.state = 'wait';
}

/* how much louder or softer, so songs sound equally loud: the average without the quiet parts goes to -16 dB, never past the peak */
function level(b, ch, peak) {
  const n = Math.round(b.sampleRate * .4), p = []; let top = 0;
  for (const c of ch) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > top) top = v }
  for (let at = 0; at + n <= b.length; at += n) { let s = 0; for (const c of ch) for (let i = at; i < at + n; i++) s += c[i] * c[i]; s /= n * ch.length; if (s > 1e-6) p.push(s) }
  const mean = l => l.reduce((a, v) => a + v, 0) / l.length; if (!p.length) return 1 / peak; const m = mean(p), loud = mean(p.filter(v => v >= m / 10));
  return Math.min(Math.sqrt(.0251 / loud), 4, 1 / (top || 1));
}

/* ---- listen here ---- */
const P = { ch: '', song: '', total: 0, run: 0, ctx: null, gain: null, t0: 0, next: 0, paused: false, busy: false, vol: +(localStorage.getItem('rp.muvol') || 70) };
const where = () => P.ctx && P.song ? Math.max(0, Math.min(P.total, P.ctx.currentTime - P.t0)) : 0;
const near = d => { const c = M.data && M.data.channels.find(x => x.name === P.ch); if (!c) return null; const l = c.songs.filter(s => !s.problem), i = l.findIndex(s => s.name === P.song); return i < 0 ? null : l[i + d] };
function player() { if (!P.song && ST2.url) { const l = near2(), i = l.findIndex(s => s.url === ST2.url); return `<div class="mubar" role="group" aria-label="Player"><button class="btn sm ico gh" data-a="stStep" data-d="-1" aria-label="Previous station" ${i > 0 ? '' : 'disabled'}>${ic('left', 18)}</button><button class="btn ico pri" data-a="stPlay" data-u="${esc(ST2.url)}" aria-label="Stop">${ic('pause', 18)}</button><button class="btn sm ico gh" data-a="stStep" data-d="1" aria-label="Next station" ${i >= 0 && l[i + 1] ? '' : 'disabled'}>${ic('right', 18)}</button><div class="munow stnow"><b>${esc(ST2.name)}</b><small>${ST2.busy ? 'Connecting…' : 'Live · only you hear this'}</small></div><span class="grow"></span><input type="range" id="muvol" min="0" max="100" value="${P.vol}" aria-label="Volume" title="Volume"></div>` } if (!P.song) return ''; return `<div class="mubar" role="group" aria-label="Player"><button class="btn sm ico gh" data-a="muStep" data-d="-1" aria-label="Previous song">${ic('left', 18)}</button><button class="btn ico pri" data-a="muPause" aria-label="${P.paused ? 'Play' : 'Pause'}">${ic(P.paused ? 'play' : 'pause', 18)}</button><button class="btn sm ico gh" data-a="muStep" data-d="1" aria-label="Next song">${ic('right', 18)}</button>
  <div class="munow"><b>${esc(bare(P.song))}</b><small>${esc(cn(P.ch))} · only you hear this</small></div><span class="mono sm dim" id="mupos">0:00</span><input type="range" id="museek" min="0" max="${P.total || 1}" step="1" value="0" aria-label="Position"><span class="mono sm dim">${mmss(P.total)}</span>
  <input type="range" id="muvol" min="0" max="100" value="${P.vol}" aria-label="Volume" title="Volume"><button class="btn sm ico gh" data-a="muQuit" aria-label="Stop listening" title="Stop">${ic('x', 17)}</button></div>` }
function bar() { const el = $('#mupl'); if (el) { el.innerHTML = player(); tickBar() } mark() }
function mark() { document.querySelectorAll('.muls li[data-id]').forEach(li => li.classList.toggle('play', !!P.song && li.dataset.id === kid(P.ch, P.song))); alls() }
function tickBar() { const s = $('#museek'), t = $('#mupos'); if (!s || P.drag) return; s.value = where(); t.textContent = P.busy ? '…' : mmss(where()) }
function quiet() { P.run++; if (P.ctx) P.ctx.close().catch(() => {}); P.ctx = null }
async function play(c, s, at = 0) {
  quiet(); hush(); stationPaint(); const run = P.run; Object.assign(P, { ch: c, song: s, paused: false, busy: true }); if (!at) P.total = ((M.data.channels.find(x => x.name === c) || { songs: [] }).songs.find(x => x.name === s) || {}).seconds || 0; bar();
  let from = at;
  while (run === P.run) {
    if (S.view !== 'music') return quit();
    if (P.ctx && !P.busy && from >= P.total) { if (P.ctx.currentTime >= P.next) { const n = near(1); return n ? play(c, n.name) : quit() } }
    else if (!P.ctx || P.next - P.ctx.currentTime < 10) {
      const r = await api('music_listen', c, s, from); if (run !== P.run) return; if (!r.ok) { toast(r.error, { k: 'bad' }); return quit() }
      const u = Uint8Array.from(atob(r.data), x => x.charCodeAt(0)), d = new Int16Array(u.buffer), n = d.length / r.channels; P.total = r.seconds;
      if (!P.ctx) { P.ctx = new AudioContext({ sampleRate: r.rate }); P.gain = P.ctx.createGain(); P.gain.gain.value = (P.vol / 100) ** 2; P.gain.connect(P.ctx.destination); P.next = 0 }
      if (n) { const b = P.ctx.createBuffer(r.channels, n, r.rate); for (let k = 0; k < r.channels; k++) { const o = b.getChannelData(k); for (let i = 0; i < n; i++) o[i] = d[i * r.channels + k] / 32768 }
        const q = P.ctx.createBufferSource(); q.buffer = b; q.connect(P.gain); if (P.next < P.ctx.currentTime + .02) { P.next = P.ctx.currentTime + .08; P.t0 = P.next - from } q.start(P.next); P.next += n / r.rate; from += n / r.rate } else from = P.total;
      if (P.busy) { P.busy = false; bar() } continue;
    }
    tickBar(); await new Promise(x => setTimeout(x, 250));
  }
}
function quit() { quiet(); hush(); P.song = ''; bar() }

/* ---- order, moving, several at once ---- */
function selbar() { if (M.tab === 'st' || M.tab === 'live') return selMore(); if (!M.sel.size || !M.data) return ''; const one = new Set(picked().map(x => x.c.name)).size === 1; return `<div class="mubar musb" role="group" aria-label="Selected songs"><b>${many(M.sel.size, 'song')} selected</b><span class="grow"></span>${one && M.tab === 'lib' && !M.find && picked()[0].c.name === M.cur && M.cur && !picked()[0].c.shuffle ? `<button class="btn sm" data-a="muUp" data-d="-1">${ic('up', 15)}Up</button><button class="btn sm" data-a="muUp" data-d="1">${ic('down', 15)}Down</button>` : ''}<button class="btn sm" data-a="muOffSel">${ic(picked().some(x => !x.s.off) ? 'eyeoff' : 'eye', 15)}${picked().some(x => !x.s.off) ? 'Switch off' : 'Switch on'}</button><button class="btn sm" data-a="muTo" ${M.data.channels.length < 2 ? 'disabled' : ''}>${ic('folder', 15)}Move to…</button><button class="btn sm dan" data-a="muDelSel">${ic('trash', 15)}Delete…</button><button class="btn sm gh" data-a="muNone">Clear</button></div>` }
const picked = () => M.data.channels.flatMap(c => c.songs.filter(s => M.sel.has(kid(c.name, s.name))).map(s => ({ c, s })));
let saving = Promise.resolve();
function reorder(c) { paint(); const names = c.songs.map(s => s.name); saving = saving.then(() => call('music_order', c.name, names)).then(r => { if (!r.ok) load() }) }
async function move(list, to) {          // list: [{c, s}]
  const by = new Map(); for (const { c, s } of list) if (c.name !== to) by.set(c.name, [...(by.get(c.name) || []), s.name]); let n = 0; const bad = [];
  if (P.song && by.has(P.ch) && by.get(P.ch).includes(P.song)) quit();
  for (const [c, songs] of by) { const r = await call('music_move', c, songs, to); if (r.ok) { n += r.moved.length; bad.push(...r.stay) } }
  M.sel.clear(); if (n) toast(`${many(n, 'song')} moved to ${cn(to)}`); if (bad.length) toast(`${bare(bad[0].name)}: ${bad[0].error}${bad.length > 1 ? ` (and ${bad.length - 1} more)` : ''}`, { k: 'bad' }); load();
}
async function offs(list, off) {          // at once on the page, then on the server
  const by = new Map(); for (const { c, s } of list) { s.off = off; by.set(c.name, [...(by.get(c.name) || []), s.name]) } paint();
  saving = saving.then(async () => { for (const [c, songs] of by) { const r = await call('music_off', c, songs, off); if (!r.ok) return load() } });
}
let drag = null;
const line = e => { document.querySelectorAll('.muls .above,.muls .below').forEach(x => x.classList.remove('above', 'below')); const li = e.target.closest && e.target.closest('.muls li[data-id]'); if (!li) return null; const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2; return { li, after } };
document.addEventListener('dragstart', e => { const li = e.target.closest && e.target.closest('.muls li[draggable=true]'); if (!li || S.view !== 'music') return; const c = ch(li), s = song(li); drag = M.sel.has(kid(c.name, s.name)) ? picked() : [{ c, s }]; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', bare(s.name)); li.classList.add('drag') });
document.addEventListener('dragend', () => { drag = null; document.querySelectorAll('.muls .drag,.muls .above,.muls .below,.much.over').forEach(x => x.classList.remove('drag', 'above', 'below', 'over')) });
document.addEventListener('dragover', e => { if (!drag) return; const box = hot(e); if (!box) return; e.preventDefault(); const own = M.data.channels[+box.dataset.ch], inside = drag.every(x => x.c === own), at = line(e); box.classList.toggle('over', !inside); if (inside && at) at.li.classList.add(at.after ? 'below' : 'above') });
document.addEventListener('drop', e => { if (!drag) return; const box = hot(e), list = drag; if (!box) return; e.preventDefault(); const own = M.data.channels[+box.dataset.ch]; if (!list.every(x => x.c === own)) return move(list, own.name);
  if (!own.name) return; const at = line(e); if (!at) return; const over = own.songs[+at.li.dataset.k], mine = new Set(list.map(x => x.s)); if (mine.has(over)) return; const rest = own.songs.filter(s => !mine.has(s)); rest.splice(rest.indexOf(over) + (at.after ? 1 : 0), 0, ...own.songs.filter(s => mine.has(s))); own.songs = rest; reorder(own) });
document.addEventListener('input', e => { const t = e.target; if (t.id === 'mufind') { M.find = t.value.trim(); M.more = false; paint() } else if (t.id === 'muvol') { P.vol = +t.value; localStorage.setItem('rp.muvol', t.value); if (P.gain) P.gain.gain.value = (P.vol / 100) ** 2; if (ST2.el) ST2.el.volume = (P.vol / 100) ** 2 } else if (t.id === 'museek') { P.drag = true; $('#mupos').textContent = mmss(+t.value) } });
document.addEventListener('change', e => { const t = e.target; if (t.id === 'mupf') { M.pf = t.value; M.more = false; M.sel.clear(); paint() } else if (t.id === 'museek') { P.drag = false; play(P.ch, P.song, +t.value) } });

/* ---- actions ---- */
let target = '';
const ch = t => M.data.channels[+t.dataset.i], song = t => ch(t).songs[+t.dataset.k], ask = (icon, title, sub, label, val, btn, act, data = '') => { modal(`<header><span class="mi rose">${ic(icon, 20)}</span><div><h2>${title}</h2><div class="mut sm">${sub}</div></div></header><div class="bdy"><div class="fld"><label for="muname">${label}</label><input class="in" id="muname" maxlength="80" value="${esc(val)}"></div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="${act}" ${data}>${btn}</button></footer>`) };
const val = () => { const v = $('#muname').value.trim(); if (!v) $('#muname').focus(); return v };
const sure = (title, sub, btn, act, data) => modal(`<header><span class="mi bad">${ic('trash', 20)}</span><div><h2>${title}</h2><div class="mut sm">${sub}</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="${act}" ${data}>${btn}</button></footer>`);
const d2 = (c, s = '') => `data-c="${esc(c)}" data-s="${esc(s)}"`;
Object.assign(A2, {
  muTab: t => { M.tab = t.dataset.v; Object.values(PICK).forEach(f => f().clear()); M.more = false; go('music') },
  muOpen: t => { M.cur = t.dataset.v; M.find = ''; M.more = false; M.sel.clear(); const f = $('#mufind'); if (f) f.value = ''; paint() },
  muNoFind: () => { M.find = ''; $('#mufind').value = ''; paint() }, muMore: () => { M.more = true; paint() },
  muShuffle: t => { const c = ch(t), on = !c.shuffle; c.shuffle = on; paint(); saving = saving.then(() => call('music_shuffle', c.name, on)).then(r => { if (!r.ok) load() }) },
  muSong: t => { const at = `data-i="${t.dataset.i}" data-k="${t.dataset.k}"`; pop(t, `<button class="mitem" data-a="muRen" ${at}>${ic('edit', 16)}Rename…</button><button class="mitem" data-a="muOneTo" ${at} ${M.data.channels.length < 2 ? 'disabled' : ''}>${ic('folder', 16)}Move to another channel…</button><button class="mitem dng" data-a="muDel" ${at}>${ic('trash', 16)}Delete…</button>`, 240) },
  muOneTo: t => { closePop(); const c = ch(t), s = song(t); modal(`<header><span class="mi rose">${ic('folder', 20)}</span><div><h2>Move to</h2><div class="mut sm">${esc(bare(s.name))}</div></div></header><div class="bdy"><div class="murq">${M.data.channels.filter(x => x !== c).map(x => `<button class="mitem" data-a="muOneGo" ${d2(c.name, s.name)} data-v="${esc(x.name)}">${ic('radio', 16)}${esc(cn(x.name))}</button>`).join('')}</div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button></footer>`) },
  muOneGo: t => { closeModal(); const c = M.data.channels.find(x => x.name === t.dataset.c), s = c && c.songs.find(x => x.name === t.dataset.s); if (s) move([{ c, s }], t.dataset.v) },
  muDays: t => { M.days = +t.dataset.v; M.plays = null; paint(); loadPlays() }, muSort: t => { M.sort = +t.dataset.v; paint() },
  muNever: () => { document.querySelectorAll('#mul .muchan li[data-id]').forEach(li => M.sel.add(li.dataset.id)); paint() },
  muEven: () => { M.even = !M.even; localStorage.setItem('rp.mueven', M.even ? '1' : '0'); radioPaint() },
  murRadio: t => { M.ro = M.ro === +t.dataset.id ? 0 : +t.dataset.id; radioPaint() },
  murDo: t => { const d = t.dataset, s = d.k === 'set' && M.r.settings.find(x => x.id === +d.id); radioDo(d.k, d.id, d.w, d.v); if (s) s.value = +d.v; else { const o = M.r[d.k === 'radio' ? 'radios' : 'players'].find(x => String(x.id) === d.id), f = d.k === 'radio' ? { 0: 'on', 1: 'switch', 2: 'volume', 3: 'range', 9: 'stay', 10: 'fixed', 11: 'locked' }[d.w] : { 0: 'mode', 1: 'volume', 2: 'range', 5: 'approved', 6: 'priority' }[d.w]; if (o && f) o[f] = typeof o[f] === 'boolean' ? !!+d.v : +d.v } radioPaint() },
  murDel: t => { const r = M.r.radios.find(x => x.id === +t.dataset.id); sure('Remove this radio?', `${esc(r.owner)}. It disappears from the game.`, 'Remove', 'murDoDel', `data-id="${r.id}"`) },
  murDoDel: t => { closeModal(); radioDo('radio', t.dataset.id, 8, 0) },
  murOpen: t => { M.rp = M.rp === t.dataset.id ? '' : t.dataset.id; radioPaint() },
  murPick: t => { const r = M.r.radios.find(x => x.id === +t.dataset.id); M.pick = r.id; modal(`<header><span class="mi rose">${ic('music', 20)}</span><div><h2>Play on this radio</h2><div class="mut sm">${esc(r.owner)}</div></div></header><div class="bdy"><input class="in" id="murq" placeholder="Search a channel or song" aria-label="Search a channel or song"><div class="murq" id="murql">${pickList()}</div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button></footer>`) },
  murSet: t => { closeModal(); radioDo('radio', M.pick, t.dataset.w, 0, t.dataset.t) },
  stPlay: t => hear(t.dataset.u, t.dataset.n), stStep: t => { const l = near2(), n = l[l.findIndex(s => s.url === ST2.url) + +t.dataset.d]; if (n) hear(n.url, n.name || n.label) },
  stKind: t => { clearTimeout(ST2.wait); ST2.q = t.dataset.v; $('#stq').value = ST2.q; find() },
  stAdd: t => addStations([(urls() || ST2.found || []).find(s => s.url === t.dataset.u)].filter(Boolean)), stAddSel: () => addStations([...M.fs.values()]),
  stDel: t => dropStations([t.dataset.id]), stDelSel: () => dropStations([...M.ss]),
  stRen: t => { const s = own().find(x => x.id === t.dataset.id); ask('edit', 'Rename station', 'Radios tuned to the old name go quiet until someone picks the station again.', 'New name', s.name, 'Rename', 'stDoRen', `data-id="${s.id}"`) },
  stDoRen: async t => { const v = val(); if (!v) return; closeModal(); const r = await call('music_station_rename', t.dataset.id, v); if (r.ok) { toast('Renamed'); load() } },
  murSel: async t => { const d = t.dataset, set = d.k === 'radio' ? M.rs : M.ps, l = [...set]; set.clear(); put($('#musel'), selbar()); for (const id of l) { const o = M.r[d.k === 'radio' ? 'radios' : 'players'].find(x => String(x.id) === id); if (o) o[d.k === 'radio' ? 'on' : d.w === '5' ? 'approved' : 'mode'] = d.k === 'radio' || d.w === '5' ? !!+d.v : +d.v } radioPaint(); for (const id of l) await radioDo(d.k, id, d.w, d.v) },
  murSelDel: () => sure(`Remove ${many(M.rs.size, 'radio')}?`, 'They disappear from the game.', 'Remove', 'murDoSelDel', ''),
  murDoSelDel: async () => { closeModal(); const l = [...M.rs]; M.rs.clear(); put($('#musel'), selbar()); for (const id of l) await radioDo('radio', id, 8, 0) },
  stSend: async () => { const on = M.data && M.data.send === false; if (M.data) M.data.send = on; radioPaint(); await call('music_station_send', on) },
  muLoad: () => { M.error = M.perr = ''; if (!M.data) paint(); load(); if (M.tab === 'top') loadPlays() },
  muNew: () => ask('music', 'New channel', 'Players see this name on the radio.', 'Name', '', 'Create', 'muDoNew'),
  muDoNew: async () => { const v = val(); if (!v) return; closeModal(); const r = await call('music_new', v); if (r.ok) { toast(`Channel ${r.name} created`); M.cur = r.name; M.find = ''; const f = $('#mufind'); if (f) f.value = ''; load() } },
  muAdd: t => { target = ch(t).name; const f = $('#mufile'); f.value = ''; f.click() },
  muMenu: t => { const c = ch(t); pop(t, `<button class="mitem" data-a="muRen" data-i="${t.dataset.i}">${ic('edit', 16)}Rename…</button><button class="mitem dng" data-a="muDel" data-i="${t.dataset.i}" ${c.songs.length ? 'disabled title="Delete the songs in it first"' : ''}>${ic('trash', 16)}Delete channel…</button>`, 220) },
  muRen: t => { closePop(); const c = ch(t), s = t.dataset.k ? song(t) : null; ask('edit', s ? 'Rename song' : 'Rename channel', s ? esc(cn(c.name)) : 'Radios tuned to the old name go quiet until someone picks the channel again.', 'New name', s ? bare(s.name) : c.name, 'Rename', 'muDoRen', d2(c.name, s ? s.name : '')) },
  muDoRen: async t => { const v = val(); if (!v) return; closeModal(); if (P.song && P.ch === t.dataset.c && (!t.dataset.s || P.song === t.dataset.s)) quit(); const r = await call('music_rename', t.dataset.c, t.dataset.s, v); if (r.ok) { toast('Renamed'); if (!t.dataset.s && M.cur === t.dataset.c) M.cur = r.name; load(); if (M.tab === 'top') loadPlays() } },
  muDel: t => { closePop(); const c = ch(t), s = t.dataset.k ? song(t) : null; sure(`Delete ${esc(s ? bare(s.name) : c.name)}?`, s ? 'It is removed from the server for good. The file on your PC stays.' : 'The channel disappears from the radio.', 'Delete', 'muDoDel', d2(c.name, s ? s.name : '')) },
  muDoDel: async t => { closeModal(); if (P.song && P.song === t.dataset.s && P.ch === t.dataset.c) quit(); const r = await call('music_delete', t.dataset.c, t.dataset.s); if (r.ok) { toast(`${t.dataset.s ? bare(t.dataset.s) : t.dataset.c} deleted`); load() } },
  muPlay: t => { const c = ch(t), s = song(t); if (P.song === s.name && P.ch === c.name) A2.muPause(); else play(c.name, s.name) },
  muPause: () => { if (!P.ctx) return; P.paused = !P.paused; P.paused ? P.ctx.suspend() : P.ctx.resume(); bar() }, muQuit: () => quit(),
  muStep: t => { if (+t.dataset.d < 0 && where() > 4) return play(P.ch, P.song); const n = near(+t.dataset.d); if (n) play(P.ch, n.name); else if (+t.dataset.d < 0) play(P.ch, P.song) },
  muOff: t => offs([{ c: ch(t), s: song(t) }], !song(t).off), muOffSel: () => { const l = picked(); offs(l, l.some(x => !x.s.off)) },
  muNone: () => { Object.values(PICK).forEach(f => f().clear()); if (M.tab === 'live') { radioPaint(); put($('#musel'), selbar()); alls() } else paint() },
  muUp: t => { const d = +t.dataset.d, c = picked()[0].c, l = c.songs, on = s => M.sel.has(kid(c.name, s.name)), idx = l.map((_, i) => i); if (d > 0) idx.reverse(); let moved = false; for (const i of idx) { const j = i + d; if (on(l[i]) && l[j] && !on(l[j])) { [l[i], l[j]] = [l[j], l[i]]; moved = true } } if (moved) reorder(c) },
  muTo: t => { const from = new Set(picked().map(x => x.c.name)); pop(t, M.data.channels.filter(c => from.size > 1 || !from.has(c.name)).map(c => `<button class="mitem" data-a="muToGo" data-v="${esc(c.name)}">${ic('music', 16)}${esc(cn(c.name))}</button>`).join(''), 240) },
  muToGo: t => { closePop(); move(picked(), t.dataset.v) },
  muDelSel: () => sure(`Delete ${many(M.sel.size, 'song')}?`, 'They are removed from the server for good. The files on your PC stay.', 'Delete', 'muDoDelSel', ''),
  muDoDelSel: async () => { closeModal(); const l = picked(); let n = 0; for (const { c, s } of l) { if (P.song === s.name && P.ch === c.name) quit(); const r = await call('music_delete', c.name, s.name); if (!r.ok) break; n++ } M.sel.clear(); if (n) toast(`${many(n, 'song')} deleted`); load() },
  muCancel: t => stop(M.q.find(j => j.n === +t.dataset.n)), muStop: () => active().forEach(stop),
  muClear: () => { M.q = []; api('music_forget'); paint() },
});
function stop(j) { if (!j || !WORK.includes(j.state)) return; if (j.id && /wait|send/.test(j.state)) api('music_cancel', j.id).then(r => { if (r.ok && r.stopped === false) { j.state = 'done'; load() } }); else if (j.id) api('music_cancel', j.id); j.state = 'stopped'; j.file = null; paint() }
document.addEventListener('change', e => { if (e.target.id === 'mufile') add([...e.target.files], target) });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'muname') { e.preventDefault(); $('#modal .btn.pri').click() } });
const hot = e => { const el = e.target.closest && e.target.closest('.much'); document.querySelectorAll('.much.over').forEach(x => x !== el && x.classList.remove('over')); return el };
addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); const el = S.view === 'music' && hot(e); e.dataTransfer.dropEffect = el ? 'copy' : 'none'; if (el) el.classList.add('over') });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.querySelectorAll('.much.over').forEach(x => x.classList.remove('over')) });
addEventListener('drop', e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); const el = S.view === 'music' && hot(e); if (!el) return; el.classList.remove('over'); add([...e.dataTransfer.files], M.data.channels[+el.dataset.ch].name) });
document.addEventListener('input', e => { if (e.target.id !== 'stq') return; clearTimeout(ST2.wait); const v = e.target.value.trim(); ST2.wait = setTimeout(() => { if (v === ST2.q) return; ST2.q = v; find() }, 450) });
document.addEventListener('paste', e => { if (e.target.id !== 'stq') return; const l = (e.clipboardData.getData('text') || '').split(/[\s,;]+/).filter(x => /^https?:\/\//i.test(x)); if (l.length < 2) return; e.preventDefault(); e.target.value = ST2.q = l.join(' '); find() });      // a list of addresses, one per line
document.addEventListener('input', e => { if (e.target.id === 'murf') { M.rf = e.target.value; radioPaint() } else if (e.target.id === 'murq') $('#murql').innerHTML = pickList() });
window.MUSIC = { M, add };
{ const it = NAV[0][1], i = it.findIndex(x => x[0] === 'config'); it.splice(i, 0, ['music', 'Music', 'music', isMod]) } if (S.me) side();
if (window.MUSICGO && S.me) go('music');
})();
