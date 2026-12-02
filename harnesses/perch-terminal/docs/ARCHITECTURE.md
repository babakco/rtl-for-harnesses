# معماری

این سند توضیح می‌دهد پچ **چرا** و **چطور** کار می‌کند؛ برای عیب‌یابی و نگه‌داری در
نسخه‌های بعدی Perch لازم است.

---

## ۱. تصویر کلی

```
/Applications/Perch Terminal.app                     (اصلی — فقط خوانده می‌شود)
        │  ditto  (باندل اصلی با «App Management» محافظت می‌شود، مستقیم نوشتنی نیست)
        ▼
  build/work/Perch Terminal RTL.app
        │  ۱) app.asar ← بازسازی با ۴ فایل جدید/تغییرکرده
        │  ۲) Info.plist ← نام نمایشی + bundle id، حذف هش کهنه asar
        │  ۳) codesign --force --sign - --entitlements …  (ad-hoc)
        ▼
/Applications/Perch Terminal RTL.app                  (خروجی)
        │
        └── at runtime:
              Electron main ── webPreferences.preload = dist-electron/preload.js
                                     └─ + payload inline در انتهای همان فایل ← تزریق ما
                                        (بدون require؛ preload از 2.5.9 سندباکس است)
                                            │
                     renderer (https://app.perchai.app) در پنجره
                       ├─ @font-face وزیرمتن (data-URI)  → فونت اپ را عوض می‌کند
                       └─ MutationObserver → هر بلوک فارسی: data-perch-rtl="rtl"
```

---

## ۲. چرا تزریق در رندرر، و نه تغییر کد وب‌اپ

Perch Terminal یک پوسته Electron است: کل رابط کاربری (چت، composer، منوها،
پیش‌نمایش فایل‌ها) از `https://app.perchai.app` لود می‌شود و داخل `app.asar` هیچ
HTML/CSS مربوط به UI نیست — آرشیو فقط `dist-electron/main.js`،
`dist-electron/preload.js` و `node_modules` (۷۸ هزار فایل، ~۷۸۰ مگابایت) دارد.

پس هیچ جای «ویرایش فایل CSS» وجود ندارد. سه راه ممکن بود:

| راه | مشکل |
|-----|------|
| تغییر فایل‌های وب‌اپ روی سرور | در دسترس نیست |
| پروکسی محلی و تزریق به پاسخ HTTP | شکننده، HTTPS/گواهی، Cloudflare، کندی |
| ✅ تزریق از `preload` خود اپ | پایدار، آفلاین، مستقل از نسخه وب‌اپ |

`preload` بهترین نقطه است چون:

- با `contextIsolation: true` اجرا می‌شود → به DOM دسترسی دارد و جدای از اسکریپت‌های
  صفحه است. تا Perch 2.5.8 با `sandbox: false` اجرا می‌شد و `require`/`fs` داشت؛
  **از 2.5.9 با `sandbox: true`** اجرا می‌شود و در preload سندباکس‌شده فقط چند
  ماژول داخلی Electron قابل `require` است. بنابراین payload (و فونت base64) از
  1.2.0 به‌صورت **inline داخل خود preload** تزریق می‌شود، نه با `require("./rtl-patch.js")`.
- **قبل از** اسکریپت‌های صفحه اجرا می‌شود → فونت و استایل قبل از اولین رندر آماده است.
- تحت CSP صفحه نیست (وب‌اپ در حال حاضر هیچ CSP ای هم نمی‌فرستد).

---

## ۳. بازسازی `app.asar` بدون استخراج ۷۸ هزار فایل

فرمت asar:

```
offset 0   u32 = 4
offset 4   u32 = headerBufLen
offset 8   u32 = payloadSize  (4 + jsonLen + pad)
offset 12  u32 = jsonLen
offset 16  header JSON (تمیز از فاصله‌های 4 بایتی)
dataStart  = 8 + headerBufLen
```

هر فایل در JSON یک entry دارد: `size`, `offset` (رشته، نسبت به `dataStart`),
`integrity { algorithm, hash, blockSize, blocks }` و اختیاری `unpacked: true`
(فایل واقعی در `app.asar.unpacked/` است).

`build/repack-asar.js` این کارها را می‌کند:

1. هدر را می‌خواند و همه entry‌ها را تخت می‌کند.
2. فایل‌های «staging» (که دقیقاً ساختار داخل آرشیو را دارند) روی entry هم‌نام
   جای‌گذاری می‌شوند؛ فایل‌های جدید به انتهای آرشیو اضافه می‌شوند.
3. برای هر فایل، `offset` جدید و `integrity` تازه (SHA-256 کل فایل + بلاک‌های ۴ مگابایتی)
   محاسبه می‌شود. فایل‌های دست‌نخورده بایت‌به‌بایت کپی می‌شوند و hash قبلی‌شان معتبر می‌ماند.
4. `unpacked` ها دست‌نخورده می‌مانند (۲۱۰ فایل، `node-pty` و binaryهای native).
5. **self-check**: آرشیو خروجی دوباره خوانده می‌شود و برای هر فایل staging،
   محتوا + اندازه + hash بررسی می‌شود؛ تعداد entry‌ها و تعداد unpacked هم چک می‌شود.

چرا استخراج نمی‌کنیم: استخراج/بازچینش ۷۸ هزار فایل هم کندتر است، هم ریسک
گم‌شدن metadata و unpacked را دارد. این روش فقط یک کپی متوالی ۷۸۰ مگابایتی است
(کل ساخت: ~۸ ثانیه).

نکته: در این بیلد از Perch فیوز `EnableEmbeddedAsarIntegrityValidation` **خاموش**
است (و `OnlyLoadAppFromAsar` هم خاموش)، پس هش `ElectronAsarIntegrity` در
`Info.plist` بررسی نمی‌شود؛ با این حال پچ آن کلید کهنه را حذف می‌کند تا اگر
روزی فیوز روشن شد، اپ به‌خاطر هش اشتباه بالا نیاید.

---

## ۴. نقطه تزریق: `preload`

`build/patch-sources.js` دو ویرایش می‌کند و هر کدام چند «لنگر» (anchor) دارد تا
نسخه‌های بعدی Perch هم معمولاً بدون تغییر پچ شوند:

| ویرایش | استراتژی | الزامی؟ |
|--------|----------|---------|
| بارگذاری payload در رندرر | **A (اصلی):** درج inline خود payload + فونت base64 در انتهای preload (بدون هیچ `require`ی — لازم از Perch 2.5.9 که `sandbox: true` است) — **B:** افزودن `require("./rtl-patch.js")` به انتهای preload (اگر CJS باشد) — **C:** تغییر `webPreferences.preload` در `main.js` به `rtl-loader.js` که اول preload اصلی و بعد payload را لود می‌کند | بله |
| خاموش‌کردن آپدیت خودکار | درج `return false;` در ابتدای `isAutoUpdateSupported(...)` (چند امضای ممکن) | خیر (فقط هشدار) |

هر دو idempotent هستند (نشانه‌گذار `PERCH RTL PATCH`). preload مسیرش از خود
`main.js` استخراج می‌شود (`preload: ...join(__dirname, "…")`)، پس اگر Perch نام
فایل را عوض کند، ساخت خودش آن را پیدا می‌کند. در انتها هر فایل JS با `node --check`
اعتبارسنجی می‌شود و اگر لنگرها پیدا نشوند، ساخت **fail** می‌شود (نه پچ نیمه‌کاره).

فایل‌های داخل آرشیو پس از پچ:

```
dist-electron/preload.js                    (بدون تغییر + payload inline + فونت base64)
dist-electron/main.js                       (بدون تغییر + آپدیت خاموش)
dist-electron/rtl-patch.js                  ← payload (≈۲۳ کیلوبایت)
dist-electron/rtl-assets/Vazirmatn-Variable.ttf   ← فونت متغیر (۲۴۱ کیلوبایت)
dist-electron/rtl-patch.json                ← متادیتا: نسخه Perch، نسخه پچ، هش payload، زمان ساخت
```

---

## ۵. payload: فونت

- فونت با `fs.readFileSync` از `dist-electron/rtl-assets/` (داخل asar) خوانده و به
  base64 تبدیل می‌شود و به شکل `@font-face { src: url(data:font/ttf;base64,…) }`
  در یک `<style>` تزریق می‌شود. چرا data-URI و نه URL؟ چون صفحه از یک origin
  خارجی است و هر درخواست فایل محلی هم CSP/فایل‌سیستم را درگیر می‌کند؛ data-URI
  هیچ fetch ای ندارد و در همهٔ world‌ها (isolated/main) یکسان کار می‌کند.
- فونت **متغیر** است (`wght 100–900`) پس یک فایل همهٔ وزن‌ها را می‌دهد.
- به‌جای `font-family` روی همهٔ عناصر، دو متغیر CSS خود اپ override می‌شوند:

```css
:root{ --font-inter:'Vazirmatn',…; --font-sans:'Vazirmatn',… }
```

  چون Perch همه‌جا از `var(--font-sans)` / `var(--font-inter)` استفاده می‌کند
  (Inter + Libre Baskerville تنها فونت‌های اپ هستند و هیچ icon-font ای وجود ندارد)،
  این کار کل UI را یک‌جا عوض می‌کند بدون ریسک شکستن آیکون‌ها. برای کنترل‌های
  فرم (`textarea/input/select/button`) هم قاعدهٔ صریح گذاشته شده چون این‌ها فونت
  را از body به ارث نمی‌برند.
- `--mono` **دست نمی‌خورد**؛ پس کد/ترمینال/ادیتور مونواسپیس می‌مانند.

## ۶. payload: موتور RTL

قاعدهٔ اصلی، دقیقاً همان چیزی است که خواسته شده:

```
اگر متن عنصر ≥ ۱ کاراکتر فارسی/عربی داشته باشد → RTL   (فارغ از اینکه با چه چیزی شروع شده)
```

سه نوع عنصر پردازش می‌شوند:

1. **بلوک‌های متنی:** `p, li, h1-h6, blockquote, td, th, dt, dd, figcaption,
   caption, summary, legend, address` و نقش‌های ARIA (`menuitem*, option, tab,
   treeitem, gridcell, tooltip, alert, listbox, log, …`).
   اگر عنصر خودش «ظرف» باشد (فرزند بلوکی دارد مثل منو/دیالوگ/سلول دارای پاراگراف)
   علامت نمی‌خورد؛ به‌جایش هر بلوک داخلی جداگانه تصمیم می‌گیرد. این‌طور یک آیتم
   انگلیسی کنار آیتم فارسی، جهت خودش را نگه می‌دارد.
2. **برگ‌های متنی:** `div/span/button/a/strong/em/…` که فرزند بلوکی ندارند
   (آیتم منو با آیکون، بج، تولتیپ). برای جلوگیری از جابه‌جا شدن layout، ظرف‌های
   بزرگ (>۴۰۰ کاراکتر و دارای فرزند عنصری) کنار گذاشته می‌شوند.
3. **فیلدها:** `textarea`, `input[type=text|search|url|email|tel]`,
   `contenteditable`؛ با رویدادهای `input/keyup/compositionend/focusin` زنده
   به‌روز می‌شوند. برای `contenteditable` ریشهٔ ادیتور پیدا می‌شود و `dir` روی
   خودش و پاراگراف‌هایش اعمال می‌شود (اپ ممکن است `dir="ltr"`/`dir="auto"` بدهد).

جزئیات پیاده‌سازی:

- علامت‌گذاری با attribute اختصاصی `data-perch-rtl="rtl"` است، نه تغییر `dir` خود اپ؛
  پس هر لحظه قابل بازگشت است و با `dir`های خود Perch جنگ ندارد:
  ```css
  [data-perch-rtl='rtl']{direction:rtl!important;text-align:start!important;unicode-bidi:isolate!important}
  ```
- **لیست‌ها:** اگر همهٔ آیتم‌های یک `ul/ol` فارسی باشند، خود لیست هم RTL می‌شود و
  padding چپ/راست آینه می‌شود؛ آیتم فارسی داخل لیست انگلیسی `list-style-position:inside`
  می‌گیرد تا بولت سمت راست متن بیاید.
- **`<select>` بومی:** `dir` روی گزینه‌های فارسی و روی کنترل (بر اساس گزینهٔ انتخاب‌شده)
  ست می‌شود؛ Chrome پاپ‌آپ را با همان جهت رسم می‌کند.
- **`<pre>`:** فقط اگر متن فارسی داشته باشد **و** نشانهٔ کد نداشته باشد
  (بدون `<code>`، بدون `class`های `token/hljs/shiki/prism/highlight`، بدون
  `data-language`، بدون والد `*code*`) RTL می‌شود. یعنی پیش‌نمایش متن/مارک‌داون
  RTL می‌شود ولی بلاک کد هرگز.
- **مناطق ممنوعه:** `.xterm*`, `.cm-editor*`, `.monaco-editor*`, `code`, `kbd`,
  `samp`, `svg`, `math`, `.katex`, `mjx-container`.
- **React/SPA:** یک `MutationObserver` (childList + subtree + characterData) با
  debounce ۴۵ میلی‌ثانیه کار می‌کند؛ اگر در یک دسته بیش از ۱۲۰ نود اضافه شود یک
  اسکن کامل انجام می‌شود، وگرنه فقط زیردرخت‌های تغییرکرده. برای پاسخ‌های
  استریمی، تغییر متن باعث بررسی مجدد پاراگراف صاحب آن متن می‌شود.
- عقب‌نشینی امن: اگر `<style>` توسط ری‌رندر React حذف شود، هر ۲ ثانیه دوباره
  تزریق می‌شود. `window.__perchRTL` یک hook دیباگ/تست است (`rescan`, `stats`).

---

## ۷. امضا، Gatekeeper و «App Management»

- باندل اصلی در `/Applications` توسط macOS (App Management، Sonoma+) در برابر
  نوشتن محافظت می‌شود؛ حتی `touch` داخل `Contents/Resources` خطای
  «Operation not permitted» می‌دهد. برای همین ساخت همیشه در `build/work` انجام و
  باندل آماده با یک `mv` به `/Applications` منتقل می‌شود (ساخت باندل *جدید* مجاز است).
- چون `app.asar` و `Info.plist` عوض شده‌اند، امضای اصلی باطل است → باندل با
  `codesign --force --sign -` (ad-hoc) و **همان entitlements اصلی** دوباره امضا
  می‌شود: `com.apple.security.cs.allow-jit`، `…allow-unsigned-executable-memory`،
  `…disable-library-validation`، `…device.audio-input`
  (کلیدهای مربوط به team id حذف می‌شوند چون با امضای ad-hoc سازگار نیستند).
- **`CFBundleName` عوض نمی‌شود.** Electron نام helper‌ها را از آن می‌سازد
  (`Contents/Frameworks/<CFBundleName> Helper.app`)؛ اگر عوض شود اپ با خطای
  `Unable to start: Unable to find helper app` بسته می‌شود. فقط
  `CFBundleDisplayName` و `CFBundleIdentifier` تغییر می‌کنند.
- باندل خروجی quarantine ندارد، پس Gatekeeper مانع اجرا نمی‌شود؛ ولی اگر جابه‌جا/
  دانلود شود، امضای ad-hoc یعنی «شناسایی‌نشده».

## ۸. آپدیت خودکار و پروفایل

- `main.js` یک آپدیت‌کننده (electron-updater) دارد و در macOS آپدیت را فقط وقتی
  مجاز می‌داند که `isAutoUpdateSupported()` → `macAppCanBeReplaced(execPath)`.
  در نسخه RTL این تابع `false` برمی‌گرداند، چون هر آپدیت، `app.asar` را با بیلد
  vendor جایگزین می‌کند و پچ را بی‌صدا پاک می‌کند.
- Perch پوشهٔ userData را خودش hard-code می‌کند
  (`DESKTOP_LEGACY_USER_DATA_NAME = "Perch AI Desktop"` → `app.setPath("userData", …)`).
  بنابراین هر دو نسخه یک پروفایل و یک single-instance lock دارند: نسخه RTL
  بدون لاگین مجدد کار می‌کند، ولی هر دو را همزمان نمی‌شود اجرا کرد
  (نسخهٔ دوم بی‌صدا `app.quit()` می‌شود). `patch.sh` و watcher قبل از ساخت این
  را چک می‌کنند.
- متغیر `PERCH_E2E_USER_DATA_DIR` / `PERCH_OPERATOR_SMOKE_USER_DATA_DIR` اجازهٔ
  پروفایل موقت می‌دهد؛ تست‌ها از آن استفاده می‌کنند تا به داده‌های واقعی دست نزنند.

## ۹. کارایی

| مورد | عدد |
|------|-----|
| حجم payload | ≈۲۳ KB |
| فونت | ۲۴۱ KB (یک فایل متغیر) |
| هزینهٔ اسکن کامل DOM | چند میلی‌ثانیه برای ~۶۰۰ نود (چت واقعی) |
| debounce observer | ۴۵ ms |
| آستانهٔ اسکن کامل | >۱۲۰ نود اضافه‌شده در یک دسته |
| زمان ساخت | ≈۸ ثانیه (کل: کپی + repack + تست + امضا) |

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
