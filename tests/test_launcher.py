import json
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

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

    def test_without_git_repo(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertFalse(launcher.update(tmp)[0])


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.server, self.token = launcher.make_server(0, Path(self.tmp.name), {"update": "ok", "version": "x"})
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def call(self, path, method="GET", body=None, token=True, headers=None):
        req = urllib.request.Request(self.url + path, data=body, method=method, headers=headers or {})
        if token:
            req.add_header("X-Sexuland-Token", self.token)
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

    def test_protection(self):
        self.assertEqual(self.call("/api/saves", token=False)[0], 403)
        self.assertEqual(self.call("/api/saves/x", "PUT", b"{}", token=False)[0], 403)
        self.assertEqual(self.call("/api/saves/..%2Fevil", "PUT", b"{}")[0], 400)
        self.assertEqual(self.call("/api/info", headers={"Host": "evil.example"})[0], 403)
        self.assertEqual(self.call("/api/saves/x", "PUT", b"inte json")[0], 500)

    def test_serves_game(self):
        status, body = self.call("/")
        self.assertEqual(status, 200)
        self.assertIn(b"Sexuland", body)
        self.assertEqual(self.call("/js/main.js")[0], 200)


if __name__ == "__main__":
    unittest.main()
