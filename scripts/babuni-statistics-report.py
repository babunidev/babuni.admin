#!/usr/bin/python3 -I
"""Babuni Admin: read-only report of the babuni.dev visitor statistics.

Installed once by Babuni on the website server:

    B64=$(base64 -w0 scripts/babuni-statistics-report.py)
    ssh -t -i ~/.ssh/id_ed25519_babuni_server babuni@89.167.120.88 \
      "echo $B64 | base64 -d > /tmp/babuni-statistics-report.py && sudo python3 /tmp/babuni-statistics-report.py --install"

`--install` copies this file to /usr/local/sbin/babuni-statistics-report, owned
by root, and adds /etc/sudoers.d/babuni-admin-statistics so the website deploy
login (`babunideploy`) may run exactly that command, with no arguments, as
root without a password. The rule is checked with `visudo -cf` first. It then
runs one report and prints a short summary. Running it twice changes nothing.

Run with no arguments, it prints one JSON object to stdout and changes nothing:
the collector's SQLite database is opened read-only (it is never created), and
only aggregate rows leave the server: day, kind, project id, module id, count.
It also says whether the collector service runs, whether Nginx has the event
location and whether the live release sends events, as yes/no values only.
Root is needed only because the collector's state directory is private to its
dynamic service account.
"""
import datetime as dt
import json
import os
import re
import sqlite3
import subprocess
import sys
from zoneinfo import ZoneInfo

VERSION = 1
COMMAND = "/usr/local/sbin/babuni-statistics-report"
SUDOERS = "/etc/sudoers.d/babuni-admin-statistics"
DEPLOY_LOGIN = "babunideploy"
SERVICE = "babuni-statistics.service"
DATABASES = ("/var/lib/babuni-statistics/counts.sqlite3",
             "/var/lib/private/babuni-statistics/counts.sqlite3")
NGINX_DIRS = ("/etc/nginx/sites-enabled", "/etc/nginx/conf.d", "/etc/nginx/snippets")
SITE = "/var/www/babuni.dev/current"
ENDPOINT = "/_statistics/event"
KINDS = {"page", "project", "section", "reader", "about"}
ID = re.compile(r"(?:[a-z0-9]+(?:-[a-z0-9]+)*)?\Z")
DAY = re.compile(r"\d{4}-\d{2}-\d{2}\Z")
MAX_ROWS = 200000
ZONE = ZoneInfo("Europe/Stockholm")


def service_state():
    try:
        out = subprocess.run(["systemctl", "is-active", SERVICE], capture_output=True,
                             text=True, timeout=10, cwd="/").stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return "unknown"
    if out in ("active", "activating", "inactive", "failed", "deactivating"):
        return out
    return "missing" if out in ("", "unknown") else "unknown"


def files_contain(directories, needle, suffixes=None, limit=2 * 1024 * 1024):
    """True if any regular file (links followed) under the directories contains the text."""
    data = needle.encode()
    for directory in directories:
        for base, _dirs, names in os.walk(directory, followlinks=False):
            for name in names:
                if suffixes and not name.endswith(suffixes):
                    continue
                path = os.path.join(base, name)
                try:
                    if os.path.getsize(path) > limit:
                        continue
                    with open(path, "rb") as handle:
                        if data in handle.read():
                            return True
                except OSError:
                    continue
    return False


def nginx_endpoint(directories=NGINX_DIRS):
    """The event location is in an enabled site, or in a snippet whose file name an enabled site mentions."""
    enabled = [d for d in directories if not d.endswith("/snippets")]
    if files_contain(enabled, ENDPOINT):
        return True
    for directory in (d for d in directories if d.endswith("/snippets")):
        try:
            names = sorted(os.listdir(directory))
        except OSError:
            continue
        for name in names:
            path = os.path.join(directory, name)
            if os.path.isfile(path) and _contains(path, ENDPOINT) and files_contain(enabled, name):
                return True
    return False


def _contains(path, needle):
    try:
        with open(path, "rb") as handle:
            return needle.encode() in handle.read(65536)
    except OSError:
        return False


def site_sends(site=SITE):
    if not os.path.isdir(site):
        return None
    return files_contain([site], ENDPOINT, suffixes=(".js", ".html"))


def read_rows(databases=DATABASES):
    """Aggregate rows from the first database that exists, opened read-only; None if none exists."""
    for path in databases:
        if not os.path.isfile(path):
            continue
        uri = "file:" + path + "?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=5)
        try:
            rows = conn.execute("SELECT day,kind,project,module,count FROM counts "
                                "ORDER BY day,kind,project,module LIMIT ?", (MAX_ROWS + 1,)).fetchall()
        finally:
            conn.close()
        clean = []
        for day, kind, project, module, count in rows:
            if (isinstance(day, str) and DAY.match(day) and kind in KINDS and isinstance(project, str)
                    and isinstance(module, str) and ID.match(project) and ID.match(module)
                    and isinstance(count, int) and count >= 0):
                clean.append([day, kind, project, module, count])
        return clean, len(rows) > MAX_ROWS
    return None, False


def report(databases=DATABASES, nginx=NGINX_DIRS, site=SITE, service=service_state, now=None):
    now = now or dt.datetime.now(dt.timezone.utc)
    result = {"version": VERSION, "today": now.astimezone(ZONE).date().isoformat(),
              "generatedAt": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
              "service": service(), "endpoint": nginx_endpoint(nginx), "siteSends": site_sends(site),
              "database": False, "truncated": False, "rows": []}
    try:
        rows, truncated = read_rows(databases)
    except sqlite3.Error:
        result["database"] = "unreadable"
        return result
    if rows is not None:
        result.update(database=True, rows=rows, truncated=truncated)
    return result


def install():
    import pwd
    import tempfile

    def stop(message):
        print("STOPPED:", message)
        sys.exit(1)

    def put(path, content, mode):
        try:
            with open(path) as handle:
                if handle.read() == content and (os.stat(path).st_mode & 0o777) == mode:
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
    try:
        pwd.getpwnam(DEPLOY_LOGIN)
    except KeyError:
        stop("there is no %s login on this server" % DEPLOY_LOGIN)
    with open(os.path.abspath(__file__)) as handle:
        source = handle.read()
    print("== Report command")
    put(COMMAND, source, 0o755)
    print("== Sudo rule for", DEPLOY_LOGIN)
    # The empty "" argument list forbids passing any arguments to the command.
    put(SUDOERS, '%s ALL=(root) NOPASSWD: %s ""\n' % (DEPLOY_LOGIN, COMMAND), 0o440)
    print("== Test report")
    test = subprocess.run([COMMAND], capture_output=True, text=True, cwd="/")
    try:
        value = json.loads(test.stdout)
    except ValueError:
        print(test.stderr)
        stop("the test report failed; the command and rule are installed but do not work yet")
    print("  collector service: %s" % value["service"])
    print("  Nginx event location: %s" % ("yes" if value["endpoint"] else "no"))
    print("  live release sends events: %s" % {True: "yes", False: "no", None: "no live release"}[value["siteSends"]])
    print("  database: %s, %d day/item rows" % (
        {True: "found", False: "not created yet", "unreadable": "unreadable"}[value["database"]], len(value["rows"])))
    print("Done. The Statistics tab in Babuni Admin can now read the counts.")


if __name__ == "__main__":
    if sys.argv[1:] == ["--install"]:
        install()
    elif len(sys.argv) == 1:
        print(json.dumps(report(), separators=(",", ":")))
    else:
        print("usage: babuni-statistics-report  (no arguments)", file=sys.stderr)
        sys.exit(2)
