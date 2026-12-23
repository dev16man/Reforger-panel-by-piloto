"""qPanel through the person's own logged-in browser window (WebView2).

Rules (see docs/design-sftp-rcon.md):
- Requests are sent from inside that real browser, only when the person clicks something.
- Cookies stay inside the browser. Nothing here runs in the background.
- If qPanel or Cloudflare wants something from the person, the window is brought on screen.
"""
import html
import json
import re
import threading
from urllib.parse import quote, urlencode

from . import settings, winframe

QP = settings.QP
SID = settings.SERVICE_ID

# evaluate_js doesn't wait for promises, so the page hands the result back via Bridge.deliver().
_JS_FETCH = r"""
(async () => {
  let out;
  try {
    const ctrl = new AbortController();
    const r = await fetch(%(url)s, {method: %(method)s, credentials: 'include',
        headers: %(headers)s, body: %(body)s, redirect: 'follow', signal: ctrl.signal});
    let text = '';
    if (%(stream_ms)s > 0) {
      const reader = r.body.getReader(); const dec = new TextDecoder();
      const stopAt = Date.now() + %(stream_ms)s;
      while (Date.now() < stopAt) {
        const res = await Promise.race([reader.read(),
            new Promise(ok => setTimeout(() => ok({timeout: true}), stopAt - Date.now()))]);
        if (res.timeout || res.done) break;
        text += dec.decode(res.value, {stream: true});
      }
      ctrl.abort();
    } else {
      text = await r.text();
    }
    out = {status: r.status, url: r.url, cf: r.headers.get('cf-mitigated'), text: text};
  } catch (e) {
    out = {status: 0, url: %(url)s, cf: null, text: 'fetch failed: ' + e};
  }
  window.pywebview.api.deliver(%(token)s, JSON.stringify(out));
})();
true;
"""


class NeedsPerson(Exception):
    """qPanel wants the person (login, Cloudflare check). The window has been shown."""


class Bridge:
    """The only object exposed to the qPanel page: it can hand fetch results back, nothing else."""

    def __init__(self):
        self._results: dict[str, str] = {}
        self._events: dict[str, threading.Event] = {}

    def deliver(self, token, data):
        self._results[token] = data
        ev = self._events.get(token)
        if ev:
            ev.set()
        return True


class QPanel:
    def __init__(self):
        self.bridge = Bridge()
        self._win = None          # the qPanel browser window (set by app)
        self._n = 0
        self._lock = threading.Lock()
        self.dash: dict = {}      # last dashboard read (kept in memory only)

    # ------------------------------------------------------------------ window
    def attach(self, window):
        self._win = window

    def show(self):
        # Never hide or minimize WebView2: hidden turns black, minimized freezes the page.
        self._win.restore()
        self._win.move(120, 80)
        winframe.in_taskbar(self._win, True)   # and in front

    def logout(self):
        """Forget the qPanel login in the panel's browser and show the login page for the next person."""
        self.dash = {}
        self._win.clear_cookies()
        self._win.load_url(f"{QP}/")
        self.show()

    def hide(self):
        self._win.restore()
        self._win.move(-20000, -20000)
        winframe.in_taskbar(self._win, False)   # off-screen, so don't list it either

    def title(self) -> str:
        try:
            return self._win.evaluate_js("document.title") or ""
        except Exception:
            return ""

    # ------------------------------------------------------------------ fetch
    def fetch(self, path, method="GET", headers=None, body=None, stream_ms=0, timeout=30) -> dict:
        with self._lock:
            self._n += 1
            token = f"r{self._n}"
        ev = threading.Event()
        self.bridge._events[token] = ev
        js = _JS_FETCH % {
            "url": json.dumps(QP + path), "method": json.dumps(method),
            "headers": json.dumps(headers or {}), "body": json.dumps(body),
            "token": json.dumps(token), "stream_ms": int(stream_ms),
        }
        threading.Thread(target=self._win.evaluate_js, args=(js,), daemon=True).start()
        ok = ev.wait(timeout)
        self.bridge._events.pop(token, None)
        if not ok:
            self.show()
            raise NeedsPerson("qPanel didn't answer. The qPanel window is open: check it, then try again.")
        res = json.loads(self.bridge._results.pop(token))
        if res.get("cf") or res.get("status") == 403:
            self.show()
            raise NeedsPerson("Cloudflare wants a check. Handle it in the qPanel window, then try again.")
        if "/Login" in (res.get("url") or ""):
            self.show()
            raise NeedsPerson("Not logged in to qPanel. Log in in the qPanel window "
                              "(tick 'Keep me logged in'), then try again.")
        if res.get("status") == 0:
            raise RuntimeError(res.get("text") or "request failed")
        return res

    def lost(self):
        """The browser stopped: end the requests that were waiting for it instead of letting them time out."""
        for token in list(self.bridge._events):
            self.bridge.deliver(token, json.dumps({"status": 0, "text": "The qPanel window stopped before it answered. "
                                                   "Check whether it worked before you try again."}))

    # ------------------------------------------------------------------ dashboard
    def read_dashboard(self) -> dict:
        """One request: who am I, what can I do, RCON + SFTP login details (memory only)."""
        res = self.fetch(f"/Service/Home/{SID}")
        page = res["text"]
        info = {}
        for tag in re.findall(r"<span[^>]*\bid=\"copy\w+\"[^>]*>", page):
            k = re.search(r'\bid="copy(\w+)"', tag).group(1)
            v = re.search(r'\bdata-clipboard="([^"]*)"', tag)
            if v:
                info[k] = html.unescape(v.group(1))
        tok = re.search(r'id="action-form".*?name="__RequestVerificationToken"[^>]*value="([^"]+)"',
                        page, re.S)
        title = re.search(r"qPanel v5 - (.+?) Home", page)
        port = info.get("RConPort", "")
        self.specs = _plan_specs(page)
        self.dash = {
            "user": (title.group(1).strip() if title else info.get("UserName", "")),
            "owner": info.get("Owner", ""),
            "rcon_password": info.get("RConPassword", ""),
            "rcon_port": int(port) if port.isdigit() else settings.RCON_PORT_DEFAULT,
            "sftp_user": info.get("UserName", ""),
            "sftp_password": info.get("UserPassword", ""),
            "can_control": bool(tok),
            "_token": tok.group(1) if tok else "",
        }
        return self.dash

    def public_dash(self) -> dict:
        d = self.dash
        return {"user": d.get("user", ""), "owner": d.get("owner", ""),
                "is_owner": bool(d.get("user")) and d.get("user", "").lower() == d.get("owner", "").lower(),
                "can_control": d.get("can_control", False),
                "has_rcon": bool(d.get("rcon_password")),
                "has_sftp": bool(d.get("sftp_user") and d.get("sftp_password"))}

    # ------------------------------------------------------------------ actions
    def status(self) -> dict:
        res = self.fetch("/Aspx/Interface/Base/CallBacks/ServiceManager.aspx/GetStatus", "POST",
                         {"Content-Type": "application/json; charset=utf-8"},
                         json.dumps({"serviceId": SID}))
        d = json.loads(res["text"]).get("d") or []
        # [serviceId, startTime, status, ?, cpu%, memoryBytes, memory%, ?, status]
        return {"status": d[2] if len(d) > 2 else "?", "started": d[1] if len(d) > 1 else "",
                "cpu": d[4] if len(d) > 4 else "", "memory_bytes": d[5] if len(d) > 5 else "",
                "memory_percent": d[6] if len(d) > 6 else "", "specs": getattr(self, "specs", {})}

    def command(self, action: str) -> str:
        """start / stop / restart, exactly like the dashboard buttons."""
        if action not in ("start", "stop", "restart"):
            raise ValueError(action)
        self.read_dashboard()   # fresh anti-forgery token
        if not self.dash.get("can_control"):
            raise RuntimeError("Your qPanel account can't start/stop this server.")
        body = urlencode({"__RequestVerificationToken": self.dash["_token"], "Command": action})
        res = self.fetch(f"/Service/Command/{SID}", "POST",
                         {"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                          "X-Requested-With": "XMLHttpRequest"}, body)
        if res["status"] != 200:
            raise RuntimeError(f"qPanel answered HTTP {res['status']}")
        return action

    def activity(self) -> list[dict]:
        """Today's (newest) qPanel service activity log: start/stop/restart with who and why."""
        res = self.fetch(f"/Service/LogViewer/GetServiceLogsRead/{SID}", "POST",
                         {"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                          "X-Requested-With": "XMLHttpRequest"},
                         "sort=&page=1&pageSize=20&group=&filter=")
        files = json.loads(res["text"]).get("Data", [])
        if not files:
            return []
        newest = max(files, key=lambda f: f.get("LastWriteTime", ""))
        res = self.fetch(f"/Service/LogViewer/RemoteTail/{SID}?fullName={quote(newest['FullName'])}")
        m = re.search(r"(/Proxy\.ashx/Request-[0-9a-fA-F-]+)", res["text"])
        if not m:
            return []
        res = self.fetch(m.group(1), stream_ms=3000)
        rows = []
        for pre in re.findall(r"<pre>(.*?)</pre>", res["text"], re.S):
            cols = [c.strip() for c in re.split(r"\t+|\s{2,}", html.unescape(pre)) if c.strip()]
            # "date time", action, user, ip, source  (columns sometimes run together)
            m2 = re.match(r"(\d\d/\d\d/\d{4} \d\d:\d\d:\d\d)\s*(Start|Stop|Restart)\s*(\S+)\s+(\S+)\s+(.*)",
                          " ".join(cols))
            if m2:
                rows.append({"time": m2.group(1), "action": m2.group(2), "user": m2.group(3),
                             "source": m2.group(5)})
        return rows


# ====================================================================== sub-users (owner only)
# Classic TCAdmin WebForms pages: GET the page, keep every form field, change a few, post it back
# as an ASP.NET AJAX async postback (see docs/qpanel-subuser-api.md).
from html.parser import HTMLParser  # noqa: E402

UD = "ctl00$ContentPlaceHolderMain$UserDetails1$"
TOOLBAR = UD + "TabToolBar1$RadToolBar1"
SCRIPT_MANAGER = ("ctl00$ctl00$ContentPlaceHolderMain$UserDetails1$TabToolBar1$RadToolBar1Panel|"
                  + TOOLBAR)
SAVE, DELETE = "0", "1"

_STATS = ["PlayerStats", "CPUStats", "MemoryStats", "LivePlayerStats", "LiveCpuStats",
          "LiveMemoryStats", "LiveBandwidthStats"]
# What each group may do in qPanel. Everything not listed is switched off.
PERMISSIONS = {
    "admin": ["GeneralAccess", "StartStop", "RConClient", "LogViewer",
              "LogViewerServiceActivity"] + _STATS,
    "modder": ["GeneralAccess", "StartStop", "RConClient", "LogViewer", "LogViewerServiceActivity",
               "LogViewerTextConsole", "WebConsole", "ConfigFiles", "FileManager", "Ftp",
               "Workshop", "SteamUpdate", "ScheduledRestart"] + _STATS,
}


class _Form(HTMLParser):
    """Collect the controls of the first <form> the way a browser would submit them."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.fields: list[list] = []      # [name, value, kind]
        self.checkboxes: dict[str, bool] = {}
        self._select = None
        self._select_first = None
        self._option_value = None
        self._textarea = None
        self._depth = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        name = a.get("name")
        if tag == "form":
            self._depth += 1
        if self._depth != 1:
            return
        if "disabled" in a and tag in ("input", "select", "textarea"):
            return                        # browsers don't submit disabled controls
        if tag == "input" and name:
            t = (a.get("type") or "text").lower()
            if t in ("checkbox", "radio"):
                self.checkboxes[name] = "checked" in a
                if "checked" in a:
                    self.fields.append([name, a.get("value", "on"), t])
            elif t not in ("submit", "button", "image", "reset", "file"):
                self.fields.append([name, a.get("value", ""), t])
        elif tag == "select" and name:
            self._select, self._select_first = [name, None, "select"], None
        elif tag == "option" and self._select is not None:
            self._option_value = a.get("value")
            if self._select_first is None:
                self._select_first = self._option_value
            if "selected" in a:
                self._select[1] = self._option_value
        elif tag == "textarea" and name:
            self._textarea = [name, "", "textarea"]

    def handle_data(self, data):
        if self._textarea is not None:
            self._textarea[1] += data

    def handle_endtag(self, tag):
        if tag == "form":
            self._depth -= 1
        elif tag == "select" and self._select is not None:
            if self._select[1] is None:
                self._select[1] = self._select_first or ""
            self.fields.append(self._select)
            self._select = None
        elif tag == "textarea" and self._textarea is not None:
            self.fields.append(self._textarea)
            self._textarea = None


def _parse_form(page: str) -> _Form:
    f = _Form()
    f.feed(page)
    return f


def _perm_name(field: str) -> str | None:
    m = re.search(r"\$CheckBox(\w+?)UserAccess$", field)
    return m.group(1) if m and "Override" not in field else None


class SubUsers:
    def __init__(self, qp: QPanel):
        self.qp = qp

    def list(self) -> list[dict]:
        page = self.qp.fetch("/Aspx/Interface/Base/SubUsers.aspx")["text"]
        if "SubUsers1" not in page:
            raise RuntimeError("Only the qPanel owner account can manage sub-users.")
        out, seen = [], set()
        for uid, label in re.findall(r'href="[^"]*EditSubUser\?userid=(\d+)"[^>]*>(.*?)</a>', page, re.S):
            name = html.unescape(re.sub(r"<[^>]+>", "", label)).strip()
            if uid not in seen and name:
                seen.add(uid)
                out.append({"id": uid, "name": name})
        return out

    def details(self, uid: str) -> dict:
        page = self.qp.fetch(f"/Aspx/Interface/Base/EditSubUser.aspx?userid={int(uid)}")["text"]
        form = _parse_form(page)
        perms = sorted(p for n, on in form.checkboxes.items() if on and (p := _perm_name(n)))
        status = next((v for n, v, _ in form.fields if n.endswith("$DropDownListStatus")), "")
        group = ("modder" if "Ftp" in perms else "admin" if "StartStop" in perms or "RConClient" in perms
                 else "none")
        return {"id": str(uid), "status": status, "permissions": perms, "group": group}

    def _postback(self, path: str, change, argument: str) -> str:
        page = self.qp.fetch(path)["text"]
        form = _parse_form(page)
        fields = [[n, v, k] for n, v, k in form.fields]
        fields = change(fields, form) or fields
        data = [(n, v) for n, v, _ in fields if n not in ("__EVENTTARGET", "__EVENTARGUMENT")]
        data += [("ctl00$DefaultScriptManager", SCRIPT_MANAGER), ("__EVENTTARGET", TOOLBAR),
                 ("__EVENTARGUMENT", argument), ("__ASYNCPOST", "true"),
                 ("RadAJAXControlID", "ctl00_DefaultAjaxManager")]
        res = self.qp.fetch(path, "POST",
                            {"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                             "X-MicrosoftAjax": "Delta=true", "X-Requested-With": "XMLHttpRequest"},
                            urlencode(data))
        if res["status"] != 200:
            raise RuntimeError(f"qPanel answered HTTP {res['status']}")
        err = re.search(r"\|error\|\d+\|([^|]*)\|", res["text"])
        if err:
            raise RuntimeError(f"qPanel: {err.group(1)}")
        return res["text"]

    @staticmethod
    def _set_perms(group: str):
        wanted = set(PERMISSIONS[group])

        def change(fields, form):
            out = [f for f in fields if not _perm_name(f[0])]          # drop all permission boxes
            for name in form.checkboxes:
                p = _perm_name(name)
                if p and p in wanted:
                    out.append([name, "on", "checkbox"])
            svc = [f for f in out if f[0].endswith("$DropDownListService")]
            for f in svc:
                f[1] = str(SID)
            return out
        return change

    def create(self, name: str, password: str, group: str) -> str:
        """Create a sub-user with the group's permissions. Returns the new user id."""
        if group not in PERMISSIONS:
            raise ValueError(group)
        if not re.fullmatch(r"[A-Za-z0-9_.-]{3,30}", name):
            raise ValueError("Name: 3-30 letters, digits, _ . -")
        set_perms = self._set_perms(group)

        def change(fields, form):
            fields = set_perms(fields, form)
            for f in fields:
                if f[0].endswith("$TextBoxLabelUserNameTextBox"):
                    f[1] = name
                elif f[0].endswith("$TextBoxPassword"):
                    f[1] = password
                elif f[0].endswith("$DropDownListStatus"):
                    f[1] = "Active"
            return fields
        text = self._postback("/Aspx/Interface/Base/CreateSubUser.aspx", change, SAVE)
        m = re.search(r"userid=(\d+)", text)
        if not m:   # fall back to the list
            m2 = next((u for u in self.list() if u["name"].lower() == name.lower()), None)
            if not m2:
                raise RuntimeError("qPanel didn't confirm the new user. Check qPanel's User Management.")
            return m2["id"]
        return m.group(1)

    def set_group(self, uid: str, group: str):
        self._postback(f"/Aspx/Interface/Base/EditSubUser.aspx?userid={int(uid)}",
                       self._set_perms(group), SAVE)

    def set_status(self, uid: str, active: bool):
        def change(fields, form):
            for f in fields:
                if f[0].endswith("$DropDownListStatus"):
                    f[1] = "Active" if active else "Suspended"
            return fields
        self._postback(f"/Aspx/Interface/Base/EditSubUser.aspx?userid={int(uid)}", change, SAVE)

    def delete(self, uid: str):
        self._postback(f"/Aspx/Interface/Base/EditSubUser.aspx?userid={int(uid)}",
                       lambda fields, form: fields, DELETE)
        if any(u["id"] == str(uid) for u in self.list()):
            raise RuntimeError("qPanel still lists the user after delete.")


def _plan_specs(page: str) -> dict:
    """Plan limits the qPanel service page sets in its own script (first value wins)."""
    def num(name):
        m = re.search(rf"\b{name}\s*=\s*([0-9 *]+);", page)
        if not m:
            return None
        v = 1
        for part in m.group(1).split("*"):
            if part.strip():
                v *= int(part.strip())
        return v
    host = re.search(r"https://([a-z0-9.-]+\.qonzer\.net)/staticServerData\.json", page)
    os_ = re.search(r'service_operatingSystem\s*=\s*"([^"]*)"', page)
    return {"cpu_limit_pct": num("service_cpuLimit"), "core_limit": num("service_cpuCoreLimit"),
            "host_cores": num("service_serverCpuCores"), "host_threads": num("service_serverCpuThreads"),
            "mem_limit": num("service_MemLimit"), "os": os_.group(1) if os_ else "",
            "host": host.group(1) if host else ""}


_static_cache: dict = {}


def host_stats(host: str) -> dict:
    """Public spec/load files of the machine the server runs on (the qPanel page shows the same).
    Only Qonzer hosts are contacted; the static part is cached."""
    import urllib.request
    if not re.fullmatch(r"[a-z0-9.-]+\.qonzer\.net", host or ""):
        return {}

    def get(name):
        req = urllib.request.Request(f"https://{host}/{name}", headers={"User-Agent": "Panelito"})
        with urllib.request.urlopen(req, timeout=6) as r:
            return json.loads(r.read().decode("utf-8", "replace"))
    out = {}
    if host not in _static_cache:
        st = get("staticServerData.json")
        cpu, mem = st[0], st[1] if len(st) > 1 else []
        _static_cache[host] = {
            "cpu_model": " ".join(str(cpu.get("brand", "")).split() + str(cpu.get("shortName", "")).split()).replace("Ryzen9", "Ryzen 9").replace("Ryzen7", "Ryzen 7"),
            "cpu_max_mhz": cpu.get("maxMhz"), "host_ram": sum(int(m.get("size") or 0) for m in mem),
            "ram_type": (mem[0].get("type") if mem else "") or "", "ram_mhz": (mem[0].get("clockSpeed") if mem else None)}
    out.update(_static_cache[host])
    dy = get("dynamicServerData.json")
    avg = (dy[0] or [{}])[0] if dy else {}
    out.update({"host_load": avg.get("load"), "cpu_mhz": avg.get("avgHz"), "cpu_temp": avg.get("avgTmp")})
    return out
