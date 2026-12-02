#!/bin/bash
# =============================================================================
# Perch Terminal RTL — build / install / maintain
#
#   ./patch.sh              build the patched copy from the installed Perch and install it
#   ./patch.sh --check      exit 0 if the RTL app matches the installed Perch, 1 if stale
#   ./patch.sh --status     show source / RTL / patch versions and what is inside the RTL app
#   ./patch.sh --keep       build only (output stays in build/work, nothing installed)
#   ./patch.sh --no-verify  skip the headless payload test
#   ./patch.sh --quiet      only errors (used by the watcher)
#   ./patch.sh --uninstall  remove the RTL app (Perch's own data is untouched)
#
# The installed Perch is never modified: it is copied to a writable workdir,
# patched there, re-signed ad-hoc and only then moved to /Applications.
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SRC_APP="${SRC_APP:-/Applications/Perch Terminal.app}"
DEST_APP="${DEST_APP:-/Applications/Perch Terminal RTL.app}"
BUNDLE_ID="${BUNDLE_ID:-app.perchai.desktop.rtl}"
DEST_NAME="Perch Terminal RTL"

WORK="$ROOT/build/work"
STAGING="$ROOT/build/staging"
STATE="$ROOT/.patch-state.json"
PAYLOAD="$ROOT/payload/rtl-patch.js"
FONT="$ROOT/payload/fonts/Vazirmatn-Variable.ttf"
METADATA_FILE="dist-electron/rtl-patch.json"

MODE=build
KEEP=0
VERIFY=1
QUIET=0
FORCE=0

# ------------------------------------------------------------------ output ---
say()  { [ "$QUIET" = 1 ] || printf '\033[1;36m▸\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }
step() { [ "$QUIET" = 1 ] || printf '\033[0;90m   %s\033[0m\n' "$*"; }

notify() {
  local title="$1" msg="$2"
  /usr/bin/osascript -e "display notification \"$(printf '%s' "$msg" | sed 's/["\\]/ /g')\" with title \"$(printf '%s' "$title" | sed 's/["\\]/ /g')\"" >/dev/null 2>&1 || true
}

# -------------------------------------------------------------------- args ---
while [ $# -gt 0 ]; do
  case "$1" in
    --check)      MODE=check ;;
    --status)     MODE=status ;;
    --uninstall)  MODE=uninstall ;;
    --keep)       KEEP=1 ;;
    --no-verify)  VERIFY=0 ;;
    --quiet)      QUIET=1 ;;
    --force)      FORCE=1 ;;
    --src)        SRC_APP="$2"; shift ;;
    --dest)       DEST_APP="$2"; shift ;;
    -h|--help)    sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *)            die "unknown option: $1 (try --help)" ;;
  esac
  shift
done

# launchd starts with a minimal PATH: find node/python3 wherever they live
for dir in /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin" "$HOME/.pyenv/shims"; do
  [ -d "$dir" ] && case ":$PATH:" in *":$dir:"*) ;; *) PATH="$dir:$PATH" ;; esac
done
export PATH
command -v node >/dev/null || die "node is required (not found in PATH: $PATH)"
command -v python3 >/dev/null || die "python3 is required (not found in PATH)"

# ------------------------------------------------------------------ helpers ---
source_version() {
  [ -f "$SRC_APP/Contents/Info.plist" ] || return 1
  /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$SRC_APP/Contents/Info.plist" 2>/dev/null
}

app_version() {
  [ -f "$1/Contents/Info.plist" ] || return 1
  /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$1/Contents/Info.plist" 2>/dev/null
}

payload_version() {
  sed -n 's/.*var VERSION = "\([^"]*\)".*/\1/p' "$PAYLOAD" | head -1
}

rtl_metadata() {
  local asar="$1/Contents/Resources/app.asar"
  [ -f "$asar" ] || return 1
  node "$ROOT/scripts/extract-file.js" "$asar" "$METADATA_FILE" - 2>/dev/null || echo '{}'
}

json_get() { python3 -c "import json,sys;d=json.load(sys.stdin);print(d.get('$1',''))" 2>/dev/null || echo ""; }

state_get() { [ -f "$STATE" ] && json_get "$1" < "$STATE" || echo ""; }

# any process (browser or helper) of either copy — they share one profile
perch_running() {
  pgrep -f -- "$DEST_APP/Contents/MacOS/" >/dev/null 2>&1 && return 0
  pgrep -f -- "$SRC_APP/Contents/MacOS/" >/dev/null 2>&1 && return 0
  return 1
}

# --------------------------------------------------------------- read-only ---
case "$MODE" in
  status)
    SRC_V="$(source_version || echo "-")"
    PAY_V="$(payload_version || echo "-")"
    META="$( [ -d "$DEST_APP" ] && rtl_metadata "$DEST_APP" || echo '{}' )"
    RTL_SRC_V="$(printf '%s' "$META" | json_get sourceVersion)"
    RTL_PAY_V="$(printf '%s' "$META" | json_get patchVersion)"
    RTL_BUILT="$(printf '%s' "$META" | json_get builtAt)"
    RTL_APP_V="$(app_version "$DEST_APP" || echo "-")"
    printf 'installed Perch        : %s  (%s)\n' "$SRC_V" "$SRC_APP"
    printf 'RTL copy               : %s  (%s)\n' "$RTL_APP_V" "${RTL_SRC_V:-not built}"
    printf 'patch payload          : %s  (%s)\n' "$PAY_V" "$PAYLOAD"
    printf 'patch inside RTL app   : %s\n' "${RTL_PAY_V:-none}"
    printf 'built at               : %s\n' "${RTL_BUILT:-never}"
    if [ -n "$RTL_SRC_V" ] && [ "$RTL_SRC_V" = "$SRC_V" ] && [ "$RTL_PAY_V" = "$PAY_V" ]; then
      printf 'state                  : \033[1;32mup to date\033[0m\n'
    else
      printf 'state                  : \033[1;33mneeds a rebuild\033[0m\n'
    fi
    [ -n "$(state_get lastBuildAt)" ] && printf 'last local build       : %s\n' "$(state_get lastBuildAt)"
    exit 0
    ;;

  check)
    SRC_V="$(source_version || echo "-")"
    PAY_V="$(payload_version || echo "-")"
    [ -d "$DEST_APP" ] || { [ "$QUIET" = 1 ] || echo "RTL app is not installed"; exit 1; }
    META="$(rtl_metadata "$DEST_APP")"
    RTL_SRC_V="$(printf '%s' "$META" | json_get sourceVersion)"
    RTL_PAY_V="$(printf '%s' "$META" | json_get patchVersion)"
    if [ "$RTL_SRC_V" = "$SRC_V" ] && [ "$RTL_PAY_V" = "$PAY_V" ]; then
      [ "$QUIET" = 1 ] || echo "up to date: Perch $SRC_V, patch $PAY_V"
      exit 0
    fi
    [ "$QUIET" = 1 ] || echo "stale: RTL built from Perch ${RTL_SRC_V:-?} / patch ${RTL_PAY_V:-?} — installed Perch is $SRC_V, patch is $PAY_V"
    exit 1
    ;;

  uninstall)
    if [ -d "$DEST_APP" ]; then
      perch_running && die "Perch Terminal RTL is running — quit it first"
      rm -rf "$DEST_APP" || die "could not remove $DEST_APP"
      say "removed $DEST_APP"
    else
      say "$DEST_APP is not installed"
    fi
    rm -f "$STATE"
    say "done — Perch itself and its data are untouched"
    exit 0
    ;;
esac

# ------------------------------------------------------------------- build ---
[ -d "$SRC_APP" ] || die "$SRC_APP not found (use --src to point at another copy)"
ASAR="$SRC_APP/Contents/Resources/app.asar"
[ -f "$ASAR" ] || die "app.asar not found in $SRC_APP"

SRC_V="$(source_version)" || die "cannot read the version of $SRC_APP"
PAY_V="$(payload_version)" || die "cannot read the patch version from $PAYLOAD"
[ -f "$FONT" ] || die "font missing: $FONT"

say "Perch $SRC_V → $DEST_NAME (patch $PAY_V)"

if perch_running; then
  die "Perch Terminal is running — quit both copies first (they share one profile and one single-instance lock)"
fi

if [ "$FORCE" = 0 ] && [ "$KEEP" = 0 ] && [ -d "$DEST_APP" ]; then
  META="$(rtl_metadata "$DEST_APP")"
  if [ "$(printf '%s' "$META" | json_get sourceVersion)" = "$SRC_V" ] && \
     [ "$(printf '%s' "$META" | json_get patchVersion)" = "$PAY_V" ]; then
    say "already up to date (use --force to rebuild anyway)"
    exit 0
  fi
fi

rm -rf "$WORK" "$STAGING"
mkdir -p "$WORK" "$STAGING/dist-electron/rtl-assets"
BUILD_APP="$WORK/$DEST_NAME.app"

say "copying the app to a writable workdir"
step "$SRC_APP → $BUILD_APP"
ditto "$SRC_APP" "$BUILD_APP"
# ditto preserves extended attributes: a Perch installed from a downloaded DMG
# carries com.apple.quarantine, and macOS SIGKILLs the ad-hoc signed copy on
# launch ("Killed: 9", no runtime log). Strip it here, before signing, so the
# bundle never inherits a download flag from its source.
xattr -dr com.apple.quarantine "$BUILD_APP" 2>/dev/null || true

say "reading the archive layout"
BUILD_ASAR="$BUILD_APP/Contents/Resources/app.asar"

# discover the preload path from the real main.js (the vendor may rename it)
STAGING_TMP="$STAGING/dist-electron"
mkdir -p "$STAGING_TMP"
node "$ROOT/scripts/extract-file.js" "$BUILD_ASAR" dist-electron/main.js "$STAGING_TMP/main.js" >/dev/null
PRELOAD_REL="$(node -e '
const fs = require("fs");
const s = fs.readFileSync(process.argv[1], "utf8");
const m = s.match(/preload:\s*(?:\(0,\s*[\w$.]+\.join\)\s*\(|[\w$.]+\.join\()\s*__dirname\s*,\s*"([^"]+)"/) ||
          s.match(/preload:\s*"([^"]+)"/);
process.stdout.write(m ? m[1] : "dist-electron/preload.js");
' "$STAGING_TMP/main.js")"
case "$PRELOAD_REL" in
  /*) PRELOAD_REL="${PRELOAD_REL#/}" ;;
  dist-electron/*) : ;;
  *) PRELOAD_REL="dist-electron/$PRELOAD_REL" ;;
esac
say "preload entry: $PRELOAD_REL"

say "extracting the main-process files that need code changes"
node "$ROOT/scripts/extract-file.js" "$BUILD_ASAR" "$PRELOAD_REL" "$STAGING/$PRELOAD_REL" >/dev/null
step "$PRELOAD_REL"
step "dist-electron/main.js"

say "staging the payload and Vazirmatn"
cp "$PAYLOAD" "$STAGING/dist-electron/rtl-patch.js"
cp "$FONT" "$STAGING/dist-electron/rtl-assets/Vazirmatn-Variable.ttf"
PAYLOAD_SHA="$(shasum -a 256 "$PAYLOAD" | awk '{print $1}')"
cat > "$STAGING/$METADATA_FILE" <<META
{
  "patchVersion": "$PAY_V",
  "sourceVersion": "$SRC_V",
  "sourceBuild": "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$SRC_APP/Contents/Info.plist")",
  "builtAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "host": "$(scutil --get ComputerName 2>/dev/null || hostname)",
  "payloadSha256": "$PAYLOAD_SHA",
  "font": "Vazirmatn-Variable.ttf",
  "generator": "perch-rtl patch.sh"
}
META

say "patching app sources"
PATCH_JSON="$(node "$ROOT/build/patch-sources.js" --staging "$STAGING" --preload "$PRELOAD_REL" --main dist-electron/main.js --payload "$PAYLOAD" --font "$FONT")"
printf '%s' "$PATCH_JSON" | python3 -c '
import json, sys
r = json.load(sys.stdin)
print("   preload hook :", r.get("preloadStrategy"))
print("   auto-update  :", r.get("autoUpdate"))
for w in r.get("warnings", []):
    print("   warning      :", w)
for e in r.get("errors", []):
    print("   error        :", e)
sys.exit(1 if r.get("errors") else 0)
' || die "source patch failed — see the messages above (a new Perch release may have changed the code)"

say "rebuilding app.asar (byte-copy, no full extraction)"
node "$ROOT/scripts/repack-asar.js" --src "$BUILD_ASAR" --out "$WORK/app.new.asar" --staging "$STAGING" \
  | { [ "$QUIET" = 1 ] && grep -E "self-check|source entries" || cat; }
mv "$WORK/app.new.asar" "$BUILD_ASAR"

say "renaming the bundle"
PLIST="$BUILD_APP/Contents/Info.plist"
# CFBundleName must stay: Electron derives Contents/Frameworks/<name> Helper.app
# from it. Finder and the Dock show CFBundleDisplayName.
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName $DEST_NAME" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $BUNDLE_ID" "$PLIST"
/usr/libexec/PlistBuddy -c "Delete :ElectronAsarIntegrity" "$PLIST" 2>/dev/null || true

say "re-signing ad-hoc with the original entitlements"
ENT="$WORK/entitlements.plist"
codesign -d --entitlements :- "$SRC_APP" > "$ENT" 2>/dev/null || true
if [ -s "$ENT" ]; then
  for key in com.apple.application-identifier com.apple.developer.team-identifier keychain-access-groups; do
    /usr/libexec/PlistBuddy -c "Delete :$key" "$ENT" 2>/dev/null || true
  done
  codesign --force --sign - --entitlements "$ENT" "$BUILD_APP" >/dev/null 2>&1
else
  rm -f "$ENT"
  codesign --force --sign - "$BUILD_APP" >/dev/null 2>&1
fi
codesign --verify --strict "$BUILD_APP" || die "re-signing failed"

if [ "$VERIFY" = 1 ]; then
  say "running the payload test suite (headless Chrome)"
  if "$ROOT/tests/run-mock-test.sh" --quiet; then
    step "payload tests passed"
  else
    die "payload tests failed — nothing was installed"
  fi
fi

if [ "$KEEP" = 1 ]; then
  say "built, not installed: $BUILD_APP"
  node "$ROOT/build/verify-build.js" --app "$BUILD_APP" --expect-version "$SRC_V" --payload "$PAYLOAD" | tail -3
  exit 0
fi

say "installing $DEST_APP"
if [ -d "$DEST_APP" ]; then
  rm -rf "$DEST_APP" || die "cannot remove the previous $DEST_APP (macOS App Management: delete it in Finder, then re-run)"
fi
mv "$BUILD_APP" "$DEST_APP"
xattr -dr com.apple.quarantine "$DEST_APP" 2>/dev/null || true
if xattr -p com.apple.quarantine "$DEST_APP" >/dev/null 2>&1; then
  die "$DEST_APP is still quarantined and macOS will kill it on launch — run: xattr -dr com.apple.quarantine \"$DEST_APP\" and re-run ./patch.sh"
fi

say "verifying the installed bundle"
if ! node "$ROOT/build/verify-build.js" --app "$DEST_APP" --expect-version "$SRC_V" --payload "$PAYLOAD" | { [ "$QUIET" = 1 ] && tail -1 || cat; }; then
  die "the installed bundle did not verify"
fi

cat > "$STATE" <<STATE
{
  "sourceVersion": "$SRC_V",
  "patchVersion": "$PAY_V",
  "lastBuildAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "destApp": "$DEST_APP",
  "sourceApp": "$SRC_APP"
}
STATE
rm -rf "$WORK" "$STAGING"

[ "$QUIET" = 1 ] || {
  echo
  printf '\033[1;32m✓ %s %s is ready\033[0m\n' "$DEST_NAME" "$SRC_V"
  echo "  app       : $DEST_APP"
  echo "  profile   : shared with Perch (one copy at a time)"
  echo "  updates   : disabled in the RTL copy — re-run ./patch.sh after updating Perch"
}
