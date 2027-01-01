#!/usr/bin/env python3
"""One-time server setup for Babuni Admin's "Restore skill charges" buttons. Run by Babuni with sudo.

    node scripts/server-setup.mjs restore-skills

It uploads morkahja-restore-skills.py next to this file and runs there from a
private temporary folder with `python3 -I`. Do not run it from a shared folder
such as /tmp.

1. Installs morkahja-restore-skills.py as /usr/local/sbin/morkahja-restore-skills,
   owned by root. It accepts only `all` or `<playerId> <avatarId>` and calls the
   game's fixed admin endpoint on 127.0.0.1 with the game's own ADMIN_API_KEY.
2. Adds /etc/sudoers.d/babuni-admin-restore-skills so the login that ran sudo
   may run exactly that command as the game user `morkahja` without a
   password. The command checks its arguments itself. The file is checked with
   `visudo -cf` before it is put in place.
3. Reports, without printing it, whether the running game has ADMIN_API_KEY.
   Changes nothing in the game. Running it twice changes nothing.
"""
import os
import pwd
import subprocess
import sys
import tempfile

GAME_USER = "morkahja"
COMMAND = "/usr/local/sbin/morkahja-restore-skills"
SUDOERS = "/etc/sudoers.d/babuni-admin-restore-skills"
SOURCE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "morkahja-restore-skills.py")


def stop(message):
    print("STOPPED:", message)
    sys.exit(1)


def install(path, content, mode):
    try:
        if open(path).read() == content and (os.stat(path).st_mode & 0o777) == mode:
            print("  unchanged", path)
            return
    except FileNotFoundError:
        pass
    handle, temporary = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".babuni-")
    try:
        with os.fdopen(handle, "w") as out:
            out.write(content)
        os.chown(temporary, 0, 0)
        os.chmod(temporary, mode)
        if path.startswith("/etc/sudoers.d/"):
            check = subprocess.run(["visudo", "-cf", temporary], capture_output=True, text=True)
            if check.returncode != 0:
                print(check.stdout, check.stderr)
                stop("visudo rejected the sudoers rule; nothing was installed")
        os.replace(temporary, path)
    except BaseException:
        if os.path.exists(temporary):
            os.unlink(temporary)
        raise
    print("  installed", path)


if os.geteuid() != 0:
    stop("run with sudo")
owner = os.environ.get("SUDO_USER")
if not owner or owner == "root":
    stop("run with sudo from the administrator login, not as root directly")
pwd.getpwnam(owner)
try:
    pwd.getpwnam(GAME_USER)
except KeyError:
    stop("there is no %s user on this server" % GAME_USER)
try:
    source = open(SOURCE).read()
except OSError:
    stop("morkahja-restore-skills.py must sit next to this setup script")

print("== Restore command")
install(COMMAND, source, 0o755)
print("== Sudo rule for", owner)
install(SUDOERS, "%s ALL=(%s) NOPASSWD: %s *\n" % (owner, GAME_USER, COMMAND), 0o440)

print("== Running game")
probe = subprocess.run(["sudo", "-n", "-u", GAME_USER, COMMAND, "-"], capture_output=True, text=True, cwd="/")
print("  argument check:", probe.stdout.strip() or probe.stderr.strip())
check = subprocess.run(
    ["sudo", "-n", "-u", GAME_USER, "/usr/bin/python3", "-I", "-c",
     "import re,subprocess\n"
     "o=subprocess.run(['ss','-ltnpH','sport = :3000'],capture_output=True,text=True).stdout\n"
     "p=re.findall(r'pid=(\\d+)',o)\n"
     "k=any(e.startswith(b'ADMIN_API_KEY=') and len(e)>14 for x in p for e in open('/proc/%s/environ'%x,'rb').read().split(b'\\0'))\n"
     "print('game process found' if p else 'no game process on port 3000', '| ADMIN_API_KEY', 'set' if k else 'NOT set')"],
    capture_output=True, text=True, cwd="/")
print(" ", check.stdout.strip() or check.stderr.strip())
print("Done.")
