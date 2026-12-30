"""SFTP for modders: browse, edit with locks, safe save with backups, shared activity log, console tail.

Shared state lives on the server under panel/ (see docs/design-sftp-rcon.md):
  panel/locks/<file-id>.lock        who is editing what, until when
  panel/log/<YYYY-MM>/<user>.jsonl  one line per action, one file per person
  panel/backups/<file-id>/<stamp>   copy taken before every save
"""
import asyncio
import datetime
import hashlib
import json
import posixpath
import re
import struct
import threading
import time

import asyncssh

from . import __version__, scriptcost, settings

P = settings.PANEL_DIR
MAX_EDIT_BYTES = 5_000_000
TAIL_BYTES = 4_000_000      # bigger files open read-only, showing this much of the end
READ_CHUNK = 16_384         # every SFTP server answers a read of this size in full
READ_PARALLEL = 32


def _now() -> float:
    return time.time()


def backoff_seconds(fails: int) -> int:
    """Wait after `fails` failed SFTP connects in a row: 30 s, 1 min, 2 min, 4 min, then 5 min."""
    return min(30 * 2 ** max(0, fails - 1), 300)


SAVE_ROOT = f"{settings.PROFILE_DIR}/profile/.save/game"


def scenario_guid(scenario: str) -> str:
    """'{9A5C83F1E4D20002}Missions/ProjectOutbreakEverdead.conf' -> '9A5C83F1E4D20002'.
    The game keeps that scenario's save points in .save/game/<GUID>-<name>, with the name tidied
    (21_GM_Eden becomes 21-GM-Eden), so folders are matched by the GUID, not by the whole name."""
    m = re.match(r"^\{([0-9A-Fa-f]{16})\}", (scenario or "").strip())
    return m.group(1).upper() if m else ""


def _file_id(path: str) -> str:
    return path.strip("/").replace("/", "__")


class FileChanged(RuntimeError):
    """The file was rewritten or cut short while it was being read; reading it again usually works."""


class Conflict(Exception):
    pass


class Files:
    def __init__(self):
        self._loop = asyncio.new_event_loop()
        threading.Thread(target=self._loop.run_forever, daemon=True).start()
        self._user = ""
        self._pw = ""
        self._conn = None
        self._sftp = None
        self._last_use = 0.0
        self._console = {"path": "", "offset": 0}
        self._hist_cache: dict[str, tuple] = {}
        self._starts: dict[str, tuple] = {}          # server logs already looked at for start crashes
        self._connecting = None          # asyncio.Lock, made on the loop: one connect at a time
        self._fails = 0                  # failed connects in a row
        self._retry_at = 0.0             # no new connect before this time
        self._down_since = 0.0           # first failure of the current run of failures
        self._last_ok = 0.0              # last time SFTP was known to work
        self._forced_at = 0.0            # last 'Check now'
        self._idle_watch()

    # ------------------------------------------------------------------ plumbing
    def set_login(self, user: str, password: str):
        if (user, password) != (self._user, self._pw):
            self._user, self._pw = user, password
            self._fails, self._retry_at, self._down_since = 0, 0.0, 0.0   # new login: try it straight away
            self.run(self._close())

    def health(self) -> dict:
        """For the top bar: is SFTP working? Read from memory only, never contacts the server."""
        if not (self._user and self._pw):
            return {"state": "none"}
        ago = round(_now() - self._last_ok) if self._last_ok else None
        if self._fails:
            return {"state": "down", "fails": self._fails, "retry_in": max(0, round(self._retry_at - _now())),
                    "down_for": round(_now() - self._down_since), "ok_ago": ago}
        return {"state": "ok" if self._last_ok else "unknown", "ok_ago": ago}

    def check_now(self) -> dict:
        """The 'Check now' button: skip the wait and make one real round trip to the SFTP server."""
        if self._user and self._pw and _now() - self._forced_at >= 10:   # at most one forced try per 10 s
            self._forced_at = _now()

            async def go():
                self._retry_at = 0.0
                for _ in range(2):                        # an old connection may be dead: replace it once
                    try:
                        s = await self._s()
                        await s.stat(settings.SERVER_DIR)
                        self._last_ok = _now()
                        return
                    except asyncssh.Error:
                        await self._close()
                    except Exception:  # noqa: BLE001  (connect failed: back-off already recorded)
                        return
            try:
                self.run(go(), timeout=45)
            except Exception:  # noqa: BLE001
                pass
        return self.health()

    @property
    def user(self):
        return self._user

    def run(self, coro, timeout=60):
        return asyncio.run_coroutine_threadsafe(coro, self._loop).result(timeout)

    def _idle_watch(self):
        async def watch():
            while True:
                await asyncio.sleep(10)
                if self._conn and _now() - self._last_use > 60:   # close idle connections
                    await self._close()
        asyncio.run_coroutine_threadsafe(watch(), self._loop)

    async def _close(self):
        conn, self._conn, self._sftp = self._conn, None, None
        if conn:
            conn.close()

    def _wait_msg(self) -> str:
        secs = max(1, round(self._retry_at - _now()))
        return f"File access (SFTP) is down. Panelito tries again in {secs} s."

    async def _s(self):
        self._last_use = _now()
        if self._conn and self._conn.is_closed():         # dropped by the server: start over
            self._conn, self._sftp = None, None
        if self._sftp:
            self._last_ok = _now()
            return self._sftp
        if not (self._user and self._pw):
            raise RuntimeError("No SFTP access for this account (admins don't have FTP).")
        if self._connecting is None:
            self._connecting = asyncio.Lock()
        async with self._connecting:                      # every other caller waits here
            if self._sftp:                                # someone else just connected
                return self._sftp
            if _now() < self._retry_at:                   # backing off: don't touch the server
                raise RuntimeError(self._wait_msg())
            try:
                await self._connect()
            except Exception as e:  # noqa: BLE001
                if not self._fails:
                    self._down_since = _now()
                self._fails += 1
                self._retry_at = _now() + backoff_seconds(self._fails)
                print(f"[sftp] connect failed ({type(e).__name__}), try {self._fails}; "
                      f"next try in {backoff_seconds(self._fails)} s", flush=True)
                if isinstance(e, RuntimeError):           # our own message (e.g. key changed)
                    raise
                raise RuntimeError(self._wait_msg()) from e
            self._fails, self._retry_at, self._down_since, self._last_ok = 0, 0.0, 0.0, _now()
            return self._sftp

    async def _connect(self):
        conn = await asyncssh.connect(settings.HOST, settings.SFTP_PORT, username=self._user,
                                      password=self._pw, known_hosts=None, connect_timeout=15,
                                      kex_algs=settings.SFTP_KEX)
        try:
            fp = conn.get_server_host_key().get_fingerprint("sha256")
            if fp != settings.SFTP_HOST_KEY_SHA256:
                raise RuntimeError(f"SFTP server key changed ({fp}). Not connecting: tell the owner.")
            sftp = await conn.start_sftp_client()
            for d in ("locks", "log", "backups"):
                await sftp.makedirs(f"{P}/{d}", exist_ok=True)
        except BaseException:
            conn.close()
            raise
        self._conn, self._sftp = conn, sftp

    async def _read_bytes(self, path) -> bytes:
        return (await self._read_range(path))[0]

    async def _read_range(self, path, tail=0, tick=None) -> tuple[bytes, int]:
        """The whole file (or its last `tail` bytes) and its full size. Never returns less without an error:
        asyncssh's own read() takes an early "end of file" from the server as the real end, or fills a gap
        with zeros, and big files then came out short. tick(n) is told of every n bytes that arrived."""
        buf, size, start, todo, stuck = None, 0, 0, [], 0
        while True:
            s = await self._s()
            async with s.open(path, "rb") as f:
                now = (await f.stat()).size or 0
                if buf is None:
                    size, start = now, max(0, now - tail) if tail else 0
                    buf = bytearray(size - start)
                    todo = [(o, min(READ_CHUNK, size - o)) for o in range(start, size, READ_CHUNK)]
                elif now < size:                          # replaced or cut while we were reading
                    raise FileChanged("The file changed while it was being read. Try again.")
                left, queue = [], iter(todo)

                async def worker():
                    for off, n in queue:
                        if left:                          # cut off: don't ask this handle for the rest
                            left.append((off, n))
                            continue
                        while n:
                            data = await f.read(n, off)
                            if not data:
                                left.append((off, n))
                                break
                            buf[off - start:off - start + len(data)] = data
                            off, n = off + len(data), n - len(data)
                            self._last_use = _now()       # a long download isn't an idle connection
                            if tick:
                                tick(len(data))
                jobs = [asyncio.ensure_future(worker()) for _ in range(min(READ_PARALLEL, len(todo)))]
                try:
                    await asyncio.gather(*jobs)
                finally:
                    for j in jobs:
                        j.cancel()
                    await asyncio.gather(*jobs, return_exceptions=True)
            if not left:
                return bytes(buf), size
            stuck = stuck + 1 if sum(n for _, n in left) >= sum(n for _, n in todo) else 0
            if stuck >= 3:
                got = len(buf) - sum(n for _, n in left)
                raise FileChanged(f"The server only sent {got:,} of {len(buf):,} bytes. Try again.")
            todo = sorted(left)                           # reopen the file and fetch what's missing
            if stuck:
                await asyncio.sleep(0.5 * stuck)

    async def _write_bytes(self, path, data: bytes, mode="wb"):
        s = await self._s()
        async with s.open(path, mode) as f:
            await f.write(data)

    # ------------------------------------------------------------------ activity log
    async def _log(self, action: str, **details):
        entry = {"t": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
                 "user": self._user, "action": action, **details}
        month = datetime.date.today().strftime("%Y-%m")
        s = await self._s()
        await s.makedirs(f"{P}/log/{month}", exist_ok=True)
        await self._append(f"{P}/log/{month}/{self._user.lower()}.jsonl",
                           (json.dumps(entry, ensure_ascii=False) + "\n").encode())

    async def _append(self, path, data: bytes):
        """Add to the end of a file. Qonzer's SFTP server empties a file whenever it is opened for
        writing, in append and read/write mode too (tested: tools/sftp_semantics_test.py), so read
        it, add the new part and write the whole file back."""
        try:
            old = await self._read_bytes(path)
        except asyncssh.SFTPNoSuchFile:
            old = b""
        await self._write_bytes(path, old + data)

    def log(self, action: str, **details):
        self.run(self._log(action, **details))

    async def _history(self, months=2) -> list[dict]:
        s = await self._s()
        out = []
        day = datetime.date.today().replace(day=1)
        for _ in range(months):
            folder = f"{P}/log/{day:%Y-%m}"
            try:
                names = [(e.filename, e.attrs.size, e.attrs.mtime) for e in await s.readdir(folder)
                         if e.filename.endswith(".jsonl")]
            except asyncssh.SFTPNoSuchFile:
                names = []
            for n, size, mtime in names:
                path = f"{folder}/{n}"
                hit = self._hist_cache.get(path)
                if not hit or hit[0] != (size, mtime):       # only re-read files that changed
                    rows = []
                    for ln in (await self._read_bytes(path)).decode("utf-8", "replace").splitlines():
                        try:
                            rows.append(json.loads(ln))
                        except ValueError:
                            pass
                    hit = self._hist_cache[path] = ((size, mtime), rows)
                out.extend(hit[1])
            day = (day - datetime.timedelta(days=1)).replace(day=1)
        return sorted(out, key=lambda e: e.get("t", ""), reverse=True)

    def history(self, fresh=False):
        if fresh:
            self._hist_cache.clear()      # re-read every log file
        return self.run(self._history())

    # ------------------------------------------------------------------ browsing
    async def _list(self, path):
        s = await self._s()
        rows = []
        for e in await s.readdir(path or "."):
            if e.filename in (".", ".."):
                continue
            rows.append({"name": e.filename,
                         "dir": e.attrs.type == asyncssh.FILEXFER_TYPE_DIRECTORY,
                         "size": e.attrs.size or 0, "mtime": e.attrs.mtime or 0})
        return sorted(rows, key=lambda r: (not r["dir"], r["name"].lower()))

    def listdir(self, path):
        return self.run(self._list(path))

    async def _stat_fp(self, path) -> dict:
        s = await self._s()
        a = await s.stat(path)
        data = await self._read_bytes(path)
        return {"size": a.size, "mtime": a.mtime, "sha": hashlib.sha256(data).hexdigest()}, data

    # ------------------------------------------------------------------ locks
    async def _lock_info(self, path):
        try:
            return json.loads(await self._read_bytes(f"{P}/locks/{_file_id(path)}.lock"))
        except (asyncssh.SFTPNoSuchFile, ValueError):
            return None

    async def _acquire(self, path, take_over=False):
        lock = f"{P}/locks/{_file_id(path)}.lock"
        mine = {"user": self._user, "file": path, "since": _now(),
                "expires": _now() + settings.LOCK_SECONDS}
        for _ in range(2):
            try:
                await self._write_bytes(lock, json.dumps(mine).encode(), "xb")   # only if absent
                return None
            except (asyncssh.SFTPFailure, asyncssh.SFTPFileAlreadyExists):
                held = await self._lock_info(path)
                if held and held.get("user", "").lower() == self._user.lower():
                    await self._write_bytes(lock, json.dumps(mine).encode())
                    return None
                if held and held.get("expires", 0) > _now() and not take_over:
                    return held
                s = await self._s()
                await s.remove(lock)
                if take_over and held:
                    await self._log("lock-takeover", file=path, from_user=held.get("user"))
        return await self._lock_info(path)

    def renew(self, path):
        async def go():
            held = await self._lock_info(path)
            if not held or held.get("user", "").lower() != self._user.lower():
                return False
            held["expires"] = _now() + settings.LOCK_SECONDS
            await self._write_bytes(f"{P}/locks/{_file_id(path)}.lock", json.dumps(held).encode())
            return True
        return self.run(go())

    def release(self, path):
        async def go():
            held = await self._lock_info(path)
            if held and held.get("user", "").lower() == self._user.lower():
                s = await self._s()
                await s.remove(f"{P}/locks/{_file_id(path)}.lock")
        self.run(go())

    def locks(self) -> list[dict]:
        async def go():
            s = await self._s()
            out = []
            for e in await s.readdir(f"{P}/locks"):
                if e.filename.endswith(".lock"):
                    try:
                        info = json.loads(await self._read_bytes(f"{P}/locks/{e.filename}"))
                        if info.get("expires", 0) > _now():
                            out.append(info)
                    except (ValueError, asyncssh.SFTPError):
                        pass
            return out
        return self.run(go())

    # ------------------------------------------------------------------ open / save
    def open(self, path, take_over=False) -> dict:
        async def go():
            if ((await (await self._s()).stat(path)).size or 0) > MAX_EDIT_BYTES:
                data, size = await self._read_range(path, TAIL_BYTES)
                if b"\0" in data:
                    raise RuntimeError("Not a text file.")
                if len(data) < size:
                    data = data[data.find(b"\n") + 1:]    # start on a whole line
                return {"path": path, "text": data.decode("utf-8", "replace"), "fp": None, "locked_by": None,
                        "json_ok": False, "part": {"size": size, "shown": len(data)}}
            fp, data = await self._stat_fp(path)
            try:
                text = data.decode("utf-8")
            except UnicodeDecodeError:
                raise RuntimeError("Not a text file.") from None
            held = await self._acquire(path, take_over)
            return {"path": path, "text": text, "fp": fp,
                    "locked_by": held.get("user") if held else None,
                    "json_ok": _json_ok(path, text)}
        return self.run(go())

    def save(self, path, text, fp, note="", info=None) -> dict:
        """info: a dict to receive {"changes", "backup"}; when given, the caller writes the log entry."""
        async def go():
            held = await self._lock_info(path)
            if not held or held.get("user", "").lower() != self._user.lower():
                raise Conflict("You don't hold the edit lock any more (someone took over?). "
                               "Copy your changes, reopen the file and try again.")
            cur_fp, cur = await self._stat_fp(path)
            if cur_fp["sha"] != fp["sha"]:
                raise Conflict("The file changed on the server since you opened it. "
                               "Not saved. Reopen it to see the new version.")
            if path.lower().endswith(".json") and _json_ok(path, cur.decode("utf-8", "replace")):
                json.loads(text)   # raises ValueError -> shown to the person, nothing written
            stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
            bdir = f"{P}/backups/{_file_id(path)}"
            s = await self._s()
            await s.makedirs(bdir, exist_ok=True)
            backup, n = f"{bdir}/{stamp}-{self._user.lower()}", 1
            while await self._exists(backup):          # two saves in the same second keep both backups
                n += 1
                backup = f"{bdir}/{stamp}-{self._user.lower()}-{n}"
            await self._write_bytes(backup, cur)
            tmp = path + ".panel-tmp"
            new = text.encode("utf-8")
            await self._write_bytes(tmp, new)
            await s.remove(path)          # Rebex has no atomic replace
            await s.rename(tmp, path)
            try:                          # exact copy of the result, so the audit log can show this one change
                await self._write_bytes(backup + ".after", new)
            except asyncssh.SFTPError:
                pass
            new_fp, _ = await self._stat_fp(path)
            old_text = cur.decode("utf-8", "replace")
            try:
                changes = json_changes(json.loads(old_text), json.loads(text)) if path.lower().endswith(".json") else None
            except ValueError:
                changes = None
            if changes is None:
                changes = text_changes(old_text, text)
            if info is not None:
                info.update(changes=changes, backup=backup)
            else:
                await self._log("save", file=path, note=note, bytes_before=len(cur), bytes_after=len(new),
                                backup=backup, changes=changes)
            return new_fp
        return self.run(go())

    def backups(self, path) -> list[str]:
        async def go():
            s = await self._s()
            try:
                return sorted((e.filename for e in await s.readdir(f"{P}/backups/{_file_id(path)}")
                               if e.filename not in (".", "..") and not e.filename.endswith(".after")), reverse=True)
            except asyncssh.SFTPNoSuchFile:
                return []
        return self.run(go())

    def after_text(self, path, name):
        """The copy of the file kept right after the save whose backup is `name` (None for older saves)."""
        try:
            return self.backup_text(path, name + ".after")
        except asyncssh.SFTPNoSuchFile:
            return None

    def backup_text(self, path, name) -> str:
        return self.run(self._read_bytes(f"{P}/backups/{_file_id(path)}/{name}")).decode("utf-8", "replace")


    # ------------------------------------------------------------------ file actions (v0.3)
    def _guard(self, path):
        p = path.strip("/")
        if not p or "/" not in p and p == settings.SERVER_DIR.strip("/"):
            raise RuntimeError("Can't change the server's top folder.")
        if p == P.strip("/") or p.startswith(P.strip("/") + "/"):
            raise RuntimeError("The panel/ folder holds the team's shared panel data. It can't be changed from here.")

    async def _not_locked_by_other(self, path):
        held = await self._lock_info(path)
        if held and held.get("expires", 0) > _now() and held.get("user", "").lower() != self._user.lower():
            raise Conflict(f"{held.get('user')} has {posixpath.basename(path)} open. Ask them to close it first.")

    async def _exists(self, path) -> bool:
        s = await self._s()
        try:
            await s.stat(path)
            return True
        except asyncssh.SFTPNoSuchFile:
            return False

    def new_file(self, path, text=""):
        self._guard(path)

        async def go():
            if await self._exists(path):
                raise RuntimeError(f"{posixpath.basename(path)} already exists.")
            await self._write_bytes(path, text.encode("utf-8"))
            await self._log("new-file", file=path)
        self.run(go())

    def new_folder(self, path):
        self._guard(path)

        async def go():
            if await self._exists(path):
                raise RuntimeError(f"{posixpath.basename(path)} already exists.")
            s = await self._s()
            await s.mkdir(path)
            await self._log("new-folder", file=path)
        self.run(go())

    def rename(self, src, dst):
        if src.strip("/") == settings.SERVER_CONFIG:
            raise RuntimeError("server_config.json can't be renamed: the server needs it.")
        self._guard(src)
        self._guard(dst)

        async def go():
            await self._not_locked_by_other(src)
            if await self._exists(dst):
                raise RuntimeError(f"{posixpath.basename(dst)} already exists there.")
            s = await self._s()
            await s.rename(src, dst)
            await self._log("rename", file=src, to=dst)
        self.run(go())

    def delete(self, path):
        """Files go to panel/trash first (a copy you can get back); folders must be empty."""
        self._guard(path)
        if path.strip("/") == settings.SERVER_CONFIG:
            raise RuntimeError("server_config.json can't be deleted: the server needs it.")

        async def go():
            s = await self._s()
            a = await s.stat(path)
            if a.type == asyncssh.FILEXFER_TYPE_DIRECTORY:
                if [e for e in await s.readdir(path) if e.filename not in (".", "..")]:
                    raise RuntimeError("The folder isn't empty. Delete what's inside first.")
                await s.rmdir(path)
                await self._log("delete", file=path, folder=True)
                return ""
            await self._not_locked_by_other(path)
            stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
            keep = f"{P}/trash/{stamp}-{self._user.lower()}__{_file_id(path)}"
            await s.makedirs(f"{P}/trash", exist_ok=True)
            await self._write_bytes(keep, await self._read_bytes(path))
            await s.remove(path)
            await self._log("delete", file=path, kept=keep)
            return keep
        return self.run(go())

    def upload(self, folder, name, data: bytes):
        path = f"{folder.rstrip('/')}/{name}"
        self._guard(path)

        async def go():
            await self._not_locked_by_other(path)
            s = await self._s()
            if await self._exists(path):
                stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
                bdir = f"{P}/backups/{_file_id(path)}"
                await s.makedirs(bdir, exist_ok=True)
                await self._write_bytes(f"{bdir}/{stamp}-{self._user.lower()}", await self._read_bytes(path))
                await s.remove(path)
            await self._write_bytes(path, data)
            await self._log("upload", file=path, bytes=len(data))
        self.run(go(), timeout=600)
        return path

    def trash(self) -> list[dict]:
        """Deleted files, newest first, with where they came from (taken from the activity log when possible)."""
        async def go():
            s = await self._s()
            try:
                entries = [e for e in await s.readdir(f"{P}/trash") if e.filename not in (".", "..")]
            except asyncssh.SFTPNoSuchFile:
                return []
            origin = {e.get("kept"): e.get("file") for e in await self._history(months=12) if e.get("action") == "delete" and e.get("kept")}
            out = []
            for e in entries:
                m = re.match(r"^(\d{8}-\d{6})-(.+?)__(.+)$", e.filename)
                if not m:
                    continue
                keep = f"{P}/trash/{e.filename}"
                out.append({"name": e.filename, "stamp": m.group(1), "user": m.group(2), "size": e.attrs.size or 0,
                            "path": origin.get(keep) or m.group(3).replace("__", "/")})
            return sorted(out, key=lambda r: r["stamp"], reverse=True)
        return self.run(go())

    def restore(self, name, replace=False) -> dict:
        """Put a trashed file back where it was. If a file is there now, it is only replaced when asked (and backed up)."""
        if "/" in name or name in (".", ".."):
            raise RuntimeError("Bad trash entry.")
        item = next((t for t in self.trash() if t["name"] == name), None)
        if not item:
            raise RuntimeError("That file isn't in the trash any more.")
        path = item["path"]
        self._guard(path)

        async def go():
            s = await self._s()
            keep = f"{P}/trash/{name}"
            if await self._exists(path):
                if not replace:
                    return {"exists": True, "path": path}
                await self._not_locked_by_other(path)
                stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
                bdir = f"{P}/backups/{_file_id(path)}"
                await s.makedirs(bdir, exist_ok=True)
                await self._write_bytes(f"{bdir}/{stamp}-{self._user.lower()}", await self._read_bytes(path))
                await s.remove(path)
            folder = posixpath.dirname(path)
            if not await self._exists(folder):   # the server refuses mkdir on folders that already exist at the top
                await s.makedirs(folder, exist_ok=True)
            await self._write_bytes(path, await self._read_bytes(keep))
            await s.remove(keep)
            await self._log("restore", file=path, replaced=bool(replace))
            return {"exists": False, "path": path}
        return self.run(go())

    def read_raw(self, path) -> bytes:
        return self.run(self._read_bytes(path), timeout=1800)

    # ------------------------------------------------------------------ fresh start (scenario saves)
    async def _save_folders(self, guid: str) -> list[str]:
        s = await self._s()
        if not guid or not await self._exists(SAVE_ROOT):
            return []
        return sorted(e.filename for e in await s.readdir(SAVE_ROOT)
                      if e.filename.upper().startswith(guid + "-"))

    def save_info(self, scenario: str) -> dict:
        """The scenario's save folders on the server: how many save points, and the newest one's time."""
        guid = scenario_guid(scenario)

        async def go():
            s = await self._s()
            folders, points, newest, newest_path = await self._save_folders(guid), 0, 0, ""
            for f in folders:
                for pt in await s.readdir(f"{SAVE_ROOT}/{f}"):
                    if not pt.filename.startswith("playthrough"):
                        continue
                    for e in await s.readdir(f"{SAVE_ROOT}/{f}/{pt.filename}"):
                        if e.filename.startswith("savepoint"):
                            points += 1
                            if (e.attrs.mtime or 0) >= newest:
                                newest, newest_path = e.attrs.mtime or 0, f"{SAVE_ROOT}/{f}/{pt.filename}/{e.filename}"
            size = await self._tree_size(newest_path) if newest_path else 0
            stamp = datetime.datetime.fromtimestamp(newest).astimezone().isoformat(timespec="seconds") if newest else ""
            return {"guid": guid, "folders": folders, "points": points, "newest": stamp, "newest_bytes": size}
        return self.run(go())

    async def _tree_size(self, path: str, depth: int = 3) -> int:
        s = await self._s()
        total = 0
        for e in await s.readdir(path):
            if e.filename in (".", ".."):
                continue
            if e.attrs.type == asyncssh.FILEXFER_TYPE_DIRECTORY:
                if depth > 0:
                    total += await self._tree_size(f"{path}/{e.filename}", depth - 1)
            else:
                total += e.attrs.size or 0
        return total

    def persistence_log(self, max_bytes=400_000) -> dict:
        """[PERSISTENCE] lines from the end of the newest console.log: errors, and the last restore/save."""
        async def go():
            s = await self._s()
            dirs = sorted(e.filename for e in await s.readdir(settings.LOGS_DIR) if e.filename.startswith("logs_"))
            if not dirs:
                return {"file": "", "errors": [], "restored": False, "last_save": ""}
            path = f"{settings.LOGS_DIR}/{dirs[-1]}/console.log"
            size = (await s.stat(path)).size or 0
            async with s.open(path, "rb") as f:
                await f.seek(max(0, size - max_bytes))
                text = (await f.read()).decode("utf-8", "replace")
            lines = [ln.strip() for ln in text.splitlines() if "PERSISTENCE" in ln]
            errors = [ln for ln in lines if "(E)" in ln or "No progress will be saved" in ln][-5:]
            saves = [ln for ln in lines if "Save completed successfully" in ln]
            return {"file": dirs[-1], "errors": errors, "restored": any("Session restored" in ln for ln in lines),
                    "last_save": saves[-1][:12].strip() if saves else ""}
        return self.run(go())

    # ------------------------------------------------------------------ script budget
    async def _read_part(self, f, off, n) -> bytes:
        buf, starts = bytearray(n), iter(range(0, n, READ_CHUNK))

        async def worker():
            for at in starts:
                end = min(n, at + READ_CHUNK)
                while at < end:
                    data = await f.read(end - at, off + at)
                    if not data:
                        raise FileChanged("The file changed while it was being read. Try again.")
                    buf[at:at + len(data)] = data
                    at += len(data)
                    self._last_use = _now()
        await asyncio.gather(*(worker() for _ in range(min(16, n // READ_CHUNK + 1))))
        return bytes(buf)

    def server_mods(self, ids) -> dict:
        """{GUID: (folder, version)} of the mods downloaded on the server."""
        async def go():
            s, root, out = await self._s(), f"{settings.PROFILE_DIR}/addons", {}
            want = {f.rsplit("_", 1)[-1]: f for f in await s.listdir(root) if f.rsplit("_", 1)[-1] in set(ids)}
            gate = asyncio.Semaphore(8)

            async def one(guid, folder):
                async with gate:
                    try:
                        ver = scriptcost.version_of(await self._read_bytes(f"{root}/{folder}/ServerData.json"))
                    except asyncssh.SFTPError:
                        ver = ""
                    out[guid] = (f"{root}/{folder}", ver)
            await asyncio.gather(*(one(g, f) for g, f in want.items()))
            return out
        return self.run(go(), timeout=120)

    def server_scripts(self, folder) -> list[str]:
        """The script files of one mod on the server, without downloading the rest of its .pak files."""
        async def go():
            s, out = await self._s(), []
            for name in sorted(n for n in await s.listdir(folder) if n.endswith(".pak")):
                async with s.open(f"{folder}/{name}", "rb") as f:
                    size, o, index = (await f.stat()).size or 0, 12, b""
                    while o + 8 <= size:
                        kind, n = struct.unpack(">4sI", await self._read_part(f, o, 8))
                        if kind == b"FILE":
                            index = await self._read_part(f, o + 8, n)
                            break
                        o += 8 + n
                    groups = []                            # neighbours are read together
                    for _, off, packed, real in sorted(scriptcost.pak_index(index), key=lambda x: x[1]) if index else []:
                        if groups and off - groups[-1][1] < READ_CHUNK and off + packed - groups[-1][0] < 1_000_000:
                            groups[-1][1] = max(groups[-1][1], off + packed)
                            groups[-1][2].append((off, packed, real))
                        else:
                            groups.append([off, off + packed, [(off, packed, real)]])
                    for a, b, parts in groups:
                        data = await self._read_part(f, a, b - a)
                        out += [scriptcost.unpack(data[off - a:off - a + packed], real) for off, packed, real in parts]
            return out
        return self.run(go(), timeout=180)

    def last_start(self) -> dict:
        """Did the server's newest start crash while loading its scripts? Then also: which mods are new since the
        last start that worked. {"kind": "" | "limit" | "statics" | "compile", "log", "new": [GUID]}"""
        big, cache = 1_500_000, self._starts           # a log this long is from a server that did start

        async def look(s, name):
            path = f"{settings.LOGS_DIR}/{name}/console.log"
            try:
                size = (await s.stat(path)).size or 0
                hit = cache.get(name)
                if hit and hit[0] == size:
                    return hit[1]
                async with s.open(path, "rb") as f:
                    text = (await self._read_part(f, 0, min(size, big))).decode("utf-8", "replace")
            except (asyncssh.SFTPNoSuchFile, FileChanged):
                return {"kind": "", "started": False, "mods": []}
            r = {**(scriptcost.crash_reason(text) if size <= big else {"kind": ""}),
                 "started": text.count("Module: Game; loaded") >= 2,       # the base game first, then with the mods
                 "mods": scriptcost.loaded_mods(text)}
            cache[name] = (size, r)
            return r

        async def go():
            s = await self._s()
            names = sorted((e.filename for e in await s.readdir(settings.LOGS_DIR) if e.filename.startswith("logs_")),
                           reverse=True)[:12]
            for i, name in enumerate(names):
                if name in cache and cache[name][1]["started"] and not cache[name][1]["kind"]:
                    return {"kind": ""}                    # running: nothing to read again
                r = await look(s, name)
                if r["kind"]:
                    new = []
                    for older in names[i + 1:]:
                        o = await look(s, older)
                        if o["started"] and o["mods"]:
                            new = [g for g in r["mods"] if g not in o["mods"]]
                            break
                    return {"kind": r["kind"], "line": r.get("line", ""), "log": name, "new": new}
                if r["started"] or i:
                    return {"kind": ""}
            return {"kind": ""}                            # the newest one may still be starting: then the one before
        return self.run(go(), timeout=120)

    def archive_save(self, scenario: str) -> list[str]:
        """Move the scenario's save folders to panel/save-archive, so the next start begins fresh.

        A move, not a delete: a folder can be put back by hand, while the server is stopped."""
        guid = scenario_guid(scenario)
        if not guid:
            raise RuntimeError("Couldn't read the scenario ID in server_config.json.")

        async def go():
            s = await self._s()
            stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
            kept = []
            for f in await self._save_folders(guid):
                await s.makedirs(f"{P}/save-archive", exist_ok=True)
                dst = f"{P}/save-archive/{stamp}-{self._user.lower()}__{f}"
                await s.rename(f"{SAVE_ROOT}/{f}", dst)
                kept.append(dst)
            await self._log("fresh-start", scenario=scenario, kept=kept)
            return kept
        return self.run(go(), timeout=120)

    # ------------------------------------------------------------------ server config / console
    def server_config(self) -> dict:
        return json.loads(self.run(self._read_bytes(settings.SERVER_CONFIG)).decode("utf-8-sig"))

    def console_tail(self, max_bytes=60_000) -> dict:
        """New console.log text since the last call (starts with the last ~60 KB)."""
        async def go():
            s = await self._s()
            dirs = sorted(e.filename for e in await s.readdir(settings.LOGS_DIR)
                          if e.filename.startswith("logs_"))
            if not dirs:
                return {"file": "", "text": "", "reset": False}
            path = f"{settings.LOGS_DIR}/{dirs[-1]}/console.log"
            size = (await s.stat(path)).size or 0
            reset = path != self._console["path"] or size < self._console["offset"]
            if reset:
                self._console = {"path": path, "offset": max(0, size - max_bytes)}
            start = self._console["offset"]
            if size <= start:
                return {"file": dirs[-1], "text": "", "reset": reset}
            async with s.open(path, "rb") as f:
                await f.seek(start)
                data = await f.read(min(size - start, 2_000_000))
            self._console["offset"] = start + len(data)
            return {"file": dirs[-1], "text": data.decode("utf-8", "replace"), "reset": reset}
        return self.run(go())


SECRET_KEY = re.compile(r"pass(word)?|secret|token", re.I)
MAX_CHANGES = 80


def _shown(v, path) -> str:
    """A value as the audit log shows it: secrets hidden, long values cut."""
    if SECRET_KEY.search(path.rsplit(".", 1)[-1]):
        return "(hidden)" if v not in (None, "") else "(empty)"
    s = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
    return s if len(s) <= 160 else s[:157] + "…"


def _item_name(x) -> str:
    return str(x.get("name") or x.get("modId") or x.get("id") or "") if isinstance(x, dict) else ""


def json_changes(a, b, path="", out=None) -> list[dict]:
    """What changed between two parsed JSON values: [{"k": path, "from": old, "to": new}, ...].
    Lists of mods (or anything with a name/id) are compared by that name, plain lists by item."""
    out = [] if out is None else out
    if len(out) >= MAX_CHANGES or a == b:
        return out
    if isinstance(a, dict) and isinstance(b, dict):
        for k in list(a) + [k for k in b if k not in a]:
            p = f"{path}.{k}" if path else str(k)
            if k not in b:
                out.append({"k": p, "from": _shown(a[k], p), "to": "(removed)"})
            elif k not in a:
                out.append({"k": p, "from": "(not set)", "to": _shown(b[k], p)})
            else:
                json_changes(a[k], b[k], p, out)
    elif isinstance(a, list) and isinstance(b, list):
        if a and b and all(_item_name(x) for x in a + b):
            ka = {(x.get("modId") or _item_name(x)): x for x in a}
            kb = {(x.get("modId") or _item_name(x)): x for x in b}
            for k, x in ka.items():
                if k not in kb:
                    out.append({"k": f"{path}[{_item_name(x)}]", "from": "(in the list)", "to": "(removed)"})
            for k, x in kb.items():
                if k not in ka:
                    out.append({"k": f"{path}[{_item_name(x)}]", "from": "(not in the list)", "to": "(added)"})
                else:
                    json_changes(ka[k], x, f"{path}[{_item_name(x)}]", out)
            same = [k for k in ka if k in kb]
            if same != [k for k in kb if k in ka]:
                out.append({"k": path, "from": "", "to": "(order changed)"})
        elif all(not isinstance(x, (dict, list)) for x in a + b):
            for x in a:
                if x not in b:
                    out.append({"k": path, "from": _shown(x, path), "to": "(removed)"})
            for x in b:
                if x not in a:
                    out.append({"k": path, "from": "(added)", "to": _shown(x, path)})
            if sorted(map(str, a)) == sorted(map(str, b)):
                out.append({"k": path, "from": "", "to": "(order changed)"})
        elif len(a) == len(b):
            for i, (x, y) in enumerate(zip(a, b)):
                json_changes(x, y, f"{path}[{i}]", out)
        else:
            out.append({"k": path, "from": f"({len(a)} items)", "to": f"({len(b)} items)"})
    else:
        out.append({"k": path or "(whole file)", "from": _shown(a, path), "to": _shown(b, path)})
    return out[:MAX_CHANGES]


def text_changes(old: str, new: str) -> list[dict]:
    """Changed lines of a text file, for the audit log (lines with secrets are hidden)."""
    import difflib
    out = []
    a, b = old.splitlines(), new.splitlines()
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag == "equal":
            continue
        hide = lambda ln: "(hidden)" if SECRET_KEY.search(ln) else (ln if len(ln) <= 160 else ln[:157] + "…")
        out.append({"k": f"line {i1 + 1}" if i2 - i1 <= 1 else f"lines {i1 + 1}-{i2}",
                    "from": "\n".join(hide(x) for x in a[i1:i2][:5]) + (" …" if i2 - i1 > 5 else ""),
                    "to": "\n".join(hide(x) for x in b[j1:j2][:5]) + (" …" if j2 - j1 > 5 else "")})
        if len(out) >= 30:
            break
    return out


def _json_ok(path, text) -> bool:
    if not path.lower().endswith(".json"):
        return False
    try:
        json.loads(text)
        return True
    except ValueError:
        return False


# ====================================================================== v0.2 additions
SAT_STATS = f"{settings.PROFILE_DIR}/profile/ServerAdminTools_Stats.json"
REGISTRY = f"{P}/admins.json"     # who is who: qPanel name -> group, Identity ID


def _sat_players(self) -> dict:
    """{identityId: name} of players online, from Server Admin Tools' stats file (every 30 s)."""
    try:
        data = json.loads(self.run(self._read_bytes(SAT_STATS)).decode("utf-8-sig"))
    except Exception:  # noqa: BLE001 - mod missing or file mid-write: just no IDs
        return {}
    players = data.get("connected_players") or {}
    return {str(k): str(v) for k, v in players.items()} if isinstance(players, dict) else {}


def _edit_server_config(self, change, note: str, info=None) -> dict:
    """Lock, read, change (a function on the parsed JSON), check, back up, save, unlock."""
    path = settings.SERVER_CONFIG
    opened = self.open(path)
    if opened["locked_by"]:
        raise Conflict(f"{opened['locked_by']} is editing the server config right now. Try again later.")
    try:
        cfg = json.loads(opened["text"])
        result = change(cfg)
        text = json.dumps(cfg, indent=4, ensure_ascii=False) + "\n"
        self.save(path, text, opened["fp"], note, info)
        return result
    finally:
        self.release(path)


def _registry(self) -> dict:
    try:
        return json.loads(self.run(self._read_bytes(REGISTRY)).decode("utf-8"))
    except Exception:  # noqa: BLE001 - not created yet
        return {}


def _save_registry(self, reg: dict):
    self.run(self._write_bytes(REGISTRY, json.dumps(reg, indent=2, ensure_ascii=False).encode()))


Files.sat_players = _sat_players
Files.edit_server_config = _edit_server_config
Files.registry = _registry
Files.save_registry = _save_registry


# ====================================================================== v0.3 additions
def _read_json(self, path: str, default):
    """A small shared JSON file under panel/ (missing or broken -> default)."""
    try:
        return json.loads(self.run(self._read_bytes(path)).decode("utf-8-sig"))
    except Exception:  # noqa: BLE001
        return default


def _write_json(self, path: str, data):
    async def go():
        s = await self._s()
        await s.makedirs(posixpath.dirname(path), exist_ok=True)
        tmp = path + ".panel-tmp"
        await self._write_bytes(tmp, json.dumps(data, indent=2, ensure_ascii=False).encode())
        try:
            await s.remove(path)
        except asyncssh.SFTPNoSuchFile:
            pass
        await s.rename(tmp, path)
    self.run(go())


def _presence(self, page: str) -> list[dict]:
    """Say we're here (and on which page); return the others seen in the last 90 s."""
    async def go():
        s = await self._s()
        d = f"{P}/presence"
        await s.makedirs(d, exist_ok=True)
        me = {"user": self._user, "page": page, "t": _now(), "v": __version__}
        await self._write_bytes(f"{d}/{self._user.lower()}.json", json.dumps(me).encode())
        out = []
        for e in await s.readdir(d):
            if e.filename.endswith(".json") and e.filename != f"{self._user.lower()}.json":
                try:
                    info = json.loads(await self._read_bytes(f"{d}/{e.filename}"))
                    if _now() - info.get("t", 0) < 90:
                        out.append(info)
                except (ValueError, asyncssh.SFTPError):
                    pass
        return out
    return self.run(go())


def _read_json_strict(self, path: str):
    """None if the file doesn't exist yet; raises on a connection problem. For read-change-write, where
    mistaking a hiccup for an empty file would wipe what's there."""
    async def go():
        try:
            return json.loads((await self._read_bytes(path)).decode("utf-8-sig"))
        except asyncssh.SFTPNoSuchFile:
            pass
        try:            # a write that stopped between 'remove' and 'rename' leaves only the new copy
            return json.loads((await self._read_bytes(path + ".panel-tmp")).decode("utf-8-sig"))
        except (asyncssh.SFTPNoSuchFile, ValueError):
            return None
    return self.run(go())


def _read_json_dir(self, folder: str) -> dict:
    """{file name: content} for every readable .json in a shared folder."""
    async def go():
        s, out = await self._s(), {}
        try:
            names = [e.filename for e in await s.readdir(folder) if e.filename.endswith(".json")]
        except asyncssh.SFTPNoSuchFile:
            return out
        for n in sorted(names):
            try:
                out[n] = json.loads((await self._read_bytes(f"{folder}/{n}")).decode("utf-8-sig"))
            except (ValueError, asyncssh.SFTPNoSuchFile):     # being replaced right now
                pass
        return out
    return self.run(go())


BACKUP_NAME = re.compile(r"^(\d{8}-\d{6})-(.+?)(?:-\d+)?$")


def _mods_first_seen(self) -> tuple[dict, str]:
    """From the server config backups: ({modId: {"at", "by"}}, date of the oldest backup).
    A backup is the config just before that person's save, so a mod that is missing from one backup and
    there in the next was added by the first one's save. Mods in the oldest backup are older than that."""
    path = settings.SERVER_CONFIG
    names = [n for n in sorted(self.backups(path)) if BACKUP_NAME.match(n)]
    if not names:
        return {}, ""

    async def go():
        gate = asyncio.Semaphore(6)

        async def one(n):
            async with gate:
                try:
                    game = json.loads(await self._read_bytes(f"{P}/backups/{_file_id(path)}/{n}")).get("game") or {}
                    return {m.get("modId") for m in game.get("mods") or [] if isinstance(m, dict)}
                except (ValueError, AttributeError, asyncssh.SFTPNoSuchFile):
                    return None
        now = json.loads(await self._read_bytes(path)).get("game") or {}
        states = await asyncio.gather(*(one(n) for n in names))
        return states, {m.get("modId") for m in now.get("mods") or [] if isinstance(m, dict)}
    states, current = self.run(go(), timeout=300)
    rows = [(n, st) for n, st in zip(names, states) if st is not None]
    if not rows:
        return {}, ""
    when = lambda n: datetime.datetime.strptime(BACKUP_NAME.match(n)[1], "%Y%m%d-%H%M%S").astimezone().isoformat()
    seen, out = set(rows[0][1]), {}
    for i, (n, _) in enumerate(rows):
        after = rows[i + 1][1] if i + 1 < len(rows) else current
        for mid in after - seen:
            out[mid] = {"at": when(n), "by": BACKUP_NAME.match(n)[2]}
        seen |= after
    return out, when(rows[0][0])


Files.mods_first_seen = _mods_first_seen
Files.read_json_strict = _read_json_strict
Files.read_json_dir = _read_json_dir
Files.read_json = _read_json
Files.write_json = _write_json
Files.presence = _presence
