# Zed

## این هارنس چه می‌کند

Zed را از سورس Rust با پچ‌های RTL فارسی و فونت وزیرمتن می‌سازد. کلون نسخهٔ نصب‌شده فقط یک fallback ظاهری است.

- برنامهٔ اصلی: `/Applications/Zed.app`
- خروجی RTL: `/Applications/Zed-RTL.app`
- روش: `native-source-rust`
- پروفایل: `مشترک با برنامهٔ اصلی (هم‌زمان اجرا نکنید)`
- وضعیت در این مخزن: نسخهٔ مستند: 1.27.0؛ آخرین تأیید در این مخزن: 1.27.0 (build + verify + اجرا)
- جهت پایهٔ پاراگراف‌های مخلوط فارسی/انگلیسی RTL است (پچ ۰۸)؛ کد و متن انگلیسی خالص LTR می‌مانند.
- در ادیتور اصلی، فایل‌های نوشتاری (`Markdown`، `Plain Text`، `Log`) هم پاراگراف‌های دارای فارسی را راست‌چین و RTL نشان می‌دهند؛ فایل‌های کد LTR می‌مانند.
- انتخاب متن (حرف/کلمه/جمله) با مرزهای بصری RTL انجام می‌شود و کرسر/Backspace روی همان مرز واقعی درج قرار می‌گیرند (`x_for_boundary`).
- در متن مخلوط فارسی/انگلیسی، جهت هر run جداگانه در نظر گرفته می‌شود؛ کرسر انتهای جملهٔ فارسی که با کلمهٔ انگلیسی تمام می‌شود روی لبهٔ راست همان کلمه می‌نشیند.
- سطرهای راست‌چین ۱em + عرض اسکرول‌بار (۳۰px) از لبهٔ راست فاصله دارند تا حرف اول زیر اسکرول‌بار نرود.

## پیش‌نیازها

ابزارهای لازم: `cargo`، `rustc`، `git`، `xcodebuild`، `codesign`، `plutil`. macOS و Node.js 18+ برای CLI لازم است.

کامپوننت **Xcode Metal Toolchain** هم لازم است (بیلد `gpui_apple` شیدرها را با `metal` کامپایل می‌کند). اگر نصب نباشد:

```bash
xcodebuild -downloadComponent MetalToolchain   # ~840 MB، یک‌بار
```

## ساخت

روش پیشنهادی (همان کاری که CLI انجام می‌دهد):

```bash
./rtl-harness build zed --yes
```

اجرای مستقیم اسکریپت از ریشهٔ مخزن:

```bash
cd harnesses/zed
bash scripts/build-zed-rtl.sh          # تگ پیش‌فرض = نسخهٔ نصب‌شدهٔ /Applications/Zed.app
bash scripts/build-zed-rtl.sh v1.27.0  # یا تگ صریح
```

اگر می‌خواهید فقط برنامه و دستور را ببینید و هیچ فایلی تغییر نکند:

```bash
./rtl-harness build zed --dry-run
```

## تأیید

```bash
./rtl-harness verify zed
```

این دستور وجود خروجی، `CFBundleIdentifier` مورد انتظار (`dev.zed.Zed-RTL`)، امضای ad-hoc و تست نحوی/تست خود هارنس را بررسی می‌کند. برای بررسی دستی نسخه:

```bash
plutil -extract CFBundleShortVersionString raw -o - "/Applications/Zed-RTL.app/Contents/Info.plist"
```

## تست

```bash
./rtl-harness test zed
```

تست منطق از `scripts/test-rtl-logic.sh` اجرا می‌شود و `CARGO_TARGET_DIR` را
بیرون از مخزن می‌گذارد تا پوشهٔ `target/` داخل ریپو ساخته نشود.

## اجرا

```bash
open "/Applications/Zed-RTL.app"
```

## بازگردانی / حذف

برنامهٔ اصلی دست نخورده است. برای بازگردانی، فقط خروجی RTL را به سطل زباله ببرید: `/Applications/Zed-RTL.app`.

## بعد از آپدیت برنامهٔ اصلی

برنامهٔ اصلی را به‌روزرسانی کنید، آن را ببندید و همان دستور ساخت را دوباره اجرا کنید. اسکریپت build تگ پیش‌فرض را از نسخهٔ نصب‌شده می‌خواند، سورس همان تگ را می‌گیرد، پچ‌های `patches/<TAG>/` را اعمال می‌کند و `Zed-RTL.app` را می‌سازد.

```bash
./rtl-harness detect
./rtl-harness build zed --yes --relaunch
./rtl-harness verify zed
```

اگر برای نسخهٔ جدید هنوز پوشهٔ پچ ساخته نشده یا پچ‌ها تمیز اعمال نمی‌شوند،
**قبل از هر تغییری** این runbook را دنبال کنید:

- [`docs/upgrade-runbook.fa.md`](docs/upgrade-runbook.fa.md) — گام‌به‌گام
  ارتقا، نقشهٔ ۸ پچ، نقاط حساس upstream، تست‌ها، چک‌لیست بصری و rollback.

خلاصهٔ مسیر:

```bash
TAG=v1.28.0
mkdir -p harnesses/zed/patches/"$TAG"
cp harnesses/zed/patches/v1.27.0/*.patch harnesses/zed/patches/"$TAG"/
# تست اعمال روی clone تازه؛ اگر FAIL شد، .rej را دستی تطبیق بده
# سپس cargo check/تست، build و verify
```

## هشدارها

ساخت اصلی از سورس Rust است و به `cargo`، `rustc`، `xcodebuild` و Xcode CLT نیاز دارد. کلون نسخهٔ نصب‌شده (`make-rtl-app-from-installed.sh`) فقط فونت/هویت را عوض می‌کند و RTL واقعی نیست؛ از آن به‌عنوان fallback استفاده نکنید.

**پروفایل مشترک:** هم‌زمان با برنامهٔ اصلی اجرا نکنید؛ دو instance می‌توانند داده یا قفل فایل را خراب کنند.

## فایل‌ها

- `scripts/build-zed-rtl.sh` — نقطهٔ ورود
- `docs/upgrade-runbook.fa.md` — runbook ارتقا به نسخهٔ جدید (۸ پچ، تست‌ها، چک‌لیست)
- `docs/reference.fa.md` — مستندات اصلی (پاکسازی‌شده)
- `docs/verification-v1.27.0.md` — شواهد build/verify و تست‌های نسخهٔ فعلی
- `README.md` — همین راهنما

## مرجع

- [`docs/safety.md`](../../docs/safety.md)
- [`docs/updating.md`](../../docs/updating.md)
- [`docs/troubleshooting.md`](../../docs/troubleshooting.md)
- [`docs/reference.fa.md`](docs/reference.fa.md)

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
