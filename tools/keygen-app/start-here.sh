#!/bin/sh
# Cadora Key Generator - double-click launcher (Linux/macOS).
# If the app is not built yet, this points you to the GitHub one-click build.
cd "$(dirname "$0")"
if [ -x "src-tauri/target/release/webcad-keygen" ]; then
  exec "src-tauri/target/release/webcad-keygen"
fi
cat <<'EOF'

Cadora Key Generator is not built on this PC yet.

Easiest way (no terminal needed):
  1. Open https://github.com/parandhama9999-creator/WebCad-
  2. Actions tab -> "Build Key Generator (owner only)" -> Run workflow
  3. When it finishes, download your OS artifact (.deb / .rpm / .dmg)
     and install it by double-clicking.

After installing once, launch "Cadora Key Generator" from your app menu.
EOF
