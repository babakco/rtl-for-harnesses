// tests/region-bypass.test.mjs — patch-region-bypass.py behaviour on a fake bundle.
// The real language_server is 200 MB; these tests use a 64-byte Mach-O stand-in
// that carries the exact arm64 gate the patcher looks for.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "..", "tools", "patch-region-bypass.py");

const UNPATCHED = Buffer.concat([
  Buffer.from([0x03, 0x20, 0x40, 0x39]), // ldrb w3, [x0, #8]
  Buffer.from([0x03, 0x01, 0x00, 0x36]), // tbz  w3, #0, +0x20
  Buffer.from([0x03, 0x00, 0x80, 0x52]), // mov  w3, #1
  Buffer.from([0x03, 0x10, 0x06, 0xa9]), // stp  x3, x4, [x0, #0x60]
]);
const PATCHED = Buffer.from([0x23, 0x00, 0x80, 0x52, 0x03, 0x20, 0x00, 0x39]);

function makeApp(binary) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ag-region-"));
  const binDir = path.join(root, "Fake.app", "Contents", "Resources", "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const bin = path.join(binDir, "language_server");
  fs.writeFileSync(bin, binary);
  fs.chmodSync(bin, 0o755);
  return { root, app: path.join(root, "Fake.app"), bin };
}

function run(args) {
  return spawnSync("python3", [script, ...args], { encoding: "utf8" });
}

test("check reports unpatched and exits 1", (t) => {
  const { root, app } = makeApp(Buffer.concat([Buffer.alloc(16), UNPATCHED, Buffer.alloc(16)]));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const result = run(["--app", app, "--check"]);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /unpatched \(arm64\)/);
});

test("patch rewrites exactly the gate and is idempotent", (t) => {
  const prefix = Buffer.from("MACHO-HEADER-");
  const suffix = Buffer.from("-TRAILER");
  const { root, app, bin } = makeApp(Buffer.concat([prefix, UNPATCHED, suffix]));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const first = run(["--app", app]);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /patched \(arm64\)/);

  const after = fs.readFileSync(bin);
  assert.equal(after.length, prefix.length + UNPATCHED.length + suffix.length);
  assert.deepEqual(after.subarray(0, prefix.length), prefix);
  assert.deepEqual(
    after.subarray(prefix.length, prefix.length + PATCHED.length),
    PATCHED,
  );
  assert.deepEqual(after.subarray(after.length - suffix.length), suffix);

  const second = run(["--app", app]);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /already patched \(arm64\)/);

  const check = run(["--app", app, "--check"]);
  assert.equal(check.status, 0, check.stderr);
});

test("unknown binary is refused with exit 3", (t) => {
  const { root, app } = makeApp(Buffer.from("not a language server"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const result = run(["--app", app]);
  assert.equal(result.status, 3);
  assert.match(result.stderr, /gate signature not found/);
});

test("ambiguous binary is refused instead of guessing", (t) => {
  const { root, app } = makeApp(Buffer.concat([UNPATCHED, Buffer.alloc(8), UNPATCHED]));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const result = run(["--app", app]);
  assert.equal(result.status, 3);
  assert.match(result.stderr, /not unique/);
});
