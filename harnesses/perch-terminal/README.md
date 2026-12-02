# Perch Terminal

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **Perch Terminal** اعمال می‌کند: یک کپی مستقل در `/Applications/Perch Terminal RTL.app` می‌سازد، فونت متغیر وزیرمتن و موتور RTL (`payload/rtl-patch.js`) را داخل `app.asar` تزریق می‌کند، آپدیت خودکار نسخهٔ RTL را غیرفعال می‌کند و امضای ad-hoc می‌زند. کد، ترمینال xterm و ادیتورهای کد در حالت LTR و فونت مونواسپیس می‌مانند.

- برنامهٔ اصلی: `/Applications/Perch Terminal.app`
- خروجی RTL: `/Applications/Perch Terminal RTL.app`
- روش: `electron-asar`
- پروفایل: `مشترک با برنامهٔ اصلی (هم‌زمان اجرا نکنید)`
- وضعیت در این مخزن: نسخهٔ مستند: 2.5.11

## پیش‌نیازها

ابزارهای لازم: `bash`، `node`، `python3`، `ditto`، `codesign`، `plutil` (و برای تست payload اختیاری: Google Chrome headless).

## ساخت

روش پیشنهادی (همان کاری که CLI انجام می‌دهد):

```bash
./rtl-harness build perch-terminal --yes
```

اجرای مستقیم اسکریپت از ریشهٔ مخزن:

```bash
cd harnesses/perch-terminal
bash patch.sh
```

گزینه‌های مفید: `--check`، `--status`، `--keep`، `--no-verify`، `--force`.

## تأیید

```bash
./rtl-harness verify perch-terminal
cd harnesses/perch-terminal && bash patch.sh --check
```

## اجرا

ابتدا `/Applications/Perch Terminal.app` را ببندید، سپس:

```bash
open "/Applications/Perch Terminal RTL.app"
```

## بازگردانی / حذف

```bash
cd harnesses/perch-terminal && bash patch.sh --uninstall
```

## بعد از آپدیت upstream

بعد از هر آپدیت `Perch Terminal.app`، دوباره `./rtl-harness build perch-terminal --yes` را اجرا کنید. در صورت تمایل می‌توانید از `scripts/watcher.sh install` برای بررسی خودکار استفاده کنید.

## هشدارها

- پروفایل مشترک است؛ هم‌زمان با نسخهٔ اصلی اجرا نکنید.
- برای بازسازی `app.asar` حدود ۲.۵ گیگابایت فضای موقت نیاز است که پس از اتمام پاک می‌شود.

## فایل‌ها

- `patch.sh` — اسکریپت اصلی ساخت، بررسی، وضعیت و حذف (`make-rtl.sh` alias آن است)
- `payload/rtl-patch.js` و `payload/fonts/Vazirmatn-Variable.ttf` — موتور RTL و فونت وزیرمتن
- `scripts/repack-asar.js` و `scripts/extract-file.js` — ابزارهای `asar`
- `scripts/watcher.sh` و `scripts/watch.sh` — پایشگر اختیاری آپدیت
- `docs/` — مستندات معماری، کاربرد، تست و تاریخچه

## مرجع

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/USAGE.md`](docs/USAGE.md)
- [`../../docs/safety.md`](../../docs/safety.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
