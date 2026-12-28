#!/usr/bin/env python3
"""Sin Mayor-launcher: uppdaterar spelet, startar en lokal server och öppnar ett spelfönster.

Kräver bara Python 3.8+. En git-klon uppdateras med git, en nedladdad zip direkt från GitHub.
"""
import argparse
import hashlib
import importlib.util
import io
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
GAME_DIR = ROOT / "game"
RELEASE_BRANCH = "main"
REPO = "Fernet-Branca/sin-mayor"
STATE_FILE = ".update.json"  # vad zip-uppdateringen senast installerade
FROZEN = getattr(sys, "frozen", False)  # startad via SinMayor.exe
PLAYER_FILES = ("launcher.py", "game/", "LICENSE", "README.md")  # det exe-versionen behöver
MAX_SAVE = 8 * 1024 * 1024
SLOT_RE = re.compile(r"^[\w \-.()!]{1,40}$")


def git(repo, *args, timeout=25):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")  # fråga aldrig efter lösenord
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True,
                          timeout=timeout, env=env, errors="replace",
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))  # inga blinkande fönster


def version(repo=ROOT):
    try:
        state = Path(repo) / STATE_FILE
        if state.is_file():
            return json.loads(state.read_text(encoding="utf-8"))["sha"][:7]
        out = git(repo, "log", "-1", "--format=%h %cs")
        return out.stdout.strip() if out.returncode == 0 else "okänd"
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        return "okänd"


def download(url, accept="*/*"):
    request = urllib.request.Request(url, headers={"Accept": accept, "User-Agent": "sin-mayor-launcher"})
    with urllib.request.urlopen(request, timeout=25) as response:
        return response.read()


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def zip_update(root, branch=RELEASE_BRANCH, fetch=download):
    """Uppdaterar en nedladdad zip utan git. Filer som spelaren ändrat skrivs aldrig över."""
    root = Path(root).resolve()
    try:
        sha = fetch(f"https://api.github.com/repos/{REPO}/commits/{branch}", "application/vnd.github.sha").decode().strip()
        if not re.fullmatch(r"[0-9a-f]{40}", sha):
            return False, "Kunde inte läsa senaste versionen. Startar lokal version."
        try:
            state = json.loads((root / STATE_FILE).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            state = {}
        if state.get("sha") == sha:
            return False, "Spelet är uppdaterat."
        installed = state.get("files", {})
        if any((root / name).is_file() and digest(root / name) != old for name, old in installed.items()):
            return False, "Uppdateringen krockar med lokala ändringar. Startar lokal version."
        with zipfile.ZipFile(io.BytesIO(fetch(f"https://codeload.github.com/{REPO}/zip/{sha}"))) as archive:
            files = {}
            for entry in archive.infolist():
                name = entry.filename.partition("/")[2]  # första mappen är repots namn och version
                if not name or entry.is_dir() or (FROZEN and not name.startswith(PLAYER_FILES)):
                    continue
                target = (root / name).resolve()
                if root not in target.parents:
                    return False, "Uppdateringen innehöll otillåtna sökvägar. Startar lokal version."
                files[name] = (target, archive.read(entry), entry.external_attr >> 16)
        if "launcher.py" not in files:
            return False, "Uppdateringen var ofullständig. Startar lokal version."
        # Nyss uppackad zip har redan rätt innehåll: anteckna versionen utan att starta om
        same = all(target.is_file() and target.read_bytes() == data for target, data, _ in files.values())
        for target, data, mode in files.values():
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp = target.with_name(target.name + ".tmp")
            tmp.write_bytes(data)
            if mode & 0o111:
                tmp.chmod(0o755)
            os.replace(tmp, target)
        for name in installed:
            if name not in files and (root / name).is_file():
                (root / name).unlink()
        record = {"sha": sha, "files": {name: hashlib.sha256(data).hexdigest() for name, (_, data, _) in files.items()}}
        (root / STATE_FILE).write_text(json.dumps(record), encoding="utf-8")
        if same:
            return False, "Spelet är uppdaterat."
        return True, f"Uppdaterat till senaste versionen ({sha[:7]})."
    except (OSError, ValueError, zipfile.BadZipFile):
        return False, "Kunde inte nå git-servern (offline?). Startar lokal version."


def update(repo=ROOT, branch=RELEASE_BRANCH, fetch=download):
    """Hämtar senaste versionen från main. Returnerar (uppdaterad, meddelande).

    main innehåller alltid senaste fungerande versionen. Lokala ändringar skrivs aldrig över.
    """
    if not (Path(repo) / ".git").exists():
        return zip_update(repo, branch, fetch)
    if not shutil.which("git"):
        return False, "Git saknas. Installera git, eller ladda ner spelet som zip."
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


def user_data_dir():
    """Reservplats för sparfiler när spelmappen inte går att skriva i."""
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA", Path.home())) / "SinMayor" / "saves"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "SinMayor" / "saves"
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "sin-mayor" / "saves"


def save_dir(root=ROOT):
    """Mappen saves i spelets mapp."""
    path = Path(os.environ.get("SINMAYOR_SAVES") or Path(root) / "saves")
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError:
        path = user_data_dir()
        path.mkdir(parents=True, exist_ok=True)
    return path


def find_app_browser():
    """En webbläsare som kan visa spelet i ett eget fönster utan adressfält (Chrome, Edge med flera)."""
    if sys.platform == "win32":
        roots = [os.environ.get(v) for v in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA")]
        tails = [r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe",
                 r"BraveSoftware\Brave-Browser\Application\brave.exe"]
        paths = [os.path.join(root, tail) for tail in tails for root in roots if root]
    elif sys.platform == "darwin":
        names = ["Google Chrome", "Microsoft Edge", "Brave Browser", "Chromium"]
        paths = [f"{base}/Applications/{n}.app/Contents/MacOS/{n}" for n in names for base in ("", str(Path.home()))]
    else:
        names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"]
        paths = [shutil.which(n) for n in names]
    return next((p for p in paths if p and os.path.isfile(p)), None)


def open_game(url, tab=False):
    browser = None if tab else find_app_browser()
    if browser:
        try:
            subprocess.Popen([browser, f"--app={url}", "--window-size=1440,900", "--start-fullscreen"],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return
        except OSError:
            pass
    webbrowser.open(url)


class GameServer(ThreadingHTTPServer):
    # På Windows låter SO_REUSEADDR två processer dela port, så att fönstret kan nå en gammal hängd server
    allow_reuse_address = sys.platform != "win32"


def make_server(port, saves, info, log=None):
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
            return self.local() and secrets.compare_digest(self.headers.get("X-SinMayor-Token", ""), token)

        def slot_path(self):
            name = unquote(self.path[len("/api/saves/"):])
            if not SLOT_RE.match(name) or name.startswith("."):
                return None
            return saves / f"{name}.json"

        def alive(self):
            """Håller en anslutning öppen så länge spelfönstret finns, så att servern vet när det stängs."""
            server = self.server
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            with server.lock:
                server.windows += 1
                server.seen = True
            try:
                while True:
                    self.wfile.write(b": .\n\n")
                    self.wfile.flush()
                    time.sleep(server.ping)
            except OSError:
                pass
            finally:
                with server.lock:
                    server.windows -= 1

        def do_GET(self):
            if not self.local():
                return self.reply(403, {"error": "förbjudet"})
            if self.path == "/api/alive":
                return self.alive()
            if self.path == "/api/info":
                return self.reply(200, {"server": True, "token": token, "windows": self.server.windows,
                                        "window": bool(self.server.toggle_fullscreen), **info})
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
            if not self.authorized() or self.path not in ("/api/quit", "/api/log", "/api/fullscreen"):
                return self.reply(403, {"error": "förbjudet"})
            if self.path == "/api/fullscreen":
                if not self.server.toggle_fullscreen:
                    return self.reply(404, {"error": "inget eget fönster"})
                self.server.toggle_fullscreen()
                return self.reply(200, {"ok": True})
            if self.path == "/api/log":  # fel i spelet hamnar i launcher.log
                try:
                    length = min(max(int(self.headers.get("Content-Length", 0)), 0), 8192)
                except ValueError:
                    length = 0
                line = self.rfile.read(length).decode("utf-8", "replace")
                print(line, flush=True)
                if log:
                    try:
                        with open(log, "a", encoding="utf-8") as file:
                            file.write(line + "\n")
                    except OSError:
                        pass  # skrivskyddad mapp
                return self.reply(200, {"ok": True})
            self.reply(200, {"ok": True})
            threading.Thread(target=self.server.shutdown, daemon=True).start()

    try:
        server = GameServer(("127.0.0.1", port), Handler)
    except OSError:
        server = GameServer(("127.0.0.1", 0), Handler)  # porten upptagen
    server.daemon_threads = True
    server.lock = threading.Lock()
    server.windows, server.seen, server.ping = 0, False, 2.0
    server.toggle_fullscreen = None  # sätts när spelet har ett eget fönster
    return server, token


def stop_when_closed(server, grace=15.0, startup=None):
    """Stänger servern när spelfönstret varit borta i grace sekunder (omladdning hinner återansluta).

    startup: ge även upp om inget fönster har dykt upp inom så många sekunder.
    """
    def watch():
        started = empty_since = time.monotonic()
        while True:
            time.sleep(min(0.5, grace / 3))
            now = time.monotonic()
            if server.windows:
                empty_since = now
            elif (server.seen and now - empty_since >= grace) or (not server.seen and startup and now - started >= startup):
                return server.shutdown()

    threading.Thread(target=watch, daemon=True).start()


def load_webview():
    """pywebview ger ett riktigt eget spelfönster. Det följer med i SinMayor.exe och är annars valfritt."""
    try:
        import webview
    except Exception:  # saknas eller går inte att ladda
        return None
    return webview


def native_window(webview, server, url, storage):
    """Visar spelet i ett eget programfönster tills det stängs. False om fönstret inte gick att öppna.

    Fönstret öppnas i helskärm. Byter spelaren till fönsterläge (F11) kommer spelet ihåg det.
    """
    choice = Path(storage) / "windowed"  # finns filen vill spelaren ha ett vanligt fönster
    fullscreen = not choice.exists()
    serving = threading.Thread(target=server.serve_forever, daemon=True)
    serving.start()
    try:
        window = webview.create_window("Sin Mayor", url, width=1440, height=900, min_size=(900, 600),
                                       fullscreen=fullscreen,
                                       background_color="#140d22")

        def toggle():
            nonlocal fullscreen
            window.toggle_fullscreen()
            fullscreen = not fullscreen
            try:
                if fullscreen:
                    choice.unlink()
                else:
                    choice.parent.mkdir(parents=True, exist_ok=True)
                    choice.touch()
            except OSError:
                pass  # valet glöms bara bort

        server.toggle_fullscreen = toggle

        def close_on_quit():  # "Avsluta" i spelmenyn stoppar servern, då ska fönstret bort
            serving.join()
            try:
                window.destroy()
            except Exception:  # fönstret är redan stängt
                pass

        webview.start(close_on_quit, gui="edgechromium" if sys.platform == "win32" else None,
                      private_mode=False, storage_path=str(storage))  # minns språk och grafikval
        return True
    except Exception as err:  # t.ex. att WebView2 saknas
        print(f"Kunde inte öppna spelfönstret ({err}). Använder webbläsaren i stället.")
        return False
    finally:
        server.toggle_fullscreen = None
        server.shutdown()
        serving.join()


def reload_launcher():
    spec = importlib.util.spec_from_file_location("launcher_updated", Path(__file__).resolve())
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.HEADLESS = HEADLESS
    return module


def main(argv=None):
    parser = argparse.ArgumentParser(description="Starta Sin Mayor")
    parser.add_argument("--no-update", action="store_true", help="hoppa över git-uppdatering")
    parser.add_argument("--no-browser", action="store_true", help="öppna inget fönster")
    parser.add_argument("--tab", action="store_true", help="spela i en vanlig webbläsarflik i stället för eget fönster")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args(argv)

    print("=== SIN MAYOR ===")
    message = os.environ.pop("SINMAYOR_UPDATED", None)
    if args.no_update:
        message = "Uppdateringskontroll avstängd."
    elif not message:
        print("Söker efter uppdateringar...")
        updated, message = update()
        if updated:
            # Starta om så att även launchern själv kör den nya koden
            os.environ["SINMAYOR_UPDATED"] = message
            if FROZEN:  # exe-filen är densamma: läs in den nya launchern direkt
                return reload_launcher().main(argv)
            command = [sys.executable, str(Path(__file__).resolve()), *sys.argv[1:]]
            if sys.platform == "win32":
                try:
                    return subprocess.call(command)
                except KeyboardInterrupt:  # Ctrl+C: den omstartade launchern avslutar sig själv
                    return 0
            os.execv(sys.executable, command)
    print(message)

    log = save_dir().parent / "spel.log"  # spelets egna meddelanden sedan senaste starten
    try:
        log.write_text(f"Sin Mayor {version()}\n", encoding="utf-8")
    except OSError:
        log = None
    info = {"update": message, "version": version(), "lang": os.environ.get("SINMAYOR_LANG")}
    server, _ = make_server(args.port, save_dir(), info, log)
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"Spelet körs på {url}")
    print(f"Sparfiler: {save_dir()}")
    print("Spelet stängs när du stänger spelfönstret.")
    webview = None if args.no_browser or args.tab else load_webview()
    if webview and native_window(webview, server, url, Path(ROOT) / ".webview"):
        server.server_close()
        return 0
    if not args.no_browser:
        # utan terminal får processen inte bli kvar osynlig om inget fönster öppnas
        stop_when_closed(server, startup=120 if HEADLESS else None)
        threading.Timer(0.3, open_game, [url, args.tab]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


HEADLESS = False  # sant när spelet startats utan terminalfönster (pythonw)


def run():
    global HEADLESS
    if sys.stdout is None or sys.stderr is None:
        HEADLESS = True
        sys.stdout = sys.stderr = open(save_dir().parent / "launcher.log", "w", encoding="utf-8", buffering=1)
    try:
        return main()
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(run())
