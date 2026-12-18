# Tests for main.py's checks. Decky Loader isn't here, so a stand-in decky module is used.
import asyncio
import os
import sys
import tempfile
import types
import unittest

sys.modules.setdefault("decky", types.SimpleNamespace(DECKY_PLUGIN_SETTINGS_DIR="", DECKY_USER_HOME=""))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

import main  # noqa: E402


class SteamHost(unittest.TestCase):
    def test_allows_steam_hosts_over_https(self):
        self.assertEqual(main.steam_host("https://api.steampowered.com/IFamilyGroupsService/x/v1/?a=1"), "api.steampowered.com")
        self.assertEqual(main.steam_host("https://STORE.steampowered.com/api/appdetails?appids=1"), "store.steampowered.com")
        self.assertEqual(main.steam_host("https://steamcommunity.com:443/profiles/1/?xml=1"), "steamcommunity.com")

    def test_blocks_everything_else(self):
        for url in [
            "http://api.steampowered.com/x",
            "https://example.com/x",
            "https://api.steampowered.com.example.com/x",
            "https://example.com@api.steampowered.com/x",
            "https://api.steampowered.com@example.com/x",
            "https://api.steampowered.com:8443/x",
            "https://evil.steamcommunity.com/x",
            "file:///etc/passwd",
            "",
            None,
            42,
            "https://api.steampowered.com:bad/x",
        ]:
            self.assertIsNone(main.steam_host(url), url)


class LocalDevtoolsUrl(unittest.TestCase):
    def test_allows_the_local_browser_connection(self):
        url = "ws://127.0.0.1:8080/devtools/browser/0b1c2d3e"
        self.assertEqual(main.local_devtools_url(url), url)

    def test_blocks_everything_else(self):
        for url in [
            "ws://example.com:8080/devtools/browser/x",
            "ws://127.0.0.1:9222/devtools/browser/x",
            "ws://127.0.0.1:8080/devtools/page/x",
            "ws://127.0.0.1:8080.example.com/devtools/browser/x",
            "wss://127.0.0.1:8080/devtools/browser/x",
            "",
            None,
            42,
        ]:
            self.assertIsNone(main.local_devtools_url(url), url)


class LoginCookies(unittest.TestCase):
    COOKIES = [
        {"name": "steamLoginSecure", "value": "1%7C%7Ca", "domain": "store.steampowered.com"},
        {"name": "steamLoginSecure", "value": "2%7C%7Cb", "domain": ".steamcommunity.com"},
        {"name": "steamLoginSecure", "value": "3%7C%7Cc", "domain": "help.steampowered.com"},
        {"name": "sessionid", "value": "x", "domain": "store.steampowered.com"},
        "junk",
    ]

    def test_only_login_cookies_for_asked_steam_hosts(self):
        found = main.login_cookies(self.COOKIES, ["store.steampowered.com", "steamcommunity.com", "help.steampowered.com"])
        self.assertEqual([c["value"] for c in found], ["1%7C%7Ca", "2%7C%7Cb"])
        self.assertEqual(main.login_cookies(self.COOKIES, ["store.steampowered.com"])[0]["domain"], "store.steampowered.com")

    def test_bad_input(self):
        self.assertEqual(main.login_cookies(None, None), [])
        self.assertEqual(main.login_cookies({"cookies": []}, ["store.steampowered.com"]), [])


class ReadCapped(unittest.TestCase):
    @staticmethod
    def read(parts, cap):
        async def chunks():
            for part in parts:
                await asyncio.sleep(0)
                yield part

        return asyncio.run(main.read_capped(chunks(), cap))

    def test_reads_every_chunk(self):
        parts = [b'{"response":{"apps":[', b'{"appid":1}' * 20000, b"]}}"]
        self.assertEqual(self.read(parts, 10**6), b"".join(parts))

    def test_too_large(self):
        self.assertIsNone(self.read([b"x" * 600, b"x" * 600], 1000))
        self.assertEqual(self.read([b"x" * 1000], 1000), b"x" * 1000)


class CsvTarget(unittest.TestCase):
    def test_downloads_or_home(self):
        with tempfile.TemporaryDirectory() as home:
            self.assertEqual(main.csv_target(home, "2026-12-17"), (home, os.path.join(home, "steam-family-library-2026-12-17.csv")))
            os.mkdir(os.path.join(home, "Downloads"))
            folder, path = main.csv_target(home, "2026-12-17")
            self.assertEqual(folder, os.path.join(home, "Downloads"))
            self.assertEqual(os.path.dirname(path), folder)


class Config(unittest.TestCase):
    def test_round_trip_and_names(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "settings", "settings.json")
            c = main.Config(path)
            self.assertIsNone(c.get("settings"))
            c.set("settings", {"newCount": True})
            c.set("lastVisit", {"123": 1700000000})
            again = main.Config(path)
            self.assertEqual(again.get("settings"), {"newCount": True})
            self.assertEqual(again.get("lastVisit"), {"123": 1700000000})
            self.assertIsNone(again.get("../x"))
            with self.assertRaises(ValueError):
                again.set("../x", 1)
            with self.assertRaises(ValueError):
                again.set("big", "x" * (main.MAX_CONFIG + 1))
            self.assertFalse(os.path.exists(path + ".tmp"))

    def test_broken_file_reads_as_empty(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "settings.json")
            with open(path, "w") as f:
                f.write("{not json")
            self.assertIsNone(main.Config(path).get("settings"))


class PluginInstalled(unittest.TestCase):
    def test_finds_a_plugin_by_folder_or_by_its_plugin_json_name(self):
        with tempfile.TemporaryDirectory() as plugins:
            os.mkdir(os.path.join(plugins, "family-library-tools"))
            self.assertFalse(main.plugin_installed(plugins, "TabMaster"))
            os.mkdir(os.path.join(plugins, "tab-master-build"))
            with open(os.path.join(plugins, "tab-master-build", "plugin.json"), "w", encoding="utf-8") as f:
                f.write('{"name": "TabMaster"}')
            self.assertTrue(main.plugin_installed(plugins, "TabMaster"))
        with tempfile.TemporaryDirectory() as plugins:
            os.mkdir(os.path.join(plugins, "TabMaster"))
            self.assertTrue(main.plugin_installed(plugins, "tabmaster"))

    def test_a_missing_folder_or_broken_plugin_json_is_not_a_match(self):
        self.assertFalse(main.plugin_installed("/nonexistent/plugins", "TabMaster"))
        self.assertFalse(main.plugin_installed(None, "TabMaster"))
        with tempfile.TemporaryDirectory() as plugins:
            os.mkdir(os.path.join(plugins, "other"))
            with open(os.path.join(plugins, "other", "plugin.json"), "w", encoding="utf-8") as f:
                f.write("not json")
            self.assertFalse(main.plugin_installed(plugins, "TabMaster"))


if __name__ == "__main__":
    unittest.main()
