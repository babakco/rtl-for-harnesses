#!/bin/bash
# =============================================================================
# QwenWork-RTL patcher — v1.0
# -----------------------------------------------------------------------------
# هر بار از روی /Applications/QwenWork.app یک نسخه تازه می‌سازد:
#   /Applications/QwenWork-RTL.app
#
# تغییرات:
#   ۱) فونت Vazirmatn روی همه‌ی متن‌های نمایش‌داده‌شده و تایپ‌شده.
#   ۲) هر پاراگرافی که حتی یک حرف فارسی داشته باشد راست‌چین می‌شود،
#      حتی اگر با حرف یا علامت انگلیسی شروع شده باشد.
#      شامل: خروجی دستیار، حباب پیام کاربر، کامپوزر، منوهای چندگزینه‌ای،
#      و پیش‌نمایش فایل‌های غیرکد (.md/.txt/...).
#   کد (pre/code)، فرمول و ترمینال همیشه LTR می‌مانند.
#
# تکرارپذیر است: هر بار از صفر از روی QwenWork.app می‌سازد.
# =============================================================================
set -euo pipefail

SRC="/Applications/QwenWork.app"
DST="/Applications/QwenWork-RTL.app"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PATCH_ASAR="$SCRIPT_DIR/patch_asar.py"
CSS="$SCRIPT_DIR/rtl-fa.css"
JS="$SCRIPT_DIR/rtl-fa.js"
F_REG="$SCRIPT_DIR/vazirmatn-regular.woff2"
F_MED="$SCRIPT_DIR/vazirmatn-medium.woff2"
F_BOLD="$SCRIPT_DIR/vazirmatn-bold.woff2"
PATCH_VER="v1.0"
TMP="$(mktemp -d /tmp/qwenwork-rtl-XXXXXX)"
trap 'rm -rf "$TMP"' EXIT

log()  { echo "[qwenwork-rtl] $*"; }
fail() { echo "[qwenwork-rtl][ERROR] $*" >&2; exit 1; }

# ---- ۰) پیش‌نیازها ----
[[ -d "$SRC" ]] || fail "QwenWork اصلی پیدا نشد: $SRC"
command -v python3 >/dev/null || fail "python3 لازم است"
for f in "$PATCH_ASAR" "$CSS" "$JS" "$F_REG" "$F_MED" "$F_BOLD"; do
  [[ -f "$f" ]] || fail "فایل پچ پیدا نشد: $f"
done
node --check "$JS" >/dev/null 2>&1 || fail "خطای نحوی در rtl-fa.js"

if pgrep -f "QwenWork.app/Contents/MacOS/QwenWork" >/dev/null 2>&1; then
  log "هشدار: QwenWork در حال اجراست. برای ساخت نسخه RTL نیازی به بستن آن نیست،"
  log "        اما QwenWork-RTL را بعد از ساخت اجرا کنید."
fi

SRC_VER="$(plutil -extract CFBundleShortVersionString raw "$SRC/Contents/Info.plist" 2>/dev/null || echo "?")"
log "نسخه QwenWork اصلی: $SRC_VER (پچ $PATCH_VER)"

# ---- ۱) کپی تازه ----
if [[ -e "$DST" ]]; then
  log "حذف نسخه قبلی QwenWork-RTL..."
  rm -rf "$DST"
fi
log "کپی $SRC -> $DST ..."
cp -R "$SRC" "$DST"
xattr -cr "$DST" 2>/dev/null || true

ASAR="$DST/Contents/Resources/app.asar"
[[ -f "$ASAR" ]] || fail "app.asar پیدا نشد"

# ---- ۲) ساخت index.html پچ‌شده (داینامیک، بدون هاردکد هش) ----
log "ساخت HTMLهای پچ‌شده..."
python3 - "$ASAR" "$TMP" <<'PYEOF'
import struct, json, sys, re, os

asar, tmp = sys.argv[1], sys.argv[2]
with open(asar, 'rb') as f:
    a, b, c, d = struct.unpack('<IIII', f.read(16))
    hdr = json.loads(f.read(d).decode())
    aligned = (d + 3) // 4 * 4
    f.seek(16 + aligned)
    data = f.read()

def find(node, path):
    for p in path.strip('/').split('/'):
        node = node['files'][p]
    return node

# پنجره‌هایی که باید پچ شوند
TARGETS = [
    'index.html', 'quickpick.html', 'artifact-preview.html',
    'feedback.html', 'floating-surface.html', 'mcp-app-preview.html',
    'voice-overlay.html',
]

INJECT = ('<link rel="stylesheet" href="./rtl-fa.css">\n'
          '    <script src="./rtl-fa.js" defer></script>')

os.makedirs(os.path.join(tmp, 'html'), exist_ok=True)
made = []
for name in TARGETS:
    path = '/out/renderer/' + name
    try:
        e = find(hdr, path)
    except KeyError:
        print(f'  skip (missing): {name}')
        continue
    html = data[int(e['offset']):int(e['offset']) + int(e['size'])].decode('utf-8')
    if 'rtl-fa.js' in html:
        print(f'  already injected: {name}')
    elif '</head>' in html:
        html = html.replace('</head>', '    ' + INJECT + '\n  </head>', 1)
        print(f'  injected: {name}')
    else:
        print(f'  WARN no </head>: {name}')
        continue
    out = os.path.join(tmp, 'html', name)
    with open(out, 'w', encoding='utf-8') as f:
        f.write(html)
    made.append(name)

print('patched html count:', len(made))
PYEOF

# ---- ۳) پچ پروسه اصلی ----
# ۳الف) پروفایل مستقل: بدون این، QwenWork-RTL و QwenWork یک userData مشترک
#        دارند و single-instance lock اجازه اجرای هم‌زمان نمی‌دهد.
# ۳ب) خاموش کردن بررسی خودکار بروزرسانی: وگرنه نسخه RTL خودش را با
#        نسخه رسمی جایگزین می‌کند و پچ از بین می‌رود.
log "پچ پروسه اصلی (پروفایل مستقل + خاموشی آپدیت خودکار)..."
python3 - "$ASAR" "$TMP" <<'PYEOF'
import struct, json, sys, os

asar, tmp = sys.argv[1], sys.argv[2]
with open(asar, 'rb') as f:
    a, b, c, d = struct.unpack('<IIII', f.read(16))
    hdr = json.loads(f.read(d).decode())
    aligned = (d + 3) // 4 * 4
    f.seek(16 + aligned)
    data = f.read()

def find(node, path):
    for p in path.strip('/').split('/'):
        node = node['files'][p]
    return node

def read(path):
    e = find(hdr, path)
    return data[int(e['offset']):int(e['offset']) + int(e['size'])].decode('utf-8')

def write(name, s):
    out = os.path.join(tmp, name)
    with open(out, 'w', encoding='utf-8') as f:
        f.write(s)
    return out

# --- main.js ---
js = read('/out/main/main.js')

# ۳الف) نام پوشه userData مستقل
anchor_ud = ('function getExpectedUserDataDirName(){return{dev:`${constants$2.ag}Dev`,'
             'canary:`${constants$2.ag}Canary`,stable:constants$2.ag}[getUserDataChannel()]+""}')
repl_ud = ('function getExpectedUserDataDirName(){return{dev:`${constants$2.ag}Dev`,'
           'canary:`${constants$2.ag}Canary`,stable:constants$2.ag+"RTL"}[getUserDataChannel()]+""}'
           '/*qwenwork-rtl:isolated-userdata*/')
if 'qwenwork-rtl:isolated-userdata' in js:
    print('  userData: already patched')
elif js.count(anchor_ud) == 1:
    js = js.replace(anchor_ud, repl_ud, 1)
    print('  userData: isolated (QwenWorkRTL)')
else:
    print(f'  userData: ANCHOR MISS ({js.count(anchor_ud)}) — left untouched')

# ۳ب) خاموشی بررسی خودکار بروزرسانی
anchor_au = 'function isAutoUpdateEnabled(){return getSetting("autoUpdateEnabled")!==!1}'
repl_au = ('function isAutoUpdateEnabled(){return!1}'
           '/*qwenwork-rtl:auto-update-off*/')
if 'qwenwork-rtl:auto-update-off' in js:
    print('  auto-update: already patched')
elif js.count(anchor_au) == 1:
    js = js.replace(anchor_au, repl_au, 1)
    print('  auto-update: disabled')
else:
    print(f'  auto-update: ANCHOR MISS ({js.count(anchor_au)}) — left untouched')

main_out = write('main.js', js)

# --- entry-app.js ---
entry = read('/out/main/entry-app.js')
# نام پوشه userData در لایه entry هم هاردکد است
a1 = 'const userDataPrefix = "QwenWork";'
r1 = 'const userDataPrefix = "QwenWorkRTL";/*qwenwork-rtl:entry-userdata*/'
if 'qwenwork-rtl:entry-userdata' in entry:
    print('  entry userData: already patched')
elif entry.count(a1) == 1:
    entry = entry.replace(a1, r1, 1)
    print('  entry userData: isolated (QwenWorkRTL)')
else:
    print(f'  entry userData: ANCHOR MISS ({entry.count(a1)}) — left untouched')

entry_out = write('entry-app.js', entry)
print('main.js ready', len(js))
print('entry-app.js ready', len(entry))
PYEOF

node --check "$TMP/main.js" >/dev/null 2>&1 || fail "خطای نحوی در main.js پچ‌شده"
node --check "$TMP/entry-app.js" >/dev/null 2>&1 || fail "خطای نحوی در entry-app.js پچ‌شده"
log "syntax OK: main.js + entry-app.js"

# ---- ۴) تزریق جراحی به asar ----
log "تزریق فایل‌های RTL به app.asar (جراحی، بدون دست‌زدن به nativeها)..."
ARGS=(--replace "out/main/main.js=$TMP/main.js"
      --replace "out/main/entry-app.js=$TMP/entry-app.js"
      --add "out/renderer/rtl-fa.css=$CSS"
      --add "out/renderer/rtl-fa.js=$JS"
      --add "out/renderer/assets/vazirmatn-regular.woff2=$F_REG"
      --add "out/renderer/assets/vazirmatn-medium.woff2=$F_MED"
      --add "out/renderer/assets/vazirmatn-bold.woff2=$F_BOLD")

for h in "$TMP"/html/*.html; do
  [[ -f "$h" ]] || continue
  ARGS+=(--replace "out/renderer/$(basename "$h")=$h")
done

python3 "$PATCH_ASAR" "$ASAR" "$TMP/app.asar" "${ARGS[@]}"
mv "$TMP/app.asar" "$ASAR"

# ---- ۵) Info.plist ----
# ⚠️ CFBundleName باید "QwenWork" بماند! الکترون Helperها را از روی آن پیدا
#    می‌کند (Frameworks/QwenWork Helper*.app) و تغییرش باعث کرش
#    "Unable to find helper app" می‌شود. فقط DisplayName عوض می‌شود.
log "به‌روزرسانی Info.plist..."
plutil -replace CFBundleIdentifier  -string "com.qwenwork.desktop.mac.rtl" "$DST/Contents/Info.plist"
plutil -replace CFBundleDisplayName -string "QwenWork-RTL"                "$DST/Contents/Info.plist"

python3 - "$DST/Contents/Info.plist" <<'PYEOF'
import plistlib, sys
p = sys.argv[1]
with open(p, 'rb') as f:
    info = plistlib.load(f)
url_types = info.get('CFBundleURLTypes') or []
if url_types:
    url_types[0]['CFBundleURLSchemes'] = ['qwenwork-rtl', 'qwenwork-rtl-app']
    url_types[0]['CFBundleURLName'] = 'QwenWork-RTL'
    info['CFBundleURLTypes'] = url_types
    print('URL schemes ->', url_types[0]['CFBundleURLSchemes'])
with open(p, 'wb') as f:
    plistlib.dump(info, f)
PYEOF

# هش ElectronAsarIntegrity باید با asar جدید هم‌خوان شود
log "به‌روزرسانی هش ElectronAsarIntegrity..."
NEW_HASH="$(python3 - "$ASAR" <<'PYEOF'
import struct, hashlib, sys
with open(sys.argv[1], 'rb') as f:
    a, b, c, d = struct.unpack('<IIII', f.read(16))
    print(hashlib.sha256(f.read(d)).hexdigest())
PYEOF
)"
plutil -replace ElectronAsarIntegrity -json \
  "{\"Resources/app.asar\":{\"algorithm\":\"SHA256\",\"hash\":\"$NEW_HASH\"}}" \
  "$DST/Contents/Info.plist"
log "هش جدید asar: $NEW_HASH"

# ---- ۶) امضای ad-hoc ----
log "امضای مجدد (ad-hoc)..."
codesign --force --deep --sign - "$DST" 2>&1 | tail -1 || true
xattr -cr "$DST" 2>/dev/null || true

# ---- ۷) راستی‌آزمایی ----
log "راستی‌آزمایی..."
if codesign -v "$DST" 2>&1; then
  log "codesign: OK"
else
  log "codesign: هشدار (اولین اجرا را با راست‌کلیک > Open انجام دهید)"
fi

npx --yes @electron/asar list "$ASAR" 2>/dev/null | grep -E "rtl-fa|vazirmatn" | sed 's/^/  /' \
  || log "هشدار: فایل‌های RTL در asar دیده نشدند"

log "بررسی صحت asar..."
python3 - "$ASAR" <<'PYEOF' || fail "هَش داخلی asar نادرست است"
import struct, json, hashlib, sys
with open(sys.argv[1], 'rb') as f:
    a, b, c, d = struct.unpack('<IIII', f.read(16))
    hdr = json.loads(f.read(d).decode())
    base = 8 + b

def walk(n, pre=''):
    for k, e in n.get('files', {}).items():
        p = pre + '/' + k
        if 'files' in e:
            yield from walk(e, p)
        else:
            yield p, e

bad, n = [], 0
for p, e in walk(hdr):
    if e.get('unpacked') or 'link' in e:
        continue
    n += 1
    integ = e.get('integrity')
    if not integ:
        continue
    with open(sys.argv[1], 'rb') as f:
        f.seek(base + int(e['offset']))
        data = f.read(int(e['size']))
    if 'blocks' in integ:
        bs = integ.get('blockSize', 4194304)
        ok = all(hashlib.sha256(data[i:i + bs]).hexdigest() == h
                 for i, h in zip(range(0, len(data), bs), integ['blocks']))
    else:
        ok = hashlib.sha256(data).hexdigest() == integ['hash']
    if not ok:
        bad.append(p)
if bad:
    print('  نادرست:', *bad[:5], sep='\n  ')
    raise SystemExit(1)
print(f'  {n} فایل packed — همه هَش‌ها درست')
PYEOF

log "تأیید اعمال پچ..."
python3 - "$ASAR" <<'PYEOF' || fail "پچ داخل asar نهایی اعمال نشده"
import struct, json, sys
with open(sys.argv[1], 'rb') as f:
    a, b, c, d = struct.unpack('<IIII', f.read(16))
    hdr = json.loads(f.read(d).decode())
    base = 8 + b

def find(node, path):
    for p in path.strip('/').split('/'):
        node = node['files'][p]
    return node

def read(path):
    e = find(hdr, path)
    with open(sys.argv[1], 'rb') as f:
        f.seek(base + int(e['offset']))
        return f.read(int(e['size']))

html = read('/out/renderer/index.html').decode('utf-8')
main = read('/out/main/main.js').decode('utf-8')
entry = read('/out/main/entry-app.js').decode('utf-8')
css = read('/out/renderer/rtl-fa.css').decode('utf-8')
js = read('/out/renderer/rtl-fa.js').decode('utf-8')

checks = [
    ('تزریق rtl-fa.js در index.html', 'rtl-fa.js' in html, True),
    ('تزریق rtl-fa.css در index.html', 'rtl-fa.css' in html, True),
    ('فونت Vazirmatn در CSS', '@font-face' in css and 'Vazirmatn' in css, True),
    ('قانون RTL در JS', 'qwen-rtl-fa' in js, True),
    ('پروفایل مستقل userData', 'qwenwork-rtl:isolated-userdata' in main, True),
    ('پروفایل مستقل در entry', 'qwenwork-rtl:entry-userdata' in entry, True),
    ('خاموشی آپدیت خودکار', 'qwenwork-rtl:auto-update-off' in main, False),
]
failed = False
for name, ok, required in checks:
    tag = 'OK  ' if ok else ('FAIL' if required else 'SKIP')
    print(f'  {tag}  {name}')
    if not ok and required:
        failed = True
if failed:
    raise SystemExit(1)
PYEOF

cat <<EOF

==============================================
 ✅ تمام شد! QwenWork-RTL ساخته شد:
    $DST
    (نسخه پایه QwenWork: $SRC_VER — پچ $PATCH_VER)

----------------------------------------------
 تست‌ها:
 • چت: بنویسید
     Hello this is English ولی این جمله فارسی است
   => همان پاراگراف باید راست‌چین + وزیرمتن شود،
      حتی با اینکه با انگلیسی شروع شده.
   => پاراگراف کاملاً انگلیسی باید چپ‌چین بماند.
   => بلوک کد باید چپ‌چین بماند.

 • کامپوزر: در باکس ورودی فارسی تایپ کنید
   => ورودی راست‌چین می‌شود.

 • فایل: یک فایل .md یا .txt فارسی را باز کنید
   => متن راست‌چین + وزیرمتن؛ بلوک کد LTR.
   => فایل کد (.py/.ts/.js/...) همیشه LTR می‌ماند.

 • منوی چندگزینه‌ای: گزینه‌های فارسی راست‌چین می‌شوند.

 • کنسول DevTools باید خط زیر را نشان دهد:
     [qwenwork-rtl] active v1.0.0

----------------------------------------------
 نکته‌های مهم:
 • QwenWork-RTL پروفایل دادهٔ مستقل دارد
   (~/Library/Application Support/QwenWorkRTL)
   پس هم‌زمان با QwenWork اصلی باز می‌شود.
   یعنی باید یک‌بار در نسخه RTL وارد حساب شوید.

 • بررسی خودکار بروزرسانی خاموش شده تا پچ
   با نسخه رسمی جایگزین نشود.

 • بعد از هر آپدیت QwenWork، همین اسکریپت را
   دوباره اجرا کنید:
     bash "$SCRIPT_DIR/patch-qwenwork-rtl.sh"
   (هر بار از صفر از روی QwenWork.app می‌سازد)
==============================================
EOF
