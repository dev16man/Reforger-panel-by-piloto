# Reforger Panelito

<sub>by Piloto</sub>

Desktop panel for our Arma Reforger server: status, restart, players (kick/ban), activity history,
and for modders the files, live console and RCON. It uses **your own qPanel login**; nothing is
stored on any other server.

## Install (once)

1. Open **PowerShell** and install `uv` (a small tool that installs Python apps):

   ```powershell
   powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
   ```

   Close PowerShell and open it again.

2. Install the panel:

   ```powershell
   uv tool install git+https://github.com/dev16man/Reforger-panel-by-piloto@release
   ```

3. Start it:

   ```powershell
   reforger-panel
   ```

   In the panel, click **Create desktop shortcut** so next time you can start it from the desktop.

## First start

- A **qPanel** window opens. Log in with **your own** qPanel account and tick **Keep me logged in**.
- The panel connects by itself and moves the qPanel window out of the way.
- What you see depends on your qPanel rights: **Admins** get status, restart and players;
  **Modders** also get files, console and RCON; the **owner** also gets the Team tab.
- Click your name at the top right and choose **Appearance** to pick a theme or switch between compact and normal layout.

## Updates

When a new version is out, an **Update** button appears at the top. Click it; the panel restarts.
(By hand: `uv tool upgrade reforger-panel`.)

## Privacy and safety

- Your qPanel password is typed into qPanel's own page; the panel never sees or stores it.
- The panel keeps itself up to date while it's open: server status, players, console and files refresh every few seconds.
- Every change (file saves, kicks, bans, restarts, team changes) is logged with your name.
- Problems: run `reforger-panel-debug` to see the log in a terminal.
