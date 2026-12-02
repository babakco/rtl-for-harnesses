# راهنمای استفاده

مسیر پروژه: `harnesses/perch-terminal`
همهٔ دستورها از همین پوشه اجرا می‌شوند.

---

## ۱. سناریوها

### الف) اولین بار / بعد از هر آپدیت Perch (دستی)

```bash
cd "harnesses/perch-terminal"
./patch.sh
```

خروجی موفق:

```
▸ Perch 2.5.7 → Perch Terminal RTL (patch 1.1.0)
…
  ok   payload matches the project file  — 694740dd666d0c55
  ok   preload hooked  — appended require
  ok   auto-update disabled  — yes
  …
19/19 checks passed

✓ Perch Terminal RTL 2.5.7 is ready
```

اگر RTL از قبل هم‌نسخه باشد: `already up to date (use --force to rebuild anyway)`.

### ب) خودکار (توصیه‌شده — این‌طور نصب شده است)

LaunchAgent `com.perchai.rtl-watch` هر ۱۰ دقیقه یک `--check` ارزان اجرا می‌کند و
اگر Perch آپدیت شده باشد و هیچ نسخه‌ای باز نباشد، خودش نسخه RTL را می‌سازد و
نوتیفای می‌دهد.

```bash
./scripts/watcher.sh status                 # وضعیت job
./scripts/watcher.sh run                    # یک بازبینی فوری
./scripts/watcher.sh run --force            # ساخت مجدد فوری
./scripts/watcher.sh install                # نصب/به‌روزرسانی
./scripts/watcher.sh uninstall              # حذف
tail -f ~/Library/Logs/perch-rtl-patch.log  # لاگ
```

رفتار:

| حالت | کار |
|------|-----|
| هم‌نسخه | هیچ کاری نمی‌کند (بدون نوتیفای) |
| Perch باز است | صبر می‌کند تا بسته شود |
| نسخه جدید | ساخت + نصب + نوتیفای «Perch RTL آماده است» |
| ساخت شکست خورد | نسخه را «ناموفق» علامت می‌زند، نوتیفای خطا، تا نسخهٔ بعدی تلاش نمی‌کند |

### ج) بعد از آپدیت Perch، بدون صبر کردن

```bash
./patch.sh --force
```

---

## ۲. همهٔ سوئیچ‌ها

| سوئیچ | کار |
|-------|-----|
| `./patch.sh` | ساخت + تست payload + نصب (اگر هم‌نسخه باشد سریع رد می‌شود) |
| `--force` | ساخت مجدد، حتی اگر نسخه‌ها یکی باشند |
| `--keep` | فقط ساخت؛ خروجی در `build/work/Perch Terminal RTL.app` می‌ماند، نصب نمی‌شود |
| `--no-verify` | رد کردن تست headless Chrome (سریع‌تر، بدون Chrome هم کار می‌کند) |
| `--check` | کد خروج ۰ = هم‌نسخه، ۱ = قدیمی/نصب‌نشده (مناسب اسکریپت) |
| `--status` | جدول نسخه‌ها: Perch، RTL، پچ، زمان ساخت، متادیتای داخل اپ |
| `--uninstall` | حذف `/Applications/Perch Terminal RTL.app` و state محلی |
| `--quiet` | فقط خطاها (استفادهٔ watcher) |
| `--src PATH` | منبع دیگر (پیش‌فرض `/Applications/Perch Terminal.app`) |
| `--dest PATH` | مقصد دیگر (پیش‌فرض `/Applications/Perch Terminal RTL.app`) |
| `-h, --help` | خلاصهٔ دستورها |

متغیرهای محیطی هم معادل دارند: `SRC_APP`، `DEST_APP`، `BUNDLE_ID`.

---

## ۳. وضعیت و بررسی

```bash
./patch.sh --status
```

```
installed Perch        : 2.5.7  (/Applications/Perch Terminal.app)
RTL copy               : 2.5.7  (2.5.7)
patch payload          : 1.1.0  (…/payload/rtl-patch.js)
patch inside RTL app   : 1.1.0
built at               : 2026-11-07T20:31:37Z
state                  : up to date
```

بررسی کامل باندل نصب‌شده (۱۹ چک):

```bash
node build/verify-build.js --app "/Applications/Perch Terminal RTL.app" \
     --expect-version 2.5.7 --payload payload/rtl-patch.js
```

---

## ۴. اجرای اپ

- از Finder / Launchpad / Spotlight: **Perch Terminal RTL**
- از ترمینال:

```bash
env -u ELECTRON_RUN_AS_NODE open -a "/Applications/Perch Terminal RTL.app"
```

> اگر `ELECTRON_RUN_AS_NODE` در محیط شما ست باشد (بعضی هارنس‌های هوشمند آن را
> ست می‌کنند)، اپ در حالت Node اجرا و بی‌درنگ بسته می‌شود. `env -u` مشکل را حل می‌کند.

**همزمان با نسخهٔ اصلی باز نکنید**: پروفایل و single-instance lock مشترک است؛
نسخهٔ دوم بی‌صدا بسته می‌شود.

برای بستن، از خود اپ (⌘Q) استفاده کنید. اگر لازم شد از ترمینال ببندید:

```bash
osascript -e 'tell application id "app.perchai.desktop.rtl" to quit'
```

`pkill` روی اپ‌های Electron همیشه فوری جواب نمی‌دهد (helper ها ممکن است بمانند).

---

## ۵. به‌روزرسانی خود پچ (تغییر کد پچ)

اگر `payload/rtl-patch.js` را تغییر دادید یا نسخهٔ پچ را بالا بردید:

```bash
./patch.sh --force
```

`--check` و watcher به `patchVersion` هم نگاه می‌کنند، پس تغییر payload خودش
«نیاز به ساخت مجدد» تشخیص داده می‌شود.

---

## ۶. حذف / بازگشت

```bash
./patch.sh --uninstall                       # حذف نسخه RTL
./scripts/watcher.sh uninstall               # حذف پچ خودکار
```

هیچ‌کدام به `/Applications/Perch Terminal.app` یا داده‌های Perch
(`~/Library/Application Support/Perch AI Desktop`) دست نمی‌زنند.

---

## ۷. مسیرهای مهم

| مسیر | چیست |
|------|------|
| `/Applications/Perch Terminal.app` | اصل (هرگز تغییر نمی‌کند) |
| `/Applications/Perch Terminal RTL.app` | خروجی پچ |
| `build/work/` | محل موقت ساخت (خودکار پاک می‌شود) |
| `.patch-state.json` | آخرین ساخت موفق (نسخه منبع/پچ/زمان) |
| `.watcher-state.json` | فقط اگر ساخت اخیر شکست خورده باشد |
| `~/Library/Application Support/Perch AI Desktop/` | پروفایل مشترک Perch (تنظیمات، لاگ `desktop-runtime.log`) |
| `~/Library/Logs/perch-rtl-patch.log` | لاگ پچ خودکار |
| `~/Library/LaunchAgents/com.perchai.rtl-watch.plist` | LaunchAgent پچ خودکار |

---

## ۸. عیب‌یابی سریع

| نشانه | علت / راه‌حل |
|-------|--------------|
| `Perch Terminal is running — quit both copies first` | نسخه اصلی یا RTL باز است؛ ببندید. |
| اپ ساخته می‌شود ولی فونت/RTL نیست | در لاگ Perch باید `[perch-rtl] ready v1.1.0 font=Vazirmatn …` باشد. اگر نبود، preload قلاب نشده؛ `node build/verify-build.js --app …` را ببینید. |
| `could not hook the RTL payload` | ساختار preload/main در نسخه جدید Perch عوض شده؛ `build/patch-sources.js` را به‌روز کنید (docs/ARCHITECTURE.md §۴). |
| `already up to date` ولی می‌دانید نسخه عوض شده | `--status` را ببینید؛ اگر متادیتا قدیمی است `--force`. |
| گلولهٔ `✗ node is required` | PATH؛ اسکریپت خودش `/opt/homebrew/bin` و… را اضافه می‌کند، ولی node باید نصب باشد. |
| `cannot remove the previous … (App Management)` | اپ RTL را از Finder به سطل زباله ببرید و دوباره اجرا کنید. |
| نوتیفای «ساخت پچ ناموفق بود» | `~/Library/Logs/perch-rtl-patch.log`؛ بعد از رفع، `./scripts/watcher.sh run --force`. |

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
