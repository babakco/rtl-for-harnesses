#!/usr/bin/env node
/**
 * Inject the RTL payload hook into Freebuff's Electron main bundle.
 *
 * Why: since the hosted-workspace rewrite (0.0.196+), the chat UI is NOT served
 * from Contents/Resources/orchestrator/ui (that is only the sign-in/splash
 * shell). The real UI is a Next.js app loaded from https://freebuff.com in a
 * separate BrowserWindow created by electron/hosted-workspace.cjs. Patching
 * files under orchestrator/ui therefore cannot affect it.
 *
 * This tool rewrites ONE file inside app.asar
 * (electron/hosted-workspace.cjs) so that every hosted document receives the
 * stylesheet (insertCSS) and the direction script (executeJavaScript) from
 * Contents/Resources/rtl-inject/.
 *
 * The .asar container is rebuilt in-process: no npx, no network, no extraction
 * of the other 332 files.
 *
 * Usage: node patch-hosted.mjs <app.asar>
 * Idempotent: exits 0 when the hook marker is already present.
 */
import fs from 'node:fs'
import path from 'node:path'

const MARK = 'FBF-RTL-INJECT'
const TARGET = 'electron/hosted-workspace.cjs'

const HOOK = `
      // ${MARK}: apply the RTL + Vazirmatn patch to the hosted document.
      // The hosted UI is remote (https://freebuff.com), so the local ui/ assets
      // are irrelevant here; the payload ships in Contents/Resources/rtl-inject.
      try {
        const fbfPath = require('node:path')
        const fbfFs = require('node:fs')
        const fbfDir = fbfPath.join(process.resourcesPath, 'rtl-inject')
        const fbfCss = fbfPath.join(fbfDir, 'patch.css')
        const fbfJs = fbfPath.join(fbfDir, 'rtl.js')
        const fbfApply = () => {
          try {
            if (win.isDestroyed() || win.webContents.isDestroyed()) return
            if (fbfFs.existsSync(fbfCss)) {
              win.webContents.insertCSS(fbfFs.readFileSync(fbfCss, 'utf8')).catch(() => {})
            }
            if (fbfFs.existsSync(fbfJs)) {
              win.webContents.executeJavaScript(fbfFs.readFileSync(fbfJs, 'utf8')).catch(() => {})
            }
          } catch (fbfErr) {}
        }
        win.webContents.on('dom-ready', fbfApply)
      } catch (fbfErr) {}
`

// Anchor: right after the window is created and attached, before navigation.
const ANCHOR = '      attachWindow(win)'

const asarPath = process.argv[2]
if (!asarPath) {
  console.error('usage: patch-hosted.mjs <path/to/app.asar>')
  process.exit(2)
}

const raw = fs.readFileSync(asarPath)
const headerSize = raw.readUInt32LE(4)
const jsonLen = raw.readUInt32LE(12)
const header = JSON.parse(raw.toString('utf8', 16, 16 + jsonLen))
const dataStart = 8 + headerSize

const entries = []
function walk(node, prefix) {
  for (const [name, value] of Object.entries(node.files || {})) {
    if (value.files) walk(value, prefix + name + '/')
    else
      entries.push({
        path: prefix + name,
        offset: Number(value.offset),
        size: value.size,
        executable: !!value.executable,
      })
  }
}
walk(header, '')
entries.sort((a, b) => a.offset - b.offset)

const target = entries.find((e) => e.path === TARGET)
if (!target) {
  console.error(`ERROR: ${TARGET} not found in ${asarPath} (not a hosted-workspace build?)`)
  process.exit(1)
}

const body = raw.subarray(dataStart + target.offset, dataStart + target.offset + target.size)
let source = body.toString('utf8')

if (source.includes(MARK)) {
  console.log(`hosted hook already present: ${asarPath}`)
  process.exit(0)
}
if (!source.includes(ANCHOR)) {
  console.error(`ERROR: anchor not found in ${TARGET}; the hosted window setup changed.`)
  console.error('       Refusing to patch blindly — inspect the file and update ANCHOR.')
  process.exit(1)
}

source = source.replace(ANCHOR, ANCHOR + '\n' + HOOK)
const newBody = Buffer.from(source, 'utf8')
target.size = newBody.length

// --- rebuild the container ------------------------------------------------
let cursor = 0
const bodies = []
for (const e of entries) {
  const b =
    e.path === TARGET
      ? newBody
      : raw.subarray(dataStart + e.offset, dataStart + e.offset + e.size)
  e.newOffset = cursor
  cursor += b.length
  bodies.push(b)
}

function rebuild(node, prefix) {
  const out = { files: {} }
  for (const [name, value] of Object.entries(node.files || {})) {
    if (value.files) out.files[name] = rebuild(value, prefix + name + '/')
    else {
      const e = entries.find((x) => x.path === prefix + name)
      const item = { size: e.size, offset: String(e.newOffset) }
      if (e.executable) item.executable = true
      out.files[name] = item
    }
  }
  return out
}

const newJson = JSON.stringify(rebuild(header, ''))
const newJsonLen = Buffer.byteLength(newJson)
// asar requires the data section to start on a 4-byte boundary; the header JSON
// is padded with spaces and the recorded size covers the padding.
const unpaddedHeaderSize = 8 + newJsonLen
const newHeaderSize = unpaddedHeaderSize + ((4 - (unpaddedHeaderSize % 4)) % 4)
const padding = newHeaderSize - unpaddedHeaderSize

const out = Buffer.alloc(8 + newHeaderSize + cursor)
out.writeUInt32LE(4, 0)
out.writeUInt32LE(newHeaderSize, 4)
out.writeUInt32LE(newHeaderSize - 4, 8)
out.writeUInt32LE(newJsonLen, 12)
out.write(newJson, 16, 'utf8')
if (padding > 0) out.write(' '.repeat(padding), 16 + newJsonLen, 'utf8')

let at = 8 + newHeaderSize
for (const b of bodies) {
  b.copy(out, at)
  at += b.length
}

const tmp = asarPath + '.fbf-tmp'
fs.writeFileSync(tmp, out)
fs.renameSync(tmp, asarPath)
console.log(`hosted hook installed in ${path.basename(asarPath)} (${newBody.length} bytes)`)
