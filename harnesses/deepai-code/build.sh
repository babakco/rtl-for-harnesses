#!/usr/bin/env bash
# =============================================================================
# build.sh — ساخت «DeepAI Code RTL.app» از نسخهٔ نصب‌شده، بدون دست‌زدن به اصلی.
#
#   ./build.sh                 ساخت/بازسازی + بازبینی + اجرا
#   ./build.sh --check         فقط پیش‌پرواز ساختاری (هیچ فایلی تغییر نمی‌کند)
#   ./build.sh --status        وضعیت نسخهٔ نصب‌شده و آخرین ساخت
#   ./build.sh --smoke         پس از ساخت، آزمون دودی واقعی هم اجرا شود
#   ./build.sh --force         حتی اگر نسخه و دارایی‌ها تغییر نکرده‌اند، بازسازی کن
#   ./build.sh --apply-update  آپدیت دانلودشدهٔ منتظر را نصب کن، بعد بساز
#
# گزینه‌های دیگر: --source APP --target APP --no-launch --no-sign
#
# این اسکریپت تکرارپذیر است: هر بار خروجی از نسخهٔ اصلی از نو ساخته می‌شود،
# پس پچ قبلی روی پچ جدید انبار نمی‌شود.
# =============================================================================
set -euo pipefail

PATCH_VERSION="1.1.1"
SOURCE="/Applications/DeepAI Code.app"
TARGET="/Applications/DeepAI Code RTL.app"
LAUNCH=1
SIGN=1
SMOKE=0
FORCE=0
APPLY_UPDATE=0
MODE="build"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
STATE_DIR="$ROOT/state"
STATE_FILE="$STATE_DIR/last-build.json"

usage() {
  cat <<'EOF'
Usage: ./build.sh [ --check | --status | --force | --smoke ] [options]

  --check        فقط پیش‌پرواز: ساختار نسخهٔ نصب‌شده با این پچ سازگار است؟
  --status       نمایش نسخهٔ نصب‌شده، آخرین ساخت و اینکه بازسازی لازم است یا نه
  --smoke        بعد از ساخت، آزمون دودی واقعی (اجرای اپ + CDP) هم انجام شود
  --force        بازسازی حتی بدون تغییر نسخه/دارایی‌ها
  --apply-update نصب آپدیتِ دانلودشده‌ای که هنوز اعمال نشده، سپس ساخت
  --source APP   نسخهٔ اصلی   (پیش‌فرض: /Applications/DeepAI Code.app)
  --target APP   خروجی RTL    (پیش‌فرض: /Applications/DeepAI Code RTL.app)
  --no-launch    بعد از ساخت اجرا نکن
  --no-sign      امضا نکن (فقط عیب‌یابی)
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --source) SOURCE="$2"; shift 2 ;;
    --target) TARGET="$2"; shift 2 ;;
    --no-launch) LAUNCH=0; shift ;;
    --no-sign) SIGN=0; shift ;;
    --smoke) SMOKE=1; shift ;;
    --force) FORCE=1; shift ;;
    --apply-update) APPLY_UPDATE=1; shift ;;
    --check) MODE="check"; shift ;;
    --status) MODE="status"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "error: آرگومان ناشناخته: $1" >&2; usage >&2; exit 2 ;;
  esac
done

step() { printf '\n\033[1m[%s]\033[0m %s\n' "$1" "$2"; }
die() { echo "error: $*" >&2; exit 1; }
info() { printf '      %s\n' "$*"; }

app_running() { pgrep -f "$1/Contents/MacOS" >/dev/null 2>&1; }

# در بعضی محیط‌ها (ترمینال/اتوماسیون) `open` اپ را بالا می‌آورد ولی اپ
# بلافاصله با کد ۰ می‌بندد؛ اجرا از Finder در همان محیط کار می‌کند.
launch_target() { # launch_target <app>
  local app="$1" i
  open "$app" >/dev/null 2>&1 || true
  for i in $(seq 1 12); do
    sleep 0.5
    app_running "$app" && return 0
  done
  info "open مؤثر نبود؛ اجرا از Finder…"
  osascript -e "tell application \"Finder\" to open POSIX file \"$app\"" >/dev/null 2>&1 || true
  for i in $(seq 1 20); do
    sleep 0.5
    app_running "$app" && return 0
  done
  return 1
}

[ "$(uname)" = "Darwin" ] || die "این پچ فقط برای macOS است"
[ -d "$SOURCE" ] || die "نسخهٔ اصلی پیدا نشد: $SOURCE (اگر جای دیگری نصب است: --source)"
[ "$SOURCE" != "$TARGET" ] || die "source و target نباید یکی باشند"
case "$TARGET" in
  /|/Applications|"$HOME") die "target نامعتبر است: $TARGET" ;;
esac

for cmd in rsync python3 node codesign plutil shasum; do
  command -v "$cmd" >/dev/null 2>&1 || die "ابزار لازم نصب نیست: $cmd"
done

if [ "$APPLY_UPDATE" = "1" ]; then
  [ "$MODE" = "build" ] || die "--apply-update فقط با حالت ساخت ترکیب می‌شود"
  step "update" "نشاندن آپدیتِ دانلودشدهٔ منتظر"
  python3 tools/pending-update.py --apply --source "$SOURCE" || die "نصب آپدیت منتظر انجام نشد"
fi

SRC_INFO="$SOURCE/Contents/Info.plist"
SRC_ASAR="$SOURCE/Contents/Resources/app.asar"
SRC_VER="$(plutil -extract CFBundleShortVersionString raw -o - "$SRC_INFO" 2>/dev/null || echo "?")"
SRC_SHA="$(shasum -a 256 "$SRC_ASAR" 2>/dev/null | cut -d' ' -f1 || echo "none")"

assets_sha() {
  find "$ROOT/assets" -type f -print0 | sort -z |
    xargs -0 shasum -a 256 | shasum -a 256 | cut -d' ' -f1
}
ASSETS_SHA="$(assets_sha)"

state_get() { # state_get <field> <default>
  [ -f "$STATE_FILE" ] || { echo "$2"; return; }
  python3 - "$STATE_FILE" "$1" "$2" <<'PYEOF'
import json, sys
try:
    with open(sys.argv[1], encoding="utf-8") as fh:
        data = json.load(fh)
    value = data.get(sys.argv[2])
    print(sys.argv[3] if value is None else value)
except Exception:
    print(sys.argv[3])
PYEOF
}

LAST_VER="$(state_get sourceVersion "-")"
LAST_PATCH="$(state_get patchVersion "-")"
LAST_SHA="$(state_get sourceAsarSha256 "-")"
LAST_ASSETS="$(state_get assetsSha256 "-")"
LAST_AT="$(state_get builtAt "-")"
LAST_SMOKE="$(state_get smoke "-")"

if [ "$MODE" = "status" ]; then
  PENDING_OUT=""
  PENDING_RC=0
  PENDING_OUT="$(python3 tools/pending-update.py --check --source "$SOURCE" 2>/dev/null)" || PENDING_RC=$?
  printf 'نسخهٔ نصب‌شده DeepAI Code : %s\n' "$SRC_VER"
  printf 'هش asar نصب‌شده         : %.12s…\n' "$SRC_SHA"
  if [ "$PENDING_RC" = "10" ]; then
    printf 'آپدیت منتظر نصب         : %s\n' "${PENDING_OUT%%$'\n'*}"
  fi
  printf 'آخرین ساخت RTL          : %s (نسخهٔ %s، پچ %s، smoke: %s)\n' \
    "$LAST_AT" "$LAST_VER" "$LAST_PATCH" "$LAST_SMOKE"
  printf 'خروجی موجود             : %s\n' \
    "$([ -d "$TARGET" ] && echo "بله — $TARGET" || echo "نه")"
  echo
  if [ "$PENDING_RC" = "10" ]; then
    echo "وضعیت: نسخهٔ جدید دانلود شده ولی نصب نشده → ./build.sh --apply-update"
  elif [ ! -d "$TARGET" ]; then
    echo "وضعیت: خروجی وجود ندارد → ./build.sh"
  elif [ "$LAST_VER" = "-" ]; then
    echo "وضعیت: هنوز ساختی با این نسخهٔ پچ ثبت نشده → ./build.sh"
  elif [ "$SRC_VER" != "$LAST_VER" ]; then
    echo "وضعیت: نسخه عوض شده ($LAST_VER → $SRC_VER) → ./build.sh"
  elif [ "$SRC_SHA" != "$LAST_SHA" ]; then
    echo "وضعیت: همان نسخه ولی بیلد نصب‌شده عوض شده → ./build.sh"
  elif [ "$ASSETS_SHA" != "$LAST_ASSETS" ]; then
    echo "وضعیت: دارایی‌های پچ تغییر کرده → ./build.sh"
  elif [ "$LAST_PATCH" != "$PATCH_VERSION" ]; then
    echo "وضعیت: نسخهٔ پچ عوض شده ($LAST_PATCH → $PATCH_VERSION) → ./build.sh"
  else
    echo "وضعیت: به‌روز است (برای بازسازی اجباری: ./build.sh --force)"
  fi
  exit 0
fi

step "0/7" "پیش‌پرواز ساختاری"
if ! node tools/preflight.mjs --app "$SOURCE"; then
  die "نسخهٔ نصب‌شده با ساختار مورد انتظار این پچ سازگار نیست (بالا را ببینید) — docs/troubleshooting.md"
fi
[ "$MODE" = "check" ] && { echo; echo "پیش‌پرواز تمام شد؛ چیزی تغییر نکرد."; exit 0; }

UP_TO_DATE=0
if [ -d "$TARGET" ] && [ "$SRC_VER" = "$LAST_VER" ] && [ "$SRC_SHA" = "$LAST_SHA" ] &&
   [ "$ASSETS_SHA" = "$LAST_ASSETS" ] && [ "$LAST_PATCH" = "$PATCH_VERSION" ]; then
  UP_TO_DATE=1
fi

if [ "$UP_TO_DATE" = "1" ] && [ "$FORCE" = "0" ]; then
  echo
  info "نسخهٔ $SRC_VER با همین دارایی‌ها قبلاً پچ شده است ($LAST_AT)."
  info "برای بازسازی اجباری: ./build.sh --force"
  if [ "$SMOKE" = "1" ]; then
    step "smoke" "آزمون دودی روی خروجی موجود"
    node tools/smoke.mjs --app "$TARGET" || die "آزمون دودی شکست خورد"
  fi
  if [ "$LAUNCH" = "1" ]; then launch_target "$TARGET" || info "اجرای خودکار ممکن نشد؛ دستی باز کنید"; fi
  exit 0
fi

step "1/7" "کپی باندل"
if [ "$SRC_VER" != "$LAST_VER" ] && [ "$LAST_VER" != "-" ]; then
  info "نسخه عوض شده: $LAST_VER → $SRC_VER"
fi
info "منبع: $SOURCE"
info "خروجی: $TARGET"

if pgrep -f "$TARGET/Contents/MacOS" >/dev/null 2>&1; then
  info "بستن نسخهٔ RTL در حال اجرا"
  osascript -e "tell application \"$(basename "$TARGET" .app)\" to quit" >/dev/null 2>&1 || true
  sleep 2
  pgrep -f "$TARGET/Contents/MacOS" >/dev/null 2>&1 && die "لطفاً «$(basename "$TARGET" .app)» را ببندید و دوباره اجرا کنید"
fi

rm -rf "$TARGET"
rsync -a --delete "$SOURCE/" "$TARGET/"
xattr -cr "$TARGET" 2>/dev/null || true

step "2/7" "هویت مستقل باندل"
python3 tools/rename-bundle.py --source "$SOURCE" --target "$TARGET"

step "3/7" "تزریق دارایی‌های RTL داخل app.asar"
node tools/patch-asar.mjs --asar "$TARGET/Contents/Resources/app.asar" --assets "$ROOT/assets"

step "4/7" "هم‌گام‌کردن هش یکپارچگی asar"
python3 tools/update-asar-hash.py --app "$TARGET"

if [ "$SIGN" = "1" ]; then
  step "5/7" "امضای ad-hoc (حفظ entitlements)"
  ENT_PLIST="$(mktemp -t deepai-rtl-ent).plist"
  if codesign -d --entitlements :- "$SOURCE" >"$ENT_PLIST" 2>/dev/null && [ -s "$ENT_PLIST" ]; then
    if codesign --force --deep --sign - --options runtime --entitlements "$ENT_PLIST" "$TARGET" 2>/dev/null \
      && codesign --verify --deep --strict "$TARGET" 2>/dev/null; then
      info "امضا با entitlements و hardened runtime انجام شد"
    else
      codesign --force --deep --sign - "$TARGET" || die "امضا شکست خورد"
      info "امضای سادهٔ ad-hoc (بدون entitlements)"
    fi
  else
    codesign --force --deep --sign - "$TARGET" || die "امضا شکست خورد"
  fi
  rm -f "$ENT_PLIST"
else
  step "5/7" "امضا رد شد (--no-sign)"
fi

step "6/7" "بازبینی ایستا"
node tools/verify.mjs --app "$TARGET"

SMOKE_RESULT="skipped"
if [ "$SMOKE" = "1" ]; then
  step "7/7" "آزمون دودی (اجرای واقعی + CDP)"
  if node tools/smoke.mjs --app "$TARGET"; then
    SMOKE_RESULT="pass"
  else
    SMOKE_RESULT="fail"
    echo "warning: آزمون دودی شکست خورد؛ خروجی ساخته شده ولی باید بررسی شود" >&2
  fi
else
  step "7/7" "آزمون دودی رد شد (با --smoke اجرا می‌شود)"
fi

mkdir -p "$STATE_DIR"
python3 - "$STATE_FILE" <<PYEOF
import json, sys
data = {
    "patchVersion": "$PATCH_VERSION",
    "sourcePath": "$SOURCE",
    "sourceVersion": "$SRC_VER",
    "sourceAsarSha256": "$SRC_SHA",
    "targetPath": "$TARGET",
    "assetsSha256": "$ASSETS_SHA",
    "builtAt": "$(date "+%Y-%m-%d %H:%M:%S")",
    "smoke": "$SMOKE_RESULT",
}
with open(sys.argv[1], "w", encoding="utf-8") as fh:
    json.dump(data, fh, ensure_ascii=False, indent=2)
    fh.write("\n")
PYEOF

echo
echo "تمام: $TARGET  (نسخهٔ ${SRC_VER}، پچ $PATCH_VERSION)"
[ "$SMOKE_RESULT" = "fail" ] && exit 1
if [ "$LAUNCH" = "1" ]; then
  launch_target "$TARGET" || echo "warning: اجرای خودکار ممکن نشد؛ دستی باز کنید"
fi
exit 0
