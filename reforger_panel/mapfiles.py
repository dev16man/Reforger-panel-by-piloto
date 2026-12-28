"""The live map's pictures of Everon. They are the game's own, so they are never in the public code: the team shares them
through panel/map/ on the server. A Panelito that has them uploads one package once; the others download it once.

  panel/map/everon-1.zip    the package
  panel/map/everon-1.json   its size and checksum, written last: without it the package doesn't count
"""
import hashlib
import io
import json
import re
import shutil
import threading
import traceback
import zipfile

import asyncssh

from . import settings

FOLDER = f"{settings.PANEL_DIR}/map"
ZIP, INFO = f"{FOLDER}/everon-1.zip", f"{FOLDER}/everon-1.json"
LOCAL = settings.LOCAL_DIR / "map-data"
CORE = ("grid.bin", "vec.json", "sat.webp", "p.webp", "r.webp")
NAME = re.compile(r"[a-z0-9_]{1,20}\.(webp|bin|json)")
MAX_ZIP, MAX_ALL = 60_000_000, 120_000_000
CHUNK = 262_144


def complete(folder) -> bool:
    return all((folder / n).is_file() and (folder / n).stat().st_size for n in CORE)


def pack(folder) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(folder.iterdir()):
            if f.is_file() and NAME.fullmatch(f.name):
                z.write(f, f.name)
    return out.getvalue()


def unpack(data: bytes, folder):
    """Into a new folder first, so a half finished one is never taken for the real one."""
    tmp = folder.with_name(folder.name + ".new")
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        items = z.infolist()
        if any(not NAME.fullmatch(i.filename) for i in items) or sum(i.file_size for i in items) > MAX_ALL:
            raise RuntimeError("The map package on the server has unexpected files in it.")
        for i in items:
            (tmp / i.filename).write_bytes(z.read(i))
    if not complete(tmp):
        raise RuntimeError("The map package on the server is incomplete.")
    folder.mkdir(exist_ok=True)
    for f in sorted(tmp.iterdir(), key=lambda f: f.name in CORE):   # the ones complete() asks for come last
        f.replace(folder / f.name)
    shutil.rmtree(tmp, ignore_errors=True)


class MapFiles:
    def __init__(self, files, page_folder):
        self._files, self._page = files, page_folder
        self._lock = threading.Lock()
        self._busy = self._shared = False
        self._got = self._size = 0
        self._error = ""

    def to_page(self) -> bool:
        """Each update starts with an empty page folder: put the pictures back next to the page."""
        if not complete(LOCAL):
            return False
        self._page.mkdir(exist_ok=True)
        for f in LOCAL.iterdir():
            to = self._page / f.name
            if f.is_file() and not (to.is_file() and to.stat().st_size == f.stat().st_size):
                shutil.copy2(f, to)
        return True

    def state(self) -> dict:
        """Asked by the page until it says ready. Starts the download, or shares our pictures, in the background."""
        with self._lock:
            if self._busy:
                return {"state": "loading", "got": self._got, "size": self._size}
            if self.to_page():
                if not self._shared:
                    self._shared = True
                    threading.Thread(target=self._share, daemon=True).start()
                return {"state": "ready"}
            if self._error:                              # tell it once; the next question tries again
                error, self._error = self._error, ""
                return {"state": "none"} if error == "none" else {"state": "failed", "why": error}
            self._busy, self._got, self._size = True, 0, 0
        threading.Thread(target=self._download, daemon=True).start()
        return {"state": "loading", "got": 0, "size": 0}

    def _info(self) -> dict | None:
        try:
            info = json.loads(self._files.run(self._files._read_bytes(INFO), 60))
            return info if 0 < int(info["size"]) <= MAX_ZIP and info["sha256"] else None
        except (asyncssh.SFTPNoSuchFile, asyncssh.SFTPNoSuchPath, ValueError, KeyError, TypeError):
            return None

    def _download(self):
        error = ""
        try:
            info = self._info()
            if not info:
                error = "none"
            else:
                self._size = info["size"]

                def tick(n):
                    self._got += n
                data, _ = self._files.run(self._files._read_range(ZIP, tick=tick), 3600)
                if hashlib.sha256(data).hexdigest() != info["sha256"]:
                    raise RuntimeError("The map package arrived damaged.")
                unpack(data, LOCAL)
                print(f"[map pictures] downloaded, {len(data):,} bytes", flush=True)
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            error = str(e) or type(e).__name__
        with self._lock:
            self._busy, self._error = False, error

    def _share(self):
        """Only when the server has no finished package yet."""
        try:
            if self._info():
                return
            data = pack(LOCAL)
            self._files.run(self._put(data), 3600)
            print(f"[map pictures] shared with the team, {len(data):,} bytes", flush=True)
        except Exception:  # noqa: BLE001 - our own map works without it; the next start tries again
            traceback.print_exc()

    async def _put(self, data: bytes):
        x = self._files
        s = await x._s()
        await s.makedirs(FOLDER, exist_ok=True)
        tmp = f"{ZIP}.{x.user.lower()}.panel-tmp"
        async with s.open(tmp, "wb") as f:
            for at in range(0, len(data), CHUNK):
                await f.write(data[at:at + CHUNK], at)
                await x._s()                             # a long upload isn't an idle connection
        s = await x._s()
        if (await s.stat(tmp)).size != len(data):
            raise RuntimeError("The map package didn't arrive whole.")
        if await x._exists(ZIP):                         # left by an upload that never finished
            await s.remove(ZIP)
        await s.rename(tmp, ZIP)
        await x._write_bytes(INFO, json.dumps({"size": len(data), "sha256": hashlib.sha256(data).hexdigest()}).encode())
