#!/usr/bin/env node
/**
 * Tests for patch-hosted.mjs — the app.asar rewriter.
 *
 * The first real-world bug here was silent: a header whose data section was not
 * 4-byte aligned made Electron boot the local shell but never open the hosted
 * window, with no error anywhere. These tests pin the container invariants.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const PATCHER = path.join(import.meta.dirname, 'patch-hosted.mjs')
const ANCHOR = '      attachWindow(win)'

/** Build a minimal but structurally faithful asar. */
function buildAsar(files) {
  const header = { files: {} }
  const bodies = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const buf = Buffer.from(content, 'utf8')
    header.files[name] = { size: buf.length, offset: String(offset) }
    bodies.push(buf)
    offset += buf.length
  }
  const json = JSON.stringify(header)
  const jsonLen = Buffer.byteLength(json)
  const unpadded = 8 + jsonLen
  const headerSize = unpadded + ((4 - (unpadded % 4)) % 4)
  const pad = headerSize - unpadded

  const out = Buffer.alloc(8 + headerSize + offset)
  out.writeUInt32LE(4, 0)
  out.writeUInt32LE(headerSize, 4)
  out.writeUInt32LE(headerSize - 4, 8)
  out.writeUInt32LE(jsonLen, 12)
  out.write(json, 16, 'utf8')
  if (pad > 0) out.write(' '.repeat(pad), 16 + jsonLen, 'utf8')
  let at = 8 + headerSize
  for (const b of bodies) {
    b.copy(out, at)
    at += b.length
  }
  return out
}

function readAsar(buf) {
  const headerSize = buf.readUInt32LE(4)
  const jsonLen = buf.readUInt32LE(12)
  const header = JSON.parse(buf.toString('utf8', 16, 16 + jsonLen))
  const dataStart = 8 + headerSize
  const files = {}
  for (const [name, meta] of Object.entries(header.files)) {
    files[name] = buf.subarray(dataStart + Number(meta.offset), dataStart + Number(meta.offset) + meta.size)
  }
  return { header, headerSize, jsonLen, dataStart, files }
}

function withTemp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbf-asar-'))
  try {
    return fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const SOURCE = `${ANCHOR}\n      // original tail\n      const x = 1\n`

test('installs the hook and keeps the container valid', () => {
  withTemp((dir) => {
    const asar = path.join(dir, 'app.asar')
    fs.writeFileSync(asar, buildAsar({ 'electron/hosted-workspace.cjs': SOURCE, 'package.json': '{"name":"x"}' }))

    execFileSync(process.execPath, [PATCHER, asar], { stdio: 'pipe' })

    const { headerSize, jsonLen, files } = readAsar(fs.readFileSync(asar))
    assert.equal((8 + headerSize) % 4, 0, 'data section must start on a 4-byte boundary')
    assert.equal(headerSize, 8 + jsonLen + ((4 - ((8 + jsonLen) % 4)) % 4))
    assert.match(files['electron/hosted-workspace.cjs'].toString(), /FBF-RTL-INJECT/)
    assert.equal(files['package.json'].toString(), '{"name":"x"}')
    // The original file body must survive the insertion intact.
    assert.ok(files['electron/hosted-workspace.cjs'].toString().includes('// original tail'))
  })
})

test('is idempotent', () => {
  withTemp((dir) => {
    const asar = path.join(dir, 'app.asar')
    fs.writeFileSync(asar, buildAsar({ 'electron/hosted-workspace.cjs': SOURCE }))
    execFileSync(process.execPath, [PATCHER, asar], { stdio: 'pipe' })
    const first = fs.readFileSync(asar)
    const second = execFileSync(process.execPath, [PATCHER, asar], { stdio: 'pipe' })
    assert.match(second.toString(), /already present/)
    assert.ok(fs.readFileSync(asar).equals(first), 'second run must not rewrite the container')
  })
})

test('refuses to patch when the anchor moved', () => {
  withTemp((dir) => {
    const asar = path.join(dir, 'app.asar')
    const original = buildAsar({ 'electron/hosted-workspace.cjs': 'no anchor here\n' })
    fs.writeFileSync(asar, original)
    assert.throws(() => execFileSync(process.execPath, [PATCHER, asar], { stdio: 'pipe' }))
    assert.ok(fs.readFileSync(asar).equals(original), 'failed patch must leave the archive untouched')
  })
})

test('refuses an archive without the hosted module', () => {
  withTemp((dir) => {
    const asar = path.join(dir, 'app.asar')
    fs.writeFileSync(asar, buildAsar({ 'package.json': '{}' }))
    assert.throws(() => execFileSync(process.execPath, [PATCHER, asar], { stdio: 'pipe' }))
  })
})
