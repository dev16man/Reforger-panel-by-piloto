# Panelito by Piloto - one-click installer (also updates an existing install).
#
#   Double-click Install-Panelito.cmd, or paste this into PowerShell:
#   irm https://raw.githubusercontent.com/dev16man/Reforger-panel-by-piloto/release/install.ps1 | iex
#
# What it does, all for the current Windows user only (no admin rights needed):
#   1. makes sure Microsoft Edge WebView2 is there (it draws the panel window)
#   2. installs uv, a small tool that installs Python apps (Python itself comes with it)
#   3. installs or updates the panel from the release branch on GitHub
#   4. adds Desktop and Start menu shortcuts and starts the panel

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo   = 'dev16man/Reforger-panel-by-piloto'
$Source = "https://github.com/$Repo/archive/refs/heads/release.zip"

function Step($text) { Write-Host "`n> $text" -ForegroundColor Cyan }
function Done($text) { Write-Host "  $text" -ForegroundColor Green }

try {
    Write-Host ''
    Write-Host '  Panelito  ' -ForegroundColor White -BackgroundColor DarkMagenta -NoNewline
    Write-Host '  by Piloto - installer' -ForegroundColor Gray

    # 1. WebView2 ------------------------------------------------------------
    Step 'Checking Microsoft Edge WebView2 (draws the panel window)'
    $guid = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    $keys = "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$guid",
            "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$guid",
            "HKCU:\Software\Microsoft\EdgeUpdate\Clients\$guid"
    $wv = $keys | ForEach-Object { (Get-ItemProperty $_ -ErrorAction SilentlyContinue).pv } |
          Where-Object { $_ -and $_ -ne '0.0.0.0' } | Select-Object -First 1
    if ($wv) { Done "Already installed ($wv)" }
    else {
        Write-Host '  Not found. Downloading it from Microsoft...'
        $boot = Join-Path $env:TEMP 'MicrosoftEdgeWebview2Setup.exe'
        Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $boot -UseBasicParsing
        Start-Process $boot -ArgumentList '/silent', '/install' -Wait
        Done 'Installed'
    }

    # 2. uv --------------------------------------------------------------------
    Step 'Checking uv (installs the panel and its Python)'
    $bin = Join-Path $env:USERPROFILE '.local\bin'
    $env:Path = "$bin;$env:Path"
    $uv = (Get-Command uv -ErrorAction SilentlyContinue).Source
    if ($uv) { Done "Already installed" }
    else {
        Write-Host '  Installing uv from astral.sh...'
        $ErrorActionPreference = 'Continue'
        powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex" 2>&1 | Out-Null
        $ErrorActionPreference = 'Stop'
        $uv = Join-Path $bin 'uv.exe'
        if (-not (Test-Path $uv)) { throw 'uv did not install. Check your internet connection and try again.' }
        Done 'Installed'
    }

    # 3. the panel -------------------------------------------------------------
    $running = Get-Process -ErrorAction SilentlyContinue |
               Where-Object { $_.Path -like '*\uv\tools\reforger-panel\*' -or $_.ProcessName -eq 'reforger-panel' }
    if ($running) {
        Step 'Closing Panelito so it can be updated'
        $running | Stop-Process -Force
        Start-Sleep 2
    }
    Step 'Installing Panelito (the first time takes a minute)'
    # uv prints progress on stderr; Windows PowerShell 5.1 would treat that as an error
    $ErrorActionPreference = 'Continue'
    $out = & $uv tool install --force --refresh-package reforger-panel --python '>=3.12' $Source 2>&1 | ForEach-Object { "$_" }
    $code = $LASTEXITCODE
    $toolBin = ((& $uv tool dir --bin 2>$null) | Out-String).Trim()
    $toolDir = ((& $uv tool dir 2>$null) | Out-String).Trim()
    $ico = Join-Path $toolDir 'reforger-panel\Lib\site-packages\reforger_panel\field-radio.ico'
    & $uv tool update-shell 2>&1 | Out-Null   # lets 'reforger-panel' work in new terminals
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) { $out | Select-Object -Last 15 | ForEach-Object { Write-Host "  $_" }; throw 'Installing the panel failed (see the lines above).' }
    $exe = Join-Path $toolBin 'reforger-panel.exe'
    if (-not (Test-Path $exe)) { throw "Installed, but $exe is missing." }
    Done 'Installed'

    # 4. shortcuts + start -----------------------------------------------------
    Step 'Adding shortcuts'
    $shell = New-Object -ComObject WScript.Shell
    $places = @([Environment]::GetFolderPath('Desktop'),
                (Join-Path ([Environment]::GetFolderPath('Programs')) ''))
    foreach ($dir in $places) {
        $lnk = $shell.CreateShortcut((Join-Path $dir 'Panelito.lnk'))
        $lnk.TargetPath = $exe
        $lnk.Description = 'Panelito by Piloto'
        if ($ico -and (Test-Path $ico)) { $lnk.IconLocation = "$ico,0" }
        $lnk.Save()
    }
    Done 'Desktop and Start menu: Panelito'

    Step 'Starting Panelito'
    Start-Process $exe
    Write-Host ''
    Write-Host '  All done. Log in with your own qPanel account in the window that opens' -ForegroundColor Green
    Write-Host '  and tick "Keep me logged in". Next time, start it from the Panelito shortcut.' -ForegroundColor Green
    Write-Host ''
}
catch {
    Write-Host ''
    Write-Host "  Something went wrong: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host '  Send a screenshot of this window to Piloto.' -ForegroundColor Red
    Write-Host ''
}
