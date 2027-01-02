"""The Music page: songs for the Piloto Music Radio mod. Every folder in profile/RadioChannels is one channel.
Songs next to those folders are in no channel (channel "" here): the radio only plays them when someone picks them.

The game only plays 16-bit WAV. The page (ui/music.js) turns any song into samples with the browser part of
Panelito, hands them over in pieces, and this writes the WAV file and uploads it."""
import asyncio
import base64
import concurrent.futures
import ctypes
import os
import pathlib
import re
import struct
import tempfile
import threading
import time
import traceback
import urllib.parse
import wave

import asyncssh

from . import relay, settings, station

ROOT = f"{settings.PROFILE_DIR}/profile/RadioChannels"
PANEL = f"{settings.PROFILE_DIR}/profile/RadioChannelsPanel"   # orders to the mod and what it tells, see RC_Panel.c
ORDER = "order.txt"                            # in a channel: one file name per line; the rest follows by name
OFF = "off.txt"                                # in ROOT: songs that are switched off, one <channel>/<file name> per line
SHUFFLE = "shuffle.txt"                        # in ROOT: channels that play in a new order every round, one per line
PLAYS = f"{PANEL}/plays"                       # one file a day from the mod: <channel>/<song>, listeners, seconds, picked, skipped
MOVED = f"{PANEL}/moved.txt"                   # renamed and moved songs, so what was counted follows them: day, old, new
SONGS = (".wav", ".mp3", ".ogg", ".flac", ".m4a", ".opus", ".aac", ".wma")
MOD = "5B7D2E94A1C3F068"                       # Piloto Music Radio on the Workshop
RATE = 48000
MAX_MINUTES = 75
NO_RELAY = settings.LOCAL_DIR / "no-live-radio"    # this PC does not send live stations
BLOCK, PARALLEL = 32_768, 8                    # more at once makes every other request of Panelito wait on a slow line
_BAD = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
_DEVICE = re.compile(r"(con|prn|aux|nul|com\d|lpt\d)(\..*)?", re.I)


def clean(name, what="song") -> str:
    """A name Windows and the game can use for a file or folder."""
    out = re.sub(r"\s+", " ", _BAD.sub(" ", str(name))).strip(" .")[:80].strip(" .")
    if not out or _DEVICE.fullmatch(out):
        raise RuntimeError(f"Give the {what} another name.")
    return out


def memory(minutes: float) -> int:
    """Bytes to convert a song: an hour took 4.3 GB when measured; some is left for everything else."""
    return int((300 + 75 * minutes) * 1e6)


def free_memory() -> int:
    class Status(ctypes.Structure):
        _fields_ = [("size", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(n, ctypes.c_ulonglong) for n in "abcdefg"]
    m = Status()
    m.size = ctypes.sizeof(m)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    return m.b


def probe(head: bytes, size: int) -> dict:
    """{"seconds", "problem"} from the first bytes of a WAV file; the same rules as in the mod."""
    if size < 44:
        return {"seconds": 0, "problem": "Not completely uploaded"}
    if head[:4] != b"RIFF" or head[8:12] != b"WAVE":
        return {"seconds": 0, "problem": "Not a real WAV file"}
    at, fmt = 12, None
    while at + 8 <= len(head):
        kind, n = head[at:at + 4], struct.unpack_from("<I", head, at + 4)[0]
        at += 8
        if kind == b"fmt " and at + 16 <= len(head):
            fmt = struct.unpack_from("<HHIIHH", head, at)
        elif kind == b"data":
            if not fmt:
                break
            form, channels, rate, per_second, _, bits = fmt
            if form != 1 or bits != 16 or channels not in (1, 2) or not 8000 <= rate <= 48000:
                return {"seconds": 0, "problem": "Must be 16-bit WAV. Add the song here to convert it"}
            if n > size - at:
                return {"seconds": 0, "problem": "Not completely uploaded"}
            return {"seconds": (n or size - at) // (per_second or 1), "problem": "", "at": at, "rate": rate, "channels": channels}
        at += n + (n & 1)
    return {"seconds": 0, "problem": "Has no sound that can be read"}


TELL = {"set": [], "rule": ["radios (0 allowed, 1 headphones only, 2 blocked)", "most volume", "longest range", "limits removed", "given a radio", "approved", "priority"],
        "radio": ["on", "loudspeaker", "volume", "range", "channel", "song", "song step", "channel step", "removed", "stays after a restart", "can't be picked up", "can't be changed"]}


def parse_radios(text: str) -> dict | None:
    """None when the file was caught half written."""
    rows = [line.split("\t") for line in text.replace("\r", "").split("\n") if line]
    if len(rows) < 2 or rows[0][0] != "radios" or rows[-1] != ["end", rows[0][-1]]:
        return None
    out = {"count": rows[0][1], "settings": [], "radios": [], "players": [], "lines": [], "air": []}
    for r in rows[1:-1]:
        if r[0] == "set" and len(r) >= 8:
            out["settings"].append({**dict(zip(("id", "value", "min", "max", "step"), map(int, r[1:6]))), "title": r[6], "text": r[7]})
        elif r[0] == "radio" and len(r) >= 13:
            out["radios"].append({"id": int(r[1]), "on": r[2] == "1", "loud": r[3] == "1", "switch": r[4] == "1", "waiting": r[5] == "1",
                                  "volume": int(r[6]), "range": int(r[7]), "channel": r[8], "song": r[9], "plays": r[10], "owner": r[11], "user": r[12],
                                  **dict(zip(("stay", "fixed", "locked"), (x == "1" for x in (r[13:16] + ["0"] * 3)[:3])))})
        elif r[0] == "player" and len(r) >= 9:
            out["players"].append({"id": r[1], "here": r[2] == "1", "mode": int(r[3]), "volume": int(r[4]), "range": int(r[5]),
                                   "approved": r[6] == "1", "may": r[7] == "1", "name": r[8], "priority": r[9:10] == ["1"]})
        elif r[0] == "air" and len(r) >= 4:
            out["air"].append({"channel": r[1], "title": r[2], "ears": int(r[3])})
        elif r[0] == "line" and len(r) >= 5:
            out["lines"].append({"warn": r[1] == "1", "head": r[2] == "1", "label": r[3], "value": r[4]})
    return out


def parse_plays(text: str) -> dict:
    """{song: [listeners, seconds, picked, skipped]} of one day."""
    out = {}
    for line in text.replace("\r", "").split("\n"):
        r = line.split("\t")
        if len(r) >= 5 and all(x.isdigit() for x in r[1:5]):
            out[r[0]] = [int(x) for x in r[1:5]]
    return out


def follow(song: str, day: str, moved: list) -> str:
    """The name a song has today; moved is [(day, old, new)], oldest first. A channel ends with a /."""
    for when, old, new in moved:
        if day <= when:
            if song == old:
                song = new
            elif old.endswith("/") and song.startswith(old):
                song = new + song[len(old):]
    return song


async def patient(act, *args):
    """Renames or deletes; the game has a song open for a moment every time it reads a piece of it."""
    for wait in (.3, .5, 1, 1.5, 0):
        try:
            return await act(*args)
        except asyncssh.SFTPNoSuchFile as e:
            raise RuntimeError("It isn't there any more. Press Refresh.") from e
        except (asyncssh.SFTPPermissionDenied, asyncssh.SFTPFailure) as e:
            if not wait:
                raise RuntimeError("The server is using this right now. Try again in a moment.") from e
            await asyncio.sleep(wait)


class Music:
    def __init__(self, files):
        self._files = files
        self._relay = relay.Relay(files)       # feeds live stations while someone in the game listens
        self._relay.allowed = not NO_RELAY.exists()
        self._lock = threading.Lock()
        self._jobs: dict[int, dict] = {}       # number -> song that is being received or uploaded
        self._next = 1
        self._dir = None
        self._sender = None
        self._heads: dict[tuple, dict] = {}    # (path, size, time) -> probe()
        self._watched, self._count, self._seen = 0.0, None, 0.0
        self._radios = {}
        self._days: dict[tuple, dict] = {}     # (file, size, time) -> parse_plays()

    # ------------------------------------------------------------------ what is on the server
    def overview(self) -> dict:
        async def go():
            s = await self._files._s()
            try:
                entries = await s.readdir(ROOT)
            except asyncssh.SFTPNoSuchFile:
                return {"ready": False, "channels": [{"name": "", "songs": []}], "stations": [], "send": self._relay.allowed}
            folders = sorted((e.filename for e in entries if e.filename not in (".", "..")
                              and e.attrs.type == asyncssh.FILEXFER_TYPE_DIRECTORY), key=str.lower)
            rows = await asyncio.gather(*(s.readdir(f"{ROOT}/{f}") for f in folders))
            folders.append("")
            rows.append([e for e in entries if e.filename.lower().endswith(SONGS)])
            gate, out, off = asyncio.Semaphore(8), [], set(await self._off())
            mixed = set(await self._lines(f"{ROOT}/{SHUFFLE}"))

            async def one(folder, e):
                size, name = e.attrs.size or 0, e.filename
                if name.lower() == ORDER:
                    return None
                row = {"name": name, "size": size, "seconds": 0, "off": self._id(folder, name) in off, "problem": "Must be WAV. Add the song here to convert it"}
                if not name.lower().endswith(".wav"):
                    return row
                key = (self._path(folder, name), size, e.attrs.mtime)
                if key not in self._heads:
                    async with gate:
                        try:
                            async with s.open(key[0], "rb") as h:
                                self._heads[key] = probe(await h.read(4096, 0), size)
                        except asyncssh.SFTPError:
                            return {**row, "problem": "Can't be read right now"}
                return {**row, **{k: self._heads[key][k] for k in ("seconds", "problem")}}
            for f, r in zip(folders, rows):
                songs = await asyncio.gather(*(one(f, e) for e in r if e.attrs.type != asyncssh.FILEXFER_TYPE_DIRECTORY
                                               and not e.filename.endswith(".part")))
                order = []
                if any(e.filename.lower() == ORDER for e in r):
                    order = await self._order(f)
                place = {n: i for i, n in reversed(list(enumerate(order)))}
                out.append({"name": f, "shuffle": f in mixed, "songs": sorted((x for x in songs if x), key=lambda x: (
                    place.get(x["name"], len(order)), x["name"].lower()))})
            rows = relay.parse_stations("\n".join(await self._lines(relay.STATIONS)))
            self._relay.stations = rows
            return {"ready": True, "channels": out, "stations": rows, "send": self._relay.allowed}
        return self._files.run(go())

    async def _lines(self, path) -> list[str]:
        try:
            text = (await self._files._read_bytes(path)).decode("utf-8", "replace")
        except asyncssh.SFTPNoSuchFile:
            return []
        return [line.strip() for line in text.splitlines() if line.strip()]

    async def _order(self, channel) -> list[str]:
        return await self._lines(f"{ROOT}/{channel}/{ORDER}") if channel else []

    # ------------------------------------------------------------------ songs that are switched off
    @staticmethod
    def _id(channel, song) -> str:
        return f"{channel}/{song}" if channel else song

    async def _off(self) -> list[str]:
        return await self._lines(f"{ROOT}/{OFF}")

    async def _change_off(self, change):
        """change(line) returns the new line, or None to take it out."""
        old = await self._off()
        new = [x for x in map(change, old) if x]
        if new != old:
            await self._files._write_bytes(f"{ROOT}/{OFF}", "".join(f"{n}\r\n" for n in new).encode("utf-8"))

    def set_off(self, channel, songs, off):
        for n in songs:
            self._path(channel, n)
            if not n or "\n" in n or "\r" in n:
                raise RuntimeError("Bad name.")
        ids = [self._id(channel, n) for n in songs]

        async def go():
            old = await self._off()
            new = [x for x in old if x not in ids] + (ids if off else [])
            await self._files._write_bytes(f"{ROOT}/{OFF}", "".join(f"{n}\r\n" for n in new).encode("utf-8"))
            await self._done("music-off" if off else "music-on", channel=channel or "No channel", songs=", ".join(songs)[:300])
        self._files.run(go())

    # ------------------------------------------------------------------ shuffled channels
    async def _change_shuffle(self, change):
        old = await self._lines(f"{ROOT}/{SHUFFLE}")
        new = change(old)
        if new != old:
            await self._files._write_bytes(f"{ROOT}/{SHUFFLE}", "".join(f"{n}\r\n" for n in new).encode("utf-8"))

    def set_shuffle(self, channel, on):
        if not channel:
            raise RuntimeError("Only channels can be shuffled.")
        self._path(channel)

        async def go():
            await self._change_shuffle(lambda old: [x for x in old if x != channel] + ([channel] if on else []))
            await self._done("music-shuffle", channel=channel, on="on" if on else "off")
        self._files.run(go())

    # ------------------------------------------------------------------ live stations
    async def _station_called(self, name) -> bool:
        rows = relay.parse_stations("\n".join(await self._lines(relay.STATIONS)))
        return any(s["name"].lower() == name.lower() for s in rows)

    async def _change_stations(self, change):
        old = relay.parse_stations("\n".join(await self._lines(relay.STATIONS)))
        new = change(old)
        await self._files._write_bytes(relay.STATIONS, "".join(f"{s['name']}\t{s['url']}\t{s['id']}\r\n" for s in new).encode("utf-8"))
        self._relay.stations = new
        self._relay.look()

    def station_add(self, rows) -> dict:
        """Listens to each first, so a dead address never gets into the radio. rows: [{"name", "url"}], name "" = what the
        station calls itself. {"added": [{"name", "url", "id"}], "failed": [{"url", "error"}]}"""
        rows, failed, fine = [(str(r.get("name") or ""), str(r.get("url") or "").strip()) for r in rows][:50], [], []

        def look(row):
            name, url = row
            try:
                if len(url) > 500 or re.search(r"\s", url):
                    raise RuntimeError("This address can't be used.")
                about = station.check(url)
                host = re.sub(r"^www\.", "", urllib.parse.urlsplit(url).hostname or "")
                return {"name": clean(name or about["name"] or host, "station"), "url": url}
            except RuntimeError as e:
                return {"url": url, "error": str(e)}
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                return {"url": url, "error": "This station can't be used."}
        with concurrent.futures.ThreadPoolExecutor(6) as pool:
            for r in pool.map(look, dict.fromkeys(rows)):
                (failed if "error" in r else fine).append(r)
        added = self._put_stations(fine, failed) if fine else []
        return {"added": added, "failed": failed}

    def station_restore(self, rows):
        """Undo of station_delete."""
        good = []
        for r in rows[:200]:
            name, url, key = clean(r["name"], "station"), str(r["url"]).strip(), str(r["id"])
            if not re.fullmatch(r"[0-9a-f]{8}", key) or not re.fullmatch(r"https?://\S{1,490}", url):
                raise RuntimeError("This station can't be put back. Add it again.")
            good.append({"name": name, "url": url, "id": key, "at": max(0, int(r.get("at") or 0))})
        self._put_stations(good, [])

    def _put_stations(self, rows, failed) -> list[dict]:
        added = []

        async def go():
            s = await self._files._s()
            if not await self._files._exists(ROOT):
                await s.mkdir(ROOT)
            folders = {e.filename.lower() for e in await s.readdir(ROOT)}

            def change(old):
                out = list(old)
                for r in sorted(rows, key=lambda r: r.get("at", 0)):
                    if twin := next((x for x in out if x["url"] == r["url"] or x["id"] == r.get("id")), None):
                        failed.append({"url": r["url"], "error": f"This station is already there, as {twin['name']}."})
                        continue
                    taken, name, n = folders | {x["name"].lower() for x in out}, r["name"], 2
                    while name.lower() in taken:
                        name, n = f"{r['name'][:76]} {n}", n + 1
                    new = {"name": name, "url": r["url"], "id": r.get("id") or os.urandom(4).hex()}
                    out.insert(r.get("at", len(out)), new)
                    added.append(new)
                return out
            await self._change_stations(change)
            if added:
                await self._done("music-station", station=", ".join(x["name"] for x in added)[:300], **({"url": added[0]["url"]} if len(added) == 1 else {}))
        self._files.run(go())
        return added

    def station_rename(self, key, name) -> str:
        name = clean(name, "station")

        async def go():
            if await self._files._exists(f"{ROOT}/{name}"):
                raise RuntimeError(f"There is already a channel called {name}.")
            was = []

            def change(rows):
                if any(r["name"].lower() == name.lower() and r["id"] != key for r in rows):
                    raise RuntimeError(f"There is already a station called {name}.")
                was.extend(r["name"] for r in rows if r["id"] == key)
                return [{**r, "name": name} if r["id"] == key else r for r in rows]
            await self._change_stations(change)
            if not was:
                raise RuntimeError("This station isn't there any more. Press Refresh.")
            await self._follow([(was[0] + "/", name + "/")])
            await self._done("music-rename", channel=was[0], to=name)
        self._files.run(go())
        return name

    def station_delete(self, keys) -> list[dict]:
        """Returns what station_restore needs to put them back."""
        was = []

        async def go():
            def change(rows):
                was.extend({**r, "at": n} for n, r in enumerate(rows) if r["id"] in keys)
                return [r for r in rows if r["id"] not in keys]
            await self._change_stations(change)
            if was:
                await self._done("music-delete", channel=", ".join(r["name"] for r in was)[:300])
        self._files.run(go())
        return was

    def station_state(self) -> dict:
        return {"rows": self._relay.state(), "send": self._relay.allowed}

    def station_send(self, on):
        """May this PC feed stations?"""
        if on:
            NO_RELAY.unlink(missing_ok=True)
        else:
            NO_RELAY.parent.mkdir(parents=True, exist_ok=True)
            NO_RELAY.write_text("")
        self._relay.allowed = bool(on)
        self._relay.look()

    # ------------------------------------------------------------------ what people listen to
    async def _follow(self, pairs):
        """Remembers new names. Without the mod there is nothing counted yet, and no folder."""
        try:
            try:
                old = await self._files._read_bytes(MOVED)
            except asyncssh.SFTPNoSuchFile:
                old = b""
            day = time.strftime("%Y-%m-%d", time.gmtime())
            await self._files._write_bytes(MOVED, old + "".join(f"{day}\t{a}\t{b}\n" for a, b in pairs).encode("utf-8"))
        except (asyncssh.SFTPError, OSError, RuntimeError):
            pass

    def plays(self, days) -> dict:
        days = max(1, min(90, int(days)))
        since = time.strftime("%Y-%m-%d", time.gmtime(time.time() - (days - 1) * 86400))

        async def go():
            s = await self._files._s()
            try:
                entries = await s.readdir(PLAYS)
            except asyncssh.SFTPNoSuchFile:
                return {"ready": False, "songs": {}, "since": ""}
            files = sorted((e for e in entries if re.fullmatch(r"\d{4}-\d\d-\d\d\.txt", e.filename)), key=lambda e: e.filename)
            moved = [tuple(r) for r in (x.split("\t") for x in await self._lines(MOVED)) if len(r) == 3]
            gate, out = asyncio.Semaphore(8), {}

            async def one(e):
                key = (e.filename, e.attrs.size, e.attrs.mtime)
                if key not in self._days:
                    async with gate:
                        self._days[key] = parse_plays((await self._files._read_bytes(f"{PLAYS}/{e.filename}")).decode("utf-8", "replace"))
                return e.filename[:10], self._days[key]
            for day, songs in await asyncio.gather(*(one(e) for e in files if e.filename[:10] >= since)):
                for name, n in songs.items():
                    row = out.setdefault(follow(name, day, moved), [0, 0, 0, 0])
                    for i, v in enumerate(n):
                        row[i] += v
            return {"ready": True, "songs": out, "since": files[0].filename[:10] if files else ""}
        return self._files.run(go())

    async def _write_order(self, channel, names):
        await self._files._write_bytes(f"{ROOT}/{channel}/{ORDER}", "".join(f"{n}\r\n" for n in names).encode("utf-8"))

    def set_order(self, channel, names):
        self._path(channel)
        for n in names:
            self._path(channel, n)
            if not n or "\n" in n or "\r" in n:
                raise RuntimeError("Bad name.")

        async def go():
            await self._write_order(channel, names)
            await self._done("music-order", channel=channel, songs=len(names))
        self._files.run(go())

    def move(self, channel, songs, to) -> dict:
        """Into another channel, after the songs that are there. What can't be moved stays and is told."""
        if channel == to:
            raise RuntimeError("The songs are in this channel already.")
        pairs = [(n, self._path(channel, n), self._path(to, n)) for n in songs if n]

        async def go():
            s, moved, stay = await self._files._s(), [], []
            for name, old, new in pairs:
                try:
                    if await self._files._exists(new):
                        raise RuntimeError(f"{to or 'No channel'} already has a song with this name.")
                    await patient(s.rename, old, new)
                    moved.append(name)
                except RuntimeError as e:
                    stay.append({"name": name, "error": str(e)})
            order = await self._order(to) if moved else []
            if order:
                await self._write_order(to, [n for n in order if n not in moved] + moved)
            if moved:
                ids = {self._id(channel, n): self._id(to, n) for n in moved}
                await self._change_off(lambda x: ids.get(x, x))
                await self._follow(ids.items())
                await self._done("music-move", channel=channel or "No channel", to=to or "No channel", songs=", ".join(moved)[:300])
            return {"moved": moved, "stay": stay}
        return self._files.run(go(), timeout=300)

    def listen(self, channel, song, second, length=8) -> dict:
        """A few seconds of a song, to play it in Panelito without downloading all of it."""
        path = self._path(channel, song)

        async def go():
            s = await self._files._s()
            async with s.open(path, "rb") as f:
                size = (await f.stat()).size or 0
                head = probe(await f.read(4096, 0), size)
                if head["problem"]:
                    raise RuntimeError("This file can't be played: " + head["problem"][0].lower() + head["problem"][1:])
                step = head["rate"] * head["channels"] * 2
                off = head["at"] + int(max(0, float(second)) * head["rate"]) * head["channels"] * 2
                n = min(int(min(float(length), 20) * step), head["at"] + head["seconds"] * step - off)
                data = await self._files._read_part(f, off, n) if n > 0 else b""
            return {"data": base64.b64encode(data).decode(), "rate": head["rate"], "channels": head["channels"],
                    "seconds": head["seconds"]}
        try:
            return self._files.run(go())
        except asyncssh.SFTPNoSuchFile as e:
            raise RuntimeError("This song isn't there any more. Press Refresh.") from e

    # ------------------------------------------------------------------ radios in the running game
    async def _order_mod(self, lines):
        """The mod looks for *.order once a second. Renamed at the end, so it never finds half a file."""
        s, name = await self._files._s(), f"{PANEL}/{time.time_ns()}"
        await self._files._write_bytes(name + ".part", "".join(line + "\n" for line in lines).encode("utf-8"))
        await patient(s.rename, name + ".part", name + ".order")

    async def _done(self, action, **what):
        """After a change to the songs: the mod looks at once instead of a few seconds later, then the audit log."""
        try:
            await self._files._write_bytes(f"{PANEL}/look.part", b"look\n")
            await (await self._files._s()).rename(f"{PANEL}/look.part", f"{PANEL}/look.order")
        except (asyncssh.SFTPError, OSError, RuntimeError):      # no mod yet, or it is about to look anyway
            pass
        await self._files._log(action, **what)

    def radios(self) -> dict:
        """All radios, players with their limits, settings and status, as the mod last told. It tells only while someone asks."""
        async def go():
            if time.time() - self._watched > 15:
                try:
                    await self._order_mod(["watch"])
                except asyncssh.SFTPNoSuchFile:
                    return None
                self._watched = time.time()
            try:
                return (await self._files._read_bytes(f"{PANEL}/state.txt")).decode("utf-8", "replace")
            except (asyncssh.SFTPError, OSError, RuntimeError):      # not there yet, or being rewritten just now
                return ""
        text = self._files.run(go(), 20)
        if text is None:
            return {"state": "nomod"}
        new = parse_radios(text)
        if new and new["count"] != self._count:
            # the first one may be left over from before: wait for the next
            fresh = self._count is not None
            self._count, self._seen = new["count"], time.time()
            if fresh:
                self._radios = new
        if not self._radios or time.time() - self._seen > 12:
            return {"state": "wait"}
        return {"state": "on", **self._radios}

    def radio_do(self, kind, target, what, value, text=""):
        target, what, value, text = str(target), int(what), int(value), str(text or "")
        if kind not in TELL or any(c in target + text for c in "\t\r\n"):
            raise RuntimeError("Unknown radio action.")
        who = re.sub(r"\s+", " ", str(self._files._user))
        if kind == "set":
            line = ["set", who, str(int(target)), str(value), "-"]
            about = next((s["title"] for s in self._radios.get("settings", []) if s["id"] == int(target)), "a setting")
            told = f"{about}: {value}"
        else:
            line = [kind, who, target, str(what), str(value)] + ([text] if kind == "radio" else [])
            rows = self._radios.get("players" if kind == "rule" else "radios", [])
            about = next((r["name"] if kind == "rule" else r["owner"] for r in rows if str(r["id"]) == target), target)
            told = f"{about}: {TELL[kind][what]} {text.rsplit('/', 1)[-1] or value}"

        async def go():
            await self._order_mod(["\t".join(line)])
            await self._files._log("music-radio", change=told[:300])
        try:
            self._files.run(go())
        except asyncssh.SFTPNoSuchFile as e:
            raise RuntimeError("The server isn't running with the Piloto Music Radio mod yet.") from e

    def _path(self, channel, song="") -> str:
        for part in (channel, song):
            if part in (".", "..") or "/" in part or "\\" in part:
                raise RuntimeError("Bad name.")
        if not channel:
            # the settings of the mod are in this folder too
            if not song.lower().endswith(SONGS):
                raise RuntimeError("Choose a channel first.")
            return f"{ROOT}/{song}"
        return f"{ROOT}/{channel}" + (f"/{song}" if song else "")

    def new_channel(self, name) -> str:
        name = clean(name, "channel")

        async def go():
            s = await self._files._s()
            if not await self._files._exists(ROOT):
                await s.mkdir(ROOT)
            if await self._files._exists(f"{ROOT}/{name}") or await self._station_called(name):
                raise RuntimeError(f"There is already a channel called {name}.")
            await s.mkdir(f"{ROOT}/{name}")
            await self._done("music-channel", channel=name)
        self._files.run(go())
        return name

    def rename(self, channel, song, name) -> str:
        """A channel (song empty) or a song; a song keeps its file type."""
        old = self._path(channel, song)
        name = clean(name, "song" if song else "channel")
        new = name + pathlib.PurePosixPath(song).suffix if song else name
        dst = self._path(channel, new) if song else self._path(new)
        if old == dst:
            return new

        async def go():
            # only the capitals changed: that is the same file for the server
            if old.lower() != dst.lower() and (await self._files._exists(dst) or (not song and await self._station_called(name))):
                raise RuntimeError(f"There is already a {'song' if song else 'channel'} called {name}.")
            await patient((await self._files._s()).rename, old, dst)
            order = await self._order(channel) if song else []
            if song in order:
                await self._write_order(channel, [new if n == song else n for n in order])
            if song:
                await self._change_off(lambda x: self._id(channel, new) if x == self._id(channel, song) else x)
                await self._follow([(self._id(channel, song), self._id(channel, new))])
            else:
                await self._change_off(lambda x: new + x[len(channel):] if x.startswith(channel + "/") else x)
                await self._change_shuffle(lambda old: [new if x == channel else x for x in old])
                await self._follow([(channel + "/", new + "/")])
            await self._done("music-rename", channel=channel or "No channel", **({"song": song} if song else {}), to=new)
        self._files.run(go())
        return new

    def delete(self, channel, song):
        """For good: songs are big, and whoever uploaded one still has it. Channels only when they are empty."""
        path = self._path(channel, song)

        async def go():
            s = await self._files._s()
            if song:
                await patient(s.remove, path)
                await self._change_off(lambda x: None if x == self._id(channel, song) else x)
                await self._done("music-delete", channel=channel or "No channel", song=song)
                return
            left = [e.filename for e in await s.readdir(path) if e.filename not in (".", "..")]
            if [n for n in left if not n.endswith(".part") and n.lower() != ORDER]:
                raise RuntimeError("Delete the songs in this channel first.")
            for n in left:                         # the order, and leftovers of uploads that never finished
                await s.remove(f"{path}/{n}")
            await patient(s.rmdir, path)
            await self._change_shuffle(lambda old: [x for x in old if x != channel])
            await self._done("music-delete", channel=channel)
        self._files.run(go())

    # ------------------------------------------------------------------ a song from the page
    def begin(self, channel, title, channels, rate=RATE) -> int:
        name = clean(title) + ".wav"
        path = self._path(channel, name)
        if int(channels) not in (1, 2) or not 8000 <= int(rate) <= RATE:
            raise RuntimeError("The radio can't play this kind of sound.")
        with self._lock:
            if any(j["channel"] == channel and j["name"].lower() == name.lower() and j["state"] in ("convert", "wait", "send")
                   for j in self._jobs.values()):
                raise RuntimeError("This song is already being uploaded.")

        async def there():
            if not channel and not await self._files._exists(ROOT):
                await (await self._files._s()).mkdir(ROOT)
            return await self._files._exists(path)
        if self._files.run(there()):
            raise RuntimeError("This channel already has a song with this name.")
        with self._lock:
            if self._dir is None:
                self._dir = tempfile.TemporaryDirectory(prefix="panelito-music-", ignore_cleanup_errors=True)
            n, self._next = self._next, self._next + 1
            local = pathlib.Path(self._dir.name) / f"{n}.wav"
            w = wave.open(str(local), "wb")
            w.setnchannels(int(channels))
            w.setsampwidth(2)
            w.setframerate(int(rate))
            self._jobs[n] = {"id": n, "channel": channel, "name": name, "state": "convert", "done": 0, "total": 0,
                             "error": "", "stop": False, "_w": w, "_local": local}
        return n

    def piece(self, n, data):
        """16-bit little-endian samples, base64."""
        j = self._job(n, "convert")
        raw = base64.b64decode(data, validate=True)
        if len(raw) % (2 * j["_w"].getnchannels()):
            raise RuntimeError("A piece of the song arrived damaged.")
        if j["_w"].getnframes() > (MAX_MINUTES + 1) * 60 * j["_w"].getframerate():
            raise RuntimeError(f"Songs can be up to {MAX_MINUTES} minutes long.")
        j["_w"].writeframesraw(raw)

    def finish(self, n):
        j = self._job(n, "convert")
        j["_w"].close()
        j["total"] = j["_local"].stat().st_size
        with self._lock:
            j["state"] = "wait"
            if self._sender is None:
                self._sender = threading.Thread(target=self._send_all, daemon=True)
                self._sender.start()

    def cancel(self, n) -> bool:
        """False when it was too late: the song is on the server."""
        j = self._jobs.get(int(n))
        if not j or j.get("_there"):
            return False
        with self._lock:
            j["stop"] = True                       # the upload stops at the next block
            if j["state"] in ("convert", "wait"):
                self._end(j, "stopped")
        return True

    def jobs(self) -> list[dict]:
        with self._lock:
            return [{k: v for k, v in j.items() if k[0] != "_" and k != "stop"} for j in self._jobs.values()]

    def forget(self):
        """Clears finished songs from the list."""
        with self._lock:
            self._jobs = {n: j for n, j in self._jobs.items() if j["state"] in ("convert", "wait", "send")}

    def _job(self, n, state):
        j = self._jobs.get(int(n))
        if not j or j["state"] != state:
            raise RuntimeError("This upload was stopped.")
        return j

    def _end(self, j, state, error=""):
        j["state"], j["error"] = state, error
        try:
            j["_w"].close()
            j["_local"].unlink(missing_ok=True)
        except OSError:                            # still open somewhere: goes away with the folder
            pass

    # ------------------------------------------------------------------ upload
    def _send_all(self):
        """One song after the other, so the rest of Panelito stays quick."""
        while True:
            with self._lock:
                j = next((x for x in self._jobs.values() if x["state"] == "wait"), None)
                if j is None:
                    self._sender = None
                    return
                j["state"] = "send"
            try:
                self._files.run(self._send(j), 7200)
                with self._lock:
                    self._end(j, "done")
            except Exception as e:  # noqa: BLE001 - shown next to the song; the others go on
                if not j["stop"]:
                    traceback.print_exc()
                with self._lock:
                    self._end(j, "stopped" if j["stop"] else "failed", "" if j["stop"] else str(e) or type(e).__name__)

    async def _send(self, j):
        """Under another name first: the mod must not see half a song."""
        x, final = self._files, self._path(j["channel"], j["name"])
        tmp = final[:-4] + ".part"
        s = await x._s()
        try:
            with open(j["_local"], "rb") as src:
                async with s.open(tmp, "wb") as f:
                    at = 0

                    async def worker():
                        nonlocal at
                        while not j["stop"]:
                            here, data = at, src.read(BLOCK)   # no await in between, so the two belong together
                            if not data:
                                return
                            at += len(data)
                            await f.write(data, here)
                            j["done"] += len(data)
                            x._last_use = time.time()          # a long upload isn't an idle connection
                    await asyncio.gather(*(worker() for _ in range(PARALLEL)))
            if j["stop"]:
                raise RuntimeError("stopped")
            s = await x._s()
            if (await s.stat(tmp)).size != j["total"]:
                raise RuntimeError("The song didn't arrive whole. Try again.")
            if await x._exists(final):
                raise RuntimeError("This channel already has a song with this name.")
            if j["stop"]:
                raise RuntimeError("stopped")
            j["_there"] = True                    # from here on it is too late to stop
            await s.rename(tmp, final)
        except BaseException:
            try:
                await (await x._s()).remove(tmp)
            except Exception:  # noqa: BLE001 - nothing there, or the connection is gone
                pass
            raise
        await self._done("music-add", channel=j["channel"] or "No channel", song=j["name"], bytes=j["total"])
