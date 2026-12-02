#!/bin/bash
# =============================================================================
# End-to-end check inside the real Electron app: the RTL bundle is pointed at a
# copy of tests/mock.html (PERCH_DESKTOP_WEB_URL), so the payload has to come
# from the patched app.asar / preload — including the font it reads from disk.
# The page's assertions are sent to console.warn, which the app logs into
# desktop-runtime.log.
#
# Note: ELECTRON_RUN_AS_NODE must not be inherited from the shell (it turns an
# Electron app into plain Node and it exits immediately).
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="/Applications/Perch Terminal RTL.app"
PORT="${PORT:-8899}"
OUT="${TMPDIR:-/tmp}/perch-rtl-app-test"
PROFILE="/tmp/perch-rtl-e2e-profile"
LOG="$PROFILE/desktop-runtime.log"

[ -d "$APP" ] || { echo "build the app first: ./make-rtl.sh"; exit 1; }
pkill -f "/Applications/Perch Terminal RTL.app/Contents/MacOS" 2>/dev/null || true
sleep 1

rm -rf "$OUT" "$PROFILE" && mkdir -p "$OUT" "$PROFILE"
python3 - "$ROOT" "$OUT" <<'PY'
import sys, pathlib
root, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
page = (root / "tests/mock.html").read_text()
page = page.replace("__FONT_B64__", "").replace("__PAYLOAD__", "/* injected by the app preload */")
page = page.replace(
    "</body>",
    """
<script>
  // report the assertion table through console.warn so it lands in the app log
  (function () {
    var sent = false;
    var timer = setInterval(function () {
      var title = document.title || "";
      if (sent || title.indexOf("RTL-TEST") !== 0) return;
      sent = true;
      clearInterval(timer);
      var text = (document.getElementById("results") || {}).textContent || "";
      var lines = text.split("\\n");
      var chunk = "";
      for (var i = 0; i < lines.length; i++) {
        if ((chunk + lines[i]).length > 380) { console.warn("[perch-rtl-app-test] " + chunk); chunk = ""; }
        chunk += lines[i] + " | ";
      }
      if (chunk) console.warn("[perch-rtl-app-test] " + chunk);
      console.warn("[perch-rtl-app-test] TITLE " + title);
    }, 200);
  })();
</script>
</body>""",
)
(out / "index.html").write_text(page)
PY

( cd "$OUT" && exec python3 -m http.server "$PORT" >/dev/null 2>&1 ) &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 1

echo "▸ launching the RTL app against http://127.0.0.1:$PORT/"
env -u ELECTRON_RUN_AS_NODE \
    PERCH_DESKTOP_WEB_URL="http://127.0.0.1:$PORT/" \
    PERCH_E2E_USER_DATA_DIR="$PROFILE" \
    "$APP/Contents/MacOS/Perch Terminal" >/dev/null 2>&1 &
APPPID=$!

for _ in $(seq 1 45); do
  sleep 1
  grep -q "perch-rtl-app-test\] TITLE" "$LOG" 2>/dev/null && break
done

echo "▸ renderer output:"
grep -o "\[perch-rtl[^\"]*" "$LOG" 2>/dev/null | sed 's/\\n/ /g' | head -20 || true
echo

if grep -q "TITLE RTL-TEST-OK" "$LOG" 2>/dev/null; then
  RESULT="OK — the payload ran inside Perch Terminal RTL and every in-page assertion passed"
  STATUS=0
else
  RESULT="FAILED — see the lines above"
  STATUS=1
fi
echo "RESULT: $RESULT"

osascript -e 'tell application id "app.perchai.desktop.rtl" to quit' 2>/dev/null || kill $APPPID 2>/dev/null || true
sleep 2
kill $SERVER 2>/dev/null || true
trap - EXIT
exit $STATUS
