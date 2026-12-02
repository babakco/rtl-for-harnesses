# به‌روزرسانی و بازسازی

## قاعدهٔ کلی

هر بار برنامهٔ اصلی آپدیت می‌شود، نسخهٔ RTL را **از نسخهٔ اصلی جدید** بازسازی
کنید. پچ‌ها روی نسخهٔ قدیمی نمی‌مانند؛ build از source app تازه شروع می‌شود.

```bash
# 1. برنامهٔ اصلی را آپدیت کنید
# 2. وضعیت را ببینید
./rtl-harness detect
./rtl-harness info <slug>

# 3. یک دستور: بستن نسخه‌های باز، build، verify، اجرا
./rtl-harness build <slug> --yes --relaunch

# یا جداگانه:
./rtl-harness build <slug> --yes
./rtl-harness verify <slug>
open "/Applications/<RTL>.app"
```

`--relaunch` در CLI پیاده شده و به اسکریپت هارنس پاس داده نمی‌شود؛ پس برای
همهٔ هارنس‌ها کار می‌کند. اگر برنامه به Apple Event جواب ندهد، `pkill` می‌زند؛
و فقط وقتی `verify` پاس شود اجرا می‌کند.

## version drift

`testedVersion` نسخه‌ای است که پروژهٔ منبع مستند کرده. `lastVerifiedVersion`
نسخه‌ای است که در این مخزن واقعاً build/verify شده. اگر نسخهٔ نصب‌شدهٔ شما
جدیدتر است، `detect` وضعیت `version-drift` را نشان می‌دهد.

این وضعیت:

- **هشدار** است، نه خطا؛
- مجوز خودکار برای تغییر selectorها یا regexها نیست؛
- اگر build موفق شد و `verify` پاس شد، می‌توانید در گزارش خودتان آن را
  به‌عنوان «تأیید محلی» ثبت کنید؛
- اگر build شکست خورد یا صفحه سفید شد، patch نیاز به به‌روزرسانی دارد.

## بعد از آپدیت هر خانواده

| خانواده | نکته |
|---|---|
| Electron asar | asar دوباره باز/بسته می‌شود؛ `ElectronAsarIntegrity` و امضا بازسازی شوند |
| Electron preload | مسیر preload و CSP را بررسی کنید؛ ممکن است نام فایل عوض شده باشد |
| Electron preload + پچ باینری (Antigravity) | preload و گیت `hasValidAuth` را از نسخهٔ تازه بسازید؛ اگر الگوی بایت عوض شد، `patch-region-bypass.py` با خطای واضح fail می‌کند. ترتیب امضا: اول `language_server`، بعد باندل |
| Framework asar (Codex) | integrity، entitlements و ترتیب امضا حساس است |
| Rust (Zed) | مخزن/تگ Zed ممکن است عوض شده باشد؛ runbook: `harnesses/zed/docs/upgrade-runbook.fa.md` |
| Tauri (Cline) | نسخهٔ 0.0.45 مبنای patch است؛ نسخهٔ جدید ممکن است patch جدید بخواهد |
| dylib (Copilot) | بعد از آپدیت، dylib باید دوباره تزریق و امضا شود |

## rollback

| وضعیت | کار |
|---|---|
| خروجی RTL خراب است | خروجی را به سطل زباله ببرید و دوباره build کنید |
| برنامهٔ اصلی خراب شده (Copilot) | `cd harnesses/github-copilot && bash uninstall.sh` |
| MiniMax/Kimi | `bash restore.sh` در پوشهٔ هارنس |
| Claude با `--install` | `bash patch-live.sh --restore` |
| پروفایل مشترک خراب شده | هر دو برنامه را ببندید؛ از backup پروفایل استفاده کنید |

## self-update

نسخه‌های RTL تلاش می‌کنند self-updater را خاموش کنند تا آپدیت upstream پچ را
پاک نکند. با این حال، رفتار هر برنامه متفاوت است:

- Freebuff: `FREEBUFF_DISABLE_UPDATE_CHECK=1` در `LSEnvironment` نسخهٔ RTL ست
  می‌شود و cache آپدیت هم `…-rtl` جدا می‌گیرد؛ بنابراین RTL خودش را آپدیت
  نمی‌کند. برنامهٔ اصلی را آپدیت کنید و rebuild بزنید.
- Antigravity: در نسخهٔ RTL، `dist/updater.js` داخل asar پچ می‌شود و
  `startAutoUpdateChecks` و `checkForUpdates` به no-op تبدیل می‌شوند؛ چون
  `electron-updater` نسخهٔ رسمی گوگل را دانلود و هنگام خروج نصب می‌کرد و هر دو
  پچ (RTL و منطقه) بی‌صدا پاک می‌شد. برای آپدیت، نسخهٔ اصلی را آپدیت کنید و
  `./rtl-harness build antigravity --yes` را دوباره اجرا کنید.
- اگر نسخهٔ RTL خودش را آپدیت کرد، `verify` را دوباره اجرا کنید.
- اگر `wrong-bundle-id` یا صفحه سفید دیدید، build را از نسخهٔ اصلی تکرار
  کنید.
- برای OpenCode، build پیش‌فرض فقط `OpenCode-RTL.app` است؛ RTL-2 را دستی
  و جداگانه بسازید.

## بعد از آپدیت macOS

- ممکن است امضای ad-hoc همچنان معتبر باشد؛ با `verify` چک کنید.
- اگر Gatekeeper سخت‌گیرتر شد، از System Settings اجازه بدهید.
- اگر Xcode CLT آپدیت شد، buildهای Zed/Cline را دوباره تست کنید.

## ثبت شواهد

بعد از هر بازسازی مهم، در `docs/verification.md` (یا گزارش محلی خودتان)
این موارد را ثبت کنید:

- تاریخ
- macOS version و معماری
- slug
- نسخهٔ source و output
- نتیجهٔ `verify`
- نتیجهٔ اجرای واقعی
- هشدارها/محدودیت‌ها

مسیر شخصی یا token ثبت نکنید.

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../AUTHORS.md)
