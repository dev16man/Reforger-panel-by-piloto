"""Talking to the game server directly: BattlEye-protocol RCON and the A2S status query."""
import re
import socket
import struct
import threading
import time
import zlib

from . import settings

_rcon_lock = threading.Lock()


def _pkt(payload: bytes) -> bytes:
    return b"BE" + struct.pack("<I", zlib.crc32(payload) & 0xFFFFFFFF) + payload


class _Session:
    """One logged-in BattlEye RCON connection, kept open and reused for every command.

    Logging in again for each command made the server list a new client every few seconds
    (up to its limit of 16), because it only forgets a client after ~45 s of silence.
    A reader thread answers the server's pushed messages straight away, as the protocol requires."""

    def __init__(self, password: str, addr):
        self.password, self.addr = password, addr
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.settimeout(0.5)
        self.seq = 0
        self.cv = threading.Condition()
        self.replies: dict[int, dict] = {}    # seq -> {"parts": {}, "expected": n, "done": bool}
        self.login: bool | None = None
        self.alive = True
        self.last_sent = 0.0
        threading.Thread(target=self._read, daemon=True).start()
        threading.Thread(target=self._keepalive, daemon=True).start()

    def _send(self, payload: bytes):
        self.sock.sendto(_pkt(payload), self.addr)
        self.last_sent = time.time()

    def _read(self):
        while self.alive:
            try:
                data, _ = self.sock.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                break
            kind = data[7:8]
            with self.cv:
                if kind == b"\x00":                         # login answer
                    self.login = data[8:9] == b"\x01"
                elif kind == b"\x02":                       # server message: acknowledge it
                    try:
                        self.sock.sendto(_pkt(b"\xff\x02" + data[8:9]), self.addr)
                    except OSError:
                        pass
                    # Some answers (e.g. #players) arrive this way after an empty reply
                    for r in self.replies.values():
                        r["msgs"].append(data[9:])
                        r["last_msg"] = time.time()
                elif kind == b"\x01":                       # answer to one of our commands
                    seq, body = data[8], data[9:]
                    r = self.replies.get(seq)
                    if r is not None:
                        if body[:1] == b"\x00" and len(body) >= 3:   # multi-part answer
                            r["expected"] = body[1]
                            r["parts"][body[2]] = body[3:]
                            r["done"] = len(r["parts"]) == r["expected"]
                        else:
                            r["parts"][0] = body
                            r["done"] = True
                self.cv.notify_all()

    def _keepalive(self):
        while self.alive:
            time.sleep(5)
            if self.alive and self.login and time.time() - self.last_sent > 30:
                try:
                    self.command("", timeout=5)             # empty command = "still here"
                except RuntimeError:
                    self.close()

    def open(self, timeout: float):
        with self.cv:
            self.login = None
            self._send(b"\xff\x00" + self.password.encode())
            if not self.cv.wait_for(lambda: self.login is not None, timeout):
                raise RuntimeError("RCON: no answer (server down or restarting?)")
            if not self.login:
                raise RuntimeError("RCON password refused (it may have just been changed)")

    def command(self, command: str, timeout: float = 5) -> str:
        with self.cv:
            seq = self.seq
            self.seq = (self.seq + 1) % 256
            r = self.replies[seq] = {"parts": {}, "expected": None, "done": False, "msgs": [], "last_msg": 0.0}
            self._send(b"\xff\x01" + bytes([seq]) + command.encode())
            ok = self.cv.wait_for(lambda: r["done"], timeout)
            if ok and command and not any(r["parts"].values()):
                # empty reply = "received"; the real answer may follow as server messages
                end = time.time() + 2.0
                while time.time() < end:
                    quiet = r["last_msg"] and time.time() - r["last_msg"] > 0.4
                    if quiet:
                        break
                    self.cv.wait(0.1)
            del self.replies[seq]
        if not ok:
            raise RuntimeError("RCON: no answer (server down or restarting?)")
        text = b"".join(r["parts"][i] for i in sorted(r["parts"])).decode("utf-8", "replace")
        if not text.strip() and r["msgs"]:
            text = b"\n".join(r["msgs"]).decode("utf-8", "replace")
        return text

    def close(self):
        self.alive = False
        try:
            self.sock.close()
        except OSError:
            pass


_session: _Session | None = None


def rcon(password: str, command: str, port: int | None = None, timeout: float = 5) -> str:
    """Send one command over the shared RCON login and return the answer text.
    Raises RuntimeError on failure. Logs in again if the server forgot us (restart, new password)."""
    global _session
    addr = (settings.HOST, port or settings.RCON_PORT_DEFAULT)
    with _rcon_lock:
        for attempt in (1, 2):
            if _session is None or not _session.alive or _session.password != password or _session.addr != addr:
                if _session is not None:
                    _session.close()
                _session = _Session(password, addr)
                try:
                    _session.open(timeout)
                except RuntimeError:
                    _session.close()
                    _session = None
                    raise
            try:
                text = _session.command(command, timeout)
                break
            except RuntimeError:
                _session.close()
                _session = None
                if attempt == 2:
                    raise
        # Drop the server's own status lines ("Logged In! Client ID: #7", "Processing Command: ...").
        keep = [ln for ln in text.splitlines()
                if not re.match(r"\s*(Logged In!|Processing Command:)", ln)]
        return "\n".join(keep)


def a2s_info(timeout: float = 3) -> dict:
    """Public status query (no login). Returns {} if the server doesn't answer."""
    req = b"\xff\xff\xff\xffTSource Engine Query\x00"
    addr = (settings.HOST, settings.QUERY_PORT)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.settimeout(timeout)
        try:
            s.sendto(req, addr)
            data, _ = s.recvfrom(65535)
            if data[4:5] == b"A":
                s.sendto(req + data[5:9], addr)
                data, _ = s.recvfrom(65535)
        except (socket.timeout, OSError):
            return {}
    try:
        p = data[6:]
        fields = []
        for _ in range(4):
            i = p.index(b"\x00")
            fields.append(p[:i].decode("utf-8", "replace"))
            p = p[i + 1:]
        out = {"name": fields[0], "map": fields[1], "players": p[2], "max_players": p[3]}
        try:
            rest = p[9:]
            out["version"] = rest[:rest.index(b"\x00")].decode("utf-8", "replace")
        except (ValueError, IndexError):
            pass
        return out
    except (ValueError, IndexError):
        return {}
