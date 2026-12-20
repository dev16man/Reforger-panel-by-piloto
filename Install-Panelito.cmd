@echo off
title Panelito installer
rem Double-click to install or update Panelito. Downloads the latest installer from GitHub and runs it.
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/dev16man/Reforger-panel-by-piloto/release/install.ps1 | iex"
echo.
pause
