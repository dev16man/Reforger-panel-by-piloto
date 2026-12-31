"""The Script budget tab: what every mod in the list costs, and the last exact test of the list."""
import datetime
import json
import threading
import time
import traceback
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from . import scriptcost, scripttest, settings, workshop
from .scripttest import ScriptTest, find_server

MEASURED_URL = "https://raw.githubusercontent.com/ravens-arma/ravens-data/main/data/index.json"   # public domain
MEASURED = settings.LOCAL_DIR / "script-measured.json"
COUNTED = settings.LOCAL_DIR / "script-counted.json"
SHARED = f"{settings.PANEL_DIR}/script-counted.json"       # the same for the whole team: nobody counts a mod twice
RULES = 1                                         # goes up when the estimate changes, so old counts are redone
RESULT = f"{settings.PANEL_DIR}/script-budget.json"


def _load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data), encoding="utf-8")
    tmp.replace(path)


def measured() -> dict:
    """{GUID: {version: cost}} measured by other server admins; our own copy when GitHub doesn't answer."""
    old = _load(MEASURED)
    if time.time() - old.get("at", 0) < 86400:
        return old["mods"]
    try:
        with urllib.request.urlopen(MEASURED_URL, timeout=20) as r:
            rows = json.loads(r.read())
        mods = {}
        for e in rows:
            if e.get("own") and e.get("mod_version") and e.get("status") != "withdrawn":
                mods.setdefault(e["guid"], {})[e["mod_version"]] = int(e["own"]["functions_types"])
        _save(MEASURED, {"at": time.time(), "mods": mods})
        return mods
    except Exception:  # noqa: BLE001 - offline: estimates still work
        traceback.print_exc()
        return old.get("mods") or {}


class Budget:
    def __init__(self, files):
        self._files = files
        self._rows: dict[str, dict] = {}          # GUID -> {"for": wanted version, "cost", "src", "ver"}
        self._busy = {"running": False, "done": 0, "total": 0}
        self._lock = threading.Lock()
        self._tests = (0.0, {})
        self._size = (0.0, 0)
        self.test = ScriptTest()

    def state(self, mods: list[dict], fresh=False) -> dict:
        """What is known now; anything new in the list is counted in the background."""
        with self._lock:
            if fresh and not self._busy["running"]:
                self._rows.clear()
            todo = [m for m in mods if (self._rows.get(m["id"]) or {}).get("for") != m["version"]]
            if todo and not self._busy["running"]:
                self._busy = {"running": True, "done": 0, "total": len(todo), "error": ""}
                threading.Thread(target=self._count, args=(todo,), daemon=True).start()
            return {"rows": {m["id"]: self._rows[m["id"]] for m in mods if m["id"] in self._rows},
                    "busy": dict(self._busy), "limit": scriptcost.FREE, "overlap": scriptcost.OVERLAP,
                    "tool": find_server() is not None, "test": dict(self.test.state), "kept": self._kept()}

    def _count(self, mods):
        try:
            known, here, kept = measured(), scriptcost.local_mods({m["id"]: m["version"] for m in mods}), self._counted()
            before = dict(kept)
            ask = [m["id"] for m in mods if m["version"] not in (known.get(m["id"]) or {})
                   and f"{m['id']} {m['version']}" not in kept]
            try:
                there = self._files.server_mods(ask) if ask else {}
            except Exception:  # noqa: BLE001 - SFTP down: this PC's copies still count
                traceback.print_exc()
                there = {}

            def one(m):
                try:
                    row = self._one(m, known.get(m["id"]) or {}, here.get(m["id"]), there.get(m["id"]), kept)
                except Exception:  # noqa: BLE001 - one unreadable mod shouldn't hide the rest
                    traceback.print_exc()
                    row = {"cost": None, "src": "none", "ver": ""}
                self._rows[m["id"]] = {"for": m["version"], **row}
                with self._lock:
                    self._busy["done"] += 1
            with ThreadPoolExecutor(4) as ex:
                list(ex.map(one, mods))
            if kept != before:
                self._share(kept)
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            self._busy["error"] = str(e)
        finally:
            self._busy["running"] = False

    def _counted(self) -> dict:
        """{"GUID version": cost} from this PC and from the team."""
        out = {}
        for doc in (_load(COUNTED), self._files.read_json(SHARED, {})):
            if isinstance(doc, dict) and doc.get("rules") == RULES:
                out.update(doc.get("mods") or {})
        return out

    def _share(self, kept):
        _save(COUNTED, {"rules": RULES, "mods": kept})
        try:
            doc = self._files.read_json_strict(SHARED) or {}
            if doc.get("rules", 0) > RULES:            # someone runs a newer Panelito
                return
            theirs = (doc.get("mods") or {}) if doc.get("rules") == RULES else {}
            if not kept.items() <= theirs.items():
                self._files.write_json(SHARED, {"rules": RULES, "mods": {**theirs, **kept}})
        except Exception:  # noqa: BLE001 - only means a teammate counts it again
            traceback.print_exc()

    def _one(self, m, known, here, there, kept) -> dict:
        """measured (this version), near (measured, another version), count (from its scripts) or none."""
        want = m["version"] or (there or ("", ""))[1]
        if want in known:
            return {"cost": known[want], "src": "measured", "ver": want}
        if known:
            ver = list(known)[-1]
            return {"cost": known[ver], "src": "near", "ver": ver}
        if want and f"{m['id']} {want}" in kept:
            return {"cost": kept[f"{m['id']} {want}"], "src": "count", "ver": want}
        copies = [c for c in ((here and ("pc", *here)), (there and ("server", *there))) if c]
        copies.sort(key=lambda c: c[2] != want)            # the right version first
        if not copies:
            return {"cost": None, "src": "none", "ver": ""}
        kind, folder, ver = copies[0]
        key = f"{m['id']} {ver}"
        cost = kept.get(key) if ver else None
        if cost is None:
            texts = scriptcost.local_scripts(folder) if kind == "pc" else self._files.server_scripts(folder)
            cost = scriptcost.estimate(texts) if texts else 0
            if ver:
                kept[key] = cost
        return {"cost": cost, "src": "count", "ver": ver}

    # ------------------------------------------------------------ the exact test
    def tests(self, fresh=False) -> dict:
        """{"last": newest test, "fit": newest one that measured the room, "quick": newest passed quick check} of the team."""
        if fresh or time.time() - self._tests[0] > 30:
            try:
                doc = self._files.read_json_strict(RESULT)
                self._tests = (time.time(), doc if isinstance(doc, dict) else {})
            except Exception:  # noqa: BLE001 - keep showing what we had
                self._tests = (time.time(), self._tests[1])
        return self._tests[1]

    def _kept(self) -> int:
        """Bytes of the mods downloaded for testing; adding them up takes a moment, so only now and then."""
        if time.time() - self._size[0] > 60 and not self.test.state.get("running"):
            self._size = (time.time(), scripttest.store_size())
        return self._size[1]

    def clear(self):
        if self.test.state.get("running"):
            raise RuntimeError("Wait until the test is done.")
        scripttest.clear_store()
        self._size = (0.0, 0)

    @staticmethod
    def _full(mods, fresh=False) -> tuple[list[dict], dict]:
        """The list as the server would load it at a restart: pinned versions stay, everything else is the newest one,
        and mods that are needed but not in the list come along, also in their newest version."""
        out, info, todo = {m["id"]: dict(m) for m in mods}, {}, [m["id"] for m in mods]
        while todo:
            info.update(workshop.many(todo, fresh))
            for i in todo:
                d = info[i]
                if not out[i].get("pin") and d.get("version"):
                    out[i]["version"] = d["version"]
            deps = {x["id"]: x for i in todo for x in info[i].get("deps") or [] if x["id"] not in out}
            out.update({i: {"id": i, "name": x["name"], "version": x["version"], "extra": True} for i, x in deps.items()})
            todo = list(deps)
        return list(out.values()), info

    def need(self, mods, fresh=False) -> dict:
        """What would have to be downloaded to test this list. latest: the version every listed mod is tested with."""
        full, info = self._full(mods, fresh)
        get, size = scripttest.needed(full), 0
        for m in get:
            i = info.get(m["id"]) or {}
            size += next((v["size"] for v in i.get("versions") or [] if v["version"] == m["version"] and v["size"]), 0) or i.get("size") or 0
        return {"mods": get, "size": size, "full": full,
                "latest": {m["id"]: m["version"] for m in full if not m.get("extra") and not m.get("pin")}}

    def download(self, mods):
        """Only fetch these mods, so their scripts can be counted."""
        n = self.need(mods)

        def done(_):
            self._size = (0.0, 0)
            for m in mods:
                self._rows.pop(m["id"], None)
        if n["mods"]:
            self.test.start(n["full"], 0, 0, True, done, n["mods"], n["size"], test=False)
        else:
            done(None)

    def run_test(self, mods, expect, margin, quick, get=False, share=True):
        n = self.need(mods)
        if not get:
            n.update(mods=[], size=0)
        listed = {m["id"] for m in mods}

        def done(r):
            r["tried"] = not share
            self._size = (0.0, 0)
            for m in n["mods"]:
                self._rows.pop(m["id"], None)          # can be counted now
            row = {"at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"), "by": self._files.user,
                   "starts": r["starts"], "why": r.get("why", ""), "line": r.get("line", ""), "room": r.get("room"),
                   "exact": not (r["missing"] or r["other"]), "skipped": len(r["missing"]) + len(r["other"]),
                   "mods": [{**m, "cost": (self._rows.get(m["id"]) or {}).get("cost") or 0} for m in r["mods"] if m["id"] in listed]}
            if not share:
                return                                 # only trying one mod out
            # a passed quick check says nothing about the room, so it is kept apart from the full tests
            doc = {**self.tests(True), "quick" if quick and r["starts"] else "last": row}
            if row["room"] is not None:
                doc["fit"] = row
            self._tests = (time.time(), doc)
            try:
                self._files.write_json(RESULT, doc)
            except Exception:  # noqa: BLE001 - this person still sees the result
                traceback.print_exc()
        self.test.start(n["full"], expect, margin, quick, done, n["mods"], n["size"])
