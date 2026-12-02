#!/bin/bash
# retag-rtl.sh -- give a built Hermes.app the stable RTL identity.
#
# Usage: retag-rtl.sh <path/to/Bundle.app> [appId]
#
# Upstream builds a normal `Hermes` app (appId com.nousresearch.hermes) and
# refuses -c.appId overrides; its only sanctioned alternative, a "commit build"
# (HERMES_BUILD_COMMIT), forces the id to the checkout HEAD, so the appId — and
# with it the code signature, the TCC grants and the userData folder — would
# change on every rebuild. Retagging the finished bundle instead keeps ONE
# stable identity across rebuilds:
#
#   CFBundleIdentifier: com.nousresearch.hermes.rtl  (main)
#                       com.nousresearch.hermes.rtl.helper[-gpu|-renderer|-plugin]
#   CFBundleName:      Hermes           (unchanged -> shares the main app's
#                                        userData folder; only one runs at a time)
#
# MUST run BEFORE signing: the signer pins a Designated Requirement to each
# bundle's identifier, so it has to read the final ids.
set -u
APP="${1:?usage: retag-rtl.sh <Bundle.app> [appId]}"
APP_ID="${2:-com.nousresearch.hermes.rtl}"
[ -d "$APP" ] || { echo "not a bundle: $APP" >&2; exit 1; }

retag() { # $1 = Info.plist path, $2 = new CFBundleIdentifier, $3 = label for output
  local plist="$1" id="$2" label="$3"
  /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $id" "$plist" >/dev/null 2>&1 \
    || /usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string $id" "$plist" >/dev/null 2>&1 \
    || { echo "    FAILED to set identifier in $plist" >&2; return 1; }
  echo "    $label -> $id"
}

echo "    retagging $APP"
retag "$APP/Contents/Info.plist" "$APP_ID" "$(basename "$APP" .app)"
for helper in "$APP"/Contents/Frameworks/*.app; do
  [ -d "$helper" ] || continue
  name="$(basename "$helper" .app)"            # "Hermes Helper (GPU)" | "Hermes Helper"
  case "$name" in
    *"("*")") role="${name##*(}"; role="${role%%)*}"; id="$APP_ID.helper.$(printf '%s' "$role" | tr '[:upper:] ' '[:lower:]-')" ;;
    *)       id="$APP_ID.helper" ;;
  esac
  retag "$helper/Contents/Info.plist" "$id" "$name"
done
echo "    main identifier: $(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Contents/Info.plist")"
echo "    bundle name kept: $(/usr/libexec/PlistBuddy -c 'Print :CFBundleName' "$APP/Contents/Info.plist")"
