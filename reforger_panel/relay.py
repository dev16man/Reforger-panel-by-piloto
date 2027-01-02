"""Brings live radio stations to the Piloto Music Radio mod (RC_Live.c there).

The game server can't read internet radio. While someone in the game listens to a station, the mod writes its id to
want.txt. One open Panelito of the team then reads the station, and puts its sound on the server in pieces of a
second. The others stand by: whoever feeds a station renews <id>.lease, and when that stops another one takes over.

While people use their radios, one of the Panelitos (<LEADER>.lease) has all stations open already. So a station starts
after a second or two, and not after the time it takes to reach it and to collect enough sound."""
import asyncio
import collections
import os
import threading
import time
import traceback

import asyncssh

from . import settings, station

LIVE = f"{settings.PROFILE_DIR}/profile/RadioChannelsLive"
STATIONS = f"{settings.PROFILE_DIR}/profile/RadioChannels/stations.txt"   # <name> tab <address> tab <id>
PIECE = 6 * 8192 * 4                           # bytes, RC_Live.PER parts of 8192 frames
SECONDS = PIECE / 4 / station.RATE
AHEAD = 16                                     # seconds of sound the server may have in advance
FAST, LOOK, SLOW = .6, 4, 120                  # seconds between two looks: someone uses a radio, nobody does, no stations
READY, BIG = 14, 8_000_000                     # seconds of every station that are kept ready, bytes while one is sent
MOST = 12                                      # stations that are kept ready
LEASE = 30
LEADER = "ready"


def parse_stations(text) -> list[dict]:
    out = []
    for line in text.replace("\r", "").split("\n"):
        r = line.split("\t")
        if len(r) >= 3 and all(x.strip() for x in r[:3]):
            out.append({"name": r[0], "url": r[1], "id": r[2]})
    return out


def parse_want(text) -> dict | None:
    """{"time", "count", "rows": {id: (session, next number)}}; None when it was caught half written."""
    rows = [line.split("\t") for line in text.replace("\r", "").split("\n") if line]
    if len(rows) < 2 or rows[0][0] != "want" or len(rows[0]) < 3 or rows[-1] != ["end", rows[0][2]]:
        return None
    return {"time": int(rows[0][1]), "count": rows[0][2], "active": rows[0][3:4] in (["1"], ["true"]),
            "rows": {r[0]: (r[1], int(r[2])) for r in rows[1:-1] if len(r) >= 3}}


class Tuner:
    """An open station. Keeps its last seconds as they came, not decoded, so it costs next to nothing to have one ready."""
    def __init__(self, url):
        self.url, self.on, self.problem, self.title = url, True, "", ""
        self.feeding = False                   # a feed takes everything: nothing is thrown away meanwhile
        self.fresh = True                      # a new connection, for the decoder
        self._got = collections.deque()        # (bytes, title)
        self._size, self._rate = 0, 0          # bytes here, bytes per second
        self._new = threading.Condition()
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self):
        fails = 0
        while self.on:
            stream = None
            try:
                stream, began = station.Stream(self.url), time.monotonic()
                with self._new:
                    self._got.clear()
                    self._size, self.fresh = 0, True
                while self.on:
                    data, title = stream.read()
                    if title is not None:
                        self.title = title
                    if not self._rate:
                        self._rate = station.speed(data)
                    with self._new:
                        self._got.append((data, self.title))
                        self._size += len(data)
                        most = BIG if self.feeding else (self._rate or 16000) * READY
                        while self._size > most:
                            self._size -= len(self._got.popleft()[0])
                        self._new.notify_all()
                    self.problem = ""
                    if time.monotonic() - began > 20:
                        fails = 0
            except (RuntimeError, OSError, ValueError) as e:
                fails += 1
                self.problem = str(e) if isinstance(e, RuntimeError) else "The station stopped sending."
                for _ in range(min(30, 2 ** fails) * 2):
                    if self.on:
                        time.sleep(.5)
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                self.problem = "Something went wrong with this station."
                self.on = False
            finally:
                if stream:
                    stream.close()

    def take(self):
        """(bytes, title, is it a new connection), or None when nothing came for a moment."""
        with self._new:
            if not self._got:
                self._new.wait(.5)
            if not self._got:
                return None
            data, title = self._got.popleft()
            self._size -= len(data)
            fresh, self.fresh = self.fresh, False
            return data, title, fresh


class Feed:
    """One station on its way to the server."""
    def __init__(self, relay, row, session, number, tuner):
        self.relay, self.row, self.session, self.number, self.tuner = relay, row, session, number, tuner
        self.on, self._problem = True, ""
        self._pieces = collections.deque()     # (sound, title)
        self._titles = collections.deque()     # (when it is heard, title)
        self._heard = ""
        self._told = None
        self._renewed = time.monotonic()
        tuner.feeding = True
        for job in (self._read, self._send):
            threading.Thread(target=self._safe, args=(job,), daemon=True).start()

    @property
    def title(self):
        return self.tuner.title

    @property
    def problem(self):
        return self._problem or self.tuner.problem

    def _safe(self, job):
        try:
            job()
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            self._problem = "Something went wrong while sending this station."
        self.on = False

    def _read(self):
        """Decodes, a little ahead of what is sent."""
        decoder, sound, began = station.Decoder(), bytearray(), 0.0
        while self.on:
            if len(self._pieces) >= 6:
                time.sleep(.05)
                continue
            got = self.tuner.take()
            if not got:
                continue
            data, title, fresh = got
            if fresh:
                decoder = station.Decoder()
            began = began or time.monotonic()
            try:
                sound += decoder.feed(data)
            except RuntimeError as e:
                self._problem = str(e)
                decoder = station.Decoder()
                time.sleep(1)
                continue
            while len(sound) >= PIECE:
                self._pieces.append((bytes(sound[:PIECE]), title))
                del sound[:PIECE]
                self._problem = ""
            if not decoder.about and time.monotonic() - began > 20:
                self._problem = "This station sends a kind of sound that can't be played."

    def _send(self):
        sent, began = 0, 0.0
        while self.on:
            now = time.monotonic()
            if sent or self.problem:                   # the first sound goes before everything else
                self.relay.files.run(self._keep(), 30)
            if sent and now - began > sent * SECONDS + 1:
                sent = 0                               # everything there was has been played: a new start
            ahead = sent * SECONDS - (now - began) if sent else 0
            if not self._pieces or ahead > AHEAD:
                time.sleep(.05 if not sent else .2)
                continue
            if not sent:
                began = now
            some = []
            while self._pieces and len(some) < 3:      # at once, or a slow answer of the server would hold them up
                some.append(self._pieces.popleft())
            for n, (_, title) in enumerate(some):
                self._titles.append((began + (sent + n) * SECONDS + 1, title))
            for wait in (1, 2, 4, 0):
                try:
                    self.relay.files.run(self._put([x[0] for x in some]), 30)
                    break
                except Exception as e:  # noqa: BLE001
                    if not wait:
                        raise
                    print(f"[relay] {type(e).__name__}, again in {wait} s", flush=True)
                    time.sleep(wait)
            sent += len(some)

    async def _put(self, sounds):
        await asyncio.gather(*(self._one(self.number + n, x) for n, x in enumerate(sounds)))
        self.number += len(sounds)

    async def _one(self, number, sound):
        s, name = await self.relay.files._s(), f"{LIVE}/{self.row['id']}_{self.session}_{number}"
        await self.relay.files._write_bytes(name + ".part", sound)
        try:
            await s.rename(name + ".part", name + ".snd")
        except asyncssh.SFTPError:
            if not await self.relay.files._exists(name + ".snd"):      # the answer of an earlier try was lost
                raise

    async def _keep(self):
        """Says which song it is, when it is heard and not when it is sent, and that this PC still feeds the station."""
        late = self._heard or (self._titles[0][1] if self._titles else self.title)
        while self._titles and self._titles[0][0] <= time.monotonic():
            late = self._heard = self._titles.popleft()[1]
        about = "\t".join(" ".join(str(x).split())[:120] for x in (self.session, station.drawable(late), self.problem))
        write = self.relay.files._write_bytes
        if about != self._told:
            await write(f"{LIVE}/{self.row['id']}.txt", about.encode("utf-8"))
            self._told = about
        if time.monotonic() - self._renewed > 8:
            self._renewed = time.monotonic()
            owner = await self.relay._owner(self.row["id"])
            if owner and owner[0] != self.relay.me:
                self.on = False
                return
            await write(f"{LIVE}/{self.row['id']}.lease", self.relay._claim())


class Relay:
    def __init__(self, files):
        self.files, self.me = files, os.urandom(6).hex()
        self.feeds: dict[str, Feed] = {}
        self.tuners: dict[str, Tuner] = {}
        self._leads, self._led, self._asked, self._listed, self._since = False, 0.0, 0.0, 0.0, {}
        self.stations: list[dict] = []
        self.wanted: dict = {}
        self.allowed, self.active, self._kicked = True, False, True
        self._kick, self._count, self._fresh = threading.Event(), None, 0.0
        threading.Thread(target=self._run, daemon=True).start()

    def look(self):
        """Something changed: look right away."""
        self._kicked = True
        self._kick.set()

    def _run(self):
        while True:
            pause = SLOW
            try:
                if self.files.user and self.files.health()["state"] != "down":
                    pause = self._look()
            except Exception as e:  # noqa: BLE001  (no connection, a login that just ended)
                print(f"[relay] {type(e).__name__}: {e}", flush=True)
                pause = 15 if self.files.health()["state"] == "down" else 2
            if not self.files.user:
                pause = 5
                self._stop()
            self._kick.wait(pause)
            self._kick.clear()

    def _stop(self):
        for f in self.feeds.values():
            f.on = False
        for t in self.tuners.values():
            t.on = False
        self.feeds.clear()
        self.tuners.clear()
        self._leads = False

    async def _text(self, path) -> str | None:
        try:
            async with (await self.files._s()).open(path, "rb") as f:        # small files: in one go
                return (await f.read(65536)).decode("utf-8", "replace")
        except asyncssh.SFTPNoSuchFile:
            return None
        except (asyncssh.SFTPError, OSError):          # the game is writing it just now
            return ""

    def _look(self) -> float:
        now = time.monotonic()
        if now - self._listed > 15 or self._kicked:
            self._kicked = False
            text = self.files.run(self._text(STATIONS), 30)
            if text != "":
                self.stations, self._listed = parse_stations(text or ""), now
        if not self.stations:
            self._stop()
            return SLOW
        want = parse_want(self.files.run(self._text(f"{LIVE}/want.txt"), 30) or "")
        now = time.monotonic()
        if want:
            # the clock of this PC may be wrong, so a file that goes on changing counts as well
            if abs(time.time() - want["time"]) < 20 or self._count not in (None, want["count"]):
                self._fresh = now
            self._count = want["count"]
            fine = now - self._fresh < 20
            self.wanted, self.active = want["rows"] if fine else {}, want["active"] and fine
        elif now - self._fresh > 20:
            self.wanted, self.active = {}, False
        by_id = {s["id"]: s for s in self.stations}
        for key, f in list(self.feeds.items()):
            row = by_id.get(key)
            if not f.on or not self.allowed or key not in self.wanted or self.wanted[key][0] != f.session or not row or row["url"] != f.row["url"]:
                f.on = f.tuner.feeding = False
                del self.feeds[key]
        self._since = {k: self._since.get(k, now) for k in self.wanted}
        if self.allowed:
            for key, (session, number) in self.wanted.items():
                if key in by_id and key not in self.feeds and self._mine(key, now):
                    if number:                         # someone else has sent a part of it
                        number = max(number, self.files.run(self._last(key, session), 30) + 1)
                    self.feeds[key] = Feed(self, by_id[key], session, number, self._tuner(by_id[key]))
        self._lead(now)
        ready = [s["id"] for s in self.stations[:MOST]] if self._leads else []
        for key, t in list(self.tuners.items()):
            if key not in self.feeds and key not in ready or not t.on or key not in by_id or by_id[key]["url"] != t.url:
                t.on = False
                del self.tuners[key]
        cold = [k for k in ready if k not in self.tuners]
        if cold:                                       # one per look, not all at the same moment
            self._tuner(by_id[cold[0]])
        return FAST if self.allowed and (self.active or self.wanted) else LOOK

    def _tuner(self, row) -> Tuner:
        t = self.tuners.get(row["id"])
        if not t or not t.on or t.url != row["url"]:
            t = self.tuners[row["id"]] = Tuner(row["url"])
        return t

    def _lead(self, now):
        """One of the open Panelitos keeps the stations ready."""
        if not self.allowed or not (self.active or self.wanted):
            self._leads = False
        elif now - self._asked > 8:
            self._asked = now
            owner = self.files.run(self._owner(LEADER), 30)
            if owner and owner[0] != self.me:
                self._leads = False
            elif self._leads:
                self.files.run(self.files._write_bytes(f"{LIVE}/{LEADER}.lease", self._claim()), 30)
            else:
                self._leads, self._led = self.files.run(self._take(LEADER), 60), now

    def _mine(self, key, now) -> bool:
        """The one that has the stations ready goes first, and does not have to wait."""
        if self._leads:
            if now - self._led < 15 or now - self._since[key] > 10:      # maybe someone else has had it for a while
                owner = self.files.run(self._owner(key), 30)
                if owner and owner[0] != self.me:
                    return False
            asyncio.run_coroutine_threadsafe(self.files._write_bytes(f"{LIVE}/{key}.lease", self._claim()), self.files._loop)
            return True
        leader = self.files.run(self._owner(LEADER), 30)
        if leader and leader[0] != self.me and now - self._since[key] < 12:
            return False
        return self.files.run(self._take(key), 60)

    def _claim(self) -> bytes:
        return f"{self.me}\t{int(time.time())}\t{self.files.user}".encode("utf-8")

    async def _owner(self, key) -> list | None:
        """[who, time, user] of the Panelito that feeds this station, None when nobody does."""
        r = (await self._text(f"{LIVE}/{key}.lease") or "").split("\t")
        if len(r) < 3 or not r[1].isdigit():
            return None
        return r if abs(time.time() - int(r[1])) < LEASE else None

    async def _take(self, key) -> bool:
        owner = await self._owner(key)
        if owner and owner[0] != self.me:
            return False
        await self.files._write_bytes(f"{LIVE}/{key}.lease", self._claim())
        await asyncio.sleep(1)                         # two at once: the one who wrote last has it
        owner = await self._owner(key)
        return bool(owner and owner[0] == self.me)

    async def _last(self, key, session) -> int:
        s, last = await self.files._s(), -1
        for e in await s.readdir(LIVE):
            stem, dot = os.path.splitext(e.filename)
            r = stem.split("_")
            if len(r) != 3 or r[0] != key:
                continue
            if dot == ".part":                         # left over from one that stopped in the middle
                try:
                    await s.remove(f"{LIVE}/{e.filename}")
                except asyncssh.SFTPError:
                    pass
            elif r[1] == session and r[2].isdigit():
                last = max(last, int(r[2]))
        return last

    def state(self) -> dict:
        """{id: {"wanted", "here", "by", "title", "problem"}}"""
        async def owners():
            return await asyncio.gather(*(self._owner(k) for k in self.wanted))
        who = dict(zip(self.wanted, self.files.run(owners(), 20))) if self.wanted else {}
        out = {}
        for s in self.stations:
            f, o = self.feeds.get(s["id"]), who.get(s["id"])
            out[s["id"]] = {"wanted": s["id"] in self.wanted, "here": bool(f), "by": o[2] if o else "",
                            "title": f.title if f else "", "problem": f.problem if f else ""}
        return out
