"""Arma Reforger Workshop: public pages, read from their embedded __NEXT_DATA__ JSON.

No login and no Cloudflare on reforger.armaplatform.com. Results are cached for 30 minutes.
"""
import concurrent.futures
import json
import re
import time
import urllib.parse
import urllib.request

BASE = "https://reforger.armaplatform.com/workshop"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ReforgerPanel"
_cache: dict[str, tuple[float, dict]] = {}
TTL = 1800


def _page(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", "replace")
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        raise RuntimeError("The Workshop page changed shape; can't read it.")
    return json.loads(m.group(1))["props"]["pageProps"]


def _thumb(a: dict) -> str:
    for p in a.get("previews") or []:
        th = (p.get("thumbnails") or {}).get("image/jpeg") or []
        if th:
            return min(th, key=lambda t: abs((t.get("width") or 0) - 400)).get("url", "")
        if p.get("url"):
            return p["url"]
    return ""


def _images(a: dict) -> list[dict]:
    """Every preview and screenshot: a small version for grids and the original for full view."""
    out, seen = [], set()
    for p in (a.get("previews") or []) + (a.get("screenshots") or []):
        full = p.get("url") or ""
        if not full or full in seen:
            continue
        seen.add(full)
        th = (p.get("thumbnails") or {}).get("image/jpeg") or []
        small = min(th, key=lambda t: abs((t.get("width") or 0) - 640)).get("url", full) if th else full
        out.append({"thumb": small, "full": full, "w": p.get("width") or 0, "h": p.get("height") or 0})
    return out


def _short(a: dict) -> dict:
    return {"id": a.get("id", ""), "name": a.get("name", ""), "summary": a.get("summary") or "",
            "author": (a.get("author") or {}).get("username", ""),
            "version": a.get("currentVersionNumber", ""), "size": a.get("currentVersionSize") or 0,
            "rating": round((a.get("averageRating") or 0) * 100), "ratings": a.get("ratingCount") or 0,
            "subs": a.get("subscriberCount") or 0, "updated": a.get("updatedAt", ""),
            "tags": [t.get("name", "") for t in a.get("tags") or []], "thumb": _thumb(a)}


SORTS = ("popularity", "newest", "subscribers", "version_size")


def search(q: str, page: int = 1, sort: str = "popularity") -> dict:
    p = {"search": q} if q else {}
    if sort in SORTS and sort != "popularity":
        p["sort"] = sort
    p["page"] = page
    url = f"{BASE}?" + urllib.parse.urlencode(p)
    d = _page(url)["assets"]
    return {"count": d.get("count", 0), "rows": [_short(a) for a in d.get("rows") or []]}


def details(mod_id: str, fresh: bool = False) -> dict:
    mod_id = re.sub(r"[^0-9A-Fa-f]", "", mod_id)[:16].upper()
    hit = _cache.get(mod_id)
    if hit and not fresh and time.time() - hit[0] < TTL:
        return hit[1]
    # The website hands out stored copies that can be hours old. A number that changes every half hour
    # (every minute when asked for fresh data) gets the current page, still shared by everyone who asks.
    a = _page(f"{BASE}/{mod_id}?t={int(time.time() // (60 if fresh else TTL))}")["asset"]
    out = _short(a)
    out.update({
        "description": (a.get("description") or "")[:30000],
        "images": _images(a), "created": a.get("createdAt", ""),
        "license": a.get("license") or "", "license_text": (a.get("licenseText") or "")[:3000],
        "contributors": [c.get("username", "") for c in a.get("contributors") or [] if isinstance(c, dict)][:20],
        "game_version": a.get("gameVersion", ""), "obsolete": bool(a.get("obsolete")),
        "deps": [{"id": d["asset"]["id"], "name": d["asset"].get("name", ""), "version": d.get("version", ""),
                  "size": d.get("totalFileSize") or 0} for d in a.get("dependencies") or [] if d.get("asset")],
        "scenarios": [{"id": s.get("gameId") or s.get("id") or "", "name": s.get("name", "")}
                      for s in a.get("scenarios") or []],
        "versions": [{"version": v.get("version", ""), "date": v.get("createdAt", ""),
                      "game_version": v.get("gameVersion", ""), "size": v.get("totalFileSize") or 0}
                     for v in (a.get("versions") or [])[:15]],
    })
    _cache[mod_id] = (time.time(), out)
    return out


def many(ids: list[str], fresh: bool = False) -> dict:
    """{id: details or {"error": ...}} fetched a few at a time."""
    out = {}
    with concurrent.futures.ThreadPoolExecutor(6) as ex:
        futs = {ex.submit(details, i, fresh): i for i in ids}
        for f in concurrent.futures.as_completed(futs):
            try:
                out[futs[f]] = f.result()
            except Exception as e:  # noqa: BLE001 - one mod failing shouldn't hide the rest
                out[futs[f]] = {"id": futs[f], "error": str(e)}
    return out
