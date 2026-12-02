#!/bin/bash
# apply-rtl.sh -- idempotently apply the Persian RTL + Vazirmatn patch
# to a clean hermes-agent checkout's apps/desktop/src tree (v0.23 layout).
#
# Usage: apply-rtl.sh [PATH_TO_apps/desktop/src]
#   default: $HOME/.hermes/hermes-agent/apps/desktop/src
#
# What it does:
#   1. copies the 6 Vazirmatn woff2 fonts into src/fonts/
#   2. inserts font-face.css after the JetBrains Mono Italic block (once)
#   3. appends rtl.css to the end of styles.css (once)
#   4. verifies the data-slot selectors the rules target still exist upstream
#   5. installs the direction observer module + its import in main.tsx
#
# Safe to run multiple times: steps 2-3-5 are skipped when their markers exist.
set -u

PATCH_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="${1:-$HOME/.hermes/hermes-agent/apps/desktop/src}"
STYLES="$SRC_DIR/styles.css"
FONTS_DIR="$SRC_DIR/fonts"

[ -f "$STYLES" ] || { echo "ERROR: styles.css not found at $STYLES" >&2; exit 1; }
mkdir -p "$FONTS_DIR"

# 1. fonts
cp -n "$PATCH_DIR"/fonts/vazirmatn-*.woff2 "$FONTS_DIR"/
echo "[1/5] fonts copied: $(ls "$FONTS_DIR"/vazirmatn-*.woff2 2>/dev/null | wc -l | tr -d ' ') files"

# 2. font-face block (idempotent via marker)
if grep -q "Vazirmatn — Persian UI" "$STYLES"; then
  echo "[2/5] font-face block already present, skipping"
else
  python3 - "$STYLES" "$PATCH_DIR/font-face.css" << 'PY'
import sys
styles_path, face_path = sys.argv[1], sys.argv[2]
with open(styles_path) as f:
    css = f.read()
with open(face_path) as f:
    block = f.read().rstrip() + "\n"
anchor = "src: url('./fonts/JetBrainsMono-Italic.woff2') format('woff2');\n}"
if anchor not in css:
    print("ERROR: anchor JetBrainsMono-Italic block not found -- upstream changed styles.css head", file=sys.stderr)
    sys.exit(2)
css = css.replace(anchor, anchor + "\n\n" + block, 1)
with open(styles_path, "w") as f:
    f.write(css)
print("inserted")
PY
  [ $? -eq 0 ] && echo "[2/5] font-face block inserted" || { echo "[2/5] FAILED" >&2; exit 1; }
fi

# 3. RTL rules block (idempotent via marker)
if grep -q "Persian RTL + Vazirmatn (custom fork)" "$STYLES"; then
  echo "[3/5] RTL rules block already present, skipping"
else
  printf '\n' >> "$STYLES"
  cat "$PATCH_DIR/rtl.css" >> "$STYLES"
  echo "[3/5] RTL rules block appended"
fi

# 4. verify upstream selectors still exist (warn only)
echo "[4/5] selector check:"
missing=0
for sel in "composer-rich-input" "aui_assistant-message-content" "aui_user-message-text" "aui_user-inline-text"; do
  if grep -rq "$sel" "$SRC_DIR" --include="*.tsx" --include="*.ts" --include="*.css" 2>/dev/null; then
    echo "  ok: $sel"
  else
    echo "  WARN: selector '$sel' not found in src -- RTL rules may not match!" >&2
    missing=1
  fi
done
echo "      Vazirmatn refs: $(grep -c Vazirmatn "$STYLES"), plaintext refs: $(grep -c plaintext "$STYLES")"

# 5. paragraph-direction observer module (idempotent via marker)
ENTRY="$SRC_DIR/main.tsx"
if grep -q "rtl-direction" "$ENTRY" 2>/dev/null; then
  echo "[5/5] rtl-direction import already present, skipping"
else
  if [ ! -f "$ENTRY" ]; then
    echo "[5/5] FAILED: entry not found: $ENTRY" >&2; exit 1
  fi
  if ! grep -q "store/translucency" "$ENTRY"; then
    echo "[5/5] FAILED: anchor import not found in $ENTRY (upstream moved it)" >&2; exit 1
  fi
  cp "$PATCH_DIR/rtl-direction.ts" "$SRC_DIR/rtl-direction.ts"
  python3 - "$ENTRY" << 'PY'
import sys
entry_path = sys.argv[1]
with open(entry_path) as f:
    src = f.read()
anchor = "import './store/translucency'"
assert anchor in src, "anchor missing"
src = src.replace(
    anchor,
    anchor + "\n// Custom fork (Hermes-RTL): presence-based paragraph direction observer.\nimport './rtl-direction'",
    1,
)
with open(entry_path, "w") as f:
    f.write(src)
print("imported")
PY
  [ $? -eq 0 ] && echo "[5/5] rtl-direction module installed" || { echo "[5/5] FAILED" >&2; exit 1; }
fi
exit $missing
