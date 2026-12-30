/* Fake backend for checking the UI in a normal browser: open index.html?demo. Never used by the app. */
if (/[?&]demo\b/.test(location.search)) {
  const wait = (v, ms = 150) => new Promise(r => setTimeout(() => r(v), ms));
  const ok = o => wait({ ok: true, ...o });
  const NAMES = ['DonPiloto', 'Kestrel', 'mikko_fi', 'Ravenhart', 'SgtBanana', 'Lumi', 'Otso', 'Vex'];
  const uuid = i => `${(0x1a2b3c4d + i * 7919).toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-${String(100000000000 + i).slice(-12)}`;
  let t0 = Date.now() / 1e3, live = [];
  const players = () => NAMES.map((n, i) => ({ id: String(i), name: n, identity: uuid(i), session: Math.round(Date.now() / 1e3 - t0 + i * 600), visits: i + 1, first: i ? '2026-12-0' + (i % 9 + 1) : new Date().toISOString().slice(0, 10), play_hours: i * 3.5, names: [n], note: i === 3 ? 'Warned for TK' : '' }));
  const pic = (h, n) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${h},55%,45%)"/><stop offset="1" stop-color="hsl(${h + 60},50%,18%)"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g)"/><text x="800" y="480" font-size="120" fill="#fff8" text-anchor="middle" font-family="sans-serif">Image ${n}</text></svg>`);
  const imgs = k => Array.from({ length: k }, (_, n) => ({ thumb: pic(n * 40, n + 1), full: pic(n * 40, n + 1), w: 1600, h: 900 }));
  const mod = (id, name, extra = {}) => ({ images: imgs(7), created: '2025-03-02T10:00:00Z', license: 'Arma Public License (APL)', license_text: 'See https://www.bohemia.net/community/licenses for details.', contributors: ['someone', 'helper'], description: 'Full description line one.\n\nVisit https://example.com/mod for more.\n' + 'Long text. '.repeat(120), id, name, author: 'someone', version: '1.2.0', size: 3.4e8, rating: 92, subs: 41000, updated: '2026-12-10T10:00:00Z', tags: ['Weapons'], summary: 'A demo mod.', thumb: '', deps: [], scenarios: [], versions: [{ version: '1.2.0', date: '2026-12-10T10:00:00Z' }, { version: '1.1.0', date: '2026-11-01T10:00:00Z' }], ...extra });
  const INFO = { '5965550F24A0C152': mod('5965550F24A0C152', 'Where Am I'), '59727DAE364DEADB': mod('59727DAE364DEADB', 'WCS Weapons', { deps: [{ id: '5965550F24A0C152', name: 'Where Am I' }] }), '591AF5BDA9F7CE8B': mod('591AF5BDA9F7CE8B', 'Conflict Extended', { scenarios: [{ id: '{ABC}Missions/Conflict.conf', name: 'Conflict Everon+' }] }) };
  // ?qzdown shows the Qonzer chip with file access down; 'Check now' fixes it
  let qzFixed = !/[?&]qzdown\b/.test(location.search); const qz0 = Date.now() / 1e3;
  const demoSftp = () => qzFixed ? { state: 'ok', ok_ago: 3 } : { state: 'down', fails: 3, retry_in: Math.round(120 - (Date.now() / 1e3 - qz0) % 120), down_for: Math.round(250 + Date.now() / 1e3 - qz0), ok_ago: null };
  const fm = (id, name, days) => ({ id, name, author: 'someone', thumb: '', at: new Date(Date.now() - days * 864e5).toISOString() });
  window.__favs = [{ user: 'DonPiloto', favs: [fm('59727DAE364DEADB', 'WCS Weapons', 3)], lists: [{ id: 'a1', name: 'Weapons to try', at: '', mods: [fm('5AAAAAAAAAAAAAA1', 'Night Vision Overhaul', 2), fm('5AAAAAAAAAAAAAA2', 'Suppressor Pack', 1)] }] },
    { user: 'Kestrel', favs: [fm('591AF5BDA9F7CE8B', 'Conflict Extended', 9), fm('5AAAAAAAAAAAAAA3', 'Better Trucks', 4)], lists: [{ id: 'k1', name: 'Winter event', at: '', mods: [fm('5AAAAAAAAAAAAAA4', 'Snow Everon', 5)] }] }];
  window.DEMO_API = {
    get_test_tool: () => ok({}), script_crash: () => ok({ kind: '' }), script_budget: () => ok({ rows: {}, busy: { running: false }, limit: 4557, overlap: .93, tool: true, test: {}, tests: {} }), script_test: () => ok({}), script_test_stop: () => ok({}),
    connect: () => ok({ user: 'DonPiloto', role: 'modder', is_owner: true, can_control: true, version: '0.3.0' }),
    show_qpanel: () => ok(), hide_qpanel: () => ok(), logout: () => ok({ message: 'logged out' }),
    dashboard: () => { const n = 8 + Math.round(Math.random() * 2); return ok({ a2s: { name: 'Demo Reforger Server', map: 'Everon', players: n, max_players: 64, version: '1.6.0.89' }, peak: 14, sftp: demoSftp() }); },
    qonzer_check_now: () => { qzFixed = true; return ok({ sftp: demoSftp(), a2s: { name: 'Demo Reforger Server', map: 'Everon', players: 9, max_players: 64, version: '1.6.0.89' } }); },
    player_history: h => { const now = Date.now() / 1e3, pts = []; for (let t = now - h * 3600; t < now; t += 600) pts.push([t, Math.max(0, Math.round(20 + 15 * Math.sin(t / 9000)))]); return ok({ points: pts }); },
    qpanel_status: () => ok({ status: 'Running', started: new Date(Date.now() - 5.2e6).toISOString(), cpu: (5 + Math.random() * 3).toFixed(2), memory_percent: '9.9', memory_bytes: 1.25e10 + Math.random() * 3e8, specs: { core_limit: 4, host_threads: 32, host_cores: 16, mem_limit: 17179869184, os: 'Linux', host: 'demo' } }),
    host_stats: () => ok({ cpu_model: 'AMD Ryzen 9 9950X', cpu_max_mhz: 5898, cpu_mhz: 4630 + Math.round(Math.random() * 40), cpu_temp: 60, host_load: 6, host_ram: 137438953472, ram_type: 'DDR5', ram_mhz: 5600 }),
    server_command: w => ok({ message: w + ' sent to qPanel.' }),
    players: () => ok({ rows: players(), raw: '' }), kick: () => ok({ message: 'Kick sent.' }), ban: () => ok({ message: 'Ban sent.' }),
    bans: () => ok({ rows: [{ uid: uuid(40), name: 'Cheater01' }] }), unban: () => ok({ message: 'Unban sent.' }),
    recent_sessions: () => ok({ rows: [{ name: 'Leaver', identity: uuid(50), start: Date.now() / 1e3 - 4000, seconds: 3000 }] }),
    set_player_note: () => ok({ shared: true }), presence: () => ok({ rows: [{ user: 'Kestrel', page: 'mods', v: '0.4.18' }, { user: 'Georgios', page: 'console' }] }),
    locks: () => ok({ rows: [{ user: 'Kestrel', file: '74.63.225.58_2000/profile/profile/WCS/config.json', since: Date.now() / 1e3 - 300 }] }),
    console_tail: () => ok({ file: 'logs_2026-12-19/console.log', reset: !live.length && (live = [1]), text: `${new Date().toTimeString().slice(0, 8)}.123  SCRIPT       : demo line\n${new Date().toTimeString().slice(0, 8)}.124  NETWORK   (W): slow tick\n` }),
    rcon_command: c => ok({ output: 'demo answer to ' + c }),
    mods_state: () => ok({ mods: [{ modId: '591AF5BDA9F7CE8B', name: 'Conflict Extended', on: true }, { modId: '59727DAE364DEADB', name: 'WCS Weapons', version: '1.1.0', on: true }, { modId: '5965550F24A0C152', name: 'Where Am I', on: false }], info: INFO, scenario: '{ABC}Missions/Conflict.conf', presets: [], added: { '591AF5BDA9F7CE8B': { before: '2026-12-01T10:00:00Z' }, '59727DAE364DEADB': { at: '2026-12-23T18:00:00Z', by: 'kestrel' }, '5965550F24A0C152': { at: '2026-12-12T18:00:00Z', by: 'donpiloto' } } }),
    workshop_search: (q, page = 1, sort = 'popularity') => { const base = Object.values(INFO).filter(m => !q || m.name.toLowerCase().includes(q.toLowerCase())); if (q) return ok({ count: base.length, rows: base }); return ok({ count: 120, rows: Array.from({ length: 16 }, (_, i) => ({ ...base[i % base.length], id: base[i % base.length].id.slice(0, 12) + String(page * 100 + i).padStart(4, '0'), name: `${base[i % base.length].name} (${sort}, page ${page})` })) }) },
    workshop_mod: id => ok({ mod: INFO[id] || mod(id, 'Mod ' + id) }),
    workshop_many: ids => ok({ info: Object.fromEntries(ids.map(i => [i, INFO[i] || mod(i, 'Mod ' + i, i === '5AAAAAAAAAAAAAA2' ? { name: 'Suppressor Pack', deps: [{ id: '5AAAAAAAAAAAAAA9', name: 'Weapon Core' }] } : {})])) }),
    saved_lists: () => ok({ me: 'DonPiloto', people: JSON.parse(JSON.stringify(window.__favs)) }),
    saved_edit: (op, a) => { const me = window.__favs[0], l = me.lists.find(x => x.id === a.list), at = new Date().toISOString(); let id = a.list || '';
      if (window.__favFail) return wait({ ok: false, error: 'File access (SFTP) is down.' });
      if (op === 'new' && me.lists.some(x => x.name === a.name)) return wait({ ok: false, error: `You already have a list called ${a.name}.` });
      if (op === 'new') me.lists.push({ id: id = 'n' + Math.random().toString(16).slice(2, 8), name: a.name, at, mods: a.mods.map(m => ({ at, ...m })) });
      else if (op === 'rename') l.name = a.name; else if (op === 'delete') me.lists.splice(me.lists.indexOf(l), 1);
      else { const box = l ? l.mods : me.favs; if (op === 'put') box.push(...a.mods.filter(m => !box.some(b => b.id === m.id)).map(m => ({ at, ...m }))); else for (const i of a.ids) { const k = box.findIndex(b => b.id === i); if (k >= 0) box.splice(k, 1) } }
      return ok({ mine: JSON.parse(JSON.stringify(me)), list: id }) },
    apply_mods: () => ok({ message: 'Saved: mods. They load at the next restart.' }), save_presets: () => ok(),
    config_form: () => ok({ values: { 'game.name': 'Demo Reforger Server', 'game.password': '', 'game.maxPlayers': 64, 'game.visible': true, 'game.crossPlatform': true, 'game.supportedPlatforms': ['PLATFORM_PC', 'PLATFORM_XBL'], 'game.scenarioId': '{ABC}Missions/Conflict.conf', 'game.gameProperties.serverMaxViewDistance': 2500, 'game.gameProperties.networkViewDistance': 1500, 'game.gameProperties.disableThirdPerson': false, 'game.gameProperties.fastValidation': true, 'game.gameProperties.battlEye': true, 'operating.lobbyPlayerSynchronise': true, 'operating.playerSaveTime': 120, 'operating.aiLimit': -1, 'game.admins': [uuid(0)] }, admins: [{ id: uuid(0), name: 'DonPiloto' }], ports: { game: 2000, a2s: 2001, rcon: 19989 }, has_password_admin: true, has_rcon: true }),
    config_save: () => ok({ message: 'Saved. Applies at the next restart.' }), config_reveal: () => ok({ value: 'demo-secret' }), config_new_password: () => ok({ message: 'New password written.' }),
    list_dir: p => { const t = Date.now() / 1e3; const F = (name, size, age) => ({ name, dir: false, size, mtime: t - age }), D = name => ({ name, dir: true, size: 0, mtime: t - 86400 });
      const tree = { '74.63.225.58_2000': [D('panel'), D('profile'), F('server_config.json', 4210, 3600), F('notes.txt', 120, 99999)], '74.63.225.58_2000/profile': [D('logs'), D('profile'), F('BattlEye.cfg', 80, 5e5)], '74.63.225.58_2000/profile/profile': [D('WCS'), F('settings.json', 900, 7200), F('Weather.conf', 600, 3e5)], '74.63.225.58_2000/profile/logs': [F('console.log', 2e6, 30), F('script.log', 3e4, 60)], '74.63.225.58_2000/panel': [D('locks'), D('backups'), F('presets.json', 300, 1e4)] };
      return ok({ rows: tree[p] || [] }); },
    open_file: p => ok({ path: p, locked_by: /settings\.json$/.test(p) ? 'Kestrel' : null, fp: { size: 400, mtime: Date.now() / 1e3, sha: 'x' },
      text: /\.json$/.test(p) ? '{\n  "game": {\n    "name": "Demo Reforger Server",\n    "maxPlayers": 64,\n    "visible": true,\n    "mods": [\n      { "modId": "591AF5BDA9F7CE8B", "name": "Conflict Extended" }\n    ]\n  },\n  "a2s": { "address": "0.0.0.0", "port": 2001 }\n}\n'
        : /\.log$/.test(p) ? '21:16:12.001  ENGINE       : Game started\n21:16:13.120  NETWORK   (W): Slow frame 120 ms\n21:16:14.500  SCRIPT    (E): Null pointer in SCR_Foo.c line 12\n21:17:02.000  BATTLEYE     : Player #3 Piloto connected\n'
        : /\.cfg$/.test(p) ? '[server]\nRConPort = 19989\nRConPassword = hidden\n; comment\n' : /\.conf$/.test(p) ? 'SCR_WeatherConfig {\n  m_fRain 0.4\n  m_sName "Storm"\n}\n' : 'Plain notes\nline two\n' }),
    open_workshop: () => ok(), ui_prefs: () => ok({ prefs: {} }), open_link: () => ok(), win: (w) => ok({ max: false }),
    trash_list: () => ok({ rows: [{ name: '20261219-221500-kestrel__74.63.225.58_2000__profile__profile__old.json', stamp: '20261219-221500', user: 'kestrel', size: 420, path: '74.63.225.58_2000/profile/profile/old.json' }, { name: '20261218-101000-panelowner__74.63.225.58_2000__notes.txt', stamp: '20261218-101000', user: 'panelowner', size: 120, path: '74.63.225.58_2000/notes.txt' }] }),
    trash_restore: (n, r) => ok(/notes/.test(n) && !r ? { exists: true, path: '74.63.225.58_2000/notes.txt' } : { exists: false, path: /notes/.test(n) ? '74.63.225.58_2000/notes.txt' : '74.63.225.58_2000/profile/profile/old.json' }),
    file_new: (f, n) => ok({ path: f + '/' + n }), file_rename: (p, n) => ok({ path: p }), file_delete: () => ok({ kept: 'panel/trash/x' }), file_upload: () => ok({ paths: [] }), file_download: () => ok({ saved: 'C:\\Users\\you\\Downloads\\file' }),
    renew_lock: () => ok({ held: true }), close_file: () => ok(), save_file: () => ok({ fp: { size: 40, mtime: Date.now() / 1e3, sha: 'y' } }),
    list_backups: () => ok({ rows: ['20261218-101500-DonPiloto'] }), read_backup: () => ok({ text: '{\n  "game": {\n    "name": "Old"\n  }\n}' }),
    activity: () => { window.__actCalls = (window.__actCalls || 0) + 1; return ok({ rows: [{ time: new Date(Date.now() - 600000).toISOString(), action: 'mods', user: 'Kestrel', source: 'on: 3, off: 1', origin: 'panel', fields: { on: 3, off: 1, note: 'Weekend event mods' }, file: 'server_config.json', backup: 'panel/backups/x/20261220-1420-kestrel', changes: [{ k: 'Scenario', from: '{ECC61978EDCC2B5A}Missions/23_Campaign.conf', to: '{59AD59368755F41A}Missions/21_GM_Eden.conf' }, { k: 'WCS Weapons', from: '(not in the list)', to: 'on · latest' }, { k: 'Version · RHS Status Quo', from: 'latest', to: '0.10.4' }, { k: 'Conflict Extended', from: 'on', to: '(off)' }, { k: 'Load order', from: '', to: '(changed)' }] }, { time: new Date(Date.now() - 300000).toISOString(), action: 'config', user: 'DonPiloto', source: '', origin: 'panel', file: 'server_config.json', backup: 'panel/backups/x/20261220-1433-donpiloto', changes: [{ k: 'game.gameProperties.fastValidation', from: 'true', to: 'false' }, { k: 'game.gameProperties.serverMaxViewDistance', from: '2500', to: '3000' }, { k: 'game.passwordAdmin', from: '(hidden)', to: '(hidden)' }, { k: 'game.admins', from: '(added)', to: '5d2a7f1c-8f8e-4a0e-9a1b-2c3d4e5f6a7b' }, { k: 'operating.joinQueue.maxSize', from: '(not set)', to: '10' }, { k: 'game.name', from: 'Demo Server', to: 'Demo Server | Weekend Ops' }, { k: 'game.maxPlayers', from: '64', to: '80' }] }, { time: new Date(Date.now() - 3000000).toISOString(), action: 'mods', user: 'georgiose', source: 'on: 128, off: 6, scenario: False', origin: 'panel', file: 'server_config.json', backup: 'panel/backups/x/20261220-1340-georgiose', backup_last: '', changes: [], fields: { on: 128, off: 6, scenario: false } }, ...Array.from({ length: 12 }, (_, k) => ({ time: new Date(Date.now() - 3600000 - k * 600000).toISOString(), action: 'rcon', user: 'Kestrel', source: 'command: #players', origin: 'panel', changes: [], fields: { command: '#players' } })), ...(window.__demoLog || [])] }) },
    audit_compare: () => { const mods = Array.from({ length: 40 }, (_, k) => ({ modId: (k * 7919).toString(16).toUpperCase().padStart(16, '5'), name: 'Mod number ' + k, version: '1.0.' + k })); const A = { bindAddress: '', bindPort: 2001, game: { name: 'Demo Server', maxPlayers: 64, gameProperties: { serverMaxViewDistance: 2500, fastValidation: true, battlEye: true }, mods } }; const B = JSON.parse(JSON.stringify(A)); B.game.gameProperties.fastValidation = false; B.game.name = 'Demo Server | Weekend Ops'; B.game.mods[20].version = '1.0.99'; const a = JSON.stringify(A, null, 4).split('\n'), b = JSON.stringify(B, null, 4).split('\n'); const ops = []; let i = 0; while (i < a.length) { let j = i; while (j < a.length && a[j] === b[j]) j++; if (j > i) ops.push(['equal', i, j, i, j]); if (j < a.length) { ops.push(['replace', j, j + 1, j, j + 1]); j++ } i = j } return ok({ a, b, ops, normalized: false, exact: !!window.__exact, changes: [{ k: 'game.name', from: 'Demo Server', to: 'Demo Server | Weekend Ops' }, { k: 'game.gameProperties.fastValidation', from: 'true', to: 'false' }, { k: 'game.mods[Mod number 20].version', from: '1.0.20', to: '1.0.99' }] }) },
    activity_qpanel: () => { window.__qpCalls = (window.__qpCalls || 0) + 1; return ok({ rows: [{ time: '12/19/2026 08:01:00', action: 'Restart', user: 'DonPiloto', source: '', origin: 'qPanel' }] }) },
    update_check: () => ok(/[?&]upd/.test(location.search) ? { current: '0.4.2', latest: '0.4.3', available: true } : { current: '0.4.3', latest: '0.4.3', available: false }), update_now: () => ok({ message: 'ok' }), make_shortcut: () => ok({ message: 'Shortcut created.' }),
    owner_overview: () => ok({ users: [{ id: '1', name: 'Kestrel', group: 'modder', identity: uuid(1), in_admins: true }, { id: '2', name: 'Lumi', group: 'admin', identity: '', in_admins: false }], admin_ids: [uuid(0), uuid(1)], other_admin_ids: [], groups: ['modder', 'admin'], rcon_in_sync: true }),
    owner_add: n => ok({ password: 'Demo-pass-123', message: n + ' added.', warning: '' }), owner_remove: n => ok({ message: 'Removed.' }),
    owner_set_group: () => ok(), owner_set_active: () => ok(), owner_set_identity: () => ok({ message: 'Saved.' }), owner_remove_admin_id: () => ok({ message: 'Removed.' }),
  };
  // Fresh start + Everdead save checks. ?savesbad shows a broken setup (fix missing, tiny save);
  // stop/start make the demo server go down and come back so the Fresh start steps can be watched.
  const A = window.DEMO_API, now = () => Date.now() / 1e3;
  let srv = { down: false, upAt: 0 }, feat = {}, points = 14, savesBad = /[?&]savesbad\b/.test(location.search);
  const dash0 = A.dashboard, cmd0 = A.server_command;
  A.dashboard = async () => { const r = await dash0(); if (srv.down && !(srv.upAt && now() > srv.upAt)) r.a2s = {}; else srv.down = false; return r; };
  A.server_command = w => { if (w === 'stop') { srv = { down: true, upAt: 0 }; } else if (w === 'start') { srv = { down: true, upAt: now() + 12 }; } else { srv = { down: true, upAt: now() + 18 }; } return cmd0(w); };
  A.fresh_start_info = () => ok({ scenario: '{9A5C83F1E4D20002}Missions/ProjectOutbreakEverdead.conf', guid: '9A5C83F1E4D20002', folders: ['9A5C83F1E4D20002-ProjectOutbreakEverdead'], points, newest: new Date(Date.now() - 4.2e5).toISOString() });
  A.fresh_start_archive = () => { const n = points ? 1 : 0; points = 0; return wait({ ok: true, kept: n ? ['74.63.225.58_2000/panel/save-archive/20261225-101500-donpiloto__9A5C83F1E4D20002-ProjectOutbreakEverdead'] : [], message: n ? 'Saves moved to panel/save-archive (1 folder).' : 'There were no saves for this scenario.' }, 900); };
  // ?savefail: the save fails, ?nosavecmd: the server's mod has no save command
  A.save_world = () => wait(/[?&]savefail\b/.test(location.search) ? { ok: false, error: 'The server reported that the save failed.' } : /[?&]nosavecmd\b/.test(location.search) ? { ok: false, error: 'The server didn\'t accept the save command. It answered: “Unknown command”. Saving on request needs Everdead Persistence Fix 1.0.3 or newer.' } : { ok: true, message: 'World saved.' }, 2500);
  A.features = () => ok({ ...feat });
  A.set_feature = (k, on) => { if (on === 'auto') delete feat[k]; else feat[k] = on; return ok({ message: `Everdead save checks ${on === 'auto' ? 'set to automatic' : on ? 'turned on' : 'turned off'} for the whole team.`, ...feat }); };
  A.save_health = () => {
    if (feat.everdead_saves === false) return ok({ enabled: false, auto: false });
    const c = (k, name, st, tip) => ({ k, name, st, tip });
    const checks = savesBad ? [
      c('bad', 'Save fix mod', 'Not in mod list', 'Everdead Persistence Fix (A03B36DDDB30C93D) isn\'t in the server\'s mod list. Without it Everdead only saves the time of day and the weather: captured bases and built structures are lost on every restart.'),
      c('warn', 'Everdead version', '0.3.0 (tested 0.2.9)', 'This mod changed since the save fix was tested with 0.2.9. It probably still works: the Save size check below shows it. If saves shrink to under 5 KB or the console shows save errors, the fix needs updating.'),
      c('ok', 'Save fix version', '1.0.5', 'Same version the save fix was tested with (1.0.5).'),
      c('ok', 'Infection mod version', '1.4.9', 'Same version the save fix was tested with (1.4.9).'),
      c('ok', 'Game version', '1.9.0.42', 'Same game version the fix was tested with.'),
      c('bad', 'Save size', '0.6 KB', 'The newest save is only 0.6 KB. That\'s what Everdead saves without the fix (time and weather only). With the fix working a save is around 70 KB or more. The fix isn\'t taking effect.'),
      c('ok', 'Console', 'No save errors', 'No [PERSISTENCE] errors in the current console log.')] : [
      c('ok', 'Save fix mod', 'In mod list', 'Everdead Persistence Fix is loaded, after Everdead.'),
      c('ok', 'Everdead version', '0.2.9', 'Same version the save fix was tested with (0.2.9).'),
      c('ok', 'Save fix version', '1.0.5', 'Same version the save fix was tested with (1.0.5).'),
      c('warn', 'Infection mod version', '1.5.0 (tested 1.4.9)', 'This mod changed since the save fix was tested with 1.4.9. It probably still works: the Save size check below shows it. If saves shrink to under 5 KB or the console shows save errors, the fix needs updating.'),
      c('ok', 'Game version', '1.9.0.42', 'Same game version the fix was tested with.'),
      points ? c('ok', 'Save size', '76 KB', 'The newest save is 76 KB, so it holds the world: bases, structures and vehicles.') : c('warn', 'Save size', 'No saves yet', 'The server hasn\'t saved this scenario yet. The first save happens about 10 minutes after start.'),
      c('ok', 'Console', 'No save errors', 'No [PERSISTENCE] errors in the current console log. The last restart restored the saved session.')];
    const status = checks.some(x => x.k === 'bad') ? 'bad' : checks.some(x => x.k === 'warn') ? 'warn' : 'ok';
    return wait({ ok: true, enabled: true, auto: !('everdead_saves' in feat), status, checks, points, newest: points ? new Date(Date.now() - 4.2e5).toISOString() : '', newest_bytes: points ? 77800 : 0, interval: 10 }, 500);
  };
}
/* ?demo&budget: a full mod list for the Script budget tab. &crash adds a crashed start, &over a list that is too big. */
if (window.DEMO_API && /[?&](budget|crash|over)\b/.test(location.search)) {
  const A = window.DEMO_API, q = k => new RegExp('[?&]' + k + '\\b').test(location.search), wait = (v, ms = 150) => new Promise(r => setTimeout(() => r(v), ms));
  const L = [['Outbreak Zombies', 714], ['Weapon Pack Core', 378, 'measured'], ['Creature AI', 366], ['Quartermaster', 263, 'measured'], ['Crashed Saucers', 259, 'count', 2], ['Invasion Waves', 230, 'count', 2], ['Rope Tools', 229],
    ['Vehicle Limiter', 169], ['Trusted Roles', 169, 'near'], ['Cockpit Displays', 117, 'near'], ['Squad Screen', 116, 'measured'], ['Horror Sounds', 102], ['Island Outbreak', 101, 'count', 0], ['Infection', 94, 'count', 0], ['Lanterns', 41], ['Better Compass', 12], ['New Helicopter', null, 'none'], ['Camo Pack', 0], ['Desert Skins', 0], ['Winter Trees', 0]];
  const id = i => '5C' + String(i).padStart(14, '0'), rest = 1500 + (q('over') ? 900 : 0), info = {}, t0 = Date.now();
  for (let k = 0, left = rest; left > 0; k++) { const c = Math.min(left, Math.round(95 * .93 ** k) + 4); L.push([`Demo Mod ${k + 1}`, c]); left -= c; }
  const mods = L.map(([name], i) => (info[id(i)] = { id: id(i), name, author: 'someone', version: '1.0.' + i, size: 4e7 * (i + 1), thumb: '', tags: [], scenarios: [], deps: L[i][3] == null ? [] : [{ id: id(L[i][3]), name: L[L[i][3]][0] }] }, { modId: id(i), name, on: i !== 7 }));
  let test = { running: false }, tests = {};
  A.mods_state = () => wait({ ok: true, mods: mods.map(m => ({ ...m })), info, scenario: '{ABC}Missions/Conflict.conf', presets: [], added: {} });
  A.script_budget = list => { const done = Math.min(L.length, Math.floor((Date.now() - t0) / 60)), rows = {};
    list.forEach(m => { const i = +m.id.slice(2); if (i < done) rows[m.id] = { for: m.version, cost: L[i][1], src: L[i][2] || 'count', ver: m.version }; });
    return wait({ ok: true, rows, busy: { running: done < L.length, done, total: L.length, error: '' }, limit: 4557, overlap: .93, tool: !q('notool'), test: { ...test }, tests }); };
  A.script_test = (list, expect, margin, quick) => { let n = 0; test = { running: true, step: 1, steps: quick ? 1 : 8, text: 'Checking whether this list starts' };
    const used = list.reduce((a, m) => a + (L[+m.id.slice(2)][1] || 0), 0) * .93 - 60, iv = setInterval(() => { if (!test.running) return clearInterval(iv); if (++n < (quick ? 2 : 8)) { test.step = quick ? 1 : n + 1; test.text = 'Measuring the room left'; return; }
      clearInterval(iv); const starts = used < 4557, r = { at: new Date().toISOString(), by: 'DonPiloto', starts, why: starts ? '' : 'limit', room: starts && !quick ? Math.round(4557 - used) : null, exact: true, mods: list.map(m => ({ id: m.id, version: m.version, cost: L[+m.id.slice(2)][1] || 0 })) };
      if (!quick || !starts) tests = { ...tests, last: r, ...(r.room != null ? { fit: r } : {}) }; test = { running: false, result: { ...r, quick, missing: [], other: [] } }; }, 900); return wait({ ok: true }); };
  A.script_test_stop = () => { test = { running: false, stopped: true }; return wait({ ok: true }); };
  if (q('crash')) A.script_crash = () => wait({ ok: true, kind: 'limit', line: '', log: 'logs_2026-12-30_17-53-28', new: [id(16), id(4)] });
}
