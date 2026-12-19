"""Local memory of players: who was seen when, session lengths, and player counts over time.

Kept on this PC only (%LOCALAPPDATA%/ReforgerPanel). Fed by the panel's own polling,
so it only knows about the time the panel was open.
"""
import collections
import datetime
import json
import threading
import time

from . import settings

SEEN = settings.LOCAL_DIR / "players-seen.json"
COUNTS = settings.LOCAL_DIR / "player-counts.jsonl"


class Tracker:
    def __init__(self):
        self._lock = threading.Lock()
        try:
            self.seen = json.loads(SEEN.read_text("utf-8"))
        except Exception:  # noqa: BLE001 - first run or broken file: start fresh
            self.seen = {}
        self.online: dict[str, dict] = {}
        self.sessions = collections.deque(maxlen=300)
        self.live = collections.deque(maxlen=180)       # (unix time, count) from the last minutes
        self._last_update = 0.0
        self._last_save = 0.0
        self._last_count_write = 0.0

    # ------------------------------------------------------------------ counts
    def count(self, n: int | None):
        now = time.time()
        with self._lock:
            self.live.append((now, n))
            if now - self._last_count_write >= 60:
                self._last_count_write = now
                settings.LOCAL_DIR.mkdir(parents=True, exist_ok=True)
                with COUNTS.open("a", encoding="utf-8") as f:
                    f.write(json.dumps({"t": int(now), "n": n}) + "\n")

    def history(self, hours: float) -> list:
        """[[unix, count|null], ...] for the last `hours` (live points for under an hour)."""
        now = time.time()
        if hours <= 0.1:
            return [[int(t), n] for t, n in self.live]
        since = now - hours * 3600
        out = []
        try:
            with COUNTS.open(encoding="utf-8") as f:
                for ln in f:
                    try:
                        e = json.loads(ln)
                    except ValueError:
                        continue
                    if e.get("t", 0) >= since:
                        out.append([e["t"], e.get("n")])
        except FileNotFoundError:
            pass
        if hours > 24:                     # thin to about 1 point per 10 minutes
            step, thin, last = 600, [], 0
            for t, n in out:
                if t - last >= step:
                    thin.append([t, n])
                    last = t
            out = thin
        return out

    def peak_today(self) -> int:
        start = datetime.datetime.combine(datetime.date.today(), datetime.time()).timestamp()
        vals = [n for t, n in self.history(24) if t >= start and n is not None]
        vals += [n for t, n in self.live if t >= start and n is not None]
        return max(vals, default=0)

    # ------------------------------------------------------------------ players
    def update(self, rows: list[dict]) -> list[dict]:
        """Feed one '#players' answer; returns rows with session, visits, first seen."""
        now = time.time()
        today = datetime.date.today().isoformat()
        with self._lock:
            gap = now - self._last_update if self._last_update else 0
            self._last_update = now
            keys = set()
            for r in rows:
                key = r.get("identity") or "name:" + r.get("name", "")
                keys.add(key)
                s = self.seen.setdefault(key, {"name": r.get("name", ""), "names": [], "first": today,
                                               "visits": 0, "play": 0, "last": today})
                if r.get("name") and r["name"] not in s["names"]:
                    s["names"] = (s["names"] + [r["name"]])[-8:]
                s["name"], s["last"] = r.get("name", s["name"]), today
                if key not in self.online:
                    self.online[key] = {"since": now, "pid": r.get("id"), "name": r.get("name", "")}
                    s["visits"] = s.get("visits", 0) + 1
                elif gap and gap < 120:
                    s["play"] = s.get("play", 0) + gap
                self.online[key]["pid"] = r.get("id")
            for key in [k for k in self.online if k not in keys]:
                o = self.online.pop(key)
                self.sessions.appendleft({"name": o["name"], "identity": "" if key.startswith("name:") else key,
                                          "start": int(o["since"]), "seconds": int(now - o["since"])})
            if now - self._last_save > 60:
                self._save()
            out = []
            for r in rows:
                key = r.get("identity") or "name:" + r.get("name", "")
                s = self.seen.get(key, {})
                out.append(dict(r, session=int(now - self.online[key]["since"]), visits=s.get("visits", 1),
                                first=s.get("first", today), play_hours=round(s.get("play", 0) / 3600, 1),
                                names=s.get("names", [])))
            return out

    def recent(self) -> list[dict]:
        with self._lock:
            return list(self.sessions)

    def name_of(self, identity: str) -> str:
        return (self.seen.get(identity) or {}).get("name", "")

    def _save(self):
        self._last_save = time.time()
        settings.LOCAL_DIR.mkdir(parents=True, exist_ok=True)
        tmp = SEEN.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.seen, ensure_ascii=False), "utf-8")
        tmp.replace(SEEN)
