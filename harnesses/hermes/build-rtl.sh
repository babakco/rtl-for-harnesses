#!/bin/bash
# build-rtl.sh -- build the RTL variant of Hermes from a clean upstream checkout.
#
# Usage: build-rtl.sh [--repo DIR] [--ref REF] [--keep-tree] [--skip-install]
#   --repo DIR   upstream mirror (default: $HOME/hermes-app)
#   --ref REF    upstream ref to build from (default: the commit the installed
#                main app runs on, i.e. $HERMES_AGENT HEAD; fallback origin/main)
#   --keep-tree  leave the RTL changes uncommitted in the working tree
#   --skip-install  build only, do not install to /Applications
#
# Flow:
#   1. fetch + reset the mirror to REF
#   2. pnpm install (pinned pnpm from pm/lock.json) when node_modules is missing
#   3. apply-rtl.sh, then commit the patch on the local `rtl-build` branch
#      (a clean tree keeps the install stamp's commit authoritative)
#   4. pnpm run pack (vite renderer + electron main + electron-builder --dir)
#   5. rename the outer bundle to "Hermes RTL", retag, sign, install, verify
#
# The v0.23 layout drops npm workspaces for pnpm, and the product is plain
# "Hermes" (no "Desktop"). Identity is retagged post-build: upstream's
# prepared-packaging rejects -c.appId, and its own commit builds change the id
# on every rebuild.
set -u

REPO=$HOME/hermes-app
REF=""
KEEP_TREE=0
SKIP_INSTALL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --repo) REPO="$2"; shift 2 ;;
    --ref) REF="$2"; shift 2 ;;
    --keep-tree) KEEP_TREE=1; shift ;;
    --skip-install) SKIP_INSTALL=1; shift ;;
    *) echo "unknown arg: $1" >&2; exit 64 ;;
  esac
done

PATCH_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HERMES_AGENT="${HERMES_AGENT:-$HOME/.hermes/hermes-agent}"
HERMES_VENV_BIN="$HERMES_AGENT/venv/bin"
# Stable RTL identity (see retag-rtl.sh).
APP_ID="${APP_ID:-com.nousresearch.hermes.rtl}"
DESKTOP="$REPO/apps/desktop"
APP_NAME="Hermes-RTL"
DEST="/Applications/$APP_NAME.app"

[ -d "$REPO/.git" ] || { echo "ERROR: mirror not found: $REPO" >&2; exit 1; }

# ---- pinned pnpm (pm/lock.json is the source of truth) ---------------------
PINNED_PNPM="$(python3 -c "import json;print(json.load(open('$HERMES_AGENT/pm/lock.json'))['packages']['pnpm']['version'])" 2>/dev/null)"
resolve_pnpm() {
  if [ -n "${PNPM:-}" ]; then printf '%s\n' "$PNPM"; return; fi
  local have=""
  have="$(pnpm -v 2>/dev/null)"
  if [ -n "$PINNED_PNPM" ] && [ "$have" = "$PINNED_PNPM" ]; then command -v pnpm; return; fi
  local local_bin="$HOME/.local/share/hermes-rtl/pnpm-$PINNED_PNPM/node_modules/.bin/pnpm"
  if [ -x "$local_bin" ]; then printf '%s\n' "$local_bin"; return; fi
  if [ -n "$PINNED_PNPM" ]; then
    local dir="$HOME/.local/share/hermes-rtl/pnpm-$PINNED_PNPM"
    echo "    installing pnpm $PINNED_PNPM into $dir" >&2
    mkdir -p "$dir"
    npm i --prefix "$dir" "pnpm@$PINNED_PNPM" --no-audit --no-fund --cache "${TMPDIR:-/tmp}/hermes-rtl-npm-cache" >/dev/null 2>&1 || true
    if [ -x "$local_bin" ]; then printf '%s\n' "$local_bin"; return; fi
  fi
  command -v pnpm
}

echo "==> [1/6] sync mirror to ref"
git -C "$REPO" remote get-url origin >/dev/null 2>&1 && git -C "$REPO" fetch --quiet origin || true
if [ -z "$REF" ]; then
  REF="$(git -C "$HERMES_AGENT" rev-parse HEAD 2>/dev/null || true)"
  [ -n "$REF" ] || REF=origin/main
fi
if ! git -C "$REPO" cat-file -e "$REF^{commit}" 2>/dev/null; then
  echo "ERROR: ref not present in mirror: $REF" >&2
  exit 1
fi
# Drop anything a previous interrupted run left behind, then pin the ref.
git -C "$REPO" checkout -q --force -B rtl-build "$REF" || exit 1
git -C "$REPO" reset -q --hard "$REF" || exit 1
git -C "$REPO" clean -qfd -- apps/desktop/src || exit 1
echo "    HEAD: $(git -C "$REPO" log --oneline -1)"

echo "==> [2/6] node deps (pnpm)"
PNPM_BIN="$(resolve_pnpm)"
[ -n "$PNPM_BIN" ] || { echo "ERROR: pnpm not found" >&2; exit 1; }
echo "    pnpm: $PNPM_BIN ($("$PNPM_BIN" -v))"
if [ ! -d "$DESKTOP/node_modules/@assistant-ui" ] || [ ! -d "$REPO/node_modules/.pnpm" ]; then
  (cd "$REPO" && "$PNPM_BIN" install --frozen-lockfile) || exit 1
else
  echo "    already installed"
fi
# pnpm blocks dependency build scripts by default, so Electron's own installer
# never ran and electron-builder refuses to package ("lazy installs are
# disabled"). Unpack the lock-pinned Electron explicitly.
if [ ! -f "$DESKTOP/node_modules/electron/dist/version" ]; then
  (cd "$REPO" && node scripts/build/electron-runtime.mjs --source "$REPO") || exit 1
else
  echo "    electron runtime: $("$DESKTOP/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" --version 2>/dev/null || echo prepared)"
fi

echo "==> [3/6] apply RTL patch"
"$PATCH_DIR/apply-rtl.sh" "$DESKTOP/src" || exit 1

if [ "$KEEP_TREE" -eq 0 ]; then
  git -C "$REPO" add -A -- apps/desktop/src
  if ! git -C "$REPO" diff --cached --quiet; then
    # --no-verify: the upstream pre-commit hook boots the whole `just`/pm
    # toolchain to lint staged files; the patch is lint-clean on its own and the
    # build must not depend on that bootstrap succeeding.
    git -C "$REPO" -c user.name="Hermes RTL kit" -c user.email="hermes-rtl@localhost" \
      commit -q --no-verify \
      -m "hermes-rtl: Persian RTL + Vazirmatn patch on $(git -C "$REPO" rev-parse --short "$REF")" || exit 1
  fi
  echo "    committed on rtl-build: $(git -C "$REPO" log --oneline -1)"
else
  echo "    working tree kept (--keep-tree): build stamp will read dirty"
fi

echo "==> [4/6] build + package"
(cd "$DESKTOP" && "$PNPM_BIN" run pack) || exit 1

echo "==> [5/6] identity: $APP_ID (retagged post-build; stable across rebuilds)"
STAGED="$(find "$DESKTOP/release" -maxdepth 2 -name '*.app' -type d | head -1)"
[ -n "$STAGED" ] || { echo "ERROR: no .app produced under release/" >&2; exit 1; }
STEM="$(basename "$STAGED" .app)"
[ -x "$STAGED/Contents/MacOS/$STEM" ] || { echo "ERROR: main binary != bundle name ($STEM) -- aborting" >&2; exit 1; }
[ -d "$STAGED/Contents/Frameworks/$STEM Helper.app" ] || { echo "ERROR: helper name mismatch -- aborting" >&2; exit 1; }
BUILT="$DESKTOP/release/mac-arm64/$APP_NAME.app"
rm -rf "$BUILT"
mv "$STAGED" "$BUILT"
[ -d "$BUILT" ] || { echo "ERROR: expected build output missing: $BUILT" >&2; exit 1; }
echo "    built: $(du -sh "$BUILT" | cut -f1)"

if [ "$SKIP_INSTALL" -eq 1 ]; then
  echo "==> [6/6] skipped install (--skip-install)"
  echo "DONE: $BUILT"
  exit 0
fi

echo "==> [6/6] install to $DEST"
pkill -f "$APP_NAME.app" 2>/dev/null; sleep 2
rm -rf "$DEST"
cp -R "$BUILT" "$DEST"
"$PATCH_DIR/retag-rtl.sh" "$DEST" "$APP_ID" || exit 1
"$HERMES_VENV_BIN/python" -c "
import sys; sys.path.insert(0, '$HERMES_AGENT')
from pathlib import Path
from hermes_cli.main_desktop import _desktop_macos_local_codesign
ok = _desktop_macos_local_codesign(
    Path('$DEST'),
    desktop_dir=Path('$DESKTOP'),
    identity='-')
print('proper sign:', ok)
sys.exit(0 if ok else 1)
" || exit 1

echo "    verifying asar..."
rm -rf /tmp/asar-rtl-check
mkdir -p /tmp/asar-rtl-check
npx --yes asar extract "$DEST/Contents/Resources/app.asar" /tmp/asar-rtl-check >/dev/null 2>&1
# v0.23.0+ splits CSS per component (dist/assets/main-*.css), so count over
# every CSS chunk rather than one filename.
VZ=$(find /tmp/asar-rtl-check/dist/assets -name '*.css' -type f -exec cat {} + 2>/dev/null | grep -o Vazirmatn | wc -l | tr -d ' ')
PT=$(find /tmp/asar-rtl-check/dist/assets -name '*.css' -type f -exec cat {} + 2>/dev/null | grep -o plaintext | wc -l | tr -d ' ')
FONTS=$(npx --yes asar list "$DEST/Contents/Resources/app.asar" 2>/dev/null | grep -c vazirmatn)
OBS=$(grep -rl "observer active" /tmp/asar-rtl-check/dist/assets 2>/dev/null | wc -l | tr -d ' ')
ID=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$DEST/Contents/Info.plist")
echo "    Vazirmatn refs: $VZ, plaintext refs: $PT"
echo "    fonts: $FONTS, direction observer: $OBS, bundle id: $ID"
if [ "$VZ" -lt 6 ] || [ "$FONTS" -lt 6 ] || [ "$OBS" -lt 1 ] || [ "$ID" != "$APP_ID" ]; then
  echo "ERROR: RTL patch is missing from the installed bundle" >&2
  exit 1
fi
echo "DONE: $DEST"
