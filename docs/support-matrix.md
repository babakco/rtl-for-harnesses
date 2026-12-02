# جدول پشتیبانی

`manifest.json` منبع حقیقت است. این جدول برای خواندن سریع است؛ اگر نسخهٔ
نصب‌شدهٔ شما با ستون «نسخهٔ مستند» فرق داشت، `./rtl-harness detect` را اجرا
کنید و README همان هارنس را بخوانید.

| # | هارنس | slug | برنامهٔ اصلی | خروجی | روش | نسخهٔ مستند | پروفایل | ریسک |
|---|---|---|---|---|---|---|---|---|
| 1 | DeepSeek Harness | `deepseek-harness` | `/Applications/DeepSeek Harness.app` | `/Applications/DeepSeek Harness-RTL.app` | `electron-asar` | `0.2.1-rc.2` | مشترک (`~/.dsh`) | متوسط |
| 2 | MiniMax Code | `minimax-code` | `/Applications/MiniMax Code.app` | `/Applications/MiniMax Code-RTL.app` | `electron-asar-preload` | `3.1.21` | جدا | کم |
| 3 | OpenCode | `opencode` | `/Applications/OpenCode.app` | `/Applications/OpenCode-RTL.app` | `electron-asar` | `2.0.32` | مشترک | متوسط |
| 4 | WorkBuddy AI | `workbuddy-ai` | `/Applications/WorkBuddy AI.app` | `/Applications/WorkBuddy AI RTL.app` | `electron-asar-surgical` | `5.8.4` | مشترک | متوسط |
| 5 | ZCode | `zcode` | `/Applications/ZCode.app` | `/Applications/ZCode-RTL.app` | `electron-asar` | `3.16.2` | مشترک | متوسط |
| 6 | Freebuff | `freebuff` | `/Applications/Freebuff.app` | `/Applications/Freebuff-RTL.app` | `electron-asar` | `0.0.204` | مشترک | متوسط |
| 7 | Codex / ChatGPT | `codex` | `/Applications/ChatGPT.app` | `$HOME/Applications/ChatGPT-RTL.app` | `electron-asar-framework` | `26.1111.71025` | مشترک | بالا |
| 8 | Kimi | `kimi` | `/Applications/Kimi.app` | `/Applications/Kimi RTL.app` | `electron-asar-preload` | `3.2.14` | مشترک | متوسط |
| 9 | Zed | `zed` | `/Applications/Zed.app` | `/Applications/Zed-RTL.app` | `native-source-rust` | `1.27.0` | مشترک | بالا |
| 10 | Google Antigravity | `antigravity` | `/Applications/Antigravity.app` | `/Applications/Antigravity RTL.app` | `electron-asar-preload` | `2.32.1` | مشترک | بالا |
| 11 | Qoder | `qoder` | `/Applications/Qoder.app` | `/Applications/Qoder-RTL.app` | `electron-asar-surgical` | `0.6.1` | مشترک | متوسط |
| 12 | Cline | `cline` | `/Applications/Cline.app` | `$HOME/Applications/Cline RTL.app` | `tauri-source` | `0.0.45` | جدا | بالا |
| 13 | Xiaomi MiMo AI | `xiaomi-mimo` | `/Applications/Xiaomi MiMo AI.app` | `/Applications/Xiaomi MiMo AI-RTL.app` | `electron-asar` | `26.922.222056` | مشترک | متوسط |
| 14 | GitHub Copilot | `github-copilot` | `/Applications/GitHub Copilot.app` | همان برنامه (درجا) | `webkit-dylib` | `1.1.15` | مشترک / درجا | بالا |
| 15 | Claude Desktop | `claude-desktop` | `/Applications/Claude.app` | `$HOME/Applications/Claude-RTL.app` | `electron-asar` | `3.1623.0` | مشترک | متوسط |
| 16 | Cursor | `cursor` | `/Applications/Cursor.app` | `/Applications/Cursor-RTL.app` | `electron-unpacked` | `3.26.16` | مشترک | متوسط |
| 17 | AutoClaw | `autoclaw` | `/Applications/AutoClaw2.app` | `/Applications/AutoClaw-RTL.app` | `electron-unpacked` | `2.6.1` | مشترک | متوسط |
| 18 | AWS Quick | `aws-quick` | `/Applications/Amazon Quick.app` | `/Applications/AWS Quick-RTL.app` | `electron-asar` | `1.2.4759` | مشترک | متوسط |
| 19 | Command Code | `command-code` | `/Applications/Command Code.app` | `/Applications/Command Code-RTL.app` | `electron-unpacked` | `0.1.63` | جدا | کم |
| 20 | DeepAI Code | `deepai-code` | `/Applications/DeepAI Code.app` | `/Applications/DeepAI Code RTL.app` | `electron-asar` | `0.3.56` | مشترک | متوسط |
| 21 | Hermes | `hermes` | `/Applications/Hermes.app` | `/Applications/Hermes-RTL.app` | `electron-source` | `0.23.3` | مشترک | بالا |
| 22 | Perch Terminal | `perch-terminal` | `/Applications/Perch Terminal.app` | `/Applications/Perch Terminal RTL.app` | `electron-asar` | `2.5.11` | مشترک | متوسط |
| 23 | QwenWork | `qwenwork` | `/Applications/QwenWork.app` | `/Applications/QwenWork-RTL.app` | `electron-asar-surgical` | `2.0.0` | مشترک | متوسط |

> ریسک `بالا` برای Antigravity به‌خاطر پچ باینری `language_server` است
> (وابسته به الگوی بایت نسخه) و دور زدن محدودیت منطقه‌ای؛ برنامهٔ اصلی
> دست‌نخورده می‌ماند، build قابل تکرار است و آپدیت خودکار کپی خاموش می‌شود.

## شناسه‌های bundle

| هارنس | شناسهٔ برنامهٔ اصلی | شناسهٔ خروجی |
|---|---|---|
| DeepSeek Harness | `com.deepseek.dsh` | `com.deepseek.dsh.rtl` |
| MiniMax Code | `com.minimax.agent` | `com.minimax.agent` |
| OpenCode | `ai.opencode.desktop` | `ai.opencode.desktop` |
| WorkBuddy AI | `com.workbuddy.workbuddy-ai` | `com.workbuddy.workbuddy-ai` |
| ZCode | `dev.zcode.app` | `dev.zcode.app.rtl` |
| Freebuff | `com.freebuff.desktop` | `com.freebuff.desktop.rtl` |
| Codex / ChatGPT | `com.openai.codex` | `com.openai.codex` |
| Kimi | `com.moonshot.kimichat` | `com.moonshot.kimichat` |
| Zed | `dev.zed.Zed` | `dev.zed.Zed-RTL` |
| Google Antigravity | `com.google.antigravity` | `com.google.antigravity.rtl` |
| Qoder | `com.qoder.app` | `com.qoder.app.rtl` |
| Cline | `bot.cline.app` | `bot.cline.app.rtl` |
| Xiaomi MiMo AI | `com.xiaomi.mimo.desktop-ai` | `com.xiaomi.mimo.desktop-ai` |
| GitHub Copilot | `com.github.githubapp` | `com.github.githubapp` |
| Claude Desktop | `com.anthropic.claudefordesktop` | `com.anthropic.claudefordesktop` |
| Cursor | `com.todesktop.230313mzl4w4u92` | `com.todesktop.230313mzl4w4u92.rtl` |
| AutoClaw | `com.zhipuai.autoclaw2` | `com.zhipuai.autoclaw.rtl` |
| AWS Quick | `com.amazon.QuickWork.mac` | `com.amazon.QuickWork.mac.rtl` |
| Command Code | `ai.commandcode.desktop` | `ai.commandcode.desktop.rtl` |
| DeepAI Code | `org.deepai.code` | `org.deepai.code.rtl` |
| Hermes | `com.nousresearch.hermes` | `com.nousresearch.hermes.rtl` |
| Perch Terminal | `app.perchai.desktop` | `app.perchai.desktop.rtl` |
| QwenWork | `com.qwenwork.desktop.mac` | `com.qwenwork.desktop.mac.rtl` |

## تفسیر ریسک

- **کم:** کپی مستقل، وابستگی کم، پروفایل جدا.
- **متوسط:** asar/preload، پروفایل مشترک یا selectorهای حساس.
- **بالا:** درجا، framework integrity، build سورس طولانی، یا وابستگی به
  نسخهٔ دقیق upstream.

## وضعیت تأیید

`lastVerifiedVersion` در manifest برای هر هارنس ثبت می‌شود. مقدار `null`
یعنی در این مخزن دوباره build/verify نشده است؛ این به معنی خراب بودن نیست،
فقط یعنی شواهد این مخزن آن را تأیید نکرده. در این بازبینی، ZCode با نسخهٔ
`3.16.2` و Qoder با نسخهٔ `0.4.9` در حالت کپی build و verify شدند؛ بقیهٔ ۱۳
خروجی فقط read-only تأیید شدند. سپس Cursor با نسخهٔ `3.26.16` در حالت
کپی build، verify و smoke-test اجرایی شد (launch واقعی + راستی‌آزمایی RTL در
DOM). نتیجهٔ کامل در [`verification.md`](verification.md) است.

---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../AUTHORS.md)
