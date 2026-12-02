# عیب‌یابی

## ۱) برنامه بالا می‌آید ولی بک‌اند شروع نمی‌شود

در لاگ:

```
ERROR backend exited unexpectedly; restart scheduled
reason: Failed to spawn desktop backend entry …/bin.mjs with …/DeepAI Code Helper
```

**علت:** مسیر runtime بک‌اند از نام فایل اجرایی اصلی ساخته می‌شود
(`<name> Helper.app`). اگر فایل اجرایی و helperها هم‌نام نباشند، spawn شکست
می‌خورد.

**بررسی:**

```bash
plutil -extract CFBundleExecutable raw -o - "/Applications/DeepAI Code RTL.app/Contents/Info.plist"
ls "/Applications/DeepAI Code RTL.app/Contents/MacOS"
ls "/Applications/DeepAI Code RTL.app/Contents/Frameworks"
```

هر سه باید یک نام پایه داشته باشند (`DeepAI Code RTL`). اگر نه،
`tools/rename-bundle.py` کامل اجرا نشده است؛ `./build.sh --force`.

## ۲) برنامه اصلاً باز نمی‌شود / بلافاصله می‌بندد

**۱. هش یکپارچگی asar:**

```bash
python3 tools/update-asar-hash.py --app "/Applications/DeepAI Code RTL.app"
```

سپس در `Console.app` دنبال پیام `Integrity check failed` یا
`asar integrity` بگردید.

**۲. امضای باطل:**

```bash
codesign --verify --deep --strict "/Applications/DeepAI Code RTL.app"
```

اگر خطا داد، همان مسیر `./build.sh --force` دوباره امضا می‌کند. برای پاک‌کردن
quarantine:

```bash
xattr -cr "/Applications/DeepAI Code RTL.app"
```

**۳. اجرا از ترمینال برای دیدن خطا:**

```bash
"/Applications/DeepAI Code RTL.app/Contents/MacOS/DeepAI Code RTL"
```

## ۳) استایل/اسکریپت اعمال نمی‌شود (هیچ چیز RTL نیست)

- آیا `deepai-rtl` در asar هست؟

```bash
node tools/verify.mjs --app "/Applications/DeepAI Code RTL.app"
```

- آیا CSP عوض شده؟ `main.cjs` را چک کنید:

```bash
node tools/preflight.mjs --app "/Applications/DeepAI Code.app"
```

اگر `style-src` یا `script-src` دیگر `'self'` را مجاز نکند، تزریق بلاک
می‌شود. راه‌حل: پچ را به تزریق inline با nonce/hash تغییر دهید، یا از preload
استفاده کنید (روش `electron-asar-preload` در مخزن
`~/OpenCode/RTL-For-Harness`).

- در `Console` رندرر (با `--remote-debugging-port` و DevTools) دنبال
  `[deepai-rtl] ready` بگردید. نبودنش یعنی `rtl.js` لود نشده.

## ۴) کدها هم راست‌چین شدند

یعنی انتخابگرهای skip دیگر با DOM نمی‌خوانند. با DevTools کلاس واقعی را
پیدا کنید و به `HARD_SKIP_SEL` در `assets/rtl.js` اضافه کنید. سپس:

```bash
./build.sh
```

برای یک مورد خاص، بدون تغییر کد می‌توانید به همان عنصر اتریبیوت
`data-deepai-rtl-skip` بدهید (اگر کنترلش را دارید).

## ۵) یک بخش خاص چیدمانش به‌هم می‌ریزد

اگر یک کانتینر `flex`/`grid` به‌خاطر RTL شدن ترتیب فرزندانش برعکس شده و
نمی‌خواهید، آن wrapper را با `data-deepai-rtl-skip` مستثنی کنید. توجه:
`rtl.js` همیشه نزدیک‌ترین «جعبهٔ بلوکی» را علامت می‌زند، پس معمولاً فقط
همان پاراگراف عوض می‌شود و والدها دست‌نخورده می‌مانند.

## ۶) هم‌زمان با نسخهٔ اصلی باز نمی‌شود

دو علت دارد و هر دو عمدی است:

- **قفل تک‌نمونه‌ای**: نسخهٔ دوم به نسخهٔ اول تحویل داده می‌شود و بسته می‌شود.
- **پروفایل مشترک**: `~/Library/Application Support/deepai-code-v2`.

اگر جدا می‌خواهید، با متغیر محیطی پروفایل جدا بدهید:

```bash
T3CODE_DESKTOP_USER_DATA_DIR="$HOME/Library/Application Support/deepai-code-rtl" \
  "/Applications/DeepAI Code RTL.app/Contents/MacOS/DeepAI Code RTL"
```

(این متغیر را خود اپ می‌خواند؛ چنین اجرایی ورود و سشن‌های جداگانه دارد.)

## ۷) بعد از آپدیت، پچ پاک شد

نسخهٔ RTL همان `app-update.yml` را دارد؛ اگر خودش را آپدیت کند، باندل با
نسخهٔ بدون پچ جایگزین می‌شود. راه‌حل: `./build.sh`. اگر می‌خواهید آپدیت
خودکار نسخهٔ RTL خاموش باشد:

```bash
cd "/Applications/DeepAI Code RTL.app/Contents/Resources"
cp app-update.yml app-update.yml.bak
printf 'provider: generic\nurl: http://127.0.0.1:9/disabled\nchannel: none\n' > app-update.yml
codesign --force --deep --sign - "/Applications/DeepAI Code RTL.app"
```

## ۸) فونت اعمال می‌شود ولی فارسی «زشت» است

- فونت واقعاً لود شده؟ `document.fonts.check("14px Vazirmatn")` در Console.
- فایل‌ها در asar هستند؟ `node tools/verify.mjs …`
- مسیر در CSS نسبی است؛ اگر `rtl.css` را جابه‌جا کردید، `./fonts/…` را
  اصلاح کنید.
- بعضی عناصر ممکن است `font-family` خودشان را با `!important` ست کنند؛ در
  DevTools ببینید کدام قاعده برنده است و انتخابگر را در `rtl.css` دقیق‌تر
  کنید.

## ۹) `verify` می‌گوید شناسهٔ باندل مستقل نیست

یعنی مرحلهٔ ۲ ساخت انجام نشده یا از نسخهٔ اشتباه کپی شده. `./build.sh
--force` و اگر باز هم تکرار شد:

```bash
python3 tools/rename-bundle.py --source "/Applications/DeepAI Code.app" \
                               --target "/Applications/DeepAI Code RTL.app"
```

## ۱۰) پیش‌پرواز می‌گوید `app.asar` نیست

نسخهٔ جدید ممکن است بسته‌بندی را عوض کرده باشد:

```bash
ls "/Applications/DeepAI Code.app/Contents/Resources"
```

- اگر `app/` دیدید (بدون asar): پچ باید به روش
  `electron-unpacked` بازنویسی شود — فایل‌ها را مستقیم در
  `Contents/Resources/app/apps/server/dist/client/` بگذارید و
  `index.html` را همان‌جا پچ کنید (منطق تزریق در `rtl.css`/`rtl.js` تغییری
  نمی‌کند).
- اگر `app.asar` هست ولی مسیر کلاینت جابه‌جا شده: `CLIENT_DIR` در
  `tools/patch-asar.mjs` و `tools/verify.mjs` را به‌روز کنید.

## ۱۱) پورت بک‌اند اشغال است

برنامه خودش پورت را با scan متوالی انتخاب می‌کند (`selected backend port via
sequential scan`). اگر باز هم مشکل بود، نمونهٔ دیگری از اپ در حال اجراست؛
آن را ببندید.

## ۱۲) گرفتن لاگ کامل

```bash
ELECTRON_ENABLE_LOGGING=1 \
T3CODE_DESKTOP_USER_DATA_DIR=$(mktemp -d) \
"/Applications/DeepAI Code RTL.app/Contents/MacOS/DeepAI Code RTL" \
  --remote-debugging-port=9222 > /tmp/deepai-rtl.log 2>&1
```

سپس `node tools/cdp-eval.mjs '<js>'` برای اجرای کد داخل رندرر.

## ۱۳) نسخه عوض شده، ولی `--status` گفت «به‌روز است»

یعنی نسخهٔ نصب‌شده واقعاً عوض نشده و بستهٔ جدید فقط در کش آپدیتر منتظر است:

```bash
./build.sh --status          # خط «آپدیت منتظر نصب» را نشان می‌دهد
python3 tools/pending-update.py --check --source "/Applications/DeepAI Code.app"
```

راه‌حل:

```bash
./build.sh --apply-update
```

اگر `--check` گفت نسخهٔ بسته با نصب‌شده یکی است، بستهٔ تکراری و بی‌خطر است.
اگر بسته از نسخهٔ نصب‌شده قدیمی‌تر بود (مثلاً خودتان دستی نسخهٔ جدیدتر نصب
کرده‌اید)، پوشهٔ `pending` را پاک کنید:

```bash
rm -rf ~/Library/Caches/deepai-code-desktop-updater/pending
```

## ۱۴) با `open` باز نمی‌شود، ولی از Finder باز می‌شود

در ترمینال/اتوماسیون ممکن است `open "/Applications/DeepAI Code RTL.app"`
بدون خطا برگردد و اپ یک ثانیه بعد با کد ۰ ببندد (در `log stream` فقط چند خط
گزارش می‌شود و هیچ crash report ساخته نمی‌شود). این رفتار نسخهٔ اصلی را هم
گرفتار می‌کند و ربطی به پچ ندارد.

`build.sh` این را می‌داند: اول `open` را امتحان می‌کند و اگر پروسه بالا نیامد،
همان اپ را از Finder باز می‌کند. دستی هم می‌توانید همین کار را بکنید:

```bash
osascript -e 'tell application "Finder" to open POSIX file "/Applications/DeepAI Code RTL.app"'
```

اگر هیچ‌کدام کار نکرد، مستقیم اجرا کنید و خروجی را ببینید:

```bash
"/Applications/DeepAI Code RTL.app/Contents/MacOS/DeepAI Code RTL"
```

## ۱۵) اپ مثل Node رفتار می‌کند / `bad option: --remote-debugging-port`

اگر در محیط شما `ELECTRON_RUN_AS_NODE=1` ست شده باشد (مثلاً هنگام اجرا از
ابزارهای اتوماسیون)، خودِ پروسهٔ الکترون به‌عنوان Node اجرا می‌شود، پنجره باز
نمی‌شود و آرگومان‌های GUI مثل `--remote-debugging-port` را نمی‌شناسد:

```
node: bad option: --remote-debugging-port=9222
```

راه‌حل: متغیر را برای همان اجرا حذف کنید:

```bash
env -u ELECTRON_RUN_AS_NODE \
  "/Applications/DeepAI Code RTL.app/Contents/MacOS/DeepAI Code RTL"
```

`tools/smoke.mjs` خودش همین کار را می‌کند، پس آزمون دودی در چنین محیطی هم
سبز می‌شود.

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
