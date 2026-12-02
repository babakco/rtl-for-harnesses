#!/usr/bin/env node
/* Extract a single file from an ASAR archive.
 *
 *   node extract-file.js <archive.asar> <path/inside/archive> <dest-file|->
 *
 * "-" writes to stdout (used to read metadata out of an installed app).
 * =========================================================================== */

"use strict";

const fs = require("fs");
const path = require("path");

function fail(msg) {
  console.error("extract-file: " + msg);
  process.exit(1);
}

const [, , archive, inner, dest] = process.argv;
if (!archive || !inner || !dest) fail("usage: extract-file.js <asar> <inner-path> <dest|->");

const fd = fs.openSync(archive, "r");
const head = Buffer.alloc(16);
fs.readSync(fd, head, 0, 16, 0);
const headerBufLen = head.readUInt32LE(4);
const payloadSize = head.readUInt32LE(8);
const stringSize = head.readUInt32LE(12);
if (payloadSize !== 4 + stringSize + ((4 - (stringSize % 4)) % 4)) fail("unexpected asar header layout");

const headerBuf = Buffer.alloc(headerBufLen);
fs.readSync(fd, headerBuf, 0, headerBufLen, 8);
const header = JSON.parse(headerBuf.subarray(8, 8 + stringSize).toString("utf8"));
/* headerBuf already contains its own 8-byte prefix, so the data starts right
   after it — no additional alignment. */
const dataStart = 8 + headerBufLen;

let node = header;
for (const part of inner.split("/")) {
  node = node.files && node.files[part];
  if (!node) fail(`no entry '${inner}' in ${archive}`);
}
if (node.files) fail(`'${inner}' is a directory`);

let bytes;
if (node.unpacked) {
  bytes = fs.readFileSync(archive + ".unpacked/" + inner);
} else {
  const size = Number(node.size);
  bytes = Buffer.alloc(size);
  fs.readSync(fd, bytes, 0, size, dataStart + Number(node.offset));
}
fs.closeSync(fd);

if (dest === "-") {
  process.stdout.write(bytes);
} else {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, bytes);
  console.log(`extracted ${inner} (${bytes.length} bytes) -> ${dest}`);
}
