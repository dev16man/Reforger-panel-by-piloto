"""Reforger panel: the window, and the actions its buttons call."""
import ctypes
import datetime
import functools
import json
import pathlib
import posixpath
import re
import secrets
import os
import threading
import time
import traceback

import asyncssh
import webview

from . import __version__, budget, mapfiles, music, net, settings, update, workshop
from .tracker import Tracker
from .files import Conflict, FileChanged, Files, json_changes, scenario_guid, text_changes
from .qpanel import PERMISSIONS, NeedsPerson, QPanel, SubUsers

UI = pathlib.Path(__file__).with_name("ui") / "index.html"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)
SECRET_LINE = re.compile(r"(RConPassword|passwordAdmin|password)(\W+)\S+", re.I)


def _local_log(entry: dict):
    settings.LOCAL_DIR.mkdir(parents=True, exist_ok=True)
    with settings.LOCAL_LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def _ok(**data):
    return {"ok": True, **data}


def _err(msg, **data):
    return {"ok": False, "error": str(msg), **data}


QUIET = {"music_list", "music_radios", "music_jobs", "music_stations", "music_station_find", "music_piece", "music_room", "music_listen", "script_budget", "script_tests", "script_need", "script_crash", "live_map", "map_files", "keep_draft", "take_draft", "activity_qpanel", "win", "host_stats", "ui_prefs", "quick_status", "renew_lock", "console_tail", "locks", "dashboard", "players", "presence", "player_history",
         "qpanel_status", "activity", "mods_state", "config_form", "saved_lists", "list_dir", "bans", "recent_sessions", "owner_overview"}


def _summary(r) -> str:
    """One line about a result for the terminal: counts and messages, never passwords or file text."""
    if not isinstance(r, dict):
        return str(r)[:200]
    parts = [("ok" if r.get("ok") else "FAILED: " + str(r.get("error", "")))]
    for k, v in r.items():
        if k in ("ok", "error", "text", "raw", "fp", "password", "rcon_password", "sftp_password"):
            continue
        parts.append(f"{k}={len(v)} items" if isinstance(v, list) else f"{k}={str(v)[:80]}")
    if "raw" in r:
        parts.append(f"raw_lines={len(str(r['raw']).splitlines())}")
    return " ".join(parts)


def action(fn):
    """Turn exceptions into a message the panel can show."""
    @functools.wraps(fn)
    def wrapper(self, *a, **kw):
        try:
            r = fn(self, *a, **kw)
            if fn.__name__ not in QUIET:
                print(f"[{fn.__name__}] {_summary(r)}", flush=True)
            return r
        except NeedsPerson as e:
            print(f"[{fn.__name__}] needs person: {e}", flush=True)
            return _err(e, needs_person=True)
        except Conflict as e:
            return _err(e, conflict=True)
        except Exception as e:  # noqa: BLE001 - show anything else, keep the app running
            traceback.print_exc()
            print(f"[{fn.__name__}] FAILED: {type(e).__name__}: {e}", flush=True)
            return _err(e if type(e) is RuntimeError and str(e) else f"{type(e).__name__}: {e}")   # RuntimeError: our own text
    return wrapper


class Api:
    """Everything the panel page can call (window.pywebview.api.<name>)."""

    def __init__(self):
        self._qp = QPanel()
        self._files = Files()
        self._subs = SubUsers(self._qp)
        self._role = ""
        self._tracker = Tracker()
        self._saved_lock = threading.Lock()
        self._map_asked = 0.0                        # when the live map mod was last told that someone is looking
        self._maps = mapfiles.MapFiles(self._files, UI.parent / "map-data")
        self._budget = budget.Budget(self._files)
        self._music = music.Music(self._files)
        self._filling = False                        # working out when each mod was added
        self._draft, self._crashed = None, False     # the page's unsaved work, in memory only

    # ------------------------------------------------------------------ session
    @action
    def connect(self):
        """Read the qPanel dashboard once: who you are and what you may do."""
        d = self._qp.read_dashboard()
        if d.get("sftp_user") and d.get("sftp_password"):
            self._files.set_login(d["sftp_user"], d["sftp_password"])
            self._role = "modder"
        else:
            self._role = "admin"
        info = self._qp.public_dash()
        print(f"[connect] role={self._role} {info}", flush=True)   # no secrets in public_dash
        return _ok(role=self._role, version=__version__, **info)

    @action
    def show_qpanel(self):
        self._qp.show()
        return _ok()

    @action
    def hide_qpanel(self):
        self._qp.hide()
        return _ok()

    @action
    def logout(self):
        who = self._qp.dash.get("user", "")
        if who:
            self._record("logout")
        self._files.set_login("", "")
        self._role = ""
        self._draft, self._crashed = None, False
        self._qp.logout()
        return _ok(message=f"{who or 'You'} logged out.")

    def _record(self, what: str, **details):
        entry = {"t": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
                 "user": self._qp.dash.get("user", ""), "action": what, **details}
        _local_log(entry)
        if self._role == "modder":
            try:
                self._files.log(what, **details)
            except Exception:  # noqa: BLE001 - the local copy is enough if SFTP hiccups
                traceback.print_exc()

    # ------------------------------------------------------------------ status
    @action
    def quick_status(self):
        """Public A2S query: no login, safe to repeat."""
        return _ok(**net.a2s_info())

    @action
    def qpanel_status(self):
        return _ok(**self._qp.status())

    @action
    def host_stats(self):
        """Specs and live load of the machine the server runs on (public Qonzer files)."""
        from .qpanel import host_stats
        return _ok(**host_stats((getattr(self._qp, "specs", {}) or {}).get("host", "")))

    @action
    def server_command(self, what, saved=False):
        """saved: the world was saved for this (save_world with then), so both go into one audit entry."""
        try:
            self._qp.command(what)
        except Exception:
            if saved:
                self._record("world-save")          # the save did happen, only the command failed
            raise
        self._record(what, **({"saved": True} if saved else {}))
        return _ok(message=f"{what.capitalize()} sent to qPanel.")

    @action
    def save_world(self, then=""):
        """Ask the save fix mod (1.0.3+) to save the world now, and wait until the server says it finished.
        then: the restart or stop that follows. It records the save in its own audit entry."""
        end = time.time() + SAVE_WAIT
        def ask(command):
            try:
                return self._rcon(command)
            except NeedsPerson:
                raise
            except RuntimeError:
                return None
        def problem(text):
            """Why this answer isn't a save report. Quotes the server, so a surprise can be understood."""
            if text is None:
                return _err("The server stopped answering over RCON, so the save couldn't be confirmed.")
            if not text.strip():
                return _err("The server gave no answer to the save command, so the save couldn't be confirmed.")
            why = re.search(r"World save unavailable: (.+)", text)
            if why:
                return _err(f"The server can't save right now: {why[1].strip()}.")
            if "missing permission" in text.lower():
                return _err("The server doesn't let RCON use the save command (missing permission).")
            said = " ".join(text.split())[:200]
            return _err(f"The server didn't accept the save command. It answered: \u201c{said}\u201d. "
                        "Saving on request needs Everdead Persistence Fix 1.0.3 or newer.")

        # The number of the last save, so an older finished one is never taken for the new one
        text = ask("#cocsave status")
        if text is not None and not text.strip():
            text = ask("#cocsave status")
        m = SAVE_REPLY.search(text or "")
        if not m:
            return problem(text)
        want = int(m[1]) + (m[2] != "running")
        text = ask("#cocsave")
        while True:
            m = SAVE_REPLY.search(text or "")
            if not m and (text is None or text.strip()):
                return problem(text)
            # An empty answer can happen while the server is busy saving: just ask again
            if m:
                number, state = int(m[1]), m[2]
                if number < want - 1 or (state == "none" and want > 1):
                    return _err("The server restarted before the save finished.")
                if number >= want and state == "finished":
                    if not then:
                        self._record("world-save")
                    return _ok(message="World saved.")
                if number >= want and state == "failed":
                    return _err("The server reported that the save failed.")
            if time.time() > end:
                return _err(f"The save didn't finish within {SAVE_WAIT} seconds.") if m else problem(text)
            time.sleep(1)
            text = ask("#cocsave status")

    @action
    def activity_qpanel(self):
        """qPanel's own start/stop/restart log: slow (read through the qPanel window), so fetched apart."""
        return _ok(rows=[dict(r, origin="qPanel") for r in self._qp.activity()])

    @action
    def activity(self, include_qpanel=True, fresh=False):
        rows = [dict(r, origin="qPanel") for r in self._qp.activity()] if include_qpanel else []
        if self._role == "modder":
            hist = _join_world_saves(_link_old_saves([
                e for e in self._files.history(bool(fresh)) if e.get("action") not in MAP_ACTIONS][:300]))
            for e in hist:
                rows.append({"time": e.get("t", ""), "action": e.get("action", ""),
                             "user": e.get("user", ""), "source": _describe(e), "origin": "panel",
                             "changes": e.get("changes") or [], "backup": e.get("backup") or "",
                             "backup_last": e.get("backup_last") or "",
                             "file": e.get("file") or (settings.SERVER_CONFIG if e.get("backup") else ""),
                             "fields": {k: v for k, v in e.items() if k not in _NOT_FIELDS}})
        return _ok(rows=rows)

    # ------------------------------------------------------------------ RCON
    def _rcon(self, command: str) -> str:
        d = self._qp.dash
        if not d.get("rcon_password"):
            d = self._qp.read_dashboard()
        try:
            return net.rcon(d["rcon_password"], command, d.get("rcon_port"))
        except RuntimeError as e:
            if "refused" not in str(e):
                raise
            d = self._qp.read_dashboard()          # password was rotated: fetch the new one
            return net.rcon(d["rcon_password"], command, d.get("rcon_port"))

    @action
    def players(self):
        text = self._rcon("#players")
        sat = {}
        if self._role == "modder":
            sat = {name.lower(): ident for ident, name in self._files.sat_players().items()}
        rows = []
        for ln in text.splitlines():
            parts = [p.strip() for p in ln.split(";")]
            if len(parts) >= 3 and parts[0].isdigit():      # "<Player#> ; <Player UID> ; <Name>"
                ident = parts[1] if UUID.fullmatch(parts[1]) else sat.get(";".join(parts[2:]).lower(), "")
                rows.append({"id": parts[0], "name": ";".join(parts[2:]), "identity": ident})
                continue
            m = re.match(r"^\s*(\d+)\s*[;:|,\s]\s*(.+?)\s*$", ln)
            if not m:
                continue
            rest = m.group(2)
            ident = UUID.search(rest)
            name = UUID.sub("", rest).strip(" ;:|,-\t")
            ident = ident.group(0) if ident else sat.get(name.lower(), "")
            rows.append({"id": m.group(1), "name": name, "identity": ident})
        if len(rows) != getattr(self, "_last_n", -1):
            self._last_n = len(rows)
            print(f"[players] {len(rows)} online, {sum(1 for r in rows if r['identity'])} with Identity ID", flush=True)
        rows = self._tracker.update(rows)
        notes = self._notes()
        for r in rows:
            r["note"] = notes.get(r["identity"], "") if r["identity"] else ""
        return _ok(raw=text, rows=rows)

    @action
    def kick(self, player_id, name=""):
        player_id = str(int(player_id))
        out = self._rcon(f"#kick {player_id}")
        self._record("kick", player=name or player_id)
        return _ok(message=out or "Kick sent.")

    @action
    def ban(self, player_id, seconds, reason, name=""):
        player_id = str(int(player_id))
        seconds = int(seconds)
        reason = re.sub(r"[\r\n]", " ", str(reason))[:120]
        out = self._rcon(f"#ban create {player_id} {seconds} {reason}".strip())
        self._record("ban", player=name or player_id, seconds=seconds, reason=reason)
        return _ok(message=out or "Ban sent.")

    @action
    def bans(self):
        """Server bans via RCON '#ban list <page>' (lines 'BanID ; Player UID ; Duration')."""
        rows, raw = [], []
        for page in range(1, 11):
            text = self._rcon(f"#ban list {page}")
            raw.append(text)
            found = 0
            for ln in text.splitlines():
                # This server: "- <identityId> | <name>" (the wiki's "BanID ; UID ; Duration" as fallback)
                m = re.match(r"^\s*-\s*(\S+)\s*\|\s*(.*?)\s*$", ln)
                if m and m.group(1).lower() != "identity":
                    rows.append({"uid": m.group(1), "name": m.group(2)})
                    found += 1
                    continue
                parts = [p.strip() for p in ln.split(";")]
                if len(parts) >= 3 and parts[0].isdigit():
                    rows.append({"uid": parts[1], "name": "", "duration": parts[2]})
                    found += 1
            pages = re.search(r"Page:\s*(\d+)\s*/\s*(\d+)", text)
            if (pages and int(pages.group(1)) >= int(pages.group(2))) or (not pages and found < 25):
                break
        print(f"[bans] {len(rows)} bans, {sum(len(t.splitlines()) for t in raw)} raw lines", flush=True)
        return _ok(rows=rows, raw="\n".join(raw))

    @action
    def unban(self, uid):
        uid = str(uid).strip()
        if not re.fullmatch(r"[\w-]{3,64}", uid):
            return _err("Unexpected ban ID.")
        out = self._rcon(f"#ban remove {uid}")
        self._record("unban", player=uid)
        return _ok(message=out.strip() or "Unban sent.")

    @action
    def rcon_command(self, command):
        if self._role != "modder":
            return _err("Only modders can send free RCON commands.")
        out = self._rcon(command)
        self._record("rcon", command=command)
        return _ok(output=out)

    # ------------------------------------------------------------------ live map (server mod "Piloto's Live Admin Map")
    @action
    def map_files(self):
        """Are the map's pictures on this PC? If not, fetch them from the server; the page asks again until they are."""
        if self._role != "modder":
            return _err("Only modders can open the live map.")
        return _ok(**self._maps.state())

    @action
    def live_map(self):
        """The server's newest positions. The mod runs for 45 s after each '#cocmap' and rewrites one small file a second."""
        if self._role != "modder":
            return _err("Only modders can open the live map.")
        if time.time() - self._map_asked > 15:
            try:
                text = self._rcon("#cocmap")
            except NeedsPerson:
                raise
            except RuntimeError:
                return _ok(state="down")
            if "Live map on" not in text:
                return _ok(state="nomod" if text.strip() else "wait")
            self._map_asked = time.time()
        for _ in range(3):                               # caught in the middle of a write: read it again
            try:
                text = self._files.run(self._files._read_bytes(LIVE_MAP), 15).decode("utf-8", "replace")
            except (asyncssh.SFTPError, OSError, FileChanged):   # not there yet, or the mod is just rewriting it
                text = ""
            if live_map_whole(text):
                return _ok(state="on", text=text)
            time.sleep(0.12)
        return _ok(state="wait")

    @action
    def live_act(self, what, target, x=0, z=0):
        """Teleport or heal a player, repair or delete a vehicle, through the live map mod.
        Deliberately not in the audit log."""
        if self._role != "modder":
            return _err("Only modders can do this from the map.")
        if what not in ("tp", "heal", "fix", "del"):
            return _err("Unknown map action.")
        command = f"#cocmap {what} {int(target)}" + (f" {float(x):.1f} {float(z):.1f}" if what == "tp" else "")
        said = " ".join(self._rcon(command).split())
        if what == "heal" and "Use: #cocmap" in said:
            return _err("The server's map mod is too old to heal players. Update Piloto's Live Admin Map to 1.0.2 or newer.")
        if not re.search(r"Moved .+ to|Healed |Repaired and refuelled|Vehicle deleted", said):
            return _err(said[:200] or "The server gave no answer, so check on the map whether it worked.")
        return _ok(message=said)

    # ------------------------------------------------------------------ v0.3: live data
    @action
    def dashboard(self):
        """Polled every few seconds: public A2S status + today's peak (no qPanel request)."""
        info = net.a2s_info()
        self._tracker.count(info.get("players") if info else None)
        return _ok(a2s=info, peak=self._tracker.peak_today(), sftp=self._files.health())

    @action
    def qonzer_check_now(self):
        """'Check now' in the Qonzer status: one SFTP round trip now (modders) and a fresh game query."""
        info = net.a2s_info()
        return _ok(sftp=self._files.check_now(), a2s=info)

    @action
    def player_history(self, hours):
        return _ok(points=self._tracker.history(float(hours)))

    @action
    def recent_sessions(self):
        return _ok(rows=self._tracker.recent())

    def _notes(self) -> dict:
        if self._role == "modder":
            if time.time() - getattr(self, "_notes_t", 0) > 60:
                self._notes_cache = self._files.read_json(NOTES, {})
                self._notes_t = time.time()
            return self._notes_cache
        try:
            return json.loads(LOCAL_NOTES.read_text("utf-8"))
        except Exception:  # noqa: BLE001
            return {}

    @action
    def set_player_note(self, identity, text):
        if not UUID.fullmatch(identity or ""):
            return _err("Notes need the player's Identity ID.")
        text = str(text)[:1000]
        if self._role == "modder":
            notes = self._files.read_json(NOTES, {})
            notes[identity] = text
            if not text:
                notes.pop(identity, None)
            self._files.write_json(NOTES, notes)
            self._notes_cache, self._notes_t = notes, time.time()
        else:
            notes = self._notes()
            notes[identity] = text
            LOCAL_NOTES.write_text(json.dumps(notes, ensure_ascii=False), "utf-8")
        return _ok(shared=self._role == "modder")

    @action
    def presence(self, page):
        if self._role != "modder":
            return _ok(rows=[])
        return _ok(rows=self._files.presence(str(page)[:40]))

    def _need_sftp(self):
        if self._role != "modder":
            raise RuntimeError("This needs a Modder account (SFTP access).")

    # ------------------------------------------------------------------ fresh start
    @action
    def fresh_start_info(self):
        """The running scenario and its save points, for the Fresh start dialog."""
        self._need_sftp()
        scenario = (self._files.server_config().get("game") or {}).get("scenarioId", "")
        return _ok(scenario=scenario, **self._files.save_info(scenario))

    @action
    def fresh_start_archive(self):
        """Step 2 of Fresh start, once the server is stopped: move the scenario's saves to panel/save-archive."""
        self._need_sftp()
        if (net.a2s_info() or {}).get("name"):
            raise RuntimeError("The server is still answering. Fresh start only moves the saves once it has stopped.")
        scenario = (self._files.server_config().get("game") or {}).get("scenarioId", "")
        kept = self._files.archive_save(scenario)
        self._record("fresh_start", scenario=scenario, kept=kept)
        n = len(kept)
        return _ok(kept=kept, message=f"Saves moved to panel/save-archive ({n} folder{'s' if n != 1 else ''})."
                   if n else "There were no saves for this scenario.")

    # ------------------------------------------------------------------ Everdead save checks (mod-specific)
    def _features(self) -> dict:
        try:
            return self._files.read_json(FEATURES, {}) or {}
        except Exception:  # noqa: BLE001 - missing or unreadable: fall back to automatic
            return {}

    @action
    def features(self):
        self._need_sftp()
        return _ok(**self._features())

    @action
    def set_feature(self, key, on):
        self._need_sftp()
        if key not in FEATURE_KEYS:
            raise ValueError(key)
        f = self._features()
        if on is None or on == "auto":
            f.pop(key, None)
            word = "set to automatic"
        else:
            f[key] = bool(on)
            word = "turned on" if on else "turned off"
        self._files.write_json(FEATURES, f)
        self._record("feature", key=key, on="auto" if key not in f else f[key])
        return _ok(message=f"{FEATURE_KEYS[key]} {word} for the whole team.", **f)

    @action
    def save_health(self, fresh=False):
        """Is the Everdead save fix doing its job? Checks the mod list, Workshop versions, the newest save and the console."""
        self._need_sftp()
        game = self._files.server_config().get("game") or {}
        scenario = game.get("scenarioId", "")
        mods = [m for m in game.get("mods") or [] if isinstance(m, dict)]
        ids = [str(m.get("modId", "")).upper() for m in mods]
        is_everdead = scenario_guid(scenario) == EVERDEAD_SCENARIO
        enabled = self._features().get("everdead_saves")
        auto = enabled is None
        if auto:
            enabled = is_everdead or FIX_MOD in ids
        if not enabled:
            return _ok(enabled=False, auto=auto, scenario=scenario)

        checks = []
        def add(k, name, st, tip):
            checks.append({"k": k, "name": name, "st": st, "tip": tip})

        if not is_everdead:
            add("warn", "Scenario", "Not Everdead",
                "The server isn't running Project Outbreak Everdead, so the save fix does nothing right now. "
                "Turn these checks off in Panelito features if you no longer use it.")
        if FIX_MOD not in ids:
            add("bad", "Save fix mod", "Not in mod list",
                f"Everdead Persistence Fix ({FIX_MOD}) isn't in the server's mod list. Without it Everdead only "
                "saves the time of day and the weather: captured bases and built structures are lost on every restart.")
        elif EVERDEAD in ids and ids.index(FIX_MOD) < ids.index(EVERDEAD):
            add("warn", "Save fix mod", "Before Everdead",
                "The fix is listed before Everdead. The game sorts mods by their dependencies, so this usually "
                "still works, but keeping the fix after Everdead in the list is the tested setup.")
        else:
            add("ok", "Save fix mod", "In mod list", "Everdead Persistence Fix is loaded, after Everdead.")

        info = workshop.many([EVERDEAD, FIX_MOD, INFECTION], bool(fresh))
        for mid, label in ((EVERDEAD, "Everdead"), (FIX_MOD, "Save fix"), (INFECTION, "Infection mod")):
            pinned = next((str(m.get("version") or "") for m in mods if str(m.get("modId", "")).upper() == mid), "")
            have = pinned or (info.get(mid) or {}).get("version", "")
            if not have:
                add("warn", f"{label} version", "Unknown",
                    "The Workshop didn't answer, so Panelito couldn't check whether this mod changed since the fix was tested.")
            elif have == TESTED[mid] or have in TESTED_TOO.get(mid, ()):
                add("ok", f"{label} version", have, f"The save fix was tested with this version ({have}).")
            elif mid == FIX_MOD and have in ("1.0.0", "1.0.1", "1.0.2", "1.0.3", "1.0.4"):
                add("ok", f"{label} version", have,
                    ("Saving works with this version. " + ("1.0.5 also stops players crashing near vehicles with outside seats, and adds #cocsaves and #cocload to go back to an older save."
                                                          if have in ("1.0.3", "1.0.4") else "Save, then restart needs 1.0.3 or newer."))
                    + (" The server uses this pinned version." if pinned else ""))
            else:
                add("warn", f"{label} version", f"{have} (tested {TESTED[mid]})",
                    f"This mod changed since the save fix was tested with {TESTED[mid]}. It probably still works: "
                    "the Save size check below shows it. If saves shrink to under 5 KB or the console shows save "
                    "errors, the fix needs updating." + (" The server uses this pinned version." if pinned else ""))
        gv = (net.a2s_info() or {}).get("version", "")
        if gv:
            same = gv == TESTED_GAME
            add("ok" if same else "warn", "Game version", gv if same else f"{gv} (tested {TESTED_GAME})",
                "Same game version the fix was tested with." if same else
                "Arma Reforger updated since the fix was tested. Game updates can change the save system. "
                "Watch the Save size check after the next restart.")

        save = self._files.save_info(scenario)
        nb = save.get("newest_bytes", 0)
        if not save.get("points"):
            add("warn", "Save size", "No saves yet",
                "The server hasn't saved this scenario yet. The first save happens about 10 minutes after start.")
        elif nb < SMALL_SAVE:
            add("bad", "Save size", f"{nb / 1024:.1f} KB",
                f"The newest save is only {nb / 1024:.1f} KB. That's what Everdead saves without the fix "
                "(time and weather only). With the fix working a save is around 70 KB or more. The fix isn't taking effect.")
        else:
            add("ok", "Save size", f"{nb / 1024:.0f} KB",
                f"The newest save is {nb / 1024:.0f} KB, so it holds the world: bases, structures and vehicles.")

        log = self._files.persistence_log()
        if log.get("errors"):
            add("bad", "Console", f"{len(log['errors'])} save error{'s' if len(log['errors']) != 1 else ''}",
                "The server console reports save errors:\n" + "\n".join(log["errors"][-3:]))
        elif log.get("file"):
            add("ok", "Console", "No save errors",
                "No [PERSISTENCE] errors in the current console log." +
                (" The last restart restored the saved session." if log.get("restored") else ""))

        worst = "bad" if any(c["k"] == "bad" for c in checks) else "warn" if any(c["k"] == "warn" for c in checks) else "ok"
        return _ok(enabled=True, auto=auto, scenario=scenario, status=worst, checks=checks,
                   points=save.get("points", 0), newest=save.get("newest", ""), newest_bytes=nb,
                   interval=_get({"game": game}, "game.gameProperties.persistence.autoSaveInterval"))

    # ------------------------------------------------------------------ v0.3: mods
    @action
    def mods_state(self, fresh=False):
        self._need_sftp()
        game = self._files.server_config().get("game") or {}
        on = [dict(m, on=True) for m in game.get("mods") or [] if isinstance(m, dict)]
        live_ids = {m.get("modId") for m in on}
        off = [dict(m, on=False) for m in self._files.read_json(MODS_OFF, []) if m.get("modId") not in live_ids]
        mods = on + off
        info = workshop.many([m["modId"] for m in mods if m.get("modId")], bool(fresh))
        return _ok(mods=mods, info=info, scenario=game.get("scenarioId", ""),
                   presets=self._files.read_json(PRESETS, []), added=self._added([m.get("modId") for m in mods]))

    # ------------------------------------------------------------------ script budget
    @action
    def script_budget(self, mods, fresh=False):
        self._need_sftp()
        clean = _budget_mods(mods)
        return _ok(**self._budget.state(clean, bool(fresh)), tests=self._budget.tests(bool(fresh)))

    @action
    def script_tests(self):
        """Only the team's test results, for the marker on the tab."""
        self._need_sftp()
        return _ok(tests=self._budget.tests())

    @action
    def script_test(self, mods, expect=0, margin=400, quick=False, get=False, share=True):
        """Start this list on this PC (never on the server) to see if it fits. The page then asks script_budget."""
        self._need_sftp()
        self._budget.run_test(_budget_mods(mods), int(expect), int(margin), bool(quick), bool(get), bool(share))
        return _ok()

    @action
    def script_need(self, mods):
        """What testing this list would download to this PC first."""
        n = self._budget.need(_budget_mods(mods), fresh=True)
        return _ok(mods=n["mods"], size=n["size"], latest=n["latest"])

    @action
    def script_get(self, mods):
        """Download mods to this PC only to count their scripts. The server and its mod list stay as they are."""
        self._need_sftp()
        self._budget.download(_budget_mods(mods))
        return _ok()

    @action
    def script_clear(self):
        self._budget.clear()
        return _ok()

    @action
    def script_test_stop(self):
        self._budget.test.stop()
        return _ok()

    @action
    def get_test_tool(self):
        """Steam's own install window for the free Arma Reforger Server tool; the person confirms it there."""
        os.startfile("steam://install/1874900")
        return _ok()

    @action
    def script_crash(self):
        self._need_sftp()
        return _ok(**self._files.last_start())

    # when each mod joined the list: {"filled": bool, "mods": {modId: {"at", "by"} or {"before"}}}
    def _added(self, ids) -> dict:
        try:
            doc = self._files.read_json_strict(MODS_ADDED) or {}
            known = doc.get("mods") or {}
            if not doc.get("filled"):
                if not self._filling:              # first time: work the dates out from the config backups
                    self._filling = True
                    threading.Thread(target=self._fill_added, args=(list(ids),), daemon=True).start()
                return known
            new = [i for i in ids if i and i not in known]
            if new:                                # added outside Panelito: the date we first saw it
                now = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
                known.update({i: {"at": now, "by": ""} for i in new})
                self._files.write_json(MODS_ADDED, {**doc, "mods": known})
            return known
        except Exception:  # noqa: BLE001 - dates are a nicety, never block the mod list
            traceback.print_exc()
            return {}

    def _fill_added(self, ids):
        try:
            seen, oldest = self._files.mods_first_seen()
            oldest = oldest or datetime.datetime.now().astimezone().isoformat(timespec="seconds")
            found = {i: seen.get(i) or {"before": oldest} for i in ids if i}
            doc = self._files.read_json_strict(MODS_ADDED) or {}
            self._files.write_json(MODS_ADDED, {"filled": True, "mods": {**found, **(doc.get("mods") or {})}})
        except Exception:  # noqa: BLE001 - tried again on the next refresh
            traceback.print_exc()
            time.sleep(60)
        finally:
            self._filling = False

    def _stamp_added(self, old_ids: set, ids: set):
        """After applying: date the new mods, forget the removed ones."""
        try:
            doc = self._files.read_json_strict(MODS_ADDED) or {}
            now = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
            known = {i: v for i, v in (doc.get("mods") or {}).items() if i in ids}
            known.update({i: {"at": now, "by": self._files.user} for i in ids - old_ids})
            self._files.write_json(MODS_ADDED, {**doc, "mods": known})
        except Exception:  # noqa: BLE001 - the mods themselves are saved
            traceback.print_exc()

    # ------------------------------------------------------------------ favorites and lists
    # One file per person (panel/saved/<user>.json), so two people saving at once never overwrite each other.
    @action
    def saved_lists(self):
        self._need_sftp()
        people = [_saved_doc(d, n[:-5]) for n, d in self._files.read_json_dir(SAVED).items() if isinstance(d, dict)]
        return _ok(me=self._files.user, people=people)

    @action
    def saved_edit(self, op, args):
        """Change my own favorites and lists. list '' = Favorites."""
        self._need_sftp()
        user, now = self._files.user, datetime.datetime.now().astimezone().isoformat(timespec="seconds")
        path = f"{SAVED}/{user.lower()}.json"
        name = " ".join(str(args.get("name") or "").split())[:60]
        with self._saved_lock:                       # quick clicks arrive at the same time
            doc = _saved_doc(self._files.read_json_strict(path) or {}, user)
            doc["user"] = user
            lst = next((x for x in doc["lists"] if x["id"] == args.get("list")), None)
            if op in ("new", "rename"):
                if not name:
                    return _err("Give the list a name.")
                if any(x["name"].lower() == name.lower() and x is not lst for x in doc["lists"]):
                    return _err(f"You already have a list called {name}.")
            if op == "new":
                if len(doc["lists"]) >= 50:
                    return _err("That's 50 lists already. Delete one first.")
                lst = {"id": secrets.token_hex(4), "name": name, "at": now, "mods": _saved_mods(args.get("mods"), now)}
                doc["lists"].append(lst)
            elif args.get("list") and not lst:
                return _err("That list isn't there any more.")
            elif op in ("put", "drop"):
                box = lst["mods"] if lst else doc["favs"]
                if op == "put":
                    have = {m["id"] for m in box}
                    box += [m for m in _saved_mods(args.get("mods"), now) if m["id"] not in have]
                    if len(box) > 500:
                        return _err("A list holds at most 500 mods.")
                else:
                    gone = set(args.get("ids") or [])
                    box[:] = [m for m in box if m["id"] not in gone]
            elif op == "rename" and lst:
                lst["name"] = name
            elif op == "delete" and lst:
                doc["lists"].remove(lst)
            else:
                raise ValueError(op)
            self._files.write_json(path, doc)
        return _ok(mine=doc, list=lst["id"] if lst else "")

    @action
    def workshop_many(self, ids):
        """Workshop details for a whole list, to add it with everything it needs."""
        return _ok(info=workshop.many([str(i) for i in ids][:500]))

    @action
    def workshop_search(self, q="", page=1, sort="popularity"):
        return _ok(**workshop.search(str(q)[:80], int(page), str(sort)))

    @action
    def workshop_mod(self, mod_id):
        return _ok(mod=workshop.details(mod_id))

    @action
    def apply_mods(self, mods, scenario="", note=""):
        """mods: [{modId, name, version ('' = latest), on}] in load order."""
        self._need_sftp()
        clean = []
        for m in mods:
            mid = re.sub(r"[^0-9A-Fa-f]", "", str(m.get("modId", ""))).upper()
            if len(mid) != 16:
                return _err(f"Bad mod ID: {m.get('modId')}")
            clean.append({"modId": mid, "name": str(m.get("name", ""))[:120],
                          "version": str(m.get("version") or "")[:30], "on": bool(m.get("on", True))})

        before = {}

        def change(cfg):
            game = cfg.setdefault("game", {})
            old = {x.get("modId"): x for x in game.get("mods") or [] if isinstance(x, dict)}
            before.update(ids=list(old), on=[dict(x) for x in old.values()], scenario=game.get("scenarioId", ""))
            new = []
            for m in clean:
                if not m["on"]:
                    continue
                e = dict(old.get(m["modId"], {}))
                e["modId"], e["name"] = m["modId"], m["name"] or e.get("name", "")
                if m["version"]:
                    e["version"] = m["version"]
                else:
                    e.pop("version", None)
                new.append(e)
            game["mods"] = new
            if scenario:
                game["scenarioId"] = str(scenario)
        old_off = self._files.read_json(MODS_OFF, [])
        info = {}
        self._files.edit_server_config(change, note or "mods changed in the panel", info)
        self._files.write_json(MODS_OFF, [{k: m[k] for k in ("modId", "name", "version")} for m in clean if not m["on"]])
        on = sum(1 for m in clean if m["on"])
        changes = _mod_changes(before.get("on", []), old_off, clean)
        if scenario and str(scenario) != before.get("scenario"):
            changes.insert(0, {"k": "Scenario", "from": before.get("scenario") or "(none)", "to": str(scenario)})
        self._stamp_added(set(before.get("ids", ())) | {m.get("modId") for m in old_off}, {m["modId"] for m in clean})
        self._record("mods", on=on, off=len(clean) - on, note=note, changes=changes, backup=info.get("backup", ""))
        return _ok(message=f"Saved: {on} mods on. They load at the next restart.")

    @action
    def save_presets(self, presets):
        self._need_sftp()
        old = {p.get("name", ""): p for p in self._files.read_json(PRESETS, []) if isinstance(p, dict)}
        self._files.write_json(PRESETS, presets[:50])
        new = {p.get("name", ""): p for p in presets[:50] if isinstance(p, dict)}
        changes = [{"k": f"Preset {n}", "from": "", "to": "(deleted)"} for n in old if n not in new]
        changes += [{"k": f"Preset {n}", "from": "", "to": f"(new, {len(p.get('mods') or [])} mods)"} for n, p in new.items() if n not in old]
        changes += [{"k": f"Preset {n}", "from": "", "to": "(updated)"} for n, p in new.items() if n in old and old[n] != p]
        self._record("presets", count=len(presets), changes=changes)
        return _ok()

    # ------------------------------------------------------------------ v0.3: server config form
    @action
    def config_form(self):
        self._need_sftp()
        cfg = self._files.server_config()
        reg = self._files.registry()
        names = {r.get("identity"): r.get("name") for r in reg.values() if r.get("identity")}
        vals = {p: _get(cfg, p) for p in CFG_FIELDS}
        # navmesh: the docs use a list (empty = no streaming for any navmesh); the form shows a switch
        if vals["game.modsRequiredByDefault"] is None:
            vals["game.modsRequiredByDefault"] = True   # game default
        vals["operating.disableNavmeshStreaming"] = isinstance(vals["operating.disableNavmeshStreaming"], list)
        admins = [{"id": i, "name": names.get(i) or self._tracker.name_of(i)} for i in vals["game.admins"] or []]
        return _ok(values=vals, admins=admins,
                   ports={"game": cfg.get("bindPort") or cfg.get("publicPort"), "a2s": (cfg.get("a2s") or {}).get("port"),
                          "rcon": (cfg.get("rcon") or {}).get("port")},
                   has_password_admin=bool(_get(cfg, "game.passwordAdmin")), has_rcon=bool(_get(cfg, "rcon.password")))

    @action
    def config_save(self, changes, note=""):
        self._need_sftp()
        clean = {}
        for k, v in dict(changes).items():
            kind = CFG_FIELDS.get(k)
            if not kind:
                return _err(f"Can't change {k} here.")
            if kind == "navmesh":
                clean[k] = bool(v)
                continue
            if kind is int and v in ("", None):
                clean[k] = None            # empty box: take the setting out, the game default applies
                continue
            v = kind(v) if kind is not list else list(v)
            if k in CFG_RANGES:
                lo, hi = CFG_RANGES[k]
                if not lo <= v <= hi:
                    return _err(f"{k.split('.')[-1]} must be {lo} to {hi}.")
            if k == "game.gameProperties.serverMinGrassDistance" and 0 < v < 50:
                v = 50                     # the game accepts 0 (off) or 50..150
            if k == "game.admins":
                if any(not UUID.fullmatch(str(i)) for i in v):
                    return _err("Every admin must be an Identity ID.")
                if len(v) > 20:
                    return _err("The admins list holds at most 20 IDs.")
            clean[k] = v

        def change(cfg):
            for k, v in clean.items():
                if k == "operating.disableNavmeshStreaming":
                    cur = _get(cfg, k)
                    _set(cfg, k, (cur if isinstance(cur, list) else []) if v else None)
                else:
                    _set(cfg, k, v)
        info = {}
        self._files.edit_server_config(change, note or "config: " + ", ".join(clean), info)
        self._record("config", note=note, changes=info.get("changes", []), backup=info.get("backup", ""))
        return _ok(message="Saved. Applies at the next restart.")

    @action
    def config_reveal(self, which):
        self._need_sftp()
        cfg = self._files.server_config()
        return _ok(value=_get(cfg, "rcon.password" if which == "rcon" else "game.passwordAdmin") or "")

    @action
    def config_new_password(self, which):
        self._owner()
        key = "rcon.password" if which == "rcon" else "game.passwordAdmin"

        def change(cfg):
            _set(cfg, key, secrets.token_urlsafe(18))
        acc = {}
        self._cfg_edit(change, f"new {which} password", acc)
        if which == "rcon":
            self._qp.dash["rcon_password"] = ""
        self._record("new-password", which=which, **acc)
        return _ok(message="New password written. It applies at the next restart.")

    # ------------------------------------------------------------------ files (modders)
    @action
    def list_dir(self, path):
        return _ok(path=path, rows=self._files.listdir(path))

    @action
    def open_file(self, path, take_over=False):
        return _ok(**self._files.open(path, take_over))

    @action
    def renew_lock(self, path):
        return _ok(held=self._files.renew(path))

    @action
    def close_file(self, path):
        self._files.release(path)
        return _ok()

    @action
    def save_file(self, path, text, fp, note=""):
        try:
            new_fp = self._files.save(path, text, fp, note)
        except ValueError as e:
            return _err(f"Not valid JSON, nothing saved: {e}")
        return _ok(fp=new_fp)

    @action
    def file_new(self, folder, name, kind="file"):
        self._need_sftp()
        name = str(name).strip()
        if not name or "/" in name or "\\" in name or name in (".", ".."):
            return _err("Give it a name without / or \\.")
        path = f"{folder.rstrip('/')}/{name}"
        (self._files.new_folder if kind == "folder" else self._files.new_file)(path)
        return _ok(path=path)

    @action
    def file_rename(self, path, name):
        self._need_sftp()
        name = str(name).strip()
        if not name or "/" in name or "\\" in name or name in (".", ".."):
            return _err("Give it a name without / or \\.")
        dst = f"{path.rsplit('/', 1)[0]}/{name}"
        self._files.rename(path, dst)
        return _ok(path=dst)

    @action
    def file_delete(self, path):
        self._need_sftp()
        kept = self._files.delete(path)
        return _ok(kept=kept)

    @action
    def file_upload(self, folder):
        """Opens a Windows file picker; the chosen files are copied into `folder` (overwrites keep a backup)."""
        self._need_sftp()
        picked = self._win.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=True) or []
        done = []
        for p in picked:
            p = pathlib.Path(p)
            if p.stat().st_size > 200_000_000:
                return _err(f"{p.name} is over 200 MB.")
            done.append(self._files.upload(folder, p.name, p.read_bytes()))
        return _ok(paths=done)

    # ------------------------------------------------------------------ music for the radio mod
    @action
    def music_list(self):
        self._need_sftp()
        mods = (self._files.server_config().get("game") or {}).get("mods") or []
        return _ok(mod=any(str(m.get("modId", "")).upper() == music.MOD for m in mods), **self._music.overview())

    @action
    def music_radios(self):
        self._need_sftp()
        return _ok(**self._music.radios())

    @action
    def music_radio_do(self, kind, target, what, value, text=""):
        """Changes a radio, a player's limits or a setting in the running game, through the radio mod."""
        self._need_sftp()
        self._music.radio_do(str(kind), target, what, value, text)
        return _ok()

    @action
    def music_new(self, name):
        self._need_sftp()
        return _ok(name=self._music.new_channel(name))

    @action
    def music_rename(self, channel, song, name):
        self._need_sftp()
        return _ok(name=self._music.rename(str(channel), str(song or ""), name))

    @action
    def music_delete(self, channel, song=""):
        self._need_sftp()
        self._music.delete(str(channel), str(song or ""))
        return _ok()

    @action
    def music_order(self, channel, songs):
        self._need_sftp()
        self._music.set_order(str(channel), [str(s) for s in songs])
        return _ok()

    @action
    def music_off(self, channel, songs, off):
        """Switches songs off (the radio can't play them) or on again."""
        self._need_sftp()
        self._music.set_off(str(channel), [str(s) for s in songs], bool(off))
        return _ok()

    @action
    def music_shuffle(self, channel, on):
        self._need_sftp()
        self._music.set_shuffle(str(channel), bool(on))
        return _ok()

    @action
    def music_stations(self):
        """Which live stations are on, and whose Panelito feeds them."""
        self._need_sftp()
        return _ok(**self._music.station_state())

    @action
    def music_station_find(self, text):
        return _ok(rows=music.station.search(text))

    @action
    def music_station_add(self, rows):
        self._need_sftp()
        return _ok(**self._music.station_add(rows))

    @action
    def music_station_restore(self, rows):
        self._need_sftp()
        self._music.station_restore(rows)
        return _ok()

    @action
    def music_station_rename(self, key, name):
        self._need_sftp()
        return _ok(name=self._music.station_rename(str(key), name))

    @action
    def music_station_delete(self, keys):
        self._need_sftp()
        return _ok(rows=self._music.station_delete([str(k) for k in keys]))

    @action
    def music_station_send(self, on):
        """Live stations are sent from this PC, or only from those of others."""
        self._music.station_send(bool(on))
        return _ok()

    @action
    def music_plays(self, days):
        self._need_sftp()
        return _ok(**self._music.plays(days))

    @action
    def music_move(self, channel, songs, to):
        self._need_sftp()
        return _ok(**self._music.move(str(channel), [str(s) for s in songs], str(to)))

    @action
    def music_listen(self, channel, song, second):
        self._need_sftp()
        return _ok(**self._music.listen(str(channel), str(song), second))

    @action
    def music_room(self, minutes):
        """Is there memory to convert a song this long? The browser part holds all of it at once."""
        need, free = music.memory(float(minutes)), music.free_memory()
        return _ok(fits=need < free, need=need, free=free)

    @action
    def music_begin(self, channel, title, channels, rate):
        """The page converts a song and sends it with music_piece; music_finish starts the upload."""
        self._need_sftp()
        return _ok(id=self._music.begin(str(channel), title, channels, rate))

    @action
    def music_piece(self, number, data):
        self._music.piece(number, data)
        return _ok()

    @action
    def music_finish(self, number):
        self._music.finish(number)
        return _ok()

    @action
    def music_cancel(self, number):
        return _ok(stopped=self._music.cancel(number))

    @action
    def music_jobs(self):
        return _ok(rows=self._music.jobs())

    @action
    def music_forget(self):
        self._music.forget()
        return _ok()

    @action
    def open_workshop(self, mod_id):
        """Opens the mod's Workshop page in the normal web browser (only Workshop links)."""
        import webbrowser
        mid = re.sub(r"[^0-9A-Fa-f]", "", str(mod_id)).upper()
        if len(mid) != 16:
            return _err("Bad mod ID.")
        webbrowser.open(f"https://reforger.armaplatform.com/workshop/{mid}")
        return _ok()

    @action
    def win(self, what, where=None):
        """Custom title bar: grab (move/resize), min, max, close, state."""
        from . import winframe
        if what == "grab":
            return _ok(done=winframe.grab(self._win, str(where)))
        if what == "state":
            return _ok(max=winframe.is_max(self._win), frameless=True)
        if what in ("min", "max", "close"):
            return _ok(max=winframe.control(self._win, what))
        return _err("Unknown window action.")

    @action
    def open_link(self, url):
        """Opens a web link from a mod description in the normal web browser."""
        import webbrowser
        url = str(url)
        if not re.match(r"^https?://[^\s]+$", url):
            return _err("Only web links can be opened.")
        webbrowser.open(url)
        return _ok()

    @action
    def ui_prefs(self, key=None, value=None):
        """Theme and layout choices, kept in the panel's local folder so they survive restarts."""
        f = settings.LOCAL_DIR / "ui.json"
        try:
            prefs = json.loads(f.read_text("utf-8")) if f.exists() else {}
        except Exception:  # noqa: BLE001 - a broken prefs file just resets the look
            prefs = {}
        if key in ("theme", "density", "tod") and isinstance(value, str) and re.fullmatch(r"[a-z]{2,12}", value):
            prefs[key] = value
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(json.dumps(prefs), "utf-8")
        return _ok(prefs=prefs)

    # ------------------------------------------------------------------ unsaved work (see recover.py)
    @action
    def keep_draft(self, draft):
        """The page hands over its unsaved work whenever it changes, so a browser crash can't lose it."""
        self._draft, self._crashed = draft, False
        return _ok()

    @action
    def take_draft(self):
        return _ok(crashed=self._crashed, hint=self._guard.hint, draft=self._draft if self._crashed else None)

    @action
    def draft_to_disk(self, draft):
        """Unsaved work that couldn't be put back in the page: keep it in a folder on this PC."""
        return _ok(folder=_write_draft(draft))

    def _browser_lost(self, name):
        if name == "qpanel":
            self._qp.lost()
        else:
            self._crashed = True

    def _browser_gone(self):
        text = "The browser part of Panelito keeps stopping, so Panelito will close now. Start it again to go on."
        if self._guard.hint:
            text += f"\n\n{self._guard.hint}"
        if self._draft:
            try:
                text += f"\n\nYour unsaved changes were kept in:\n{_write_draft(self._draft)}"
            except OSError as e:
                text += f"\n\nYour unsaved changes could not be kept: {e}"
        return text

    @action
    def trash_list(self):
        self._need_sftp()
        return _ok(rows=self._files.trash())

    @action
    def trash_restore(self, name, replace=False):
        self._need_sftp()
        return _ok(**self._files.restore(name, bool(replace)))

    @action
    def file_download(self, path):
        """Asks where to save on this PC, then copies the file there."""
        self._need_sftp()
        name = path.rsplit("/", 1)[-1]
        dest = self._win.create_file_dialog(webview.FileDialog.SAVE, save_filename=name)
        if not dest:
            return _ok(saved="")
        dest = dest if isinstance(dest, str) else dest[0]
        data = self._files.read_raw(path)
        pathlib.Path(dest).write_bytes(data)
        return _ok(saved=dest, size=len(data))

    @action
    def reveal_local(self, path):
        import subprocess
        subprocess.Popen(["explorer", "/select,", str(pathlib.Path(path))])
        return _ok()

    @action
    def list_backups(self, path):
        return _ok(rows=self._files.backups(path))

    @action
    def audit_compare(self, path, backup, backup_last=""):
        """One logged action as a line diff: the backup taken before it against the copy kept right after it
        (older saves have no such copy: then the next backup, or the file now, with a warning)."""
        self._need_sftp()
        name = posixpath.basename(str(backup))
        last = posixpath.basename(str(backup_last)) or name
        names = sorted(self._files.backups(path))
        if name not in names:
            return _err("That backup isn't there any more, so this change can't be shown.")
        before = self._files.backup_text(path, name)
        after, exact = self._files.after_text(path, last), True
        if after is None:
            exact = False
            later = [n for n in names if n > last]
            after = (self._files.backup_text(path, later[0]) if later
                     else self._files.read_raw(path).decode("utf-8", "replace"))
        if path.lower().endswith(".json"):
            try:
                changes = json_changes(json.loads(before), json.loads(after))
            except ValueError:
                changes = text_changes(before, after)
        else:
            changes = text_changes(before, after)
        return _ok(**_line_diff(before, after, path), exact=exact, changes=changes)

    @action
    def read_backup(self, path, name):
        return _ok(text=self._files.backup_text(path, name))

    @action
    def locks(self):
        return _ok(rows=self._files.locks())

    @action
    def console_tail(self):
        r = self._files.console_tail()
        r["text"] = SECRET_LINE.sub(lambda m: m.group(1) + m.group(2) + "<hidden>", r["text"])
        if r["reset"]:
            print(f"[console_tail] following {r['file']}, first read {len(r['text'])} chars", flush=True)
        return _ok(**r)

    # ------------------------------------------------------------------ updates
    @action
    def update_check(self):
        return _ok(**update.check())

    @action
    def update_now(self):
        out = update.upgrade_and_restart()
        threading.Timer(2.0, lambda: [w.destroy() for w in list(webview.windows)]).start()
        return _ok(message="Closing to update. A small window shows the progress, then Panelito opens again.", output=out)

    @action
    def make_shortcut(self):
        return _ok(message=f"Shortcut created: {update.make_shortcut()}")

    # ------------------------------------------------------------------ owner tools
    def _owner(self):
        if not self._qp.public_dash().get("is_owner"):
            raise RuntimeError("Only the qPanel owner account can do this.")
        if self._role != "modder":
            raise RuntimeError("The owner account needs SFTP access for this (the server config).")

    @action
    def owner_overview(self):
        self._owner()
        users = self._subs.list()
        reg = self._files.registry()
        cfg = self._files.server_config()
        admin_ids = list((cfg.get("game") or {}).get("admins") or [])
        for u in users:
            r = reg.get(u["name"].lower(), {})
            u["group"] = r.get("group", "")
            u["identity"] = r.get("identity", "")
            u["in_admins"] = bool(u["identity"]) and u["identity"] in admin_ids
        known = {r.get("identity") for r in reg.values()}
        others = [i for i in admin_ids if i not in known]
        # Does qPanel's dashboard show the RCON password that's in the config? (only a yes/no)
        dash_pw = self._qp.read_dashboard().get("rcon_password", "")
        rcon_in_sync = dash_pw == (cfg.get("rcon") or {}).get("password", "")
        return _ok(users=users, admin_ids=admin_ids, other_admin_ids=others,
                   groups=list(PERMISSIONS), rcon_in_sync=rcon_in_sync)

    @action
    def owner_user_details(self, uid):
        self._owner()
        return _ok(**self._subs.details(uid))

    @action
    def owner_add(self, name, group, identity=""):
        """One click: qPanel sub-user with the group's rights + Identity ID in the admins list."""
        self._owner()
        name, identity = name.strip(), identity.strip()
        if identity and not UUID.fullmatch(identity):
            return _err("That doesn't look like an Identity ID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).")
        if any(u["name"].lower() == name.lower() for u in self._subs.list()):
            return _err(f"A sub-user called {name} already exists.")
        password = secrets.token_urlsafe(12)
        uid = self._subs.create(name, password, group)
        got = self._subs.details(uid)
        missing = sorted(set(PERMISSIONS[group]) - set(got["permissions"]))
        extra = sorted(set(got["permissions"]) - set(PERMISSIONS[group]))
        acc = {"changes": [{"k": f"Team · {name}", "from": "(not on the team)", "to": group}]}
        if identity:
            self._set_admin_id(identity, add=True, who=name, acc=acc)
        reg = self._files.registry()
        reg[name.lower()] = {"name": name, "group": group, "identity": identity,
                             "added": datetime.date.today().isoformat(), "by": self._qp.dash.get("user")}
        self._files.save_registry(reg)
        self._record("add-person", person=name, group=group, identity=bool(identity), **acc)
        warn = ""
        if missing or extra:
            warn = f"Check rights in qPanel: missing {missing or '-'}, extra {extra or '-'}."
        return _ok(user_id=uid, password=password, warning=warn,
                   message=f"{name} added as {group}." + (" In-game admin from the next restart." if identity else ""))

    @action
    def owner_remove(self, uid, name, rotate=True):
        """One click: delete the sub-user, drop their Identity ID, new RCON + admin passwords."""
        self._owner()
        if name.lower() == self._qp.dash.get("user", "").lower():
            return _err("You can't remove yourself.")
        self._subs.delete(uid)
        reg = self._files.registry()
        entry = reg.pop(name.lower(), {})
        self._files.save_registry(reg)
        acc = {"changes": [{"k": f"Team · {name}", "from": entry.get("group") or "(on the team)", "to": "(removed)"}]}
        if entry.get("identity"):
            self._set_admin_id(entry["identity"], add=False, who=name, acc=acc)
        if rotate:
            self._rotate(f"removed {name}", acc)
        self._record("remove-person", person=name, passwords_changed=bool(rotate), **acc)
        return _ok(message=f"{name} removed: qPanel and SFTP access ended now."
                   + (" Restart the server to end their in-game admin and the old RCON password." if rotate
                      else " Passwords were NOT changed."))

    @action
    def owner_set_group(self, uid, name, group):
        self._owner()
        self._subs.set_group(uid, group)
        reg = self._files.registry()
        old = reg.setdefault(name.lower(), {"name": name}).get("group") or "(unknown)"
        reg[name.lower()]["group"] = group
        self._files.save_registry(reg)
        self._record("change-group", person=name, group=group,
                     changes=[{"k": f"Group · {name}", "from": old, "to": group}])
        return _ok(**self._subs.details(uid))

    @action
    def owner_set_active(self, uid, name, active):
        self._owner()
        self._subs.set_status(uid, bool(active))
        self._record("activate" if active else "suspend", person=name)
        return _ok(**self._subs.details(uid))

    @action
    def owner_set_identity(self, name, identity):
        self._owner()
        identity = identity.strip()
        if identity and not UUID.fullmatch(identity):
            return _err("That doesn't look like an Identity ID.")
        reg = self._files.registry()
        entry = reg.setdefault(name.lower(), {"name": name})
        old = entry.get("identity", "")
        acc = {"changes": [{"k": f"Identity ID · {name}", "from": old or "(none)", "to": identity or "(none)"}]}
        if old and old != identity:
            self._set_admin_id(old, add=False, who=name, acc=acc)
        if identity:
            self._set_admin_id(identity, add=True, who=name, acc=acc)
        entry["identity"] = identity
        self._files.save_registry(reg)
        self._record("set-identity", person=name, **acc)
        return _ok(message="Saved. Applies at the next restart.")

    @action
    def owner_remove_admin_id(self, identity):
        self._owner()
        acc = {}
        self._set_admin_id(identity, add=False, who="(unlinked)", acc=acc)
        self._record("remove-admin-id", identity=identity[:8] + "…", **acc)
        return _ok(message="Removed from the admins list. Applies at the next restart.")

    @action
    def owner_rotate(self):
        self._owner()
        acc = {}
        self._rotate("manual", acc)
        self._record("rotate-passwords", **acc)
        return _ok(message="New RCON and admin passwords written. They apply at the next restart.")

    def _cfg_edit(self, change, note, acc):
        """Save server_config.json without its own log entry; collect changes into acc for the action's entry."""
        info = {}
        self._files.edit_server_config(change, note, info)
        acc.setdefault("changes", []).extend(info.get("changes", []))
        acc.setdefault("backup", info.get("backup", ""))
        acc["backup_last"] = info.get("backup", "")

    def _set_admin_id(self, identity, add, who, acc=None):
        def change(cfg):
            game = cfg.setdefault("game", {})
            ids = list(game.get("admins") or [])
            if add and identity not in ids:
                if len(ids) >= 20:
                    raise RuntimeError("The admins list is full (20).")
                ids.append(identity)
            if not add:
                ids = [i for i in ids if i != identity]
            game["admins"] = ids
        self._cfg_edit(change, f"{'add' if add else 'remove'} admin ID ({who})", {} if acc is None else acc)

    def _rotate(self, why, acc=None):
        def change(cfg):
            cfg.setdefault("game", {})["passwordAdmin"] = secrets.token_urlsafe(18)
            cfg.setdefault("rcon", {})["password"] = secrets.token_urlsafe(18)
        self._cfg_edit(change, f"new RCON + admin passwords ({why})", {} if acc is None else acc)
        self._qp.dash["rcon_password"] = ""   # re-read from qPanel on next use


NOTES = f"{settings.PANEL_DIR}/notes.json"
MODS_OFF = f"{settings.PANEL_DIR}/mods-off.json"
PRESETS = f"{settings.PANEL_DIR}/presets.json"
MODS_ADDED = f"{settings.PANEL_DIR}/mods-added.json"
SAVED = f"{settings.PANEL_DIR}/saved"                      # everyone's favorites and mod lists
FEATURES = f"{settings.PANEL_DIR}/features.json"           # team-wide on/off for mod-specific features
FEATURE_KEYS = {"everdead_saves": "Everdead save checks"}
EVERDEAD, FIX_MOD, INFECTION = "C74E92A1D8B3056F", "A03B36DDDB30C93D", "7B763100BAFA1F9A"
EVERDEAD_SCENARIO = "9A5C83F1E4D20002"
TESTED = {EVERDEAD: "0.2.9", FIX_MOD: "1.0.9", INFECTION: "1.4.9"}   # versions the save fix was tested with
TESTED_TOO = {FIX_MOD: {"1.0.5", "1.0.6", "1.0.7", "1.0.8"}}   # older ones that were tested as well
TESTED_GAME = "1.9.0.42"
MAP_ACTIONS = {"map-teleport", "map-heal", "map-repair", "map-delete"}   # logged up to 0.4.45, no longer shown
def _budget_mods(mods) -> list[dict]:
    out = {}
    for m in mods or []:
        i = str(m.get("id", "")).upper()
        if re.fullmatch(r"[0-9A-F]{16}", i):
            out[i] = {"id": i, "name": str(m.get("name", ""))[:100], "version": str(m.get("version") or "")[:40], "pin": bool(m.get("pin"))}
    return list(out.values())


LIVE_MAP = f"{settings.PROFILE_DIR}/profile/COC_LiveMap/live.txt"


def live_map_whole(text: str) -> bool:
    """The first line's number is repeated on the last line; anything else was caught half written."""
    lines = text.split("\n")
    while lines and not lines[-1].strip():
        lines.pop()
    first, last = (lines[0].split("\t"), lines[-1].split("\t")) if lines else ([], [])
    return len(first) >= 5 and first[0] == "coc" and len(last) == 2 and last[0] == "end" and last[1].strip() == first[2]


SAVE_REPLY = re.compile(r"World save (\d+) (running|finished|failed|none)")   # answers of the save fix mod's #cocsave
SAVE_WAIT = 60          # seconds to wait for a requested save; it normally takes under one
SMALL_SAVE = 5_000      # bytes: Everdead's own saves (time and weather only) are under 1 KB, working ones ~76 KB
LOCAL_NOTES = settings.LOCAL_DIR / "notes.json"
CFG_FIELDS = {
    "game.name": str, "game.password": str, "game.maxPlayers": int, "game.visible": bool,
    "game.crossPlatform": bool, "game.supportedPlatforms": list, "game.scenarioId": str,
    "game.gameProperties.serverMaxViewDistance": int, "game.gameProperties.networkViewDistance": int,
    "game.gameProperties.disableThirdPerson": bool, "game.gameProperties.fastValidation": bool,
    "game.gameProperties.battlEye": bool, "operating.lobbyPlayerSynchronise": bool,
    "operating.playerSaveTime": int, "operating.aiLimit": int, "game.admins": list,
    # added from the Arma Reforger server config docs
    "game.gameProperties.serverMinGrassDistance": int, "game.modsRequiredByDefault": bool,
    "game.gameProperties.VONDisableUI": bool, "game.gameProperties.VONDisableDirectSpeechUI": bool,
    "game.gameProperties.VONCanTransmitCrossFaction": bool,
    "game.gameProperties.persistence.autoSaveInterval": int,
    "operating.joinQueue.maxSize": int, "operating.slotReservationTimeout": int,
    "operating.disableServerShutdown": bool, "operating.disableNavmeshStreaming": "navmesh",
}
# allowed ranges from the docs (min, max)
CFG_RANGES = {
    "game.maxPlayers": (1, 128), "game.gameProperties.serverMaxViewDistance": (500, 10000),
    "game.gameProperties.networkViewDistance": (500, 5000),
    "game.gameProperties.serverMinGrassDistance": (0, 150),
    "game.gameProperties.persistence.autoSaveInterval": (0, 60),
    "operating.joinQueue.maxSize": (0, 50), "operating.slotReservationTimeout": (5, 300),
}


def _get(cfg: dict, path: str):
    cur = cfg
    for part in path.split("."):
        if not isinstance(cur, dict):
            return None
        cur = cur.get(part)
    return cur


def _set(cfg: dict, path: str, value):
    """Set a nested value; None removes the setting so the game default applies."""
    parts = path.split(".")
    cur = cfg
    for part in parts[:-1]:
        if value is None and not isinstance(cur.get(part), dict):
            return
        cur = cur.setdefault(part, {})
    if value is None:
        cur.pop(parts[-1], None)
    else:
        cur[parts[-1]] = value


_NOT_FIELDS = {"t", "user", "action", "changes", "backup", "backup_last", "bytes_before", "bytes_after"}
_CFG_ACTIONS = {"mods", "config", "new-password", "add-person", "remove-person", "set-identity",
                "remove-admin-id", "rotate-passwords"}


def _join_world_saves(hist: list[dict]) -> list[dict]:
    """Up to 0.4.40, "save, then restart" (or stop) logged the save and the restart apart. Show those as one."""
    def ts(e):
        try:
            return datetime.datetime.fromisoformat(e.get("t", "")).timestamp()
        except ValueError:
            return None
    drop, out = set(), []
    for i, e in enumerate(hist):
        if e.get("action") in ("restart", "stop") and not e.get("saved") and (at := ts(e)) is not None:
            for j, s in enumerate(hist):
                if j not in drop and s.get("action") == "world-save" and s.get("user") == e.get("user") \
                        and (was := ts(s)) is not None and 0 <= at - was <= 60:
                    drop.add(j)
                    e = {**e, "saved": True}
                    break
        out.append(e)
    return [e for i, e in enumerate(out) if i not in drop]


def _link_old_saves(hist: list[dict]) -> list[dict]:
    """Entries from before 0.4.12 logged a config change twice: a "save" of server_config.json (with the
    backup) and the action itself (no backup). Give the action that backup and drop the extra save."""
    def ts(e):
        try:
            return datetime.datetime.fromisoformat(e.get("t", "")).timestamp()
        except ValueError:
            return None
    saves = [e for e in hist if e.get("action") == "save" and e.get("backup")
             and str(e.get("file", "")).strip("/") == settings.SERVER_CONFIG.strip("/")]
    used, out = set(), []
    for e in hist:
        if e.get("action") in _CFG_ACTIONS and not e.get("backup") and ts(e) is not None:
            near = [s for s in saves if id(s) not in used and s.get("user", "").lower() == e.get("user", "").lower()
                    and ts(s) is not None and -2 <= ts(e) - ts(s) <= 60]
            if near:
                near.sort(key=lambda s: ts(s))               # all saves of this action: first .. last
                first = near[0]
                group = [s for s in near if ts(s) - ts(first) <= 60]
                used.update(id(s) for s in group)
                e = dict(e, backup=group[0]["backup"], backup_last=group[-1]["backup"],
                         changes=e.get("changes") or [c for s in group for c in s.get("changes") or []])
        out.append(e)
    return [e for e in out if id(e) not in used]


def _line_diff(before: str, after: str, path: str) -> dict:
    """Both versions as lines plus difflib opcodes. JSON is laid out the same way on both sides first,
    so only real changes show (not spacing or line breaks)."""
    import difflib
    normalized = False
    if path.lower().endswith(".json"):
        try:
            a2 = json.dumps(json.loads(before), indent=4, ensure_ascii=False)
            b2 = json.dumps(json.loads(after), indent=4, ensure_ascii=False)
            normalized = (a2, b2) != (before.rstrip("\n"), after.rstrip("\n"))
            before, after = a2, b2
        except ValueError:
            pass
    a, b = before.splitlines(), after.splitlines()
    ops = difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes()
    return {"a": a, "b": b, "ops": ops, "normalized": normalized}


def _mod_changes(old_on: list, old_off: list, clean: list) -> list[dict]:
    """Mods added, removed, turned on/off, re-pinned or re-ordered, for the audit log."""
    on = {m.get("modId"): m for m in old_on}
    off = {m.get("modId"): m for m in old_off if m.get("modId") not in on}
    ver = lambda v: v or "latest"
    out = []
    for m in clean:
        mid, name = m["modId"], m["name"] or m["modId"]
        if m["on"] and mid in on:
            if ver(on[mid].get("version")) != ver(m["version"]):
                out.append({"k": f"Version · {name}", "from": ver(on[mid].get("version")), "to": ver(m["version"])})
        elif m["on"]:
            out.append({"k": name, "from": "(off)" if mid in off else "(not in the list)",
                        "to": f"on · {ver(m['version'])}"})
        elif mid in on:
            out.append({"k": name, "from": "on", "to": "(off)"})
        elif mid not in off:
            out.append({"k": name, "from": "(not in the list)", "to": "(added, off)"})
    ids = {m["modId"] for m in clean}
    for mid, m in list(on.items()) + list(off.items()):
        if mid not in ids:
            out.append({"k": m.get("name") or mid, "from": "on" if mid in on else "(off)", "to": "(removed)"})
    kept_old = [mid for mid in on if mid in ids and any(c["modId"] == mid and c["on"] for c in clean)]
    kept_new = [c["modId"] for c in clean if c["on"] and c["modId"] in on]
    if kept_old != kept_new:
        out.append({"k": "Load order", "from": "", "to": "(changed)"})
    return out


def _saved_mods(mods, now: str = "") -> list[dict]:
    """Clean mod entries for a favorites file: enough to show them without asking the Workshop."""
    out, seen = [], set()
    for m in mods if isinstance(mods, list) else []:
        mid = str(m.get("id", "")).upper() if isinstance(m, dict) else ""
        if not re.fullmatch(r"[0-9A-F]{16}", mid) or mid in seen:
            continue
        seen.add(mid)
        thumb = str(m.get("thumb") or "")
        out.append({"id": mid, "name": str(m.get("name") or mid)[:120], "author": str(m.get("author") or "")[:80],
                    "thumb": thumb if thumb.startswith("https://") and len(thumb) < 500 else "",
                    "at": str(m.get("at") or now)[:40]})
    return out


def _saved_doc(d: dict, user: str) -> dict:
    lists = d.get("lists") if isinstance(d.get("lists"), list) else []
    return {"user": str(d.get("user") or user), "favs": _saved_mods(d.get("favs")),
            "lists": [{"id": str(x["id"]), "name": str(x.get("name") or "List"), "at": str(x.get("at") or ""),
                       "mods": _saved_mods(x.get("mods"))} for x in lists if isinstance(x, dict) and x.get("id")]}


def _describe(e: dict) -> str:
    keys = [k for k in e if k not in ("t", "user", "action", "saved", "changes", "backup", "backup_last", "bytes_before", "bytes_after")]
    return ", ".join(f"{k}: {e[k]}" for k in keys if e[k] not in ("", None))


def _write_draft(draft: dict) -> str:
    folder = settings.LOCAL_DIR / "unsaved" / datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    folder.mkdir(parents=True, exist_ok=True)
    for i, f in enumerate(draft.get("files") or [], 1):
        (folder / f"{i}-{posixpath.basename(f['path'])}").write_text(f["text"], "utf-8", newline="")
    for part in ("mods", "config"):
        if draft.get(part):
            (folder / f"{part}.json").write_text(json.dumps(draft[part], indent=2, ensure_ascii=False), "utf-8")
    return str(folder)


def _end_process():
    """End at once, without Python's and .NET's own shutdown: background threads that still call the
    windows during it crashed pythonw.exe after closing."""
    if os.name == "nt":
        k = ctypes.windll.kernel32
        k.GetCurrentProcess.restype = ctypes.c_void_p
        k.TerminateProcess(ctypes.c_void_p(k.GetCurrentProcess()), 0)
    os._exit(0)


def _refresh_icon():
    try:
        update.refresh_shortcut_icon()
    except Exception:
        pass   # only the picture on a shortcut


def main():
    settings.BROWSER_PROFILE.mkdir(parents=True, exist_ok=True)
    try:   # its own taskbar button, not one shared with other Python programs
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Piloto.Panelito")
    except (AttributeError, OSError):
        pass
    threading.Thread(target=_refresh_icon, daemon=True).start()
    api = Api()
    qp_win = webview.create_window("qPanel (log in here)", f"{settings.QP}/",  # NOT the service page: its live console never finishes loading
                                   width=1100, height=800, x=120, y=80, js_api=api._qp.bridge)
    api._qp.attach(qp_win)
    # the version stamp makes the window fetch fresh copies of the panel's files after an update
    stamp = int(max(f.stat().st_mtime for f in UI.parent.iterdir() if f.is_file()))
    api._win = webview.create_window(f"Panelito {__version__} · by Piloto", f"{UI}?v={stamp}", js_api=api,
                          width=1250, height=850, min_size=(900, 600), text_select=True,
                          frameless=True, easy_drag=False, shadow=True, background_color="#0e1320")
    from . import recover, winframe
    guard = api._guard = recover.Recovery({qp_win: "qpanel", api._win: "main"}, api._browser_lost, api._browser_gone)
    api._win.events.before_show += lambda: winframe.remember(api._win, settings.LOCAL_DIR / "window.json")
    api._win.events.shown += lambda: winframe.setup(api._win)

    quitting = threading.Event()
    qp_win.events.before_show += lambda: winframe.hide_on_close(qp_win, api._qp.hide, quitting.is_set)

    def quit_all():
        # Closing Panelito ends everything: the hidden qPanel window and any background work too
        quitting.set()
        guard.stop()
        try:
            qp_win.destroy()
        except Exception:
            pass
        threading.Timer(3.0, _end_process).start()
    api._win.events.closed += quit_all
    webview.start(private_mode=False, storage_path=str(settings.BROWSER_PROFILE), http_server=True,
                  icon=str(update.ICON))
    # All windows are gone. The timer above can't be relied on (its thread is a daemon, which Python doesn't
    # wait for), so end here, after a moment for the page's last calls (giving file locks back).
    time.sleep(1.5)
    _end_process()


if __name__ == "__main__":
    main()
