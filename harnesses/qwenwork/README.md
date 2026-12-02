# QwenWork

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **QwenWork** اعمال می‌کند: با پچ جراحی `app.asar` نسخهٔ `/Applications/QwenWork-RTL.app` (و در صورت نیاز تا ۵ نمونهٔ ایزولهٔ هم‌زمان `QwenWork-RTL-1` تا `5`) را می‌سازد، فونت وزیرمتن (۳ وزن) و تشخیص هوشمند RTL را تزریق می‌کند و آپدیت خودکار نسخهٔ RTL را غیرفعال می‌سازد.

- برنامهٔ اصلی: `/Applications/QwenWork.app`
- خروجی RTL: `/Applications/QwenWork-RTL.app`
- روش: `electron-asar-surgical`
- پروفایل: `مشترک با برنامهٔ اصلی به‌طور پیش‌فرض (هم‌زمان اجرا نکنید؛ حالت ایزوله با متغیر QWENWORK_RTL_BASE_PROFILE=isolated در دسترس است)`
- وضعیت در این مخزن: نسخهٔ مستند: 2.0.0

## پیش‌نیازها

ابزارهای لازم: `bash`، `node`، `python3`، `ditto`، `codesign`، `plutil`. macOS و Node.js 18+ برای CLI لازم است.

## ساخت

ساخت نسخهٔ اصلی RTL (پیش‌فرض در manifest):

```bash
./rtl-harness build qwenwork --yes
```

اجرای مستقیم برای ساخت فقط `QwenWork-RTL.app` یا ساخت همهٔ ۶ نسخه (`RTL` و `1..5`):

```bash
cd harnesses/qwenwork
bash patch-qwenwork-rtl.sh RTL   # فقط نسخهٔ اصلی RTL
bash patch-qwenwork-rtl.sh       # همهٔ ۶ نسخه
```

برای ایزوله‌سازی پروفایل `QwenWork-RTL` جهت اجرای هم‌زمان با نسخهٔ اصلی:

```bash
QWENWORK_RTL_BASE_PROFILE=isolated bash patch-qwenwork-rtl.sh RTL
```

## تأیید

```bash
./rtl-harness verify qwenwork
```

## اجرا

در حالت پیش‌فرض (`shared`) ابتدا `/Applications/QwenWork.app` را ببندید، سپس:

```bash
open "/Applications/QwenWork-RTL.app"
```

## بازگردانی / حذف

نسخهٔ اصلی دست‌نخورده می‌ماند. برای حذف، `/Applications/QwenWork-RTL.app` (و نمونه‌های `1..5` در صورت ساخت) را به سطل زباله ببرید.

## بعد از آپدیت upstream

بعد از هر آپدیت `QwenWork.app`، دوباره `./rtl-harness build qwenwork --yes` را اجرا کنید.

## هشدارها

- در حالت پیش‌فرض پروفایل با `QwenWork.app` مشترک است؛ هم‌زمان اجرا نکنید.
- نمونه‌های `1..5` پروفایل جداگانه (`~/Library/Application Support/QwenWorkRTL1..5`) و ریشهٔ SDK مستقل دارند.

## فایل‌ها

- `patch-qwenwork-rtl.sh` — اسکریپت اصلی ساخت
- `patch_asar.py`، `patch_instance.py`، `sync_shared.py` — ابزارهای پچ جراحی و ایزوله‌سازی
- `rtl-fa.js`، `rtl-fa.css`، `vazirmatn-*.woff2` — موتور RTL و فونت وزیرمتن

## مرجع

- [`../../docs/safety.md`](../../docs/safety.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
