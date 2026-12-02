#!/bin/bash
# Re-verifies the CSS bidi direction matrix in headless Chrome.
# Usage: tests/bidi/run.sh [chrome-binary]
# Expected: a_plain=LTR | b_dirRtl+plain=LTR | c_dirRtl+normal=RTL | d_dirRtl=RTL | e_plainEng=LTR
set -u
CHROME="${1:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$("$CHROME" --headless=new --no-sandbox --disable-gpu --dump-dom "file://$DIR/test.html" 2>/dev/null | grep -o '<title>[^<]*</title>')"
echo "$OUT"
echo "$OUT" | grep -q "a_plain=LTR | b_dirRtl+plain=LTR | c_dirRtl+normal=RTL | d_dirRtl=RTL | e_plainEng=LTR" \
  && echo "MATRIX OK" || { echo "MATRIX MISMATCH" >&2; exit 1; }
