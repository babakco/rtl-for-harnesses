#!/bin/bash
# =============================================================================
# watch — keeps /Applications/Perch Terminal RTL.app in sync with the installed
# Perch Terminal.  Started by the LaunchAgent com.perchai.rtl-watch (every
# 10 minutes) or run by hand.
#
# Behaviour
#   - RTL copy already matches the installed Perch  → nothing happens
#   - Perch (either copy) is running               → waits for the next tick
#   - otherwise                                    → rebuild + notification
#   - a failed build for version X is remembered, so it does not retry in a loop;
#     it retries when a different version appears or when it is run with --force
# =============================================================================
set -uo pipefail

# launchd gives a minimal PATH; node/python3 live outside it
for dir in /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin" "$HOME/.pyenv/shims"; do
  [ -d "$dir" ] && case ":$PATH:" in *":$dir:"*) ;; *) PATH="$dir:$PATH" ;; esac
done
export PATH

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG="$HOME/Library/Logs/perch-rtl-patch.log"
STAMP="$ROOT/.watcher-last-tick"
GUARD="$ROOT/.watcher-state.json"
SRC_APP="${SRC_APP:-/Applications/Perch Terminal.app}"
DEST_APP="${DEST_APP:-/Applications/Perch Terminal RTL.app}"
FORCE=0
[ "${1:-}" = "--force" ] && FORCE=1

mkdir -p "$(dirname "$LOG")"
log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >>"$LOG"; }
# keep the log bounded: one heartbeat per tick would otherwise grow forever
trim_log() { [ -f "$LOG" ] && tail -400 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"; }

notify() {
  /usr/bin/osascript -e "display notification \"$(printf '%s' "$2" | sed 's/["\\]/ /g')\" with title \"$(printf '%s' "$1" | sed 's/["\\]/ /g')\"" >/dev/null 2>&1 || true
}

source_version() {
  /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$SRC_APP/Contents/Info.plist" 2>/dev/null
}

failed_version() {
  [ -f "$GUARD" ] || return 0
  python3 -c 'import json,sys;print(json.load(open(sys.argv[1])).get("failedVersion",""))' "$GUARD" 2>/dev/null
}

remember_failure() {
  printf '{"failedVersion": "%s", "at": "%s"}\n' "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$GUARD"
}

clear_failure() { rm -f "$GUARD"; }

# two triggers can fire within seconds of each other (/Applications changed and
# the 10-minute timer); one tick per 20 s is plenty
if [ "$FORCE" = 0 ] && [ -f "$STAMP" ]; then
  last=$(/usr/bin/stat -f %m "$STAMP" 2>/dev/null || echo 0)
  now=$(/bin/date +%s)
  if [ $((now - last)) -lt 20 ]; then exit 0; fi
fi
/bin/date +%s >"$STAMP"

# ---------------------------------------------------------------- fast path --
CHECK_OUT="$("$ROOT/patch.sh" --check 2>&1)"; CHECK_RC=$?
if [ "$CHECK_RC" = 0 ]; then
  log "tick: up to date — $CHECK_OUT"
  trim_log
  [ "$FORCE" = 1 ] && log "force: rebuilding although --check passes"
  [ "$FORCE" = 1 ] || exit 0
fi
log "tick: stale — $CHECK_OUT"

SRC_V="$(source_version)" || { log "cannot read the installed Perch version — is it installed?"; exit 0; }

if [ "$FORCE" = 0 ] && [ "$(failed_version)" = "$SRC_V" ]; then
  log "skip: a build for Perch $SRC_V already failed (use: watcher.sh run --force)"
  trim_log
  exit 0
fi

# never touch the app while either copy runs: they share one profile
if pgrep -f -- "$SRC_APP/Contents/MacOS/" >/dev/null 2>&1 || pgrep -f -- "$DEST_APP/Contents/MacOS/" >/dev/null 2>&1; then
  log "skip: Perch is running (will retry on the next tick)"
  trim_log
  exit 0
fi

log "building RTL for Perch $SRC_V"
if "$ROOT/patch.sh" --quiet >>"$LOG" 2>&1; then
  clear_failure
  log "built and installed Perch Terminal RTL $SRC_V"
  trim_log
  notify "Perch RTL آماده است" "نسخه $SRC_V ساخته و نصب شد"
  exit 0
fi

log "FAILED to build RTL for Perch $SRC_V (see the lines above)"
trim_log
remember_failure "$SRC_V"
notify "ساخت پچ Perch RTL ناموفق بود" "نسخه $SRC_V — جزئیات در ~/Library/Logs/perch-rtl-patch.log"
exit 1
