# یادداشت‌های تحقیق: داخل Perch Terminal

هرچه از نسخه‌های **2.5.7** و **2.5.8** (Electron **35.7.5**) یاد گرفتیم و برای ساخت/نگه‌داری پچ
لازم است. اگر روزی نسخهٔ جدید رفتار دیگری داشت، اول همین‌ها را دوباره بررسی کنید.

---

## ۱. ساختار باندل

```
Perch Terminal.app/Contents/
├── Info.plist                    CFBundleIdentifier = app.perchai.desktop
│                                 CFBundleName = "Perch Terminal" (نام helper ها)
│                                 ElectronAsarIntegrity = SHA-256 کهنهٔ app.asar
├── MacOS/Perch Terminal
├── Frameworks/
│   ├── Electron Framework.framework (35.7.5)
│   ├── Perch Terminal Helper.app / Helper (GPU|Plugin|Renderer).app
│   ├── Squirrel.framework, Mantle.framework, ReactiveObjC.framework
└── Resources/
    ├── app.asar                  ~827 MB، 80,575 entry، 201 فایل unpacked (2.5.8)
    ├── app.asar.unpacked/node_modules/node-pty/…   (۷۴ MB)
    ├── app-update.yml
    └── cliConnectors/
```

`app.asar` فقط سه شاخهٔ اصلی دارد: `package.json`، `dist-electron/` و
`node_modules/`. **هیچ HTML/CSS مربوط به UI داخل آرشیو نیست.**

## ۲. رابط کاربری از راه دور است

- `DEFAULT_HOSTED_URL = "https://app.perchai.app"`؛ در بیلد packaged همیشه همین
  لود می‌شود (`PERCH_DESKTOP_WEB_URL` قابل override است).
- وب‌اپ: Next.js + Turbopack، CSS ماژول‌های hash شده، فونت‌ها:
  **Inter** (متغیر) + **Libre Baskerville** فقط. **هیچ icon-font ای نیست** (آیکون‌ها SVG،
  `lucide-react`).
- متغیرهای فونت: `--font-inter: "Inter", "Inter Fallback"`، `--font-sans: var(--font-inter)`
  و `--mono: ui-monospace, …`. تغییر `--font-inter`/`--font-sans` کل تایپوگرافی UI را
  عوض می‌کند؛ `--mono` را باید دست‌نخورده گذاشت.
- پاسخ HTTP درخواست اصلی **هیچ CSP ای ندارد** (نه `Content-Security-Policy`) →
  تزریق `@font-face` با data-URI بی‌مشکل است. اگر روزی CSP اضافه شد،
  `FontFace(ArrayBuffer)` به‌عنوان جایگزین در دسترس است.
- composer در UI واقعی: **یک `<textarea>`** (به‌علاوهٔ یک `input` برای جست‌وجو)؛
  هیچ ProseMirror/Tiptap/Lexical/CodeMirror در UI نیست (پس ریسک ادیتور غنی کم است).
- گیت لاگین: صفحهٔ startup (`perch-startup-screen`) و بعد SPA. روی مکالمهٔ واقعی،
  متن مدل در `<p>`/`<li>` رندر می‌شود (نه در `<pre>`).

## ۳. پروفایل کاربر: hard-code شده

`electron/main.ts` این خط را دارد:

```js
const explicitUserDataDir = process.env.PERCH_OPERATOR_SMOKE_USER_DATA_DIR?.trim()
                         || process.env.PERCH_E2E_USER_DATA_DIR?.trim();
app.setPath("userData", explicitUserDataDir || path.join(app.getPath("appData"),
                     DESKTOP_LEGACY_USER_DATA_NAME));   // "Perch AI Desktop"
```

نتایج:

- هر کپی از اپ (هر `CFBundleIdentifier`) همان پوشهٔ
  `~/Library/Application Support/Perch AI Desktop` را استفاده می‌کند → نسخهٔ RTL
  بلافاصله لاگین است و تنظیمات/چت‌ها یکسان‌اند.
- در نتیجه `requestSingleInstanceLock()` هم مشترک است: اگر یکی باز باشد،
  دومی بی‌درنگ `app.quit()` می‌کند (بی‌صدا).
- `PERCH_E2E_USER_DATA_DIR` برای پروفایل موقت در تست‌ها استفاده می‌شود.

## ۴. نام helper ها از `CFBundleName` می‌آید

اولین تلاش برای «تغییر نام کامل» (`CFBundleName = Perch Terminal RTL`) باعث شد
اپ با این خطا بالا نیاید:

```
FATAL:electron_main_delegate_mac.mm(65)] Unable to find helper app
```

Electron مسیر helper را از `Contents/Frameworks/<CFBundleName> Helper.app` می‌سازد.
پس فقط `CFBundleDisplayName` و `CFBundleIdentifier` عوض می‌شوند و `CFBundleName`
باید `Perch Terminal` بماند. (نام فایل اجرایی هم `Contents/MacOS/Perch Terminal`.)

## ۵. محافظت macOS روی باندل اصلی

- `/Applications` برای کاربر admin نوشتنی است، ولی داخل
  `Perch Terminal.app/Contents/Resources` هر نوشتن (حتی `touch`) با
  `Operation not permitted` رد می‌شود: مکانیزم **App Management** (macOS 14+)
  باندل‌های نصب‌شده توسط اپ دیگر را محافظت می‌کند.
- ساخت باندل *جدید* در `/Applications` مجاز است. بنابراین استراتژی ساخت:
  ۱) `ditto` به `build/work` ۲) پچ ۳) `mv` به `/Applications`.
- همین موضوع برای `--uninstall` هم باید در نظر گرفته شود: اگر باندل RTL را خودمان
  ساخته باشیم، حذفش مجاز است؛ در غیر این صورت Finder لازم است.

## ۶. تلهٔ `ELECTRON_RUN_AS_NODE`

اگر این متغیر در محیط باشد (بعضی هارنس‌های هوشمند برای fallback ست می‌کنند)،
هر اپ Electron با اجرای `Contents/MacOS/...` **به‌صورت Node** بالا می‌آید:
browser process ساخته نمی‌شود، `require('electron').app` وجود ندارد و اپ بی‌صدا
با کد ۰ بسته می‌شود. این باعث شد در تست اولیه تصور کنیم پچ خراب است.
راه‌حل: `env -u ELECTRON_RUN_AS_NODE …`.

نکتهٔ وابسته: LaunchAgentها PATH حداقلی دارند (`/usr/bin:/bin:…`)، پس `node`
(و هر ابزار بیرونی) باید مسیرش صریحاً به PATH اضافه شود — در `patch.sh` و
`scripts/watch.sh` انجام شده است.

## ۷. فیوزهای Electron

نتیجهٔ `@electron/fuses read` روی Perch:

| فیوز | وضعیت | معنی |
|------|-------|------|
| RunAsNode | Enabled | `ELECTRON_RUN_AS_NODE` کار می‌کند (تلهٔ §۶) |
| EnableEmbeddedAsarIntegrityValidation | **Disabled** | هش asar در `Info.plist` بررسی نمی‌شود → repack امن است |
| OnlyLoadAppFromAsar | Disabled | می‌شد از `Resources/app` هم لود کرد (استفاده نکردیم) |
| EnableNodeOptionsEnvironmentVariable | Enabled | — |
| GrantFileProtocolExtraPrivileges | Enabled | — |

## ۸. آپدیت خودکار

- `electron-updater` + `isAutoUpdateSupported({platform, isPackaged, execPath, …})`؛
  در macOS → `macAppCanBeReplaced(execPath)` (یعنی `/Applications` نوشتنی است).
- `initialUpdateStatus(false)` = `{state:"unsupported"}` و UI این را نشان می‌دهد،
  پس خاموش‌کردن آپدیت خطای UI نمی‌دهد.
- بدون خاموش‌کردن، آپدیت vendor `app.asar` را جایگزین می‌کند و پچ بی‌صدا پاک می‌شود.

## ۹. تزریق: چرا preload و نه `executeJavaScript`

- `webPreferences`: `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: false`, `webSecurity: true` — یعنی preload هم به DOM دسترسی دارد و هم
  `require`/`fs`.
- `webContents.executeJavaScript` از main اجرا می‌شود، متناسب با CSP/eval است و
  زمان‌بندی‌اش بعد از بارگذاری صفحه است؛ preload قبل از اسکریپت‌های صفحه اجرا
  می‌شود و از CSP معاف است.
- در preload، `document.documentElement` ممکن است هنوز `null` باشد (این باگ اولیه
  بود و پچ بی‌صدا هیچ کاری نمی‌کرد). حالا boot روی `DOMContentLoaded` صبر می‌کند.

## ۱۰. عادت‌های تست

- Chrome headless (`--headless=new --dump-dom`) برای اجرای payload روی صفحهٔ نمونه
  کافی است؛ `screencapture` در این محیط مجوز Screen Recording ندارد.
- برای دیدن رفتار روی UI واقعی، `desktop-runtime.log` (در userData) لاگ
  `renderer-console` را برای پیام‌های level ≥ 2 (warn/error) ذخیره می‌کند؛
  payload و تست‌ها از `console.warn` با پیشوند `[perch-rtl]` / `[perch-diag]`
  استفاده می‌کنند تا قابل ردیابی باشند.

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
