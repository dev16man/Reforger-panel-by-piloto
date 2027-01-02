/* Music page: songs for the Radio Channels mod. Converts on this PC (the browser part can read all the usual formats), then hands the samples to music.py. */
(() => {
const { $, esc, dur, ic, S, NAV, VIEWS, A2, side, go, toast, api, call, isMod, modal, closeModal, size, pop, closePop } = window.PANEL;
const TYPES = ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac', 'wav', 'webm', 'mp4'], RATE = 48000, MAX = 75, PIECE = RATE * 5;   // RATE: the most the game plays; songs with less keep their own, that saves space
const M = { tab: 'songs', r: null, rerr: '', rt: 0, rp: '', rf: '', data: null, error: '', q: [], busy: false, open: {}, poll: 0, n: 0, find: '', sel: new Set(), even: localStorage.getItem('rp.mueven') !== '0' };   // q: songs of this session, newest last
const ext = n => (/\.([^.]+)$/.exec(n) || ['', ''])[1].toLowerCase(), bare = n => n.replace(/\.[^.]+$/, '');
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const WORK = ['queue', 'convert', 'wait', 'send'], active = () => M.q.filter(j => WORK.includes(j.state));

/* ---- view ---- */
const tabs = () => `<div class="tabs" role="tablist">${[['songs', 'Songs'], ['radios', 'Radios in game'], ['yt', 'YouTube']].map(([k, l]) => `<button role="tab" class="${M.tab === k ? 'on' : ''}" aria-selected="${M.tab === k}" data-a="muTab" data-v="${k}">${l}</button>`).join('')}</div>`;
VIEWS.music = () => { setTimeout(load, 0); if (M.tab === 'yt') return ytView(); if (M.tab === 'radios') { setTimeout(radioPoll, 0); return `
 <div class="ph"><div class="grow"><h1>Music</h1><div class="sub">Every radio on the server right now, and who may use them. Changes take a second or two.</div></div></div>${tabs()}<div id="mur">${radios()}</div><div id="mupl">${player()}</div>` } return `
 <div class="ph"><div class="grow"><h1>Music</h1><div class="sub">Each channel is a station on the in-game radio. Everyone on a channel hears the same song at the same moment.</div></div>
  <div class="row wrap g8"><button class="btn" data-a="muLoad">${ic('restart', 16)}Refresh</button><button class="btn pri" data-a="muNew">${ic('plus', 16)}New channel</button></div></div>${tabs()}
 <div class="row wrap mutb"><label class="srch">${ic('search', 15)}<input class="in" id="mufind" placeholder="Search songs" value="${esc(M.find)}" aria-label="Search songs"></label><span class="grow"></span><label class="mfc" title="Quiet songs get louder and loud ones softer, so nobody has to reach for the volume. Applies to songs you add from now on."><input type="checkbox" id="mueven" ${M.even ? 'checked' : ''}>Even out loudness of new songs</label></div>
 <div id="muq">${queue()}</div><div id="mul">${list()}</div><div id="musel">${selbar()}</div><div id="mupl">${player()}</div><input type="file" id="mufile" multiple hidden accept="${TYPES.map(t => '.' + t).join(',')}">` };
function paint() { if (S.view !== 'music') return; const q = $('#muq'), l = $('#mul'); if (q) q.innerHTML = queue(); if (l) { const at = {}; l.querySelectorAll('.muls').forEach(u => at[u.dataset.c] = u.scrollTop); l.innerHTML = list(); l.querySelectorAll('.muls').forEach(u => { if (at[u.dataset.c]) u.scrollTop = at[u.dataset.c] }) } const b = $('#musel'); if (b) b.innerHTML = selbar(); mark() }
const NONE = 'No channel', cn = n => n || NONE;      // songs without a channel have the channel name ''
const kid = (c, s) => c + '/' + s, hit = s => !M.find || s.name.toLowerCase().includes(M.find.toLowerCase());
function list() {
  if (M.error) return `<div class="card empty">${ic('alert', 22)}<p>${esc(M.error)}</p><button class="btn" data-a="muLoad">Try again</button></div>`;
  if (!M.data) return `<div class="loading">${ic('restart', 16, 'spin')}Loading…</div>`;
  const d = M.data, note = d.mod ? '' : `<div class="issue warn">${ic('alert', 17)}<span>The Radio Channels mod isn't on the server's mod list, so players can't hear this yet. You can already add songs.</span></div>`;
  const none = d.channels.some(c => c.name) ? '' : `<div class="card empty mue">${ic('music', 30)}<h2>No channels yet</h2><p>Make a channel, for example Rock or 80s, then drop songs on it.</p><button class="btn pri" data-a="muNew">${ic('plus', 16)}New channel</button></div>`;
  return note + none + `<div class="mug">${d.channels.map(channel).join('') || `<div class="card empty">No song with “${esc(M.find)}” in its name.</div>`}</div><p class="dim sm mufoot">Drag songs to change their order, or onto another channel to move them. Songs under “No channel” aren't on any station, players find them with the search. The eye switches a song on or off. Changes reach the radio within about 15 seconds. New songs start playing without a restart. ${TYPES.slice(0, 7).filter(t => t !== 'oga').map(t => t.toUpperCase()).join(', ')} and WAV work, up to ${MAX} minutes each.</p>`;
}
function channel(c, i) {
  const good = c.songs.filter(s => !s.problem && !s.off), off = c.songs.filter(s => s.off).length, secs = good.reduce((a, s) => a + s.seconds, 0), bytes = c.songs.reduce((a, s) => a + s.size, 0), all = M.find || M.open[c.name] || c.songs.length <= 12, shown = c.songs.map((s, k) => [s, k]).filter(([s]) => hit(s));
  if (M.find && !shown.length) return '';
  return `<section class="card flush much" data-ch="${i}"><header><span class="muic">${ic('music', 18)}</span><div class="grow"><h2>${esc(cn(c.name))}</h2><div class="dim sm">${c.name ? '' : 'Only play when someone searches and picks them. '}${good.length ? `${many(good.length, 'song')} · ${secs < 60 ? secs + 's' : dur(secs)} · ${size(bytes)}` : off ? '' : c.name ? 'No songs yet' : ''}${off ? `${good.length ? ' · ' : ''}${off} switched off` : ''}</div></div>
   <button class="btn sm" data-a="muAdd" data-i="${i}">${ic('upload', 15)}Add songs</button>${c.name ? `<button class="btn sm ico gh" data-a="muMenu" data-i="${i}" aria-label="More for ${esc(c.name)}">${ic('more', 17)}</button>` : ''}</header>
   ${c.songs.length ? `<ul class="plain muls" data-c="${esc(c.name)}">${(all ? shown : shown.slice(0, 10)).map(([s, k]) => `<li class="${s.problem ? 'bad' : ''} ${s.off ? 'off' : ''} ${M.sel.has(kid(c.name, s.name)) ? 'on' : ''}" draggable="${!M.find}" data-i="${i}" data-k="${k}" data-id="${esc(kid(c.name, s.name))}"><input type="checkbox" class="muck" ${M.sel.has(kid(c.name, s.name)) ? 'checked' : ''} aria-label="Select ${esc(bare(s.name))}"><span class="mun">${s.problem ? ic('alert', 14) : k + 1}</span>${s.problem ? '<span></span>' : `<button class="mupb" data-a="muPlay" data-i="${i}" data-k="${k}" aria-label="Play ${esc(bare(s.name))}" title="Listen here">${ic('play', 14)}</button>`}<span class="mut1" title="${esc(s.name)}">${esc(bare(s.name))}${s.problem ? `<small>${esc(s.problem)}</small>` : s.off ? '<small>Switched off</small>' : ''}</span><span class="dim sm mono">${s.problem ? '' : mmss(s.seconds)}</span><span class="dim sm mono">${size(s.size)}</span>
     <span class="mua"><button class="btn sm ico gh" data-a="muOff" data-i="${i}" data-k="${k}" aria-pressed="${!s.off}" aria-label="${s.off ? 'Switch on' : 'Switch off'} ${esc(bare(s.name))}" title="${s.off ? 'Off: players can\'t play it. Click to switch on' : 'On: players can play it. Click to switch off'}">${ic(s.off ? 'eyeoff' : 'eye', 15)}</button><button class="btn sm ico gh" data-a="muRen" data-i="${i}" data-k="${k}" aria-label="Rename ${esc(bare(s.name))}" title="Rename">${ic('edit', 15)}</button><button class="btn sm ico gh" data-a="muDel" data-i="${i}" data-k="${k}" aria-label="Delete ${esc(bare(s.name))}" title="Delete">${ic('trash', 15)}</button></span></li>`).join('')}</ul>${all ? '' : `<button class="btn gh sm mumore" data-a="muAll" data-i="${i}">Show all ${c.songs.length} songs</button>`}` : `<div class="mudrop">${ic('upload', 18)}Drop songs here</div>`}</section>`;
}

/* ---- radios in the running game: what admins can do in the radio's menu ---- */
const MODES = ['Allowed', 'Headphones only', 'Blocked'], ROOT = '$profile:RadioChannels/';
const rb = (k, id, w, v, icon, label, x = '') => `<button class="btn sm ico" data-a="murDo" data-k="${k}" data-id="${esc(id)}" data-w="${w}" data-v="${v}" aria-label="${label}" title="${label}" ${x}>${ic(icon, 15)}</button>`;
const step = (k, id, w, v, d, lo, hi, text, label) => `<span class="murs" role="group" aria-label="${label}">${rb(k, id, w, Math.max(lo, v - d), 'minus', label + ' down', v <= lo ? 'disabled' : '')}<b>${text}</b>${rb(k, id, w, Math.min(hi, v + d), 'plus', label + ' up', v >= hi ? 'disabled' : '')}</span>`;
function radios() {
  const d = M.r;
  if (M.rerr) return `<div class="card empty">${ic('alert', 22)}<p>${esc(M.rerr)}</p></div>`;
  if (!d || d.state === 'wait') return `<div class="loading">${ic('restart', 16, 'spin')}Waiting for the server. It has to be running with the Radio Channels mod.</div>`;
  if (d.state === 'nomod') return `<div class="card empty mue">${ic('music', 30)}<h2>No radios yet</h2><p>This page works once the server has started with the Radio Channels mod.</p></div>`;
  const on = d.radios.filter(r => r.on), rows = on.concat(d.radios.filter(r => !r.on)), pl = d.players.filter(p => p.name.toLowerCase().includes(M.rf.toLowerCase()));
  const head = d.lines.findIndex(l => l.head), stat = d.lines.slice(0, head < 0 ? undefined : head), rest = head < 0 ? [] : d.lines.slice(head);
  return `<section class="card flush murc"><header><h2>Radios</h2><span class="dim sm">${on.length} on, ${d.radios.length - on.length} off</span></header>${rows.length ? `<ul class="plain murl">${rows.map(r => `<li class="${r.on ? '' : 'off'}">
    <button class="btn sm ico ${r.on ? 'pri' : ''}" data-a="murDo" data-k="radio" data-id="${r.id}" data-w="0" data-v="${r.on ? 0 : 1}" aria-pressed="${r.on}" aria-label="${r.on ? 'Turn off' : 'Turn on'}" title="${r.on ? 'Turn off' : 'Turn on'}">${ic('power', 15)}</button>
    <span class="murn"><b>${esc(r.owner)}</b><small>${r.waiting ? 'Waiting, another loudspeaker is close. ' : ''}${esc(r.plays)}</small></span>
    <button class="btn sm" data-a="murDo" data-k="radio" data-id="${r.id}" data-w="1" data-v="${r.switch ? 0 : 1}" title="Click to change" ${r.loud && !r.switch ? 'disabled' : ''}>${r.loud ? 'Loudspeaker' : 'Headphones'}</button>
    <span class="murt"><small>Volume</small>${step('radio', r.id, 2, r.volume, 1, 1, 10, r.volume, 'Volume')}</span><span class="murt"><small>Range</small>${step('radio', r.id, 3, r.range, 10, 10, 150, r.range + ' m', 'Range')}</span>
    <span class="murf" role="group" aria-label="For players">${[['stay', 9, 'Stays', 'Stays here for good, also after a restart'], ['fixed', 10, 'No pickup', 'Players can\'t pick it up'], ['locked', 11, 'Locked', 'Players can\'t change it']].map(([f, w, n, tip]) => `<button class="btn sm ${r[f] ? 'pri' : 'gh'}" data-a="murDo" data-k="radio" data-id="${r.id}" data-w="${w}" data-v="${r[f] ? 0 : 1}" aria-pressed="${!!r[f]}" title="${tip}">${n}</button>`).join('')}</span>
    <span class="row g4">${rb('radio', r.id, 6, -1, 'left', 'Previous song')}${rb('radio', r.id, 6, 1, 'right', 'Next song')}<button class="btn sm" data-a="murPick" data-id="${r.id}">${ic('music', 15)}Choose…</button><button class="btn sm ico gh" data-a="murDel" data-id="${r.id}" aria-label="Remove this radio" title="Remove this radio">${ic('trash', 15)}</button></span></li>`).join('')}</ul>` : '<p class="dim murp">There are no radios in the game.</p>'}</section>
  <div class="murg"><section class="card flush murc"><header><h2>Players</h2><label class="srch">${ic('search', 15)}<input class="in" id="murf" placeholder="Search players" value="${esc(M.rf)}" aria-label="Search players"></label></header>${pl.length ? `<ul class="plain murl">${pl.map(p => { const o = M.rp === p.id, lim = [p.priority ? 'Priority' : '', p.mode ? MODES[p.mode] : '', p.volume < 10 ? `volume up to ${p.volume}` : '', p.range < 150 ? `range up to ${p.range} m` : '', p.may ? '' : 'not approved'].filter(Boolean).join(', ');
    return `<li class="murpl ${o ? 'open' : ''}"><button class="murb" data-a="murOpen" data-id="${esc(p.id)}" aria-expanded="${o}"><b>${esc(p.name)}</b><small>${p.here ? '' : 'Not on the server. '}${esc(lim || 'No limits')}</small></button>${o ? `<div class="murx">
      <div class="seg" role="group" aria-label="Radios">${MODES.map((m, i) => `<button class="${p.mode === i ? 'on' : ''}" aria-pressed="${p.mode === i}" data-a="murDo" data-k="rule" data-id="${esc(p.id)}" data-w="0" data-v="${i}">${m}</button>`).join('')}</div>
      <span class="murt"><small>Volume at most</small>${step('rule', p.id, 1, p.volume, 1, 1, 10, p.volume, 'Volume at most')}</span><span class="murt"><small>Range at most</small>${step('rule', p.id, 2, p.range, 10, 10, 150, p.range + ' m', 'Range at most')}</span>
      <div class="row wrap g8"><button class="btn sm" data-a="murDo" data-k="rule" data-id="${esc(p.id)}" data-w="5" data-v="${p.approved ? 0 : 1}">${p.approved ? 'Take approval away' : 'Approve for radios'}</button><button class="btn sm ${p.priority ? 'pri' : ''}" data-a="murDo" data-k="rule" data-id="${esc(p.id)}" data-w="6" data-v="${p.priority ? 0 : 1}" aria-pressed="${!!p.priority}" title="Their loudspeaker keeps playing when another player comes close">Priority</button>${p.here ? `<button class="btn sm" data-a="murDo" data-k="rule" data-id="${esc(p.id)}" data-w="4" data-v="0">Give a radio</button>` : ''}<button class="btn sm" data-a="murDo" data-k="rule" data-id="${esc(p.id)}" data-w="3" data-v="0">Remove limits</button></div></div>` : ''}</li>` }).join('')}</ul>` : `<p class="dim murp">${M.rf ? 'No player with this name.' : 'Nobody is on the server.'}</p>`}</section>
  <section class="card flush murc"><header><h2>Settings</h2></header><ul class="plain murl">${d.settings.map(s => `<li class="murse"><span class="murn">${esc(s.title)}</span>${s.min === 0 && s.max === 1 && /^(on|off)$/.test(s.text) ? `<button class="btn sm ${s.value ? 'pri' : ''}" data-a="murDo" data-k="set" data-id="${s.id}" data-w="0" data-v="${s.value ? 0 : 1}" aria-pressed="${!!s.value}">${s.value ? 'On' : 'Off'}</button>` : step('set', s.id, 0, s.value, s.step, s.min, s.max, esc(s.text), esc(s.title))}</li>`).join('')}</ul></section>
  <section class="card flush murc murst"><header><h2>Status</h2></header><ul class="plain murl">${stat.concat(rest).map(l => l.head ? `<li class="murh">${esc(l.label[0] + l.label.slice(1).toLowerCase())}</li>` : `<li class="murse ${l.warn ? 'warn' : ''}"><span class="murn">${esc(l.label)}</span><span>${esc(l.value)}</span></li>`).join('')}</ul></section></div>`;
}
function radioPaint() {
  const b = $('#mur'); if (!b || M.tab !== 'radios') return; const html = radios(); if (b._h === html) return;
  const f = document.activeElement, id = f && f.id === 'murf' ? [f.selectionStart, f.selectionEnd] : null, key = f && f.dataset && f.dataset.a && b.contains(f) ? ['a', 'k', 'id', 'w', 'd'].filter(k => f.dataset[k] !== undefined).map(k => `[data-${k}="${CSS.escape(f.dataset[k])}"]`).join('') + (f.ariaLabel ? `[aria-label="${CSS.escape(f.ariaLabel)}"]` : '') : '';
  b._h = html; b.innerHTML = html; if (id) { const n = $('#murf'); n.focus(); n.setSelectionRange(...id) } else if (key) { const n = b.querySelector(key); if (n) n.focus() }
}
async function radioPoll() {
  clearTimeout(M.rt); if (S.view !== 'music' || M.tab !== 'radios') return;
  if (!document.hidden) { const r = await api('music_radios'); M.rerr = r.ok ? '' : r.error || 'The radios could not be read.'; if (r.ok) M.r = r; radioPaint() }
  clearTimeout(M.rt); M.rt = setTimeout(radioPoll, M.r && M.r.state === 'wait' ? 800 : 2000);
}
async function radioDo(k, id, w, v, text = '') {
  const r = await call('music_radio_do', k, id, +w, +v, text); if (!r.ok) return;
  clearTimeout(M.rt); M.rt = setTimeout(radioPoll, 1300);
}
function pickList() {
  const q = ($('#murq') ? $('#murq').value : '').toLowerCase().split(/\s+/).filter(Boolean), cs = M.data ? M.data.channels.filter(c => c.songs.some(s => !s.problem && !s.off)) : [], fits = t => q.every(w => t.toLowerCase().includes(w));
  const a = cs.filter(c => c.name && fits(c.name)).map(c => `<button class="mitem" data-a="murSet" data-w="4" data-t="${esc(c.name)}">${ic('music', 16)}<span class="grow">${esc(c.name)}</span><small class="dim">Channel</small></button>`);
  const s = cs.flatMap(c => c.songs.filter(x => !x.problem && !x.off && fits(x.name + ' ' + cn(c.name))).map(x => `<button class="mitem" data-a="murSet" data-w="5" data-t="${esc(ROOT + (c.name ? c.name + '/' : '') + x.name)}">${ic('play', 16)}<span class="grow">${esc(bare(x.name))}</span><small class="dim">${esc(cn(c.name))}</small></button>`));
  return a.concat(s.slice(0, 100)).join('') + (s.length > 100 ? `<p class="dim sm murp">${s.length - 100} more. Type to find them.</p>` : '') || '<p class="dim murp">Nothing found.</p>';
}
/* ---- YouTube: its own player, for links. Nothing is downloaded. There is no searching in it, so a search opens YouTube in a second window; see youtube.py. ---- */
const Y = { q: '', now: null, words: '', wait: 0, n: 0 };
function ytLink(t) {          // what to put in the player's address, or null
  const m = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtu\.be|youtube(?:-nocookie)?\.com)\/([^\s]*)$/i.exec(t.trim()); if (!m) return null;
  const v = /^(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)?([\w-]{11})(?![\w-])/.exec(m[1]), l = /[?&]list=(?!RD)([\w-]{10,64})(?![\w-])/.exec(m[1]);
  if (v && v[1] !== 'videoseries') return { id: v[1], path: v[1] + '?' + (l ? `list=${l[1]}&` : ''), url: `https://www.youtube.com/watch?v=${v[1]}` }; return l ? { id: l[1], path: `videoseries?list=${l[1]}&`, url: `https://www.youtube.com/playlist?list=${l[1]}` } : null;
}
function ytView() { return `
 <div class="ph"><div class="grow"><h1>Music</h1><div class="sub">Listen to music from YouTube here. Only you hear it. It isn't added to the radio.</div></div></div>${tabs()}
 <div class="row wrap mutb"><label class="srch mys">${ic('search', 15)}<input class="in" id="myq" placeholder="Paste a YouTube link, or type to search" value="${esc(Y.q)}" aria-label="YouTube link or search words" maxlength="300"></label><button class="btn pri" data-a="myGo">${ytLink(Y.q) || !Y.q ? 'Listen' : 'Search on YouTube'}</button></div><div id="myp">${ytPlayer()}</div>` }
function ytPlayer() { const v = Y.now; return v ? `<section class="card flush myv"><iframe src="https://www.youtube-nocookie.com/embed/${v.path}autoplay=1&rel=0&origin=${encodeURIComponent(location.origin)}" title="YouTube player" allow="autoplay; encrypted-media; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe><footer>${Y.words ? `<button class="btn sm" data-a="myBack">${ic('left', 15)}Back to the results</button>` : ''}<span class="grow"></span><button class="btn sm" data-a="myOpen">Open on YouTube</button><button class="btn sm ico gh" data-a="myStop" aria-label="Close the player" title="Close">${ic('x', 17)}</button></footer></section>`
  : `<div class="card empty">${ic('music', 26)}<p>${Y.wait ? 'Click a video in the YouTube window. It plays here.' : 'Type a song, artist or style. YouTube opens in its own window, and the video you click plays here.<br>You can also paste the link of a video or playlist.'}</p></div>` }
function ytGo() {
  Y.q = $('#myq').value.trim(); if (!Y.q) return $('#myq').focus(); const v = ytLink(Y.q); if (v) { Y.words = ''; return ytPlay(v) }
  if (/^https?:\/\//i.test(Y.q)) return toast("That isn't a link to a YouTube video or playlist", { k: 'bad' }); ytFind(Y.q);
}
const ytPaint = () => { const el = $('#myp'); if (el && S.view === 'music' && M.tab === 'yt') el.innerHTML = ytPlayer() };
function ytPlay(v) { if (P.song) quit(); Y.now = v; ytPaint() }
async function ytFind(words) {
  const r = await call('music_yt_find', words); if (!r.ok) return; Y.now = null; Y.words = words; const run = Y.wait = ++Y.n; ytPaint();
  while (Y.wait === run) { await new Promise(x => setTimeout(x, 400)); const s = await api('music_yt_state'); if (Y.wait !== run) return; const v = s.ok && s.url && ytLink(s.url); if (!v && s.ok && s.open) continue; Y.wait = 0; if (v && S.view === 'music' && M.tab === 'yt') ytPlay(v); else ytPaint() }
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
async function load() { const r = await api('music_list'); if (r.ok) { M.data = r; const all = new Set(r.channels.flatMap(c => c.songs.map(s => kid(c.name, s.name)))); M.sel.forEach(x => all.has(x) || M.sel.delete(x)); M.error = '' } else if (M.data) toast(r.error, { k: 'bad' }); else M.error = r.error; paint() }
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
function player() { if (!P.song) return ''; return `<div class="mubar" role="group" aria-label="Player"><button class="btn sm ico gh" data-a="muStep" data-d="-1" aria-label="Previous song">${ic('left', 18)}</button><button class="btn ico pri" data-a="muPause" aria-label="${P.paused ? 'Play' : 'Pause'}">${ic(P.paused ? 'play' : 'pause', 18)}</button><button class="btn sm ico gh" data-a="muStep" data-d="1" aria-label="Next song">${ic('right', 18)}</button>
  <div class="munow"><b>${esc(bare(P.song))}</b><small>${esc(cn(P.ch))} · only you hear this</small></div><span class="mono sm dim" id="mupos">0:00</span><input type="range" id="museek" min="0" max="${P.total || 1}" step="1" value="0" aria-label="Position"><span class="mono sm dim">${mmss(P.total)}</span>
  <input type="range" id="muvol" min="0" max="100" value="${P.vol}" aria-label="Volume" title="Volume"><button class="btn sm ico gh" data-a="muQuit" aria-label="Stop listening" title="Stop">${ic('x', 17)}</button></div>` }
function bar() { const el = $('#mupl'); if (el) { el.innerHTML = player(); tickBar() } mark() }
function mark() { document.querySelectorAll('.muls li[data-id]').forEach(li => li.classList.toggle('play', !!P.song && li.dataset.id === kid(P.ch, P.song))) }
function tickBar() { const s = $('#museek'), t = $('#mupos'); if (!s || P.drag) return; s.value = where(); t.textContent = P.busy ? '…' : mmss(where()) }
function quiet() { P.run++; if (P.ctx) P.ctx.close().catch(() => {}); P.ctx = null }
async function play(c, s, at = 0) {
  quiet(); const run = P.run; Object.assign(P, { ch: c, song: s, paused: false, busy: true }); if (!at) P.total = ((M.data.channels.find(x => x.name === c) || { songs: [] }).songs.find(x => x.name === s) || {}).seconds || 0; bar();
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
function quit() { quiet(); P.song = ''; bar() }

/* ---- order, moving, several at once ---- */
function selbar() { if (!M.sel.size || !M.data) return ''; const one = new Set(picked().map(x => x.c.name)).size === 1; return `<div class="mubar musb" role="group" aria-label="Selected songs"><b>${many(M.sel.size, 'song')} selected</b><span class="grow"></span>${one && !M.find && picked()[0].c.name ? `<button class="btn sm" data-a="muUp" data-d="-1">${ic('up', 15)}Up</button><button class="btn sm" data-a="muUp" data-d="1">${ic('down', 15)}Down</button>` : ''}<button class="btn sm" data-a="muOffSel">${ic(picked().some(x => !x.s.off) ? 'eyeoff' : 'eye', 15)}${picked().some(x => !x.s.off) ? 'Switch off' : 'Switch on'}</button><button class="btn sm" data-a="muTo" ${M.data.channels.length < 2 ? 'disabled' : ''}>${ic('folder', 15)}Move to…</button><button class="btn sm dan" data-a="muDelSel">${ic('trash', 15)}Delete…</button><button class="btn sm gh" data-a="muNone">Clear</button></div>` }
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
document.addEventListener('dragstart', e => { const li = e.target.closest && e.target.closest('.muls li[data-id]'); if (!li || S.view !== 'music') return; const c = ch(li), s = song(li); drag = M.sel.has(kid(c.name, s.name)) ? picked() : [{ c, s }]; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', bare(s.name)); li.classList.add('drag') });
document.addEventListener('dragend', () => { drag = null; document.querySelectorAll('.muls .drag,.muls .above,.muls .below,.much.over').forEach(x => x.classList.remove('drag', 'above', 'below', 'over')) });
document.addEventListener('dragover', e => { if (!drag) return; const box = hot(e); if (!box) return; e.preventDefault(); const own = M.data.channels[+box.dataset.ch], inside = drag.every(x => x.c === own), at = line(e); box.classList.toggle('over', !inside); if (inside && at) at.li.classList.add(at.after ? 'below' : 'above') });
document.addEventListener('drop', e => { if (!drag) return; const box = hot(e), list = drag; if (!box) return; e.preventDefault(); const own = M.data.channels[+box.dataset.ch]; if (!list.every(x => x.c === own)) return move(list, own.name);
  if (!own.name) return; const at = line(e); if (!at) return; const over = own.songs[+at.li.dataset.k], mine = new Set(list.map(x => x.s)); if (mine.has(over)) return; const rest = own.songs.filter(s => !mine.has(s)); rest.splice(rest.indexOf(over) + (at.after ? 1 : 0), 0, ...own.songs.filter(s => mine.has(s))); own.songs = rest; reorder(own) });
document.addEventListener('input', e => { const t = e.target; if (t.id === 'mufind') { M.find = t.value.trim(); paint() } else if (t.id === 'mueven') { M.even = t.checked; localStorage.setItem('rp.mueven', t.checked ? '1' : '0') } else if (t.id === 'muvol') { P.vol = +t.value; localStorage.setItem('rp.muvol', t.value); if (P.gain) P.gain.gain.value = (P.vol / 100) ** 2 } else if (t.id === 'museek') { P.drag = true; $('#mupos').textContent = mmss(+t.value) } });
document.addEventListener('change', e => { const t = e.target; if (t.id === 'museek') { P.drag = false; play(P.ch, P.song, +t.value) } else if (t.classList.contains('muck')) { const li = t.closest('li'), k = li.dataset.id; if (t.checked) M.sel.add(k); else M.sel.delete(k); li.classList.toggle('on', t.checked); $('#musel').innerHTML = selbar() } });

/* ---- actions ---- */
let target = '';
const ch = t => M.data.channels[+t.dataset.i], song = t => ch(t).songs[+t.dataset.k], ask = (icon, title, sub, label, val, btn, act, data = '') => { modal(`<header><span class="mi rose">${ic(icon, 20)}</span><div><h2>${title}</h2><div class="mut sm">${sub}</div></div></header><div class="bdy"><div class="fld"><label for="muname">${label}</label><input class="in" id="muname" maxlength="80" value="${esc(val)}"></div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="${act}" ${data}>${btn}</button></footer>`) };
const val = () => { const v = $('#muname').value.trim(); if (!v) $('#muname').focus(); return v };
const sure = (title, sub, btn, act, data) => modal(`<header><span class="mi bad">${ic('trash', 20)}</span><div><h2>${title}</h2><div class="mut sm">${sub}</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="${act}" ${data}>${btn}</button></footer>`);
const d2 = (c, s = '') => `data-c="${esc(c)}" data-s="${esc(s)}"`;
Object.assign(A2, {
  muTab: t => { M.tab = t.dataset.v; Y.now = null; go('music') },
  myGo: () => ytGo(), myBack: () => ytFind(Y.words), myStop: () => { Y.now = null; $('#myp').innerHTML = ytPlayer() }, myOpen: () => call('open_link', Y.now.url),
  murDo: t => { const d = t.dataset, s = d.k === 'set' && M.r.settings.find(x => x.id === +d.id); radioDo(d.k, d.id, d.w, d.v); if (s) s.value = +d.v; else { const o = M.r[d.k === 'radio' ? 'radios' : 'players'].find(x => String(x.id) === d.id), f = d.k === 'radio' ? { 0: 'on', 1: 'switch', 2: 'volume', 3: 'range', 9: 'stay', 10: 'fixed', 11: 'locked' }[d.w] : { 0: 'mode', 1: 'volume', 2: 'range', 5: 'approved', 6: 'priority' }[d.w]; if (o && f) o[f] = typeof o[f] === 'boolean' ? !!+d.v : +d.v } radioPaint() },
  murDel: t => { const r = M.r.radios.find(x => x.id === +t.dataset.id); sure('Remove this radio?', `${esc(r.owner)}. It disappears from the game.`, 'Remove', 'murDoDel', `data-id="${r.id}"`) },
  murDoDel: t => { closeModal(); radioDo('radio', t.dataset.id, 8, 0) },
  murOpen: t => { M.rp = M.rp === t.dataset.id ? '' : t.dataset.id; radioPaint() },
  murPick: t => { const r = M.r.radios.find(x => x.id === +t.dataset.id); M.pick = r.id; modal(`<header><span class="mi rose">${ic('music', 20)}</span><div><h2>Play on this radio</h2><div class="mut sm">${esc(r.owner)}</div></div></header><div class="bdy"><input class="in" id="murq" placeholder="Search a channel or song" aria-label="Search a channel or song"><div class="murq" id="murql">${pickList()}</div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button></footer>`) },
  murSet: t => { closeModal(); radioDo('radio', M.pick, t.dataset.w, 0, t.dataset.t) },
  muLoad: () => { M.error = ''; if (!M.data) paint(); load() },
  muNew: () => ask('music', 'New channel', 'Players see this name on the radio.', 'Name', '', 'Create', 'muDoNew'),
  muDoNew: async () => { const v = val(); if (!v) return; closeModal(); const r = await call('music_new', v); if (r.ok) { toast(`Channel ${r.name} created`); load() } },
  muAdd: t => { target = ch(t).name; const f = $('#mufile'); f.value = ''; f.click() },
  muAll: t => { M.open[ch(t).name] = true; paint() },
  muMenu: t => { const c = ch(t); pop(t, `<button class="mitem" data-a="muRen" data-i="${t.dataset.i}">${ic('edit', 16)}Rename…</button><button class="mitem dng" data-a="muDel" data-i="${t.dataset.i}" ${c.songs.length ? 'disabled title="Delete the songs in it first"' : ''}>${ic('trash', 16)}Delete channel…</button>`, 220) },
  muRen: t => { closePop(); const c = ch(t), s = t.dataset.k ? song(t) : null; ask('edit', s ? 'Rename song' : 'Rename channel', s ? esc(cn(c.name)) : 'Radios tuned to the old name go quiet until someone picks the channel again.', 'New name', s ? bare(s.name) : c.name, 'Rename', 'muDoRen', d2(c.name, s ? s.name : '')) },
  muDoRen: async t => { const v = val(); if (!v) return; closeModal(); if (P.song && P.ch === t.dataset.c && (!t.dataset.s || P.song === t.dataset.s)) quit(); const r = await call('music_rename', t.dataset.c, t.dataset.s, v); if (r.ok) { toast('Renamed'); load() } },
  muDel: t => { closePop(); const c = ch(t), s = t.dataset.k ? song(t) : null; sure(`Delete ${esc(s ? bare(s.name) : c.name)}?`, s ? 'It is removed from the server for good. The file on your PC stays.' : 'The channel disappears from the radio.', 'Delete', 'muDoDel', d2(c.name, s ? s.name : '')) },
  muDoDel: async t => { closeModal(); if (P.song && P.song === t.dataset.s && P.ch === t.dataset.c) quit(); const r = await call('music_delete', t.dataset.c, t.dataset.s); if (r.ok) { toast(`${t.dataset.s ? bare(t.dataset.s) : t.dataset.c} deleted`); load() } },
  muPlay: t => { const c = ch(t), s = song(t); if (P.song === s.name && P.ch === c.name) A2.muPause(); else play(c.name, s.name) },
  muPause: () => { if (!P.ctx) return; P.paused = !P.paused; P.paused ? P.ctx.suspend() : P.ctx.resume(); bar() }, muQuit: () => quit(),
  muStep: t => { if (+t.dataset.d < 0 && where() > 4) return play(P.ch, P.song); const n = near(+t.dataset.d); if (n) play(P.ch, n.name); else if (+t.dataset.d < 0) play(P.ch, P.song) },
  muOff: t => offs([{ c: ch(t), s: song(t) }], !song(t).off), muOffSel: () => { const l = picked(); offs(l, l.some(x => !x.s.off)) },
  muNone: () => { M.sel.clear(); paint() },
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
document.addEventListener('input', e => { if (e.target.id === 'murf') { M.rf = e.target.value; radioPaint() } else if (e.target.id === 'murq') $('#murql').innerHTML = pickList() });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'myq') { e.preventDefault(); ytGo() } });
document.addEventListener('input', e => { if (e.target.id !== 'myq') return; Y.q = e.target.value.trim(); const v = ytLink(Y.q); $('[data-a=myGo]').textContent = v || !Y.q ? 'Listen' : 'Search on YouTube'; if (v && e.inputType === 'insertFromPaste') ytGo() });
window.MUSIC = { M, add };
{ const it = NAV[0][1], i = it.findIndex(x => x[0] === 'config'); it.splice(i, 0, ['music', 'Music', 'music', isMod]) } if (S.me) side();
if (window.MUSICGO && S.me) go('music');
})();
