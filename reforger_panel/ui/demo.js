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
  window.DEMO_API = {
    connect: () => ok({ user: 'DonPiloto', role: 'modder', is_owner: true, can_control: true, version: '0.3.0' }),
    show_qpanel: () => ok(), hide_qpanel: () => ok(), logout: () => ok({ message: 'logged out' }),
    dashboard: () => { const n = 8 + Math.round(Math.random() * 2); return ok({ a2s: { name: 'Demo Reforger Server', map: 'Everon', players: n, max_players: 64, version: '1.6.0.89' }, peak: 14 }); },
    player_history: h => { const now = Date.now() / 1e3, pts = []; for (let t = now - h * 3600; t < now; t += 600) pts.push([t, Math.max(0, Math.round(20 + 15 * Math.sin(t / 9000)))]); return ok({ points: pts }); },
    qpanel_status: () => ok({ status: 'Running', started: new Date(Date.now() - 5.2e6).toISOString(), cpu: (5 + Math.random() * 3).toFixed(2), memory_percent: '9.9', memory_bytes: 1.25e10 + Math.random() * 3e8, specs: { core_limit: 4, host_threads: 32, host_cores: 16, mem_limit: 17179869184, os: 'Linux', host: 'demo' } }),
    host_stats: () => ok({ cpu_model: 'AMD Ryzen 9 9950X', cpu_max_mhz: 5898, cpu_mhz: 4630 + Math.round(Math.random() * 40), cpu_temp: 60, host_load: 6, host_ram: 137438953472, ram_type: 'DDR5', ram_mhz: 5600 }),
    server_command: w => ok({ message: w + ' sent to qPanel.' }),
    players: () => ok({ rows: players(), raw: '' }), kick: () => ok({ message: 'Kick sent.' }), ban: () => ok({ message: 'Ban sent.' }),
    bans: () => ok({ rows: [{ uid: uuid(40), name: 'Cheater01' }] }), unban: () => ok({ message: 'Unban sent.' }),
    recent_sessions: () => ok({ rows: [{ name: 'Leaver', identity: uuid(50), start: Date.now() / 1e3 - 4000, seconds: 3000 }] }),
    set_player_note: () => ok({ shared: true }), presence: () => ok({ rows: [{ user: 'Kestrel', page: 'mods' }] }),
    locks: () => ok({ rows: [{ user: 'Kestrel', file: '74.63.225.58_2000/profile/profile/WCS/config.json', since: Date.now() / 1e3 - 300 }] }),
    console_tail: () => ok({ file: 'logs_2026-12-19/console.log', reset: !live.length && (live = [1]), text: `${new Date().toTimeString().slice(0, 8)}.123  SCRIPT       : demo line\n${new Date().toTimeString().slice(0, 8)}.124  NETWORK   (W): slow tick\n` }),
    rcon_command: c => ok({ output: 'demo answer to ' + c }),
    mods_state: () => ok({ mods: [{ modId: '591AF5BDA9F7CE8B', name: 'Conflict Extended', on: true }, { modId: '59727DAE364DEADB', name: 'WCS Weapons', version: '1.1.0', on: true }, { modId: '5965550F24A0C152', name: 'Where Am I', on: false }], info: INFO, scenario: '{ABC}Missions/Conflict.conf', presets: [] }),
    workshop_search: q => ok({ count: 3, rows: Object.values(INFO).filter(m => !q || m.name.toLowerCase().includes(q.toLowerCase())) }),
    workshop_mod: id => ok({ mod: INFO[id] || mod(id, 'Mod ' + id) }),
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
    activity: () => ok({ rows: [{ time: new Date().toISOString(), action: 'mods', user: 'Kestrel', source: '3 on', origin: 'panel' }, { time: '12/19/2026 08:01:00', action: 'Restart', user: 'DonPiloto', source: '', origin: 'qPanel' }] }),
    update_check: () => ok(/[?&]upd/.test(location.search) ? { current: '0.4.2', latest: '0.4.3', available: true } : { current: '0.4.3', latest: '0.4.3', available: false }), update_now: () => ok({ message: 'ok' }), make_shortcut: () => ok({ message: 'Shortcut created.' }),
    owner_overview: () => ok({ users: [{ id: '1', name: 'Kestrel', group: 'modder', identity: uuid(1), in_admins: true }, { id: '2', name: 'Lumi', group: 'admin', identity: '', in_admins: false }], admin_ids: [uuid(0), uuid(1)], other_admin_ids: [], groups: ['modder', 'admin'], rcon_in_sync: true }),
    owner_add: n => ok({ password: 'Demo-pass-123', message: n + ' added.', warning: '' }), owner_remove: n => ok({ message: 'Removed.' }),
    owner_set_group: () => ok(), owner_set_active: () => ok(), owner_set_identity: () => ok({ message: 'Saved.' }), owner_remove_admin_id: () => ok({ message: 'Removed.' }),
  };
}
