# Skalet som byggs till SinMayor.exe. Det kör launcher.py från mappen bredvid,
# så att spelet och launchern kan uppdateras utan att exe-filen byts.
import importlib.util
import sys
from pathlib import Path

# Allt launcher.py behöver måste importeras här för att följa med i exe-filen.
import argparse  # noqa: F401
import hashlib  # noqa: F401
import http.server  # noqa: F401
import io  # noqa: F401
import json  # noqa: F401
import os  # noqa: F401
import re  # noqa: F401
import secrets  # noqa: F401
import shutil  # noqa: F401
import subprocess  # noqa: F401
import threading  # noqa: F401
import time  # noqa: F401
import urllib.parse  # noqa: F401
import urllib.request  # noqa: F401
import webbrowser  # noqa: F401
import zipfile  # noqa: F401

try:
    import webview  # noqa: F401  # ger spelet ett eget programfönster
except ImportError:
    pass


def main():
    root = Path(sys.executable if getattr(sys, "frozen", False) else __file__).resolve().parent
    path = root / "launcher.py"
    spec = importlib.util.spec_from_file_location("launcher", path)
    launcher = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(launcher)
    return launcher.run()


if __name__ == "__main__":
    sys.exit(main())
