"""Updates from GitHub (the protected `release` branch) and a desktop shortcut.

Nothing here talks to qPanel. Updating = `uv tool upgrade reforger-panel`, then start again.
"""
import os
import pathlib
import re
import shutil
import subprocess
import sys
import urllib.request

from . import __version__, settings


def _ver(v: str) -> tuple:
    return tuple(int(x) for x in re.findall(r"\d+", v)[:3])


def latest_version() -> str:
    """Version on the release branch, or '' if no repo is set / GitHub can't be reached."""
    if not settings.GITHUB_REPO:
        return ""
    url = f"https://raw.githubusercontent.com/{settings.GITHUB_REPO}/release/pyproject.toml"
    try:
        with urllib.request.urlopen(url, timeout=5) as r:
            text = r.read().decode("utf-8", "replace")
    except OSError:
        return ""
    m = re.search(r'^version\s*=\s*"([^"]+)"', text, re.M)
    return m.group(1) if m else ""


def check() -> dict:
    latest = latest_version()
    return {"current": __version__, "latest": latest,
            "available": bool(latest) and _ver(latest) > _ver(__version__),
            "can_update": shutil.which("uv") is not None}


def upgrade_and_restart() -> str:
    """Run uv tool upgrade, then start the new version and let this one close."""
    uv = shutil.which("uv")
    if not uv:
        raise RuntimeError("uv not found. Update by hand: uv tool upgrade reforger-panel")
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    res = subprocess.run([uv, "tool", "upgrade", "reforger-panel"], capture_output=True, text=True,
                         timeout=300, creationflags=flags)
    if res.returncode != 0:
        raise RuntimeError("Update failed: " + (res.stderr or res.stdout).strip()[-400:])
    exe = shutil.which("reforger-panel")
    if exe:
        subprocess.Popen([exe], creationflags=flags, close_fds=True)
    return (res.stdout or res.stderr).strip()[-300:]


def make_shortcut() -> str:
    """Desktop shortcut that starts the panel without a console window."""
    exe = shutil.which("reforger-panel") or sys.argv[0]
    desktop = pathlib.Path(os.environ.get("USERPROFILE", pathlib.Path.home())) / "Desktop"
    lnk = desktop / "Reforger Panelito.lnk"
    ps = ("$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK);"
          "$s.TargetPath=$env:EXE;$s.WindowStyle=7;$s.Description='Reforger Panelito by Piloto';$s.Save()")
    env = dict(os.environ, LNK=str(lnk), EXE=str(exe))
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True, env=env,
                   creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
    return str(lnk)
