#!/bin/bash
#
# patch-autoclaw-rtl.sh — build "AutoClaw-RTL.app" from the installed
# "AutoClaw2.app" with Persian (RTL) text direction and the Vazirmatn font.
#
# What the patch changes
# ----------------------
#   1. A paragraph renders RTL when it contains at least one Persian/Arabic
#      character — even when it starts with English words, digits or
#      punctuation. This applies to:
#         • the composer (the box you type into)
#         • the answer / message surface
#         • the file preview pane, including markdown (.md) files
#   2. The composer and the answer surface use the Vazirmatn font.
#   3. Code blocks, the source viewer, math and terminals stay LTR and keep
#      their monospace face.
#
# Re-run this after every update of the original app. It always rebuilds from
# the pristine original, so it is idempotent and safe to run repeatedly.
#
#   ./patch-autoclaw-rtl.sh                # patch and install to /Applications
#   ./patch-autoclaw-rtl.sh --no-install   # build into ./build only
#   ./patch-autoclaw-rtl.sh --check        # report the state of the installed copy
#   ./patch-autoclaw-rtl.sh --uninstall    # remove the RTL copy
#
set -euo pipefail

SRC_NAME="AutoClaw2"
DST_NAME="AutoClaw-RTL"
SRC_APP="/Applications/${SRC_NAME}.app"
DST_APP="/Applications/${DST_NAME}.app"
BUNDLE_ID="com.zhipuai.autoclaw.rtl"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD="$HERE/build"
STAGE="$BUILD/stage"
PAYLOAD="$HERE/payload"

DO_INSTALL=1
MODE="patch"
for arg in "$@"; do
  case "$arg" in
    --no-install) DO_INSTALL=0 ;;
    --check)      MODE="check" ;;
    --uninstall)  MODE="uninstall" ;;
    -h|--help)    sed -n '2,26p' "$0"; exit 0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

say()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[!]\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m[x]\033[0m %s\n' "$*" >&2; exit 1; }

# ── check / uninstall ────────────────────────────────────────────────────
if [ "$MODE" = "check" ]; then
  [ -d "$DST_APP" ] || die "not installed: $DST_APP"
  R="$DST_APP/Contents/Resources/app/dist/renderer"
  ok=1
  for f in assets/autoclaw-rtl.js assets/autoclaw-rtl.css assets/fonts/vazirmatn-var.woff2; do
    if [ -f "$R/$f" ]; then say "present: $f"; else warn "MISSING: $f"; ok=0; fi
  done
  if grep -q "autoclaw-rtl.js" "$R/zwork.html"; then say "zwork.html injects the payload"; else warn "zwork.html is NOT patched"; ok=0; fi
  V="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$DST_APP/Contents/Info.plist" 2>/dev/null || echo unknown)"
  S="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$SRC_APP/Contents/Info.plist" 2>/dev/null || echo unknown)"
  say "installed version: $V   (original: $S)"
  [ "$V" = "$S" ] || warn "the original app has a different version — re-run the patch"
  codesign --verify --deep --strict "$DST_APP" >/dev/null 2>&1 && say "signature verifies" || warn "signature does NOT verify"
  [ "$ok" -eq 1 ] && say "the RTL copy is patched" || die "the RTL copy is incomplete"
  exit 0
fi

if [ "$MODE" = "uninstall" ]; then
  pkill -f "$DST_APP/Contents/MacOS" 2>/dev/null || true
  rm -rf "$DST_APP"
  say "removed $DST_APP"
  exit 0
fi

# ── 0. sanity ────────────────────────────────────────────────────────────
command -v codesign >/dev/null || die "codesign is required (macOS)"
[ -d "$SRC_APP" ] || die "source app not found: $SRC_APP"
[ -f "$PAYLOAD/autoclaw-rtl.js" ] || die "missing payload/autoclaw-rtl.js"
[ -f "$PAYLOAD/autoclaw-rtl.css" ] || die "missing payload/autoclaw-rtl.css"
[ -f "$PAYLOAD/fonts/vazirmatn-var.woff2" ] || die "missing payload/fonts/vazirmatn-var.woff2"

SRC_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$SRC_APP/Contents/Info.plist" 2>/dev/null || echo unknown)"
# The helpers are named after CFBundleName ("AutoClaw"), not after the .app
# folder ("AutoClaw2"), so derive the prefix from the plist.
SRC_BUNDLE_NAME="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleName' "$SRC_APP/Contents/Info.plist" 2>/dev/null || echo "$SRC_NAME")"
say "source app     : $SRC_APP"
say "source version : $SRC_VERSION"
say "bundle name    : $SRC_BUNDLE_NAME"

# ── 1. clean stage ───────────────────────────────────────────────────────
rm -rf "$STAGE"
mkdir -p "$STAGE"

# ── 2. copy the bundle ───────────────────────────────────────────────────
say "copying bundle (~760 MB, one time per run)"
ditto "$SRC_APP" "$STAGE/$DST_NAME.app"

APP="$STAGE/$DST_NAME.app"
RES="$APP/Contents/Resources"
RENDERER="$RES/app/dist/renderer"

[ -f "$RENDERER/zwork.html" ] || die "unexpected layout: $RENDERER/zwork.html not found"

# ── 3. inject the RTL payload into the renderer ──────────────────────────
say "injecting RTL payload into the renderer"
mkdir -p "$RENDERER/assets/fonts"
cp "$PAYLOAD/autoclaw-rtl.js"   "$RENDERER/assets/autoclaw-rtl.js"
cp "$PAYLOAD/autoclaw-rtl.css"  "$RENDERER/assets/autoclaw-rtl.css"
cp "$PAYLOAD/fonts/vazirmatn-var.woff2" "$RENDERER/assets/fonts/vazirmatn-var.woff2"

# The stylesheet has to win the cascade, so it goes after the app's own links;
# the script is deferred so the app's module graph boots first.
python3 - "$RENDERER/zwork.html" <<'PY'
import sys

path = sys.argv[1]
html = open(path, encoding="utf-8").read()

if "autoclaw-rtl.js" in html:
    print("    already injected, skipping")
    sys.exit(0)

if "</head>" not in html:
    raise SystemExit("cannot inject: </head> not found in zwork.html")

import re

def inject(match):
    indent = match.group(1)[1:]  # drop the leading newline, keep the indent
    lines = [
        indent + "<!-- AutoClaw RTL patch -->",
        indent + '<link rel="stylesheet" href="./assets/autoclaw-rtl.css">',
        indent + '<script src="./assets/autoclaw-rtl.js" defer></script>',
    ]
    return "\n" + "\n".join(lines) + "\n" + indent + "</head>"

html = re.sub(r"(\n[ \t]*)</head>", inject, html, count=1)
open(path, "w", encoding="utf-8").write(html)
print("    zwork.html patched")
PY

# ── 4. Info.plist ────────────────────────────────────────────────────────
PLIST="$APP/Contents/Info.plist"
say "rewriting Info.plist (bundle id $BUNDLE_ID)"
set_plist() { /usr/libexec/PlistBuddy -c "$1" "$PLIST" 2>/dev/null || true; }

set_plist "Set :CFBundleIdentifier $BUNDLE_ID"
set_plist "Set :CFBundleName $DST_NAME"
set_plist "Set :CFBundleDisplayName $DST_NAME"
# The `zwork://` URL scheme is deliberately kept: it carries the OAuth return
# callback, and the RTL copy shares the original's profile directory, so a
# re-login has to be able to come back into either app.
set_plist "Set :CFBundleURLTypes:0:CFBundleURLName $DST_NAME"

# ── 5. rename the Electron helper bundles ────────────────────────────────
# Electron locates its helpers as "<outer bundle name> Helper*.app" inside
# Contents/Frameworks. Renaming only the outer bundle therefore breaks the
# lookup and the process dies with "Unable to find helper app". The helper
# executables and their CFBundleExecutable have to move with the directory.
FW="$APP/Contents/Frameworks"
if [ -d "$FW" ]; then
  say "renaming Electron helper bundles to match the new bundle name"
  OLD_BASE="${SRC_BUNDLE_NAME} Helper"
  NEW_BASE="${DST_NAME} Helper"
  renamed=0
  for helper in "$FW/$OLD_BASE.app" "$FW/$OLD_BASE (GPU).app" "$FW/$OLD_BASE (Plugin).app" "$FW/$OLD_BASE (Renderer).app"; do
    [ -d "$helper" ] || continue
    suffix="$(basename "$helper" .app)"
    suffix="${suffix#"$OLD_BASE"}"
    target="$FW/${NEW_BASE}${suffix}.app"
    mv "$helper" "$target"
    old_exe="$target/Contents/MacOS/${OLD_BASE}${suffix}"
    new_exe="$target/Contents/MacOS/${NEW_BASE}${suffix}"
    if [ -f "$old_exe" ]; then
      mv "$old_exe" "$new_exe"
    else
      warn "helper executable not found: $old_exe"
    fi
    hp="$target/Contents/Info.plist"
    if [ -f "$hp" ]; then
      /usr/libexec/PlistBuddy -c "Set :CFBundleExecutable ${NEW_BASE}${suffix}" "$hp" 2>/dev/null || true
      /usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName ${NEW_BASE}${suffix}" "$hp" 2>/dev/null || true
      case "${suffix}" in
        "")       /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $BUNDLE_ID.helper" "$hp" 2>/dev/null || true ;;
        " (GPU)") /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $BUNDLE_ID.helper.GPU" "$hp" 2>/dev/null || true ;;
        *)        /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $BUNDLE_ID.helper.${suffix//[^A-Za-z0-9]/}" "$hp" 2>/dev/null || true ;;
      esac
    fi
    renamed=$((renamed + 1))
  done
  say "renamed $renamed helper bundle(s)"
else
  warn "no Frameworks directory — is this still an Electron app?"
fi

# ── 6. marker ────────────────────────────────────────────────────────────
cat > "$RES/autoclaw-rtl.json" <<EOF
{
  "patch": "autoclaw-rtl",
  "sourceApp": "$SRC_NAME",
  "sourceVersion": "$SRC_VERSION",
  "builtAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF

# ── 7. re-sign ───────────────────────────────────────────────────────────
say "re-signing ad-hoc (with the original JIT entitlements)"
rm -rf "$APP/Contents/_CodeSignature"

ENTITLEMENTS="$BUILD/entitlements.plist"
mkdir -p "$BUILD"
if ! codesign -d --entitlements - --xml "$SRC_APP" >"$ENTITLEMENTS" 2>/dev/null || [ ! -s "$ENTITLEMENTS" ]; then
  cat >"$ENTITLEMENTS" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.security.cs.allow-jit</key><true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
  <key>com.apple.security.cs.disable-library-validation</key><true/>
</dict></plist>
PLIST
  warn "could not read the original entitlements; using Electron defaults"
fi

codesign --force --deep --sign - \
  --entitlements "$ENTITLEMENTS" \
  --options runtime \
  "$APP" 2>&1 | sed 's/^/    /'

codesign --verify --deep --strict "$APP" 2>&1 | sed 's/^/    /' || warn "codesign --verify reported problems"

xattr -cr "$APP"

# ── 8. install ───────────────────────────────────────────────────────────
if [ "$DO_INSTALL" -eq 1 ]; then
  say "installing to $DST_APP"
  if [ -e "$DST_APP" ]; then
    pkill -f "$DST_APP/Contents/MacOS" 2>/dev/null || true
    sleep 1
    rm -rf "$DST_APP"
  fi
  ditto "$APP" "$DST_APP"
  rm -rf "$STAGE"
  say "done: $DST_APP"
  cat <<EOF

    Launch it with:   open -a "$DST_NAME"
    The original app is untouched and still installed as "$SRC_NAME".

    Notes
    -----
    • The RTL copy is a separate bundle id ($BUNDLE_ID) so the two apps can
      sit side by side.
    • It shares the original's profile directory, so you stay logged in and
      the two apps cannot run at the same time (single-instance lock).
    • If AutoClaw updates itself, re-run this script to re-apply the patch.
      \`./patch-autoclaw-rtl.sh --check\` tells you whether it is still applied.
EOF
else
  say "built at $APP (not installed)"
fi
