# Verification — ZED-RTL v10 on `v1.29.1`

> تاریخ بیلد: ۱۴۰۵/۰۸/۲۸ (۲۰۲۶-۱۱-۱۹) — بیلد v10 روی تگ `v1.29.1`

## ۱. مبنا و روش پورت

| مورد | مقدار |
|---|---|
| تگ مبنا | `v1.29.1` — commit `2f58040` (release ۲۰۲۶-۱۱-۱۸) |
| نسخه قبلی نصب‌شده کاربر | `1.27.0` (بیلد ۷ نوامبر ۲۰۲۶، مستندنشده) |
| روش پورت | cherry-pick حالت اعمال‌شده v1.27.x (شاخه `rtl-v1.27`، commit پایه `c84af5b`) روی تگ جدید |
| مرجع متنی v1.27.x | `patches/reference-v1.27.x-applied.diff` (۱۲ فایل + `rtl.rs`، ~۱۳۷۸ خط) |

نتیجه merge: **۸ فایل از ۱۲ auto-merge تمیز**، ۴ تداخل دستی:

| فایل | نوع تداخل | حل |
|---|---|---|
| `crates/gpui/src/elements/text.rs` | upstream بهینه‌سازی `SharedString::new_static` در call-site | ترکیب: `new_static` + آرگومان `rtl_base=false` |
| `crates/gpui/src/text_system.rs` | ریفکتور upstream: helper جدید `fn font_runs` + امضای کش | بازنویسی `layout_line_with_direction` با ساختار جدید؛ `layout_line` با `rtl_base=false` دیپگیت |
| `crates/gpui/src/text_system/line_wrapper.rs` | upstream حذف `is_word_char` و مهاجرت به ICU segmenter | پذیرش ICU؛ تابع RTL قدیمی حذف، تست RTL جدید (`test_rtl_break_indices`) با `\u{...}` escape‌ها اضافه |
| `crates/gpui_apple/src/text_system.rs` | دو تست جدید upstream + تست RTL | هر سه تست نگه داشته شد |

## ۲. اعمال تمیز روی درخت بکر

```text
$ git apply --check patches/v1.29.1/*.patch   (روی checkout تگ v1.29.1)
OK     01-markdown-rtl.patch
OK     02-message-editor-rtl.patch
OK     03-editor-cursor-rtl.patch
OK     04-agent-thread-padding.patch
OK     05-gpui-rtl-rows.patch
OK     06-editor-arrows-rtl.patch
OK     07-gpui-apple-rtl-space.patch
```

## ۳. کامپایل و قالب‌بندی

| چک | نتیجه |
|---|---|
| `cargo check -p gpui -p gpui_apple -p markdown -p agent_ui -p editor` (toolchain `1.98.1` از `rust-toolchain.toml`) | ✅ بدون خطا |
| `rustfmt --edition 2024 --check` روی هر ۱۳ فایل تغییرکرده | ✅ بدون diff |

## ۴. تست‌ها

| سوئیت | نتیجه |
|---|---|
| `cargo test -p gpui --lib` | ✅ ۴۳۱ passed (شامل `test_rtl_break_indices` جدید: مرزهای شکست سطر فارسی/عبری/عبری فقط بعد از فاصله؛ ZWNJ چسبان) |
| `cargo test -p gpui_apple --features font-kit` | ✅ ۲۳ passed (شامل `test_layout_line_rtl_base_direction_reorders_leading_latin` و دو تست جدید upstream) |
| `cargo test -p markdown` | ✅ ۱۹۴ passed |
| `cargo test -p editor --lib` | ✅ ۱۲۲۹ passed |
| `cargo test -p agent_ui --lib` | ✅ ۵۸۵ passed |
| `cargo test` در `tests/rtl_logic` | ✅ ۴ passed |

### ۴.۱. اصلاح کش (پس از سوئیت gpui)

تست جدید upstream ‏`shape_line_shares_its_text_with_the_layout_cache` کشف کرد
که حل اولیه (تبدیل `text` به `&str`) رشته را در کش کلون می‌کند و اشتراک
صفرکپی v1.29 را می‌شکند. حل نهایی: `layout_line_with_direction` هم generic
شد (`Text: AsRef<str>, SharedString: From<Text>`) تا SharedString بدون کلون
به کش برسد. پس از اصلاح، سوئیت کامل gpui سبز شد (۴۳۱ passed).

## ۵. بیلد و نصب

| مورد | مقدار |
|---|---|
| دستور | `./scripts/build-zed-rtl.sh v1.29.1` |
| کامپایل release | ✅ Finished (کل workspace؛ شامل دانلود prebuilt `webrtc.zip` ~۴۰۰MB از GitHub CDN توسط build-script اسکریپت) |
| باندل + ری‌برند | ✅ `CFBundleName/DisplayName = Zed-RTL`، `CFBundleIdentifier = dev.zed.Zed-RTL`، scheme ‏`zed-rtl://` |
| امضا | ✅ ad-hoc — `codesign --verify --deep` معتبر |
| نصب | ✅ `/Applications/Zed-RTL.app` — نسخه قبلی در `/Applications/Zed-RTL.app.backup-20261119-012356` |
| فونت | ✅ `apply-settings.sh` — ۹ کلید مرج شد (بکاپ: `settings.json.backup-20261119-012357`) |

## ۶. یادداشت‌های بیلد (برای نسخه‌های بعدی)

1. **`TERM` باید معتبر باشد**: در شل بدون ترمینال (`TERM=dumb` یا unset) اسکریپت باندل Zed با
   `Term(ColorOutOfRange)` panیک می‌کند. حل: `export TERM=xterm-256color` قبل از اجرا.
2. **اسکریپت بیلد**: fetch تگ حالا از refspec صریح `refs/tags/<TAG>:refs/tags/<TAG>` استفاده می‌کند
   (نسخه‌های جدید git فرم `tag <NAME>` را قبول نمی‌کنند).
3. پوشه `target` پس از این بیلد: `~29GB`.
4. تست‌های `gpui_apple` به feature `font-kit` نیاز دارند: `cargo test -p gpui_apple --features font-kit`.

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
