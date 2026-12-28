"""Start the website: python -m app"""

import argparse
import socket
import threading
import time
import urllib.request
import webbrowser

import uvicorn

from app.train import is_current, train


def free_port(wanted: int) -> int:
    for port in range(wanted, wanted + 50):
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    raise SystemExit(f"No free port between {wanted} and {wanted + 49}.")


def open_when_ready(url: str) -> None:
    for _ in range(120):
        try:
            urllib.request.urlopen(f"{url}/api/health", timeout=1).close()
        except OSError:
            time.sleep(0.5)
            continue
        print(f"\n  Basslyne is running at {url}\n  Press Ctrl+C here to stop it.\n", flush=True)
        webbrowser.open(url)
        return


def main() -> None:
    parser = argparse.ArgumentParser(description="Start the Basslyne website.")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if not is_current():
        print("The saved models don't match your scikit-learn version. Retraining, about 1-3 minutes...")
        train()
    port = free_port(args.port)
    if not args.no_browser:
        threading.Thread(target=open_when_ready, args=(f"http://127.0.0.1:{port}",), daemon=True).start()
    print("Loading the songs...", flush=True)
    uvicorn.run("app.api:app", host="127.0.0.1", port=port, log_level="warning")


if __name__ == "__main__":
    main()
