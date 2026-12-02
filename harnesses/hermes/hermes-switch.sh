#!/bin/bash
# hermes-switch -- run exactly ONE Hermes variant at a time.
#
# Usage: hermes-switch [main|rtl|status|stop]
#   main    quit RTL (if running), open the upstream Hermes
#   rtl     quit main (if running), open Hermes-RTL
#   status  show which variant is running
#   stop    quit both
#
# Upstream "Hermes" (v0.23+) has no "Desktop" in its name: the app the installer
# ships is /Applications/Hermes.app (a small launcher that starts the checkout's
# own build) and the working build lives in the checkout's release folder.
# Both variants share the same userData folder (CFBundleName stays "Hermes") and
# Electron's single-instance lock, so only one of them can run at a time anyway;
# direct double-clicking of both .apps bypasses the friendly switch below.
set -u

MAIN_APP="/Applications/Hermes.app"
# The launcher above starts whatever the checkout last built; prefer opening
# that build directly when it exists, so `main` works even without the launcher.
MAIN_BUILD="${HERMES_AGENT:-$HOME/.hermes/hermes-agent}/apps/desktop/release/mac-arm64/Hermes.app"
RTL_APP="/Applications/Hermes-RTL.app"

MAIN_PAT="hermes-agent/apps/desktop/release/mac-arm64/Hermes.app/Contents/MacOS/Hermes"
LAUNCHER_PAT="/Applications/Hermes.app/Contents/MacOS/Hermes"
RTL_PAT="/Applications/Hermes-RTL.app/Contents/MacOS/Hermes"

is_running() { pgrep -f "$1" >/dev/null 2>&1; }
main_running() { is_running "$MAIN_PAT" || is_running "$LAUNCHER_PAT"; }

quit_app() { # $1 = .app path, $2 = pkill pattern
  local app="$1" pat="$2"
  if ! is_running "$pat"; then echo "not running: $(basename "$app" .app)"; return 0; fi
  echo "quitting $(basename "$app" .app)..."
  osascript -e "tell application \"$app\" to quit" 2>/dev/null
  for _ in $(seq 1 10); do
    is_running "$pat" || { echo "quit OK"; return 0; }
    sleep 1
  done
  echo "force-killing..."
  pkill -f "$pat" 2>/dev/null
  sleep 2
  is_running "$pat" && { echo "FAILED to stop $(basename "$app" .app)" >&2; return 1; }
  echo "stopped"
}

open_main() {
  if [ -d "$MAIN_BUILD" ]; then
    echo "opening Hermes ($MAIN_BUILD)..."
    open "$MAIN_BUILD"
  elif [ -d "$MAIN_APP" ]; then
    echo "opening Hermes launcher ($MAIN_APP)..."
    open "$MAIN_APP"
  else
    echo "not installed: neither $MAIN_BUILD nor $MAIN_APP exists" >&2
    return 1
  fi
}

case "${1:-status}" in
  main)
    quit_app "$RTL_APP" "$RTL_PAT" || exit 1
    open_main || exit 1
    ;;
  rtl)
    quit_app "$MAIN_BUILD" "$MAIN_PAT"
    quit_app "$MAIN_APP" "$LAUNCHER_PAT"
    [ -d "$RTL_APP" ] || { echo "not installed: $RTL_APP (run build-rtl.sh)" >&2; exit 1; }
    echo "opening Hermes-RTL..."
    open "$RTL_APP"
    ;;
  stop)
    quit_app "$RTL_APP" "$RTL_PAT"
    quit_app "$MAIN_BUILD" "$MAIN_PAT"
    quit_app "$MAIN_APP" "$LAUNCHER_PAT"
    ;;
  status)
    main_running && echo "MAIN : running" || echo "MAIN : stopped"
    is_running "$RTL_PAT" && echo "RTL  : running" || echo "RTL  : stopped"
    ;;
  *)
    echo "usage: $0 [main|rtl|status|stop]" >&2; exit 64 ;;
esac
