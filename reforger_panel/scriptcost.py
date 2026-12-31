"""How much of the game's script table each mod uses.

All scripts of a server, the game's and every mod's, share one table. When it is full the game crashes right after
compiling, without saying why. What fills it are functions that are called and list/map types, not files or lines.
Nothing can read the real fill level, so this reads each mod's scripts and estimates it."""
import functools
import json
import os
import pathlib
import re
import struct
import zlib

from . import settings

_WORDS = frozenset("if while for foreach switch return new delete typename super this else case do break continue "
                   "thread sizeof out inout notnull ref const static private protected override class enum".split())
_COMMENT = re.compile(r'"(?:\\.|[^"\\\n])*"|//[^\n]*|/\*.*?\*/', re.S)
_CLASS = re.compile(r"\b(modded\s+)?class\s+(\w+)(?:\s*<[^>{]*>)?(?:\s*(?::|extends)\s*(\w+))?[^{;]*\{")
_FUNC = re.compile(r"([\w<>,\s\[\]]*?)\b(~?\w+)\s*\(([^(){};]*(?:\([^()]*\)[^(){};]*)*)\)\s*\{")
_CALL = re.compile(r"(?:\b(\w+)\s*\.\s*|(\.)\s*)?\b(\w+)\s*\(")
_TYPE = re.compile(r"\b(array|map|set)\s*<\s*((?:[^<>;(){}]|<[^<>]*>)+)>")


def clean(src: str) -> str:
    """Without comments, and with every text emptied."""
    return _COMMENT.sub(lambda m: '""' if m.group(0)[0] == '"' else " ", src)


def _end(s: str, i: int) -> int:
    """Where the block whose { is at i closes."""
    depth = 0
    for m in re.compile(r"[{}]").finditer(s, i):
        depth += 1 if m.group(0) == "{" else -1
        if not depth:
            return m.start()
    return len(s)


def parse(src: str) -> dict:
    """{'funcs': {(class, name): [called names]}, 'types': {...}, 'modded': {...}} of one script file."""
    s = clean(src)
    funcs, modded, i = {}, set(), 0
    while m := _CLASS.search(s, i):
        a, b = m.end() - 1, _end(s, m.end() - 1)
        if m.group(1):
            modded.add(m.group(2))
        j = a + 1
        while f := _FUNC.search(s, j, b):
            e = _end(s, f.end() - 1)
            body = s[f.end():e]
            if f.group(2) not in _WORDS and body.strip():
                calls = {(c.group(1) or ("." if c.group(2) else ""), c.group(3))
                         for c in _CALL.finditer(body) if c.group(3) not in _WORDS}
                funcs[(m.group(2), f.group(2))] = calls
            j = e + 1
        i = b + 1
    types = {f"{t.group(1)}<{re.sub(r'\s+', '', t.group(2).replace('ref ', 'ref_'))}>" for t in _TYPE.finditer(s)}
    return {"funcs": funcs, "types": types, "modded": modded}


def pak_index(head: bytes) -> list[tuple[str, int, int, int]]:
    """Script files in a .pak's FILE block: (path, offset, packed size, real size)."""
    out = []

    def walk(o, pre):
        kind, n = head[o], head[o + 1]
        path = (pre + "/" + head[o + 2:o + 2 + n].decode("utf-8", "replace")).strip("/")
        o += 2 + n
        if kind == 0:
            count = struct.unpack_from("<I", head, o)[0]
            o += 4
            for _ in range(count):
                o = walk(o, path)
            return o
        off, packed, size = struct.unpack_from("<III", head, o)
        if path.lower().endswith(".c"):
            out.append((path, off, packed, size))
        return o + 24
    walk(0, "")
    return out


def unpack(data: bytes, size: int) -> str:
    if len(data) != size:
        data = zlib.decompress(data)
    return data.decode("utf-8", "replace")


# ---------------------------------------------------------------- what one mod costs
GAME_PARTS = {"5614BBCCBB55ED1C", "58D0FB3206B6F859", "6566A2D70498DA6B"}      # core, the game, Rally
FREE = 4557                 # what the base game leaves (game 1.9.0.42), counted in array<ref X> types of new classes
OVERLAP = 0.93              # mods share a few types and functions, so a whole list costs less than its parts added up
BASE = pathlib.Path(__file__).with_name("scriptbase.bin")
WEIGHTS = (0.0888, 1.1313, 1.2115, 0.7964)      # tools/fit_script_cost.py: fitted on measured mods


def _h(text: str) -> int:
    return zlib.crc32(text.encode())


def _names(files) -> tuple[set, set, set]:
    """(functions as (class, name), called names, types) of a list of parsed files."""
    funcs = {k for p in files for k in p["funcs"]}
    calls = {c for p in files for v in p["funcs"].values() for _, c in v}
    return funcs, calls, {t for p in files for t in p["types"]}


def write_base(files, path=BASE):
    """Hashes of what the base game already calls and uses (tools/fit_script_cost.py)."""
    funcs, calls, types = _names(files)
    asleep = {}
    for _, n in funcs:
        if n not in calls:
            asleep[_h(n)] = min(255, asleep.get(_h(n), 0) + 1)
    parts = [sorted(map(_h, calls)), sorted(map(_h, types)), sorted(asleep)]
    raw = struct.pack("<3I", *map(len, parts)) + b"".join(struct.pack(f"<{len(p)}I", *p) for p in parts)
    path.write_bytes(zlib.compress(raw + bytes(asleep[k] for k in parts[2]), 9))


@functools.lru_cache(1)
def _base():
    raw = zlib.decompress(BASE.read_bytes())
    ns = struct.unpack_from("<3I", raw)
    out, o = [], 12
    for n in ns:
        out.append(struct.unpack_from(f"<{n}I", raw, o))
        o += 4 * n
    return set(out[0]), set(out[1]), dict(zip(out[2], raw[o:]))


def features(files) -> tuple[int, int, int, int]:
    """New called functions, base game functions that only now get called, new list types with ref, and without."""
    called, types, asleep = _base()
    funcs, calls, own = _names(files)
    ref = [("ref_" in t) for t in own if _h(t) not in types]
    return (sum(n in calls or _h(n) in called for _, n in funcs), sum(asleep.get(_h(c), 0) for c in calls),
            sum(ref), len(ref) - sum(ref))


def estimate(sources) -> int:
    x = features([parse(s) for s in sources])
    return round(sum(w * v for w, v in zip(WEIGHTS, x)))


# ---------------------------------------------------------------- mods on this PC
def local_addons() -> pathlib.Path:
    """The game's own mod folder; Documents may have been moved (OneDrive)."""
    docs = str(pathlib.Path.home() / "Documents")
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders") as k:
            docs = os.path.expandvars(winreg.QueryValueEx(k, "Personal")[0])
    except (ImportError, OSError):
        pass
    return pathlib.Path(docs) / "My Games" / "ArmaReforger" / "addons"


STORE = settings.LOCAL_DIR / "script-mods"      # mods Panelito downloaded only to count and test them
DONE = ".panelito"                              # in a mod's folder there: the download finished


def local_mods(want=None) -> dict:
    """{GUID: (folder, version)} of the mods on this PC: the game's own copies and the ones downloaded for testing.
    want: {GUID: version}, which copy to take when there are two."""
    out = {}
    for base, ours in ((local_addons(), False), (STORE / "addons", True)):
        try:
            folders = list(base.iterdir())
        except OSError:
            continue
        for d in folders:
            m = re.search(r"_([0-9A-F]{16})$", d.name)
            if not m or not any(d.glob("*.gproj")) or (ours and not (d / DONE).exists()):
                continue
            i, ver = m.group(1), version_of(_read(d / "ServerData.json"))
            if i not in out or (want or {}).get(i) == ver:
                out[i] = (d, ver)
    return out


def _read(p) -> bytes:
    try:
        return p.read_bytes()
    except OSError:
        return b""


def version_of(server_data: bytes) -> str:
    try:
        return str(json.loads(server_data.decode("utf-8-sig"))["revision"]["version"])
    except (ValueError, KeyError, TypeError):
        return ""


def local_scripts(folder) -> list[str]:
    out = []
    for p in sorted(folder.rglob("*.pak")):
        with open(p, "rb") as f:
            size, o, index = p.stat().st_size, 12, b""
            while o + 8 <= size:
                f.seek(o)
                kind, n = struct.unpack(">4sI", f.read(8))
                if kind == b"FILE":
                    index = f.read(n)
                    break
                o += 8 + n
            for _, off, packed, real in pak_index(index) if index else []:
                f.seek(off)
                out.append(unpack(f.read(packed), real))
    return out


# ---------------------------------------------------------------- crashes
def crash_reason(log: str) -> dict:
    """Did this console.log end in a crash while loading scripts? {"kind": "", "limit", "statics" or "compile"}"""
    rounds = [m.start() for m in re.finditer(r"SCRIPT +: Compiling Game scripts", log)]
    end = log[rounds[-1]:] if rounds else log          # the last round of compiling: base game first, then the mods
    if "Module: Game; loaded" in end:
        return {"kind": ""}
    if "Too many instructions per function" in end:
        return {"kind": "statics"}
    if m := re.search(r"SCRIPT\s+\(E\): (?!Virtual Machine|Can't compile \")(.+)", end):
        if "Can't compile" in end:
            return {"kind": "compile", "line": m.group(1).strip()[:300]}
    if "Application crashed" in end and ("Compiling Game scripts" in end or "#InitGlobals" in end):
        return {"kind": "limit"}
    return {"kind": ""}


def loaded_mods(log: str) -> list[str]:
    """GUIDs of the mods in the last "Loaded addons" list of a console.log."""
    if "Loaded addons:" not in log:
        return []
    part = log.rsplit("Loaded addons:", 1)[1].split("GameProject load", 1)[0]
    return [g for g in re.findall(r"guid: '([0-9A-F]{16})'", part) if g not in GAME_PARTS]
