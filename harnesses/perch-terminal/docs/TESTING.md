# تست و شواهد

سه لایه تست داریم؛ هیچ‌کدام به دادهٔ واقعی Perch (چت‌ها/حساب) دست نمی‌زنند.

| لایه | دستور | چه چیزی را ثابت می‌کند |
|------|-------|------------------------|
| ۱. payload در Chrome | `./tests/run-mock-test.sh` | منطق RTL/فونت روی یک صفحهٔ نمونه (۳۲ assertion + اسکرین‌شات) |
| ۲. همان تست داخل خود اپ | `./tests/app-mock-test.sh` | تزریق از preload واقعی + خواندن فونت از داخل `app.asar` |
| ۳. بررسی باندل نصب‌شده | `node build/verify-build.js --app …` | ۱۹ چک ساختاری/امضا/متادیتا (در هر `./patch.sh` خودکار اجرا می‌شود) |

لایهٔ ۱ در هر ساخت به‌صورت خودکار اجرا می‌شود (`patch.sh` → `run-mock-test.sh --quiet`)،
پس اگر منطق پچ بشکند، هیچ نسخهٔ خرابی نصب نمی‌شود.

---

## ۱. تست payload (Chrome headless)

```bash
./tests/run-mock-test.sh          # همه خطوط + اسکرین‌شات
./tests/run-mock-test.sh --quiet  # فقط FAIL/SUMMARY
```

`tests/mock.html` صفحه‌ای است با ساختارهایی شبیه UI واقعی: پاراگراف‌های چت، لیست،
بلاک کد هایلایت‌شده، پیش‌نمایش `.md`، منوی ARIA، `<select>`، جدول، composer
(`textarea` + `contenteditable`)، ترمینال xterm، و متن استریمی.

تست، payload واقعی و فونت واقعی (base64) را داخل صفحه تزریق می‌کند و بعد از
اجرا، `getComputedStyle` هر عنصر را می‌سنجد. اسکرین‌شات در
`$TMPDIR/perch-rtl-test/shot.png` ذخیره می‌شود.

### ۳۲ assertion

| گروه | موارد |
|------|-------|
| تشخیص جهت (۶) | پاراگراف انگلیسی LTR؛ فارسی RTL؛ فارسی بعد از `Range: 0-100%`؛ بعد از کلمات انگلیسی؛ بعد از پرانتز؛ بعد از عدد |
| لیست‌ها (۴) | آیتم فارسی RTL؛ لیست تمام‌فارسی آینه می‌شود؛ آیتم انگلیسی LTR؛ لیست مختلط درست است |
| کد (۲) | بلاک کد هایلایت‌شده LTR؛ خط ترمینال LTR |
| متن/مارک‌داون (۳) | `<pre>` متن ساده RTL؛ تیتر و پاراگراف مارک‌داون RTL |
| منو/جدول/سلکت (۶) | آیتم منوی انگلیسی LTR؛ آیتم منوی فارسی RTL؛ menuitemradio فارسی RTL؛ سلول جدول RTL؛ سلول انگلیسی LTR؛ `<select>` با مقدار لاتین LTR و با مقدار فارسی RTL + `dir` روی option |
| composer (۴) | تایپ فارسی در `textarea` → RTL؛ در `contenteditable` → RTL؛ پاراگراف داخلی ادیتور → RTL؛ بازگشت به LTR با متن لاتین |
| استریم (۱) | پاراگراف اضافه‌شده توسط MutationObserver → RTL |
| فونت (۴) | فونت پاراگراف = Vazirmatn؛ فونت composer = Vazirmatn؛ فونت کد مونواسپیس می‌ماند؛ face واقعاً load شده |
| جمع (۲) | ۳۲/۳۲ در Chrome |

آخرین اجرا: **32/32 passed, 0 failed**.

## ۲. تست داخل اپ واقعی

```bash
./tests/app-mock-test.sh
```

- اپ RTL را با `PERCH_DESKTOP_WEB_URL=http://127.0.0.1:8899/` به همان صفحهٔ نمونه
  وصل می‌کند و با `PERCH_E2E_USER_DATA_DIR` یک پروفایل موقت می‌سازد
  (به داده‌های واقعی دست نمی‌زند).
- assertion‌ها از طریق `console.warn` به `desktop-runtime.log` می‌روند و اسکریپت
  آن‌ها را می‌خواند.
- یعنی مسیر کامل تست می‌شود: `app.asar` → `preload.js` (payload inline + فونت
  base64) → تزریق CSS → RTL. از ۱.۲.۰ هیچ `require`/`fs`ی لازم نیست، چون preload
  در Perch 2.5.9 سندباکس است.

آخرین اجرا: **32/32 passed — TITLE RTL-TEST-OK**، همراه با خط
`[perch-rtl] ready v1.2.1 font=Vazirmatn blocks=16 fields=2`.

> نکته: `ELECTRON_RUN_AS_NODE` باید unset باشد (اسکریپت خودش این کار را می‌کند)،
> وگرنه Electron به‌جای اپ، به‌صورت Node اجرا و بی‌درنگ بسته می‌شود.

## ۳. بررسی باندل نصب‌شده

```bash
node build/verify-build.js --app "/Applications/Perch Terminal RTL.app" \
     --expect-version 2.5.8 --payload payload/rtl-patch.js
```

۱۹ چک:

1. وجود باندل و `app.asar`
2. `CFBundleDisplayName = Perch Terminal RTL`
3. `CFBundleIdentifier = app.perchai.desktop.rtl`
4. `CFBundleName` دست‌نخورده (`Perch Terminal`) — لازمهٔ helper ها
5. کلید کهنهٔ `ElectronAsarIntegrity` حذف شده
6. نسخهٔ داخل اپ = نسخهٔ Perch نصب‌شده
7. تعداد entry آرشیو (>۷۰۰۰۰)
8. تعداد فایل‌های unpacked (>۱۰۰)
9. وجود `dist-electron/rtl-patch.js` در آرشیو
10. وجود `dist-electron/rtl-assets/Vazirmatn-Variable.ttf`
11. برابری بایت‌به‌بایت payload داخل اپ با فایل پروژه
12. قلاب‌شدن preload (یا ریدایرکت `rtl-loader.js`)
13. خاموش بودن آپدیت خودکار
14. وجود متادیتای ساخت
15. تطابق نسخهٔ منبع در متادیتا
16. تطابق هش payload در متادیتا
17. نبود attribute قرنطینه (`com.apple.quarantine`)
18. اعتبار امضا (`codesign --verify --strict`)
19. امضای ad-hoc

آخرین اجرا: **19/19**.

## ۴. بازرسی دستی روی UI واقعی (روش)

UI واقعی پشت لاگین است، پس برای سنجش پوشش روی چت واقعی از یک «بیلد تشخیصی»
استفاده شد: کپی اپ + یک اسکریپت کوچک که بعد از ۱۰–۲۸ ثانیه آمار DOM را با
`console.warn` به لاگ می‌فرستد (همان مسیری که تست لایهٔ ۲ استفاده می‌کند).

نتیجه روی یک مکالمهٔ فارسی واقعی:

```
[perch-rtl] ready v1.1.0 font=Vazirmatn blocks=0 fields=0     ← هنگام boot
[perch-diag4] t9000 {"rtlLeaves":44,"flipped":44,"notFlipped":[],
              "sample":["LI.|rtl|disabled: true در Perch معنا ندارد؛…",
                        "P.|rtl|سکیلز: ۱۲ سکیل از ۱۷ سکیل opencode…"]}
```

یعنی: هر ۴۴ بلوک متنی فارسی (پاراگراف‌های پاسخ مدل و آیتم‌های لیست) RTL شده‌اند،
فونت `bodyFont: "Vazirmatn, Inter, …"` است، composer یک `textarea` است و با متن
فارسی `data-perch-rtl-field="rtl"` می‌گیرد.

برای تکرار این بازرسی در آینده: `docs/TESTING.md` §۴ همان روش را با کپی اپ
(`./patch.sh --keep`) انجام دهید و اسکریپت تشخیصی را به staging اضافه کنید.

## ۵. افزودن تست جدید

- برای قاعدهٔ جدید RTL/فونت: یک عنصر به `tests/mock.html` اضافه کنید + یک `ok(...)`
  در بلوک assertion‌ها.
- برای فایل/کلید جدید در باندل: یک `check(...)` به `build/verify-build.js` اضافه کنید.
- بعد از هر تغییر در payload: `./patch.sh --force` (تست لایهٔ ۱ خودکار اجرا می‌شود).

## ۶. کارهایی که تست نمی‌شوند

- ظاهر نهایی روی UI واقعی (نیاز به حساب کاربر و مشاهدهٔ چشمی دارد؛ روش §۴ داده
  می‌شود ولی assertion خودکار روی صفحهٔ زندهٔ Perch نداریم).
- رفت‌وبرگشت آپدیت خودکار (عمداً خاموش است).
- مجوزهای میکروفون/ضبط صفحه برای bundle id جدید (خود macOS یک‌بار می‌پرسد).

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
