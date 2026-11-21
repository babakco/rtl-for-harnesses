# Freebuff

## این هارنس چه می‌کند

پچ راست‌چین فارسی و فونت وزیرمتن را برای **Freebuff** اعمال می‌کند. کد، ترمینال و فرمول‌ها در حالت LTR می‌مانند و متن فارسی/عربی RTL می‌شود.

- برنامهٔ اصلی: `/Applications/Freebuff.app`
- خروجی RTL: `/Applications/Freebuff-RTL.app`
- روش: `electron-asar` + تزریق در پنجرهٔ میزبان
- پروفایل: `مشترک با برنامهٔ اصلی (هم‌زمان اجرا نکنید)`
- وضعیت در این مخزن: نسخهٔ مستند: 0.0.204؛ آخرین تأیید در این مخزن: 0.0.204

### نکتهٔ مهم معماری (0.0.196+)

از نسخهٔ 0.0.196 رابط چت دیگر از `Contents/Resources/orchestrator/ui` سرو
نمی‌شود؛ آن پوشه فقط پوستهٔ splash/ورود است. UI واقعی یک وب‌اپ Next.js است که
از `https://freebuff.com` در یک `BrowserWindow` جدا (hosted workspace) لود
می‌شود. بنابراین این هارنس دو کار انجام می‌دهد:

1. پوستهٔ محلی (`orchestrator/ui`) را مثل قبل پچ می‌کند (صفحهٔ ورود/splash).
2. فایل `electron/hosted-workspace.cjs` را **داخل `app.asar`** پچ می‌کند تا هر
   سند hosted، استایل و `rtl.js` را از `Contents/Resources/rtl-inject/` دریافت
   کند (`webContents.insertCSS` + `executeJavaScript` روی `dom-ready`).

بازنویسی `app.asar` درون‌فرآیندی انجام می‌شود (`patch/patch-hosted.mjs`) و به
`npx`/شبکه نیاز ندارد. هدر asar باید ۴ بایتی align شود؛ این در اسکریپت رعایت
شده و خرابی آن باعث می‌شود پنجرهٔ hosted اصلاً باز نشود.

## پیش‌نیازها

ابزارهای لازم: `node`، `python3`، `codesign`، `plutil`. macOS و Node.js 18+ برای CLI لازم است.

## ساخت

روش پیشنهادی (یک دستور: بستن نسخه‌های باز، build، verify، اجرا):

```bash
./rtl-harness build freebuff --yes --relaunch
```

بدون `--relaunch` فقط build می‌شود و برنامه اجرا نمی‌شود:

```bash
./rtl-harness build freebuff --yes
```

اجرای مستقیم اسکریپت از ریشهٔ مخزن:

```bash
cd harnesses/freebuff
bash patch/patch.sh
```

اسکریپت خودش هم `--relaunch` دارد (build + اجرا + بررسی):

```bash
bash patch/patch.sh --relaunch
```

اگر می‌خواهید فقط برنامه و دستور را ببینید و هیچ فایلی تغییر نکند:

```bash
./rtl-harness build freebuff --dry-run
```

## تأیید

```bash
./rtl-harness verify freebuff
```

این دستور وجود خروجی، `CFBundleIdentifier` مورد انتظار (`com.freebuff.desktop.rtl`)، امضای ad-hoc و تست نحوی/تست خود هارنس را بررسی می‌کند. برای بررسی دستی نسخه:

```bash
plutil -extract CFBundleShortVersionString raw -o - "/Applications/Freebuff-RTL.app/Contents/Info.plist"
```

برای بررسی پچ hosted (مهم‌ترین بخش در 0.0.196+):

```bash
# payload باید وجود داشته باشد
ls -l "/Applications/Freebuff-RTL.app/Contents/Resources/rtl-inject/"

# hook باید داخل app.asar باشد
node -e '
const fs=require("fs");
const b=fs.readFileSync("/Applications/Freebuff-RTL.app/Contents/Resources/app.asar");
const hs=b.readUInt32LE(4), jl=b.readUInt32LE(12);
const h=JSON.parse(b.toString("utf8",16,16+jl));
console.log(h.files.electron.files["hosted-workspace.cjs"].size);
'
grep -a -c "FBF-RTL-INJECT" "/Applications/Freebuff-RTL.app/Contents/Resources/app.asar"
```

## تست

```bash
./rtl-harness test freebuff
```

`patch/rtl.test.cjs` قواعد جهت را روی DOM شبیه‌سازی‌شده تست می‌کند (۲۶ آزمون).

## اجرا

```bash
open "/Applications/Freebuff-RTL.app"
```

## بازگردانی / حذف

برنامهٔ اصلی دست نخورده است. برای بازگردانی، فقط خروجی RTL را به سطل زباله ببرید: `/Applications/Freebuff-RTL.app`.

## بعد از آپدیت برنامهٔ اصلی

برنامهٔ اصلی را به‌روزرسانی کنید و فقط این یک دستور را بزنید:

```bash
./rtl-harness build freebuff --yes --relaunch
```

این دستور هر دو نسخهٔ باز را می‌بندد، RTL را از نسخهٔ اصلی بازمی‌سازد،
bundle id و امضا را بررسی می‌کند و برنامه را اجرا می‌کند. پچ‌ها از نسخهٔ اصلی
بازسازی می‌شوند تا نسخهٔ قدیمی روی نسخهٔ جدید باقی نماند.

**خودآپدیت نسخهٔ RTL خاموش است.** اگر Freebuff-RTL خودش را آپدیت کند،
`app.asar` با نسخهٔ خام فروشنده جایگزین می‌شود و hook راست‌چین بی‌صدا حذف
می‌شود. برای همین `FREEBUFF_DISABLE_UPDATE_CHECK=1` در `LSEnvironment` همان
نسخهٔ RTL ست می‌شود (سوئیچ خود برنامه در `electron/updater.cjs`). برنامهٔ
اصلی را آپدیت کنید و دوباره build بزنید.

## هشدارها

پروفایل `~/Library/Application Support/Freebuff` مشترک است؛ فقط یکی از دو برنامه را اجرا کنید. `--in-place` یک حالت legacy است و در این مخزن پیش‌فرض نیست.

**پروفایل مشترک:** هم‌زمان با برنامهٔ اصلی اجرا نکنید؛ دو instance می‌توانند داده یا قفل فایل را خراب کنند.

**بعد از هر آپدیت برنامهٔ اصلی، build را دوباره اجرا کنید.** `app.asar` نسخهٔ
جدید، hook قدیمی را ندارد و پچ hosted از بین می‌رود؛ اسکریپت هر بار از نسخهٔ
اصلی بازسازی می‌کند.

## فایل‌ها

- `patch/patch.sh` — نقطهٔ ورود (پوستهٔ محلی + تزریق hosted)
- `patch/patch.css` — استایل پوستهٔ محلی (splash/ورود)
- `patch/hosted.patch.css` — استایل پنجرهٔ hosted؛ فونت به‌صورت `data:` جایگزین می‌شود
- `patch/rtl.js` — منطق جهت متن (برای هر دو پنجره)
- `patch/patch-hosted.mjs` — بازنویسی `app.asar` و نصب hook در `hosted-workspace.cjs`
- `patch/rtl.test.cjs` — آزمون‌های رگرسیون قواعد جهت
- `patch/hosted.test.mjs` — آزمون‌های container/idempotency برای `app.asar`
- `patch/test.mjs` — اجرای هر دو دسته تست (ورودی `tests` در manifest)
- `patch/assets/vazirmatn-wght.woff2` — فونت وزیرمتن
- `docs/reference.md` — مستندات اصلی (پاکسازی‌شده)
- `README.md` — همین راهنما

## مرجع

- [`docs/safety.md`](../../docs/safety.md)
- [`docs/updating.md`](../../docs/updating.md)
- [`docs/troubleshooting.md`](../../docs/troubleshooting.md)
- [`docs/reference.md`](docs/reference.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
