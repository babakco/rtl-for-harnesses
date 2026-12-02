#!/usr/bin/env node
/**
 * patch-asar.mjs — تزریق دارایی‌های RTL داخل app.asar یک اپالکترون.
 *
 * چرا «جراحی» و نه extract + pack؟
 *   آرشیو DeepAI Code حدود ۱۷۰MB و ۱۲٬۰۰۰ فایل دارد و ۱۶۹ فایل آن در
 *   app.asar.unpacked (ماژول‌های نیتیو) است. extract/pack کامل هم کند است و
 *   هم می‌تواند الگوی unpack را خراب کند. این ابزار:
 *     ۱) هدر آرشیو را می‌خواند،
 *     ۲) index.html را با نسخهٔ پچ‌شده جایگزین می‌کند و فایل‌های جدید را
 *        به انتهای ناحیهٔ داده اضافه می‌کند،
 *     ۳) offset همهٔ ورودی‌ها را به‌اندازهٔ رشد هدر جابه‌جا می‌کند و
 *        integrity هر فایل تغییریافته را دوباره حساب می‌کند.
 *   بنابراین دادهٔ ۱۲٬۰۰۰ فایل دیگر بایت‌به‌بایت دست‌نخورده می‌ماند.
 *
 * استفاده:
 *   node tools/patch-asar.mjs --asar "<path>/app.asar" --assets ./assets
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import process from "node:process";

const BLOCK_SIZE = 4 * 1024 * 1024;
const CLIENT_DIR = ["apps", "server", "dist", "client"];
const RTL_DIR_NAME = "deepai-rtl";
const HEAD_LINK = '<link rel="stylesheet" href="/deepai-rtl/rtl.css" />';
const BODY_SCRIPT = '<script src="/deepai-rtl/rtl.js"></script>';

/* ------------------------------ کمکی‌ها ------------------------------ */

function fail(message) {
  process.stderr.write(`patch-asar: error: ${message}\n`);
  process.exit(1);
}

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function integrityOf(buf) {
  const blocks = [];
  for (let i = 0; i < buf.length; i += BLOCK_SIZE) {
    blocks.push(sha256(buf.subarray(i, Math.min(i + BLOCK_SIZE, buf.length))));
  }
  if (blocks.length === 0) blocks.push(sha256(buf.subarray(0, 0)));
  return { algorithm: "SHA256", hash: sha256(buf), blockSize: BLOCK_SIZE, blocks };
}

function align4(n) {
  return (n + 3) & ~3;
}

/* fs.writeSync ممکن است برای بافرهای بزرگ کمتر از انتظار بنویسد. */
function writeAll(fd, buf) {
  let offset = 0;
  while (offset < buf.length) {
    const written = fs.writeSync(fd, buf, offset, buf.length - offset);
    if (written <= 0) throw new Error("نوشتن فایل ناتمام ماند");
    offset += written;
  }
}

function readArchive(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 16) fail("فایل آرشیو خیلی کوچک است");
  const pickleSize = buf.readUInt32LE(4);
  const stringSize = buf.readUInt32LE(8);
  const jsonLen = buf.readUInt32LE(12);
  if (8 + pickleSize > buf.length) fail("هدر آرشیو معتبر نیست");
  let header;
  try {
    header = JSON.parse(buf.subarray(16, 16 + jsonLen).toString("utf8"));
  } catch (e) {
    fail(`هدر asar قابل خواندن نیست: ${e.message}`);
  }
  return { buf, header, dataStart: 8 + pickleSize, pickleSize, stringSize, jsonLen };
}

function serializeHeader(header) {
  const json = Buffer.from(JSON.stringify(header), "utf8");
  const stringSize = align4(json.length + 4);
  const pickleSize = stringSize + 4;
  const out = Buffer.alloc(8 + pickleSize);
  out.writeUInt32LE(4, 0);
  out.writeUInt32LE(pickleSize, 4);
  out.writeUInt32LE(stringSize, 8);
  out.writeUInt32LE(json.length, 12);
  json.copy(out, 16);
  return out;
}

function nodeAt(header, parts) {
  let node = header;
  for (const part of parts) {
    if (!node.files || !node.files[part]) return null;
    node = node.files[part];
  }
  return node;
}

function entryAt(header, parts) {
  const parent = nodeAt(header, parts.slice(0, -1));
  if (!parent || !parent.files) return null;
  return parent.files[parts[parts.length - 1]] || null;
}

function ensureDirNode(header, parts) {
  let node = header;
  for (const part of parts) {
    if (!node.files) node.files = {};
    if (!node.files[part]) node.files[part] = { files: {} };
    node = node.files[part];
    if (!node.files) node.files = {};
  }
  return node;
}

function readEntry(arch, entry) {
  const start = arch.dataStart + Number(entry.offset);
  return arch.buf.subarray(start, start + entry.size);
}

function collectFiles(root, base = "") {
  const out = [];
  for (const name of fs.readdirSync(root)) {
    const abs = path.join(root, name);
    const rel = base ? `${base}/${name}` : name;
    const st = fs.statSync(abs);
    if (st.isDirectory()) out.push(...collectFiles(abs, rel));
    else if (st.isFile()) out.push({ rel, abs, size: st.size });
  }
  return out;
}

function injectIndexHtml(html) {
  let out = html;
  if (!out.includes("deepai-rtl/rtl.css")) {
    if (!out.includes("</head>")) fail("index.html: </head> پیدا نشد");
    out = out.replace("</head>", `  ${HEAD_LINK}\n  </head>`);
  }
  if (!out.includes("deepai-rtl/rtl.js")) {
    if (!out.includes("</body>")) fail("index.html: </body> پیدا نشد");
    out = out.replace("</body>", `    ${BODY_SCRIPT}\n  </body>`);
  }
  return out;
}

/* ------------------------------ اجرا ------------------------------ */

function parseArgs(argv) {
  const args = { asar: null, assets: null, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--asar") args.asar = argv[++i];
    else if (a === "--assets") args.assets = argv[++i];
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "-h" || a === "--help") {
      process.stdout.write("usage: patch-asar.mjs --asar <app.asar> --assets <dir> [--dry-run]\n");
      process.exit(0);
    } else fail(`آرگومان ناشناخته: ${a}`);
  }
  if (!args.asar) fail("--asar لازم است");
  if (!args.assets) fail("--assets لازم است");
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.asar)) fail(`app.asar پیدا نشد: ${args.asar}`);
  if (!fs.existsSync(args.assets)) fail(`پوشهٔ assets پیدا نشد: ${args.assets}`);

  const arch = readArchive(args.asar);
  const oldDataLength = arch.buf.length - arch.dataStart;
  const header = arch.header;

  const clientNode = nodeAt(header, CLIENT_DIR);
  if (!clientNode || !clientNode.files) fail("مسیر apps/server/dist/client در آرشیو پیدا نشد");

  const indexPath = [...CLIENT_DIR, "index.html"];
  const indexEntry = entryAt(header, indexPath);
  if (!indexEntry) fail("index.html در آرشیو پیدا نشد");
  if (indexEntry.unpacked) fail("index.html به‌صورت unpacked ذخیره شده؛ این ابزار آن را پشتیبانی نمی‌کند");

  const rawIndex = readEntry(arch, indexEntry);
  const patchedIndex = Buffer.from(injectIndexHtml(rawIndex.toString("utf8")), "utf8");

  /* فایل‌های جدید (css/js/fonts) به انتهای ناحیهٔ داده اضافه می‌شوند. */
  const assets = collectFiles(args.assets).filter((f) => !f.rel.startsWith("."));
  if (!assets.length) fail("پوشهٔ assets خالی است");

  const appended = [];
  let cursor = oldDataLength;
  const newEntries = [];

  for (const file of assets) {
    const data = fs.readFileSync(file.abs);
    const parts = [...CLIENT_DIR, RTL_DIR_NAME, ...file.rel.split("/")];
    newEntries.push({
      parts,
      data,
      entry: { size: data.length, offset: String(cursor), integrity: integrityOf(data) },
    });
    appended.push(data);
    cursor += data.length;
  }

  const patchedIndexEntry = {
    size: patchedIndex.length,
    offset: String(cursor),
    integrity: integrityOf(patchedIndex),
  };
  appended.push(patchedIndex);
  if (args.dryRun) {
    process.stdout.write(
      `dry-run: index.html ${indexEntry.size} → ${patchedIndex.length} بایت، ${assets.length} فایل جدید\n`,
    );
    for (const item of newEntries) process.stdout.write(`  + /${item.parts.join("/")}\n`);
    return;
  }

  /* جایگزینی index.html و افزودن فایل‌های جدید به هدر. */
  const indexParent = nodeAt(header, CLIENT_DIR).files;
  indexParent["index.html"] = patchedIndexEntry;

  for (const item of newEntries) {
    const dirParts = item.parts.slice(0, -1);
    const name = item.parts[item.parts.length - 1];
    const dir = ensureDirNode(header, dirParts);
    dir.files[name] = item.entry;
  }

  /* نکتهٔ کلیدی: offset در asar نسبت به ابتدای «ناحیهٔ داده» است، نه ابتدای
   * فایل. چون ناحیهٔ داده بایت‌به‌بایت و با همان ترتیب کپی می‌شود، هیچ
   * offsetی نیاز به جابه‌جایی ندارد و هدر می‌تواند آزادانه رشد کند. */
  const finalHeaderBuf = serializeHeader(header);
  const tmp = `${args.asar}.rtl-tmp`;
  const fd = fs.openSync(tmp, "w");
  try {
    writeAll(fd, finalHeaderBuf);
    writeAll(fd, arch.buf.subarray(arch.dataStart));
    for (const data of appended) writeAll(fd, data);
  } finally {
    fs.closeSync(fd);
  }

  fs.chmodSync(tmp, fs.statSync(args.asar).mode);
  fs.renameSync(tmp, args.asar);

  /* ------------------------------ بازبینی ------------------------------ */
  const check = readArchive(args.asar);
  const checkIndex = entryAt(check.header, indexPath);
  if (!checkIndex) fail("بازبینی: index.html در آرشیو جدید نیست");
  const checkIndexData = readEntry(check, checkIndex);
  if (checkIndexData.toString("utf8") !== patchedIndex.toString("utf8")) {
    fail(
      `بازبینی: محتوای index.html با نسخهٔ پچ‌شده یکی نیست ` +
        `(انتظار ${patchedIndex.length}، دریافت ${checkIndexData.length} بایت)`,
    );
  }
  for (const item of newEntries) {
    const entry = entryAt(check.header, item.parts);
    if (!entry) fail(`بازبینی: /${item.parts.join("/")} در آرشیو نیست`);
    const data = readEntry(check, entry);
    if (!data.equals(item.data)) fail(`بازبینی: محتوای /${item.parts.join("/")} مطابق نیست`);
  }
  /* نمونهٔ تصادفی از فایل‌های دست‌نخورده: offsetها باید سالم مانده باشند. */
  const sample = check.header.files.apps.files.desktop.files["dist-electron"].files["main.cjs"];
  if (sample) {
    const data = readEntry(check, sample);
    if (integrityOf(data).hash !== sample.integrity?.hash) {
      fail("بازبینی: یکی از فایل‌های موجود (main.cjs) پس از پچ خراب شد");
    }
  }

  process.stdout.write(
    `ok: index.html پچ شد (${patchedIndex.length} بایت)، ${assets.length} فایل اضافه شد، ` +
      `هدر ${finalHeaderBuf.length - arch.dataStart} بایت رشد کرد\n`,
  );
}

main();
