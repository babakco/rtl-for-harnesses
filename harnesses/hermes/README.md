# Hermes

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **Hermes** (`hermes-agent` Electron desktop, v0.23+) اعمال می‌کند: ۶ وزن/زیرمجموعه فونت وزیرمتن، قوانین CSS (`font-face.css` و `rtl.css`) و ناظر جهت پاراگراف (`rtl-direction.ts`) را به سورس دسکتاپ تزریق می‌کند تا هر بلوک دارای کاراکتر فارسی (حتی اگر با انگلیسی شروع شود) راست‌به‌چپ نمایش داده شود و کد در حالت LTR بماند.

- برنامهٔ اصلی: `/Applications/Hermes.app`
- خروجی RTL: `/Applications/Hermes-RTL.app`
- روش: `electron-source`
- پروفایل: `مشترک با برنامهٔ اصلی (هم‌زمان اجرا نکنید)`
- وضعیت در این مخزن: نسخهٔ مستند: 0.23.3

## پیش‌نیازها

ابزارهای لازم: `bash`، `python3`، `pnpm` (برای ساخت دسکتاپ از سورس `hermes-agent`)، `codesign`، `plutil`.

## ساخت

اعمال پچ روی درخت سورس `apps/desktop/src` (پیش‌فرض `$HOME/.hermes/hermes-agent/apps/desktop/src` یا مسیر دلخواه به عنوان آرگومان اول):

```bash
cd harnesses/hermes
bash apply-rtl.sh /path/to/hermes-agent/apps/desktop/src
```

سپس ساخت بسته با `pnpm` در مخزن سورس و تغییر شناسهٔ باندل با `retag-rtl.sh`:

```bash
bash retag-rtl.sh /Applications/Hermes-RTL.app
```

## تأیید

```bash
./rtl-harness verify hermes
```

برای تست ماتریس bidi با مرورگر:

```bash
cd harnesses/hermes/tests/bidi && bash run.sh
```

## اجرا

از اسکریپت `hermes-switch.sh` استفاده کنید تا هم‌زمان فقط یکی از دو نسخه باز باشد:

```bash
bash harnesses/hermes/hermes-switch.sh rtl
```

## بازگردانی / حذف

سورس رسمی در `~/.hermes/hermes-agent` نباید مستقیماً پچ شود؛ روی کلون جداگانه بسازید و برای حذف، `/Applications/Hermes-RTL.app` را به سطل زباله ببرید.

## بعد از آپدیت upstream

پس از آپدیت `hermes-agent`، کلون کاری را همگام‌سازی کرده و `apply-rtl.sh` و `retag-rtl.sh` را دوباره اجرا کنید. جزئیات لنگرها در [`PATCH-SPEC.md`](PATCH-SPEC.md) است.

## هشدارها

- پروفایل `~/.hermes` و `~/Library/Application Support/Hermes` مشترک است؛ هم‌زمان با نسخهٔ اصلی اجرا نکنید.
- برای انتخاب مسیر سورس هنگام استفاده از `apply-rtl.sh`، آرگومان اول را بدهید.

## فایل‌ها

- `apply-rtl.sh` — اعمال‌کنندهٔ idempotent پچ روی `apps/desktop/src`
- `retag-rtl.sh` — تغییر `CFBundleIdentifier` و بازامضای باندل خروجی
- `hermes-switch.sh` — سوییچر بین `main` و `rtl`
- `font-face.css`، `rtl.css`، `rtl-direction.ts`، `fonts/` — دارایی‌های فونت و جهت
- `PATCH-SPEC.md`، `TROUBLESHOOTING.md`، `CHANGELOG.md`، `README.en.md` — مستندات منبع

## مرجع

- [`README.en.md`](README.en.md)
- [`PATCH-SPEC.md`](PATCH-SPEC.md)
- [`../../docs/safety.md`](../../docs/safety.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
