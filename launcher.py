#!/usr/bin/env python3
"""Sexuland-launcher: uppdaterar spelet från git, startar en lokal server och öppnar webbläsaren.

Kräver bara Python 3.8+ (och git för automatisk uppdatering).
"""
import argparse
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
GAME_DIR = ROOT / "game"
RELEASE_BRANCH = "main"
MAX_SAVE = 8 * 1024 * 1024
SLOT_RE = re.compile(r"^[\w \-.()!]{1,40}$")


def git(repo, *args, timeout=25):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")  # fråga aldrig efter lösenord
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True,
                          timeout=timeout, env=env, errors="replace")


def version(repo=ROOT):
    try:
        out = git(repo, "log", "-1", "--format=%h %cs")
        return out.stdout.strip() if out.returncode == 0 else "okänd"
    except (OSError, subprocess.SubprocessError):
        return "okänd"


def update(repo=ROOT, branch=RELEASE_BRANCH):
    """Hämtar senaste versionen från main. Returnerar (uppdaterad, meddelande).

    main innehåller alltid senaste fungerande versionen. Lokala ändringar skrivs aldrig över.
    """
    if not shutil.which("git"):
        return False, "Git saknas, kunde inte söka uppdateringar."
    if not (Path(repo) / ".git").exists():
        return False, "Inte en git-klon, ingen automatisk uppdatering."
    remote = f"origin/{branch}"
    try:
        refspec = f"+refs/heads/{branch}:refs/remotes/{remote}"  # fungerar även i kloner av en enda gren
        if git(repo, "fetch", "--quiet", "origin", refspec).returncode != 0:
            return False, "Kunde inte nå git-servern (offline?). Startar lokal version."
        before = git(repo, "rev-parse", "HEAD").stdout.strip()
        current = git(repo, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
        if current != branch:
            # Spelaren står på en annan gren: byt till main om inget lokalt kan gå förlorat.
            if git(repo, "status", "--porcelain", "--untracked-files=no").stdout.strip():
                return False, f"Du har lokala ändringar på '{current}'. Byter inte till {branch}."
            exists = git(repo, "rev-parse", "--verify", "--quiet", f"refs/heads/{branch}").returncode == 0
            switch = ["checkout", "--quiet", branch] if exists else ["checkout", "--quiet", "-b", branch, remote]
            if git(repo, *switch).returncode != 0:
                return False, f"Kunde inte byta till {branch}. Startar lokal version."
        if git(repo, "merge", "--ff-only", "--quiet", remote).returncode != 0:
            return False, "Uppdateringen krockar med lokala ändringar. Startar lokal version."
        after = git(repo, "rev-parse", "HEAD").stdout.strip()
        if before == after:
            return False, "Spelet är uppdaterat."
        return True, f"Uppdaterat till senaste versionen ({version(repo)})."
    except subprocess.TimeoutExpired:
        return False, "Uppdateringen tog för lång tid. Startar lokal version."
    except OSError as err:
        return False, f"Uppdateringen misslyckades: {err}"


def save_dir():
    custom = os.environ.get("SEXULAND_SAVES")
    if custom:
        path = Path(custom)
    elif sys.platform == "win32":
        path = Path(os.environ.get("APPDATA", Path.home())) / "Sexuland" / "saves"
    elif sys.platform == "darwin":
        path = Path.home() / "Library" / "Application Support" / "Sexuland" / "saves"
    else:
        path = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "sexuland" / "saves"
    path.mkdir(parents=True, exist_ok=True)
    return path


def make_server(port, saves, info):
    token = secrets.token_hex(16)

    class Handler(SimpleHTTPRequestHandler):
        extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                          ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
                          ".html": "text/html; charset=utf-8"}

        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(GAME_DIR), **kwargs)

        def log_message(self, *args):
            pass

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")  # så att uppdateringar syns direkt
            super().end_headers()

        def local(self):
            # Skydd mot att andra webbsidor når servern via DNS-rebinding
            host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
            return host in ("127.0.0.1", "localhost")

        def reply(self, code, body):
            data = json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def authorized(self):
            return self.local() and secrets.compare_digest(self.headers.get("X-Sexuland-Token", ""), token)

        def slot_path(self):
            name = unquote(self.path[len("/api/saves/"):])
            if not SLOT_RE.match(name) or name.startswith("."):
                return None
            return saves / f"{name}.json"

        def do_GET(self):
            if not self.local():
                return self.reply(403, {"error": "förbjudet"})
            if self.path == "/api/info":
                return self.reply(200, {"server": True, "token": token, **info})
            if not self.path.startswith("/api/"):
                return super().do_GET()
            if not self.authorized():
                return self.reply(403, {"error": "förbjudet"})
            if self.path == "/api/saves":
                found = []
                for file in sorted(saves.glob("*.json"), key=lambda f: f.stat().st_mtime, reverse=True):
                    try:
                        meta = json.loads(file.read_text(encoding="utf-8")).get("meta", {})
                    except (OSError, ValueError, AttributeError):
                        continue
                    found.append({"slot": file.stem, "meta": meta})
                return self.reply(200, {"saves": found})
            path = self.slot_path() if self.path.startswith("/api/saves/") else None
            if not path or not path.is_file():
                return self.reply(404, {"error": "sparningen finns inte"})
            try:
                return self.reply(200, json.loads(path.read_text(encoding="utf-8")))
            except (OSError, ValueError):
                return self.reply(500, {"error": "sparfilen är trasig"})

        def do_PUT(self):
            if not self.authorized():
                return self.reply(403, {"error": "förbjudet"})
            path = self.slot_path() if self.path.startswith("/api/saves/") else None
            if not path:
                return self.reply(400, {"error": "ogiltigt namn (använd bokstäver, siffror, mellanslag, - _ . ( ) !)"})
            try:
                length = int(self.headers.get("Content-Length", 0))
                if not 0 < length <= MAX_SAVE:
                    return self.reply(413, {"error": "för stor sparfil"})
                data = self.rfile.read(length)
                json.loads(data)
                tmp = path.with_name(f"{path.name}.{threading.get_ident()}.tmp")  # två sparningar krockar inte
                tmp.write_bytes(data)
                os.replace(tmp, path)  # trasiga halvskrivningar kan inte uppstå
            except (OSError, ValueError) as err:
                return self.reply(500, {"error": str(err)})
            return self.reply(200, {"ok": True})

        def do_DELETE(self):
            if not self.authorized():
                return self.reply(403, {"error": "förbjudet"})
            path = self.slot_path() if self.path.startswith("/api/saves/") else None
            if path and path.is_file():
                path.unlink()
            return self.reply(200, {"ok": True})

        def do_POST(self):
            if not self.authorized() or self.path != "/api/quit":
                return self.reply(403, {"error": "förbjudet"})
            self.reply(200, {"ok": True})
            threading.Thread(target=self.server.shutdown, daemon=True).start()

    try:
        server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    except OSError:
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)  # porten upptagen
    server.daemon_threads = True
    return server, token


def main(argv=None):
    parser = argparse.ArgumentParser(description="Starta Sexuland")
    parser.add_argument("--no-update", action="store_true", help="hoppa över git-uppdatering")
    parser.add_argument("--no-browser", action="store_true", help="öppna inte webbläsaren")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args(argv)

    print("=== SEXULAND ===")
    message = os.environ.pop("SEXULAND_UPDATED", None)
    if args.no_update:
        message = "Uppdateringskontroll avstängd."
    elif not message:
        print("Söker efter uppdateringar...")
        updated, message = update()
        if updated:
            # Starta om så att även launchern själv kör den nya koden
            os.environ["SEXULAND_UPDATED"] = message
            command = [sys.executable, str(Path(__file__).resolve()), *sys.argv[1:]]
            if sys.platform == "win32":
                return subprocess.call(command)
            os.execv(sys.executable, command)
    print(message)

    server, _ = make_server(args.port, save_dir(), {"update": message, "version": version()})
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"Spelet körs på {url}")
    print(f"Sparfiler: {save_dir()}")
    print("Stäng med Ctrl+C eller Avsluta i spelmenyn.")
    if not args.no_browser:
        threading.Timer(0.3, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
