# تأیید و شواهد

تاریخ تأیید: ۲۰۲۶-۱۰-۲۲ (UTC)
میزبان: macOS 27.0.1، arm64
Node.js: 26.12.0

این سند فقط نتایجی را ثبت می‌کند که در همین مخزن یا روی همین میزبان اجرا شده‌اند.
«تأیید خروجی موجود» با «بازسازی از سورس» یکی نیست؛ تفاوت در جدول‌ها مشخص شده است.

## ۱. بررسی‌های ایستا

| بررسی | نتیجه |
|---|---|
| `node --test tests/` | ۲۱ تست، ۲۱ pass، ۰ fail |
| `node scripts/check-repo.mjs` | ۲۵۷ فایل، ۰ خطا، ۰ hit حریم خصوصی |
| `node --check bin/rtl-harness.mjs` | pass |
| `node --check bin/lib/manifest.mjs` | pass |
| `node --check bin/lib/commands.mjs` | pass |
| `node --check scripts/check-repo.mjs` | pass |
| `clang -fsyntax-only -fobjc-arc harnesses/github-copilot/injector/copilot_rtl_inject.m` | pass |
| `bash -n` روی همهٔ `harnesses/**/*.sh` | pass |
| `bash -n rtl-harness` | pass |
| `strings -a harnesses/github-copilot/injector/copilot_rtl_inject.dylib` | هیچ `/Users/` یا نام کاربری ندارد |

تست‌های CLI شامل manifest، مسیر `cwd`، گسترش `$HOME`، refusal پچ درجا بدون
`--allow-in-place`، dry-run درجا، parse آرگومان‌ها و جدول خروجی است.
تست‌های checker شامل تشخیص مسیر شخصی، کلید OpenAI، allowlist نام توسعه‌دهنده،
placeholder، فایل ممنوع، فایل بزرگ‌تر از ۵ مگابایت، حالت missing-docs،
اسکن فایل‌های منبع و خواندن فایل binary بزرگ‌تر از ۱ مگابایت از index است.
اسکنر پسوندهای منبع مانند `.m`، `.h`، `.c`، `.cpp`، `.rs`، `.swift` و
`.patch` را هم به‌صورت متنی بررسی می‌کند.

## ۲. smoke تست CLI

| دستور | نتیجه |
|---|---|
| `./rtl-harness list` | ۱۵ ردیف |
| `./rtl-harness info zcode` | مسیرها، bundle ID، profile و warning درست |
| `./rtl-harness detect` | ۱۵ ردیف؛ ۱۱ `ok` و ۴ `version-drift` |
| `./rtl-harness doctor` | macOS/Node/disk و readiness هر ۱۵ هارنس |
| `./rtl-harness build zcode --dry-run` | plan چاپ شد؛ هیچ فایلی تغییر نکرد |
| `./rtl-harness build github-copilot --dry-run` | `IN-PLACE` و هشدار پشتیبان؛ هیچ فایلی تغییر نکرد |
| `./rtl-harness build zcode` بدون `--yes` | فقط plan؛ بدون اجرا (non-interactive) |

`doctor` نبود `cargo` و `rustc` را گزارش کرد. این برای buildهای Electron
مانع نیست، اما Zed و Cline را در این میزبان غیرقابل build می‌کند.

## ۳. تأیید خروجی‌های موجود (بدون rebuild)

همهٔ ۱۵ خروجی که از قبل روی این میزبان نصب بودند، با
`./rtl-harness verify <slug>` بررسی شدند:

| معیار | نتیجه |
|---|---|
| وجود خروجی | ۱۵ از ۱۵ |
| تطابق `outputBundleId` | ۱۵ از ۱۵ |
| `codesign --verify --deep --strict` | ۱۵ از ۱۵ |
| `verify` دستور هارنس | ۱۵ از ۱۵ |

این جدول **rebuild** نیست. فقط نشان می‌دهد خروجی‌های موجود با manifest
سازگارند و امضای معتبر دارند. به‌جز ZCode،‏ Qoder و Cursor، هیچ هارنس دیگری
در این مخزن از سورس بازسازی نشد.

## ۴. ZCode smoke build (تأییدشده)

| مرحله | نتیجه |
|---|---|
| source | `/Applications/ZCode.app` — نسخهٔ `3.16.2` |
| command | `node bin/zcode-rtl-patch.mjs` در `harnesses/zcode` |
| output | `/Applications/ZCode-RTL.app` |
| bundle id | `dev.zcode.app.rtl` |
| codesign | `ok` |
| `./rtl-harness verify zcode` | `ok` |
| launch | برنامه باز شد؛ renderer از `app.asar` بارگذاری شد؛ سپس quit شد |

build از نسخهٔ اصلی کپی می‌کند، auto-update را خاموش می‌کند، helperها را
تغییر نام می‌دهد و امضای ad-hoc می‌زند. برنامهٔ اصلی `ZCode.app` دست‌نخورده
ماند. پوشهٔ موقت `harnesses/zcode/build` بعد از تأیید حذف شد و commit نمی‌شود.
`lastVerifiedVersion` برای ZCode در manifest به `3.16.2` به‌روزرسانی شد.

## ۴ب. Qoder smoke build (تأییدشده)

| مرحله | نتیجه |
|---|---|
| source | `/Applications/Qoder.app` — نسخهٔ `0.4.9` |
| command | `bash patch-qoder-rtl.sh` در `harnesses/qoder` |
| output | `/Applications/Qoder-RTL.app` |
| bundle id | `com.qoder.app.rtl` |
| codesign | `ok` |
| `./rtl-harness verify qoder` | `ok` |
| launch | برنامه باز شد؛ `window.__qoderRTL.version` برابر `3.2.0` بود؛ سپس quit شد |
| auto-update patch | لنگر `main.js` در 0.4.9 پیدا نشد؛ طبق طراحی skip شد |

build از نسخهٔ اصلی کپی می‌کند و Qoder اصلی دست‌نخورده می‌ماند. پچ اختیاری
خاموش‌کردن بررسی خودکار آپدیت در این نسخه اعمال نشد؛ تزریق RTL و فونت‌ها
مستقل از آن انجام شد. `lastVerifiedVersion` برای Qoder در manifest به `0.4.9`
به‌روزرسانی شد.

## ۴ج. Cursor smoke build (تأییدشده)

| مرحله | نتیجه |
|---|---|
| source | `/Applications/Cursor.app` — نسخهٔ `3.26.16` |
| command | `bash patch-cursor-rtl.sh` در `harnesses/cursor` |
| output | `/Applications/Cursor-RTL.app` |
| bundle id | `com.todesktop.230313mzl4w4u92.rtl` |
| flags امضا | `0x2(adhoc)` — بدون hardened runtime |
| codesign | `codesign --verify --deep --strict` برابر `ok` |
| `./rtl-harness verify cursor` | `ok` |
| launch | برنامه با پروفایل موقت باز شد؛ URL بارگذاری `Cursor-RTL.app` را تأیید کرد؛ سپس quit شد |
| runtime RTL | `window.__cursorRTL.version` برابر `1.0.0`؛ فونت Vazirmatn با `document.fonts.check` تأیید شد |
| پاراگراف فارسی با شروع انگلیسی | `dir=rtl`، کلاس `cursor-rtl-fa`، فونت Vazirmatn |
| آیتم لیست فارسی | `dir=rtl` + Vazirmatn |
| پاراگراف کاملاً انگلیسی | بدون تغییر، LTR با فونت سیستم |
| بلاک کد حاوی نظر فارسی | بدون کلاس RTL، LTR و monospace ماند |

نکتهٔ فنی ۱ (امضا): اولین build با
`--preserve-metadata=entitlements,flags,runtime` امضا شد و برنامه در استارت
با خطای dyld «different Team IDs» مرد؛ چون hardened runtime قابلیت Library
Validation را روشن می‌کند و امضای ad-hoc هیچ Team ID ندارد. با حذف `runtime`
(حفظ entitlements برای `allow-jit`) برنامه بالا آمد. این یافته فقط در اسکریپت
Cursor اعمال شد؛ هارنس‌های قدیمی‌تر که هنوز `flags,runtime` را حفظ می‌کنند
در این مخزن launch-test نشدند.

نکتهٔ فنی ۲ (ورودی تایپ، patch v1.0.1): کاربر گزارش داد متن تایپ‌شده در
ورودی پرامپت RTL نمی‌شود، در حالی که پاسخ چت درست بود. بازتولید با CDP نشان
داد نود `<p>` داخل ProseMirror بعد از علامت‌گذاری از DOM جدا می‌شود
(`isConnected: false`)؛ یعنی ProseMirror نودهای پاراگراف را بازسازی می‌کند
و صفت‌های خارجی دور ریخته می‌شوند، ولی `dir` روی خود کانتینر ادیتور می‌ماند.
فیکس: علامت ورودی (`cursor-rtl-input`) روی کانتینر پایدار می‌نشیند و CSS
جهت/فونت را آبشاری به پاراگراف‌ها می‌دهد؛ علامت‌گذاری بلوک داخلی داخل
ورودی‌ها حذف شد. راستی‌آزمایی زنده: با تایپ فارسی، کانتینر `dir=rtl` گرفت و
پاراگراف `rtl/right/Vazirmatn` شد؛ با جایگزینی متن انگلیسی خالص، علامت‌ها
برگردانده شدند و ورودی LTR شد. خروجی چت (رگرسیون) همچنان RTL است.

`lastVerifiedVersion` برای Cursor در manifest به `3.26.16` به‌روزرسانی شد.

## ۴د. Freebuff smoke build (تأییدشده)

| مرحله | نتیجه |
|---|---|
| source | `/Applications/Freebuff.app` — نسخهٔ `0.0.204` |
| command | `./rtl-harness build freebuff --yes --relaunch` |
| output | `/Applications/Freebuff-RTL.app` — نسخهٔ `0.0.204` |
| bundle id | `com.freebuff.desktop.rtl` |
| codesign | `ok` |
| `./rtl-harness verify freebuff` | `ok` |
| `./rtl-harness test freebuff` | ۳۰/۳۰ pass |
| launch | پنجرهٔ hosted باز شد (renderer با `freebuff-host-version=0.0.204`) |
| runtime عنوان‌های فارسی | `dir=rtl`، `text-align=right`، `font-family` با Vazirmatn در ابتدا |
| runtime ورودی چت | تایپ واقعی با `webContents.insertText` → `ceDir=rtl`، `ceAlign=right`، `ceFont=Vazirmatn` |
| فونت | `document.fonts.check('16px Vazirmatn','سلام')` برابر `true` |
| نشانه‌های تزریق | `[data-fbf-rtl="1"]` = ۵، `[dir="rtl"]` = ۸ |
| خودآپدیت RTL | خاموش؛ `FREEBUFF_DISABLE_UPDATE_CHECK=1` در `LSEnvironment` و در `ps eww` پروسه دیده شد |
| cache آپدیت | `@codebufffreebuff-desktop-updater-rtl` (جدا از برنامهٔ اصلی) |
| دستور یک‌مرحله‌ای | `./rtl-harness build freebuff --yes --relaunch` → بستن هر دو نسخه، build، verify، اجرا |

از 0.0.196 رابط چت از `https://freebuff.com` در یک `BrowserWindow` جدا لود
می‌شود؛ بنابراین پچ در دو لایه اعمال می‌شود: پوستهٔ محلی
(`orchestrator/ui`) و یک hook داخل `app.asar`
(`electron/hosted-workspace.cjs`) که `rtl-inject/{patch.css,rtl.js}` را روی
`dom-ready` تزریق می‌کند. تأیید بالا با یک probe موقت از همان مسیر انجام شد
(برنامه پورت remote-debugging ندارد)؛ برای ورودی چت از
`webContents.insertText` استفاده شد، چون تزریق مستقیم `textContent` توسط
ProseMirror/React بازنویسی می‌شود و نتیجهٔ گمراه‌کننده می‌دهد. پس از تأیید،
build تمیز دوباره گرفته شد؛ هیچ probe‌ای در خروجی نهایی نماند.

`lastVerifiedVersion` برای Freebuff در manifest به `0.0.204` به‌روزرسانی شد.

## ۴هـ. DeepSeek Harness smoke build (تأییدشده)

| مرحله | نتیجه |
|---|---|
| source | `/Applications/DeepSeek Harness.app` — نسخهٔ `0.2.2-rc.1` |
| command | `./rtl-harness build deepseek-harness --yes` |
| output | `/Applications/DeepSeek Harness-RTL.app` — نسخهٔ `0.2.2-rc.1` |
| bundle id | `com.deepseek.dsh.rtl` |
| helper bundles | ۴ helper به نام `DeepSeek Harness-RTL Helper` تغییر نام یافت |
| asar header sha256 | `3a9ebf112a83a325bdea1ed47145def7e2fb8f5be0af23f66103bc1952f32734` |
| codesign | `ok` (ad-hoc با entitlements اصلی JIT) |
| `./rtl-harness verify deepseek-harness` | `ok` |
| launch | برنامه باز شد؛ پروسهٔ main، GPU، network و renderer زنده ماندند و هیچ crash report ثبت نشد |
| خودآپدیت RTL | خاموش (اسکریپت هارنس) |

`testedVersion` این هارنس `0.2.1-rc.3` است و نسخهٔ نصب‌شده `0.2.2-rc.1`؛ یعنی
`detect` وضعیت `version-drift` نشان می‌دهد. build و verify روی نسخهٔ جدید پاس
شد، بنابراین `lastVerifiedVersion` در manifest به `0.2.2-rc.1` به‌روزرسانی شد.
`testedVersion` دست‌نخورده ماند چون مرجع آن مستندات پروژهٔ منبع است، نه میزبان.
تأیید بصری RTL در رابط این نسخه انجام نشده است.

## ۴و. Antigravity 2.32.1 smoke build + region bypass (تأییدشده)

تاریخ: ۲۰۲۶-۱۱-۱۷ | میزبان: macOS arm64 | منبع: `/Applications/Antigravity.app` نسخهٔ `2.32.1`

| مرحله | نتیجه |
|---|---|
| `./rtl-harness build antigravity --yes` | pass (۸ مرحله) |
| output | `/Applications/Antigravity RTL.app` — نسخهٔ `2.32.1` |
| bundle id | `com.google.antigravity.rtl` |
| helper bundles | ۴ helper به `Antigravity RTL Helper` تغییر نام یافت |
| RTL hook | یک مارکر در `dist/preload.js`؛ `[rtl] boot ok flipped=0` در کنسول رندرر |
| region bypass | `hasValidAuth=true` در `language_server` (arm64، offset `0x25d2cd0`) |
| امضای باینری | ad-hoc با entitlement `com.apple.security.cs.allow-jit` |
| `codesign --verify --deep --strict` | ok |
| `./rtl-harness verify antigravity` | ok |
| اجرای واقعی | main/GPU/renderer زنده؛ `language_server` زنده؛ `get_auth_status valid=true`؛ `Auth succeeded`؛ بدون `SIGKILL` |
| خودآپدیت RTL | خاموش (`dist/updater.js`: `startAutoUpdateChecks` و `checkForUpdates` no-op) |
| برنامهٔ اصلی | دست‌نخورده؛ امضای Google LLC و `codesign --verify` سالم |

نکتهٔ مهم: `codesign --deep` فایل‌های `Contents/Resources/bin` را امضا نمی‌کند.
بار اول باینری پچ‌شده با امضای کهنهٔ گوگل ماند و macOS هنگام اجرای صفحهٔ
تغییرکرده آن را با `SIGKILL` کشت. اسکریپت حالا اول خود `language_server` را
(با entitlement استخراج‌شده) و بعد کل باندل را امضا می‌کند.

محدودیت: ورود با یک اکانت کاملاً جدید تست نشده؛ شواهد از نشست موجود روی همین
میزبان است.

## ۵. تست‌های خود هارنس‌ها

| هارنس | شمار تست | نتیجه |
|---|---|---|
| `zcode` | ۹ | pass |
| `freebuff` | ۳۰ | pass (۲۶ قاعدهٔ جهت + ۴ آزمون asar) |
| `codex` | ۸۲ | pass |
| `antigravity` | ۲۳ | pass (۱۹ تست RTL + ۴ تست پچ منطقه، ۲۰۲۶-۱۱-۱۷) |
| `cursor` | ۶ | pass |
| `zed` | — | اجرا نشد: `cargo` نصب نیست |
| سایر هارنس‌ها | — | تست خودکار در این مخزن ثبت نشده |

`./rtl-harness test --all` به دلیل نبود `cargo` برای Zed با کد ۱ پایان
می‌یابد. اجرای جداگانهٔ چهار هارنس بالا موفق است. این محدودیت میزبان است، نه
شکست تست کد.

## ۶. تطابق فایل‌ها

مقایسهٔ SHA-256 فایل‌های کپی‌شده (کد، payload، فونت و تست؛ بدون README و
مستندات بازنویسی‌شده):

| معیار | نتیجه |
|---|---|
| فایل‌های یکسان | ۱۵۹ |
| فایل‌های عمداً کپی‌نشده | ۱۵ (build cache، parity، backup، installer غیرمرتبط) |
| تغییر عمدی | ۴ (`zcode/package.json`؛ حذف اسکریپت parity، `github-copilot/build.sh`؛ install_name و حداقل macOS، `github-copilot/injector/copilot_rtl_inject.m`؛ حذف دو مسیر مطلق، و dylib بازسازی‌شده) |
| mismatch غیرمنتظره | ۰ |

مسیرهای مطلق منبع در این سند ثبت نشده‌اند.

## ۷. بررسی خوانندهٔ تازه

با خواندن فقط `AGENTS.md`، `manifest.json` و `README.md`:

- slug درست `zcode` پیدا شد؛
- خروجی `/Applications/ZCode-RTL.app` و پروفایل مشترک تشخیص داده شد؛
- دستور dry-run و verify تولید شد؛
- `build github-copilot --dry-run` بدون اجازه، فقط هشدار `IN-PLACE` چاپ کرد
  و اجرا نشد؛
- هیچ مسیر شخصی یا credential لازم نبود.

## ۸. محدودیت‌ها و کارهای باقی‌مانده

- ۱۳ هارنس دیگر در این مخزن از سورس rebuild نشدند؛ فقط خروجی موجودشان
  read-only تأیید شد (به‌علاوهٔ smoke build جدید Cursor).
- Zed و Cline به دلیل نبود Rust/Cargo build نشدند؛ Cline علاوه بر آن به
  شبکه، Bun و Xcode CLT نیاز دارد.
- تأیید بصری RTL در همهٔ برنامه‌ها انجام نشده؛ ZCode فقط launch شد.
- GitHub Copilot درجا تست نشد؛ این کار نیاز به اجازهٔ صریح و پشتیبان دارد.
- `version-drift` برای Codex، Qoder، Cline و GitHub Copilot دیده شد؛ Qoder با
  وجود drift با نسخهٔ 0.4.9 build و verify شد.
- مخزن عمومی در <https://github.com/babakco/rtl-for-harnesses> منتشر شد؛
  دسترسی نوشتن فقط برای مالک است.
- اسکن `--staged` باید درست قبل از commit نهایی دوباره اجرا شود.

## ۹. نتیجه

انتشار عمومی با تأیید صریح مالک انجام شد: اسکلت، CLI، manifest، ۱۵ هارنس،
مستندات فارسی، اسکن حریم خصوصی و smoke build ZCode و Qoder در
<https://github.com/babakco/rtl-for-harnesses> منتشر شدند. دسترسی نوشتن فقط
برای مالک است. هارنس Cursor (شانزدهم) بعد از انتشار اضافه شد و هنوز push
نشده است.

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../AUTHORS.md)
