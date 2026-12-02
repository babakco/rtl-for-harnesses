#!/bin/bash
# Runs tests/mock.html in headless Chrome with the real payload + real font.
#   ./tests/run-mock-test.sh [--quiet]
# --quiet prints only the summary and the screenshot path (used by patch.sh).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
QUIET=0
[ "${1:-}" = "--quiet" ] && QUIET=1
[ -x "$CHROME" ] || { echo "Chrome not found at $CHROME"; exit 1; }

OUT="${TMPDIR:-/tmp}/perch-rtl-test"
rm -rf "$OUT" && mkdir -p "$OUT"

# build the page: payload inlined, font as base64 (same data the app ships)
python3 - "$ROOT" "$OUT" <<'PY'
import base64, sys, pathlib
root, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
font = base64.b64encode((root / "payload/fonts/Vazirmatn-Variable.ttf").read_bytes()).decode()
payload = (root / "payload/rtl-patch.js").read_text()
page = (root / "tests/mock.html").read_text()
page = page.replace("__FONT_B64__", font).replace("__PAYLOAD__", payload)
(out / "index.html").write_text(page)
print("page:", out / "index.html", len(page), "bytes")
PY

"$CHROME" --headless=new --disable-gpu --no-first-run --no-default-browser-check \
  --virtual-time-budget=8000 --window-size=900,1600 \
  --screenshot="$OUT/shot.png" --dump-dom "file://$OUT/index.html" > "$OUT/dom.html" 2>"$OUT/chrome.log"

python3 - "$OUT" "$QUIET" <<'PY'
import sys, pathlib, re, html
out, quiet = pathlib.Path(sys.argv[1]), sys.argv[2] == "1"
dom = (out / "dom.html").read_text()
m = re.search(r'<pre id="results">(.*?)</pre>', dom, re.S)
text = html.unescape(m.group(1)) if m else "results block not found"
lines = text.splitlines()
if quiet:
    print("\n".join(l for l in lines if l.startswith("FAIL") or l.startswith("SUMMARY") or l.startswith("ERROR")))
else:
    print(text)
    print("screenshot:", out / "shot.png")
sys.exit(0 if "0 failed" in text else 1)
PY
