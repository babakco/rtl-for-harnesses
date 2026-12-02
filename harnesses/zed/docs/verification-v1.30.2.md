# Verification — ZED-RTL v12 on `v1.30.2`

> تاریخ بیلد: ۱۴۰۵/۰۹/۱۰ (۲۰۲۶-۱۲-۰۱) — بیلد v12 روی تگ `v1.30.2`

## ۱. مبنا

| مورد | مقدار |
|---|---|
| تگ مبنا | `v1.30.2` — commit `610ea4b` (release ۲۰۲۶-۱۱-۲۵) |
| نسخه قبلی | `v1.29.3` (v11، commit `d01b134`) |
| پچ‌ها | `patches/v1.30.2/` — ۷ پچ |
| منبع نسخه | GitHub Releases API: آخرین release پایدار `v1.30.2` است (`v1.31.0-pre` هنوز prerelease است) |

## ۲. تداخل‌ها: یک مورد (پچ ۰۳)

diff بین `v1.29.3` و `v1.30.2` شش فایل از فایل‌های پچ‌شده را لمس می‌کند.
شش پچ تمیز خوردند:

```text
$ git apply --check patches/v1.30.2/*.patch   (روی checkout تگ v1.30.2)
OK     01-markdown-rtl.patch
OK     02-message-editor-rtl.patch
CONFLICT 03-editor-cursor-rtl.patch   -> crates/editor/src/element.rs:7604
OK     04-agent-thread-padding.patch
OK     05-gpui-rtl-rows.patch
OK     06-editor-arrows-rtl.patch
OK     07-gpui-apple-rtl-space.patch
```

علت: upstream در `layout_lines` مقدار `line.clone().into()` را به
`line.as_str().into()` تغییر داده بود. پچ ۰۳ با `git apply -3` و رفع دستی یک
هانک حل شد؛ خروجی نهایی با `git diff` بازتولید و در `patches/v1.30.2/` ذخیره شد.
همه هفت پچ با `git apply --check --reverse` روی درخت نهایی **برگشت‌پذیر** هستند،
یعنی معادل دقیق diff مبنای `v1.30.2` هستند.

## ۳. سه ایراد چیدمان فارسی که در v12 رفع شد

مبنای تشخیص، پروب مستقیم CoreText روی فونت Vazirmatn ۱۶px است
(`/tmp/probe_*.swift` در ماشین بیلد؛ اعداد در README بخش ۲.۵).

### ۳.۱. شکستن سطر از انتهای منطقی

شبیه‌سازی دقیق خط لوله Zed (`layout_line` → `compute_wrap_boundaries` →
`paint_line`) روی جمله:

```text
"این یک جمله فارسی است که باید در چند سطر شکسته شود و درست نمایش داده شود"
wrap = 120px
```

| | سطرها (بالا → پایین) |
|---|---|
| قبل (v11) | `ای` / ` یک جمله فارس` / ` است که باید د` / ` چند سطر شکست` / ` شود و درس` / ` نمایش داده شو` |
| بعد (v12) | `این یک جمله` / `فارسی است که` / `باید در چند` / `سطر شکسته` / `شود و درست` / `نمایش داده شود` |

سطر اول از ۴ بایت به یک عبارت کامل رسید و سطر کوتاه (پسماند) به پایین بلوک
منتقل شد — همان رفتار یک ترمینال/ادیتور معمولی.

### ۳.۲. اندازه‌گیری عرض برای soft-wrap

| نمونه | shaped | جمع per-char | خطا |
|---|---|---|---|
| `سلام دنیا` | 58.28 | 80.15 | +37.5% |
| `این یک جمله فارسی است که باید شکسته شود` | 292.31 | 378.31 | +29.4% |
| `می‌توانم کمکتان کنم` | 126.48 | 174.97 | +38.3% |
| `برنامه‌نویسی فارسی در ترمینال` | 184.67 | 254.72 | +37.9% |

`TextSystem::cluster_widths` یک‌بار خط را شکل می‌دهد و عرض هر کلاستر را از
فاصله گلیف‌ها می‌گیرد؛ جمع این عرض‌ها به‌طور جبری برابر `layout.width` است
(تلکسوپی: `Σ(x[i+1]-x[i]) + (width - x[last]) = width - x[0] = width`).

### ۳.۳. فلش‌ها

`navigation.rs` دیگر کل سطر را آینه نمی‌کند. جهت با قاعده UAX #9 N1/N2 از
نزدیک‌ترین کاراکتر قوی گرفته می‌شود؛ کرسر در لبه‌های سطر از خط خارج نمی‌شود.

## ۴. تست‌ها

| سوئیت | نتیجه |
|---|---|
| `cargo test -p gpui --lib` | ✅ **۴۵۳ passed**, 0 failed, 2 ignored |
| `cargo test -p editor --lib display_map` | ✅ **۸۹ passed**, 0 failed |
| `cargo test -p gpui --lib text_system::line_layout` | ✅ ۲۱ passed (شامل ۴ تست جدید RTL) |

تست‌های جدید در `crates/gpui/src/text_system/line_layout.rs`:

- `test_rtl_wrap_breaks_at_word_boundaries` — هیچ سطری کلمه را از وسط نمی‌شکند.
- `test_rtl_wrap_fills_from_the_logical_head` — سطر اول پر و سطر کوتاه در پایین.
- `test_ltr_wrap_order_is_unchanged` — مسیر LTR بیت‌به‌بیت دست‌نخورده.
- تست upstream `test_wrap_right_to_left_text` یک انتظارش به‌روز شد
  (`glyph_ix 4 → 3`): سطر اول حالا اسپیس انتهایی را هم می‌گیرد و تا عرض کامل
  پر می‌شود؛ از نظر بصری یکسان ولی از نظر هندسی دقیق‌تر.

## ۵. بیلد

دو بیلد اجرا شد: بیلد کامل اول، و بعد یک بیلد دوباره پس از `rustfmt` روی
تست‌های جدید (فقط whitespace). اعداد نهایی:

| مورد | مقدار |
|---|---|
| روش | `./script/bundle-mac` در `~/src/zed-rtl-build` |
| لاگ (بیلد نهایی) | `/tmp/zed-rtl-build-1302-final.log` |
| لاگ (بیلد اول) | `/tmp/zed-rtl-build-1302.log` |
| نتیجه | ✅ `EXIT:0` — **۰ خطا، ۰ warning کامپایل** |
| زمان | بیلد کامل ۲۴:۵۷ — بیلد دوباره (۲۲۱ crate) ۲۲:۲۹ |
| باندل خروجی | `target/aarch64-apple-darwin/release/dmg/Zed.app` (۱۷۵ MB) |
| نسخه باندل | `CFBundleShortVersionString = 1.30.2`، `CFBundleVersion = 20261201.121041` |
| DMG | `target/aarch64-apple-darwin/release/Zed-aarch64.dmg` |

تنها پیام غیرعادی لاگ، هشدار امضای بدون entitlements است که برای امضای
ad-hoc محلی طبیعی است (`SENTRY_AUTH_TOKEN` هم تنظیم نشده، پس آپلود Sentry رد شد).
تنها `warning:` لاگ، خط `zed@1.30.2: Info: using … hash for ZED_COMMIT_SHA`
است که build script چاپ می‌کند، نه کامپایلر.

### ۵.۱. نصب

| مورد | مقدار |
|---|---|
| ری‌برند | `CFBundleName/DisplayName = Zed-RTL`، `CFBundleIdentifier = dev.zed.Zed-RTL`، scheme = `zed-rtl` |
| امضا | `codesign --force --deep --sign -` → `Signature=adhoc`, `Identifier=dev.zed.Zed-RTL`, `valid on disk` |
| مسیر نصب | `/Applications/Zed-RTL.app` (۱۷۵ MB) |
| پشتیبان نسخه v11 | `/Applications/Zed-RTL.app.backup-20261201-152310` (۱۷۷ MB، نسخه ۱.۲۹.۳) |
| فونت | `scripts/apply-settings.sh` اجرا شد؛ پشتیبان `~/.config/zed/settings.json.backup-20261201-152315` |
| تست اجرا | `.../MacOS/zed --version` → باینری اجرا شد و usage خودش را چاپ کرد (فایل سالم و قابل اجرا) |

### ۵.۲. بازتولید‌پذیری پچ‌ها

روی یک checkout تازه از تگ `v1.30.2` (بدون هیچ کامیت اضافه) هر هفت پچ اعمال شد:

```text
01-markdown-rtl.patch            OK
02-message-editor-rtl.patch      OK
03-editor-cursor-rtl.patch       OK
04-agent-thread-padding.patch    OK
05-gpui-rtl-rows.patch           OK
06-editor-arrows-rtl.patch       OK
07-gpui-apple-rtl-space.patch    OK
```

سپس درخت حاصل با شاخه‌ای که بیلد از آن گرفته شد مقایسه شد:

```text
$ git diff --stat rtl-v1.30.2     # فقط crates/markdown/src/rtl.rs
$ git show rtl-v1.30.2:crates/markdown/src/rtl.rs | diff - crates/markdown/src/rtl.rs
IDENTICAL
$ git diff --stat rtl-v1.30.2 -- . ':!crates/markdown/src/rtl.rs'
(خالی)
```

تفاوت ظاهری فقط به‌خاطر این است که `git apply` فایل تازه‌ساخته را stage نمی‌کند؛
**محتوا بایت‌به‌بایت یکسان است**. یعنی بیلد نصب‌شده دقیقاً از همین هفت پچ
روی `v1.30.2` بازتولید می‌شود.

این بررسی **دو بار** انجام شد: یک‌بار روی پچ‌های اولیه، و یک‌بار دیگر پس از
`rustfmt` روی تست‌های `line_layout.rs` (پچ ۰۵ دوباره تولید شد). نتیجه هر دو بار
یکسان بود. `rustfmt --check --edition 2024` روی شش فایل اصلی پچ‌شده الان پاک است.

## ۶. آنچه تأیید نشده

- **تأیید بصری پنجره v12 انجام نشده است.** باینری نصب‌شده اجرا و پاسخ می‌دهد
  (`zed --version` → usage)، ولی گرفتن اسکرین‌شات از محیط بیلد ممکن نشد
  (`screencapture` → `could not create image from display`: نبود دسترسی
  Screen Recording). پس آنچه *اندازه‌گیری و تست واحد* تأیید می‌کند، چیدمان
  سطر/عرض/فلش‌ها است؛ آنچه *چشم* باید تأیید کند، شکل نهایی روی صفحه است.
- **اولین اجرا:** چون امضا ad-hoc است، بار اول راست‌کلیک → Open لازم است
  (یا `xattr -dr com.apple.quarantine /Applications/Zed-RTL.app`).
- **رنگ‌آمیزی نحوی در سطر چند‌استایله RTL** رفع نشده (README بخش ۵، مورد ۶):
  وقتی یک سطر چند استایل داشته باشد، تقسیم گلیف‌ها به استایل ممکن است ترتیب
  بصری را جابه‌جا کند. این مورد در v12 دست نخورده است.

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
