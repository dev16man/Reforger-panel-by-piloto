# Panelito

<sub>by Piloto</sub>

Desktop panel for our Arma Reforger server: status, restart, players (kick/ban), activity history,
and for modders the files, live console and RCON. It uses **your own qPanel login**; nothing is
stored on any other server.

## Install (one click)

1. Open **[Install-Panelito.cmd](https://github.com/dev16man/Reforger-panel-by-piloto/blob/release/Install-Panelito.cmd)**,
   click the **Download raw file** button (the arrow at the top right of the file), then double-click the downloaded file.
   If Windows says *"Windows protected your PC"*, click **More info**, then **Run anyway**.
2. Wait about a minute. The installer sets everything up (no admin rights needed),
   adds a **Panelito** shortcut to your Desktop and Start menu, and starts the panel.

Or paste this into **PowerShell** instead:

```powershell
irm https://raw.githubusercontent.com/dev16man/Reforger-panel-by-piloto/release/install.ps1 | iex
```

What it installs, for your Windows user only: Microsoft Edge WebView2 if it's missing (it draws the
window; most PCs already have it), [uv](https://docs.astral.sh/uv/) (installs the panel and its own
Python), and the panel itself. Running the installer again updates the panel.

## First start

- A **qPanel** window opens. Log in with **your own** qPanel account and tick **Keep me logged in**.
- The panel connects by itself and moves the qPanel window out of the way.
- What you see depends on your qPanel rights: **Admins** get status, restart and players;
  **Modders** also get files, console and RCON; the **owner** also gets the Team tab.
- Click your name at the top right and choose **Appearance** to pick a theme or switch between compact and normal layout.

## Updates

When a new version is out, an **Update** button appears at the top. Click it; the panel restarts.
(By hand: run the installer again.)

## Privacy and safety

- Your qPanel password is typed into qPanel's own page; the panel never sees or stores it.
- The panel keeps itself up to date while it's open: server status, players, console and files refresh every few seconds.
- Every change (file saves, kicks, bans, restarts, team changes) is logged with your name.
- Problems: run `reforger-panel-debug` to see the log in a terminal.
