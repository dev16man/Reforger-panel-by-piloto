"""The YouTube search of the Music page: YouTube's own website in a second window. Panelito only looks at that window's
address. As soon as a video is opened there, the window closes and the page plays the video in YouTube's player."""
import re
import threading
import time
import urllib.parse

import webview

SITE = "https://www.youtube.com/results?search_query="
VIDEO = re.compile(r"https://(?:www|m|music)\.youtube\.com/(?:watch\?(?:[^#]*&)?v=|shorts/|live/)[\w-]{11}(?![\w-])")


class Finder:
    def __init__(self):
        self._win = None
        self._picked = ""

    def open(self, words):
        words = str(words or "").strip()[:200]
        if not words:
            raise RuntimeError("Type what you're looking for.")
        self._picked, url = "", SITE + urllib.parse.quote_plus(words)
        win = self._win
        if win:
            win.load_url(url)
            win.restore()
            return
        win = self._win = webview.create_window("YouTube - click a video to listen to it in Panelito", url, width=1100, height=800)

        def closed():
            if self._win is win:
                self._win = None
        win.events.closed += closed
        threading.Thread(target=self._watch, args=(win,), daemon=True).start()

    def _watch(self, win):
        while self._win is win:
            time.sleep(.25)
            try:
                url = win.get_current_url() or ""
            except Exception:  # noqa: BLE001 - still loading, or just closed
                continue
            if VIDEO.match(url) and self._win is win:
                self._picked, self._win = url, None
                win.destroy()

    def state(self) -> dict:
        """The picked address is given out once."""
        url, self._picked = self._picked, ""
        return {"open": self._win is not None, "url": url}
