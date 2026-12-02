# QwenWork-RTL

پچ فارسی‌سازی برای **QwenWork** (نسخه **2.0.0**، macOS).
شش نسخه کپی (`QwenWork-RTL` و `QwenWork-RTL-1…5`) در `/Applications` می‌سازد و تغییرات را روی آن‌ها اعمال می‌کند.
نسخه اصلی دست‌نخورده می‌ماند.

---

## اجرا

```bash
bash "harnesses/qwenwork/patch-qwenwork-rtl.sh"
```

اسکریپت هر بار از صفر از روی `/Applications/QwenWork.app` می‌سازد، پس **تکرارپذیر** است.
بعد از هر آپدیت QwenWork کافی است دوباره اجرا شود.

خروجی: `/Applications/QwenWork-RTL.app`

---

## چه چیزی تغییر می‌کند

### ۱) فونت Vazirmatn

وزیرمتن روی همه‌ی متن‌های نمایش‌داده‌شده و تایپ‌شده اعمال می‌شود:
خروجی دستیار، حباب پیام کاربر، کامپوزر، منوها، و پیش‌نمایش فایل‌های متنی.

سه وزن همراه پچ است: Regular (400)، Medium (500)، Bold (700).

> نکته فنی: برنامه فونت را با شورت‌هند `font:` و `!important` روی
> `:root[data-font-size=…]` ست می‌کند (specificity = 0,3,0). به همین دلیل
> قواعد فونت در CSS با `:root:root:root` (0,4,0) نوشته شده تا وزیرمتن برنده شود.

### ۲) راست‌چین شدن هوشمند پاراگراف

قانون: **هر پاراگرافی که حتی یک حرف فارسی داشته باشد راست‌چین می‌شود —
حتی اگر با حرف، عدد یا علامت انگلیسی شروع شده باشد.**

این دقیقاً همان چیزی است که درخواست شد و تست شده:

| متن | نتیجه |
|---|---|
| `Hello this is English ولی این جمله فارسی است` | ✅ RTL |
| `- سلام، این خط با خط تیره شروع شده` | ✅ RTL |
| `(نکته) این هم با پرانتز شروع شده` | ✅ RTL |
| `123 این خط با عدد شروع شده` | ✅ RTL |
| `This paragraph is fully English` | ✅ LTR (دست‌نخورده) |
| `const x = "سلام";` | ✅ LTR (کد) |

پوشش:

- **خروجی دستیار** — `.markdown-body` و `[data-part-type="text"]`
- **حباب پیام کاربر** — `[data-conversation-user-text]`
- **کامپوزر (ورودی تایپ)** — `.chat-input-editor-text`
- **منوهای چندگزینه‌ای** — `[data-slot="choice-group"]`، `[role="menuitem"]`، `[role="option"]`، `[role="radio"]` و مشابه‌ها
- **پیش‌نمایش فایل غیرکد** — `[data-slot="markdown-file-editor"]` (CodeMirror)

### استثناها (همیشه LTR می‌مانند)

بلوک کد، کد inline، فرمول KaTeX، نمودار Mermaid، ترمینال، و فایل‌های کد
(`.py`, `.ts`, `.js`, `.json`, …). فایل‌های متنی و مستنداتی (`.md`, `.txt`, `.log`, `.csv`, …)
و فایل‌های بدون پسوند (README/LICENSE) راست‌چین می‌شوند.

---

## دو تغییر زیرساختی که بدون آن‌ها پچ دوام نمی‌آورد

### پروفایل دادهٔ مستقل

برنامه نام پوشهٔ `userData` را هاردکد کرده (`QwenWork`). بدون تغییر، نسخه RTL و نسخه اصلی
یک پروفایل مشترک داشتند و `single-instance lock` اجازهٔ اجرای هم‌زمان نمی‌داد.
حالا نسخه RTL از `QwenWorkRTL` استفاده می‌کند:

```
~/Library/Application Support/QwenWorkRTL
```

یعنی **یک‌بار باید در نسخه RTL وارد حساب شوید** (تنظیمات و تاریخچهٔ چت جدا است).

### خاموشی بررسی خودکار بروزرسانی

اگر روشن بماند، نسخه RTL خودش را با نسخهٔ رسمی جایگزین می‌کند و کل پچ از بین می‌رود.
تابع `isAutoUpdateEnabled()` در پروسهٔ اصلی `false` شده است.

---

## ساختار فایل‌ها

| فایل | نقش |
|---|---|
| `patch-qwenwork-rtl.sh` | اسکریپت اصلی — کپی، پچ، امضا، راستی‌آزمایی |
| `rtl-fa.js` | منطق زمان اجرا — تشخیص فارسی و اعمال `dir=rtl` |
| `rtl-fa.css` | فونت وزیرمتن + قواعد جهت و آینه‌کردن حاشیه‌ها |
| `patch_asar.py` | پچر جراحی asar (فقط فایل‌های هدف، بدون دست‌زدن به nativeها) |
| `vazirmatn-*.woff2` | سه وزن فونت |

---

## نکات فنی

- **`CFBundleName` عمداً `QwenWork` مانده.** الکترون Helperها را از روی این نام پیدا می‌کند
  (`Frameworks/QwenWork Helper*.app`). تغییرش باعث کرش `Unable to find helper app` می‌شود.
  فقط `CFBundleDisplayName` به `QwenWork-RTL` تغییر کرده.
- **`CFBundleIdentifier`** جدا شده: `com.qwenwork.desktop.mac.rtl*`
- **هش `ElectronAsarIntegrity`** بعد از پچ بازمحاسبه می‌شود، وگرنه برنامه بالا نمی‌آید.
- **امضا** ad-hoc است. اولین اجرا را با راست‌کلیک > Open انجام دهید.
- پچر asar فقط فایل‌های هدف را جایگزین می‌کند؛ بقیهٔ فایل‌های packed بایت‌به‌بایت
  دست‌نخورده می‌مانند و اسکریپت صحت هش همه را بررسی می‌کند.

### اهرم پروفایل در نسخهٔ ۲ (تفاوت با ۱.۴.۱)

در ۱.۴.۱ نام userData در یک ثابت اکسپورت‌شدهٔ `exports.ag` بود. در **2.0.0** آن اکسپورت
حالا یک feature-flag است و اهرم واقعی نماد دیگری است (`qt` در بیلد 26111804) که هم‌زمان
سه فضای‌نام را تغذیه می‌کند:

```
getExpectedUserDataDirName() → ~/Library/Application Support/<نماد>
Jt(نماد) → ".<نماد کوچک>"  → ریشهٔ SDK ~/.qwenworkrtlN
jt(...) → اسلاگ سوکت        → /tmp/qwenworkrtlN-{mcp,exec,chat}.sock
```

`patch_instance.py` به‌جای هاردکد کردن نام اکسپورت، ساختاری پیدا می‌کند: تابع
خوانا‌ی `getExpectedUserDataDirName()` در `main.js`، اکسپورتِ `stable:` آن، و سپس
نماد بایندشده در جدول اکسپورت چانک constants — با فالبک به الگوی قدیمی `exports.ag`
برای باندل‌های ۱.x. نتیجه در `profile.json` نوشته می‌شود تا اسکریپت ساخت همان را
راستی‌آزمایی کند.

همچنین در ۲.x دو HTML هدف عوض شده: `voice-overlay.html` حذف و
`standard-app-http-portal.html` اضافه شده است.

---

## عیب‌یابی

**برنامه باز نمی‌شود / کرش می‌کند:**
```bash
codesign --force --deep --sign - /Applications/QwenWork-RTL.app
xattr -cr /Applications/QwenWork-RTL.app
```

**پچ کار نمی‌کند:** کنسول DevTools باید این خط را نشان دهد:
```
[qwenwork-rtl] active v2.0.0
```
اگر نبود، یعنی `rtl-fa.js` لود نشده — اسکریپت پچ را دوباره اجرا کنید.

**تست دستی در کنسول:**
```js
window.__qwenworkRTL.rescan()
```

---

## نسخه

- پچ: **v2.1**
- QwenWork پایه: **2.0.0** (بیلد 26111804)
- نسخهٔ ۱.۴.۱ قبلی آرشیو شده: `~/OpenCode/Qwenwork/QwenWork-1.4.1-original.app`
- تاریخ به‌روزرسانی: ۲۰۲۶-۱۱-۲۳

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
