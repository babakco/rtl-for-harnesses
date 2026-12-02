# راهنمای نسخه RTL فارسی Antigravity

این راهنما تمام دانش به‌دست‌آمده از بررسی برنامه و ساخت پچ RTL را یکجا جمع می‌کند.
نسخه هدف: `Antigravity.app` نسخه `2.32.1` در پوشه `/Applications` (یافته‌های
داخلی این سند ابتدا روی `2.22.0` به‌دست آمده و ساختار `preload.js` تا `2.32.1`
بدون تغییر مانده است).

## پچ چه می‌کند؟

1. از نسخه اصلی یک **کپی** می‌سازد: `/Applications/Antigravity RTL.app` (نسخه اصلی دست نمی‌خورد). این کپی فقط هویت باندل جدا برای LaunchServices دارد و **پروفایل/نشست جدا ندارد**: هر دو نسخه از پوشه مشترک `~/Library/Application Support/Antigravity` استفاده می‌کنند (لاگین/تنظیمات/نشست یکسان است) و فقط **یک** نمونه Antigravity می‌تواند همزمان اجرا شود — قبل از باز کردن نسخه RTL همه نمونه‌ها را کامل ببندید، وگرنه اجرا ممکن است به نمونه درحال‌اجرا واگذار شود.
2. در نسخه RTL دو تغییر اعمال می‌کند:
   - **فونت** متن‌های فارسی به **Vazirmatn** (فونت سیستمی که خودتان نصب می‌کنید) تغییر می‌کند؛ اگر نصب نباشد، خودکار به Tahoma برمی‌گردد.
   - **هر پاراگراف یا جمله‌ای که حتی یک کاراکتر فارسی داشته باشد، کاملاً راست‌به‌چپ (RTL) نمایش داده می‌شود** — حتی اگر با کلمه انگلیسی، عدد یا علائم شروع شده باشد. متن خالص انگلیسی بدون هیچ تغییری LTR می‌ماند.
3. این قانون همه‌جا اعمال می‌شود: گفت‌وگو با ایجنت، نمایش فایل‌ها، لیست todo و سوالات چندگزینه‌ای.

## پچ منطقه (Region bypass) — از 2.32.1

`language_server` یک باینری Go است که ورود و درگاه مدل‌ها را اداره می‌کند. پیش از
ضمیمه‌کردن توکن OAuth، بولی `hasValidAuth` (بایت offset 8) را می‌خواند؛ اگر گوگل
اکانت را برای منطقهٔ فعلی واجد شرایط نداند، توکن ضمیمه نمی‌شود و UI در
«User location is not supported for the API use» یا «Unable to verify account
eligibility» می‌ماند. پچ فقط همان گیت را عوض می‌کند:

```text
arm64 : 03 20 40 39  <tbz w3,#0>  ...  ->  23 00 80 52 03 20 00 39
x86_64: 80 78 08 00 74 ?? ...           ->  c6 40 08 01 90 90
```

نکات پیاده‌سازی:

- اسکن روی کل فایل (۲۰۵ مگابایت) انجام می‌شود، ولی **فقط ۸ بایت** در offset
  یکتا تغییر می‌کند. اگر الگو صفر یا بیش از یک بار پیدا شود، اسکریپت با کد ۳
  خارج می‌شود و چیزی نمی‌نویسد.
- نوشتن اتمیک است (`mkstemp` + `fsync` + `os.replace`) تا اگر برنامه در حال
  اجرا باشد فایل نصفه نماند.
- بعد از پچ، **اول** خود `language_server` با `codesign --force --sign -`
  (به‌همراه entitlement استخراج‌شده) دوباره امضا می‌شود و **بعد** کل باندل با
  `codesign --force --deep --sign -`. ترتیب مهم است: `--deep` فایل‌های
  `Contents/Resources/bin` را امضا نمی‌کند؛ اگر باینری با امضای کهنهٔ گوگل
  بماند، macOS به‌محض اجرای صفحهٔ کدِ تغییرکرده آن را با SIGKILL می‌کشد
  (علامت: `main.log` می‌گوید «Language server crashed: killed by signal
  SIGKILL» و پورت LS بالا نمی‌آید). entitlement
  `com.apple.security.cs.allow-jit` حفظ می‌شود (تست‌شده).
- روی macOS نمی‌توان `language_server` را با اسکریپت wrapper جایگزین کرد
  (AMFI/Gatekeeper با SIGTERM می‌کشد)؛ به همین دلیل فلگ‌های اضافی مثل
  `--is_google_internal=true` به‌صورت پیش‌فرض تزریق نمی‌شوند. آن فلگ در
  نسخهٔ 2.32.1 پشتیبانی می‌شود و در صورت نیاز می‌توان دستی به آرگومان‌های
  `dist/languageServer.js` اضافه کرد، ولی رفتارش تأیید نشده است.
- اگر شبکه به `accounts.google.com` دسترسی نداشته باشد، این پچ کافی نیست؛
  `tools/launch-rtl.sh --proxy ...` هم `HTTPS_PROXY` و هم
  `--proxy-server` را به Electron و فرزندانش می‌دهد.

## یافته‌های فنی (چرا پچ این‌ شکلی ساخته شد؟)

- `Antigravity.app` یک برنامه **Electron** است. فایل `Contents/Resources/app.asar` فقط کد main-process را دارد (~۱۲۴۸ فایل) و رابط کاربری داخل آن نیست.
- رابط کاربری را باینری `Contents/Resources/bin/language_server` (ساخته گوگل) از طریق یک سرور محلی (`https://127.0.0.1`) سرو می‌کند؛ پس دست‌کاری مستقیم فایل‌های UI ممکن نیست و پچ باینری هم شکننده و خطرناک است (با هر آپدیت می‌شکند).
- نقطه تزریق انتخاب‌شده: فایل `dist/preload.js` داخل `app.asar` که در **هر** پنجره، قبل از بارگذاری صفحه اجرا می‌شود — مستقل از اینکه محتوا از کجا سرو شود. پچ یک بلاک خودکفا (self-contained) به انتهای آن اضافه می‌کند: سورس `assets/rtl-inject.js` (بعد از inline شدن `assets/rtl.css` داخلش) جای توکن `/*__AG_RTL_INJECTOR__*/` در `assets/preload-hook.js` می‌نشیند و همان‌جا اجرا می‌شود. دیگر هیچ فایل `dist/rtl-inject.js` یا `dist/rtl.css` جداگانه‌ای در asar نیست. بوت (اسکن + ناظر) با `DOMContentLoaded`/`load` زمان‌بندی می‌شود؛ خطای بوت در کنسول لاگ می‌شود، نه ساکت.
- `rtl-inject.js` با یک ناظر (`MutationObserver`, throttleشده با `requestAnimationFrame`) متن‌های جدید چت استریم‌شده را هم پوشش می‌دهد، به‌علاوه یک شنونده `input` (capture روی document) که فیلدهای `input`/`textarea` فارسی را سبک و بدون اسکن کامل برمی‌گرداند. تشخیص فارسی با regex انجام می‌شود:
  `[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]`
- الگوریتم «عمیق‌ترین بلاک»: برای هر گره متنی فارسی، فقط نزدیک‌ترین جد بلاکی (p, div, li, h1-h6, blockquote, section, article, …، همچنین a/button/option) به `dir="rtl"` + کلاس `ag-rtl` می‌شود؛ کانتینر بزرگ بدون متن مستقیم فارسی دست نمی‌خورد (پاراگراف انگلیسی همسایه LTR می‌ماند). `html`/`body` هرگز flip نمی‌شوند. هنگام flip، فونت از طریق CSSOM هم ست می‌شود (`el.style.fontFamily`) تا حتی با CSP سخت‌گیرانه کار کند؛ `textAlign=right` فقط وقتی که وسط‌چین نباشد.
- بلاک‌های `pre`/`code` بدون فارسی LTR می‌مانند (خوانایی کد حفظ می‌شود)؛ فارسی داخل `<pre><code>` همان `pre` را RTL می‌کند.
- **محدودیت شناخته‌شده:** محتوای داخل مهمان `<webview>` (پن کمکی مرورگر) ممکن است هوک اصلی را نگیرد. اگر دیدید، در issue/یادداشت بعدی `preload` اختصاصی webview اضافه می‌کنیم.
- **محدودیت شناخته‌شده (Shadow DOM):** محتوای داخل Shadow DOM توسط اسکن پیمایش نمی‌شود (در UI فعلی مشاهده نشده؛ به‌عنوان مرز شناخته‌شده ثبت شده است).

## چرا نسخهٔ اول کار نکرد: sandbox

- نسخهٔ بررسی اولیه (`2.22.0`) از **Electron 44.3.0** استفاده می‌کند؛ ساختار
  `dist/preload.js` و رفتار sandbox در `2.32.1` هم تأیید شد. از Electron ۲۰ به
  بعد، رندررها به‌صورت پیش‌فرض **sandbox** هستند و اپ هم `sandbox:false` ست
  نکرده است.
- در preload سندباکس‌شده، تابع `require` فقط یک polyfill محدود است (فقط ماژول‌های `electron`/`events`/`timers`/`url`). پس `require("fs")` و `require("./rtl-inject.js")` در هوک قدیمی هر دو throw می‌کردند و هوک ساکت هیچ‌کاری نمی‌کرد: نه فایل لاگ، نه RTL، نه تغییر فونت.
- راه‌حل (نسخه ۳): هوک کاملاً **خودکفا** شد — سورس injector در زمان پچ inline می‌شود؛ بدون `require` فایل محلی، بدون `fs`، بدون `process`؛ فقط DOM و console. همه‌چیز در `try/catch` است تا preload اصلی اپ هرگز نشکند. راستی‌آزمایی اسکریپت هم همین را assert می‌کند: بعد از مارکر هیچ `require(` نیست.
- معماری جدید: `rtl.css` داخل `rtl-inject.js` (ثابت `AG_RTL_CSS`) inline می‌شود، بعد کل injector جای `/*__AG_RTL_INJECTOR__*/` در `preload-hook.js` می‌نشیند و یک بلاک واحد به `dist/preload.js` append می‌شود. فایل‌های `dist/rtl-inject.js` و `dist/rtl.css` دیگر وجود ندارند.

## تشخیص سالم بودن پچ (diagnostics)

- عنوان پنجره در لحظه بوت به‌صورت best-effort با پیشوند `[RTL] ` ست می‌شود (تشخیص گذرا)؛ اپ معمولاً بلافاصله عنوان را بازنویسی می‌کند، پس ماندگار نبودن آن به‌معنای خرابی پچ نیست.
- تگ `<html>` اتریبیوت `data-ag-rtl="<تعداد>"` می‌گیرد (تعداد بلاک‌های flipشده در بوت).
- لاگ کنسول: `[rtl] boot ok flipped=N` (موفق) یا `[rtl] boot failed:` (خطا). برای دیدن لاگ رندرر، اپ را با `ELECTRON_ENABLE_LOGGING=1` اجرا کنید.

## پیش‌نیازها

- macOS (اسکریپت مخصوص باندل `.app` مک است).
- نصب **فونت وزیرمتن** در سیستم (پچ embed نمی‌کند، فقط ارجاع می‌دهد):
  1. از صفحه رسمی وزیرمتن دانلود کنید: https://github.com/rastikerdar/vazirmatn
     (یا از Google Fonts: https://fonts.google.com/specimen/Vazirmatn)
  2. فایل‌های فونت را در **Font Book** باز و Install کنید.
  3. با `Font Book` بررسی کنید نام خانواده دقیقاً `Vazirmatn` باشد.
- ابزارهای `node`/`npx` (برای باز/بسته‌بندی `app.asar`) — با `node --version` بررسی کنید. `sudo` لازم نیست.

## اجرا (یک خط)

```bash
tools/apply-rtl-patch.sh
```

این دستور نسخه RTL را می‌سازد (یا به‌روزرسانی می‌کند)، امضای ad-hoc می‌زند و در پایان برنامه را باز می‌کند. گزینه‌ها:

```bash
tools/apply-rtl-patch.sh --source /Applications/Antigravity.app \
  --target "/Applications/Antigravity RTL.app" --no-launch
```

کدهای خروجی: `0` موفق | `2` خطای ورودی/منبع | `3` خطای ابزار | `4` خطای پچ/راستی‌آزمایی.

## بعد از هر آپدیت Antigravity

1. اول نسخه **اصلی** را آپدیت کنید (آپدیت خودکار فقط روی نسخه اصلی انجام شود).
2. بعد اسکریپت را دوباره اجرا کنید تا نسخه RTL جدید ساخته شود:
   ```bash
   tools/apply-rtl-patch.sh
   ```
   اجرای مجدد بی‌خطر است (idempotent): هوک تکراری اضافه نمی‌شود و نسخه اصلی دست نمی‌خورد.
3. اگر آپدیت الگوی بایت `language_server` را عوض کرده باشد،
   `tools/patch-region-bypass.py` با خطای «gate signature not found» متوقف
   می‌شود؛ در آن صورت الگوی جدید را از پچرهای مرجع (بخش Region bypass) بگیرید.
4. آپدیت خودکار داخل نسخهٔ RTL عمداً خاموش است؛ وگرنه `electron-updater`
   نسخهٔ رسمی را دانلود و هنگام خروج نصب می‌کرد و هر دو پچ را پاک می‌کرد.

## عیب‌یابی

| علامت | علت محتمل | راه‌حل |
|---|---|---|
| مک می‌گوید برنامه «damaged» است یا باز نمی‌شود | Gatekeeper به امضای ad-hoc اعتماد نکرده | `xattr -dr com.apple.quarantine "/Applications/Antigravity RTL.app"` (اسکریپت خودش این را انجام می‌دهد؛ اگر لازم شد دستی تکرار کنید) |
| با دابل‌کلیک هیچ اتفاقی نمی‌افتد | امضا خراب شده | خروجی اسکریپت را ببینید؛ مرحله `[7/8]` و `[8/8]` باید موفق باشند. دوباره اجرا کنید |
| `main.log` می‌گوید «Language server crashed: killed by signal SIGKILL» و صفحه سفید است | `language_server` پچ شده ولی امضای کهنهٔ گوگل روی آن مانده؛ macOS هنگام اجرای صفحهٔ تغییرکرده آن را می‌کشد | build را دوباره اجرا کنید؛ اسکریپت حالا اول خود باینری را ad-hoc امضا می‌کند و بعد باندل را. بررسی: `codesign -dv --verbose=2 "/Applications/Antigravity RTL.app/Contents/Resources/bin/language_server" 2>&1 \| grep Signature` باید `adhoc` بدهد |
| «User location is not supported» یا «Unable to verify account eligibility» | پچ منطقه اعمال نشده یا نسخهٔ اصلی آپدیت شده | `python3 tools/patch-region-bypass.py --app "/Applications/Antigravity RTL.app" --check` و در صورت نیاز build دوباره |
| ورود انجام می‌شود ولی درخواست‌ها به گوگل نمی‌رسند | شبکه به `accounts.google.com` / `*.googleapis.com` دسترسی ندارد | `bash tools/launch-rtl.sh --proxy socks5://127.0.0.1:10808` |
| فارسی‌ها Tahoma هستند نه Vazirmatn | فونت در سیستم نصب نیست | بخش پیش‌نیازها را انجام دهید و برنامه را کامل ببندید و دوباره باز کنید |
| یک ناحیه خاص هنوز LTR است | احتمالاً داخل `<webview>` مهمان است | محدودیت شناخته‌شده (بالا)؛ گزارش دهید تا پوشش webview اضافه شود |
| کندی محسوس در چت‌های خیلی طولانی | اسکن DOM | ناظر throttle شده است؛ اگر ادامه داشت گزارش دهید |
| `source app.asar not found` (کد ۲) | مسیر `--source` اشتباه است | مسیر دقیق `Antigravity.app` را بدهید |

## سوالات پرتکرار

- **آیا نسخه اصلی خراب می‌شود؟** نه. اسکریپت فقط می‌خواندش (`rsync` از source به target) و همه تغییرات روی کپی است. تست خودکار هم «دست‌نخورده ماندن منبع» را assert می‌کند.
- **آیا با هر آپدیت باید کاری کنم؟** بله، فقط همین یک خط: `tools/apply-rtl-patch.sh`.
- **چرا `dir=auto` کافی نبود؟** چون `dir=auto` جهت را از روی **اولین** کاراکتر قوی تعیین می‌کند؛ پاراگرافی که با انگلیسی شروع ولی فارسی دارد، LTR می‌ماند. قانون ما: «یک کاراکتر فارسی → کل بلاک RTL».
- **متن خالص انگلیسی چه می‌شود؟** هیچ تغییری: نه فونت عوض می‌شود، نه جهت.

## چک‌لیست تست دستی (روی برنامه واقعی)

بعد از اجرای اسکریپت، این موارد را یک‌بار با چشم بررسی کنید:

1. پاراگراف مختلط که با انگلیسی شروع می‌شود (مثل `Hello سلام دنیا`) → کامل RTL با فونت Vazirmatn.
2. پاراگراف خالص انگلیسی → بدون تغییر LTR.
3. آیتم‌های todo و گزینه‌های سوال چندگزینه‌ای مختلط → RTL صحیح.
4. نمایش فایل با کامنت فارسی → RTL؛ بلاک کد بدون فارسی → LTR.
5. اجرای مجدد اسکریپت → نسخه RTL سالم بازسازی می‌شود (idempotent).

## وضعیت تأیید 2.32.1 (۲۰۲۶-۱۱-۱۷)

| مورد | نتیجه |
|---|---|
| build | `./rtl-harness build antigravity --yes` — pass (۸ مرحله) |
| خروجی | `/Applications/Antigravity RTL.app` نسخهٔ `2.32.1` |
| bundle id | `com.google.antigravity.rtl` |
| hook RTL | یک مارکر در `dist/preload.js`؛ `[rtl] boot ok flipped=0` در کنسول رندرر |
| پچ منطقه | `hasValidAuth=true` (arm64، offset `0x25d2cd0`) |
| امضای باینری | ad-hoc با entitlement `com.apple.security.cs.allow-jit` |
| `./rtl-harness verify antigravity` | `codesign: ok`، `verify: ok` |
| اجرای واقعی | `language_server` زنده، `get_auth_status valid=true`، `Auth succeeded`، بدون `SIGKILL` |
| آپدیت خودکار | خاموش در `dist/updater.js` (no-op شدن `startAutoUpdateChecks` و `checkForUpdates`) |
| برنامهٔ اصلی | دست‌نخورده؛ امضای Google LLC و `codesign --verify` سالم |

محدودیت: ورود با یک اکانت کاملاً جدید تست نشده؛ شواهد از نشست موجود روی همین
میزبان است. اگر شبکه به گوگل دسترسی نداشته باشد، پچ باینری کافی نیست و باید
از `tools/launch-rtl.sh --proxy ...` استفاده شود.

## ساختار این ریپو

```
tools/apply-rtl-patch.sh    # اسکریپت کپی + پچ RTL + پچ منطقه + امضا (re-runnable)
tools/patch-region-bypass.py # پچ hasValidAuth روی language_server (check/patch)
tools/launch-rtl.sh         # اجرای RTL با پروکسی محلی (بدون TUN)
assets/preload-hook.js      # قالب هوک خودکفا با توکن /*__AG_RTL_INJECTOR__*/ (تست: tests/preload-hook.test.mjs)
assets/rtl-inject.js        # آشکارساز فارسی + MutationObserver + شنونده input (تست: tests/rtl-inject.test.mjs)
assets/rtl.css              # استایل اسکوپ‌شده Vazirmatn (تست: tests/rtl-css.test.mjs)
tests/region-bypass.test.mjs # تست پچ باینری روی باندل تقلبی
tests/e2e-rtl-patch.sh      # تست سرتاسری روی باندل تقلبی (به /Applications دست نمی‌زند)
tests/cli-exit-codes.sh     # قرارداد کدهای خروجی اسکریپت
docs/FA-rtl-guide.md        # همین راهنما
```

نکته معماری (v3): در asar نهایی فقط `dist/preload.js` پچ می‌شود (بلاک inline)؛ `dist/rtl-inject.js` و `dist/rtl.css` جداگانه وجود ندارند.

اجرای تست‌ها: `node --test tests/` و `bash tests/e2e-rtl-patch.sh`.
---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
