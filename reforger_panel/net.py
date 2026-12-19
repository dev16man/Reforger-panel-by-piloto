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


def rcon(password: str, command: str, port: int | None = None, timeout: float = 5) -> str:
    """Log in, send one command, return the answer text. Raises RuntimeError on failure."""
    addr = (settings.HOST, port or settings.RCON_PORT_DEFAULT)
    with _rcon_lock, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.settimeout(timeout)
        try:
            s.sendto(_pkt(b"\xff\x00" + password.encode()), addr)
            while True:
                data, _ = s.recvfrom(65535)
                if data[7:8] == b"\x00":
                    if data[8:9] != b"\x01":
                        raise RuntimeError("RCON password refused (it may have just been changed)")
                    break
        except socket.timeout:
            raise RuntimeError("RCON: no answer (server down or restarting?)") from None

        s.sendto(_pkt(b"\xff\x01\x00" + command.encode()), addr)
        parts: dict[int, bytes] = {}
        messages: list[bytes] = []
        seen = []                      # (type, seq, length) for the debug line, no content
        expected = None
        deadline = time.time() + timeout
        quiet_after = None             # once we have something, wait a little for more
        s.settimeout(0.5)
        while time.time() < deadline and not (quiet_after and time.time() > quiet_after):
            try:
                data, _ = s.recvfrom(65535)
            except socket.timeout:
                continue
            kind = data[7:8]
            seen.append((kind.hex(), data[8], len(data) - 9))
            if kind == b"\x02":  # server message: must be acknowledged
                s.sendto(_pkt(b"\xff\x02" + data[8:9]), addr)
                messages.append(data[9:])
                quiet_after = time.time() + 1.5
                continue
            if kind == b"\x01" and data[8:9] == b"\x00":
                body = data[9:]
                if body[:1] == b"\x00" and len(body) >= 3:   # multi-part answer
                    expected = body[1]
                    parts[body[2]] = body[3:]
                    if len(parts) == expected:
                        quiet_after = time.time() + 0.3
                else:
                    parts[0] = body
                    # an empty reply may only mean "received": keep listening a bit
                    quiet_after = time.time() + (2.0 if not body else 0.3)
        if command.split()[0] != "#players":
            print(f"[rcon] {command.split()[0]} packets (type, seq, bytes): {seen}", flush=True)
        text = b"".join(parts[i] for i in sorted(parts)).decode("utf-8", "replace")
        if not text.strip() and messages:
            text = b"\n".join(messages).decode("utf-8", "replace")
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
