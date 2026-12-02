# DeepAI Code

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **DeepAI Code** اعمال می‌کند: یک کپی مستقل در `/Applications/DeepAI Code RTL.app` می‌سازد و فونت وزیرمتن + تشخیص جهت هوشمند (حتی برای پاراگراف‌های شروع‌شده با لاتین/عدد) را به `app.asar` تزریق می‌کند. کد، ادیتور، ترمینال و diff در حالت LTR می‌مانند.

- برنامهٔ اصلی: `/Applications/DeepAI Code.app`
- خروجی RTL: `/Applications/DeepAI Code RTL.app`
- روش: `electron-asar`
- پروفایل: `مشترک با برنامهٔ اصلی (هم‌زمان اجرا نکنید)`
- وضعیت در این مخزن: نسخهٔ مستند: 0.3.56

## پیش‌نیازها

ابزارهای لازم: `bash`، `node`، `python3`، `codesign`، `plutil`. macOS و Node.js 18+ برای CLI لازم است.

## ساخت

روش پیشنهادی (همان کاری که CLI انجام می‌دهد):

```bash
./rtl-harness build deepai-code --yes
```

اجرای مستقیم اسکریپت از ریشهٔ مخزن:

```bash
cd harnesses/deepai-code
bash build.sh --no-launch
```

گزینه‌های بیشتر: `--check` (پیش‌پرواز)، `--status`، `--smoke`، `--force`، `--apply-update`.

## تأیید

```bash
./rtl-harness verify deepai-code
cd harnesses/deepai-code && node tools/verify.mjs --app "/Applications/DeepAI Code RTL.app"
```

## اجرا

ابتدا `/Applications/DeepAI Code.app` را ببندید، سپس:

```bash
open "/Applications/DeepAI Code RTL.app"
```

## بازگردانی / حذف

نسخهٔ اصلی دست‌نخورده می‌ماند. برای حذف، `/Applications/DeepAI Code RTL.app` را به سطل زباله ببرید.

## بعد از آپدیت upstream

بعد از هر آپدیت `DeepAI Code.app`، دوباره `./rtl-harness build deepai-code --yes` را اجرا کنید. اگر آپدیت در پس‌زمینه دانلود ولی نصب نشده باشد، از `./build.sh --apply-update` استفاده کنید.

## هشدارها

- پروفایل مشترک است و با نسخهٔ اصلی قفل تک‌نمونه‌ای دارد؛ هم‌زمان اجرا نکنید.
- برای جزئیات فنی و سناریوهای آزمون به `docs/` مراجعه کنید.

## فایل‌ها

- `build.sh` — اسکریپت ساخت، پیش‌پرواز و اعمال آپدیت
- `assets/rtl.js`، `assets/rtl.css`، `assets/fonts/` — موتور RTL و فونت وزیرمتن
- `tools/` — ابزارهای `preflight.mjs`، `patch-asar.mjs`، `verify.mjs`، `smoke.mjs` و غیره
- `tests/fixture.html` — آزمون چشمی ۱۰ سناریو
- `docs/` — مستندات ۷بخشی معماری، قوانین RTL، فونت، آپدیت، بازبینی و عیب‌یابی

## مرجع

- [`docs/01-architecture.md`](docs/01-architecture.md)
- [`docs/04-update-playbook.md`](docs/04-update-playbook.md)
- [`../../docs/safety.md`](../../docs/safety.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
