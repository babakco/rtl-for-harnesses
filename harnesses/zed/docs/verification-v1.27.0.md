# شواهد تأیید — Zed-RTL v1.27.0

تاریخ: ۱۴۰۵/۰۸/۱۵ (2026-11-06)
میزبان: macOS (Darwin)، Apple Silicon (arm64)
Slug: `zed`

## نسخه‌ها

| مورد | مقدار |
|---|---|
| برنامهٔ اصلی | `/Applications/Zed.app` — `1.27.0` |
| تگ سورس | `v1.27.0` (commit `c84af5b99cbc366d675064e52b23664a015b6e35`) |
| خروجی | `/Applications/Zed-RTL.app` — `1.27.0` |
| Bundle ID خروجی | `dev.zed.Zed-RTL` |
| بکاپ نسخهٔ قبلی | `/Applications/Zed-RTL.app.backup-20261106-185013` |

## پیش‌نیاز محیط

- Xcode 27.2 SDK، Metal Toolchain `27B47` (`xcodebuild -downloadComponent MetalToolchain` نصب شد)
- Rust toolchain از `rust-toolchain.toml` سورس: `1.98.1`
- Vazirmatn نصب‌شده؛ `apply-settings.sh` کلیدهای فونت را merge کرد
  (بکاپ: `~/.config/zed/settings.json.backup-20261106-185014`)

## اعمال پچ‌ها

پوشهٔ جدید `patches/v1.27.0/` شامل هفت پچ است. هر هفت پچ روی checkout تازهٔ
تگ `v1.27.0` با `git apply --check` تأیید و سپس اعمال شدند:

```text
01-markdown-rtl.patch              clean
02-message-editor-rtl.patch        clean
03-editor-cursor-rtl.patch         clean
04-agent-thread-padding.patch      clean
05-gpui-rtl-rows.patch             clean
06-editor-arrows-rtl.patch         clean
07-gpui-apple-rtl-space.patch      clean
```

تغییرات لازم نسبت به `v1.18.1`:

- `crates/gpui_macos/src/text_system.rs` به
  `crates/gpui_apple/src/text_system.rs` منتقل شده بود؛ پچ ۰۷ با نام
  `07-gpui-apple-rtl-space.patch` بازسازی شد.
- `MarkdownElementBuilder` دیگر فیلد `code_chip_corner_radius` ندارد؛
  فیلد `block_rtl_stack` و helperهای `current_block_rtl` /
  `effective_block_align` دستی به ساختار جدید اضافه شدند.
- امضای `WrappedLineLayout::position_for_index` کمی عوض شده بود
  (`line_end_indices` بدون `mut`)؛ بدنهٔ پچ روی نسخهٔ جدید بازنویسی شد.
- هانک تست موقت `zed_rtl_tmp_row_order` (که در پچ قدیمی بود) حذف شد.

## تایپ‌چک

```text
cargo check -p markdown -p agent_ui -p editor -p gpui
Finished `dev` profile [unoptimized + debuginfo] target(s) in 2m 49s
```

پس از حذف یک warning بی‌خطر (`unused_mut` روی closure در `chunk_logical_spans`)،
بیلد release بدون خطا تمام شد.

## بیلد و نصب

```text
./rtl-harness build zed --yes --relaunch
...
Finished `release` profile [optimized + debuginfo] target(s) in 10m 24s
Bundled .../bundle/osx/Zed.app
==> Rebranding to Zed-RTL
==> Ad-hoc code signing…
==> Installed. First launch: right-click > Open (ad-hoc signature).
==> DONE: /Applications/Zed-RTL.app  (from Zed v1.27.0 + ZED-RTL patches)
output:    /Applications/Zed-RTL.app
version:   1.27.0
bundle id: dev.zed.Zed-RTL
codesign:  ok
verify:    ok
launched: /Applications/Zed-RTL.app
```

`codesign --verify --deep --strict /Applications/Zed-RTL.app` → موفق.
پروسهٔ `Zed-RTL.app/Contents/MacOS/zed` بعد از launch فعال بود.

## تست منطق

```text
./rtl-harness test zed
running 4 tests
test rtl::tests::arabic_hebrew_and_marks_count_as_rtl ... ok
test rtl::tests::detects_persian_anywhere_in_line ... ok
test rtl::tests::code_with_rtl_string_stays_detectable_but_caller_excludes_code ... ok
test rtl::tests::pure_ltr_is_not_rtl ... ok
test result: ok. 4 passed; 0 failed
```

## وضعیت detect پس از به‌روزرسانی manifest

```text
slug  source   output   output bundle id    status
zed   1.27.0   1.27.0   dev.zed.Zed-RTL     ok
```

## هشدارها و محدودیت‌ها

- پروفایل `~/.config/zed` بین `Zed.app` و `Zed-RTL.app` مشترک است؛
  هم‌زمان اجرا نکنید.
- امضای ad-hoc است؛ اولین اجرا ممکن است به راست‌کلیک → Open نیاز داشته باشد.
- تأیید بصری رفتار RTL در چت/کد توسط کاربر انجام نشده است؛ این سند فقط
  شواهد build/verify/run را ثبت می‌کند.
- بیلد اول به `Metal Toolchain` نیاز داشت؛ اسکریپت حالا قبل از شروع، نبود آن
  را با پیام روشن گزارش می‌کند.

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
