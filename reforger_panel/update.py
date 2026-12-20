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


def _ps_quote(v) -> str:
    return "'" + str(v).replace("'", "''") + "'"


def upgrade_and_restart() -> str:
    """Hand the update to a helper: Windows locks a running app's files, so the helper waits
    for this panel to close, installs the new version from the release branch, then starts it.

    The helper is started through WMI: the panel's launcher ends everything it started when the
    panel closes, and a process WMI creates is not part of that, so it survives."""
    uv = _uv()
    if not uv:
        raise RuntimeError("uv not found. Run Install-Panelito.cmd again to update.")
    log = settings.LOCAL_DIR / "update.log"
    script = settings.LOCAL_DIR / "update.ps1"
    pids = ",".join(str(p) for p in {os.getpid(), os.getppid()})
    script.write_text(f"""# written by Panelito when you click Update
$ErrorActionPreference = 'Continue'
$uv = {_ps_quote(uv)}
Start-Transcript -Path {_ps_quote(log)} -Force | Out-Null
'Waiting for Panelito to close...'
foreach ($i in @({pids})) {{ Wait-Process -Id $i -Timeout 60 -ErrorAction SilentlyContinue }}
Start-Sleep 2
'Installing the new version...'
& $uv tool install --force --refresh-package reforger-panel --python '>=3.12' {_ps_quote(SOURCE)} 2>&1 | ForEach-Object {{ "$_" }}
"uv exit code: $LASTEXITCODE"
$bin = ((& $uv tool dir --bin 2>$null) | Out-String).Trim()
$exe = Join-Path $bin 'reforger-panel.exe'
"Starting $exe"
Start-Process $exe
Stop-Transcript | Out-Null
""", encoding="utf-8-sig")
    cmd = f'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{script}"'
    launch = ("$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ShowWindow=[uint16]0};"
              "$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create "
              "-Arguments @{CommandLine=$env:RP_CMD; ProcessStartupInformation=$si};"
              "if ($r.ReturnValue -ne 0) { exit 1 }")
    res = subprocess.run(["powershell", "-NoProfile", "-Command", launch], env=dict(os.environ, RP_CMD=cmd),
                         capture_output=True, text=True, timeout=60, creationflags=_NOWIN)
    if res.returncode != 0:
        raise RuntimeError("Couldn't start the updater. Run Install-Panelito.cmd again to update. "
                           + (res.stderr or res.stdout).strip()[-200:])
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
