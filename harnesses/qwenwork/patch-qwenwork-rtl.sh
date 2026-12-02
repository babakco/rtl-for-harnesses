#!/bin/bash
 # =============================================================================
# QwenWork-RTL multi-instance builder — v2.1 (base: QwenWork 2.0.0)
# -----------------------------------------------------------------------------
# Builds SIX patched copies of QwenWork from /Applications/QwenWork.app:
#
#   QwenWork-RTL     profile SHARED with stock QwenWork  (config + account reused)
#   QwenWork-RTL-1   isolated profile  QwenWorkRTL1
#   QwenWork-RTL-2   isolated profile  QwenWorkRTL2
#   QwenWork-RTL-3   isolated profile  QwenWorkRTL3
#   QwenWork-RTL-4   isolated profile  QwenWorkRTL4
#   QwenWork-RTL-5   isolated profile  QwenWorkRTL5
#
# Every build gets the same RTL treatment (Vazirmatn + smart right-align).
# Each isolated build gets its own userData folder, its own SDK root
# (~/.qwenworkrtlN) and its own IPC socket namespace, so all six can run at
# the same time with independent accounts and no process interference.
#
# Idempotent: every run rebuilds from scratch off /Applications/QwenWork.app.
# After a QwenWork update, just run it again.
#
# Usage:
#   bash patch-qwenwork-rtl.sh              # build all six
#   bash patch-qwenwork-rtl.sh 3            # build only QwenWork-RTL-3
#   bash patch-qwenwork-rtl.sh RTL 1 5      # build QwenWork-RTL, -1, -5
# =============================================================================
set -euo pipefail

SRC="/Applications/QwenWork.app"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PATCH_ASAR="$SCRIPT_DIR/patch_asar.py"
PATCH_INSTANCE="$SCRIPT_DIR/patch_instance.py"
SYNC_SHARED="$SCRIPT_DIR/sync_shared.py"
CSS="$SCRIPT_DIR/rtl-fa.css"
JS="$SCRIPT_DIR/rtl-fa.js"
F_REG="$SCRIPT_DIR/vazirmatn-regular.woff2"
F_MED="$SCRIPT_DIR/vazirmatn-medium.woff2"
F_BOLD="$SCRIPT_DIR/vazirmatn-bold.woff2"
PATCH_VER="v2.1"   # QwenWork 2.0.0-ready

log()  { echo "[qwenwork-rtl] $*"; }
fail() { echo "[qwenwork-rtl][ERROR] $*" >&2; exit 1; }
warn() { echo "[qwenwork-rtl][WARN] $*" >&2; }

# ---- 0) prerequisites -------------------------------------------------------
[[ -d "$SRC" ]] || fail "QwenWork اصلی پیدا نشد: $SRC"
command -v python3 >/dev/null || fail "python3 لازم است"
command -v node >/dev/null || fail "node لازم است (برای بررسی نحوی)"
for f in "$PATCH_ASAR" "$PATCH_INSTANCE" "$SYNC_SHARED" "$CSS" "$JS" "$F_REG" "$F_MED" "$F_BOLD"; do
  [[ -f "$f" ]] || fail "فایل پچ پیدا نشد: $f"
done
node --check "$JS" >/dev/null 2>&1 || fail "خطای نحوی در rtl-fa.js"

SRC_VER="$(plutil -extract CFBundleShortVersionString raw "$SRC/Contents/Info.plist" 2>/dev/null || echo "?")"
log "نسخه QwenWork پایه: $SRC_VER (پچ $PATCH_VER)"

# ---- 1) which instances to build -------------------------------------------
# spec: "suffix|userDataName|displayName|bundleIdSuffix|urlScheme"
#   suffix "-" means the base QwenWork-RTL build (shared profile)
SPECS=(
  "-|QwenWorkRTL|QwenWork-RTL|rtl|qwenwork-rtl"
  "1|QwenWorkRTL1|QwenWork-RTL-1|rtl1|qwenwork-rtl1"
  "2|QwenWorkRTL2|QwenWork-RTL-2|rtl2|qwenwork-rtl2"
  "3|QwenWorkRTL3|QwenWork-RTL-3|rtl3|qwenwork-rtl3"
  "4|QwenWorkRTL4|QwenWork-RTL-4|rtl4|qwenwork-rtl4"
  "5|QwenWorkRTL5|QwenWork-RTL-5|rtl5|qwenwork-rtl5"
)

# The base QwenWork-RTL profile mode:
#   shared   (default) — inherits your existing QwenWork config and login.
#                        Consequence: it CANNOT run at the same time as the
#                        stock QwenWork.app, because both hold the same
#                        single-instance lock on ~/Library/Application Support/QwenWork.
#   isolated           — gives QwenWork-RTL its own profile (QwenWorkRTL), so it
#                        runs alongside stock QwenWork. Needs one fresh login.
# Override per run:  QWENWORK_RTL_BASE_PROFILE=isolated bash patch-qwenwork-rtl.sh
BASE_PROFILE_MODE="${QWENWORK_RTL_BASE_PROFILE:-shared}"
case "$BASE_PROFILE_MODE" in
  shared|isolated) ;;
  *) fail "QWENWORK_RTL_BASE_PROFILE باید shared یا isolated باشد (مقدار: $BASE_PROFILE_MODE)" ;;
esac

SELECT=()
if [[ $# -gt 0 ]]; then
  for arg in "$@"; do
    if [[ "$arg" == "RTL" ]]; then SELECT+=("-"); else SELECT+=("$arg"); fi
  done
fi

want() {
  local suffix="$1"
  [[ ${#SELECT[@]} -eq 0 ]] && return 0
  local s
  for s in "${SELECT[@]}"; do [[ "$s" == "$suffix" ]] && return 0; done
  return 1
}

# ---- 2) build loop ----------------------------------------------------------
BUILT=()
FAILED=()

build_one() {
  local suffix="$1" ud_name="$2" display="$3" id_suffix="$4" scheme="$5"
  local dst="/Applications/${display}.app"

  echo
  log "═══════════════════════════════════════════════════════════"
  log "ساخت $display  (پروفایل: $ud_name)"
  log "═══════════════════════════════════════════════════════════"

  local tmp
  tmp="$(mktemp -d "/tmp/qwenwork-${id_suffix}-XXXXXX")"

  # --- 2a) fresh copy ---
  if [[ -e "$dst" ]]; then
    log "حذف نسخه قبلی $display..."
    rm -rf "$dst"
  fi
  log "کپی $SRC -> $dst ..."
  cp -R "$SRC" "$dst"
  xattr -cr "$dst" 2>/dev/null || true

  local asar="$dst/Contents/Resources/app.asar"
  [[ -f "$asar" ]] || { warn "app.asar پیدا نشد"; rm -rf "$tmp"; return 1; }

  # --- 2b) patch bundles (profile + RTL html + auto-update) ---
  local profile_arg="$ud_name"
  if [[ "$suffix" == "-" && "$BASE_PROFILE_MODE" == "shared" ]]; then
    profile_arg="-"
  fi

  log "پچ باندل‌ها (پروفایل: $profile_arg)..."
  if ! python3 "$PATCH_INSTANCE" "$asar" "$tmp" "$profile_arg" "$display"; then
    warn "پچ باندل شکست خورد"
    rm -rf "$tmp"; return 1
  fi

  # --- 2c) syntax check every patched JS/CJS ---
  local f
  for f in "$tmp"/*.js "$tmp"/*.cjs; do
    [[ -f "$f" ]] || continue
    if ! node --check "$f" >/dev/null 2>&1; then
      warn "خطای نحوی در $(basename "$f")"
      rm -rf "$tmp"; return 1
    fi
  done
  log "syntax OK"

  # --- 2d) surgical asar injection ---
  log "تزریق به app.asar..."
  local args=()
  python3 - "$tmp/manifest.json" <<'PYEOF' > "$tmp/args.txt"
import json, sys
for item in json.load(open(sys.argv[1])):
    print('%s\t%s\t%s' % (item['mode'], item['asar'], item['file']))
PYEOF

  while IFS=$'\t' read -r mode key file; do
    [[ -z "$mode" ]] && continue
    args+=("--$mode" "${key#/}=$file")
  done < "$tmp/args.txt"

  # RTL assets (always added, never replaced)
  args+=(--add "out/renderer/rtl-fa.css=$CSS")
  args+=(--add "out/renderer/rtl-fa.js=$JS")
  args+=(--add "out/renderer/assets/vazirmatn-regular.woff2=$F_REG")
  args+=(--add "out/renderer/assets/vazirmatn-medium.woff2=$F_MED")
  args+=(--add "out/renderer/assets/vazirmatn-bold.woff2=$F_BOLD")

  if ! python3 "$PATCH_ASAR" "$asar" "$tmp/app.asar" "${args[@]}"; then
    warn "تزریق asar شکست خورد"
    rm -rf "$tmp"; return 1
  fi
  mv "$tmp/app.asar" "$asar"

  # --- 2e) Info.plist identity ---
  # CFBundleName MUST stay "QwenWork": Electron resolves its Helper apps by that
  # name (Frameworks/QwenWork Helper*.app). Changing it crashes with
  # "Unable to find helper app". Only DisplayName / Identifier / URL scheme move.
  log "به‌روزرسانی Info.plist..."
  local plist="$dst/Contents/Info.plist"
  plutil -replace CFBundleIdentifier  -string "com.qwenwork.desktop.mac.${id_suffix}" "$plist"
  plutil -replace CFBundleDisplayName -string "$display" "$plist"

  python3 - "$plist" "$scheme" "$display" <<'PYEOF'
import plistlib, sys
path, scheme, display = sys.argv[1], sys.argv[2], sys.argv[3]
with open(path, 'rb') as f:
    info = plistlib.load(f)
types = info.get('CFBundleURLTypes') or []
if types:
    types[0]['CFBundleURLSchemes'] = [scheme, scheme + '-app']
    types[0]['CFBundleURLName'] = display
    info['CFBundleURLTypes'] = types
with open(path, 'wb') as f:
    plistlib.dump(info, f)
print('  URL schemes ->', scheme, scheme + '-app')
PYEOF

  # --- 2f) ElectronAsarIntegrity must match the new asar ---
  log "بازمحاسبه هش ElectronAsarIntegrity..."
  local new_hash
  new_hash="$(python3 - "$asar" <<'PYEOF'
import struct, hashlib, sys
with open(sys.argv[1], 'rb') as f:
    _a, _b, _c, d = struct.unpack('<IIII', f.read(16))
    print(hashlib.sha256(f.read(d)).hexdigest())
PYEOF
)"
  plutil -replace ElectronAsarIntegrity -json \
    "{\"Resources/app.asar\":{\"algorithm\":\"SHA256\",\"hash\":\"$new_hash\"}}" "$plist"
  log "هش asar: ${new_hash:0:16}…"

  # --- 2f2) version stamp (survives rebuilds; lets you confirm which base
  #          version a build came from after a QwenWork update) ---
  python3 - "$dst/Contents/Resources/qwenwork-rtl-build.json" \
           "$display" "$SRC_VER" "$PATCH_VER" "$profile_arg" <<'PYEOF'
import json, sys, datetime
path, display, base_ver, patch_ver, profile = sys.argv[1:6]
with open(path, 'w', encoding='utf-8') as f:
    json.dump({
        'displayName': display,
        'baseVersion': base_ver,
        'patchVersion': patch_ver,
        'profile': 'shared' if profile == '-' else profile,
        'builtAt': datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
    }, f, indent=2, ensure_ascii=False)
PYEOF

  # --- 2g) ad-hoc sign ---
  log "امضای ad-hoc..."
  codesign --force --deep --sign - "$dst" 2>&1 | tail -1 || true
  xattr -cr "$dst" 2>/dev/null || true

  # --- 2h) verify ---
  log "راستی‌آزمایی..."
  if codesign -v "$dst" 2>&1; then
    log "codesign: OK"
  else
    warn "codesign: امضا تأیید نشد (اولین اجرا را با راست‌کلیک > Open انجام دهید)"
  fi

  if ! python3 - "$asar" "$profile_arg" "$display" "$tmp/profile.json" <<'PYEOF'
import struct, json, sys
asar, profile, display, profile_json = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
with open(asar, 'rb') as f:
    _a, _b, _c, d = struct.unpack('<IIII', f.read(16))
    hdr = json.loads(f.read(d).decode())
    aligned = (d + 3) // 4 * 4
    f.seek(16 + aligned)
    data = f.read()

def find(node, path):
    for part in path.strip('/').split('/'):
        node = node['files'][part]
    return node

def read(path):
    e = find(hdr, path)
    return data[int(e['offset']):int(e['offset']) + int(e['size'])].decode('utf-8', 'replace')

checks = []
html = read('/out/renderer/index.html')
checks.append(('RTL css در index.html', 'rtl-fa.css' in html, True))
checks.append(('RTL js در index.html', 'rtl-fa.js' in html, True))
checks.append(('نشانگر نمونه', display in html, True))
css = read('/out/renderer/rtl-fa.css')
checks.append(('فونت Vazirmatn', '@font-face' in css and 'Vazirmatn' in css, True))
js = read('/out/renderer/rtl-fa.js')
checks.append(('قانون RTL در JS', 'qwen-rtl-fa' in js, True))
main = read('/out/main/main.js')
checks.append(('آپدیت خودکار خاموش', 'qwenwork-rtl:auto-update-off' in main, True))

if profile == '-':
    checks.append(('پروفایل مشترک (بدون پچ userData)',
                   'QwenWorkRTL' not in main, True))
else:
    # patch_instance.py reports the constants lever it patched in profile.json
    # (symbol + new value), so the check does not re-derive anything.
    import json as _json
    prof = _json.load(open(profile_json))
    body = read(prof['file'])
    new_anchor = '%s="%s"' % (prof['symbol'], prof['value'])
    old_anchor = '%s="QwenWork"' % prof['symbol']
    checks.append(('پروفایل مستقل در constants (%s="%s")'
                   % (prof['symbol'], prof['value']),
                   new_anchor in body, True))
    checks.append(('انکر قدیمی پروفایل حذف شده', old_anchor not in body, True))
    checks.append(('ریشه SDK / سوکت IPC هم‌راستا',
                   prof['value'].lower() == profile.lower(), True))

    entry = read('/out/main/entry-app.js')
    checks.append(('پروفایل مستقل در entry', profile in entry, True))

checks.append(('نام برنامه متمایز (%s)' % display,
               ('return "%s";' % display) in read('/out/main/entry-app.js'), True))

failed = False
for name, ok, required in checks:
    tag = 'OK  ' if ok else ('FAIL' if required else 'SKIP')
    print('  %s  %s' % (tag, name))
    if not ok and required:
        failed = True
if failed:
    raise SystemExit(1)
PYEOF
  then
    warn "راستی‌آزمایی محتوا شکست خورد"
    rm -rf "$tmp"; return 1
  fi

  # --- 2i) asar internal hash integrity ---
  if ! python3 - "$asar" <<'PYEOF'
import struct, json, hashlib, sys
with open(sys.argv[1], 'rb') as f:
    _a, b, _c, d = struct.unpack('<IIII', f.read(16))
    hdr = json.loads(f.read(d).decode())
    base = 8 + b

def walk(node, prefix=''):
    for key, entry in node.get('files', {}).items():
        path = prefix + '/' + key
        if 'files' in entry:
            yield from walk(entry, path)
        else:
            yield path, entry

bad, total = [], 0
for path, entry in walk(hdr):
    if entry.get('unpacked') or 'link' in entry:
        continue
    total += 1
    integrity = entry.get('integrity')
    if not integrity:
        continue
    with open(sys.argv[1], 'rb') as f:
        f.seek(base + int(entry['offset']))
        chunk = f.read(int(entry['size']))
    if 'blocks' in integrity:
        bs = integrity.get('blockSize', 4194304)
        ok = all(hashlib.sha256(chunk[i:i + bs]).hexdigest() == h
                 for i, h in zip(range(0, len(chunk), bs), integrity['blocks']))
    else:
        ok = hashlib.sha256(chunk).hexdigest() == integrity['hash']
    if not ok:
        bad.append(path)

if bad:
    print('  هش نادرست:', *bad[:5], sep='\n  ')
    raise SystemExit(1)
print('  %d فایل packed — همه هش‌ها درست' % total)
PYEOF
  then
    warn "هش داخلی asar نادرست است"
    rm -rf "$tmp"; return 1
  fi

  rm -rf "$tmp"
  log "✅ $display آماده است"
  return 0
}

for spec in "${SPECS[@]}"; do
  IFS='|' read -r suffix ud_name display id_suffix scheme <<< "$spec"
  want "$suffix" || continue
  if build_one "$suffix" "$ud_name" "$display" "$id_suffix" "$scheme"; then
    BUILT+=("$display")
  else
    FAILED+=("$display")
  fi
done

# ---- 3) share skills + MCP config from the stock app -----------------------
# Each isolated instance has its own SDK root, which also holds skills and the
# MCP config. Without this step an RTL instance starts with only built-in
# skills and no MCP servers. Symlinks keep them in sync automatically.
echo
log "اشتراک اسکیلز و MCP از نسخه اصلی..."
if python3 "$SYNC_SHARED"; then
  log "اسکیلز و MCP هم‌رسان شد"
else
  warn "هم‌رسانی اسکیلز/MCP با هشدار تمام شد (ادامه می‌دهیم)"
fi

# ---- 4) summary -------------------------------------------------------------
echo
echo "══════════════════════════════════════════════════════════════"
if [[ ${#BUILT[@]} -gt 0 ]]; then
  echo " ✅ ساخته شد (${#BUILT[@]}):"
  for b in "${BUILT[@]}"; do echo "    /Applications/$b.app"; done
fi
if [[ ${#FAILED[@]} -gt 0 ]]; then
  echo " ❌ شکست خورد (${#FAILED[@]}):"
  for b in "${FAILED[@]}"; do echo "    $b"; done
fi
cat <<EOF

──────────────────────────────────────────────────────────────
 پروفایل‌ها:

 QwenWork-RTL    → پروفایل مشترک با QwenWork اصلی
                   (~/Library/Application Support/QwenWork)
                   همان اکانت و تنظیمات فعلی، بدون ورود مجدد.

 QwenWork-RTL-1…5 → هر کدام پروفایل مستقل:
                   ~/Library/Application Support/QwenWorkRTL1 … RTL5
                   ~/.qwenworkrtl1 … .qwenworkrtl5   (ریشه SDK)
                   /tmp/qwenworkrtl1-*.sock          (سوکت IPC)

 یعنی هر پنج نسخه با اکانت مستقل، همزمان و بدون تداخل.

──────────────────────────────────────────────────────────────
 نکته‌ها:

 • هر نسخه را یک‌بار باید وارد حساب شوید (پروفایل جداست).
 • اولین اجرا: راست‌کلیک > Open (امضا ad-hoc است).
 • آپدیت خودکار در همه نسخه‌ها خاموش شده تا پچ پاک نشود.
 • بعد از هر آپدیت QwenWork دوباره اجرا کنید:
     bash "$SCRIPT_DIR/patch-qwenwork-rtl.sh"

──────────────────────────────────────────────────────────────
 تست:

 • چت: بنویسید
     Hello this is English ولی این جمله فارسی است
   => همان پاراگراف راست‌چین + وزیرمتن، حتی با شروع انگلیسی.
   => پاراگراف کاملاً انگلیسی چپ‌چین می‌ماند.
   => بلوک کد چپ‌چین می‌ماند.

 • کامپوزر: تایپ فارسی => ورودی راست‌چین.
 • فایل .md/.txt فارسی => راست‌چین؛ فایل کد (.py/.ts) همیشه LTR.
 • کنسول DevTools:  [qwenwork-rtl] active v2.0.0
══════════════════════════════════════════════════════════════
EOF

[[ ${#FAILED[@]} -eq 0 ]] || exit 1
