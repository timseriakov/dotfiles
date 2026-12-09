#!/bin/bash

# @raycast.schemaVersion 1
# @raycast.title Qutebrowser Inbox
# @raycast.mode silent
# @raycast.packageName Navigation

set -e
/opt/homebrew/bin/python3 - <<'PY'
import getpass
import hashlib
import json
import socket
import subprocess

runtime = subprocess.check_output(
    ["/usr/bin/getconf", "DARWIN_USER_TEMP_DIR"], text=True
).strip()
name = hashlib.md5(getpass.getuser().encode()).hexdigest()
try:
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(1)
        client.connect(f"{runtime}/qutebrowser/i-{name}")
        client.sendall((json.dumps({
            "args": [":tab-focus 1"], "target_arg": "auto", "protocol_version": 1,
        }) + "\n").encode())
except OSError as error:
    raise SystemExit(f"Qutebrowser IPC unavailable: {error}")
PY
/usr/bin/open -a qutebrowser
