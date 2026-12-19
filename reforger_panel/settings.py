"""Fixed facts about our server, and where the app keeps its local files."""
import os
import pathlib

QP = "https://qp.qonzer.com"
SERVICE_ID = 7611723

HOST = "74.63.225.58"
GAME_PORT = 2000
QUERY_PORT = 2001
RCON_PORT_DEFAULT = 19989
SFTP_PORT = 8822
# Rebex SSH: group-exchange fails in asyncssh, the fixed groups work.
SFTP_KEX = ["diffie-hellman-group16-sha512", "diffie-hellman-group14-sha256"]
SFTP_HOST_KEY_SHA256 = "SHA256:C15B9j9Xg5tM7C5rUkARpIR1x29za/kEXkjozOrHqnY"

SERVER_DIR = "74.63.225.58_2000"            # the only folder in the SFTP root
SERVER_CONFIG = f"{SERVER_DIR}/server_config.json"
PROFILE_DIR = f"{SERVER_DIR}/profile"
LOGS_DIR = f"{PROFILE_DIR}/logs"
PANEL_DIR = f"{SERVER_DIR}/panel"           # our shared state: locks, log, backups

LOCK_SECONDS = 60
LOCK_RENEW_SECONDS = 20

LOCAL_DIR = pathlib.Path(os.environ.get("LOCALAPPDATA", pathlib.Path.home())) / "ReforgerPanel"
BROWSER_PROFILE = LOCAL_DIR / "browser-profile"   # qPanel login ("Keep me logged in")
LOCAL_LOG = LOCAL_DIR / "actions.jsonl"           # own copy of every action

# GitHub repo "<owner>/<name>" the team installs from (empty = no update check yet).
GITHUB_REPO = "dev16man/Reforger-panel-by-piloto"
