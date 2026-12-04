#!/usr/bin/env python3
"""One-time server setup for the Babuni Admin database backup button. Run by Babuni with sudo.

    B64=$(base64 -w0 scripts/morkahja-db-backup-setup.py)
    ssh -t -i ~/.ssh/id_ed25519_babuni_server babuni@89.167.120.88 \
      "echo $B64 | base64 -d > /tmp/morkahja-db-backup-setup.py && sudo python3 /tmp/morkahja-db-backup-setup.py"

1. Installs /usr/local/sbin/morkahja-db-backup, owned by root: it takes no
   arguments and writes `pg_dump --format=custom` of the `morkahja` database
   to standard output.
2. Adds /etc/sudoers.d/babuni-admin-db-backup so the login that ran sudo may
   run exactly that command, with no arguments, as `postgres` without a
   password. Nothing else becomes possible without a password. The file is
   checked with `visudo -cf` before it is put in place.
3. Runs one test backup as `postgres` and prints its size. The test backup is
   not kept. Running the script twice changes nothing.
"""
import os
import pwd
import subprocess
import sys
import tempfile

DATABASE = "morkahja"
COMMAND = "/usr/local/sbin/morkahja-db-backup"
SUDOERS = "/etc/sudoers.d/babuni-admin-db-backup"
SCRIPT = """#!/bin/sh
# Babuni Admin database backup. Installed by morkahja-db-backup-setup.py.
# Takes no arguments; writes a pg_dump custom-format archive to stdout.
set -eu
cd /
exec pg_dump --format=custom --compress=6 --no-password %s
""" % DATABASE


def stop(message):
    print("STOPPED:", message)
    sys.exit(1)


def install(path, content, mode):
    """Writes the file only if it differs, atomically, owned by root."""
    try:
        if open(path).read() == content and (os.stat(path).st_mode & 0o777) == mode:
            print("  unchanged", path)
            return
    except FileNotFoundError:
        pass
    directory = os.path.dirname(path)
    handle, temporary = tempfile.mkstemp(dir=directory, prefix=".babuni-")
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
    pwd.getpwnam("postgres")
except KeyError:
    stop("there is no postgres system user on this server")

print("== Database", DATABASE)
found = subprocess.run(
    ["sudo", "-n", "-u", "postgres", "psql", "-AtX", "-d", "postgres", "-c",
     "SELECT 1 FROM pg_database WHERE datname = '%s'" % DATABASE],
    capture_output=True, text=True, cwd="/")
if found.returncode != 0 or found.stdout.strip() != "1":
    print(found.stderr)
    stop("database %r not found by the postgres user; nothing was changed" % DATABASE)
print("  ok")

print("== Backup command")
install(COMMAND, SCRIPT, 0o755)
print("== Sudo rule for", owner)
# The empty "" argument list forbids passing any arguments to the command.
install(SUDOERS, "%s ALL=(postgres) NOPASSWD: %s \"\"\n" % (owner, COMMAND), 0o440)

print("== Test backup as postgres")
test = subprocess.run(["sudo", "-n", "-u", "postgres", COMMAND], capture_output=True, cwd="/")
if test.returncode != 0 or not test.stdout.startswith(b"PGDMP"):
    print(test.stderr.decode(errors="replace"))
    stop("the test backup failed; the command and rule are installed but do not work yet")
print("  ok, %d bytes (not kept)" % len(test.stdout))
print("Done. The Back up database button in Babuni Admin can now be used.")
