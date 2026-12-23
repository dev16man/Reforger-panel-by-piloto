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


_found_sha = ""   # the release commit the last check saw: the update installs exactly that


def _release_sha() -> str:
    """The commit the release branch is on right now, from git's own refs list: answered live
    (no cache) and not counted against GitHub's 60-an-hour API limit."""
    req = urllib.request.Request(f"https://github.com/{settings.GITHUB_REPO}.git/info/refs?service=git-upload-pack",
                                 headers={"User-Agent": "git/2.40 (reforger-panel)"})
    with urllib.request.urlopen(req, timeout=5) as r:
        data = r.read(200_000).decode("ascii", "replace")
    m = re.search(r"([0-9a-f]{40}) refs/heads/release\b", data)
    return m.group(1) if m else ""


def _version_in(text: str) -> str:
    m = re.search(r'^version\s*=\s*"([^"]+)"', text, re.M)
    return m.group(1) if m else ""


def latest_version() -> str:
    """Version on the release branch, or '' if no repo is set / GitHub can't be reached.

    First the release commit (live) and pyproject.toml at that exact commit (never stale); then
    GitHub's API, then the raw branch file (both can lag a few minutes after a push)."""
    global _found_sha
    if not settings.GITHUB_REPO:
        return ""
    try:
        sha = _release_sha()
        if sha:
            req = urllib.request.Request(f"https://raw.githubusercontent.com/{settings.GITHUB_REPO}/{sha}/pyproject.toml",
                                         headers={"User-Agent": "reforger-panel"})
            with urllib.request.urlopen(req, timeout=5) as r:
                v = _version_in(r.read().decode("utf-8", "replace"))
            if v:
                _found_sha = sha
                return v
    except OSError:
        pass
    tries = [
        urllib.request.Request(f"https://api.github.com/repos/{settings.GITHUB_REPO}/contents/pyproject.toml?ref=release",
                               headers={"Accept": "application/vnd.github.raw", "User-Agent": "reforger-panel"}),
        urllib.request.Request(f"https://raw.githubusercontent.com/{settings.GITHUB_REPO}/release/pyproject.toml",
                               headers={"User-Agent": "reforger-panel"}),
    ]
    for req in tries:
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                v = _version_in(r.read().decode("utf-8", "replace"))
        except OSError:
            continue
        if v:
            return v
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


# The helper shows its own small window: the panel is closed while it works.
_UPDATER = r"""# written by Panelito when you click Update
$ErrorActionPreference = 'Continue'
$uv = @UV@; $log = @LOG@; $src = @SRC@; $old = @OLD@
"Panelito update from $old  $(Get-Date)" | Set-Content $log
function Log($t) { $t | Add-Content $log }

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$bg = [System.Drawing.Color]::FromArgb(14,19,32); $fg = [System.Drawing.Color]::FromArgb(230,233,242)
$dim = [System.Drawing.Color]::FromArgb(150,158,180)
$f = New-Object System.Windows.Forms.Form
$f.Text = 'Updating Panelito'; $f.Size = New-Object System.Drawing.Size(440,190)
$f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false
$f.BackColor = $bg; $f.ForeColor = $fg; $f.TopMost = $true; $f.ShowInTaskbar = $true
$h = New-Object System.Windows.Forms.Label
$h.Text = 'Updating Panelito'; $h.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 13)
$h.Location = New-Object System.Drawing.Point(22,16); $h.AutoSize = $true; $f.Controls.Add($h)
$st = New-Object System.Windows.Forms.Label
$st.Font = New-Object System.Drawing.Font('Segoe UI', 10); $st.ForeColor = $dim
$st.Location = New-Object System.Drawing.Point(24,52); $st.Size = New-Object System.Drawing.Size(390,40); $f.Controls.Add($st)
$pb = New-Object System.Windows.Forms.ProgressBar
$pb.Location = New-Object System.Drawing.Point(24,98); $pb.Size = New-Object System.Drawing.Size(376,10)
$pb.Maximum = 100; $f.Controls.Add($pb)
$btn = New-Object System.Windows.Forms.Button
$btn.Text = 'Close'; $btn.Location = New-Object System.Drawing.Point(320,118); $btn.Size = New-Object System.Drawing.Size(80,28)
$btn.FlatStyle = 'Flat'; $btn.Visible = $false; $btn.Add_Click({ $f.Close() }); $f.Controls.Add($btn)
$f.Show(); $f.Activate()
function Pump($ms) { $end = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $end) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 40 } }
function Stage($text, $pct, $marquee) {
    $st.Text = $text; Log $text
    if ($marquee) { $pb.Style = 'Marquee'; $pb.MarqueeAnimationSpeed = 25 } else { $pb.Style = 'Continuous'; $pb.Value = $pct }
    Pump 150
}
function Fail($text) {
    Log "FAILED: $text"
    $pb.Style = 'Continuous'; $pb.Value = 0
    $h.Text = 'Update failed'; $st.ForeColor = [System.Drawing.Color]::FromArgb(255,138,138)
    $st.Text = "$text`nRun Install-Panelito.cmd to update by hand."; $btn.Visible = $true
    while ($f.Visible) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 50 }
    exit 1
}

Stage 'Step 1 of 3: waiting for Panelito to close...' 10 $false
foreach ($id in @(@PIDS@)) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    $until = (Get-Date).AddSeconds(60)
    while ($p -and -not $p.HasExited -and (Get-Date) -lt $until) { Pump 200 }
}
Pump 1500

Stage 'Step 2 of 3: downloading and installing the new version...' 0 $true
$out = Join-Path $env:TEMP 'panelito-update-out.txt'; $err = Join-Path $env:TEMP 'panelito-update-err.txt'
$proc = Start-Process -FilePath $uv -ArgumentList @('tool','install','--force','--refresh-package','reforger-panel','--python','">=3.12"',$src) `
        -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
$null = $proc.Handle   # without this PowerShell never reports the exit code
while (-not $proc.HasExited) { Pump 200 }
$proc.WaitForExit()
Get-Content $out, $err -ErrorAction SilentlyContinue | Add-Content $log
if ($proc.ExitCode -ne 0) { Fail "Installing failed (code $($proc.ExitCode)). Details are in $log" }

Stage 'Step 3 of 3: starting Panelito...' 90 $false
$bin = ((& $uv tool dir --bin 2>$null) | Out-String).Trim()
$exe = Join-Path $bin 'reforger-panel.exe'
if (-not (Test-Path $exe)) { Fail "Installed, but $exe is missing." }
Start-Process $exe
$pb.Value = 100; $st.Text = 'Done. Panelito is opening.'; Log 'Started'
Pump 2500
$f.Close()
"""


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
    body = (_UPDATER.replace("@UV@", _ps_quote(uv)).replace("@LOG@", _ps_quote(log))
            .replace("@PIDS@", pids).replace("@SRC@", _ps_quote(
                f"https://github.com/{settings.GITHUB_REPO}/archive/{_found_sha}.zip" if _found_sha else SOURCE)).replace("@OLD@", _ps_quote(__version__)))
    script.write_text(body, encoding="utf-8-sig")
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


ICON = pathlib.Path(__file__).with_name("field-radio.ico")


def refresh_shortcut_icon() -> None:
    """Give Panelito shortcuts made by older versions the current icon. Runs once per icon; never adds a shortcut."""
    if "site-packages" not in ICON.parts:
        return      # running from a source folder: a shortcut must not depend on that
    mark = settings.LOCAL_DIR / "shortcut-icon.txt"
    want = f"{ICON}|{ICON.stat().st_size}"
    if mark.exists() and mark.read_text("utf-8") == want:
        return
    ps = ("$sh=New-Object -ComObject WScript.Shell;"
          "foreach($d in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'))){"
          "$p=Join-Path $d 'Panelito.lnk';if(Test-Path -LiteralPath $p){"
          "$s=$sh.CreateShortcut($p);$s.IconLocation=$env:ICO+',0';$s.Save()}}")
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True, env=dict(os.environ, ICO=str(ICON)),
                   capture_output=True, timeout=60, creationflags=_NOWIN)
    mark.write_text(want, "utf-8")


def make_shortcut() -> str:
    """Desktop + Start menu shortcuts that start the panel without a console window."""
    exe = shutil.which("reforger-panel") or sys.argv[0]
    ps = ("$sh=New-Object -ComObject WScript.Shell;"
          "foreach($d in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'))){"
          "$s=$sh.CreateShortcut((Join-Path $d 'Panelito.lnk'));$s.TargetPath=$env:EXE;"
          "$s.Description='Panelito by Piloto';$s.IconLocation=$env:ICO+',0';$s.Save()};[Environment]::GetFolderPath('Desktop')")
    res = subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True, env=dict(os.environ, EXE=str(exe), ICO=str(ICON)),
                         capture_output=True, text=True, creationflags=_NOWIN)
    return str(pathlib.Path(res.stdout.strip() or ".") / "Panelito.lnk")
