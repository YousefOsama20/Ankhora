"""Local launcher. Use Start GEM Quest.cmd or run inside Conda's gem-quest environment."""

import argparse
import errno
import http.client
import importlib.util
import json
import os
import socket
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path


ROOT = Path(__file__).resolve().parent
INDEX = ROOT / "web" / "dist" / "index.html"
HOST = "127.0.0.1"
ENV = "gem-quest"


def ensure_env():
    """Called by the batch file with Conda's base Python on first use."""
    conda = os.environ["CONDA_EXE"]
    info = json.loads(subprocess.check_output([conda, "info", "--json"]))
    for env in info["envs"]:
        if Path(env).name.lower() == ENV:
            return
    # Never let conda create --yes overwrite an existing, incomplete folder.
    for folder in info["envs_dirs"]:
        if (Path(folder) / ENV).exists():
            raise SystemExit(f"Check the existing environment folder at {Path(folder) / ENV}.")
    print(f"Creating Conda environment {ENV} with Python 3.12...", flush=True)
    subprocess.run([conda, "create", "--yes", "-n", ENV, "python=3.12", "pip"], check=True)


def check_runtime():
    if not INDEX.is_file():
        raise SystemExit("Missing web/dist/index.html. Extract the full project or build the web app.")
    if sys.version_info[:2] != (3, 12):
        raise SystemExit("The gem-quest environment requires Python 3.12.")
    packages = ("fastapi", "uvicorn", "pydantic", "sqlalchemy", "dotenv", "httpx", "tzdata", "psycopg")
    if any(importlib.util.find_spec(pkg) is None for pkg in packages):
        if Path(sys.prefix).name.lower() != ENV or not (Path(sys.prefix) / "conda-meta").is_dir():
            raise SystemExit("Run Start GEM Quest.cmd to install the dependencies in Conda.")
        print("Installing GEM Quest dependencies...", flush=True)
        subprocess.run([sys.executable, "-Es", "-m", "pip", "install", "-r", "requirements.txt"], check=True)


def same_app(port):
    """Reuse only this web build with a healthy backend. Never follow redirects."""
    conn = http.client.HTTPConnection(HOST, port, timeout=0.7)
    try:
        conn.request("GET", "/api/health")
        health = conn.getresponse()
        if health.status != 200 or json.loads(health.read(1024)) != {"status": "ok"}:
            return False
        conn.request("GET", "/openapi.json")
        schema = conn.getresponse()
        if schema.status != 200 or "/api/ai-plan" not in json.loads(schema.read()).get("paths", {}):
            return False
        conn.request("GET", "/")
        home = conn.getresponse()
        expected = INDEX.read_bytes()
        return home.status == 200 and home.read(len(expected) + 1) == expected
    except (OSError, ValueError, http.client.HTTPException):
        return False
    finally:
        conn.close()


def launch(browser):
    # Retain the socket between choosing a port and starting the server.
    for port in range(8787, 8807):
        url = f"http://{HOST}:{port}/"
        with socket.socket() as listener:
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            try:
                listener.bind((HOST, port))
            except OSError as error:
                if error.errno not in (errno.EADDRINUSE, errno.EACCES, 10013):
                    raise
                if not same_app(port):
                    continue
                print(f"GEM Quest is already running at {url}", flush=True)
                if browser:
                    webbrowser.open(url)
                return

            import uvicorn

            class LocalServer(uvicorn.Server):
                async def startup(self, sockets=None):
                    await super().startup(sockets=sockets)
                    print(f"Open {url}  |  Press Ctrl+C here to stop GEM Quest.", flush=True)
                    if browser:
                        threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()

            config = uvicorn.Config("server.main:app", host=HOST, port=port, proxy_headers=False)
            LocalServer(config).run(sockets=[listener])
            return
    raise SystemExit("No local port was available between 8787 and 8806.")


if __name__ == "__main__":
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description="Start the local GEM Quest app.")
    parser.add_argument("--no-browser", action="store_true", help="Print the address without opening a browser.")
    parser.add_argument("--ensure-env", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.ensure_env:
        ensure_env()
    else:
        check_runtime()
        try:
            launch(not args.no_browser and sys.stdin.isatty() and sys.stdout.isatty())
        except KeyboardInterrupt:
            pass
