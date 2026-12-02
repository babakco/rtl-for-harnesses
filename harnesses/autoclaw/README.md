# AutoClaw

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **AutoClaw** اعمال می‌کند: هر پاراگراف در کادر تایپ، پاسخ‌ها و پیش‌نمایش فایل‌های Markdown که حتی یک حرف فارسی داشته باشد راست‌به‌چپ می‌شود؛ کد، نمایشگر سورس، فرمول و ترمینال در حالت LTR و فونت مونواسپیس می‌مانند.

- برنامهٔ اصلی: `/Applications/AutoClaw2.app`
- خروجی RTL: `/Applications/AutoClaw-RTL.app`
- روش: `electron-unpacked`
- پروفایل: `مشترک با برنامهٔ اصلی (هم‌زمان اجرا نکنید)`
- وضعیت در این مخزن: نسخهٔ مستند: 2.6.1

## پیش‌نیازها

ابزارهای لازم: `bash`، `python3`، `ditto`، `codesign`، `plutil`. macOS و Node.js 18+ برای CLI لازم است.

## ساخت

روش پیشنهادی (همان کاری که CLI انجام می‌دهد):

```bash
./rtl-harness build autoclaw --yes
```

اجرای مستقیم اسکریپت از ریشهٔ مخزن:

```bash
cd harnesses/autoclaw
bash patch-autoclaw-rtl.sh
```

ساخت بدون نصب در `/Applications` (خروجی در `./build`):

```bash
cd harnesses/autoclaw
bash patch-autoclaw-rtl.sh --no-install
```

## تأیید

```bash
./rtl-harness verify autoclaw
cd harnesses/autoclaw && bash patch-autoclaw-rtl.sh --check
```

## اجرا

ابتدا `/Applications/AutoClaw2.app` را ببندید، سپس:

```bash
open "/Applications/AutoClaw-RTL.app"
```

## بازگردانی / حذف

نسخهٔ اصلی دست‌نخورده می‌ماند. برای حذف یا بازگردانی:

```bash
cd harnesses/autoclaw && bash patch-autoclaw-rtl.sh --uninstall
```

## بعد از آپدیت upstream

بعد از هر آپدیت `AutoClaw2.app`، دوباره `./rtl-harness build autoclaw --yes` را اجرا کنید.

## هشدارها

- پروفایل `~/Library/Application Support/AutoClaw-oversea-official` بین نسخهٔ اصلی و RTL مشترک است؛ هم‌زمان اجرا نکنید.
- طرح URL `zwork://` برای بازگشت OAuth حفظ شده است.

## فایل‌ها

- `patch-autoclaw-rtl.sh` — اسکریپت اصلی ساخت، بررسی و حذف
- `payload/autoclaw-rtl.js` — موتور تشخیص جهت
- `payload/autoclaw-rtl.css` — فونت وزیرمتن و قوانین RTL
- `payload/fonts/vazirmatn-var.woff2` — فونت متغیر وزیرمتن
- `README.en.md` — مستندات انگلیسی منبع

## مرجع

- [`README.en.md`](README.en.md)
- [`../../docs/safety.md`](../../docs/safety.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
