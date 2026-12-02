# AWS Quick (Amazon Quick)

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **Amazon Quick / AWS Quick** اعمال می‌کند: یک کپی مستقل در `/Applications/AWS Quick-RTL.app` می‌سازد، موتور RTL و فونت وزیرمتن (به صورت `data:` URI در `dist/renderer/index.html` داخل `app.asar`) را تزریق می‌کند، هش یکپارچگی `asar` را در `Info.plist` به‌روز می‌کند و امضای ad-hoc می‌زند.

- برنامهٔ اصلی: `/Applications/Amazon Quick.app`
- خروجی RTL: `/Applications/AWS Quick-RTL.app`
- روش: `electron-asar`
- پروفایل: `مشترک با برنامهٔ اصلی (هم‌زمان اجرا نکنید)`
- وضعیت در این مخزن: نسخهٔ مستند: 1.2.4759

## پیش‌نیازها

ابزارهای لازم: `python3`، `codesign`، `plutil`. macOS و Node.js 18+ برای CLI لازم است.

## ساخت

روش پیشنهادی (همان کاری که CLI انجام می‌دهد):

```bash
./rtl-harness build aws-quick --yes
```

اجرای مستقیم اسکریپت از ریشهٔ مخزن:

```bash
cd harnesses/aws-quick
python3 patch-aws-quick-rtl.py
```

بررسی بدون تغییر فایل‌ها:

```bash
cd harnesses/aws-quick
python3 patch-aws-quick-rtl.py --dry-run
```

## تأیید

```bash
./rtl-harness verify aws-quick
```

اسکریپت پس از بازسازی `app.asar` همهٔ فایل‌ها را با SHA-256 ثبت‌شده بررسی می‌کند و امضای `codesign` را می‌سنجد.

## اجرا

ابتدا `/Applications/Amazon Quick.app` را ببندید، سپس:

```bash
open "/Applications/AWS Quick-RTL.app"
```

## بازگردانی / حذف

```bash
cd harnesses/aws-quick
python3 patch-aws-quick-rtl.py --uninstall
```

## بعد از آپدیت upstream

بعد از هر آپدیت `Amazon Quick.app`، دوباره `./rtl-harness build aws-quick --yes` را اجرا کنید.

## هشدارها

- نام داخلی `CFBundleName` به دلیل کشف Helperهای Electron دست‌نخورده می‌ماند و فقط `CFBundleDisplayName` به `AWS Quick-RTL` تغییر می‌کند.
- کپی‌های قدیمی احتمالی (`Amazon Quick - RTL.app`، `AWS Quick - RTL.app`) هنگام اجرا پاکسازی می‌شوند.

## فایل‌ها

- `patch-aws-quick-rtl.py` — اسکریپت پچ، بررسی یکپارچگی `asar` و حذف
- `assets/vazirmatn-var.woff2` — فونت متغیر وزیرمتن

## مرجع

- [`../../docs/safety.md`](../../docs/safety.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
