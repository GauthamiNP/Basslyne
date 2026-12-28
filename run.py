"""Set up and start Basslyne with one command: python3 run.py

The first run makes a private environment in .venv and installs what the site needs, so nothing
in your own Python or Anaconda setup changes. Later runs start straight away.
"""

import hashlib
import os
import subprocess
import sys
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV = ROOT / ".venv"
PYTHON = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
STAMP = ENV / "installed.txt"


def main() -> int:
    if sys.version_info < (3, 10):
        print(f"Basslyne needs Python 3.10 or newer. This is {sys.version.split()[0]}.")
        return 1
    wanted = hashlib.sha256((ROOT / "requirements.txt").read_bytes()).hexdigest()
    if not PYTHON.exists() or not STAMP.exists() or STAMP.read_text() != wanted:
        print("First run: installing what Basslyne needs. This takes a minute or two...")
        # Link to Python rather than copy it: copies of Anaconda-style builds can't start.
        venv.create(ENV, with_pip=True, clear=ENV.exists(), symlinks=os.name != "nt")
        done = subprocess.run([
            PYTHON, "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
            "-r", ROOT / "requirements.txt",
        ])
        if done.returncode:
            print("The install failed. Check your internet connection and the message above.")
            return done.returncode
        STAMP.write_text(wanted)
    try:
        return subprocess.run([PYTHON, "-m", "app", *sys.argv[1:]], cwd=ROOT).returncode
    except KeyboardInterrupt:
        print("\nStopped.")
        return 0


if __name__ == "__main__":
    sys.exit(main())
