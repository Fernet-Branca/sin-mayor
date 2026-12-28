import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import launcher  # noqa: E402


def run(cwd, *args):
    subprocess.run(["git", "-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false", *args],
                   cwd=cwd, check=True, capture_output=True)


class UpdateTest(unittest.TestCase):
    def test_pulls_new_commits_and_keeps_local_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            origin, dev, player = tmp / "origin.git", tmp / "dev", tmp / "player"
            run(tmp, "init", "--bare", "-b", "main", str(origin))
            run(tmp, "clone", str(origin), str(dev))
            (dev / "a.txt").write_text("1\n")
            run(dev, "add", "."); run(dev, "commit", "-m", "1"); run(dev, "push", "origin", "HEAD:main")
            run(tmp, "clone", str(origin), str(player))
            self.assertEqual(launcher.update(player), (False, "Spelet är uppdaterat."))

            (dev / "a.txt").write_text("2\n")
            run(dev, "commit", "-am", "2"); run(dev, "push", "origin", "HEAD:main")
            updated, _ = launcher.update(player)
            self.assertTrue(updated)
            self.assertEqual((player / "a.txt").read_text(), "2\n")

            (player / "a.txt").write_text("min ändring\n")
            (dev / "a.txt").write_text("3\n")
            run(dev, "commit", "-am", "3"); run(dev, "push", "origin", "HEAD:main")
            updated, message = launcher.update(player)
            self.assertFalse(updated)
            self.assertIn("krockar", message)
            self.assertEqual((player / "a.txt").read_text(), "min ändring\n")

    def test_always_follows_main(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            origin, dev, player = tmp / "origin.git", tmp / "dev", tmp / "player"
            run(tmp, "init", "--bare", "-b", "main", str(origin))
            run(tmp, "clone", str(origin), str(dev))
            (dev / "a.txt").write_text("1\n")
            run(dev, "add", "."); run(dev, "commit", "-m", "1"); run(dev, "push", "origin", "HEAD:main")
            run(dev, "push", "origin", "HEAD:feature")
            run(tmp, "clone", "-b", "feature", "--single-branch", str(origin), str(player))
            (dev / "a.txt").write_text("2\n")
            run(dev, "commit", "-am", "2"); run(dev, "push", "origin", "HEAD:main")
            updated, message = launcher.update(player)
            self.assertTrue(updated, message)
            self.assertEqual((player / "a.txt").read_text(), "2\n")
            self.assertEqual(launcher.update(player), (False, "Spelet är uppdaterat."))

    def test_zip_install_updates_without_git(self):
        def release(sha, files):
            buffer = io.BytesIO()
            with zipfile.ZipFile(buffer, "w") as archive:
                for name, text in files.items():
                    archive.writestr(f"sin-mayor-{sha}/{name}", text)
            return lambda url, accept="": sha.encode() if "api.github.com" in url else buffer.getvalue()

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "spel"
            root.mkdir()
            first = release("a" * 40, {"launcher.py": "1", "game/old.js": "gammal"})
            self.assertTrue(launcher.update(root, fetch=first)[0])
            self.assertEqual(launcher.update(root, fetch=first), (False, "Spelet är uppdaterat."))
            self.assertEqual(launcher.version(root), "aaaaaaa")

            fresh = Path(tmp) / "uppackad"
            fresh.mkdir()
            (fresh / "launcher.py").write_text("1")
            unpacked = release("a" * 40, {"launcher.py": "1"})
            self.assertEqual(launcher.update(fresh, fetch=unpacked), (False, "Spelet är uppdaterat."))

            second = release("b" * 40, {"launcher.py": "2"})
            self.assertTrue(launcher.update(root, fetch=second)[0])
            self.assertEqual((root / "launcher.py").read_text(), "2")
            self.assertFalse((root / "game/old.js").exists())

            (root / "launcher.py").write_text("min ändring")
            updated, message = launcher.update(root, fetch=release("c" * 40, {"launcher.py": "3"}))
            self.assertFalse(updated)
            self.assertIn("krockar", message)
            self.assertEqual((root / "launcher.py").read_text(), "min ändring")

    def test_exe_install_only_gets_player_files(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            for name in ("launcher.py", "game/index.html", "tests/x.py", ".github/y.yml"):
                archive.writestr(f"r/{name}", "1")
        fetch = lambda url, accept="": b"e" * 40 if "api.github.com" in url else buffer.getvalue()
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(launcher, "FROZEN", True):
            self.assertTrue(launcher.update(tmp, fetch=fetch)[0])
            self.assertTrue((Path(tmp) / "game/index.html").is_file())
            self.assertFalse((Path(tmp) / "tests").exists())
            self.assertFalse((Path(tmp) / ".github").exists())

    def test_zip_update_stays_inside_folder_and_survives_offline(self):
        def evil(url, accept=""):
            if "api.github.com" in url:
                return b"d" * 40
            buffer = io.BytesIO()
            with zipfile.ZipFile(buffer, "w") as archive:
                archive.writestr("x/launcher.py", "1")
                archive.writestr("x/../../utanfor.txt", "nej")
            return buffer.getvalue()

        def offline(url, accept=""):
            raise OSError("ingen nät")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "spel"
            root.mkdir()
            self.assertFalse(launcher.update(root, fetch=evil)[0])
            self.assertFalse((Path(tmp) / "utanfor.txt").exists())
            self.assertFalse((root / "launcher.py").exists())
            self.assertFalse(launcher.update(root, fetch=offline)[0])


class SaveDirTest(unittest.TestCase):
    def test_saves_live_in_the_game_folder(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ):
            os.environ.pop("SINMAYOR_SAVES", None)
            path = launcher.save_dir(Path(tmp) / "spel")
            self.assertEqual(path, Path(tmp) / "spel" / "saves")
            self.assertTrue(path.is_dir())


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.server, self.token = launcher.make_server(0, Path(self.tmp.name), {"update": "ok", "version": "x"})
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def call(self, path, method="GET", body=None, token=True, headers=None):
        req = urllib.request.Request(self.url + path, data=body, method=method, headers=headers or {})
        if token:
            req.add_header("X-SinMayor-Token", self.token)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(req) as res:
                return res.status, res.read()
        except urllib.error.HTTPError as err:
            return err.code, err.read()

    def test_save_list_load_delete(self):
        data = json.dumps({"meta": {"day": 3}, "state": {"x": 1}}).encode()
        self.assertEqual(self.call("/api/saves/Min%20stad", "PUT", data)[0], 200)
        self.assertEqual(json.loads(self.call("/api/saves")[1])["saves"][0]["slot"], "Min stad")
        self.assertEqual(json.loads(self.call("/api/saves/Min%20stad")[1])["state"], {"x": 1})
        self.call("/api/saves/Min%20stad", "DELETE")
        self.assertEqual(self.call("/api/saves/Min%20stad")[0], 404)

    def test_native_window_and_fallback(self):
        server, _ = launcher.make_server(0, Path(self.tmp.name), {})
        url = f"http://127.0.0.1:{server.server_address[1]}/"
        destroyed = threading.Event()

        def start(func, **kwargs):  # spelaren väljer Avsluta i menyn
            worker = threading.Thread(target=func)
            worker.start()
            server.shutdown()
            worker.join(5)

        window = mock.Mock(destroy=destroyed.set)
        fake = mock.Mock(create_window=mock.Mock(return_value=window), start=start)
        self.assertTrue(launcher.native_window(fake, server, url, self.tmp.name))
        self.assertTrue(destroyed.is_set())
        fake.start = mock.Mock(side_effect=RuntimeError("ingen WebView2"))
        with mock.patch("builtins.print"):
            self.assertFalse(launcher.native_window(fake, server, url, self.tmp.name))
        server.server_close()

    def test_game_errors_end_up_in_the_log(self):
        url = f"http://127.0.0.1:{self.server.server_address[1]}/api/log"
        request = urllib.request.Request(url, data=b"Fel vid start: trasigt", method="POST",
                                         headers={"X-SinMayor-Token": self.token})
        log = Path(self.tmp.name) / "spel.log"
        server, token = launcher.make_server(0, Path(self.tmp.name), {}, log)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        request.full_url = f"http://127.0.0.1:{server.server_address[1]}/api/log"
        request.add_header("X-SinMayor-Token", token)
        with mock.patch("builtins.print"):
            urllib.request.urlopen(request, timeout=5).read()
        server.shutdown()
        server.server_close()
        self.assertEqual(log.read_text(encoding="utf-8"), "Fel vid start: trasigt\n")

    def test_window_opens_in_fullscreen_and_remembers_the_choice(self):
        opened = []

        def session(toggles):
            server, token = launcher.make_server(0, Path(self.tmp.name), {})
            url = f"http://127.0.0.1:{server.server_address[1]}/api/fullscreen"

            def start(func, **options):  # spelaren trycker F11 och stänger sedan fönstret
                for _ in range(toggles):
                    urllib.request.urlopen(urllib.request.Request(
                        url, method="POST", headers={"X-SinMayor-Token": token}), timeout=5).read()

            def create_window(*args, **options):
                opened.append(options["fullscreen"])
                return mock.Mock()

            fake = mock.Mock(create_window=create_window, start=start)
            self.assertTrue(launcher.native_window(fake, server, url, Path(self.tmp.name) / "webview"))
            server.server_close()

        for toggles in (1, 0, 1, 0):
            session(toggles)
        self.assertEqual(opened, [True, False, False, True])

    def test_stops_when_the_window_closes(self):
        self.server.ping = 0.1
        launcher.stop_when_closed(self.server, grace=0.5)
        sock = socket.create_connection(("127.0.0.1", self.server.server_address[1]))
        sock.sendall(b"GET /api/alive HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n")
        self.assertIn(b"200", sock.recv(100))
        time.sleep(1)
        self.assertEqual(self.call("/api/info")[0], 200)  # kvar så länge fönstret är öppet
        sock.close()
        self.thread.join(timeout=10)
        self.assertFalse(self.thread.is_alive(), "servern skulle ha stängt sig själv")

    def test_protection(self):
        self.assertEqual(self.call("/api/saves", token=False)[0], 403)
        self.assertEqual(self.call("/api/saves/x", "PUT", b"{}", token=False)[0], 403)
        self.assertEqual(self.call("/api/saves/..%2Fevil", "PUT", b"{}")[0], 400)
        self.assertEqual(self.call("/api/info", headers={"Host": "evil.example"})[0], 403)
        self.assertEqual(self.call("/api/saves/x", "PUT", b"inte json")[0], 500)

    def test_serves_game(self):
        status, body = self.call("/")
        self.assertEqual(status, 200)
        self.assertIn(b"Sin Mayor", body)
        self.assertEqual(self.call("/js/main.js")[0], 200)


if __name__ == "__main__":
    unittest.main()
