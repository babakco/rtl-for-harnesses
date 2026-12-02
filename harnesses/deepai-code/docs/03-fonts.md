# فونت وزیرمتن

## فایل‌ها

| فایل | وزن | حجم |
|---|---|---|
| `assets/fonts/Vazirmatn-Variable.woff2` | ۱۰۰–۹۰۰ (متغیر) | ~۱۱۱KB |
| `assets/fonts/Vazirmatn-Regular.woff2` | ۴۰۰ | ~۵۱KB |
| `assets/fonts/Vazirmatn-Bold.woff2` | ۵۰۰–۷۰۰ | ~۵۱KB |
| `assets/fonts/OFL.txt` | متن مجوز SIL OFL 1.1 | — |

هر سه فایل با `@font-face` در `assets/rtl.css` تعریف می‌شوند و همراه بقیهٔ
دارایی‌ها در این مسیر داخل asar قرار می‌گیرند:

```
apps/server/dist/client/deepai-rtl/fonts/
```

مسیر در CSS نسبی است (`./fonts/…`)، بنابراین هم در `deepai-code://app/` و
هم در فایل‌محلی (فیکسچر تست) کار می‌کند.

## کجا اعمال می‌شود

```css
[data-message-content], [data-message-role],
.chat-markdown, .composer-tiptap, .ProseMirror,
[dir="rtl"][data-deepai-rtl],
textarea, input[type=text|search|url|email|tel|password|number],
[contenteditable="true"], [contenteditable="plaintext-only"] {
  font-family: var(--deepai-rtl-font) !important;
}
```

به ترتیب یعنی:

- محتوای پیام‌ها و پاسخ مدل (`[data-message-content]`, `.chat-markdown`)
- پنجرهٔ تایپ / کامپوزر (`.composer-tiptap`, `.ProseMirror`)
- **هر بلوکی که RTL شده** — این همان قاعده‌ای است که نام سشن‌ها، عنوان تب‌ها،
  آیتم‌های منو و لیبل‌ها را هم شامل می‌شود
- همهٔ فیلدهای متنی

`!important` لازم است چون CSS خود اپ بعد از این فایل تزریق می‌شود و در
صورت هم‌وزن بودن برنده می‌شد.

## کجا اعمال نمی‌شود

کد و ترمینال عمداً فونت مونواسپیس خودشان را نگه می‌دارند:

```css
:is(.chat-markdown, .composer-tiptap, .ProseMirror) :is(pre, code, kbd, samp),
[dir="rtl"][data-deepai-rtl] :is(pre, code, kbd, samp) {
  font-family: var(--font-mono, ui-monospace, "SF Mono", Menlo, Consolas, monospace);
}
```

همچنین متن انگلیسیِ خالص (مثلاً عنوان سشن انگلیسی یا پیام انگلیسی) فونت
اصلی اپ (Atkinson Hyperlegible) را نگه می‌دارد؛ تغییر فقط جایی رخ می‌دهد که
فارسی وجود دارد.

## عوض کردن فونت

1. فایل‌های `.woff2` جدید را در `assets/fonts/` بگذارید.
2. در `assets/rtl.css`:
   - بلوک‌های `@font-face` را با نام و مسیر جدید به‌روز کنید،
   - متغیر `--deepai-rtl-font` را عوض کنید.
3. `./build.sh` (هش دارایی‌ها عوض شده، پس ساخت واقعی انجام می‌شود).

اگر فونت فقط برای بخشی خواسته شده، قاعده را محدود کنید؛ ولی قاعدهٔ عمومی
`[dir="rtl"][data-deepai-rtl]` را نگه دارید تا نام سشن‌ها و منوها جا نیفتند.

## چرا وزیرمتن؟

- پوشش کامل فارسی/عربی + لاتین با متریک نزدیک به فونت‌های سیستم، پس چیدمان
  نمی‌شکند.
- نسخهٔ متغیر (Variable) یک فایل است و همهٔ وزن‌ها را پوشش می‌دهد.
- مجوز OFL: استفاده و بازتوزیع آزاد است، به‌شرط نگه‌داشتن متن مجوز
  (`assets/fonts/OFL.txt`).

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
