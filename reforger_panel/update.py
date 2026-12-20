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
    """Version on the release branch, or '' if no repo is set / GitHub can't be reached.

    GitHub's API first: raw.githubusercontent.com keeps serving the old file for a while after a push."""
    if not settings.GITHUB_REPO:
        return ""
    tries = [
        urllib.request.Request(f"https://api.github.com/repos/{settings.GITHUB_REPO}/contents/pyproject.toml?ref=release",
                               headers={"Accept": "application/vnd.github.raw", "User-Agent": "reforger-panel"}),
        urllib.request.Request(f"https://raw.githubusercontent.com/{settings.GITHUB_REPO}/release/pyproject.toml",
                               headers={"User-Agent": "reforger-panel"}),
    ]
    for req in tries:
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                text = r.read().decode("utf-8", "replace")
        except OSError:
            continue
        m = re.search(r'^version\s*=\s*"([^"]+)"', text, re.M)
        if m:
            return m.group(1)
    return ""


SOURCE = f"https://github.com/{settings.GITHUB_REPO}/archive/refs/heads/release.zip"
_NOWIN = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0


def _uv() -> str | None:
    """uv from PATH, or where its installer puts it (the panel may be started before PATH is refreshed)."""
    found = shutil.which("uv")
    if found:
        return found
    for p in (pathlib.Path.home() / ".local" / "bin" / "uv.exe", pathlib.Path.home() / ".cargo" / "bin" / "uv.exe"):
        if p.exists():
            return str(p)
    return None


def check() -> dict:
    latest = latest_version()
    return {"current": __version__, "latest": latest,
            "available": bool(latest) and _ver(latest) > _ver(__version__),
            "can_update": _uv() is not None}


def upgrade_and_restart() -> str:
    """Hand the update to a helper: Windows locks a running app's files, so the helper waits
    for this panel to close, installs the new version from the release branch, then starts it."""
    uv = _uv()
    if not uv:
        raise RuntimeError("uv not found. Run Install-Panelito.cmd again to update.")
    log = settings.LOCAL_DIR / "update.log"
    ps = ("$ids = $env:RP_PIDS -split ','; foreach ($i in $ids) { Wait-Process -Id $i -Timeout 60 -ErrorAction SilentlyContinue };"
          "Start-Sleep 1;"
          "& $env:RP_UV tool install --force --refresh-package reforger-panel --python '>=3.12' $env:RP_SRC *> $env:RP_LOG;"
          "$exe = Join-Path ((& $env:RP_UV tool dir --bin) | Out-String).Trim() 'reforger-panel.exe';"
          "Start-Process $exe")
    env = dict(os.environ, RP_PIDS=f"{os.getpid()},{os.getppid()}", RP_UV=uv, RP_SRC=SOURCE, RP_LOG=str(log))
    flags = 0
    if os.name == "nt":
        flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
    try:
        subprocess.Popen(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], env=env,
                         creationflags=flags | getattr(subprocess, "CREATE_BREAKAWAY_FROM_JOB", 0), close_fds=True)
    except OSError:
        subprocess.Popen(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], env=env,
                         creationflags=flags, close_fds=True)
    return f"Updating in the background; log: {log}"


def make_shortcut() -> str:
    """Desktop + Start menu shortcuts that start the panel without a console window."""
    exe = shutil.which("reforger-panel") or sys.argv[0]
    ps = ("$sh=New-Object -ComObject WScript.Shell;"
          "foreach($d in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'))){"
          "$s=$sh.CreateShortcut((Join-Path $d 'Panelito.lnk'));$s.TargetPath=$env:EXE;"
          "$s.Description='Panelito by Piloto';$s.Save()};[Environment]::GetFolderPath('Desktop')")
    res = subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True, env=dict(os.environ, EXE=str(exe)),
                         capture_output=True, text=True, creationflags=_NOWIN)
    return str(pathlib.Path(res.stdout.strip() or ".") / "Panelito.lnk")
