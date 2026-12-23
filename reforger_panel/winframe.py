"""Custom title bar support: the main window has no Windows frame (so high contrast can't restyle it),
and the page asks Windows to move, resize, minimise and maximise it through these helpers."""
import ctypes
import sys
import uuid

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
    """Round the corners and keep the drop shadow on Windows 11 once the window exists, and let a click
    on the taskbar button minimise it: Windows only does that for windows marked as minimisable."""
    if sys.platform != "win32" or window.native is None:
        return
    form = window.native

    def go():
        dwm = ctypes.windll.dwmapi
        pref = ctypes.c_int(2)  # DWMWCP_ROUND
        dwm.DwmSetWindowAttribute(_hwnd(form), 33, ctypes.byref(pref), 4)
        u = ctypes.windll.user32
        u.GetWindowLongPtrW.restype = ctypes.c_ssize_t
        style = u.GetWindowLongPtrW(_hwnd(form), -16)      # GWL_STYLE
        u.SetWindowLongPtrW(_hwnd(form), -16, ctypes.c_ssize_t(style | 0x20000))   # WS_MINIMIZEBOX
    try:
        _on_ui(form, go)
    except Exception:  # noqa: BLE001 - cosmetic only
        pass


def hide_on_close(window, hide, quitting):
    """The window's X puts it away instead of ending it, unless quitting() or Windows itself is closing.
    Call this before the window is shown. No minimise button either: a minimised page freezes."""
    if sys.platform != "win32":
        return
    import System.Windows.Forms as WF
    form = window.native

    def closing(_, args):
        if not quitting() and args.CloseReason not in (WF.CloseReason.WindowsShutDown,
                                                         WF.CloseReason.ApplicationExitCall):
            args.Cancel = True
            _on_ui(form, hide)
    form.FormClosing += closing
    form.MinimizeBox = False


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

# ---------------------------------------------------------------- taskbar entry
_GWL_EXSTYLE = -20
_WS_EX_TOOLWINDOW = 0x80      # tool windows are left out of Alt+Tab
_WS_EX_APPWINDOW = 0x40000


def _taskbar_tab(hwnd, show):
    """Add or remove a window's taskbar button (ITaskbarList). The window itself stays open."""
    guid = ctypes.c_byte * 16
    clsid = guid.from_buffer_copy(uuid.UUID("56FDF344-FD6D-11d0-958A-006097C9A090").bytes_le)
    iid = guid.from_buffer_copy(uuid.UUID("56FDF342-FD6D-11d0-958A-006097C9A090").bytes_le)
    ole = ctypes.windll.ole32
    obj = ctypes.c_void_p()
    hr = ole.CoCreateInstance(ctypes.byref(clsid), None, 1, ctypes.byref(iid), ctypes.byref(obj))
    if hr < 0 or not obj:
        raise OSError(f"ITaskbarList: {hr & 0xFFFFFFFF:#x}")
    table = ctypes.cast(ctypes.cast(obj, ctypes.POINTER(ctypes.c_void_p))[0], ctypes.POINTER(ctypes.c_void_p))
    call = lambda i, *types: ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, *types)(table[i])
    try:
        call(3)(obj)                                              # HrInit
        call(4 if show else 5, ctypes.c_void_p)(obj, hwnd)        # AddTab / DeleteTab
    finally:
        call(2)(obj)                                              # Release


def in_taskbar(window, show):
    """Show or remove a window in the taskbar and Alt+Tab, without hiding the window or making a new
    one (WinForms' ShowInTaskbar does that, and WebView2 pages stop working in hidden windows).
    Showing also brings it to the front. All of it runs on the window's thread and is waited for:
    changing the window from another thread meanwhile would freeze the whole app."""
    if sys.platform != "win32" or window.native is None:
        return
    form = window.native

    def go():
        try:
            if show:
                form.TopMost = True
                form.TopMost = False
            u, hwnd = ctypes.windll.user32, _hwnd(form)
            u.GetWindowLongPtrW.restype = ctypes.c_ssize_t
            style = u.GetWindowLongPtrW(hwnd, _GWL_EXSTYLE)
            if show:
                style = (style & ~_WS_EX_TOOLWINDOW) | _WS_EX_APPWINDOW
            else:
                style = (style & ~_WS_EX_APPWINDOW) | _WS_EX_TOOLWINDOW
            u.SetWindowLongPtrW(hwnd, _GWL_EXSTYLE, ctypes.c_ssize_t(style))
            u.SetWindowPos(hwnd, None, 0, 0, 0, 0, 0x37)  # same place, size and order: only redraw the frame
            _taskbar_tab(hwnd, show)
        except Exception as e:  # noqa: BLE001 - cosmetic only
            print(f"[taskbar] {e}", flush=True)
    try:
        _on_ui(form, go, wait=True)
    except Exception:  # noqa: BLE001 - cosmetic only
        pass
