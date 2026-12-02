# Google Antigravity

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **Google Antigravity** اعمال می‌کند. کد، ترمینال و فرمول‌ها در حالت LTR می‌مانند و متن فارسی/عربی RTL می‌شود.

به‌صورت پیش‌فرض یک پچ دوم هم اعمال می‌شود: **رفع محدودیت مکان/اهلیت** روی
`Contents/Resources/bin/language_server` نسخهٔ کپی، تا ورود با اکانت گوگل در
کشورهای تحریم‌شده به «User location is not supported» یا «Unable to verify
account eligibility» نخورد. برنامهٔ اصلی در هر دو حالت دست‌نخورده می‌ماند.

- برنامهٔ اصلی: `/Applications/Antigravity.app`
- خروجی RTL: `/Applications/Antigravity RTL.app`
- روش: `electron-asar-preload`
- پروفایل: `مشترک با برنامهٔ اصلی (هم‌زمان اجرا نکنید)`
- وضعیت در این مخزن: نسخهٔ مستند: 2.32.1؛ آخرین تأیید در این مخزن: 2.32.1

## پیش‌نیازها

ابزارهای لازم: `node`، `npx`، `python3`، `rsync`، `codesign`، `plutil`. macOS و Node.js 18+ برای CLI لازم است.

## ساخت

روش پیشنهادی (همان کاری که CLI انجام می‌دهد):

```bash
./rtl-harness build antigravity --yes
```

اجرای مستقیم اسکریپت از ریشهٔ مخزن:

```bash
cd harnesses/antigravity
bash tools/apply-rtl-patch.sh --no-launch
```

اگر می‌خواهید فقط برنامه و دستور را ببینید و هیچ فایلی تغییر نکند:

```bash
./rtl-harness build antigravity --dry-run
```

اگر فقط نسخهٔ راست‌چین می‌خواهید و پچ منطقه را نمی‌خواهید:

```bash
cd harnesses/antigravity
bash tools/apply-rtl-patch.sh --no-launch --no-region-bypass
```

## رفع محدودیت مکان و ورود (Region bypass)

Antigravity پیش از چسباندن توکن OAuth، یک بولی به نام `hasValidAuth` را در
`language_server` بررسی می‌کند. اگر گوگل اکانت را برای منطقهٔ فعلی واجد شرایط
نداند، این بولی `false` می‌ماند و برنامه در صفحهٔ ورود/اهلیت متوقف می‌شود.
اسکریپت `tools/patch-region-bypass.py` تنها همان یک گیت ماشین‌کد را بازنویسی
می‌کند:

```text
arm64 : ldrb w3,[x0,#8] ; tbz w3,#0,skip   ->  mov w3,#1 ; strb w3,[x0,#8]
x86_64: cmp byte [rax+8],0 ; je short      ->  mov byte [rax+8],1 ; nop ; nop
```

نتیجه: توکن همیشه ضمیمه می‌شود و صفحهٔ «User location is not supported for the
API use» / «Unable to verify account eligibility» رد می‌شود.

- فقط فایل داخل `/Applications/Antigravity RTL.app` تغییر می‌کند؛ برنامهٔ اصلی
  و امضای آن دست‌نخورده است.
- پچ idempotent است: اجرای دوباره چیزی را دوباره اعمال نمی‌کند.
- اگر الگوی بایت در نسخهٔ جدید پیدا نشود یا یکتا نباشد، اسکریپت **fail** می‌کند
  و حدس نمی‌زند.
- منبع تکنیک: همان گیت بایتی که پچرهای فعال و متن‌باز Antigravity 2.x استفاده
  می‌کنند —
  [`dalroot/antigravity-cleaner`](https://github.com/dalroot/antigravity-cleaner)،
  [`QNIX-Dev/eligibility-antigravity-patcher`](https://github.com/QNIX-Dev/eligibility-antigravity-patcher)،
  [`DrAmir0240/Antigravity-Patcher`](https://github.com/DrAmir0240/Antigravity-Patcher) و
  [`FTZ-OPUS/antigravity-macos-patcher`](https://github.com/FTZ-OPUS/antigravity-macos-patcher).
  این هارنس هیچ باینری خارجی دانلود یا اجرا نمی‌کند؛ فقط همان ۸ بایت را
  بازنویسی می‌کند.

بررسی وضعیت پچ:

```bash
cd harnesses/antigravity
python3 tools/patch-region-bypass.py --app "/Applications/Antigravity RTL.app" --check
```

> ⚠️ این کار «محدودیت منطقه‌ای سرویس» را دور می‌زند و ممکن است خلاف شرایط
> استفادهٔ Google باشد. مسئولیت استفاده با شماست. اگر شبکهٔ شما هم به
> `accounts.google.com` / `*.googleapis.com` دسترسی ندارد، پچ باینری کافی
> نیست؛ از لانچر پروکسی پایین استفاده کنید.

## اجرا از طریق پروکسی (اختیاری)

اگر VPN/پروکسی محلی دارید (Clash، V2Ray، Hiddify و…) و نمی‌خواهید TUN را
روشن کنید، برنامه را با متغیرهای محیطی و سوییچ Chromium اجرا کنید:

```bash
cd harnesses/antigravity
bash tools/launch-rtl.sh --proxy socks5://127.0.0.1:10808
bash tools/launch-rtl.sh --proxy http://127.0.0.1:7890
```

بدون `--proxy` همان `open "/Applications/Antigravity RTL.app"` انجام می‌شود.
لانچر هم `language_server` (که پروکسی سیستم را نادیده می‌گیرد) و هم رابط
Electron را از همان مسیر عبور می‌دهد.

## تأیید

```bash
./rtl-harness verify antigravity
```

این دستور وجود خروجی، `CFBundleIdentifier` مورد انتظار (`com.google.antigravity.rtl`)، امضای ad-hoc و تست نحوی/تست خود هارنس را بررسی می‌کند. برای بررسی دستی نسخه:

```bash
plutil -extract CFBundleShortVersionString raw -o - "/Applications/Antigravity RTL.app/Contents/Info.plist"
```

## تست

```bash
./rtl-harness test antigravity
```

## اجرا

```bash
open "/Applications/Antigravity RTL.app"
```

## بازگردانی / حذف

برنامهٔ اصلی دست نخورده است. برای بازگردانی، فقط خروجی RTL را به سطل زباله ببرید: `/Applications/Antigravity RTL.app`.

## بعد از آپدیت برنامهٔ اصلی

برنامهٔ اصلی را به‌روزرسانی کنید، آن را ببندید و همان دستور ساخت را دوباره اجرا کنید. پچ‌ها از نسخهٔ اصلی بازسازی می‌شوند تا نسخهٔ قدیمی روی نسخهٔ جدید باقی نماند. اگر اسکریپت نسخه را رد کرد، `testedVersion` و README همین هارنس را بررسی کنید. اگر آپدیت، الگوی بایت `language_server` را عوض کند، `patch-region-bypass.py` با خطای واضح متوقف می‌شود؛ در آن صورت نسخهٔ پچرهای مرجع (بخش Region bypass) را بررسی کنید.

**آپدیت خودکار در نسخهٔ RTL عمداً خاموش است.** بدون این کار،
`electron-updater` نسخهٔ رسمی گوگل را دانلود و هنگام خروج نصب می‌کرد و هر دو پچ
(RTL و منطقه) بی‌صدا پاک می‌شدند. برای آپدیت، ابتدا نسخهٔ اصلی را آپدیت کنید و
بعد build را دوباره اجرا کنید.

## هشدارها

پروفایل Antigravity مشترک است؛ هم‌زمان اجرا نکنید. پچ RTL به‌صورت preload hook + CSS عمل می‌کند و کد/ترمینال/فرمول را LTR نگه می‌دارد. پچ منطقه یک باینری را در نسخهٔ کپی تغییر می‌دهد و سپس کل باندل ad-hoc امضا می‌شود؛ برنامهٔ اصلی و امضای گوگل آن دست‌نخورده است.

**پروفایل مشترک:** هم‌زمان با برنامهٔ اصلی اجرا نکنید؛ دو instance می‌توانند داده یا قفل فایل را خراب کنند.

**شرایط استفاده:** دور زدن محدودیت منطقه‌ای ممکن است خلاف شرایط استفادهٔ Google باشد. این مخزن هیچ کلید، توکن یا اکانتی را ذخیره نمی‌کند.

## فایل‌ها

- `tools/apply-rtl-patch.sh` — نقطهٔ ورود (RTL + منطقه)
- `tools/patch-region-bypass.py` — پچ `hasValidAuth=true` روی `language_server`
- `tools/launch-rtl.sh` — اجرای RTL با پروکسی محلی (بدون TUN)
- `assets/` — CSS و injector راست‌چین
- `tests/` — تست‌های hook، CSS، injector و پچ منطقه
- `docs/reference.fa.md` — مستندات اصلی (پاکسازی‌شده)
- `README.md` — همین راهنما

## مرجع

- [`docs/safety.md`](../../docs/safety.md)
- [`docs/updating.md`](../../docs/updating.md)
- [`docs/troubleshooting.md`](../../docs/troubleshooting.md)
- [`docs/reference.fa.md`](docs/reference.fa.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
