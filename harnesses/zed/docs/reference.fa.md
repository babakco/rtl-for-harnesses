# Zed-RTL — پچ فارسی/راست‌چین برای Zed

پچ سورس‌کد Zed برای:

1. استفاده از فونت **Vazirmatn** در کادر تایپ چت ایجنت و پاسخ‌های ایجنت،
2. نمایش **راست‌چین (RTL)** خودکار هر پاراگراف که حداقل یک کلمه فارسی
   (یا عربی/عبری) داشته باشد — **حتی اگر کلمه اول انگلیسی باشد**.

- نسخه مبنا: **`v1.27.0`** (برابر `/Applications/Zed.app` نسخه `1.27.0`؛
  تاریخچه: نسخهٔ اولیه روی `v1.18.1` ساخته شد)
- تحویلی اصلی (به تصمیم کاربر): **پچ روی نسخه نصب‌شده** —
  `/Applications/Zed-RTL.app` از روی `Zed.app` نصب‌شده ساخته شد
  (کپی + هویت جدا + امضای ad-hoc + فونت Vazirmatn).
  بیلد نهایی از سورس با هشت پچ انجام می‌شود.

## وضعیت (آخرین به‌روزرسانی: ۱۴۰۵/۰۸/۱۶ — Zed 1.27.0 ✅)

> **نسخهٔ فعلی:** `patches/v1.27.0/` (۸ پچ) روی سورس تگ `v1.27.0` تمیز اعمال
> می‌شود، `cargo check` کرت‌های تغییریافته و سوئیت‌های markdown/gpui/editor
> سبز هستند، و `Zed-RTL.app` در `/Applications` با `verify: ok` نصب شده است.
> جابه‌جایی‌های مهم نسبت به پورت اولیه: پچ ۰۷ از `crates/gpui_macos` به
> `crates/gpui_apple/src/text_system.rs` منتقل شد، پچ ۰۸ (جهت پایهٔ RTL)
> اضافه شد، RTL ادیتور برای فایل‌های نوشتاری آمد، و مرز بصری کرسر/انتخاب
> برای **متن مخلوط RTL/LTR** بر اساس جهت هر run نهایی شد.

> **نسخهٔ پایدار فعلی:** `Zed-RTL` روی **1.27.0** (بیلد ۱۴۰۵/۰۸/۱۶).
> تاریخچه: نسخهٔ اولیه روی `v1.18.1` (تگ `zed-rtl-v1.18.1-v9`) ساخته شد.
> شواهد کامل در `docs/verification-v1.27.0.md` است.

| بیلد/تغییر | مقدار |
|---|---|
| آخرین بیلد | `/Applications/Zed-RTL.app` — 1.27.0، `verify: ok` |
| بکاپ قبلی | `/Applications/Zed-RTL.app.backup-20261107-011611` |
| کامیت‌های کلیدی | `b850537` پایه، `a195087` جهت/کرسر، `2760bff` ادیتور، `cd6391c` inset، `724e33d` انتخاب/کرسر، `cf104fa` مرز مخلوط + اسکرول‌بار |

| کار | وضعیت |
|---|---|
| `Zed-RTL.app` در `/Applications` | ✅ **بیلد واقعی از سورس + ۸ پچ** (1.27.0، امضای strict معتبر) |
| راست‌چین خودکار پاراگراف فارسی (پاسخ‌ها) | ✅ تأیید بصری کاربر |
| کادر تایپ فارسی (راست‌چین + Vazirmatn ۱۷) | ✅ تأیید بصری کاربر |
| جهت پایهٔ RTL برای پاراگراف مخلوط فارسی/انگلیسی (حتی با شروع انگلیسی/علامت) | ✅ پچ ۰۸ |
| hit-test فضای خالی سمت چپ سطر RTL (کلیک باید انتهای پاراگراف باشد) | ✅ اصلاح `index_for_x` |
| انتخاب متن/کلمه/جمله در RTL (هایلایت روی بخش انتخاب‌شده) | ✅ `x_for_boundary` — تأیید بصری کاربر |
| مکان‌نما و Backspace روی مرز درست کاراکتر | ✅ کرسر با `x_for_boundary` — تأیید بصری کاربر |
| مکان‌نمای انتهای جملهٔ RTL با پسوند/کلمهٔ انگلیسی (متن مخلوط) | ✅ مرز بصری هر run (`test_x_for_boundary_mixed_bidi_runs`) — تأیید کاربر |
| فاصلهٔ حرف اول سطر RTL از اسکرول‌بار راست | ✅ inset = ۱em + عرض اسکرول‌بار (۳۰px) — تأیید کاربر |
| انتخاب کامل یک سطر مخلوط RTL/LTR | ✅ هایلایت ۰..عرض سطر (بدون هایلایت معکوس) |
| ترسیم کرسر فقط برای سطرهای visual-RTL (سطر انگلیسی داخل باکس فارسی) | ✅ اصلاح `layout_visible_cursors` |
| RTL در ادیتور اصلی برای فایل‌های نوشتاری (`Markdown`/`Plain Text`/`Log`) | ✅ پچ ۰۳، تأیید بصری کاربر |
| اسپیس انتهایی (بدون پرش کلمات/کرسر) | ✅ تأیید بصری کاربر (پچ 07) |
| فلش‌های بصری در سطر فارسی | ✅ تأیید بصری کاربر (پچ 06) |
| عرض/شکست سطرهای RTL | ✅ `wrap_width` برابر عرض کامل متن است (۱۶۰۶.۹px در پنجرهٔ ۱۷۲۸px)؛ کوتاهی ظاهری، شکست طبیعی در مرز واژه‌هاست |
| فونت Vazirmatn در هر دو برنامه | ✅ انجام شد (via `settings.json` مشترک، `auto_update: false`) |
| سوئیت‌ها (markdown ۱۹۳، gpui line_layout ۱۴، editor RTL، harness ۴) | ✅ همه سبز |
| ارتقا به نسخه بعدی Zed | ➖ [`docs/upgrade-runbook.fa.md`](upgrade-runbook.fa.md) |

> بعد از اعمال تنظیمات، Zed را کامل ببند و دوباره باز کن تا فونت اعمال شود.
> اولین اجرای `Zed-RTL.app`: راست‌کلیک → Open (به‌خاطر امضای ad-hoc).

## ساختار مخزن

| مسیر | توضیح |
|---|---|
| `README.md` | همین راهنما — تمام دانش پروژه اینجاست |
| `scripts/build-zed-rtl.sh` | **اسکریپت اصلی**: clone تگ، اعمال پچ‌ها، بیلد/باندل/نصب |
| `scripts/make-rtl-app-from-installed.sh` | فقط fallback ظاهری (کپی نسخه نصب‌شده + فونت/هویت؛ RTL واقعی نیست) |
| `patches/new-files/rtl.rs` | ماژول کمکی تشخیص RTL (مسیر اختیاری سورس) |
| `patches/v1.27.0/01-markdown-rtl.patch` | پاسخ‌های ایجنت: تشخیص RTL + تراز **بلاک** پاراگراف/تیتر |
| `patches/v1.27.0/02-message-editor-rtl.patch` | کادر تایپ: چرخش باکس + فونت مستقیم Vazirmatn |
| `patches/v1.27.0/03-editor-cursor-rtl.patch` | ادیتور: تراز هر سطر نوشتاری، `x_for_boundary` برای کرسر/انتخاب/hit-test، inset راست ۱em + عرض اسکرول‌بار |
| `patches/v1.27.0/04-agent-thread-padding.patch` | فاصلهٔ راست حباب پیام کاربر برای overlay اسکرول‌بار |
| `patches/v1.27.0/05-gpui-rtl-rows.patch` | چیدمان/ترسیم سطرهای RTL، `x_for_index`/`index_for_x`/`x_for_boundary` هندسی بر اساس جهت هر run، wrap واژه‌ای |
| `patches/v1.27.0/06-editor-arrows-rtl.patch` | فلش‌های چپ/راست در سطر فارسی (حرکت بصری) |
| `patches/v1.27.0/07-gpui-apple-rtl-space.patch` | اصلاح x منفی گلیف‌های RTL در CoreText (`gpui_apple`) |
| `patches/v1.27.0/08-gpui-rtl-direction.patch` | جهت پایهٔ پاراگراف RTL برای متن مخلوط فارسی/انگلیسی (CoreText + plumbing در gpui) |
| `scripts/apply-patches.sh` | اختیاری: اعمال پچ سورس + تایپ‌چک (بدون بیلد) |
| `scripts/build-zed-rtl.sh` | بیلد کامل `.app` از سورس (زمان‌بر) |
| `scripts/test-rtl-logic.sh` | تست منطق RTL با target بیرون از مخزن |
| `docs/upgrade-runbook.fa.md` | **runbook ارتقا** — نقشهٔ ۸ پچ، تست‌ها، چک‌لیست، rollback |
| `docs/verification-v1.27.0.md` | شواهد تأیید (build/apply/check/verify/run) |
| `scripts/apply-settings.sh` | فعال‌سازی فوری فونت Vazirmatn (انجام شد) |
| `settings/zed-rtl.settings.json` | قطعه تنظیمات فونت (JSONC) |
| `tests/rtl_logic/` | تست مستقل منطق (`cargo test` / `cargo run`) |

## شروع سریع

```bash
# ۱) ساخت Zed-RTL از نسخه نصب‌شده (انجام شد؛ بعد از هر آپدیت Zed تکرار کن):
./scripts/make-rtl-app-from-installed.sh

# ۲) فونت Vazirmatn (انجام شد؛ در هر دو برنامه مشترک است):
./scripts/apply-settings.sh
```

## چرا «پچ نسخه نصب‌شده» برای راست‌چین خودکار کافی نیست؟

Zed نیتیو کامپایل‌شده (Rust + GPUI) است — داخل `.app` کد ماشین است، نه
HTML/CSS/JS مثل اپ‌های Electron (همان‌هایی که در `/Applications` با پسوند
`-RTL` داری). پس رفتار جدید (تشخیص فارسی و چرخش تراز) را **نمی‌شود به باینری
نصب‌شده تزریق کرد**؛ تنها راهش تغییر سورس + بیلد است. به تصمیم تو بیلد انجام
نشد، پس وضعیت دقیق `Zed-RTL.app` فعلی این است:

- ✅ برنامه جدا با نام/آیکن داک جدا (`dev.zed.Zed-RTL`، scheme ‏`zed-rtl://`)
- ✅ فونت Vazirmatn در چت و پاسخ‌ها (حروف فارسی با وزیرمتن رندر می‌شوند)
- ✅ **راست‌چین خودکار**: بیلد ۱۴۰۵/۰۶/۱۶ از سورس + هر دو پچ انجام شد؛ هر
  پاراگراف پاسخ که کلمه فارسی داشته باشد (حتی با شروع انگلیسی) راست‌چین
  می‌شود، انگلیسی خالص و بلوک کد چپ‌چین می‌مانند (تست عملکردی: بخش ۳.۶)
- ⚠️ `auto_update` خاموش شد تا آپدیت خودکار، برنامه پچ‌شده را با نسخه رسمی
  جایگزین نکند؛ بعد از هر آپدیت Zed رسمی، `build-zed-rtl.sh` را دوباره اجرا کن

---

## ۱. Zed چت ایجنت را چطور رندر می‌کند (یافته‌های کالبدشکافی سورس v1.18.1)

Zed برنامه **نیتیو Rust + فریم‌ورک GPUI** است (نه Electron)؛ پس «CSS تزریق کردن»
ممکن نیست و تنها راه درست، **پچ سورس + بیلد مجدد** است.

### ۱.۱. پاسخ‌های ایجنت → `crates/markdown`

- فایل اصلی: `crates/markdown/src/markdown.rs` (حدود ۷۱۸۰ خط در v1.18.1)
- پاسخ ایجنت به‌صورت مارک‌داون parse و به المنت‌های GPUI تبدیل می‌شود.
- هر پاراگراف با `push_markdown_paragraph` باز و متن آن سطر‌به‌سطر در
  `MarkdownElementBuilder::push_text` جمع (`pending_line`) و در انتها با
  **`flush_text`** به `StyledText` + `RenderedLine` تبدیل می‌شود.
- تراز هر سطر (`RenderedLine.text_align`) در `flush_text` از استایل جاری خوانده
  می‌شود و موقع paint با `alignment_offset_for_segment` آفست راست‌چین/وسط‌چین
  محاسبه می‌شود؛ یعنی **تغییر `text_align` در `flush_text` برای راست‌چین شدن
  کل سطر کافی است** (نیازی به دست‌کاری div والد نیست — عمداً دست نخورده تا
  پچ در نسخه‌های بعدی هم تمیز اعمال شود).
- فونت متن از `ThemeSettings` می‌آید:
  - متن پاسخ: `agent_ui_font_family` (وگرنه `ui_font_family`)
  - کد inline/بلوک: `agent_buffer_font_family` (وگرنه `buffer_font_family`)

### ۱.۲. کادر تایپ → `crates/agent_ui/src/message_editor.rs`

- ویجت `MessageEditor` یک `Editor` (بافر واقعی) را با `EditorElement` رندر می‌کند
  (تابع `render` حدود خط ۲۰۰۵).
- استایل متن ورودی همان‌جاست: `font_family: settings.agent_buffer_font_family()`.
- ادیتور بافر **تراز پاراگرافی ندارد** (تک‌ستونه، چپ‌چین)؛ پس برای ورودی،
  چرخش در سطح کل باکس انجام می‌شود (بخش ۲.۲).

### ۱.۳. موتور متن GPUI

- شکل‌دهی حروف (shaping) و ترتیب BiDi داخل سطر را خود پلتفرم (CoreText در macOS)
  انجام می‌دهد؛ چیزی که کم بود فقط **تراز راست کل سطر** بود — همان که پچ اضافه می‌کند.
- `TextAlign::{Left, Center, Right}` در `crates/gpui/src/style.rs` تعریف شده است.

---

## ۲. پچ‌ها دقیقاً چه می‌کنند

### ۲.۱. `01-markdown-rtl.patch` — پاسخ‌های ایجنت (سطح بلاک واقعی)

۱. فایل جدید **`crates/markdown/src/rtl.rs`** با دو تابع:
   - `is_rtl_char(c)`: بازه‌های `0590..=08FF` (عبری، عربی شامل فارسی `0600..=06FF`،
     سریانی…)، فرم‌های نمایشی `FB50..=FDFF` و `FE70..=FEFF`، و نشانه‌های صریح
     `200F/202B/202E/2066..=2069`.
   - `contains_rtl(text)`: وجود حداقل **یک** کاراکتر RTL در متن.
۲. در `flush_text`: هر سطر فارسی `RenderedLine.text_align = Right` می‌گیرد
   (درست‌بودن سلکشن و hit-test).
۳. **نکته مهم (درس v1)**: خود `text_align` سطر، گلیف‌ها را جابه‌جا نمی‌کند —
   paint گلیف‌ها از استایل ambient بلاک والد (div) در لحظه layout می‌آید.
   پس بیلدر پرچم RTL هر بلاک را نگه می‌دارد (`block_rtl_stack` همگام با
   `div_stack`) و در `pop_markdown_paragraph` / `pop_markdown_heading` اگر
   بلاک فارسی بود، div را `text_right()` می‌کند. تراز صریح وسط/راست جدول‌ها
   همیشه برنده است و بلوک‌های کد همیشه چپ‌چین می‌مانند.
   - قانون کاربر: حتی اگر پاراگراف با انگلیسی شروع شده باشد ولی یک کلمه فارسی
     داشته باشد → کل پاراگراف راست‌چین.

### ۲.۲. `02-message-editor-rtl.patch` — کادر تایپ

- اگر کل متن باکس `contains_rtl` باشد، `text_align = Right` (واکنشی در هر render).
- فونت ورودی **مستقیم Vazirmatn** است (نه fallback روی مونو): ترکیب مونوی
  لاتین + fallback فارسی، فاصله کلمات فارسی را کش می‌آورد؛ تک‌فونت، متریک
  یکدست می‌دهد.

### ۲.۳. `03-editor-cursor-rtl.patch` — کرسر و انتخاب ادیتور

- `LineWithInvisibles::x_for_boundary` مرز بصری هر ایندکس را از
  `ShapedLine::x_for_boundary` می‌گیرد؛ برای انتهای سطر، مرز آخرین قطعهٔ
  متنی برگردانده می‌شود، نه `width` (که مرز LTR است).
- `LineLayout::x_for_boundary` جهت را **به‌ازای هر گلیف/run** از ترتیب بصری
  گلیف‌ها استنتاج می‌کند: اگر گلیف منطقی بعدی سمت راست باشد، مرز لبهٔ چپ
  گلیف است (LTR)؛ اگر سمت چپ باشد، لبهٔ راست گلیف (RTL). بنابراین سطری که
  با فارسی شروع و با انگلیسی تمام می‌شود، کرسر انتهای جمله را روی لبهٔ
  راستِ پسوند انگلیسی می‌گذارد، نه لبهٔ چپ کل سطر.
- `ShapedLine::x_for_boundary` برای خط تک‌خوشه‌ای (یک گلیف/ligature) از
  محتوای متن برای تشخیص RTL استفاده می‌کند، چون همسایه‌ای برای مقایسه
  موقعیت وجود ندارد.
- inset راست سطرهای Right برابر `font_size + عرض اسکرول‌بار` (۱۵+۱۵=۳۰px)
  است؛ ۱em تنها کافی نبود و حرف اول دقیقاً زیر اسکرول‌بار می‌نشست.
- انتخاب کامل یک سطر (`start=0,end=len`) مستقیم `0..width` هایلایت می‌شود؛
  در سطر مخلوط، دو مرز منطقی می‌توانند هر دو نزدیک یک لبه باشند.
- helper تشخیص RTL دوباره داخل `element.rs` تکرار شده چون کرت `editor` نباید
  به `markdown` وابسته شود.

### ۲.۴. جهت پایهٔ پاراگراف RTL — پچ ۰۸

صرفِ `text_align = Right` برای متن مخلوط کافی نیست: CoreText به‌طور پیش‌فرض
جهت پایه را LTR می‌گیرد، پس اگر پاراگراف با کلمه یا علامت انگلیسی شروع شود،
همان ابتدا سمت چپ می‌ماند. پچ ۰۸ این شکاف را می‌بندد:

- `PlatformTextSystem::layout_line_with_direction` (متد پیش‌فرض، بدون شکستن
  پلتفرم‌های دیگر) + پیاده‌سازی macOS با ویژگی CoreText
  `kCTWritingDirectionAttributeName` مقدار `RTL | Embedding`؛ Embedding
  باعث می‌شود ترتیب پاراگراف RTL شود ولی کلمات انگلیسی داخل خودشان LTR
  بمانند.
- `TextSystem::shape_line_with_direction` / `shape_text_with_direction` و
  `StyledText::with_rtl_base` برای انتقال این پرچم؛ کش layout هم جهت را در
  کلید خود دارد.
- markdown فقط برای پاراگراف‌های **غیرکد**ی که حداقل یک کاراکتر فارسی دارند
  (`contains_rtl`) و ترازشان Right است، جهت پایه را RTL می‌کند. کد و متن
  انگلیسی خالص LTR می‌مانند.
- ادیتور پیام نیز به‌ازای هر سطر تصمیم می‌گیرد (سطر انگلیسی داخل پیش‌نویس
  فارسی LTR می‌ماند).
- hit-test: `LineLayout::index_for_x` برای سطرهای visual-RTL، کلیک در فضای
  خالی سمت چپ (که انتهای منطقی است) را به `len` و کلیک سمت راست را به `0`
  نگاشت می‌کند؛ قبلاً کلیک در فضای خالی چپ، کرسر را به ابتدای پاراگراف
  می‌برد.
- ترسیم کرسر هم اکنون با `is_visual_rtl` سطر تشخیص داده می‌شود، نه صرف
  وجود حرف فارسی؛ بنابراین سطرهای انگلیسی داخل باکس فارسی کرسر را اشتباه
  آینه نمی‌کنند.
- paint هر خط با `RenderedLine.text_align` خودِ همان خط انجام می‌شود (نه
  تراز div والد). این کار text لیست‌های tight، سلول جدول و HTML block را
  هم پوشش می‌دهد؛ قبلاً فقط پاراگراف‌های دارای div صریح درست می‌شدند.
- ردیف آیتم لیست فارسی با `flex_row_reverse` معکوس می‌شود تا بولت/شماره
  سمت راست بنشیند.
- **ادیتور اصلی:** `LineWithInvisibles` حالا تراز خودش را دارد
  (`text_align`). برای بافرهای نوشتاری (`Markdown`، `Plain Text`، `Log`)
  هر سطر نمایشی که فارسی دارد Right می‌شود و همان سطر با جهت پایهٔ RTL
  shape می‌گیرد؛ فایل‌های کد (Rust، Python، …) و multi-bufferها دست‌نخورده
  LTR می‌مانند. کرسر، hit-test، selection و اینلای‌ها هم از تراز همان سطر
  استفاده می‌کنند.
- سطرهای راست‌چین یک inset افقی به اندازهٔ **۱em + عرض اسکرول‌بار ادیتور**
  (۱۵+۱۵=۳۰px) از لبهٔ راست می‌گیرند (`alignment_offset`) تا اولین گلیف زیر
  اسکرول‌بار/لبهٔ clip نرود. قبلاً ۱em (۱۵px) دقیقاً هم‌اندازهٔ اسکرول‌بار
  بود و حرف اول زیر آن می‌نشست.
- انتخاب متن با `x_for_boundary` (نه `x_for_index`) رسم می‌شود. مرز هر
  ایندکس از جهت **همان run** می‌آید: در RTL لبهٔ راست گلیف، در LTR لبهٔ چپ
  آن؛ سپس min/max نرمال می‌شود تا هایلایت روی متن انتخاب‌شده بیفتد. این
  قاعده در ادیتور (کادر تایپ و فایل‌ها) و در `RenderedText` پاسخ‌های
  markdown مشترک است. برای انتخاب کامل سطر، مستقیم `0..width` رنگ می‌شود.
- کرسر هم از `x_for_boundary` استفاده می‌کند؛ قبلاً `x_for_index(column)`
  لبهٔ چپ گلیفِ همان ایندکس را می‌داد که در RTL یک مرز عقب‌تر است و باعث
  می‌شد مکان‌نما یک کاراکتر جابه‌جا دیده شود و Backspace کاراکتر همسایه را
  پاک کند. در متن مخلوط (مثلاً جملهٔ فارسی که با `AutoClaw` تمام می‌شود)
  مرز انتها حالا لبهٔ راست پسوند انگلیسی است، نه لبهٔ چپ کل سطر.

### ۲.۵. فونت (بدون بیلد)

کلیدهای واقعی `settings.json` (استخراج‌شده از `assets/settings/default.json` در v1.18.1):

| کلید | اثر |
|---|---|
| `ui_font_family: Vazirmatn` | کل UI + متن پاسخ‌های ایجنت |
| `ui_font_fallbacks: [Vazirmatn, …]` | پوشش حروف فارسی در همه‌جا |
| `agent_ui_font_family: Vazirmatn` | صریحاً متن پاسخ‌های ایجنت |
| `buffer_font_family: .ZedMono` + `buffer_font_fallbacks: [Vazirmatn, …]` | ورودی/کد: لاتین مونو، فارسی وزیرمتن |
| `agent_buffer_font_family: .ZedMono` | ورودی چت + کد inline پاسخ‌ها |
| `markdown_preview.font_family: Vazirmatn` | پیش‌نمایش مارک‌داون (تودرتو!) |

> چرا ورودی/کد Vazirmatn خالص نیست؟ چون `agent_buffer_font_family` همزمان فونت
> بلوک‌های کد است؛ فونت متناسب (proportional) تراز تورفتگی کد را خراب می‌کند.
> با fallback، حروف فارسی وزیرمتن و کد لاتین مونو می‌ماند — بهترین هر دو دنیا.

---

## ۳. روش تأییدشده‌ها (شواهد، نه ادعا)

1. **اعمال تمیز روی سورس واقعی**: هر ۸ پچ با `git apply --check` روی checkout
   تازهٔ تگ `v1.27.0` تأیید شدند و بازسازی دوبارهٔ درخت خروجی
   (`DIFF_IDENTICAL`) 확인 شد.
2. **تایپ‌چک**: `cargo check -p markdown -p agent_ui -p editor -p gpui` و
   `cargo check -p gpui_apple --features font-kit` بدون خطا پاس شدند
   (تول‌چین پین‌شدهٔ سورس، در 1.27.0: `1.98.1`).
3. **تست منطق RTL**: `tests/rtl_logic` فایل واقعی `rtl.rs` را `include!`
   می‌کند: `cargo test` → ۴ تست سبز؛ سناریوها شامل جملهٔ انگلیسی‌شروع با
   کلمهٔ فارسی، تیتر، آیتم لیست، جدول، کد خالص، رشتهٔ خالی و ارقام است.
4. **اسکریپت تنظیمات**: روی کپی واقعی `~/.config/zed/settings.json` (که trailing
   comma هم داشت) تست شد؛ کلیدهای کاربر حفظ و ۸ کلید فونت مرج شد.
5. **تست‌های نسخهٔ 1.27.0**:
   - `cargo test -p markdown` → ۱۹۳/۱۹۳
   - `cargo test -p gpui --lib text_system::line_layout::tests` → ۱۴/۱۴
     (شامل `test_x_for_boundary_rtl_selection_edges` و
     `test_x_for_boundary_mixed_bidi_runs`)
   - `cargo test -p gpui_apple --features font-kit --lib text_system::tests`
     → ۵/۵ (شامل تست جهت پایهٔ RTL)
   - `cargo test -p editor --lib element::tests::test_rtl` و
     `cargo test -p editor --lib test_right_alignment_inset_for_rtl_rows`
     → تراز پاراگراف نوشتاری و inset راست سبز
   - `./rtl-harness test zed` → ۴/۴
   - `./rtl-harness verify zed` → `codesign: ok`, `verify: ok`
6. **تأیید بصری کاربر (1.27.0)**: پاسخ‌های مدل، لیست‌ها، فایل `.md`، کادر
   تایپ، انتخاب متن، مکان‌نما/Backspace و فاصلهٔ متن از اسکرول‌بار تأیید
   شدند. اندازه‌گیری layout نشان داد `wrap_width` برابر عرض کامل متن است؛
   سطرهای کوتاه‌تر، شکست طبیعی در مرز واژه‌ها هستند.

---

## ۴. نسخه جدید Zed — دستورالعمل ارتقا (مهم)

**مرجع کامل و گام‌به‌گام:** [`docs/upgrade-runbook.fa.md`](upgrade-runbook.fa.md)
(شامل نقشهٔ ۸ پچ، نقاط حساس upstream، تست‌ها، چک‌لیست بصری و rollback).

خلاصهٔ مسیر:

```bash
# ۰) بستن Zed و Zed-RTL، سپس دیدن نسخه/تگ
plutil -extract CFBundleShortVersionString raw -o - /Applications/Zed.app/Contents/Info.plist
git ls-remote --tags --sort=-v:refname https://github.com/zed-industries/zed.git | head

# ۱) پوشهٔ پچ نسخهٔ جدید (تگ با v)
TAG=v1.28.0
mkdir -p harnesses/zed/patches/"$TAG"
cp harnesses/zed/patches/v1.27.0/*.patch harnesses/zed/patches/"$TAG"/

# ۲) تست اعمال روی clone تازه؛ اگر FAIL شد .rej را دستی تطبیق بده
git clone --branch "$TAG" --depth 1 https://github.com/zed-industries/zed.git /tmp/zed-rtl-upgrade
for p in harnesses/zed/patches/"$TAG"/*.patch; do
  git -C /tmp/zed-rtl-upgrade apply --check "$p" || echo "FAIL $p"
done

# ۳) تایپ‌چک/تست‌ها (در runbook) و سپس build
./rtl-harness build zed --yes --relaunch
./rtl-harness verify zed
```

اسکریپت خودش نبودِ پوشه `patches/<TAG>` را با خطای واضح گزارش می‌دهد.
تگ پیش‌فرض build همان نسخهٔ نصب‌شده است؛ برای تگ دیگر:
`bash scripts/build-zed-rtl.sh v1.28.0`.

### مسیر بیلد `Zed-RTL.app`

`apply-patches.sh` بیلد نمی‌گیرد. `scripts/build-zed-rtl.sh` همان مراحل را تا باندل ادامه می‌دهد:

1. چک‌لیست: macOS، Xcode CLT، rustup، و **Metal Toolchain** (زنجیره ابزار از
   `rust-toolchain.toml` سورس، مثلاً ۱.۹۸.۱، خودکار نصب می‌شود).
2. کلون کم‌عمق تگ خواسته‌شده در `~/src/zed-rtl-build` (قابل تنظیم با `--workdir`).
3. اعمال همه `patches/<TAG>/*.patch` با `--check` اول (fail-fast).
4. `./script/bundle-mac` رسمی Zed (همان مسیر CI؛ `cargo-bundle` fork خودش را نصب می‌کند).
5. **ری‌برند**: کپی `.app` → `Zed-RTL.app` + `PlistBuddy` برای
   `CFBundleName/CFBundleDisplayName = Zed-RTL`،
   `CFBundleIdentifier = dev.zed.Zed-RTL`، scheme ‏`zed-rtl://` +
   `codesign --force --deep --sign -` (ad-hoc).
6. نصب در `/Applications/Zed-RTL.app` (نسخه قبلی با پسوند تاریخ بکاپ می‌گیرد) +
   اجرای `apply-settings.sh`.
7. اولین اجرا: راست‌کلیک → Open (به‌خاطر امضای ad-hoc).

تجربه تلاش اول (جزئیات: `docs/verification-v1.18.1.md`): کامپوننت Metal Toolchain
ایکس‌کد لازم است (~۶۸۸MB) و پوشه `target` نسخه release بالای ۲۳GB می‌شود.

---

## ۵. محدودیت‌های شناخته‌شده (شفاف)

1. **جمله در برابر پاراگراف**: واحد چرخش در پاسخ‌ها «سطر رندرشده/پاراگراف» است.
   اگر یک پاراگراف چند جمله مخلوط داشته باشد، کل پاراگراف راست‌چین می‌شود ولی
   ترتیب BiDi داخل آن (کدام کلمه کجا) را CoreText انجام می‌دهد. تقسیم یک
   المنت متنی به دو تراز متفاوت بدون شکستن خط در GPUI ممکن نیست.
2. **ورودی**: تراز کل باکس یک‌بار (بر اساس وجود فارسی در متن) تعیین می‌شود،
   ولی جهت پایهٔ RTL برای هر سطر جداگانه اعمال می‌شود؛ سطر انگلیسی داخل
   پیش‌نویس فارسی LTR می‌ماند.
3. **بولت لیست‌ها**: برای آیتم‌های فارسی، ردیف معکوس می‌شود و نشانگر `•`/`-`
   یا شماره سمت راست می‌نشیند؛ متن هم راست‌چین است.
4. **کد**: بافرهای کد (Rust/Python/…) همیشه LTR می‌مانند و بلوک کد در پاسخ‌های
   چت هم چپ‌چین است. در فایل `.md`، خودِ فایل نوشتاری حساب می‌شود؛ اگر داخل
   fenced code block فارسی باشد، فعلاً از قاعدهٔ نوشتاری (RTL) پیروی می‌کند.
5. **همگام‌سازی تنظیمات**: Zed اصلی و Zed-RTL یک `settings.json` مشترک دارند؛
   فونت وزیرمتن در هر دو اعمال می‌شود (خواسته کاربر همین بود).

## ۶. بازگشت (Rollback)

- نصب قبلی: پوشهٔ `/Applications/Zed-RTL.app.backup-*` را به
  `/Applications/Zed-RTL.app` برگردانید (یا از Finder).
- حذف کامل: `sudo rm -rf /Applications/Zed-RTL.app` (نسخه اصلی دست‌نخورده است).
- تنظیمات: بکاپ‌های تاریخ‌دار کنار `settings.json` ساخته می‌شود
  (`settings.json.backup-*`)؛ کافی است برگردانی.
- بازسازی از نسخهٔ فعلی: `./rtl-harness build zed --yes` (پچ‌های همان تگ).
- اگر build جدید خراب بود، کامیت قبلی این مخزن را checkout کنید؛
  `runbook` بخش ۹ را ببینید.

## ۷. تاریخچه تصمیم‌ها

- به‌جای CSS/تم (غیرممکن در اپ نیتیو) و دست‌کاری باینری (شکننده)، **پچ سورس
  minimal + اسکریپت بیلد تکرارپذیر** انتخاب شد.
- نقطه پچ مارک‌داون `flush_text` انتخاب شد چون تک‌گلوگاه همه سطرها، پایدار بین
  نسخه‌ها، و بی‌نیاز از تغییر امضای توابع است.
- `pub mod rtl` (نه private) تا در تست‌های آینده کرت هم قابل دسترس باشد.
- بازه `0590..=08FF` عمداً عبری/سریانی را هم شامل می‌شود (قانون کلی RTL، نه فقط فارسی).
- ارقام فارسی (`۱۲۳`) چون در بلوک عربی‌اند RTL حساب می‌شوند — رفتار درست برای محتوای فارسی.
- به تصمیم کاربر (۱۴۰۵/۰۶/۱۴): تحویلی «اسکریپت + پچ» است، نه بیلد کامل برنامه؛
  `build-zed-rtl.sh` فقط به‌عنوان مسیر اختیاری نگه داشته شد.
---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
