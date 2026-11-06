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
- **پچ ۰۸ (جدید):** جهت پایهٔ RTL برای پاراگراف‌های مخلوط فارسی/انگلیسی.
  `PlatformTextSystem::layout_line_with_direction` (متد پیش‌فرض) +
  پیاده‌سازی macOS با `kCTWritingDirectionAttributeName` مقدار
  `RTL | Embedding`؛ پرچم از `StyledText::with_rtl_base` به
  `shape_line_with_direction`/`shape_text_with_direction` می‌رسد و در کلید
  کش layout هم ثبت می‌شود. markdown فقط پاراگراف‌های غیرکد دارای RTL را
  RTL-base می‌کند؛ ادیتور پیام به‌ازای هر سطر.
- **اصلاح hit-test:** `LineLayout::index_for_x` برای سطر visual-RTL، کلیک
  در فضای خالی سمت چپ را به انتهای پاراگراف (`None` → `len`) و کلیک سمت
  راست را به ابتدا (`0`) نگاشت می‌کند. تست جدید:
  `test_rtl_index_for_x_outside_line_maps_to_logical_edges` (اول قرمز روی
  منطق قدیمی، بعد سبز).
- **اصلاح کرسر:** `layout_visible_cursors` به‌جای «هر حرف فارسی در هر
  fragment»، از `is_visual_rtl` همان سطر استفاده می‌کند و عرض سلول کرسر
  در لبه‌های آینه‌شده اصلاح شد.
- **رگرسیون تصویر:** شرط `pr_4` فقط برای فلیپ Left→Right اعمال می‌شود
  (`block_needs_rtl_flip`)، نه برای `align="right"` صریح؛ تست
  `test_images_in_html_blocks_follow_text_align` دوباره سبز شد.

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

## نشست دوم — اصلاح کرسر و جهت پایهٔ RTL (۱۴۰۵/۰۸/۱۵)

پس از گزارش کاربر دو اصلاح روی همان `v1.27.0` انجام شد:

### تست‌ها

```text
cargo test -p gpui --lib text_system::line_layout::tests
12 passed; 0 failed

cargo test -p gpui_apple --features font-kit --lib \
  text_system::tests::test_layout_line_rtl_base_direction_reorders_leading_latin
1 passed; 0 failed

cargo test -p markdown
193 passed; 0 failed
```

- تست `test_rtl_index_for_x_outside_line_maps_to_logical_edges` ابتدا روی
  منطق قدیمی قرمز بود (`left: Some(0), right: None`) و بعد از اصلاح سبز شد.
- تست `test_images_in_html_blocks_follow_text_align` روی پچ‌های اولیهٔ
  v1.27.0 شکست می‌خورد (رگرسیون `pr_4` روی `align="right"`) و با
  `block_needs_rtl_flip` سبز شد. این تست در upstream v1.27.0 بدون پچ هم سبز
  است.

### بیلد دوم

```text
./rtl-harness build zed --yes --relaunch
Finished `release` profile ... in 10m 43s
Finished `release` profile ... in 7m 33s
==> Installed. First launch: right-click > Open (ad-hoc signature).
output:    /Applications/Zed-RTL.app
version:   1.27.0
bundle id: dev.zed.Zed-RTL
codesign:  ok
verify:    ok
launched: /Applications/Zed-RTL.app
```

بکاپ نسخهٔ قبلی: `/Applications/Zed-RTL.app.backup-20261106-203416`.
پچ‌ها الان هشت عدد هستند (`01` تا `08`) و هر هشت روی checkout تازهٔ
`v1.27.0` با `git apply --check` تأیید و بازسازی شدند (`DIFF_IDENTICAL`).

## نشست سوم — paint تراز هر خط و بولت راست‌چین (۱۴۰۵/۰۸/۱۵)

گزارش کاربر نشان داد متن **لیست‌های tight** (بدون پاراگراف صریح) و سلول‌های
جدول همچنان چپ‌چین می‌ماند: `RenderedLine.text_align` درست بود، ولی
`StyledText` هنگام paint تراز را از `window.text_style()` (div والد) می‌گرفت
و این divها هیچ‌وقت `text_right` نمی‌شدند.

- `RenderedLineElement::paint` حالا با `window.with_text_style` تراز
  `RenderedLine.text_align` همان خط را اعمال می‌کند؛ پس لیست tight، جدول،
  HTML block و پاراگراف یکسان رفتار می‌کنند.
- `pop_markdown_list_item` برای آیتم فارسی ردیف را با `flex_row_reverse`
  معکوس می‌کند تا بولت/شماره سمت راست بنشیند.
- تست‌ها: `cargo test -p markdown` → **۱۹۳/۱۹۳**.

```text
./rtl-harness build zed --yes --relaunch
Finished `release` profile ... in 9m 51s
Finished `release` profile ... in 7m 08s
output:    /Applications/Zed-RTL.app
version:   1.27.0
bundle id: dev.zed.Zed-RTL
codesign:  ok
verify:    ok
launched: /Applications/Zed-RTL.app
```

بکاپ نسخهٔ قبلی: `/Applications/Zed-RTL.app.backup-20261106-213058`.

## نشست چهارم — RTL در ادیتور اصلی برای فایل‌های نوشتاری (۱۴۰۵/۰۸/۱۵)

درخواست: وقتی فایل `.md` یا نوشتاری باز می‌شود، پاراگراف‌های دارای فارسی
راست‌چین و RTL باشند؛ فایل‌های کد دست‌نخورده بمانند.

- `LineWithInvisibles` فیلد `text_align` گرفت. در `layout_lines`/`layout_line`
  زبان بافر بررسی می‌شود: `Markdown`، `Plain Text`، `Log` (و بافر بدون زبان)
  نوشتاری حساب می‌شوند؛ بقیه (Rust، Python، …) کد.
- در `from_chunks` هر سطر نمایشی جداگانه: اگر نوشتاری باشد و RTL داشته باشد
  `TextAlign::Right` می‌گیرد و با `shape_line_with_direction(..., rtl_base)`
  شکل می‌گیرد. سطرهای انگلیسی خالص LTR می‌مانند.
- paint، prepaint، کرسر، hit-test، selection و اینلای‌ها از تراز همان سطر
  استفاده می‌کنند؛ `EditorLayout.text_align` و `PositionMap.text_align`
  (که دیگر لازم نبودند) حذف شدند.
- سطر راست‌چین حالا `1em` inset از لبهٔ راست دارد
  (`LineWithInvisibles::alignment_offset`) تا اولین کاراکتر زیر لبهٔ clip
  نرود؛ تست `test_right_alignment_inset_for_rtl_rows`.
- تست جدید: `test_rtl_row_alignment_for_prose_only` → سبز.

```text
cargo test -p editor --lib test_rtl_row_alignment_for_prose_only
1 passed

./rtl-harness build zed --yes --relaunch
Finished `release` profile ... in 9m 49s
Finished `release` profile ... in 7m 41s
output:    /Applications/Zed-RTL.app
version:   1.27.0
bundle id: dev.zed.Zed-RTL
codesign:  ok
verify:    ok
launched: /Applications/Zed-RTL.app
```

بکاپ نسخهٔ قبلی: `/Applications/Zed-RTL.app.backup-20261106-220415`.

### اصلاح بریدگی لبهٔ راست

`LineWithInvisibles::alignment_offset` برای `TextAlign::Right` حالا `font_size`
(۱em) از لبهٔ راست فاصله می‌دهد؛ این inset در paint، کرسر و hit-test مشترک
است. تست `test_right_alignment_inset_for_rtl_rows` سبز است.

```text
./rtl-harness build zed --yes --relaunch
Finished `release` profile ... in 10m 25s / 8m 55s
verify: ok — launched
backup: /Applications/Zed-RTL.app.backup-20261106-223850
```

## نشست هفتم — انتخاب متن و مکان‌نمای RTL (۱۴۰۵/۰۸/۱۶)

گزارش کاربر: بخش انتخاب‌نشده هایلایت می‌شد و Backspace یک کاراکتر عقب‌تر را
پاک می‌کرد. علت مشترک: استفاده از `x_for_index` برای مرزهای بصری در RTL.

- `LineLayout::x_for_boundary(index)` اضافه شد: در visual-RTL، مرز
  منطقی ۰ لبهٔ راست و مرز انتهای خط لبهٔ چپ است (لبهٔ گلیف قبلی)؛ برای
  LTR دقیقاً رفتار قبلی.
- `LineWithInvisibles::x_for_boundary` برای ادیتور؛ `paint_highlighted_range`
  حالا محدودهٔ منطقی هر سطر (start/end) را به دو مرز بصری تبدیل و min/max
  می‌کند. این هم ادیتور (کادر تایپ/فایل‌ها) و هم `RenderedText` markdown
  (انتخاب پاسخ‌ها) را پوشش می‌دهد.
- کرسر ادیتور هم از `x_for_boundary(column)` استفاده می‌کند؛ `x_for_index`
  در RTL لبهٔ چپ گلیف همان ایندکس (یک مرز جلوتر) بود و باعث می‌شد مکان‌نما
  جابه‌جا دیده شود و Backspace کاراکتر همسایه را پاک کند. cell width با
  `abs()` و `em_advance` برای block cursor اصلاح شد.
- تست‌ها: `test_x_for_boundary_rtl_selection_edges` (gpui) سبز؛
  `cargo test -p markdown` ۱۹۳/۱۹۳؛ تست‌های editor RTL سبز.

```text
./rtl-harness build zed --yes --relaunch
Finished `release` profile ... in 10m 47s / 7m 59s
verify: ok — launched
backup: /Applications/Zed-RTL.app.backup-20261107-000804
commit: 724e33d
```

وضعیت فعلی: مرز بصری متن مخلوط، انتخاب کامل سطر و فاصله از اسکرول‌بار در
نشست هشتم نهایی شدند و کاربر تأیید کرد؛ همهٔ موارد جدول `reference.fa.md`
تأییدشده‌اند. برای نسخهٔ بعدی، `docs/upgrade-runbook.fa.md` مسیر کامل را
دارد.

## نشست هشتم — مرز بصری متن مخلوط و فاصله از اسکرول‌بار (۱۴۰۵/۰۸/۱۶)

گزارش کاربر: در انتهای جملهٔ RTL (خصوصاً وقتی جمله با کلمه/پسوند انگلیسی
تمام می‌شود) مکان‌نما جای درست نبود؛ حرف اول سطرها زیر اسکرول‌بار راست
می‌رفت؛ و انتخاب کامل سطر مخلوط درست هایلایت نمی‌شد.

- علت ۱: `x_for_boundary` جهت را از **کل سطر** (`is_visual_rtl`) می‌گرفت.
  در سطر مخلوط، مرز انتهای جمله باید لبهٔ راست آخرین run انگلیسی باشد، نه
  لبهٔ چپ سطر. `LineLayout::x_for_boundary` بازنویسی شد تا جهت هر گلیف/run
  را از موقعیت گلیف منطقی بعدی/قبلی استنتاج کند؛ `ShapedLine` برای
  تک‌خوشه از محتوای متن کمک می‌گیرد و `LineWithInvisibles` برای انتهای سطر
  مرز آخرین قطعهٔ متنی را برمی‌گرداند.
- علت ۲: inset راست ۱em (۱۵px) دقیقاً هم‌عرض اسکرول‌بار ادیتور (۱۵px) بود.
  inset به `font_size + EditorElement::SCROLLBAR_WIDTH` (۳۰px) رسید.
- انتخاب کامل سطر: مستقیم `0..width` هایلایت می‌شود؛ در سطر مخلوط دو مرز
  منطقی می‌توانستند هر دو نزدیک یک لبه باشند و هایلایت ناقص/معکوس شود.
- اندازه‌گیری واقعی layout (با لاگ موقت `ZED_RTL_LAYOUT_DEBUG`، سپس حذف):
  `bounds=1728px`، `gutter=87.24px`، `text_width=1640.76px`،
  `scrollbar=15px`، `extended_right=29.76px`، `wrap_width=1606.875px`،
  `em_width/advance=7.38/9px`. در سطر عنوان مخلوط:
  `x_for_boundary(0)=429.77px` (لبهٔ چپ پسوند انگلیسی که در سمت راست سطر
  است) و `x_for_boundary(len)=72px` (لبهٔ راست انتهای منطقی) — یعنی کرسر
  دیگر به لبهٔ اشتباه سطر نمی‌پرد. `wrap_width` هم برابر عرض کامل متن است؛
  سطرهای کوتاه‌تر، شکست طبیعی در مرز واژه‌ها هستند.
- تست‌ها: `line_layout` ۱۴/۱۴ (شامل `test_x_for_boundary_mixed_bidi_runs`)،
  `markdown` ۱۹۳/۱۹۳، `gpui_apple` ۵/۵، editor RTL ۲/۲، harness ۴/۴.

```text
./rtl-harness build zed --yes --relaunch
Finished `release` profile ... in 9m 24s / 7m 51s
verify: ok — launched
backup: /Applications/Zed-RTL.app.backup-20261107-011611
commit: cf104fa (fix(zed): infer RTL caret boundaries per bidi run)
```

پچ نهایی، لاگ‌های موقت env-guarded را ندارد؛ تنها تفاوت بیلد تأییدشده با
پچ، همان `eprintln!`های غیرفعال است و رفتار یکسان است.

**تأیید کاربر:** «نسخهٔ اجراشده درست کار می‌کند» / «درست» (۱۴۰۵/۰۸/۱۶).
انتخاب، مکان‌نما/Backspace، متن مخلوط و فاصله از اسکرول‌بار تأیید شدند.

## هشدارها و محدودیت‌ها

- پروفایل `~/.config/zed` بین `Zed.app` و `Zed-RTL.app` مشترک است؛
  هم‌زمان اجرا نکنید.
- امضای ad-hoc است؛ اولین اجرا ممکن است به راست‌کلیک → Open نیاز داشته باشد.
- تأیید بصری نهایی (۱۴۰۵/۰۸/۱۵): کاربر اعلام کرد ایرادها برطرف شده‌اند —
  پاسخ‌های مدل، لیست‌ها، فایل `.md` و کادر تایپ تأیید شدند.
- برای بازگشت: کامیت‌های `b850537` (پایه)، `a195087`، `96bb2df`، `2760bff`،
  `cd6391c`؛ خروجی نصب‌شده هم در بکاپ‌های تاریخ‌دار نگه داشته شده.
- بیلد اول به `Metal Toolchain` نیاز داشت؛ اسکریپت حالا قبل از شروع، نبود آن
  را با پیام روشن گزارش می‌کند.

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
