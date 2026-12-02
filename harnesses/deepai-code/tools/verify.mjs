#!/usr/bin/env node
/**
 * verify.mjs — بازبینی خروجی پچ بدون اجرای برنامه.
 *
 * بررسی می‌کند: شناسهٔ مستقل باندل، وجود و محتوای دارایی‌های RTL داخل asar،
 * هم‌خوانی هش integrity، و امضای ad-hoc.
 *
 *   node tools/verify.mjs --app "/Applications/DeepAI Code RTL.app"
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import process from "node:process";

const CLIENT = ["apps", "server", "dist", "client"];
const problems = [];
const notes = [];

function check(ok, message) {
  if (ok) notes.push(`ok   ${message}`);
  else problems.push(message);
}

function parseArgs(argv) {
  const args = { app: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--app") args.app = argv[++i];
    else {
      process.stderr.write(`verify: آرگومان ناشناخته: ${argv[i]}\n`);
      process.exit(2);
    }
  }
  if (!args.app) {
    process.stderr.write("usage: verify.mjs --app <App.app>\n");
    process.exit(2);
  }
  return args;
}

function readPlistValue(plistPath, key) {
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
  const pickleSize = buf.readUInt32LE(4);
  const jsonLen = buf.readUInt32LE(12);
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
  if (!entry) return null;
  const start = arch.dataStart + Number(entry.offset);
  return arch.buf.subarray(start, start + entry.size);
}

function main() {
  const { app } = parseArgs(process.argv.slice(2));
  const infoPath = path.join(app, "Contents", "Info.plist");
  const asarPath = path.join(app, "Contents", "Resources", "app.asar");

  check(fs.existsSync(infoPath), "Info.plist موجود است");
  check(fs.existsSync(asarPath), "app.asar موجود است");
  if (problems.length) return report();

  const bundleId = readPlistValue(infoPath, "CFBundleIdentifier");
  const displayName = readPlistValue(infoPath, "CFBundleDisplayName");
  check(bundleId === "org.deepai.code.rtl", `شناسهٔ باندل مستقل است (${bundleId})`);
  check(/RTL$/.test(displayName || ""), `نام نمایشی RTL است (${displayName})`);

  /* هش یکپارچگی */
  const digest = crypto.createHash("sha256").update(fs.readFileSync(asarPath)).digest("hex");
  let plistHash = null;
  try {
    const raw = execFileSync(
      "/usr/bin/python3",
      [
        "-c",
        "import json,plistlib,sys;d=plistlib.load(open(sys.argv[1],'rb'));print(json.dumps(d.get('ElectronAsarIntegrity') or {}))",
        infoPath,
      ],
      { encoding: "utf8" },
    ).trim();
    plistHash = JSON.parse(raw)["Resources/app.asar"]?.hash ?? null;
  } catch {
    plistHash = null;
  }
  check(plistHash === digest, "هش ElectronAsarIntegrity با فایل asar هم‌خوان است");

  /* دارایی‌ها */
  const arch = readArchive(asarPath);
  const index = readEntry(arch, [...CLIENT, "index.html"]);
  check(!!index, "index.html داخل asar هست");
  const indexText = index ? index.toString("utf8") : "";
  check(indexText.includes('href="/deepai-rtl/rtl.css"'), "index.html به rtl.css لینک می‌دهد");
  check(indexText.includes('src="/deepai-rtl/rtl.js"'), "index.html اسکریپت rtl.js را لود می‌کند");

  const css = readEntry(arch, [...CLIENT, "deepai-rtl", "rtl.css"]);
  check(!!css && css.toString("utf8").includes("Vazirmatn"), "rtl.css با فونت Vazirmatn هست");

  const js = readEntry(arch, [...CLIENT, "deepai-rtl", "rtl.js"]);
  const jsText = js ? js.toString("utf8") : "";
  check(jsText.includes("data-deepai-rtl"), "rtl.js منطق نشانه‌گذاری RTL را دارد");
  check(jsText.includes("\\u0600-\\u06FF"), "rtl.js بازهٔ کاراکترهای فارسی را دارد");

  for (const font of ["Vazirmatn-Regular.woff2", "Vazirmatn-Bold.woff2", "Vazirmatn-Variable.woff2"]) {
    const data = readEntry(arch, [...CLIENT, "deepai-rtl", "fonts", font]);
    check(!!data && data.length > 1000, `فونت ${font} داخل asar هست`);
  }

  /* امضا */
  try {
    execFileSync("/usr/bin/codesign", ["--verify", app], { stdio: "pipe" });
    notes.push("ok   امضای ad-hoc معتبر است");
  } catch {
    problems.push("codesign --verify شکست خورد");
  }

  report();
}

function report() {
  for (const line of notes) process.stdout.write(`${line}\n`);
  if (problems.length) {
    for (const line of problems) process.stderr.write(`FAIL ${line}\n`);
    process.exit(1);
  }
  process.stdout.write("verify: همهٔ بررسی‌ها سبز است\n");
}

main();
