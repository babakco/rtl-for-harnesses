# معماری پچ

این سند توضیح می‌دهد پچ **کجا** و **چطور** وارد برنامه می‌شود و چرا این روش
انتخاب شده است.

## تصویر کلی

```
/Applications/DeepAI Code.app                     (دست‌نخورده)
        │
        │ ۱) rsync کپی
        ▼
/Applications/DeepAI Code RTL.app
        │
        │ ۲) هویت مستقل: CFBundleIdentifier/Name + helperها + executable
        │ ۳) جراحی app.asar: index.html + deepai-rtl/*
        │ ۴) ElectronAsarIntegrity = sha256(app.asar جدید)
        │ ۵) امضای ad-hoc
        ▼
   نسخهٔ RTL قابل اجرا
```

هیچ فایلی از نسخهٔ اصلی تغییر نمی‌کند؛ همهٔ کارها روی کپی انجام می‌شود.

## چرا تزریق در کلاینت وب؟

DeepAI Code یک اپالکترون است که کل رابطش یک **کلاینت وب ساخته‌شده با Vite**
است و از داخل خود برنامه سرو می‌شود:

| قطعه | مسیر داخل `app.asar` |
|---|---|
| بوت الکترون | `apps/desktop/dist-electron/boot.cjs` → `main.cjs` |
| preload | `apps/desktop/dist-electron/preload.cjs` |
| بک‌اند Node | `apps/server/dist/bin.mjs` |
| کلاینت (HTML/CSS/JS) | `apps/server/dist/client/` |

پنجرهٔ اصلی با `sandbox: true` و `contextIsolation: true` ساخته می‌شود و آدرس
`deepai-code://app/` را لود می‌کند. این پروتکل سفارشی با
`protocol.handle(...)` پاسخ می‌دهد و فایل‌ها را از پوشهٔ کلاینت می‌خواند
(با fallback به `index.html` برای مسیرهای SPA).

یعنی اگر یک `<link>` و یک `<script>` به `index.html` اضافه کنیم و فایل‌هایشان
را کنار بقیهٔ فایل‌های کلاینت بگذاریم، دقیقاً مثل کد خود اپ و **در همان
origin** اجرا می‌شوند. به همین دلیل روش پچ «سبک» است:

- نه `main.cjs` را بازنویسی می‌کنیم، نه preload را.
- نیازی به hook کردن رویدادهای React یا دست‌زدن به باندل‌های minified نیست.
- با آپدیت‌های جزئی رابط، تا وقتی نام کلاس‌های کلیدی عوض نشود، پچ سالم می‌ماند.

### CSP

هدر CSP توسط خود اپ روی پاسخ پروتکل گذاشته می‌شود و شامل این‌هاست:

```
script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' …
style-src  'self' 'unsafe-inline'
font-src   'self' deepai-code: data:
```

پس `<link rel="stylesheet" href="/deepai-rtl/rtl.css">`،
`<script src="/deepai-rtl/rtl.js">` و فونت‌های `deepai-rtl/fonts/*.woff2`
همه از نظر CSP مجازند. `tools/preflight.mjs` همین را قبل از ساخت بررسی
می‌کند؛ اگر روزی سخت‌تر شد، ساخت با پیام روشن متوقف می‌شود.

## جراحی `app.asar` — چرا extract/pack نه؟

آرشیو این نسخه: ~۱۶۴ مگابایت، ۱۲٬۰۰۰+ فایل، و ۱۶۹ فایل آن در
`app.asar.unpacked` (ماژول‌های نیتیو مثل `node-pty`, `ffi-rs`, `xa11y`).
`asar extract` + `asar pack` کامل هم کند است و هم اگر الگوی unpack بازتولید
نشود، ماژول‌های نیتیو از داخل آرشیو لود می‌شوند و برنامه می‌شکند.

قالب asar:

```
[4B = 4][4B = اندازهٔ pickle هدر][4B = اندازهٔ رشته][4B = طول JSON][JSON هدر][ناحیهٔ داده]
```

نکتهٔ کلیدی: `offset` هر فایل **نسبت به ابتدای ناحیهٔ داده** است، نه ابتدای
فایل. پس اگر ناحیهٔ داده را بایت‌به‌بایت و با همان ترتیب جابه‌جا کنیم، هیچ
offsetی نیاز به تغییر ندارد و هدر می‌تواند آزادانه بزرگ شود.

`tools/patch-asar.mjs` همین کار را می‌کند:

1. هدر را می‌خواند و درخت فایل‌ها را می‌سازد.
2. `apps/server/dist/client/index.html` را با نسخهٔ پچ‌شده جایگزین می‌کند
   (دو تگ تزریق می‌شود).
3. فایل‌های `assets/` را زیر
   `apps/server/dist/client/deepai-rtl/…` به **انتهای ناحیهٔ داده** اضافه
   می‌کند و برای هرکدام `size`/`offset`/`integrity` می‌سازد.
4. هدر جدید را سریالایز می‌کند: هدر + ناحیهٔ دادهٔ قدیمی + دادهٔ جدید.
5. فایل را با `rename` جای قبلی می‌گذارد.
6. **بازبینی داخلی**: `index.html` و همهٔ فایل‌های جدید را دوباره از آرشیو
   می‌خواند و بایت‌به‌بایت مقایسه می‌کند؛ `integrity` فایل دست‌نخوردهٔ
   `main.cjs` را هم چک می‌کند تا مطمئن شود offsetهای بقیه سالم مانده‌اند.

`integrity` هر فایل: `SHA256` کل فایل + بلوک‌های ۴MiB (همان قالب
electron-builder).

## هش یکپارچگی asar

`Info.plist` نسخهٔ اصلی شامل این است:

```xml
<key>ElectronAsarIntegrity</key>
<dict>
  <key>Resources/app.asar</key>
  <dict><key>hash</key><string>39ebff99…</string></dict>
</dict>
```

الکترون روی مک این هش را با فایل واقعی مقایسه می‌کند؛ اگر نخواند، برنامه
بالا نمی‌آید. `tools/update-asar-hash.py` بعد از پچ، `sha256(app.asar)` را
می‌نویسد.

## هویت باندل (و یک تلهٔ مهم)

سه چیز با هم عوض می‌شوند:

| مورد | مقدار جدید | چرا |
|---|---|---|
| `CFBundleIdentifier` | `org.deepai.code.rtl` | LaunchServices دو اپ را جدا ببیند |
| `CFBundleName` / `CFBundleDisplayName` | `DeepAI Code RTL` | نام نمایشی در Finder/Dock |
| `Contents/Frameworks/<Name> Helper*.app` و executableهایشان | `DeepAI Code RTL Helper…` | الکترون helperها را با نام `<CFBundleName> Helper` پیدا می‌کند |
| `Contents/MacOS/<executable>` | `DeepAI Code RTL` | **کد خود اپ** مسیر بک‌اند را از نام فایل اجرایی می‌سازد |

آن سطر آخر مهم است. در `main.cjs` تابعی هست که مسیر runtime بک‌اند را این‌طور
می‌سازد:

```js
executable.replace("/Contents/MacOS/<name>",
  "/Contents/Frameworks/<name> Helper.app/Contents/MacOS/<name> Helper")
```

اگر فقط helperها را تغییر نام بدهیم و فایل اجرایی اصلی نامش `DeepAI Code`
بماند، برنامه بک‌اند را از مسیر `…/DeepAI Code Helper.app/…` صدا می‌زند که
وجود ندارد و در لاگ می‌بینید:

```
Failed to spawn desktop backend entry … with …/DeepAI Code Helper
```

به همین دلیل `tools/rename-bundle.py` **هم** helperها و **هم** فایل اجرایی
اصلی را هم‌نام `CFBundleName` جدید می‌کند.

## امضا

بعد از تغییر `Info.plist` و `app.asar`، امضای اصلی باطل می‌شود. اسکریپت
ابتدا entitlements نسخهٔ اصلی را استخراج می‌کند و دوباره با آن‌ها و
`--options runtime` امضای ad-hoc می‌زند (شامل `allow-jit`,
`disable-library-validation`, `device.audio-input`). اگر این مسیر شکست بخورد،
به `codesign --force --deep --sign -` برمی‌گردد. هر دو حالت با
`codesign --verify --deep --strict` بررسی می‌شوند.

## چه چیزی پچ نمی‌شود

- `main.cjs` و preload: دست‌نخورده (کمترین سطح تماس با کد اپ).
- باندل‌های JS رابط: دست‌نخورده.
- داده‌های کاربر: دست‌نخورده؛ پروفایل با نسخهٔ اصلی مشترک است
  (`~/Library/Application Support/deepai-code-v2`).
- تنظیمات به‌روزرسانی: دست‌نخورده (بخش «محدودیت‌ها» در
  [`04-update-playbook.md`](04-update-playbook.md)).

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
