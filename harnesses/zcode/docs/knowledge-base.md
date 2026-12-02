# Knowledge base

Reference notes gathered while building this patch. Facts, not narrative.

## asar on-disk format

Little-endian `u32` unless noted.

```
[0]    4                       outer "size pickle" payload size (always 4)
[4]    4 + payloadSize         header pickle length
[8]    4 + padded(jsonLen)     header pickle payload size
[12]   jsonLen                 byte length of the header JSON
[16]   jsonLen bytes           the header JSON, zero-padded to a 4-byte boundary
       dataStart = 16 + align4(jsonLen)
       file data; each entry's `offset` is a STRING relative to dataStart
```

- `dataStart = 16 + jsonLen + align4(jsonLen)`.
- `payloadSize = 4 + jsonLen + align4(jsonLen)`, `headerBufLen = 4 + payloadSize`.
- Note the JSON starts at **offset 16**, not 12. (An easy off-by-four: offsets 0–15
  are four size words, the second of which is the pickle buffer length.)
- For ZCode 3.17.2: `jsonLen = 8,328,585`, `dataStart = 8,328,604`.
- For ZCode 3.18.2: `jsonLen = 8,358,502`, `dataStart = 8,358,520`.
- For ZCode 3.19.1: `jsonLen = 8,359,047`, `dataStart = 8,359,064`.
- For ZCode 4.0.0: `jsonLen = 8,359,053`, `dataStart = 8,359,072`, 31,940 packed
  entries (6 unpacked), bundle 384,208,104 bytes.
- For ZCode 4.1.2: `jsonLen = 8,358,828`, `dataStart = 8,358,844`, 31,933 packed
  entries (6 unpacked), bundle 387,827,873 bytes. Header digest `1b810bb5…`,
  the shipped plist hash `c3ab9850…` (stale, as always, and irrelevant while the
  integrity fuse is off).

Entry fields: `{ size, offset: "string", integrity?, unpacked?, executable?,
link? }`. Directory nodes are `{ files: { … } }`. `@electron/asar` writes
`integrity = { algorithm: 'SHA256', hash, blockSize: 4194304, blocks: [...] }`
with one block hash per 4 MiB, and — importantly — a single `sha256('')` block for
a zero-byte file.

### Cheaper to append than to repack

Because every `offset` is relative to `dataStart`, appending new payload bytes and
only rewriting the header leaves every existing entry valid. Growing the header
shifts the data section in absolute terms, but that is a single streaming copy,
not a re-pack of 27,060 entries.

## Electron fuses

The fuse wire lives in the Electron binary inside the app bundle:

```
Contents/Frameworks/Electron Framework.framework/**/Electron Framework
```

Format: the 32-byte sentinel `dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX`, then a version
byte, a length byte, then `length` state bytes — `0x30` (`'0'`) disabled, `0x31`
(`'1'`) enabled, `0x72` removed, `0x90` inherit.

`FuseV1Options` order (index → name):

```
0 RunAsNode
1 EnableCookieEncryption
2 EnableNodeOptionsEnvironmentVariable
3 EnableNodeCliInspectArguments
4 EnableEmbeddedAsarIntegrityValidation
5 OnlyLoadAppFromAsar
6 LoadBrowserProcessSpecificV8Snapshot
7 GrantFileProtocolExtraPrivileges
8 WasmTrapHandlers
```

Reading it needs no dependency — scan the binary for the sentinel and read the
three fields. `src/bundle.mjs#readFuseWire` does exactly that;
`@electron/fuses#getCurrentFuseWire` does the same thing as a package.

**ZCode 3.17.2, 3.18.2 and 3.19.1:** version `1`, length `9`, states
`101100011` → `EnableEmbeddedAsarIntegrityValidation` is **0 (disabled)**,
`OnlyLoadAppFromAsar` is `0`, `RunAsNode` is `1`.

**ZCode 4.0.0 and 4.1.2:** identical — version `1`, length `9`, states
`101100011`.

## ElectronAsarIntegrity

`Info.plist → ElectronAsarIntegrity → "Resources/app.asar" → { algorithm, hash }`
with `algorithm = "SHA256"` and

```
hash = sha256(unpadded header JSON)
```

i.e. the exact JSON bytes on disk at `[16, 16 + jsonLen)`. This is what
electron-builder's `hashHeader` produces (`createHash('sha256').update(header)`
where `header` is the string returned by `readAsarHeader`, itself the JSON string
from the header pickle), and what the Electron docs mean by "`getRawHeader`'s
result can then be hashed".

It is only **enforced** when the `EnableEmbeddedAsarIntegrityValidation` fuse ison; a mismatch then terminates the app at startup.

On ZCode the fuse is off, so it does not matter that the shipped value
(`c92e8a94…`) is stale and does not match the current header (`d3ec6aba…`) — the
app runs fine. The patch still writes the correct recomputed digest so the plist
stays self-consistent, and the verifier asserts that it matches.

## Electron helper lookup

Electron starts its helper processes by looking for **`<outer bundle name>
Helper*.app`** in `Contents/Frameworks/`, where the name comes from the *outer*
bundle. Renaming only the outer bundle breaks the lookup and the app dies with
*"Unable to find helper app"*.

So a rename must move, together:

1. the `.app` directory → `<New> Helper<suffix>.app`
2. `Contents/MacOS/<Old> Helper<suffix>` → the new executable name
3. the helper's `CFBundleExecutable` (and ideally `CFBundleName` /
   `CFBundleDisplayName` / `CFBundleIdentifier`)

Move the directory *first*, then the executable inside it, or you strand the
helper's `Info.plist` in an empty target tree.

`CFBundleExecutable` of the *outer* bundle must not change: `Contents/MacOS/ZCode`
is the Electron entry point.

## electron-updater activation

`electron-updater` only activates when `Contents/Resources/app-update.yml` exists.
Deleting it disables auto-update without patching any code — the correct way to
stop the RTL copy from re-downloading and replacing itself (which would discard
the patch).

## Ad-hoc signing

macOS refuses to run a bundle whose signature no longer matches its contents.
After any edit, re-sign:

```bash
codesign --force --deep --sign - --entitlements <orig-entitlements> \
         --options runtime My.app
codesign --verify --deep --strict My.app
xattr -cr My.app
```

Entitlements must be *preserved*, not invented: Electron needs
`com.apple.security.cs.allow-jit` and
`com.apple.security.cs.disable-library-validation` to start. Read the original's
with `codesign -d --entitlements - --xml <app>`.

## Profile resolution (ZCode 3.19.1)

Every path the app uses for *state* is derived from `$HOME` at module load. There is
no single config root; there are several independent resolvers, and redirecting one
does not redirect the others.

```
getDataBaseDir()  →  runtime slot || ZCODE_DATA_BASE_DIR || $HOME        (base dir)
getZCodeDataRootDir()  →  getDataBaseDir() + "/.zcode"
getAppConfigDir()      →  ... + "/v2"                                    (.zcode/v2)
os() / getZCodeCliDir()→  homedir() + "/.zcode/cli"                      (.zcode/cli)
AR() / getCuaHelperRunDir() → homedir() + "/.zcode/computer-use/run"
Vv() / resolveUserHomeDir (settingService) → ZCODE_DESKTOP_HOME_DIR || $HOME
tv() / resolveAgentUserInstructionsHomeDir() → $HOME                    (user AGENTS.md)
Qg() / resolveUserHomeDir (plugin manifests) → $HOME
ri() / resolveZcodeHome() → ZCODE_HOME || $HOME/.zcode                  (Computer-Use root)
mo    →  ZCODE_DESKTOP_APPLICATION_NAME || "ZCode"                       (userData folder name)
```

`getDataBaseDir()` has a runtime slot settable via `setDataBaseDir`, but it is
`null` in the shipped build. In 3.19.1 the minified identifiers are `Vv`, `tv`,
`Qg`, `ri`, `os`, `AR` and `mo`; the base-dir fallback is `Ll` (the
`ZCODE_DATA_BASE_DIR` slot), not the `$HOME` variable. The semantic names in the
`i(fn,"…")` calls are stable and are the better way to find them next release.

### 4.1.2 renames and the early bootstrap

4.1.2 renames every resolver again — settingService `Qv`, AGENTS `iv`, plugin
manifests `nh`, Computer-Use `oi`, CLI `fs`, CUA run `xk`, data chunk
`out/main/chunk-TQ7RO2B7.js` — and the `index.js` joins were renamed too: the
CLI dir is now `it(Rk(),".zcode","cli")` (`ot(…` in 4.0.0). The isolation patch
therefore anchors on slots and call shapes, and preserves the matched names.

The new and dangerous part is the *early bootstrap*. Before `userData` is known
the main process reads `$HOME/.zcode/v2/setting.json` three times:

```
HN() / resolveBootstrapSettingsFile()
      → dataBaseDir field → setDataBaseDir()   (wins over the baked fallback)
jN() / resolveChromiumHardwareAccelerationSettingsFile()
      → desktopChromiumHardwareAccelerationEnabled
L$() / resolveBootstrapHomeDir() → D$()
      → application locale bootstrap
```

Only the first writes state, but all three read the original account's settings.
An isolated copy must point them at its own root; `src/isolate.mjs` rewrites the
three home expressions (12 anchors total on 4.1.2, up from 9).

### The environment overrides work

Four are honoured, and setting all four fully isolates a copy — verified by launching
with them and watching it create a private `.zcode/v2` and `session/` while leaving
`~/.zcode` and `Application Support/ZCode` untouched:

```
ZCODE_DATA_BASE_DIR
ZCODE_DESKTOP_USER_DATA_DIR
ZCODE_HOME
ZCODE_DESKTOP_APPLICATION_NAME
```

They are not usable for a double-clicked app, though: `LSEnvironment` is cached by
LaunchServices, and a wrapper executable breaks the signature seal Electron's helper
lookup depends on. So the copies bake a literal path instead and check
`ZCODE_ISOLATED_ROOT` first. See [profile-isolation.md](profile-isolation.md).

### The userData folder is the account

`app.setPath("userData", us)` where `us` defaults to `appData/<cn>`. Cookies,
`Local Storage`, `Session Storage` and the `requestSingleInstanceLock` all live
there. Two copies with the same `fn` are the same account and cannot run at once —
the second launch just focuses the first. Changing `fn` is therefore both the
account lever and the concurrency lever.

`sessionData` is separately settable and defaults to `<userData>/session`.

### The deep-link scheme is hardcoded

`dP()` does `let r="zcode"` and passes it to `setAsDefaultProtocolClient`. It does
**not** read `CFBundleURLTypes`, so changing the plist alone leaves every copy
registering `zcode://`. Both have to be changed.

### Dead declarations

`out/main/chunk-2BVCDB7Q.js` declares `tJe = join(Qg(), ".zcode", "v2")`,
`bx = join(Qg(), ".zcode", "cli")` and `nJe = join(bx, "config.json")` at module
scope, but each is referenced only by the next declaration (or not at all). They
are tree-shaking leftovers; the live resolvers are `getAppConfigDir()` and
`getZCodeCliDir()`. Patching `Qg()` is harmless but has no effect on plugin
manifests — those resolve relative to the patched data/CLI roots.

## This app (ZCode 4.1.2)

- version `4.1.2`, build `4.1.2.11125`, bundle id `dev.zcode.app`, scheme `zcode`
- `app.asar` 387,827,873 B, header JSON 8,358,828 B, 31,939 entries
  (31,933 packed + 6 unpacked)
- data chunk `out/main/chunk-TQ7RO2B7.js`; main entry `out/main/index.js`
- renderer documents unchanged: `cua-permission-panel.html`, `index.html`,
  `plugin-sandbox.html`, `resource-manager.html` (4)
- fuse wire `101100011`; no CSP meta in any renderer document
- isolation: 12 anchors, including the three early-bootstrap readers

## This app (ZCode 3.19.1)

- bundle id `dev.zcode.app`, name `ZCode`, executable `ZCode`, scheme `zcode`
- `LSEnvironment` already present in `Info.plist` (`MallocNanoZone = 0`)
- `app.asar` 384,197,555 B, header JSON 8,359,047 B, 31,940 packed entries,
  6 unpacked
- renderer documents: `cua-permission-panel.html`, `index.html`,
  `plugin-sandbox.html`, `resource-manager.html` (4, not 3)
- fuse wire `101100011` → `EnableEmbeddedAsarIntegrityValidation` **disabled**
- entitlements: `allow-dyld-environment-variables`, `allow-jit`,
  `allow-unsigned-executable-memory`, `disable-library-validation`,
  `device.audio-input`
- `Contents/Resources`: `app.asar`, `app.asar.unpacked/` (`node_modules` only),
  `app-update.yml`, `config/`, `cua-helper/`, `glm/`, `tools/`, `licenses/`,
  `macos-window-bounds`, localizations, icons
- `app.asar.unpacked` holds unpacked entries; the reader resolves those from
  `<asar>.unpacked/<path>`
- **no** `Content-Security-Policy` meta in any renderer document
- the main process loads them with `loadFile`, so Electron serves them over
  `file://` straight out of the archive and relative `<link>`/`<script>` work
- font plumbing: `--font-sans` (= `ui-sans-serif, system-ui, …`),
  `--font-mono`, `--default-font-family: var(--font-sans)`,
  `--ui-font-size: 14px`; the only built-in `@font-face` rules are KaTeX's

## Vazirmatn

The bundled `runtime/fonts/vazirmatn-var.woff2` (111,152 bytes) is the variable
font, `wght 100..900`.

```
sha256 4e3fa217d38fdafc1fea4414ceb58ca5e662cf0ab5fa735a8c8c20e8b42cad92
```

Regenerate from a system variable TTF (`~/Library/Fonts/Vazirmatn[wght].ttf`)
with `tools/make-font.py` (needs `fontTools`) via
`node bin/zcode-rtl-patch.mjs --rebuild-font`.

## Command cheat sheet

```bash
# what is in the archive?
node tools/inspect-asar.mjs /Applications/ZCode.app/Contents/Resources/app.asar --html
node tools/inspect-asar.mjs --list --grep 'renderer/.*\.css'
node tools/inspect-asar.mjs --dump out/renderer/index.html | head
node tools/inspect-asar.mjs --tree out/renderer

# what would the patch change?
node bin/zcode-rtl-patch.mjs --dry-run
node bin/rebuild-all.mjs --dry-run        # every copy

# what is true about the result?
node tools/verify-asar.mjs

# is the payload behaving?
node tools/make-harness.mjs && open build/rtl-harness.html
```

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
