"""When the browser inside the windows (WebView2) stops, put a new one in the same windows.

Both windows share one browser process. If it dies they turn black and every call to a page hangs,
but the Python side keeps running: so the login, the file locks and the unsaved text it holds survive,
and only the browser controls have to be replaced. Everything here runs on the windows' own thread.

Known cause (Dec 2026): RivaTuner Statistics Server (MSI Afterburner's overlay) puts RTSSHooks64.dll in
the browser process and crashes it. It skips msedge.exe by itself but not msedgewebview2.exe.
"""
import collections
import ctypes
import datetime
import json
import time

from . import __version__, settings
from .winframe import _on_ui

LOG = settings.LOCAL_DIR / "browser-crashes.jsonl"
MAX_TRIES, WITHIN = 3, 300      # after this many recoveries in this many seconds: give up


ACCESS_VIOLATION = -1073741819


def _rivatuner_here() -> bool:
    """WebView2 doesn't say which file crashed it, but RivaTuner's overlay is then in our process too."""
    k = ctypes.windll.kernel32
    k.GetModuleHandleW.restype = ctypes.c_void_p
    return bool(k.GetModuleHandleW("RTSSHooks64.dll"))


def _log(**entry):
    entry = {"t": datetime.datetime.now().astimezone().isoformat(timespec="seconds"), "version": __version__, **entry}
    print(f"[browser] {entry}", flush=True)
    try:
        settings.LOCAL_DIR.mkdir(parents=True, exist_ok=True)
        with LOG.open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except OSError:
        pass


class Recovery:
    """names: {window: name for the log}. on_lost(name) runs when a page is lost, before it comes back.
    on_give_up() returns the text to show the person; the main window (the last one) closes after it."""

    def __init__(self, names, on_lost, on_give_up):
        self._names = names
        self._on_lost, self._on_give_up = on_lost, on_give_up
        self._round = 0             # goes up with every new browser, so one crash is handled once
        self._times = collections.deque()
        self._stopped = False
        self.hint = ""              # what the person can do about the last crash, if we know
        for w in names:
            w.events.before_show += lambda w=w: self._watch(w)

    def stop(self):
        """The app is closing: browsers ending from now on are expected."""
        self._stopped = True

    def _watch(self, window):
        # before_show comes before the browser has started, so even a crash while starting is seen
        form, now = window.native, self._round

        def failed(_, args):
            kind = str(args.ProcessFailedKind)
            overlay = _rivatuner_here()
            if kind == "BrowserProcessExited" and int(args.ExitCode) == ACCESS_VIOLATION and overlay:
                self.hint = ("The likely cause is RivaTuner Statistics Server (part of MSI Afterburner). To stop it: in "
                             "RivaTuner add msedgewebview2.exe and set its application detection level to None.")
            _log(window=self._names[window], kind=kind, rivatuner=overlay, reason=str(args.Reason), exit_code=int(args.ExitCode),
                 process=str(args.ProcessDescription or ""))
            # Only after this event has returned: a control can't be replaced from inside its own event.
            # Other kinds (graphics, helpers, a page that is just slow) are restarted by WebView2 itself.
            if kind == "BrowserProcessExited":
                _on_ui(form, lambda: self._recover(now, list(self._names), self._replace))
            elif kind == "RenderProcessExited":
                _on_ui(form, lambda: self._recover(now, [window], self._reload))

        def ready(sender, args):
            if args.IsSuccess:
                sender.CoreWebView2.ProcessFailed += failed
            else:
                _log(window=self._names[window], kind="StartFailed", reason=str(args.InitializationException))
                _on_ui(form, lambda: self._recover(now, list(self._names), self._replace))
        form.browser.webview.CoreWebView2InitializationCompleted += ready

    def _recover(self, seen_in, windows, how):
        if self._stopped or seen_in != self._round:
            return
        t = time.monotonic()
        while self._times and t - self._times[0] > WITHIN:
            self._times.popleft()
        if len(self._times) >= MAX_TRIES:
            self._give_up("too many crashes")
            return
        self._times.append(t)
        try:
            for w in windows:
                w.events.loaded.clear()         # calls to the page wait until it is back
                self._on_lost(self._names[w])
            how(windows)
            _log(recovered=how.__name__.strip("_"), attempt=len(self._times))
        except Exception as e:  # noqa: BLE001 - never leave dead windows behind without a word
            self._give_up(f"{type(e).__name__}: {e}")

    def _reload(self, windows):
        for w in windows:
            w.native.browser.webview.CoreWebView2.Reload()

    def _replace(self, windows):
        from webview.platforms.edgechromium import EdgeChrome
        self._round += 1
        for w in windows:                       # all old ones first: they share the dead browser
            old = w.native.browser.webview
            w.native.Controls.Remove(old)
            old.Dispose()
        for w in windows:
            form = w.native
            form.browser = EdgeChrome(form, w, form.browser.user_data_folder)
            form.webview = form.browser.webview
            self._watch(w)

    def _give_up(self, why):
        self._stopped = True
        _log(gave_up=why)
        import System.Windows.Forms as WF
        main = list(self._names)[-1]
        try:
            WF.MessageBox.Show(main.native, self._on_give_up(), "Panelito",
                               WF.MessageBoxButtons.OK, WF.MessageBoxIcon.Warning)
        finally:
            main.native.Close()
