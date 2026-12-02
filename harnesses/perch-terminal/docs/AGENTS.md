# AGENTS.md — راهنمای کار روی این پروژه

این ریپو یک **پچر** است: از `Perch Terminal.app` نصب‌شده، نسخهٔ `Perch Terminal RTL.app`
می‌سازد. کد اپ vendor نیست؛ چیزی «کامپایل» نمی‌شود.

## دستورهای اصلی

```bash
./patch.sh                 # ساخت + تست + نصب (۸ ثانیه)
./patch.sh --status        # نسخه‌ها: Perch / RTL / پچ
./patch.sh --check         # exit 0 = هم‌نسخه، 1 = قدیمی
./patch.sh --force         # ساخت مجدد اجباری
./tests/run-mock-test.sh   # ۳۲ assertion روی payload (Chrome headless)
./tests/app-mock-test.sh   # همان داخل اپ واقعی (preload + فونت asar)
./scripts/watcher.sh status|run|install|uninstall
```

## قاعده‌های تغییرناپذیر (اگر نقض شوند، اپ خراب می‌شود)

1. **`/Applications/Perch Terminal.app` را هرگز تغییر نده.** ساخت همیشه در
   `build/work` انجام و نتیجه `mv` می‌شود (باندل اصلی با App Management محافظت است).
2. **`CFBundleName` را عوض نکن** — Electron نام helper ها را از آن می‌سازد
   (`Unable to find helper app`). فقط `CFBundleDisplayName` و `CFBundleIdentifier`.
3. **`--mono` و `code/pre/xterm` را در payload دست نزن.** کد باید LTR و مونواسپیس بماند.
4. **پچ را idempotent نگه دار**: نشانه‌های `PERCH RTL PATCH` در preload/main و
   `data-perch-rtl*` در DOM؛ هیچ attribute خود اپ را overwrite نکن.
5. **تزریق فقط از `preload`** (نه `executeJavaScript`, نه پروکسی HTTP).
6. `payload/rtl-patch.js` باید هم در preload (با `require`) و هم به‌صورت اسکریپت
   ساده در تست Chrome کار کند — پس هیچ وابستگی خارجی/`import` اضافه نکن.

## جریان کار پیشنهادی

- تغییر در منطق RTL/فونت → `payload/rtl-patch.js` → `var VERSION` را بالا ببر →
  `./tests/run-mock-test.sh` → `./patch.sh --force` → `docs/CHANGELOG.md`.
- Perch آپدیت شد و ساخت با `could not hook the RTL payload` یا
  `anchor not found` شکست خورد → `build/patch-sources.js` را با کد جدید هم‌تراز کن
  (لنگرهای جدید اضافه کن؛ منطق استراتژی A/B را حفظ کن) و
  `docs/RESEARCH-NOTES.md` را به‌روز کن.
- تغییر در فایل‌های داخل آرشیو → `build/repack-asar.js` و بعد
  `build/verify-build.js` (یک `check` برای هر انتظار جدید).

## نکته‌های محیطی

- `ELECTRON_RUN_AS_NODE` را قبل از اجرای اپ unset کن (`env -u …`), وگرنه اپ
  به‌صورت Node بالا می‌آید و بی‌صدا بسته می‌شود.
- LaunchAgentها PATH حداقلی دارند؛ هر ابزار بیرونی باید مسیر صریح داشته باشد.
- برای دیدن خطاهای رندرر: `~/Library/Application Support/Perch AI Desktop/desktop-runtime.log`
  (فقط پیام‌های level ≥ 2 ذخیره می‌شوند → از `console.warn` با پیشوند استفاده کن).
- پروفایل پچ خودکار: `~/Library/Logs/perch-rtl-patch.log`.

## مستندات

`README.md` (نمای کلی) · `docs/ARCHITECTURE.md` (طراحی) · `docs/USAGE.md` (سناریوها) ·
`docs/TESTING.md` (تست‌ها) · `docs/RESEARCH-NOTES.md` (داخل Perch) · `docs/CHANGELOG.md`

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
