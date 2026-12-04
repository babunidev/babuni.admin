#!/usr/bin/python3 -I
"""Babuni Admin: restore Morkahja skill charges through the game's own admin endpoint.

Installed by morkahja-restore-skills-setup.py as /usr/local/sbin/morkahja-restore-skills
and run as the game's `morkahja` user:

    sudo -n -u morkahja /usr/local/sbin/morkahja-restore-skills all
    sudo -n -u morkahja /usr/local/sbin/morkahja-restore-skills <playerId> <avatarId>

It reads ADMIN_API_KEY from the environment of the running game process (the
process listening on PORT, owned by this user), so the key never leaves the
server, and POSTs to the fixed endpoint on 127.0.0.1. It prints one JSON line:
{"ok": true, "status": <http status>, "body": <game JSON or null>} or
{"ok": false, "code": "..."}; it never prints the key.
"""
import json
import re
import subprocess
import sys
import urllib.error
import urllib.request

PORT = 3000
BASE = "http://127.0.0.1:%d" % PORT
ID = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
MAX_BODY = 1024 * 1024


def finish(result):
    print(json.dumps(result))
    sys.exit(0)


def listening_pids():
    try:
        out = subprocess.run(["ss", "-ltnpH", "sport = :%d" % PORT],
                             capture_output=True, text=True, timeout=5).stdout
    except Exception:
        return []
    return sorted({int(pid) for pid in re.findall(r"pid=(\d+)", out)})


def admin_key(pids):
    for pid in pids:
        try:
            with open("/proc/%d/environ" % pid, "rb") as handle:
                entries = handle.read().split(b"\0")
        except OSError:
            continue
        for entry in entries:
            if entry.startswith(b"ADMIN_API_KEY="):
                value = entry[len(b"ADMIN_API_KEY="):].decode("utf-8", "replace").strip()
                if value:
                    return value
    return None


args = sys.argv[1:]
if args == ["all"]:
    path = "/game-data/admin/avatars/restore-skills"
elif len(args) == 2 and all(ID.match(value) for value in args):
    path = "/game-data/admin/avatars/%s/%s/restore-skills" % (args[0], args[1])
else:
    finish({"ok": False, "code": "RESTORE_INVALID_REQUEST"})

pids = listening_pids()
if not pids:
    finish({"ok": False, "code": "GAME_NOT_RUNNING"})
key = admin_key(pids)
if not key:
    finish({"ok": False, "code": "GAME_ADMIN_KEY_MISSING"})

request = urllib.request.Request(BASE + path, data=b"", method="POST",
                                 headers={"Authorization": "Bearer " + key})
try:
    with urllib.request.urlopen(request, timeout=120) as response:
        status, raw = response.status, response.read(MAX_BODY + 1)
except urllib.error.HTTPError as error:
    status, raw = error.code, error.read(MAX_BODY + 1)
except Exception:
    finish({"ok": False, "code": "GAME_UNREACHABLE"})
try:
    body = json.loads(raw) if len(raw) <= MAX_BODY else None
except ValueError:
    body = None
finish({"ok": True, "status": status, "body": body})
