# قاعدهٔ RTL — الگوریتم و نحوهٔ تنظیم

قلب پچ `assets/rtl.js` است: هر بلوک متنی که **حتی یک کاراکتر فارسی/عربی**
داشته باشد `dir="rtl"` می‌گیرد، حتی اگر با حروف لاتین، عدد یا علائم شروع
شده باشد.

## ۱) تشخیص فارسی

```js
var PERSIAN_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
```

| بازه | محتوا |
|---|---|
| `0600–06FF` | Arabic (شامل حروف فارسی، اعداد فارسی/عربی، علائم) |
| `0750–077F` | Arabic Supplement |
| `08A0–08FF` | Arabic Extended-A |
| `FB50–FDFF` | Arabic Presentation Forms-A |
| `FE70–FEFF` | Arabic Presentation Forms-B |

قاعده **«حاوی»** است نه «شروع با»: `Use this: دستور را اجرا کنید.` هم RTL
می‌شود — همان رفتاری که برای این پچ خواسته شده بود.

## ۲) کدام عنصر RTL می‌شود؟

از هر گرهٔ متنی شروع می‌کنیم و به سمت بالا می‌رویم تا اولین والدی که
«جعبهٔ بلوکی» است:

```
display !== "inline" && display !== "contents"
```

این کار به‌جای حدس‌زدن با نام کلاس‌ها انجام می‌شود، پس با تغییر نام کلاس‌ها
در نسخه‌های بعدی هم معمولاً درست کار می‌کند:

- متن داخل `<p>` → خود `<p>`
- متن داخل `<span>` داخل `<div>` → آن `<div>`
- سلول جدول → `<td>` (و بعد کل `<table>` آینه می‌شود، پایین را ببینید)
- آیتم منو → همان آیتم (چون flex itemها display بلوکی دارند)

عناصر `html`, `body`, `head` و `#root` هرگز علامت نمی‌خورند تا کل چیدمان اپ
برنگردد.

## ۳) چه چیزی هرگز RTL نمی‌شود

پیمایش وقتی به این‌ها می‌رسد **متوقف** می‌شود (نه فقط آن عنصر، بلکه کل
زیردرختش):

```
pre (اگر کد باشد)          .chat-markdown-shiki      .chat-markdown-codeblock
.shiki                     .monaco-editor            .cm-editor / .cm-content
.xterm                     .diffs / [data-diffs]     [data-deepai-rtl-skip]
svg        math             script / style / noscript  head
```

استثنای مهم: `<pre>` اگر **کد نباشد** (مثلاً پیش‌نمایش یک فایل `.txt`)
RTL می‌شود. معیار «کد بودن»:

```js
pre.querySelector("code")            // دارد → کد
pre.className شامل shiki             // دارد → کد
pre.closest(".chat-markdown-shiki, .chat-markdown-codeblock")  // دارد → کد
pre[data-language]                   // دارد → کد
```

کد **inline** (`code`, `kbd`, `samp`, `tt`, `var`) پیمایش را متوقف نمی‌کند؛
یعنی اگر تنها متن فارسی یک پاراگراف داخل `` `…` `` باشد، خود پاراگراف RTL
می‌شود و کد داخلش با `unicode-bidi: isolate` سرِ جایش می‌ماند.

## ۴) علامت‌گذاری

```html
<p dir="rtl" data-deepai-rtl="align" data-deepai-rtl-prev="">…</p>
```

| اتریبیوت | معنا |
|---|---|
| `dir="rtl"` | جهت پایهٔ پاراگراف |
| `data-deepai-rtl="align"` | تراز راست هم اعمال شود |
| `data-deepai-rtl="keep"` | تراز اصلی (مثلاً `center`) دست‌نخورده بماند |
| `data-deepai-rtl-prev` | مقدار `dir` قبلی، برای برگشت بی‌خطر |

اگر متن فارسی از عنصر حذف شود (مثلاً کاربر همه را پاک کند)، اتریبیوت‌ها
برمی‌گردند؛ این برای پنجرهٔ تایپ مهم است.

## ۵) آینه‌کردن والدها

دو جا، RTL کردن خود عنصر کافی نیست:

- **آیتم لیست (`li`)** → والد `ul`/`ol` هم علامت می‌خورد، وگرنه نشانگرها
  سمت چپ می‌مانند.
- **سلول جدول (`td`/`th`)** → کل `table` هم علامت می‌خورد، وگرنه ترتیب
  ستون‌ها آینه نمی‌شود.

## ۶) جزئیات CSS (`assets/rtl.css`)

| قاعده | چرا |
|---|---|
| `[dir=rtl][data-deepai-rtl="align"] { text-align: right }` | تراز راست |
| `[dir=rtl][data-deepai-rtl] { unicode-bidi: isolate }` | پاراگراف از همسایه‌ها جدا بماند |
| `ul/ol` → `padding-left:0; padding-right: var(--list-gutter)` | اپ از padding فیزیکی استفاده می‌کند |
| `li.task-list-item input[type=checkbox]` → margin آینه | چک‌باکس‌های markdown |
| `blockquote` → `border-right` + `padding-right` | حاشیهٔ نقل‌قول سمت راست |
| `table[dir=rtl]` → `margin-left:auto` | جدول از راست شروع شود |
| `pre[dir=rtl]` → فونت فارسی | پیش‌نمایش فایل متنی ساده |
| `:is(pre,code,kbd,samp)` → `var(--font-mono)` | کد همیشه مونو، حتی داخل پاراگراف فارسی |

## ۷) زمان‌بندی و کارایی

- `MutationObserver` روی `childList`, `characterData` و `attributes: ["dir"]`.
- هر دستهٔ تغییر در یک `requestAnimationFrame` تجمیع می‌شود؛ برای استریم
  شدن پاسخ مدل (توکن‌به‌توکن) فقط همان پاراگراف دوباره ارزیابی می‌شود.
- ورودی‌های `input`/`textarea` با رویداد `input` (و `compositionend` برای
  IME) هم‌زمان بررسی می‌شوند، چون تغییر `value` در DOM mutation نمی‌سازد.
- چند پویش تکمیلی در ۱۲۰/۴۰۰/۱۲۰۰/۲۵۰۰ میلی‌ثانیه برای محتوایی که React
  بعد از mount تزریق می‌کند.

## ۸) تنظیم رفتار

| می‌خواهید… | کار |
|---|---|
| یک بخش کاملاً LTR بماند | به آن عنصر `data-deepai-rtl-skip` بدهید یا انتخابگرش را به `HARD_SKIP_SEL` اضافه کنید |
| کلاس کد جدیدی اضافه شد | همان انتخابگر را در `HARD_SKIP_SEL` بگذارید |
| متن فارسی همیشه راست‌چین نشود (فقط جهت عوض شود) | در `apply()` مقدار `keep` را پیش‌فرض کنید |
| کل رابط (نه فقط بلوک‌های فارسی) RTL شود | در `rtl.css` قاعدهٔ `[dir=rtl][data-deepai-rtl]` را به `html`/`body` هم بدهید |

بعد از هر تغییر در `assets/`، فقط `./build.sh` را دوباره اجرا کنید؛ هش
دارایی‌ها عوض می‌شود و ساختِ تازه انجام می‌گیرد (بخش
[`04-update-playbook.md`](04-update-playbook.md)).

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
