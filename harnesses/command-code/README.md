# Command Code

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **Command Code** اعمال می‌کند: یک کپی مستقل در `/Applications/Command Code-RTL.app` با شناسهٔ باندل `ai.commandcode.desktop.rtl` و `userData` جداگانه (`Command Code-RTL`) می‌سازد و موتور RTL به‌همراه فونت وزیرمتن (به صورت `data:` URI) را به `Contents/Resources/app/out/renderer/index.html` تزریق می‌کند.

- برنامهٔ اصلی: `/Applications/Command Code.app`
- خروجی RTL: `/Applications/Command Code-RTL.app`
- روش: `electron-unpacked`
- پروفایل: `جدا (امکان اجرای هم‌زمان دارد)`
- وضعیت در این مخزن: نسخهٔ مستند: 0.1.63

## پیش‌نیازها

ابزارهای لازم: `python3`، `codesign`، `plutil`. macOS و Node.js 18+ برای CLI لازم است.

## ساخت

روش پیشنهادی (همان کاری که CLI انجام می‌دهد):

```bash
./rtl-harness build command-code --yes
```

اجرای مستقیم اسکریپت از ریشهٔ مخزن:

```bash
cd harnesses/command-code
python3 patch-command-code-rtl.py
```

بررسی بدون تغییر فایل‌ها:

```bash
cd harnesses/command-code
python3 patch-command-code-rtl.py --dry-run
```

## تأیید

```bash
./rtl-harness verify command-code
```

## اجرا

```bash
open "/Applications/Command Code-RTL.app"
```

## بازگردانی / حذف

```bash
cd harnesses/command-code
python3 patch-command-code-rtl.py --uninstall
```

## بعد از آپدیت upstream

بعد از هر آپدیت `Command Code.app`، دوباره `./rtl-harness build command-code --yes` را اجرا کنید.

## هشدارها

- چون پروفایل جدا (`Command Code-RTL`) دارد، تنظیمات و ورود اولیه در نسخهٔ RTL مستقل است.
- نام `CFBundleName` برای پیداشدن Helperهای Electron حفظ شده است.

## فایل‌ها

- `patch-command-code-rtl.py` — اسکریپت پچ، ایزوله‌سازی پروفایل و حذف
- `assets/vazirmatn-var.woff2` — فونت متغیر وزیرمتن

## مرجع

- [`../../docs/safety.md`](../../docs/safety.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
