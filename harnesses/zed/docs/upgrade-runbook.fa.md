# Runbook ارتقای Zed-RTL به نسخهٔ جدید

این سند برای وقتی است که نسخهٔ جدید Zed نصب شده و می‌خواهیم همان قوانین RTL
را روی سورس تازه بسازیم. مسیر مرجع فعلی: **Zed 1.27.0 / `patches/v1.27.0`**.

## ۰) قواعد طلایی

- برنامهٔ اصلی (`/Applications/Zed.app`) را هرگز تغییر ندهید؛ build همیشه
  از سورس تگ همان نسخه انجام می‌شود.
- قبل از شروع، هم `Zed.app` و هم `Zed-RTL.app` را ببندید (پروفایل مشترک است).
- پوشهٔ پچ‌ها با نام **تگ دقیق** ساخته می‌شود: `patches/v1.28.0` برای تگ
  `v1.28.0`.
- اگر پچی تمیز اعمال نشد، آن را در سورس جدید دستی تطبیق بدهید؛ هرگز پچ
  قدیمی را با `--3way` کورکورانه اعمال نکنید.
- `cargo check`/تست‌ها باید قبل از build کامل سبز شوند.
- بعد از build موفق، `manifest.json` و همین اسناد را به‌روز کنید.

## ۱) نسخهٔ نصب‌شده و تگ سورس

```bash
plutil -extract CFBundleShortVersionString raw -o - /Applications/Zed.app/Contents/Info.plist
./rtl-harness detect
```

تگ متناظر را از مخزن Zed ببینید (آخرین تگ‌های پایدار):

```bash
git ls-remote --tags --sort=-v:refname https://github.com/zed-industries/zed.git \
  | grep -v '\^{}' | head -10
```

اگر نسخهٔ نصب‌شده `1.28.0` است، تگ مورد انتظار `v1.28.0` است. اگر تگ
موجود نبود، توقف کنید؛ نسخهٔ نصب‌شده ممکن است build داخلی باشد.

## ۲) ساخت پوشهٔ پچ نسخهٔ جدید

```bash
TAG=v1.28.0
mkdir -p harnesses/zed/patches/"$TAG"
cp harnesses/zed/patches/v1.27.0/*.patch harnesses/zed/patches/"$TAG"/
```

**نکتهٔ مهم:** اگر پچ‌ها را از یک درختِ پچ‌شده بازتولید می‌کنید، فایل جدید
`crates/markdown/src/rtl.rs` را اول `git add -N` کنید؛ وگرنه `git diff` آن را
نمی‌بیند و build با خطای `file not found for module rtl` شکست می‌خورد.

## ۳) تست اعمال پچ‌ها روی سورس تازه

```bash
rm -rf /tmp/zed-rtl-upgrade
git clone --branch "$TAG" --depth 1 https://github.com/zed-industries/zed.git /tmp/zed-rtl-upgrade

for p in harnesses/zed/patches/"$TAG"/*.patch; do
  printf '%s: ' "$(basename "$p")"
  git -C /tmp/zed-rtl-upgrade apply --check "$p" && echo OK || echo FAIL
done
```

اگر همه OK بودند، به مرحلهٔ ۴ بروید.

اگر یکی FAIL کرد:

```bash
git -C /tmp/zed-rtl-upgrade apply --reject harnesses/zed/patches/"$TAG"/05-gpui-rtl-rows.patch
# فایل‌های .rej را بخوانید، همان چند خط را در سورس جدید دستی اعمال کنید،
# سپس پچ را دوباره بسازید:
git -C /tmp/zed-rtl-upgrade add -N crates/markdown/src/rtl.rs   # اگر فایل جدید است
git -C /tmp/zed-rtl-upgrade diff > harnesses/zed/patches/"$TAG"/05-gpui-rtl-rows.patch
```

پچ‌ها باید به ترتیب `01` تا `08` اعمال شوند (ترتیب شماره‌ای خودش تضمین شده
است). هر پچ را بعد از اصلاح دوباره `apply --check` کنید.

## ۴) نقشهٔ پچ‌ها و نقاط حساس upstream

| پچ | فایل‌ها | کاری که می‌کند | نقطهٔ حساس در ارتقا |
|---|---|---|---|
| `01-markdown-rtl` | `crates/markdown/src/{markdown.rs,rtl.rs}` | تشخیص RTL، تراز بلاک، `StyledText::with_rtl_base`، paint هر خط با `text_align` خودش، بولت راست | `MarkdownElementBuilder` (فیلدها/`new`)، `pop_markdown_paragraph/heading`، `pop_markdown_list_item`، `RenderedLine::paint`/`paint_code_chips`، `flush_text` |
| `02-message-editor-rtl` | `crates/agent_ui/src/message_editor.rs` | کادر تایپ: تراز Right + فونت Vazirmatn | بلوک `impl Render for MessageEditor` و `EditorStyle` |
| `03-editor-cursor-rtl` | `crates/editor/src/element.rs` | تراز هر سطر نوشتاری، `LineWithInvisibles.text_align`، inset راست ۱em + عرض اسکرول‌بار، کرسر/hit-test/selection/inlay | `LineWithInvisibles` و `from_chunks`، `draw`/`draw_background`، `alignment_offset`، `layout_visible_cursors`، `point_for_position` |
| `04-agent-thread-padding` | `crates/agent_ui/.../thread_view.rs` | فاصلهٔ راست حباب پیام | ساختار `v_flex` پیام کاربر |
| `05-gpui-rtl-rows` | `crates/gpui/src/text_system/{line,line_layout,line_wrapper}.rs` | چیدمان سطرهای RTL، `x_for_index`/`index_for_x`، `x_for_boundary` هندسی بر اساس جهت هر run، wrap واژه‌ای، کش layout | `paint_line`، `WrappedLineLayout`، `CacheKey`، `is_word_char` |
| `06-editor-arrows-rtl` | `crates/editor/src/navigation.rs` | فلش چپ/راست بصری در سطر RTL | `move_left/right`، `select_left/right` |
| `07-gpui-apple-rtl-space` | `crates/gpui_apple/src/text_system.rs` | اصلاح x منفی گلیف‌های RTL در CoreText | این فایل قبلاً `crates/gpui_macos/src/text_system.rs` بود |
| `08-gpui-rtl-direction` | `crates/gpui/src/{platform.rs,text_system.rs,elements/text.rs}` | جهت پایهٔ RTL (`kCTWritingDirectionAttributeName`)، `shape_line_with_direction`، `StyledText::rtl_base` | `PlatformTextSystem` trait، `TextSystem`/کش، `TextLayout` |

اگر upstream این فایل‌ها را جابه‌جا کرد (مثل انتقال `gpui_macos` به
`gpui_apple` در 1.27)، مسیر را در پچ اصلاح کنید و نام پچ را هم به‌روز کنید.

## ۵) تایپ‌چک و تست‌ها (قبل از build کامل)

```bash
cd /tmp/zed-rtl-upgrade
export PATH="$HOME/.cargo/bin:$PATH"

cargo check -p markdown -p agent_ui -p editor -p gpui
cargo check -p gpui_apple --features font-kit

cargo test -p markdown
cargo test -p gpui --lib text_system::line_layout::tests
cargo test -p gpui_apple --features font-kit --lib text_system::tests
cargo test -p editor --lib element::tests::test_rtl
```

- `markdown` باید ۱۹۳ تست (یا تعداد جدید) را پاس کند.
- `line_layout` باید تست‌های RTL row/caret/index،
  `test_x_for_boundary_rtl_selection_edges` و
  `test_x_for_boundary_mixed_bidi_runs` را پاس کند (۱۴ تست).
- `gpui_apple` تست جهت پایهٔ RTL را (در صورت وجود) پاس کند.
- `editor` تست‌های `test_rtl_row_alignment_for_prose_only` و
  `test_right_alignment_inset_for_rtl_rows` را پاس کند.

## ۶) build و نصب

```bash
cd /path/to/RTL-For-Harness
./rtl-harness build zed --dry-run     # فقط plan؛ تگ پیش‌فرض = نسخهٔ نصب‌شده
./rtl-harness build zed --yes --relaunch
./rtl-harness verify zed
```

اسکریپت build تگ را خودش از `/Applications/Zed.app` می‌خواند. اگر build
نسخهٔ دیگری می‌خواهید:

```bash
bash harnesses/zed/scripts/build-zed-rtl.sh v1.28.0
```

پیش‌نیازهای محیط:

- Xcode CLT
- **Metal Toolchain** (`xcodebuild -downloadComponent MetalToolchain`، یک‌بار)
- Rust toolchain از `rust-toolchain.toml` سورس (خودکار نصب می‌شود)
- Vazirmatn نصب‌شده

خروجی در `/Applications/Zed-RTL.app` نصب می‌شود و نسخهٔ قبلی با پسوند
`.backup-YYYYMMDD-HHMMSS` کنار آن نگه داشته می‌شود.

## ۷) چک‌لیست تأیید بصری

۱. **چت/پاسخ مدل:** پاراگرافی که با `Hello` یا `(` شروع می‌شود و فارسی دارد →
   کل پاراگراف راست‌چین و RTL.
۲. **لیست‌ها:** بولت/شماره در سمت راست و متن فارسی راست‌چین.
۳. **کد:** بلوک کد و متن انگلیسی خالص LTR.
۴. **کادر تایپ:** فارسی راست‌چین؛ کلیک در فضای خالی سمت چپ → کرسر انتهای
   پاراگراف (نه ابتدا)؛ کرسر دیده شود؛ Backspace دقیقاً کاراکتر کنار کرسر
   را پاک کند.
۵. **فایل `.md`:** متن منابع RTL، با فاصلهٔ ۱em + عرض اسکرول‌بار از لبهٔ
   راست (حرف اول نه بریده شود و نه زیر اسکرول‌بار بنشیند). فایل `.rs`/`.py`
   LTR بماند.
۶. **انتخاب/کپی:** هایلایت روی حرف/کلمه/جملهٔ انتخاب‌شده بیفتد (نه بخش
   انتخاب‌نشده)؛ در کادر تایپ، پاسخ مدل و فایل `.md`؛ کپی هم متن درست بدهد.
   انتخاب کامل یک سطر مخلوط هم باید تمام عرض سطر را هایلایت کند.
۷. **متن مخلوط:** جمله‌ای مثل «متن فارسی با AutoClaw در انتها» → کرسر در
   انتهای جمله باید روی لبهٔ راستِ `AutoClaw` بنشیند و Backspace همان
   کاراکتر کنار کرسر را پاک کند (نه کاراکتر عقب‌تر).

اگر موردی خراب بود، قبل از هر تغییر دیگری، اسکرین‌شات/متن دقیق را ثبت کنید.

## ۸) بعد از build موفق

1. `manifest.json`: `testedVersion` و `lastVerifiedVersion` را روی نسخهٔ
   جدید بگذارید.
2. `docs/support-matrix.md` را به‌روز کنید.
3. `harnesses/zed/README.md` (وضعیت نسخه) و
   `harnesses/zed/docs/verification-vX.Y.Z.md` را اضافه/به‌روز کنید.
4. `node scripts/check-repo.mjs` را اجرا کنید.
5. کامیت کنید. اگر پچ جدید ساخته‌اید، پوشهٔ `patches/vX` را هم کامیت کنید.

## ۹) بازگشت (Rollback)

- نصب قبلی: `/Applications/Zed-RTL.app.backup-*` را به
  `/Applications/Zed-RTL.app` برگردانید.
- سورس/پچ: کامیت قبلی همین مخزن نقطهٔ بازگشت است.
- تنظیمات: بکاپ `~/.config/zed/settings.json.backup-*` را برگردانید.

## ۱۰) درس‌های به‌دست‌آمده در 1.27.0

- `crates/gpui_macos/src/text_system.rs` به `crates/gpui_apple` منتقل شد.
- `MarkdownElementBuilder` فیلد `code_chip_corner_radius` را از دست داد و
  `line_end_indices` در `position_for_index` دیگر `mut` نبود.
- `LineLayout::index_for_x` برای سطر visual-RTL باید clampهای بیرون خط را
  آینه کند؛ وگرنه کلیک در فضای خالی چپ، کرسر را به ابتدای پاراگراف می‌برد.
- `StyledText` هنگام paint تراز را از `window.text_style()` می‌گیرد؛ برای
  لیست‌های tight/جدول باید `RenderedLineElement::paint` تراز خود خط را push
  کند.
- تراز Right بدون inset، حرف اول را زیر لبهٔ clip می‌برد؛ `1em` تنها کافی
  نیست، چون عرض اسکرول‌بار ادیتور ۱۵px است و حرف اول دقیقاً زیر آن می‌نشیند.
  inset درست: `font_size + EditorElement::SCROLLBAR_WIDTH`.
- برای تولید پچ، فایل‌های جدید را `git add -N` کنید.
- انتخاب متن RTL: `x_for_index(end)` برای انتهای خط، `width` را برمی‌گرداند
  که در RTL لبهٔ راست است؛ نتیجه هایلایت بخش انتخاب‌نشده می‌شود. از
  `x_for_boundary` و سپس min/max استفاده کنید. برای انتخاب کامل سطر،
  مستقیم `0..width` هایلایت کنید (دو مرز منطقی در سطر مخلوط ممکن است هر دو
  نزدیک یک لبه باشند).
- در `x_for_boundary` هرگز جهت **کل سطر** را مبنا نگیرید. جهت را به‌ازای هر
  run از ترتیب بصری گلیف‌ها استنتاج کنید: گلیف منطقی بعدی سمت راست → LTR
  (مرز = لبهٔ چپ)، سمت چپ → RTL (مرز = لبهٔ راست). مثال نقض: جملهٔ فارسی
  که با `AutoClaw` تمام می‌شود؛ مرز انتهای جمله لبهٔ راست پسوند انگلیسی
  است، نه لبهٔ چپ سطر.
- کرسر RTL هم باید `x_for_boundary(column)` بگیرد، نه `x_for_index(column)`؛
  در غیر این صورت مکان‌نما یک کاراکتر جلوتر از نقطهٔ واقعیِ درج دیده می‌شود
  و Backspace کاراکتر همسایه را حذف می‌کند.
- برای عیب‌یابی چیدمان، موقتاً `bounds.size.width`، `gutter.width`،
  `editor_width`، `wrap_width` و `line.width/x_for_boundary(0)/x_for_boundary(len)`
  را لاگ کنید. مقدار مورد انتظار:
  `wrap = text_width - gutter.margin - (2em + scrollbar + minimap)`. اگر
  `wrap` درست بود، سطرهای کوتاه‌تر از عرض، شکست طبیعی در مرز واژه‌ها هستند.

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
