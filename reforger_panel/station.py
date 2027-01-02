"""Live radio stations: reads an internet stream (MP3 or AAC) and turns it into 48 kHz stereo 16-bit sound.

Windows decodes: the decoders are a part of it (Media Foundation), used here without any other package."""
import ctypes
import html
import ipaddress
import json
import socket
import ssl
import struct
import urllib.error
import urllib.parse
import urllib.request
import uuid

RATE = 48000
AGENT = "Mozilla/5.0 (radio)"
_NEED_MORE, _CHANGED = 0xC00D6D72, 0xC00D6D61


def _g(text):
    return (ctypes.c_ubyte * 16).from_buffer_copy(uuid.UUID(text).bytes_le)


def _format(tag):
    return _g(f"{tag:08x}-0000-0010-8000-00aa00389b71")


_TRANSFORM = _g("bf94c121-5b05-4e6f-8000-ba598961414d")
_MP3, _AAC = _g("bbeea841-0a63-4f52-a7ab-a9b3a84ed38a"), _g("32d186a7-218f-4c75-8876-dd77273a8999")
_RESAMPLER = _g("f447b69e-1884-4a7e-8055-346f74d6edb3")
_MAJOR, _SUB = _g("48eba18e-f8c9-4687-bf11-0a74c9f96a8f"), _g("f7e34c9a-42e8-4714-b74b-cb29d72c35e5")
_CHANNELS, _HZ = _g("37e48bf5-645e-4c5b-89de-ada9e29b696a"), _g("5faeeae7-0290-4c31-9e8a-c534f68d9dba")
_BYTES, _BLOCK = _g("1aab75c8-cfef-451c-ab95-ac034b8e1731"), _g("322de230-9eeb-43bd-ab7a-ff412251541d")
_BITS, _PAYLOAD = _g("f2deb57f-40fa-4764-aa33-ed4f2d1ff669"), _g("bfbabe79-7434-4d1c-94f0-72a3b9e17188")
_EXTRA = _g("b6bc765f-4c3b-40a4-bd51-2535b66fe09d")
_AUDIO = _format(0x73647561)
_P, _U = ctypes.c_void_p, ctypes.c_uint32


class _Out(ctypes.Structure):
    _fields_ = [("stream", _U), ("sample", _P), ("status", _U), ("events", _P)]


class _Info(ctypes.Structure):
    _fields_ = [("flags", _U), ("size", _U), ("align", _U)]


class _Com:
    """A COM object; call(number in its table, types, values)."""
    def __init__(self, pointer):
        self.p = pointer

    def raw(self, n, types, *values):
        table = ctypes.cast(self.p, ctypes.POINTER(ctypes.POINTER(_P))).contents
        return ctypes.WINFUNCTYPE(ctypes.c_long, _P, *types)(table[n])(self.p, *values) & 0xFFFFFFFF

    def call(self, n, types, *values):
        code = self.raw(n, types, *values)
        if code & 0x80000000:
            raise RuntimeError(f"Windows can't decode this station ({code:08X}).")

    def __del__(self):
        if self.p:
            self.raw(2, ())
            self.p = None


def _new(make, *args):
    p = _P()
    code = make(*args, ctypes.byref(p)) & 0xFFFFFFFF
    if code & 0x80000000:
        raise RuntimeError(f"Windows can't play sound here ({code:08X}).")
    return _Com(p.value)


class _Step:
    """One decoder or resampler of Windows."""
    def __init__(self, kind, given):
        ole = ctypes.windll.ole32
        ole.CoCreateInstance.argtypes = [_P, _P, _U, _P, _P]
        self.mf = ctypes.windll.mfplat
        self.it = _new(ole.CoCreateInstance, ctypes.byref(kind), None, 1, ctypes.byref(_TRANSFORM))
        self.it.call(15, (_U, _P, _U), 0, given.p, 0)

    @staticmethod
    def type(sub, channels, rate, bits=16, **more):
        t = _new(ctypes.windll.mfplat.MFCreateMediaType)
        for key, value in ((_MAJOR, _AUDIO), (_SUB, sub)):
            t.call(24, (_P, _P), ctypes.byref(key), ctypes.byref(value))
        block = more.get("block") or channels * bits // 8
        for key, value in ((_CHANNELS, channels), (_HZ, rate), (_BITS, bits), (_BLOCK, block), (_BYTES, more.get("bytes") or rate * block)):
            t.call(21, (_P, _U), ctypes.byref(key), value)
        if "payload" in more:
            t.call(21, (_P, _U), ctypes.byref(_PAYLOAD), more["payload"])
        if "extra" in more:
            t.call(26, (_P, ctypes.c_char_p, _U), ctypes.byref(_EXTRA), more["extra"], len(more["extra"]))
        return t

    def pick(self):
        """Takes the 16-bit output the decoder offers. Returns (rate, channels)."""
        for n in range(40):
            p = _P()
            if self.it.raw(14, (_U, _U, _P), 0, n, ctypes.byref(p)) & 0x80000000:
                break
            t = _Com(p.value)
            sub = (ctypes.c_ubyte * 16)()
            t.call(10, (_P, _P), ctypes.byref(_SUB), ctypes.byref(sub))
            got = []
            for key in (_BITS, _HZ, _CHANNELS):
                v = _U()
                t.raw(7, (_P, _P), ctypes.byref(key), ctypes.byref(v))
                got.append(v.value)
            if bytes(sub) == bytes(_format(1)) and got[0] == 16 and got[2] in (1, 2):
                self.it.call(16, (_U, _P, _U), 0, t.p, 0)
                return got[1], got[2]
        raise RuntimeError("Windows can't decode this station.")

    def _sample(self, size, data=b""):
        buffer, sample = _new(self.mf.MFCreateMemoryBuffer, _U(size)), _new(self.mf.MFCreateSample)
        if data:
            at = _P()
            buffer.call(3, (_P, _P, _P), ctypes.byref(at), None, None)
            ctypes.memmove(at, data, len(data))
            buffer.call(4, ())
            buffer.call(6, (_U,), len(data))
        sample.call(42, (_P,), buffer.p)
        return sample, buffer

    def put(self, data) -> bool:
        """False when the decoder does not want this piece (a damaged frame)."""
        sample, _ = self._sample(len(data), data)           # kept in a name: freed too early otherwise
        return not self.it.raw(24, (_U, _P, _U), 0, sample.p, 0) & 0x80000000

    def take(self):
        """Yields sound, or None when the format changed and pick() is needed again."""
        while True:
            info = _Info()
            self.it.call(7, (_U, _P), 0, ctypes.byref(info))
            sample, buffer = self._sample(max(info.size, 65536))
            out, status = _Out(0, sample.p, 0, None), _U()
            code = self.it.raw(25, (_U, _U, _P, _P), 0, 1, ctypes.byref(out), ctypes.byref(status))
            if out.events:
                _Com(out.events)
            if code == _CHANGED:
                yield None
                continue
            if code & 0x80000000:
                if code != _NEED_MORE:
                    raise RuntimeError(f"Windows can't decode this station ({code:08X}).")
                return
            at, size = _P(), _U()
            buffer.call(3, (_P, _P, _P), ctypes.byref(at), None, ctypes.byref(size))
            data = ctypes.string_at(at, size.value)
            buffer.call(4, ())
            if data:
                yield data


_KBIT = {3: (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320), 2: (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160)}
_MP3_HZ = {3: (44100, 48000, 32000), 2: (22050, 24000, 16000), 0: (11025, 12000, 8000)}
_AAC_HZ = (96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350)


def frame(b, at):
    """(kind, length, rate, channels, config) of the sound frame that starts here, or None."""
    if at + 7 > len(b) or b[at] != 0xFF:
        return None
    if b[at + 1] & 0xF6 == 0xF0:                            # AAC with ADTS headers
        hz, n = (b[at + 2] >> 2) & 15, ((b[at + 3] & 3) << 11) | (b[at + 4] << 3) | (b[at + 5] >> 5)
        channels = ((b[at + 2] & 1) << 2) | (b[at + 3] >> 6)
        if hz >= len(_AAC_HZ) or n < 8 or channels not in (1, 2):
            return None
        return "aac", n, _AAC_HZ[hz], channels, struct.pack(">H", (((b[at + 2] >> 6) + 1) << 11) | (hz << 7) | (channels << 3))
    version, layer = (b[at + 1] >> 3) & 3, (b[at + 1] >> 1) & 3
    rate, hz = b[at + 2] >> 4, (b[at + 2] >> 2) & 3
    if b[at + 1] & 0xE0 != 0xE0 or version == 1 or layer != 1 or rate in (0, 15) or hz == 3:
        return None
    hertz = _MP3_HZ[version][hz]
    n = (144 if version == 3 else 72) * _KBIT[3 if version == 3 else 2][rate] * 1000 // hertz + ((b[at + 2] >> 1) & 1)
    return "mp3", n, hertz, 1 if b[at + 3] >> 6 == 3 else 2, b""


def speed(data) -> int:
    """Bytes per second of a stream, from its first whole frames. 0 = not known yet."""
    at = data.find(b"\xff")
    while at >= 0:
        f = frame(data, at)
        if f and (g := frame(data, at + f[1])) and g[0] == f[0]:
            many = 1024 if f[0] == "aac" else 1152 if f[2] >= 32000 else 576
            return max(2000, f[1] * f[2] // many)
        at = data.find(b"\xff", at + 1)
    return 0


class Decoder:
    """feed(bytes of the stream) returns 48 kHz stereo 16-bit sound. Use it in one thread only."""
    def __init__(self):
        ctypes.windll.ole32.CoInitializeEx(None, 0)
        ctypes.windll.mfplat.MFStartup(0x20070, 1)
        self._rest, self._like, self._decoder, self._resampler, self._out = b"", None, None, None, None
        self.about = ""

    def feed(self, data) -> bytes:
        b, at, out = self._rest + data, 0, []
        while True:
            f = frame(b, at)
            # two in a row, so bytes that only look like a start are not taken for one
            if f and at + f[1] + 7 > len(b):
                break
            if not f or not (g := frame(b, at + f[1])) or g[0] != f[0]:
                at = b.find(b"\xff", at + 1)
                if at < 0 or at + 7 > len(b):
                    at = len(b) if at < 0 else at
                    break
                continue
            out.append(self._frame(f, b[at:at + f[1]]))
            at += f[1]
        self._rest = b[at:][-65536:]
        return b"".join(out)

    def _frame(self, f, data) -> bytes:
        kind, n, rate, channels, config = f
        if self._like != (kind, rate, channels):
            self._like = (kind, rate, channels)
            if kind == "aac":
                given = _Step.type(_format(0x1610), channels, rate, payload=1, block=1, bytes=n * rate // 1024,
                                   extra=struct.pack("<HHHHI", 1, 0xFE, 0, 0, 0) + config)
                self._decoder = _Step(_AAC, given)
            else:
                given = _Step.type(_format(0x55), channels, rate, bits=0, block=1, bytes=n * rate // (1152 if rate >= 32000 else 576),
                                   extra=struct.pack("<HIHHH", 1, 2, n, 1, 0))
                self._decoder = _Step(_MP3, given)
            self._pick()
        if not self._decoder.put(data):
            return b""
        out = []
        for sound in self._decoder.take():
            if sound is None:
                self._pick()
                continue
            if not self._resampler:
                out.append(sound)
                continue
            self._resampler.put(sound)
            out += self._resampler.take()
        return b"".join(out)

    def _pick(self):
        rate, channels = self._decoder.pick()
        self.about = f"{self._like[0].upper()} {rate} Hz {'stereo' if channels == 2 else 'mono'}"
        if self._out == (rate, channels):
            return
        self._out, self._resampler = (rate, channels), None
        if (rate, channels) != (RATE, 2):
            pcm = _format(1)
            self._resampler, to = _Step(_RESAMPLER, _Step.type(pcm, channels, rate)), _Step.type(pcm, 2, RATE)
            self._resampler.it.call(16, (_U, _P, _U), 0, to.p, 0)


def _public(url):
    """Stations are on the internet. An address inside someone's own network is never opened."""
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise RuntimeError("The address must start with http:// or https://")
    try:
        found = {x[4][0] for x in socket.getaddrinfo(u.hostname, u.port or 80, type=socket.SOCK_STREAM)}
    except (OSError, UnicodeError, ValueError) as e:
        raise RuntimeError("The station can't be reached.") from e
    if not all(ipaddress.ip_address(x.split("%")[0]).is_global for x in found):
        raise RuntimeError("This address is not on the internet.")


class _Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _public(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPEN = urllib.request.build_opener(_Redirect)


_COMMON = {"cp1253": "αειοτνσςρκλμπηυωάέίόήύώΑΕΙΟΤΝΣΡΚΛΜΠΗΥΩ", "cp1251": "оеаинтсрвлкмдпуыяьОЕАИНТСРВЛКМДПУ"}


def words(raw: bytes) -> str:
    """The text a station sends. Nearly all use UTF-8, older ones the letters of their own country."""
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        whole = raw.decode("utf-8", "ignore")
        if e.start >= len(raw) - 3 or len(whole.encode("utf-8")) > len(raw) * .8 and sum(c > "\x7f" for c in whole) > 2:
            text = whole                                     # a long title, cut in the middle of a letter
        else:
            high, text = [b for b in raw if b > 0xBF], raw.decode("cp1252", "replace")
            if len(high) > 3 and len(high) * 2 > sum(chr(b).isalpha() for b in raw if b < 128) + len(high):
                text = max((raw.decode(c, "replace") for c in _COMMON), key=lambda t: sum(t.count(x) for x in "".join(_COMMON.values())))
    for how in ("cp1252", "latin-1"):                        # UTF-8 that the station took for something else and packed again
        try:
            text = text.encode(how).decode("utf-8")
            break
        except UnicodeError:
            pass
    return " ".join("".join(c if c.isprintable() else " " for c in html.unescape(text)).split())


def drawable(text: str) -> str:
    """Without what the font of the game has no picture for: Arabic, Hebrew, Thai, Hindi, Georgian and the like, and emoji."""
    left = " ".join("".join(" " if "\u0530" <= c <= "\u10ff" or "\u2190" <= c <= "\u2bff" or c > "\ufdff" and c < "\uff00" or c > "\uffff" else c for c in text).split())
    return left if any(c.isalnum() for c in left) else ""


class Stream:
    """An open station. read() gives (bytes, title of the song or None when it did not change)."""
    def __init__(self, url):
        self._r = self._open(url)
        self.name = words((self._r.headers.get("icy-name") or "").encode("latin-1", "replace"))
        kind = (self._r.headers.get("content-type") or "").lower()
        if "mpegurl" in kind and "apple" in kind or ".m3u8" in url:
            self.close()
            raise RuntimeError("This station sends its sound in a way that doesn't work here (HLS). Try another address of it.")
        if "mpegurl" in kind or "scpls" in kind or url.lower().split("?")[0].endswith((".m3u", ".pls")):
            text = self._r.read(20000).decode("utf-8", "replace")
            self.close()
            links = [x.split("=", 1)[-1].strip() for x in text.splitlines() if "http" in x and not x.startswith("#")]
            if not links:
                raise RuntimeError("There is no station at this address.")
            self._r = self._open(links[0])
        self._every = int(self._r.headers.get("icy-metaint") or 0)
        self._left = self._every

    @staticmethod
    def _open(url):
        _public(url)
        try:
            return _OPEN.open(urllib.request.Request(url, headers={"User-Agent": AGENT, "Icy-MetaData": "1"}), timeout=12)
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"The station answered with error {e.code}.") from e
        except (OSError, ssl.SSLError, socket.timeout, ValueError) as e:
            raise RuntimeError("The station can't be reached.") from e

    def read(self):
        n = min(4096, self._left) if self._every else 4096
        data, title = self._r.read(n), None
        if not data:
            raise RuntimeError("The station stopped sending.")
        if self._every:
            self._left -= len(data)
            if not self._left:
                self._left = self._every
                size = (self._r.read(1) or b"\0")[0] * 16
                text = self._r.read(size) if size else b""
                if b"StreamTitle='" in text:
                    title = words(text.split(b"StreamTitle='", 1)[1].split(b"';", 1)[0].rstrip(b"\0"))
        return data, title

    def close(self):
        self._r.close()


def check(url) -> dict:
    """Listens for a moment: {"name", "about", "title"}. Raises when the station can't be used."""
    s, d, got, title = Stream(url), Decoder(), 0, ""
    try:
        for _ in range(60):
            data, new = s.read()
            title = new or title
            got += len(d.feed(data))
            if got > RATE * 4:
                return {"name": s.name.strip(), "about": d.about, "title": title}
    except OSError as e:
        raise RuntimeError("The station can't be reached.") from e
    finally:
        s.close()
    raise RuntimeError("This station sends a kind of sound that can't be played. Only MP3 and AAC work.")


_BOOKS = ("de1", "de2", "fi1", "at1")          # servers of the free directory radio-browser.info


def _ask(path) -> list:
    for n, book in enumerate(_BOOKS):
        try:
            r = urllib.request.Request(f"https://{book}.api.radio-browser.info/json/stations/search?{path}", headers={"User-Agent": "radio/1.0"})
            with urllib.request.urlopen(r, timeout=8) as f:
                return json.loads(f.read())
        except (OSError, ValueError) as e:
            if n == len(_BOOKS) - 1:
                raise RuntimeError("The list of stations can't be reached right now. Try again later, or enter the address yourself.") from e


def search(text) -> list[dict]:
    """Stations by name, then by kind of music; the most popular ones without a text."""
    text, rows, seen = " ".join(str(text).split())[:80], [], set()
    for field in ("name", "tag") if text else ("",):
        ask = {"limit": 80, "order": "clickcount", "reverse": "true", "hidebroken": "true", **({field: text} if field else {})}
        for s in _ask(urllib.parse.urlencode(ask)):
            url = s.get("url_resolved") or s.get("url") or ""
            if s.get("codec") not in ("MP3", "AAC", "AAC+") or s.get("hls") or not url.startswith("http") or url in seen:
                continue
            seen.add(url)
            rows.append({"name": " ".join((s.get("name") or "").split())[:80], "url": url, "country": s.get("countrycode") or "",
                         "tags": ", ".join([t for t in (s.get("tags") or "").split(",") if t][:3]), "kbit": s.get("bitrate") or 0})
    return rows[:80]
