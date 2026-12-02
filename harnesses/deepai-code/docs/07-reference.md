# مرجع

## فایل‌ها

```
DeepAicode/
├── build.sh                     نقطهٔ ورود ساخت (فلگ‌ها پایین‌تر)
├── README.md                    معرفی و شروع سریع
├── assets/                      «آن‌چه داخل اپ تزریق می‌شود»
│   ├── rtl.css                  فونت + قواعد ظاهری RTL
│   ├── rtl.js                   منطق تشخیص فارسی و علامت‌گذاری
│   └── fonts/                   Vazirmatn (Variable/Regular/Bold) + OFL
├── tools/
│   ├── preflight.mjs            پیش‌پرواز ساختاری روی نسخهٔ نصب‌شده
│   ├── rename-bundle.py         هویت مستقل + تغییر نام helper/executable
│   ├── patch-asar.mjs           جراحی app.asar (تزریق index.html + دارایی‌ها)
│   ├── update-asar-hash.py      هم‌گام‌کردن ElectronAsarIntegrity
│   ├── pending-update.py        دیدن/نشاندن آپدیت دانلودشدهٔ منتظر
│   ├── verify.mjs               بازبینی ایستای خروجی
│   ├── smoke.mjs                آزمون دودی واقعی (اجرا + CDP)
│   └── cdp-eval.mjs             ابزار توسعه: اجرای JS در رندررِ در حال اجرا
├── tests/
│   └── fixture.html             ۱۰ سناریو برای آزمون چشمی بدون اجرای اپ
├── docs/                        همین مستندات
└── state/last-build.json        ساخته می‌شود؛ وضعیت آخرین ساخت
```

## `build.sh` — فلگ‌ها

| فلگ | کار |
|---|---|
| (بدون فلگ) | پیش‌پرواز → (اگر لازم بود) ساخت → بازبینی → اجرا |
| `--check` | فقط پیش‌پرواز؛ هیچ فایلی تغییر نمی‌کند |
| `--status` | نسخهٔ نصب‌شده، آخرین ساخت، و اینکه بازسازی لازم است یا نه |
| `--smoke` | پس از ساخت، آزمون دودی هم اجرا شود |
| `--force` | بازسازی حتی وقتی نسخه/دارایی‌ها تغییر نکرده‌اند |
| `--apply-update` | آپدیت دانلودشدهٔ منتظر را امن نصب کن، بعد ساخت |
| `--source APP` | مسیر نسخهٔ اصلی |
| `--target APP` | مسیر خروجی |
| `--no-launch` | بعد از ساخت اجرا نکن |
| `--no-sign` | امضا نکن (فقط عیب‌یابی) |

`PATCH_VERSION` بالای `build.sh` نسخهٔ خود پچ است (نه نسخهٔ اپ).

## ابزارها — استفادهٔ مستقیم

```bash
node tools/preflight.mjs --app "/Applications/DeepAI Code.app" [--json]
node tools/patch-asar.mjs --asar <path> --assets ./assets [--dry-run]
python3 tools/rename-bundle.py --source <src> --target <tgt>
python3 tools/update-asar-hash.py --app <app>
python3 tools/pending-update.py --check [--source <app>]
python3 tools/pending-update.py --apply [--source <app>] [--force]
node tools/verify.mjs --app <app>
node tools/smoke.mjs --app <app> [--timeout ms] [--keep]
node tools/cdp-eval.mjs '<javascript>'      # نیاز به اپ در حال اجرا با --remote-debugging-port
```

## کد خروج

| عدد | معنی |
|---|---|
| `0` | سالم |
| `1` | آزمون شکست خورد (verify / smoke) |
| `2` | ورودی یا مسیر نامعتبر |
| `3` | ساختار ناسازگار (preflight) |

## مسیرها و شناسه‌ها

| مورد | مقدار |
|---|---|
| نسخهٔ اصلی | `/Applications/DeepAI Code.app` |
| خروجی | `/Applications/DeepAI Code RTL.app` |
| شناسهٔ اصلی | `org.deepai.code` |
| شناسهٔ RTL | `org.deepai.code.rtl` |
| نام نمایشی | `DeepAI Code RTL` |
| پروفایل/data | `~/Library/Application Support/deepai-code-v2` (مشترک) |
| پروتکل داخلی | `deepai-code://app/` |
| مسیر دارایی‌ها در اپ | `apps/server/dist/client/deepai-rtl/` |

## متغیرهای محیطی مفید

| متغیر | کار |
|---|---|
| `T3CODE_DESKTOP_USER_DATA_DIR` | پروفایل جدا برای اجرای موازی/آزمون (خود اپ می‌خواند) |
| `ELECTRON_ENABLE_LOGGING=1` | لاگ کامل الکترون در ترمینال |
| `ELECTRON_RUN_AS_NODE` | اگر در محیط ست است، برای اجرای اپ باید حذف شود (`env -u …`) |
| `--remote-debugging-port=9222` | باز کردن CDP برای بازرسی رندرر |

## اینواریانت‌هایی که این پچ به آن‌ها تکیه دارد

اگر روزی یکی از این‌ها در نسخهٔ جدید عوض شود، `preflight` یا `verify` خبر
می‌دهد:

1. `app.asar` وجود دارد و هدر آن قابل خواندن است.
2. کلاینت در `apps/server/dist/client/` است و `index.html` دارد.
3. `main.cjs` در `apps/desktop/dist-electron/` است (برای بررسی CSP و scheme).
4. CSP اجازهٔ `style-src 'self'` و `script-src 'self'` می‌دهد.
5. `Info.plist` کلید `ElectronAsarIntegrity` دارد (اگر نداشت، مرحلهٔ ۴
   به‌صورت بی‌خطر رد می‌شود).
6. نام helperها از `CFBundleName` و مسیر بک‌اند از نام فایل اجرایی مشتق
   می‌شود (بخش «هویت باندل» در [`01-architecture.md`](01-architecture.md)).
7. کلاس‌های `.chat-markdown` و `.composer-tiptap`/`.ProseMirror` برای فونت
   استفاده می‌شوند (هشدار در preflight؛ قاعدهٔ عمومی `[dir=rtl]` مستقل از
   این‌ها کار می‌کند).

## انتخابگرهای CSS که پچ اضافه می‌کند

| انتخابگر | کاربرد |
|---|---|
| `[dir="rtl"][data-deepai-rtl]` | فونت وزیرمتن + `unicode-bidi: isolate` |
| `[dir="rtl"][data-deepai-rtl="align"]` | `text-align: right` |
| `[dir="rtl"][data-deepai-rtl] :is(ul, ol)` | آینه‌کردن تودرتوی لیست |
| `table[dir="rtl"][data-deepai-rtl]` | جهت جدول + چسبیدن به راست |
| `blockquote[dir="rtl"][data-deepai-rtl]` | حاشیهٔ سمت راست |
| `pre[dir="rtl"][data-deepai-rtl]` | فونت فارسی برای متن سادهٔ pre |

اتریبیوت‌های داخلی: `data-deepai-rtl` (نشانهٔ پچ), `data-deepai-rtl-prev`
(جهت قبلی), `data-deepai-rtl-skip` (استثنا کردن یک زیردرخت),
`html[data-deepai-rtl-on="1"]` (نشانهٔ اجرای پویش).

## کلیدواژه‌های لاگ

| پیام | معنی |
|---|---|
| `[deepai-rtl] ready` | `rtl.js` اجرا شد |
| `backend ready` | بک‌اند بالا آمد |
| `Failed to spawn desktop backend entry` | نام helper/executable ناهم‌خوان |
| `Integrity check failed` | هش asar قدیمی است |
| `bad option: --remote-debugging-port` | الکترون به‌جای اپ، به‌عنوان Node اجرا شده (`ELECTRON_RUN_AS_NODE`) |

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
