# Family Library Tools for Steam: plugin backend.
#
# The frontend does all the Steam logic (in src/core). This backend only does what the Steam
# client's web context cannot:
# - HTTP GETs to Steam without CORS limits (steam_get), to Steam hosts only.
# - Reading the client's Steam login cookie (read_login_cookies), which the page cannot see.
# - Finding the client's local debug connection (devtools_browser), which adds copy counts to
#   Steam's store pages (see src/store-pages.ts).
# - Saving the CSV export to the Downloads folder (save_csv).
# - Keeping the plugin's settings in a file that is written right away (config_get, config_set).
# - Telling whether TabMaster is installed (tabmaster_installed). It manages the library tabs
#   itself, so the Family Library tab is off and can't be turned on while it is there.
#
# URLs, cookies and tokens are never logged, because they can hold the login token.

import asyncio
import json
import os
import re
import ssl
import time
from urllib.parse import urlsplit

import decky

ALLOWED_HOSTS = {"api.steampowered.com", "store.steampowered.com", "steamcommunity.com"}
# Requests that carry the access token must not follow redirects.
NO_REDIRECT_HOSTS = {"api.steampowered.com"}
MAX_BODY = 32 * 1024 * 1024
HTTP_TIMEOUT_S = 30

# The Steam client's own debugging port, which Decky Loader also uses. Local only.
CDP_BASE = "http://127.0.0.1:8080"
CDP_LOCAL_WS = "ws://127.0.0.1:8080/devtools/browser/"
CDP_TIMEOUT_S = 5
COOKIE_NAME = "steamLoginSecure"
COOKIE_HOSTS = {"store.steampowered.com", "steamcommunity.com"}

MAX_CSV = 16 * 1024 * 1024
CONFIG_KEY = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,63}$")
MAX_CONFIG = 1024 * 1024

_ssl_context = None


def ssl_context():
    """Certificates from certifi, as Decky Loader uses, else the system's."""
    global _ssl_context
    if _ssl_context is None:
        try:
            import certifi

            _ssl_context = ssl.create_default_context(cafile=certifi.where())
        except Exception:
            _ssl_context = ssl.create_default_context()
    return _ssl_context


def steam_host(url):
    """The host of an https URL to one of the allowed Steam hosts, else None."""
    if not isinstance(url, str) or len(url) > 8192:
        return None
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return None
    if parts.scheme != "https" or parts.username or parts.password or port not in (None, 443):
        return None
    host = (parts.hostname or "").lower()
    return host if host in ALLOWED_HOSTS else None


def login_cookies(cookies, hosts):
    """Only the Steam login cookies for the given hosts, as {name, value, domain}."""
    wanted = {h for h in (hosts or []) if h in COOKIE_HOSTS}
    found = []
    for c in cookies if isinstance(cookies, list) else []:
        if not isinstance(c, dict) or c.get("name") != COOKIE_NAME:
            continue
        domain = str(c.get("domain") or "")
        if domain.lstrip(".") in wanted:
            found.append({"name": COOKIE_NAME, "value": str(c.get("value") or ""), "domain": domain})
    return found


async def read_capped(chunks, cap):
    """All of a response body from its chunks, or None if it grows past cap bytes."""
    body = bytearray()
    async for chunk in chunks:
        body.extend(chunk)
        if len(body) > cap:
            return None
    return bytes(body)


def csv_target(home, today):
    """Where the CSV export goes: Downloads, or home if there is no Downloads folder."""
    folder = os.path.join(home, "Downloads")
    if not os.path.isdir(folder):
        folder = home
    return folder, os.path.join(folder, f"steam-family-library-{today}.csv")


class Config:
    """A small JSON file in Decky's settings folder for this plugin."""

    def __init__(self, path):
        self.path = path
        self.values = None

    def _load(self):
        if self.values is None:
            try:
                with open(self.path, encoding="utf-8") as f:
                    data = json.load(f)
                self.values = data if isinstance(data, dict) else {}
            except (OSError, ValueError):
                self.values = {}
        return self.values

    def get(self, key):
        if not isinstance(key, str) or not CONFIG_KEY.match(key):
            return None
        return self._load().get(key)

    def set(self, key, value):
        if not isinstance(key, str) or not CONFIG_KEY.match(key):
            raise ValueError("Bad setting name.")
        values = dict(self._load())
        values[key] = value
        text = json.dumps(values)
        if len(text) > MAX_CONFIG:
            raise ValueError("Settings too large.")
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, self.path)
        self.values = values


async def _cdp_call(session, ws_url, method, params):
    async with session.ws_connect(ws_url, timeout=CDP_TIMEOUT_S, max_msg_size=MAX_BODY) as ws:
        await ws.send_json({"id": 1, "method": method, "params": params})
        while True:
            msg = await asyncio.wait_for(ws.receive_json(), CDP_TIMEOUT_S)
            if msg.get("id") == 1:
                return msg.get("result") or {}


def local_devtools_url(url):
    """The browser's debug connection URL if it is on this machine's debug port, else None."""
    if isinstance(url, str) and url.startswith(CDP_LOCAL_WS):
        return url
    return None


async def _read_cookies(hosts):
    from aiohttp import ClientSession, ClientTimeout

    async with ClientSession(timeout=ClientTimeout(total=CDP_TIMEOUT_S * 3)) as session:
        # First one page's view of only the Steam hosts' cookies. The whole browser's cookie store is
        # read only if that fails or lacks the login cookie (the caller keeps only that cookie).
        try:
            async with session.get(f"{CDP_BASE}/json") as res:
                tabs = await res.json(content_type=None)
            tabs = [t for t in tabs if isinstance(t, dict) and t.get("webSocketDebuggerUrl")]
            tabs.sort(key=lambda t: t.get("title") != "SharedJSContext")
            if tabs:
                urls = [f"https://{h}/" for h in sorted(hosts)]
                result = await _cdp_call(session, tabs[0]["webSocketDebuggerUrl"], "Network.getCookies", {"urls": urls})
                cookies = result.get("cookies")
                if login_cookies(cookies, hosts):
                    return cookies
        except Exception:
            pass
        async with session.get(f"{CDP_BASE}/json/version") as res:
            browser = (await res.json(content_type=None)).get("webSocketDebuggerUrl")
        if not browser:
            return []
        result = await _cdp_call(session, browser, "Storage.getCookies", {})
        return result.get("cookies") or []


def plugin_installed(plugins_dir, name):
    """Whether a Decky plugin with this folder name, or this name in its plugin.json, is installed."""
    if not isinstance(plugins_dir, str) or not plugins_dir:
        return False
    wanted = name.lower()
    try:
        entries = os.listdir(plugins_dir)
    except OSError:
        return False
    for entry in entries:
        if entry.lower() == wanted:
            return True
        try:
            with open(os.path.join(plugins_dir, entry, "plugin.json"), encoding="utf-8") as f:
                info = json.load(f)
        except (OSError, ValueError):
            continue
        if isinstance(info, dict) and str(info.get("name", "")).lower() == wanted:
            return True
    return False


_config = None


def plugin_config():
    global _config
    if _config is None:
        _config = Config(os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json"))
    return _config


class Plugin:
    async def _main(self):
        decky.logger.info("Family Library Tools backend loaded")

    async def _unload(self):
        decky.logger.info("Family Library Tools backend unloaded")

    async def steam_get(self, url):
        """GET a Steam URL. Returns {status, body} or {status: 0, error}."""
        host = steam_host(url)
        if not host:
            return {"status": 0, "error": "Blocked: only Steam addresses are allowed."}
        from aiohttp import ClientSession, ClientTimeout

        try:
            async with ClientSession(timeout=ClientTimeout(total=HTTP_TIMEOUT_S)) as session:
                async with session.get(
                    url,
                    ssl=ssl_context(),
                    allow_redirects=host not in NO_REDIRECT_HOSTS,
                    headers={"Accept": "application/json, text/xml, */*"},
                ) as res:
                    if not steam_host(str(res.url)):
                        return {"status": 0, "error": "Blocked: Steam sent the request somewhere else."}
                    body = await read_capped(res.content.iter_chunked(65536), MAX_BODY)
                    if body is None:
                        return {"status": 0, "error": "Steam's answer was too large."}
                    return {"status": res.status, "body": body.decode("utf-8", errors="replace")}
        except Exception as e:
            return {"status": 0, "error": f"Could not reach Steam ({type(e).__name__})."}

    async def read_login_cookies(self, hosts):
        """The client's steamLoginSecure cookies for these Steam hosts. Empty on any failure."""
        try:
            return login_cookies(await _read_cookies(set(hosts or []) & COOKIE_HOSTS), hosts)
        except Exception as e:
            decky.logger.warning(f"Could not read the Steam login cookie ({type(e).__name__})")
            return []

    async def devtools_browser(self):
        """The client browser's local debug connection URL, or "" if it can't be found."""
        from aiohttp import ClientSession, ClientTimeout

        try:
            async with ClientSession(timeout=ClientTimeout(total=CDP_TIMEOUT_S)) as session:
                async with session.get(f"{CDP_BASE}/json/version") as res:
                    info = await res.json(content_type=None)
            return local_devtools_url(info.get("webSocketDebuggerUrl") if isinstance(info, dict) else None) or ""
        except Exception as e:
            decky.logger.warning(f"Could not find the client's debug connection ({type(e).__name__})")
            return ""

    async def save_csv(self, csv):
        """Write the CSV export. Returns {ok, path, folder} or {ok: False, error}."""
        if not isinstance(csv, str) or not csv:
            return {"ok": False, "error": "Nothing to export."}
        if len(csv) > MAX_CSV:
            return {"ok": False, "error": "The export is too large."}
        home = decky.DECKY_USER_HOME
        if not home or not os.path.isdir(home):
            return {"ok": False, "error": "Could not find your home folder."}
        folder, path = csv_target(home, time.strftime("%Y-%m-%d"))
        try:
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(csv)
        except OSError as e:
            return {"ok": False, "error": e.strerror or "Could not write the file."}
        return {"ok": True, "path": path, "folder": folder}

    async def tabmaster_installed(self):
        plugins_dir = os.path.dirname(os.path.normpath(decky.DECKY_PLUGIN_DIR or ""))
        return plugin_installed(plugins_dir, "TabMaster") if plugins_dir else False

    async def config_get(self, key):
        return plugin_config().get(key)

    async def config_set(self, key, value):
        plugin_config().set(key, value)
