#!/bin/bash
# Installs (or removes) the LaunchAgent that keeps Perch Terminal RTL in sync
# with the installed Perch Terminal.
#
#   ./scripts/watcher.sh install     # every 10 minutes + at login
#   ./scripts/watcher.sh uninstall
#   ./scripts/watcher.sh status
#   ./scripts/watcher.sh run         # one tick right now
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.perchai.rtl-watch"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/perch-rtl-patch.log"
UID_NUM="$(id -u)"

say() { printf '\033[1;36m▸\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }

install_agent() {
  chmod +x "$ROOT/scripts/watch.sh" "$ROOT/patch.sh"
  mkdir -p "$HOME/Library/LaunchAgents"
  cat > "$PLIST" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>$LABEL</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>$ROOT/scripts/watch.sh</string>
    </array>
    <key>StartInterval</key>
    <integer>600</integer>
    <key>WatchPaths</key>
    <array>
        <string>/Applications</string>
    </array>
    <key>ThrottleInterval</key>
    <integer>30</integer>
    <key>RunAtLoad</key>
    <true/>
    <key>ProcessType</key>
    <string>Background</string>
    <key>LowPriorityIO</key>
    <true/>
    <key>StandardOutPath</key>
    <string>$HOME/Library/Logs/perch-rtl-watch.out</string>
    <key>StandardErrorPath</key>
    <string>$HOME/Library/Logs/perch-rtl-watch.out</string>
</dict>
</plist>
PLISTEOF
  /usr/bin/plutil -lint "$PLIST" >/dev/null || die "generated plist is invalid"
  launchctl bootout "gui/$UID_NUM/$LABEL" >/dev/null 2>&1 || true
  launchctl bootstrap "gui/$UID_NUM" "$PLIST" || die "launchctl bootstrap failed"
  say "watcher installed: $PLIST (every 10 minutes, log: $LOG)"
}

uninstall_agent() {
  launchctl bootout "gui/$UID_NUM/$LABEL" >/dev/null 2>&1 || true
  rm -f "$PLIST"
  say "watcher removed"
}

case "${1:-install}" in
  install)   install_agent ;;
  uninstall) uninstall_agent ;;
  status)
    if launchctl print "gui/$UID_NUM/$LABEL" >/dev/null 2>&1; then
      printf 'watcher: \033[1;32mloaded\033[0m (%s)\n' "$LABEL"
      launchctl print "gui/$UID_NUM/$LABEL" | grep -E "state|last exit|runs =" | sed 's/^/  /'
    else
      printf 'watcher: not loaded\n'
    fi
    printf 'log    : %s\n' "$LOG"
    [ -f "$LOG" ] && tail -5 "$LOG" || echo "  (log is empty — every tick so far found nothing to do)"
    ;;
  run)
    "$ROOT/scripts/watch.sh" "${2:-}"
    ;;
  *) die "usage: watcher.sh [install|uninstall|status|run]" ;;
esac
