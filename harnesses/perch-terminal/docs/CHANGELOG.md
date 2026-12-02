# تغییرات پچ

نسخه‌گذاری: `patchVersion` در `payload/rtl-patch.js` (`var VERSION = "…"`) منبع
حقیقت است و `patch.sh` آن را می‌خواند؛ متادیتای داخل اپ (`dist-electron/rtl-patch.json`)
هم همان را ثبت می‌کند.

---

## 1.2.1 — 2026-11-23

**سازگاری با Perch 2.5.10**

- Perch 2.5.10 بدون تغییر در لنگرها ساخته شد؛ استراتژی inline (پری‌لود سندباکس‌شده)
  همان‌طور کار می‌کند و `patch-sources.js` نیازی به به‌روزرسانی نداشت.

**رفع باگ — اپ RTL اجرا نمی‌شد**

- اگر Perch از یک DMG دانلودشده نصب شده باشد، `ditto` صفت توسعه‌یافتهٔ
  `com.apple.quarantine` را به کپی کاری منتقل می‌کند. نسخهٔ RTL امضای ad-hoc دارد،
  پس macOS هنگام اجرا آن را بی‌درنگ با `SIGKILL` می‌کشت: پیام `Killed: 9` و
  **هیچ خطی** در `desktop-runtime.log` (چون اپ هرگز بالا نمی‌آمد). همین اتفاق باعث
  می‌شد `tests/app-mock-test.sh` هم FAILED بدهد.
- `patch.sh` حالا قرنطینه را بلافاصله بعد از `ditto` و **قبل از امضا** پاک می‌کند،
  و بعد از نصب هم اگر صفت باقی مانده باشد با پیام روشن شکست می‌خورد (قبلاً
  `xattr -dr … || true` خطا را بی‌صدا می‌بلعید).
- `build/verify-build.js`: چک جدید «نبود attribute قرنطینه» (حالا ۱۹ چک).

**تست‌شده**

- `tests/run-mock-test.sh`: **32/32**.
- `tests/app-mock-test.sh` داخل اپ واقعی: **32/32**، `TITLE RTL-TEST-OK`،
  `[perch-rtl] ready v1.2.1 font=Vazirmatn blocks=16 fields=2`.
- `verify-build.js` روی باندل نصب‌شده: **19/19**.

## 1.2.0 — 2026-11-17

**سازگاری با Perch 2.5.9**

- Perch 2.5.9 پری‌لود رندرر را با `webPreferences.sandbox: true` اجرا می‌کند. در
  preload سندباکس‌شده `require("./rtl-patch.js")` با
  `module not found: ./rtl-patch.js` شکست می‌خورد و پچ در اپ واقعی هیچ کاری نمی‌کرد
  (تست Chrome سبز بود چون آنجا payload مستقیماً لود می‌شود).
- استراتژی اصلی تزریق حالا **inline** است: `build/patch-sources.js` خود payload و
  فونت Vazirmatn (base64) را داخل `dist-electron/preload.js` می‌نویسد، پس هیچ
  `require`ی لازم نیست. استراتژی‌های قبلی (`require` و `rtl-loader.js`) به‌عنوان
  fallback باقی مانده‌اند.
- `patch.sh` مسیر payload و فونت را با `--payload`/`--font` به `patch-sources.js`
  می‌دهد (قبلاً نمی‌داد، پس استراتژی inline هرگز انتخاب نمی‌شد).
- `build/verify-build.js` نوع قلاب را گزارش می‌کند: `inline payload + base64 font`.

**تست‌شده**

- `tests/app-mock-test.sh` (داخل اپ واقعی، preload + فونت asar): همهٔ ۳۲ assertion
  PASS، از جمله RTL پاراگراف فارسی، فونت Vazirmatn، منوها، جدول، `<select>` و
  پیش‌نمایش `.md`.

## 1.1.0 — 2026-11-07

**افزوده**

- `patch.sh` به‌جای `make-rtl.sh` (که حالا alias است): `--check`, `--status`,
  `--keep`, `--force`, `--no-verify`, `--quiet`, `--uninstall`, `--src`, `--dest`.
- متادیتای ساخت داخل `app.asar` (`dist-electron/rtl-patch.json`): نسخهٔ Perch منبع،
  نسخهٔ پچ، زمان ساخت، هش SHA-256 payload → پایهٔ `--check` و `--status`.
- `build/verify-build.js`: ۱۸ بررسی روی باندل نصب‌شده (ساختار آرشیو، فایل‌ها،
  قلاب preload، آپدیت، متادیتا، امضا). در هر ساخت خودکار اجرا می‌شود.
- تست payload به‌صورت گیت ساخت: `patch.sh` قبل از نصب، `run-mock-test.sh --quiet`
  را اجرا می‌کند و اگر شکست بخورد چیزی نصب نمی‌شود.
- پچ خودکار: `scripts/watch.sh` + `scripts/watcher.sh` (LaunchAgent
  `com.perchai.rtl-watch`، هر ۱۰ دقیقه، فقط وقتی Perch بسته است، با نوتیفای و
  محافظت از حلقهٔ خطا).
- `build/patch-sources.js` بازنویسی شد: چند لنگر برای نسخه‌های مختلف Perch،
  استراتژی دوم تزریق (`rtl-loader.js` + تغییر `webPreferences.preload`)، کشف
  خودکار نام فایل preload از `main.js`، گزارش JSON، و `node --check` روی خروجی.
- پشتیبانی از `<select>` بومی: `dir="rtl"` روی گزینه‌های فارسی و روی کنترل بر اساس
  مقدار انتخاب‌شده (به‌روزرسانی با رویداد change/input).
- PATH اصلاح شد تا `patch.sh`/watcher تحت launchd هم `node` را پیدا کنند.
- مستندات: `README`, `docs/ARCHITECTURE`, `docs/USAGE`, `docs/TESTING`,
  `docs/RESEARCH-NOTES`, `docs/CHANGELOG`, `AGENTS.md`.

**اصلاح**

- payload دیگر با `!document.documentElement` در زمان preload زودتر از موعد
  خارج نمی‌شود (باگ: پچ در اپ واقعی هیچ کاری نمی‌کرد؛ در Chrome تست شده بود
  چون script بعد از پارس صفحه اجرا می‌شد).
- `dataStart` در خواندن asar (یک بایت جابه‌جایی): حالا `8 + headerBufLen` است،
  بدون padding اضافه.
- `integrity.hash` برای فایل‌های بزرگ‌تر از یک بلاک (main.js) درست محاسبه می‌شود
  (هش کل فایل، نه هش بلاک اول).
- تشخیص «اپ در حال اجراست» با `pgrep` روی مسیر `Contents/MacOS/` هر دو کپی
  (قبلاً می‌توانست خودش را تشخیص ندهد یا helper ها را از دست بدهد).

## 1.0.0 — 2026-11-07

- نسخهٔ اول: کپی اپ، تزریق `rtl-patch.js` در `preload.js`، بازسازی بایتی
  `app.asar` با self-check، تغییر `CFBundleDisplayName`/`CFBundleIdentifier`،
  حذف `ElectronAsarIntegrity`، امضای ad-hoc با entitlements اصلی،
  خاموش‌کردن آپدیت خودکار.
- payload: وزیرمتن متغیر با `@font-face` data-URI + override متغیرهای CSS،
  تشخیص «هر بلوک با ≥۱ کاراکتر فارسی → RTL» برای بلوک‌ها/برگ‌ها/فیلدها،
  استثنای کد و ترمینال، MutationObserver برای پاسخ استریمی.
- تست: ۳۲ assertion در Chrome headless + همان تست داخل اپ (`app-mock-test.sh`).

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
