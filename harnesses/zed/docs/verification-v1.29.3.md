# Verification — ZED-RTL v11 on `v1.29.3`

> تاریخ بیلد: ۱۴۰۵/۰۹/۰۲ (۲۰۲۶-۱۱-۲۳) — بیلد v11 روی تگ `v1.29.3`

## ۱. مبنا

| مورد | مقدار |
|---|---|
| تگ مبنا | `v1.29.3` — commit `d01b134` (release ۲۰۲۶-۱۱-۲۰) |
| نسخه قبلی | `v1.29.1` (v10، commit `2f58040`) |
| پچ‌ها | `patches/v1.29.3/` — همان ۷ پچ v1.29.1، بدون تغییر محتوا |
| منبع | GitHub Releases API: آخرین release پایدار `v1.29.3` است (`v1.30.x` فعلاً فقط `-pre`) |

## ۲. تداخل‌ها: صفر

diff بین `v1.29.1` و `v1.29.3` (۳۰ فایل) هیچ‌یک از ۱۳ فایل پچ‌شده را لمس نمی‌کند؛
تغییرات upstream فقط در `crates/anthropic`, `crates/open_ai`, `crates/language_model*`,
`crates/search`, `script/*`, `tooling/xtask/*` و فایل‌های legal است.

```text
$ git apply --check patches/v1.29.3/*.patch   (روی checkout تگ v1.29.3)
OK     01-markdown-rtl.patch
OK     02-message-editor-rtl.patch
OK     03-editor-cursor-rtl.patch
OK     04-agent-thread-padding.patch
OK     05-gpui-rtl-rows.patch
OK     06-editor-arrows-rtl.patch
OK     07-gpui-apple-rtl-space.patch
```

## ۳. بیلد

| مورد | مقدار |
|---|---|
| روش | `./script/bundle-mac` در `~/src/zed-rtl-build` (بیلد افزایشی روی `target` قبلی ۶۱GB) |
| نتیجه | ✅ کامل — بدون خطای کامپایل/لینک؛ ۱۷۰ کرت بازسازی شد |
| لاگ | `/tmp/zed-rtl-build-1293.log` |
| نسخه باندل | `CFBundleShortVersionString = 1.29.3`, `CFBundleVersion = 20261123.191216` |
| باینری | `target/aarch64-apple-darwin/release/dmg/Zed.app/Contents/MacOS/zed` — ۱۷۷MB، `Nov 23 22:44` |

> باینری release عمداً symbol-stripped است، پس `nm | grep rtl` خالی است؛ شاهد
> حضور پچ، درخت سورس پچ‌شده (`contains_rtl` در `markdown.rs`، `rtl.rs` موجود)
> و ترتیب زمانی بیلد (اعمال پچ ۲۲:۲۰ → لینک ۲۲:۴۴) است.

## ۴. ری‌برند و نصب

| مورد | مقدار |
|---|---|
| `CFBundleName` / `CFBundleDisplayName` | `Zed-RTL` |
| `CFBundleIdentifier` | `dev.zed.Zed-RTL` |
| URL scheme | `zed-rtl` |
| امضا | ✅ ad-hoc (`codesign -dv`: `Signature=adhoc`) |
| نصب | ✅ `/Applications/Zed-RTL.app` — نسخه قبلی در `/Applications/Zed-RTL.app.backup-20261123-224555` |
| فونت | ✅ `apply-settings.sh` — ۹ کلید مرج شد (بکاپ: `settings.json.backup-20261123-224602`) |

## ۵. آنچه تأیید نشده

- **تأیید بصری اجرای v11 انجام نشده است.** اولین اجرا: راست‌کلیک → Open
  (امضای ad-hoc). رفتار RTL همان کدی است که در v10 تأیید شده و در این ارتقا
  هیچ فایلی از آن‌ها تغییر نکرده است.
- تست‌های واحد (`cargo test`) در این ارتقا دوباره اجرا نشدند، چون هیچ فایلی از
  درخت پچ‌شده بین دو تگ تغییر نکرده و سوئیت‌های v10 روی همین کد سبز بودند.

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
