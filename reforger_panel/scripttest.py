"""The exact script limit test: does a mod list start, and how much room is left?

Runs on this PC only. It starts the free "Arma Reforger Server" tool (Steam) with this PC's copies of the mods, plus a
tiny extra mod with n new types in it, and stops it as soon as the scripts are loaded. Over the limit it crashes, so a
few starts with different n find the exact room. Mods this PC doesn't have are fetched from the Workshop first, by the
same tool, into Panelito's own folder; the game's folder is only read. Nothing here ever talks to the live server."""
import _winapi
import ctypes
import json
import os
import pathlib
import re
import shutil
import subprocess
import threading
import time
import uuid
from ctypes import wintypes

from . import scriptcost, settings

PROBE = "5BB0BE0000000001"
WORK = settings.LOCAL_DIR / "script-test"
MISSION = "{ECC61978EDCC2B5A}Missions/23_Campaign.conf"
NEED_FREE = 1_500_000_000       # bytes of free memory before starting
START_MAX = 90                  # seconds one start may take
STALL = 120                     # seconds a download may stand still
SPARE = 2_000_000_000           # bytes that stay free on the disk
CLOSE = 16                      # stop when the room is known to within this many: the middle is at most 8 off


class Stopped(Exception):
    pass


def needed(mods: list[dict]) -> list[dict]:
    """The mods of this list that this PC doesn't have in the right version."""
    have = scriptcost.local_mods({m["id"]: m.get("version") for m in mods})
    return [m for m in mods if m["id"] not in have or (m.get("version") and have[m["id"]][1] != m["version"])]


def _size(folder) -> int:
    total = 0
    for p in folder.rglob("*"):
        try:
            total += p.stat().st_size if p.is_file() else 0
        except OSError:
            pass
    return total


def store_size() -> int:
    return _size(scriptcost.STORE)


def clear_store():
    shutil.rmtree(scriptcost.STORE, ignore_errors=True)


def _view(name: str, mods: dict) -> pathlib.Path:
    """A folder of links to exactly these mod copies, so the test server can't pick another version."""
    out = WORK / name
    out.mkdir(parents=True, exist_ok=True)
    for i, (folder, _) in mods.items():
        if not (out / i).exists():
            _winapi.CreateJunction(str(folder), str(out / i))
    return out


def _clean():
    """Links first, one by one: only the link goes, never the mod it points to."""
    for d in WORK.glob("view*/*"):
        if os.path.isjunction(d):
            os.unlink(d)
    if not any(os.path.isjunction(d) for d in WORK.glob("view*/*")):
        shutil.rmtree(WORK, ignore_errors=True)


def find_server() -> pathlib.Path | None:
    roots = [pathlib.Path(r"C:\Program Files (x86)\Steam")]
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as k:
            roots.insert(0, pathlib.Path(winreg.QueryValueEx(k, "SteamPath")[0]))
    except (ImportError, OSError):
        pass
    for r in list(roots):
        try:
            text = (r / "steamapps" / "libraryfolders.vdf").read_text(encoding="utf-8", errors="replace")
            roots += [pathlib.Path(p.replace("\\\\", "\\")) for p in re.findall(r'"path"\s+"([^"]+)"', text)]
        except OSError:
            pass
    for r in roots:
        exe = r / "steamapps" / "common" / "Arma Reforger Server" / "ArmaReforgerServer.exe"
        if exe.exists():
            return exe
    return None


def free_memory() -> int:
    class Status(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("load", wintypes.DWORD)] + \
                   [(n, ctypes.c_ulonglong) for n in ("total", "free", "tp", "ap", "tv", "av", "x")]
    s = Status(size=ctypes.sizeof(Status))
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s))
    return s.free


class _Job:
    """A Windows job with room for one process: the test server ends with Panelito, and its crash reporter can't start
    (a test crash is on purpose, Bohemia shouldn't get reports about it)."""

    def __init__(self, proc):
        class Basic(ctypes.Structure):
            _fields_ = [("a", ctypes.c_int64), ("b", ctypes.c_int64), ("flags", wintypes.DWORD), ("c", ctypes.c_size_t),
                        ("d", ctypes.c_size_t), ("active", wintypes.DWORD), ("e", ctypes.c_size_t),
                        ("f", wintypes.DWORD), ("g", wintypes.DWORD)]

        class Extended(ctypes.Structure):
            _fields_ = [("basic", Basic), ("io", ctypes.c_uint64 * 6), ("m", ctypes.c_size_t * 4)]
        k = self._k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.CreateJobObjectW.restype = wintypes.HANDLE
        k.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        k.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        k.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        k.CloseHandle.argtypes = [wintypes.HANDLE]
        self._h = k.CreateJobObjectW(None, None)
        info = Extended()
        info.basic.flags, info.basic.active = 0x2000 | 0x8, 1      # kill on close, one process
        ok = k.SetInformationJobObject(self._h, 9, ctypes.byref(info), ctypes.sizeof(info))
        if not ok or not k.AssignProcessToJobObject(self._h, int(proc._handle)):
            proc.kill()
            self.close()
            raise RuntimeError("Windows didn't let Panelito fence in the test server, so the test was not run.")

    def close(self):
        if self._h:
            self._k.CloseHandle(self._h)
            self._h = None


class ScriptTest:
    def __init__(self):
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self.state = {"running": False}

    def start(self, mods: list[dict], expect: int, margin: int, quick=False, done=None, get=(), size=0, test=True):
        """mods: [{id, name, version}] that would be on. expect: the estimated room, give or take margin.
        get: the ones to download first, size bytes together. test=False: only download."""
        with self._lock:
            if self.state.get("running"):
                raise RuntimeError("A test is already running.")
            exe = find_server()
            if not exe:
                raise RuntimeError("This needs the free \"Arma Reforger Server\" from Steam (Library, Tools). "
                                   "Install it, then try again.")
            if free_memory() < NEED_FREE:
                raise RuntimeError("Not enough free memory for a test server right now. Close Arma or other big programs first.")
            if get:
                scriptcost.STORE.mkdir(parents=True, exist_ok=True)
                free = shutil.disk_usage(scriptcost.STORE).free
                if free < size + SPARE:
                    raise RuntimeError(f"Not enough disk space: these mods need about {size / 1e9:.1f} GB and only "
                                       f"{free / 1e9:.1f} GB is free. Panelito always leaves 2 GB.")
            self._stop.clear()
            self.state = {"running": True, "step": 0, "steps": 1 if quick else 7, "text": "Starting the test server",
                          **({"get": {"done": 0, "size": size}, "text": "Contacting the Workshop"} if get else {})}
        threading.Thread(target=self._run, args=(exe, mods, expect, margin, quick, done, list(get), test), daemon=True).start()

    def stop(self):
        self._stop.set()

    def _run(self, exe, mods, expect, margin, quick, done, get, test):
        try:
            _clean()
            try:
                if get:
                    self._download(exe, get)
                    self.state.pop("get", None)
                r = self._measure(exe, mods, expect, margin, quick) if test else {"got": [m["id"] for m in get]}
            finally:
                _clean()
            if done:
                done(r)
            self.state = {"running": False, "result": r}
        except Stopped:
            self.state = {"running": False, "stopped": True}
        except Exception as e:  # noqa: BLE001 - shown on the page
            self.state = {"running": False, "error": str(e)}

    def _download(self, exe, get):
        """The server tool fetches the mods in its config, and what they need, before it starts a game. It is stopped
        the moment they are there, so it never opens a server."""
        ids = {m["id"]: m.get("version") for m in get}
        addons = scriptcost.STORE / "addons"
        for d in addons.glob("*_*") if addons.exists() else ():
            if d.name[-16:] in ids and (d / scriptcost.DONE).exists():
                shutil.rmtree(d, ignore_errors=True)            # our own copy of another version
        have = {i: c for i, c in scriptcost.local_mods().items() if i not in ids}
        view = _view("view-get", have)
        cfg = WORK / "get.json"
        cfg.write_text(json.dumps({
            "bindAddress": "127.0.0.1", "bindPort": 2111, "publicAddress": "127.0.0.1", "publicPort": 2111,
            "game": {"name": "download only", "password": uuid.uuid4().hex[:12], "scenarioId": MISSION, "maxPlayers": 1,
                     "visible": False, "mods": [{"modId": i, "name": "", **({"version": v} if v else {})}
                                                for i, v in ids.items()]}}), encoding="utf-8")
        name = "get_" + uuid.uuid4().hex[:8]
        log = WORK / "profile" / "logs" / name / "console.log"
        p = subprocess.Popen([str(exe), "-config", str(cfg), "-profile", str(WORK / "profile"), "-addonDownloadDir",
                              str(scriptcost.STORE), "-addonsDir", str(view), "-maxFPS", "10", "-noThrow", "-logsDir", name],
                             cwd=exe.parent, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             creationflags=subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS)
        job, before, last, moved = _Job(p), store_size(), -1, time.time()
        names = {m["id"]: m.get("name") for m in get}
        try:
            while True:
                if self._stop.wait(0.5):
                    raise Stopped
                gone = p.poll() is not None
                text = log.read_text(encoding="utf-8", errors="replace") if log.exists() else ""
                if "Required addons are ready to use" in text:
                    break
                now = max(0, store_size() - before)
                if now != last:
                    last, moved = now, time.time()
                self.state["get"] = {**self.state["get"], "done": now}
                if started := re.findall(r"Addon Download started ([0-9A-F]{16}) - (.*)", text):
                    self.state["text"] = f"Downloading {names.get(started[-1][0]) or started[-1][1].strip()}"
                if gone or time.time() - moved > STALL:
                    errs = re.findall(r"BACKEND +\(E\): (.+)", text)
                    raise RuntimeError("The mods could not be downloaded from the Workshop. "
                                       + (errs[-1].strip()[:200] if errs else "Try again in a moment."))
                if shutil.disk_usage(scriptcost.STORE).free < SPARE / 2:
                    raise RuntimeError("Stopped the download: the disk is almost full.")
        finally:
            job.close()
            p.wait(10)
        for d in addons.glob("*_*"):
            if any(d.glob("*.gproj")):
                (d / scriptcost.DONE).touch()

    def _measure(self, exe, mods, expect, margin, quick) -> dict:
        have = scriptcost.local_mods({m["id"]: m.get("version") for m in mods})
        self._dir = _view("view-test", have)
        missing = [m for m in mods if m["id"] not in have]
        other = [dict(m, here=have[m["id"]][1]) for m in mods
                 if m["id"] in have and m.get("version") and have[m["id"]][1] != m["version"]]
        ids = [m["id"] for m in mods if m["id"] in have]
        if not ids:
            raise RuntimeError("None of these mods are on this PC yet. Let Panelito download them first.")
        out = {"missing": missing, "other": other, "quick": bool(quick),
               "mods": [{"id": i, "version": have[i][1]} for i in ids]}
        if quick:
            kind, line = self._try(exe, ids, 0, "Checking whether this list starts")
            return {**out, "starts": kind == "ok", **({} if kind == "ok" else {"why": kind, "line": line})}
        # Every start takes the same time however many mods it has, so what counts is few starts: begin just below and
        # above the expected room, step further out only if that was wrong, then halve what is left.
        top = scriptcost.FREE + 400
        expect, step = min(max(0, expect), scriptcost.FREE), max(12, margin // 4)
        lo, hi = -1, top                               # lo: starts with this many extra types, hi: doesn't
        n = max(0, expect - step)
        while hi > 0 and (lo < 0 or hi - lo > CLOSE):    # never "does not start" without trying the bare list
            kind, line = self._try(exe, ids, n, "Measuring the room left" if n else "Checking whether this list starts")
            if kind == "ok":
                lo = n
            elif kind == "limit":
                hi = n
            elif n:                                    # something else: is it the list itself?
                kind, line = self._try(exe, ids, 0, "Checking whether this list starts")
                if kind == "ok":
                    raise RuntimeError("The test server failed in an unexpected way. Try again.")
            if kind not in ("ok", "limit"):
                return {**out, "starts": False, "why": kind, "line": line}
            step *= 2
            if lo < 0:
                n = max(0, hi - step)
            elif hi == top:
                n = min(max(expect + step // 2, lo + step), top - 1)
            else:
                n = (lo + hi) // 2
            known = lo >= 0 and hi < top
            self.state["steps"] = self.state["step"] + (max(0, ((hi - lo - 1) // CLOSE).bit_length()) if known else 5)
        if lo < 0:
            return {**out, "starts": False, "why": "limit", "line": ""}
        return {**out, "starts": True, "room": (lo + hi) // 2}

    def _try(self, exe, ids, n, text) -> tuple[str, str]:
        """One start with n extra types: ('ok' | 'limit' | 'statics' | 'compile' | 'failed', first error line)."""
        self.state.update(step=self.state["step"] + 1, text=text)
        self.state["steps"] = max(self.state["steps"], self.state["step"])
        src = WORK / "addons" / "PanelitoProbe" / "Scripts" / "Game" / "Probe"
        src.mkdir(parents=True, exist_ok=True)
        (src.parents[2] / "addon.gproj").write_text(
            f'GameProject {{\n ID "PanelitoProbe"\n GUID "{PROBE}"\n TITLE "PanelitoProbe"\n'
            ' Dependencies {\n  "58D0FB3206B6F859"\n }\n}\n', encoding="utf-8")
        (src / "PanelitoProbe.c").write_text("class PanelitoProbe\n{\n}\n" + "".join(
            f"class PanelitoP{i}\n{{\n\tref array<ref PanelitoP{i}> m;\n}}\n" for i in range(n)), encoding="utf-8")
        name = "run_" + uuid.uuid4().hex[:8]
        log = WORK / "profile" / "logs" / name / "console.log"
        cmd = [str(exe), "-server", MISSION, "-profile", str(WORK / "profile"), "-addonsDir",
               f"{self._dir},{WORK / 'addons'}", "-addons", ",".join([*ids, PROBE]), "-bindIP", "127.0.0.1",
               "-bindPort", "2111", "-maxFPS", "10", "-noThrow", "-logsDir", name]
        p = subprocess.Popen(cmd, cwd=exe.parent, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             creationflags=subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS)
        job, t0 = _Job(p), time.time()
        try:
            while True:
                if self._stop.wait(0.2):
                    raise Stopped
                gone = p.poll() is not None
                text = log.read_text(encoding="utf-8", errors="replace") if log.exists() else ""
                if "Module: Game; loaded" in text:
                    asked, got = {*ids, PROBE}, text.split("Loaded addons:", 1)[-1].split("GameProject load", 1)[0]
                    lost = [g for g in asked if g not in got]
                    return ("ok", "") if not lost else ("failed", f"{len(lost)} mods did not load ({lost[0]}).")
                if gone or "Can't compile" in text or "Application crashed" in text:
                    why = scriptcost.crash_reason(text)
                    if why["kind"]:
                        return why["kind"], why.get("line", "")
                    if gone or time.time() - t0 > START_MAX:
                        errs = re.findall(r"\(E\): (.+)", text)
                        return "failed", (errs[-1][:300] if errs else "the test server closed by itself.")
                if time.time() - t0 > START_MAX:
                    return "failed", "the test server took too long to start."
                if free_memory() < 500_000_000:
                    raise RuntimeError("Stopped the test: this PC was running out of memory.")
        finally:
            job.close()
            p.wait(10)
