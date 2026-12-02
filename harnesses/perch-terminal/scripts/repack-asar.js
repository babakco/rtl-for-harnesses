#!/usr/bin/env node
/* ===========================================================================
 * repack-asar — rebuild an ASAR archive, replacing/adding a few files, without
 * extracting its 78 000 files to disk.
 *
 *   node repack-asar.js --src app.asar --out app.new.asar --staging <dir>
 *
 * `<dir>` mirrors the archive layout, e.g.
 *     staging/dist-electron/preload.js
 *     staging/dist-electron/rtl-patch.js
 *     staging/dist-electron/rtl-assets/Vazirmatn-Variable.ttf
 * Every file found there replaces the same archive entry (or is added if the
 * archive does not have it).  Everything else is copied byte-for-byte, so the
 * output keeps the original file order, offset table and integrity records.
 * =========================================================================== */

"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const BLOCK_SIZE = 4 * 1024 * 1024;

function fail(msg) {
  console.error("repack-asar: " + msg);
  process.exit(1);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const value = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      out[key] = value;
    }
  }
  return out;
}

/* ---------------------------------------------------------------- read ---- */

function readArchive(file) {
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(16);
  if (fs.readSync(fd, head, 0, 16, 0) !== 16) fail("cannot read header of " + file);
  const headerBufLen = head.readUInt32LE(4);
  const payloadSize = head.readUInt32LE(8);
  const stringSize = head.readUInt32LE(12);
  if (payloadSize !== 4 + stringSize + ((4 - (stringSize % 4)) % 4)) {
    fail("unexpected pickle layout (payloadSize=" + payloadSize + ", stringSize=" + stringSize + ")");
  }
  const headerBuf = Buffer.alloc(headerBufLen);
  fs.readSync(fd, headerBuf, 0, headerBufLen, 8);
  const jsonBuf = headerBuf.subarray(8, 8 + stringSize);
  /* headerBuf itself already contains the 4-byte payload size, the 4-byte
     string size, the JSON and its padding, so the data section starts right
     after it (no extra alignment). */
  const dataStart = 8 + headerBufLen;
  return { fd, header: JSON.parse(jsonBuf.toString("utf8")), dataStart };
}

function flatten(header) {
  const entries = [];
  const walk = (node, prefix) => {
    for (const name of Object.keys(node.files || {})) {
      const child = node.files[name];
      const p = prefix ? prefix + "/" + name : name;
      if (child.files) walk(child, p);
      else entries.push({ path: p, node: child });
    }
  };
  walk(header, "");
  return entries;
}

function listStaging(dir) {
  const files = [];
  const walk = (abs, rel) => {
    for (const name of fs.readdirSync(abs)) {
      const full = path.join(abs, name);
      const next = rel ? rel + "/" + name : name;
      const stat = fs.statSync(full);
      if (stat.isDirectory()) walk(full, next);
      else files.push(next);
    }
  };
  walk(dir, "");
  return files;
}

function integrity(buf) {
  const blocks = [];
  for (let i = 0; i < buf.length; i += BLOCK_SIZE) {
    blocks.push(
      crypto.createHash("sha256").update(buf.subarray(i, Math.min(i + BLOCK_SIZE, buf.length))).digest("hex")
    );
  }
  if (!blocks.length) blocks.push(crypto.createHash("sha256").update(Buffer.alloc(0)).digest("hex"));
  /* `hash` is the digest of the whole file, `blocks` the per-4 MB digests */
  return { algorithm: "SHA256", hash: crypto.createHash("sha256").update(buf).digest("hex"), blockSize: BLOCK_SIZE, blocks };
}

/* --------------------------------------------------------------- write ---- */

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.src || !args.out || !args.staging) {
    fail("usage: repack-asar.js --src <asar> --out <asar> --staging <dir>");
  }

  const { fd: srcFd, header, dataStart } = readArchive(args.src);
  const entries = flatten(header);
  console.log("source entries: " + entries.length + ", data starts at " + dataStart);

  const staged = listStaging(args.staging);
  const stagedSet = new Set(staged);
  const byPath = new Map(entries.map((e) => [e.path, e]));

  for (const p of staged) {
    if (!byPath.has(p)) console.log("  + add    " + p);
    else console.log("  ~ replace " + p);
  }

  /* original entries in the order their data appears in the archive */
  const ordered = entries
    .filter((e) => !e.node.unpacked)
    .sort((a, b) => Number(a.node.offset) - Number(b.node.offset));
  const unpacked = entries.filter((e) => e.node.unpacked);
  const added = staged.filter((p) => !byPath.has(p)).sort();

  const totalData = ordered.reduce((sum, e) => {
    return sum + (stagedSet.has(e.path) ? fs.statSync(path.join(args.staging, e.path)).size : Number(e.node.size));
  }, 0) + added.reduce((sum, p) => sum + fs.statSync(path.join(args.staging, p)).size, 0);

  const chunk = Buffer.allocUnsafe(8 * 1024 * 1024);
  const outFd = fs.openSync(args.out, "w");
  let written = 0;

  const writeData = (payload) => {
    let off = 0;
    while (off < payload.length) {
      const n = fs.writeSync(outFd, payload, off, payload.length - off);
      off += n;
    }
    written += payload.length;
  };
  const copyRange = (start, length) => {
    let off = 0;
    while (off < length) {
      const want = Math.min(chunk.length, length - off);
      const got = fs.readSync(srcFd, chunk, 0, want, start + off);
      if (got <= 0) fail("short read at " + (start + off));
      let w = 0;
      while (w < got) w += fs.writeSync(outFd, chunk, w, got - w);
      off += got;
      written += got;
    }
  };

  /* ---- build the new header (offsets are relative to the data section) --- */
  let cursor = 0;
  const apply = (entry, buffer) => {
    entry.node.size = buffer.length;
    entry.node.offset = String(cursor);
    entry.node.integrity = integrity(buffer);
    delete entry.node.unpacked;
    cursor += buffer.length;
    return buffer;
  };

  const plan = []; /* { buffer } | { copy: { start, length } } */
  for (const entry of ordered) {
    const origOffset = Number(entry.node.offset);
    const origSize = Number(entry.node.size);
    if (stagedSet.has(entry.path)) {
      const buf = fs.readFileSync(path.join(args.staging, entry.path));
      plan.push({ buffer: apply(entry, buf) });
    } else {
      entry.node.offset = String(cursor);
      plan.push({ copy: { start: dataStart + origOffset, length: origSize } });
      cursor += origSize;
    }
  }
  for (const p of added) {
    const buf = fs.readFileSync(path.join(args.staging, p));
    const key = p.split("/").pop();
    const node = { size: 0 };
    /* insert into the header tree */
    const parts = p.split("/");
    let container = header;
    for (let i = 0; i < parts.length - 1; i++) {
      const dir = (container.files[parts[i]] = container.files[parts[i]] || { files: {} });
      if (!dir.files) dir.files = {};
      container = dir;
    }
    container.files[key] = node;
    const entry = { path: p, node };
    plan.push({ entry, buffer: apply(entry, buf) });
  }

  console.log("unpacked entries kept as-is: " + unpacked.length);
  console.log("data bytes to write: " + totalData + " (computed " + cursor + ")");
  if (totalData !== cursor) fail("data-size mismatch: " + totalData + " != " + cursor);

  /* ---- header bytes ---- */
  const json = JSON.stringify(header);
  const jsonBuf = Buffer.from(json, "utf8");
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  const payloadSize = 4 + jsonBuf.length + pad;
  const headerBufLen = 4 + payloadSize;
  const preamble = Buffer.alloc(16);
  preamble.writeUInt32LE(4, 0);
  preamble.writeUInt32LE(headerBufLen, 4);
  preamble.writeUInt32LE(payloadSize, 8);
  preamble.writeUInt32LE(jsonBuf.length, 12);
  writeData(preamble);
  writeData(jsonBuf);
  if (pad) writeData(Buffer.alloc(pad));

  const dataStartOut = 16 + jsonBuf.length + pad;

  /* ---- data section, in order ---- */
  let done = 0;
  for (const item of plan) {
    if (item.buffer) writeData(item.buffer);
    else {
      /* source offset comes from the ORIGINAL archive layout, captured before
         we overwrote node.offset above */
      copyRange(item.copy.start, item.copy.length);
    }
    done++;
    if (done % 5000 === 0) process.stdout.write("  copied " + done + "/" + plan.length + "\r");
  }

  fs.closeSync(outFd);
  fs.closeSync(srcFd);

  const expected = dataStartOut + cursor;
  const actual = fs.statSync(args.out).size;
  if (expected !== actual) fail("size mismatch: expected " + expected + ", got " + actual);
  console.log("\nwrote " + args.out + " (" + actual + " bytes, " + plan.length + " data entries)");

  /* ---------------------------------------------------------- self-check -- */
  const check = readArchive(args.out);
  const checkStart = check.dataStart;
  const checkEntries = new Map(flatten(check.header).map((e) => [e.path, e.node]));
  for (const p of staged) {
    const node = checkEntries.get(p);
    if (!node) fail("staged file missing from the new archive: " + p);
    const want = fs.readFileSync(path.join(args.staging, p));
    if (Number(node.size) !== want.length) fail("size mismatch for " + p);
    const buf = Buffer.alloc(want.length);
    fs.readSync(check.fd, buf, 0, want.length, checkStart + Number(node.offset));
    if (!buf.equals(want)) fail("content mismatch for " + p);
    const sum = crypto.createHash("sha256").update(want).digest("hex");
    if (!node.integrity || node.integrity.hash !== sum) fail("integrity hash mismatch for " + p);
  }
  const unpackedNew = flatten(check.header).filter((e) => e.node.unpacked).length;
  if (unpackedNew !== unpacked.length) fail("unpacked entry count changed: " + unpackedNew);
  const total = flatten(check.header).length;
  if (total !== entries.length + added.length) fail("entry count mismatch: " + total);
  fs.closeSync(check.fd);
  console.log(
    "self-check ok: " + staged.length + " staged entries verified, " + total + " entries, " + unpackedNew + " unpacked"
  );
}

main();
