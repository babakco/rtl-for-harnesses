#!/usr/bin/env node
/**
 * preflight.mjs — پیش‌پرواز قبل از دست‌زدن به باندل.
 *
 * هدف: وقتی نسخهٔ جدید DeepAI Code نصب شد، پیش از کپی ۴۰۰ مگابایتی و پچ،
 * مطمئن شویم ساختار همان ساختاری است که این پچ انتظار دارد. اگر آپ‌استریم
 * چیزی را جابه‌جا کرده باشد، اینجا با پیام روشن و کد خروج مشخص متوقف می‌شویم،
 * نه وسط کار.
 *
 * استفاده:
 *   node tools/preflight.mjs --app "/Applications/DeepAI Code.app" [--json]
 *
 * کد خروج: 0 سالم | 2 ورودی نامعتبر | 3 ساختار ناسازگار
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import process from "node:process";
import { execFileSync } from "node:child_process";

const CLIENT_DIR = ["apps", "server", "dist", "client"];
const REQUIRED_ENTRIES = {
  "index.html": [...CLIENT_DIR, "index.html"],
  "main.cjs": ["apps", "desktop", "dist-electron", "main.cjs"],
  "preload.cjs": ["apps", "desktop", "dist-electron", "preload.cjs"],
  "server bin": ["apps", "server", "dist", "bin.mjs"],
};

const problems = [];
const warnings = [];
const facts = {};

function bad(msg) {
  problems.push(msg);
}
function warn(msg) {
  warnings.push(msg);
}

function parseArgs(argv) {
  const args = { app: null, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--app") args.app = argv[++i];
    else if (a === "--json") args.json = true;
    else if (a === "-h" || a === "--help") {
      process.stdout.write("usage: preflight.mjs --app <App.app> [--json]\n");
      process.exit(0);
    } else {
      process.stderr.write(`preflight: آرگومان ناشناخته: ${a}\n`);
      process.exit(2);
    }
  }
  if (!args.app) {
    process.stderr.write("usage: preflight.mjs --app <App.app> [--json]\n");
    process.exit(2);
  }
  return args;
}

function plistValue(plistPath, key) {
  try {
    return execFileSync("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plistPath], {
      encoding: "utf8",
    }).trim();
  } catch {
    return null;
  }
}

function readArchive(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 16) throw new Error("فایل کوچک‌تر از هدر asar است");
  const pickleSize = buf.readUInt32LE(4);
  const jsonLen = buf.readUInt32LE(12);
  if (8 + pickleSize > buf.length) throw new Error("هدر asar معتبر نیست");
  const header = JSON.parse(buf.subarray(16, 16 + jsonLen).toString("utf8"));
  return { buf, header, dataStart: 8 + pickleSize };
}

function entryAt(header, parts) {
  let node = header;
  for (const part of parts) {
    if (!node.files || !node.files[part]) return null;
    node = node.files[part];
  }
  return node;
}

function readEntry(arch, parts) {
  const entry = entryAt(arch.header, parts);
  if (!entry || entry.files) return null;
  const start = arch.dataStart + Number(entry.offset);
  return arch.buf.subarray(start, start + entry.size);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const app = path.resolve(args.app);

  facts.app = app;

  if (!fs.existsSync(app)) {
    bad(`برنامه پیدا نشد: ${app}`);
    return report(args);
  }

  const infoPath = path.join(app, "Contents", "Info.plist");
  const asarPath = path.join(app, "Contents", "Resources", "app.asar");
  const macosDir = path.join(app, "Contents", "MacOS");

  if (!fs.existsSync(infoPath)) bad("Contents/Info.plist پیدا نشد — این یک باندل مک نیست");
  if (!fs.existsSync(asarPath)) {
    bad(
      "Contents/Resources/app.asar پیدا نشد. " +
        "اگر نسخهٔ جدید به‌جای asar از پوشهٔ app/ استفاده می‌کند، این پچ باید بازنگری شود " +
        "(docs/troubleshooting.md را ببینید).",
    );
  }
  if (problems.length) return report(args);

  facts.executable = plistValue(infoPath, "CFBundleExecutable");
  facts.bundleId = plistValue(infoPath, "CFBundleIdentifier");
  facts.version = plistValue(infoPath, "CFBundleShortVersionString");
  facts.displayName = plistValue(infoPath, "CFBundleDisplayName");

  if (!facts.version) bad("CFBundleShortVersionString خوانده نشد");
  if (!facts.executable) bad("CFBundleExecutable خوانده نشد");
  else if (!fs.existsSync(path.join(macosDir, facts.executable))) {
    bad(`فایل اجرایی اعلام‌شده در Info.plist وجود ندارد: Contents/MacOS/${facts.executable}`);
  }

  /* helperهایی که الکترون و خود اپ برای spawn بک‌اند لازم دارند */
  facts.helpers = [];
  const frameworks = path.join(app, "Contents", "Frameworks");
  if (fs.existsSync(frameworks)) {
    for (const entry of fs.readdirSync(frameworks)) {
      const m = /^(.+) Helper(.*)\.app$/.exec(entry);
      if (!m) continue;
      const base = m[1];
      const suffix = m[2];
      const bin = path.join(frameworks, entry, "Contents", "MacOS", `${base} Helper${suffix}`);
      facts.helpers.push(entry);
      if (!fs.existsSync(bin)) {
        warn(`helper «${entry}» فایل اجرایی مورد انتظار را ندارد: ${path.basename(bin)}`);
      }
    }
    if (!facts.helpers.length) bad("هیچ Helper.app‌ای در Contents/Frameworks نیست");
  } else {
    bad("Contents/Frameworks پیدا نشد");
  }

  /* ساختار asar */
  let arch;
  try {
    arch = readArchive(asarPath);
  } catch (e) {
    bad(`هدر asar خوانده نشد: ${e.message}`);
    return report(args);
  }

  facts.asarBytes = fs.statSync(asarPath).size;
  facts.asarSha256 = crypto.createHash("sha256").update(fs.readFileSync(asarPath)).digest("hex");

  for (const [label, parts] of Object.entries(REQUIRED_ENTRIES)) {
    if (!entryAt(arch.header, parts)) bad(`مسیر مورد نیاز در asar نیست: ${label} (${parts.join("/")})`);
  }

  const indexBuf = readEntry(arch, [...CLIENT_DIR, "index.html"]);
  if (!indexBuf) bad("index.html خوانده نشد");
  else facts.indexHasHead = indexBuf.toString("utf8").includes("</head>");

  const mainBuf = readEntry(arch, REQUIRED_ENTRIES["main.cjs"]);
  if (!mainBuf) {
    bad("main.cjs خوانده نشد");
  } else {
    const mainSrc = mainBuf.toString("utf8");
    facts.csp = /style-src 'self' 'unsafe-inline'/.test(mainSrc) && /script-src[^;]*'self'/.test(mainSrc);
    facts.protocolScheme = /deepai-code/.test(mainSrc);
    facts.patchMarkers = /deepai-rtl|deepaiRtl/.test(mainSrc);
    if (!facts.csp) {
      bad(
        "CSP اپ دیگر style-src 'self' / script-src 'self' را مجاز نمی‌کند؛ " +
          "تزریق CSS/JS ممکن است بلاک شود (docs/troubleshooting.md).",
      );
    }
    if (!facts.protocolScheme) warn("نام scheme پروتکل داخلی تغییر کرده؟ «deepai-code» در main.cjs پیدا نشد");
    if (facts.patchMarkers) warn("main.cjs نشانه‌های پچ RTL دارد — منبع احتمالاً قبلاً پچ شده است");
  }

  /* پکیج/runtime */
  const pkgBuf = readEntry(arch, ["package.json"]);
  if (pkgBuf) {
    try {
      const pkg = JSON.parse(pkgBuf.toString("utf8"));
      facts.packageVersion = pkg.version;
      facts.packageName = pkg.name;
      facts.electronMain = pkg.main;
    } catch {
      warn("package.json داخل asar قابل خواندن نیست");
    }
  }

  /* کلاس‌هایی که استایل فونت به آن‌ها تکیه دارد (فقط هشدار، نه شکست) */
  const cssEntry = [...CLIENT_DIR, "assets"];
  const assetsNode = entryAt(arch.header, cssEntry);
  if (assetsNode && assetsNode.files) {
    const cssFiles = Object.keys(assetsNode.files).filter((n) => n.endsWith(".css"));
    let cssText = "";
    for (const name of cssFiles.slice(0, 4)) {
      const b = readEntry(arch, [...cssEntry, name]);
      if (b) cssText += b.toString("utf8");
    }
    facts.cssFiles = cssFiles.length;
    facts.hasChatMarkdown = cssText.includes(".chat-markdown");
    facts.hasComposerClass = cssText.includes("composer-tiptap") || cssText.includes("ProseMirror");
    if (!facts.hasChatMarkdown) {
      warn("کلاس .chat-markdown در CSS نبود؛ فونت پیام‌ها فقط از طریق قاعدهٔ عمومی [dir=rtl] اعمال می‌شود");
    }
    if (!facts.hasComposerClass) warn("کلاس کامپوزر (.composer-tiptap/.ProseMirror) در CSS نبود");
  } else {
    warn("پوشهٔ assets در کلاینت پیدا نشد؛ بررسی CSS انجام نشد");
  }

  return report(args);
}

function report(args) {
  const payload = { ok: problems.length === 0, facts, warnings, problems };
  if (args.json) {
    process.stdout.write(JSON.stringify(payload, null, 2) + "\n");
  } else {
    process.stdout.write(`منبع: ${facts.app}\n`);
    if (facts.version) {
      process.stdout.write(
          `نسخه: ${facts.version}` +
          (facts.packageVersion && facts.packageVersion !== facts.version
            ? ` (package.json: ${facts.packageVersion})`
            : "") +
          `\nشناسه: ${facts.bundleId}\n` +
          `asar: ${(facts.asarBytes / 1024 / 1024).toFixed(1)}MB · ${facts.helpers?.length || 0} helper\n`,
      );
    }
    for (const w of warnings) process.stdout.write(`WARN ${w}\n`);
    for (const p of problems) process.stdout.write(`FAIL ${p}\n`);
    process.stdout.write(
      problems.length === 0 ? "preflight: ساختار سازگار است\n" : "preflight: ساختار سازگار نیست\n",
    );
  }
  process.exit(problems.length === 0 ? 0 : 3);
}

main();
