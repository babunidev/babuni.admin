#!/usr/bin/env bash
# Installs Babuni Admin as a desktop program for the current user: the
# `babuni-admin` launcher in ~/.local/bin, a menu entry and the app icon.
# Nothing outside the home directory is touched. Run it again after moving
# the checkout. The program itself is desktop/main.mjs (Electron).
set -euo pipefail

PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="${HOME}/.local/bin"
APPS="${XDG_DATA_HOME:-${HOME}/.local/share}/applications"
ICONS="${XDG_DATA_HOME:-${HOME}/.local/share}/icons/hicolor/512x512/apps"

mkdir -p "$BIN" "$APPS" "$ICONS"
cp "${PROJECT}/desktop/icon.png" "${ICONS}/babuni-admin.png"

if [[ -f "${BIN}/babuni-admin" ]] && ! grep -q 'Babuni Admin desktop app' "${BIN}/babuni-admin"; then
  cp "${BIN}/babuni-admin" "${BIN}/babuni-admin.browser-launcher.bak"
fi

cat > "${BIN}/babuni-admin" <<EOF
#!/usr/bin/env bash
# Babuni Admin desktop app launcher (installed by scripts/install-desktop-app.sh).
set -euo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:\${PATH:-}"
cd "${PROJECT}"
if [[ ! -x node_modules/.bin/electron ]]; then
  command -v kdialog >/dev/null && kdialog --passivepopup "Installing Babuni Admin dependencies…" 10 &
  npm install >>"\${XDG_STATE_HOME:-\$HOME/.local/state}/babuni-admin/desktop.log" 2>&1
fi
exec node_modules/.bin/electron . "\$@"
EOF
chmod 755 "${BIN}/babuni-admin"

cat > "${APPS}/babuni-admin.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Babuni Admin
Comment=Local administration app for Babuni projects
Exec=${BIN}/babuni-admin
Icon=babuni-admin
Terminal=false
Categories=Development;
StartupNotify=true
StartupWMClass=babuni-admin
Path=${PROJECT}
EOF

command -v update-desktop-database >/dev/null && update-desktop-database "$APPS" >/dev/null 2>&1 || true
command -v kbuildsycoca6 >/dev/null && kbuildsycoca6 >/dev/null 2>&1 || true
echo "Installed: ${BIN}/babuni-admin and ${APPS}/babuni-admin.desktop"
