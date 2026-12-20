"""Custom title bar support: the main window has no Windows frame (so high contrast can't restyle it),
and the page asks Windows to move, resize, minimise and maximise it through these helpers."""
import ctypes
import sys

# Windows "hit-test" codes: which part of a window the mouse grabbed.
_HT = {"drag": 2, "l": 10, "r": 11, "t": 12, "tl": 13, "tr": 14, "b": 15, "bl": 16, "br": 17}
_WM_NCLBUTTONDOWN = 0xA1


def _on_ui(form, fn, wait=False):
    """Run fn on the window's own thread (Windows requires that for moving and sizing)."""
    from System import Action  # pythonnet, loaded by pywebview on Windows
    if wait:
        form.Invoke(Action(fn))
    else:
        form.BeginInvoke(Action(fn))


def _hwnd(form):
    return ctypes.c_void_p(int(form.Handle.ToInt64()))


def setup(window):
    """Round the corners and keep the drop shadow on Windows 11 once the window exists."""
    if sys.platform != "win32" or window.native is None:
        return
    form = window.native

    def go():
        dwm = ctypes.windll.dwmapi
        pref = ctypes.c_int(2)  # DWMWCP_ROUND
        dwm.DwmSetWindowAttribute(_hwnd(form), 33, ctypes.byref(pref), 4)
    try:
        _on_ui(form, go)
    except Exception:  # noqa: BLE001 - cosmetic only
        pass


def grab(window, where):
    """Start a native move (where='drag') or resize from an edge or corner, so snapping works."""
    if sys.platform != "win32" or where not in _HT or window.native is None:
        return False
    form = window.native

    def go():
        u = ctypes.windll.user32
        u.ReleaseCapture()
        u.SendMessageW(_hwnd(form), _WM_NCLBUTTONDOWN, _HT[where], 0)
    _on_ui(form, go)
    return True


def control(window, what):
    """min / max (toggle) / close. Returns whether the window is maximised afterwards."""
    if window.native is None:
        return False
    form = window.native
    if what == "close":
        window.destroy()
        return False
    import System.Windows.Forms as WF
    state = {}

    def go():
        if what == "min":
            form.WindowState = WF.FormWindowState.Minimized
        elif what == "max":
            if form.WindowState == WF.FormWindowState.Maximized:
                form.WindowState = WF.FormWindowState.Normal
            else:
                # a frameless window would otherwise cover the taskbar when maximised
                form.MaximizedBounds = WF.Screen.FromHandle(form.Handle).WorkingArea
                form.WindowState = WF.FormWindowState.Maximized
        state["max"] = form.WindowState == WF.FormWindowState.Maximized
    _on_ui(form, go, wait=True)
    return state.get("max", False)


def is_max(window):
    if window.native is None:
        return False
    import System.Windows.Forms as WF
    return window.native.WindowState == WF.FormWindowState.Maximized
