#!/usr/bin/env bash
# launch-rtl.sh — launch "Antigravity RTL.app", optionally through a local proxy.
#
#   tools/launch-rtl.sh [--proxy URL] [--app APP] [--wait]
#
# Why this exists: an app opened from Finder inherits no shell environment, and
# Electron's child process (language_server) ignores the macOS system proxy. When
# the network itself is blocked, launching the binary directly is the only way to
# give both Chromium and the Go language server the same proxy without a TUN
# interface or a system-wide setting.
#
#   --proxy URL   http://127.0.0.1:7890 | socks5://127.0.0.1:10808
#   --app APP     App bundle (default: /Applications/Antigravity RTL.app)
#   --wait        Stay in the foreground instead of detaching
#   -h, --help    Show this help
#
# Exit codes: 0 ok | 2 usage | 3 missing app
set -euo pipefail

APP="/Applications/Antigravity RTL.app"
PROXY=""
WAIT=0

usage() {
  sed -n '2,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
  case "$1" in
    --proxy)
      [ $# -ge 2 ] || { echo "error: --proxy needs a value" >&2; exit 2; }
      PROXY="$2"; shift 2 ;;
    --app)
      [ $# -ge 2 ] || { echo "error: --app needs a value" >&2; exit 2; }
      APP="$2"; shift 2 ;;
    --wait) WAIT=1; shift ;;
    -h | --help) usage; exit 0 ;;
    *) echo "error: unknown argument: $1" >&2; exit 2 ;;
  esac
done

BIN="$APP/Contents/MacOS/Antigravity"
[ -x "$BIN" ] || { echo "error: app not found: $APP" >&2; exit 3; }

if [ -z "$PROXY" ]; then
  open "$APP"
  exit 0
fi

case "$PROXY" in
  http://* | https://* | socks5://* | socks5h://*) : ;;
  *) echo "error: unsupported proxy scheme: $PROXY" >&2; exit 2 ;;
esac

# Chromium rejects socks5h:// (ERR_NO_SUPPORTED_PROXIES); its socks5:// already
# resolves DNS on the proxy side. Go/curl want socks5h:// for remote DNS.
CHROMIUM_PROXY="${PROXY/socks5h:\/\//socks5://}"

export NO_PROXY="localhost,127.0.0.1"
export no_proxy="localhost,127.0.0.1"

case "$PROXY" in
  socks5://* | socks5h://*)
    # Node's undici rejects socks URLs in HTTPS_PROXY; ALL_PROXY is the safe slot.
    export ALL_PROXY="${PROXY/socks5:\/\//socks5h://}"
    export all_proxy="$ALL_PROXY"
    ;;
  *)
    export HTTP_PROXY="$PROXY" HTTPS_PROXY="$PROXY" GRPC_PROXY="$PROXY"
    export http_proxy="$PROXY" https_proxy="$PROXY" grpc_proxy="$PROXY"
    export ALL_PROXY="$PROXY" all_proxy="$PROXY"
    ;;
esac

ARGS=("--proxy-server=$CHROMIUM_PROXY" "--proxy-bypass-list=<-loopback>")

if [ "$WAIT" = "1" ]; then
  exec "$BIN" "${ARGS[@]}"
fi

nohup "$BIN" "${ARGS[@]}" >/dev/null 2>&1 &
echo "launched: $APP (proxy $CHROMIUM_PROXY, pid $!)"
