# Work report — ZCode RTL patch

> **4.1.2 (2026-12-03):** resolvers were renamed again (`Qv`/`iv`/`nh`/`oi`,
> CLI join `ot` → `it`) and the data chunk became
> `out/main/chunk-TQ7RO2B7.js`. The important find is a new *early bootstrap*:
> before `userData` exists the main process reads `$HOME/.zcode/v2/setting.json`
> for a `dataBaseDir` and applies it with `setDataBaseDir`, which wins over the
> baked fallback; it also reads the locale and Chromium hardware-acceleration
> flag there. `src/isolate.mjs` now anchors the settingService resolver on its
> `ZCODE_DESKTOP_HOME_DIR` slot, the plugin/AGENTS resolvers on their stable
> plain-`$HOME` shape plus their `i(fn,"…")` semantic name, and the joins on call
> shape with the alias captured; replacements preserve the matched names. Three
> bootstrap readers were added, so isolation is **12 anchors**. All six copies
> rebuilt from the pristine 4.1.2 bundle and verified (**18/18** shared,
> **22/22** each isolated). A live launch of `ZCode-RTL-1` (4.1.2) through the
> DevTools port proved the payload: Persian blocks computed `direction: rtl`,
> `text-align: right` and `Vazirmatn`, while `<pre>` stayed `ltr` and carried
> `data-zcode-rtl-force-ltr`. Launch it from Finder/`open`, **not** from a shell
> that has `ELECTRON_RUN_AS_NODE` set, or Electron runs as Node and exits.
>
> **Rebuild notes.** **3.18.2 (2026-11-13):** the main-process chunk moved to
> `out/main/chunk-5SVAX2QO.js`, the resolvers became named functions
> (`getDataBaseDir`, `resolveUserHomeDir`, `resolveAgentUserInstructionsHomeDir`,
> `resolveZcodeHome`, `getZCodeCliDir`, `getCuaHelperRunDir`), the userData
> fallback moved to `fn`, and the deep-link registrar became `uR`.
> `src/isolate.mjs` was updated to nine anchors (the original eight plus the
> Computer-Use run dir). All six copies rebuilt and verified (**18/18** shared,
> **22/22** each isolated).
>
> **3.19.1 (2026-11-22):** the data chunk moved again
> (`out/main/chunk-2BVCDB7Q.js`), and every resolver identifier changed
> (`Vv`, `tv`, `Qg`, `ri`, `os`, `AR`, `mo`, `dP`). `src/isolate.mjs` now finds
> the data chunk by its stable `setDataBaseDir` /
> `ZCODE_WINDOWS_APP_INSTALL_DIR` signature (`resolveDataChunk`) instead of a
> hardcoded hash, and anchors the base dir on the `ZCODE_DATA_BASE_DIR` fallback
> and the app name on the `ZCODE_DESKTOP_APPLICATION_NAME` override, which are
> more stable than the minified variables. All six copies rebuilt and verified
> (**18/18** shared, **22/22** each isolated).
>
> **4.0.0 (2026-11-23):** the first major bump. The CLI and Computer-Use helpers
> were renamed (`os` kept, `AR` → `xR`) and the home call became
> `ot(kR(),…)`, where `kR` is now the *un-minified* `import{homedir as kR}from"node:os"`.
> Anchoring on those names would break on every release, so those two edits now
> anchor on the call **shape** (`ot(<fn>(),".zcode","cli")`) as a regex;
> `planIsolation` counts and replaces through `countOccurrences` / `replaceOnce`,
> so even a regex anchor must still match exactly once. The five data-chunk
> anchors, the app-name fallback and the scheme literal all matched unchanged.
> New in 4.0.0: `.zcode/server` (remote-agent runtime: a node binary plus agent
> bundles, built from the literal `$HOME/.zcode/server` inside shell wrappers).
> It is deliberately **not** isolated — it holds downloaded runtimes and code,
> never an account, and its path is consumed as `ZCODE_SERVER_RUNTIME_ROOT`.
> All six copies rebuilt from the pristine 4.0.0 bundle and verified
> (**18/18** shared, **22/22** each isolated); each copy reports `ver=4.0.0` with
> its own bundle id and `zcode-rtl[-N]` scheme, and a live launch of
> `ZCode-RTL-1` used `…/Application Support/ZCode-RTL-1` for userData and crash
> reports. `npm test` also needed `node --test test/*.test.mjs` instead of
> `node --test test/`, which Node 24 no longer resolves as a directory.
>
> The sections below describe the original 3.17.2 work and remain accurate for
> that release.

## 1. Objective

Produce a repeatable patch that turns the installed **`ZCode.app`** (v3.17.2,
`dev.zcode.app`, Electron) into a family of Persian-friendly copies, such that:

1. every copy is generated *from* the original and the original is never modified;
2. in the **user's typing area** and the **model's answer area** the font is
   **Vazirmatn** and text reads **RTL**;
3. `ZCode-RTL` reads the original's profile, while **`ZCode-RTL-1 … -5`** each own
   an independent profile and account and can all run **simultaneously**;
4. each copy installs as its own app in `/Applications`;
5. re-running one command after a ZCode update regenerates **all** copies from the
   fresh original (idempotent);
6. the patch, its structure and everything learned are documented here.

### Result on ZCode 3.17.2

| app | bundle id | scheme | profile |
| --- | --- | --- | --- |
| `ZCode-RTL` | `dev.zcode.app.rtl` | `zcode-rtl` | the original's |
| `ZCode-RTL-1` | `dev.zcode.app.rtl.1` | `zcode-rtl-1` | `Application Support/ZCode-RTL-1` |
| `ZCode-RTL-2` | `dev.zcode.app.rtl.2` | `zcode-rtl-2` | `Application Support/ZCode-RTL-2` |
| `ZCode-RTL-3` | `dev.zcode.app.rtl.3` | `zcode-rtl-3` | `Application Support/ZCode-RTL-3` |
| `ZCode-RTL-4` | `dev.zcode.app.rtl.4` | `zcode-rtl-4` | `Application Support/ZCode-RTL-4` |
| `ZCode-RTL-5` | `dev.zcode.app.rtl.5` | `zcode-rtl-5` | `Application Support/ZCode-RTL-5` |

Verification: 18/18 checks on the shared copy, 22/22 on each isolated copy (the
extra four are the isolation assertions). All five isolated copies confirmed
running at the same time, each holding its own profile open.

## 2. Findings (the reconnaissance that shaped the design)

| fact | value |
| --- | --- |
| app kind | Electron bundle, `Contents/Resources/app.asar` |
| archive size | 373,681,403 bytes; 31,826 packed entries |
| header framing | `JSON_START = 16`; `jsonLen = 8,328,585`; `dataStart = 8,328,604` |
| source version | `CFBundleShortVersionString 3.17.2` |
| renderer documents | `out/renderer/{index,resource-manager,cua-permission-panel,plugin-sandbox}.html`, **no CSP** in any |
| profile resolvers | several independent ones, all rooted at `$HOME` — see [profile-isolation.md](profile-isolation.md) |
| userData | `appData/<cn>`, `cn = "ZCode"`; carries cookies, session and the single-instance lock |
| deep-link | scheme `zcode`, **hardcoded in code**, not read from `Info.plist` |
| font plumbing | CSS variables `--font-sans` → `--default-font-family`; `--font-mono` for code |
| entitlement set | `allow-jit`, `allow-unsigned-executable-memory`, `disable-library-validation`, `allow-dyld-environment-variables` |
| deep-link | scheme `zcode` |

### The `ElectronAsarIntegrity` puzzle (resolved)

Info.plist ships `ElectronAsarIntegrity.Resources/app.asar.hash =
c92e8a94…99995f`, but **no** framing of the archive reproduces it:

| candidate | sha256 |
| --- | --- |
| unpadded header JSON (what electron-builder / the Electron docs use) | `d3ec6aba…1a729` |
| JSON + zero padding | `7f1d234f…6770b` |
| `[0, dataStart)` | `50d73206…c315b` |
| `[4, dataStart)`, `[8, …)`, `[12, …)`, `[0, 16+jsonLen)` | none match |

Cross-checked against electron-builder's own source
(`app-builder-lib/src/asar/integrity.ts` → `hashHeader`, which hashes the JSON
string returned by `readAsarHeader`), so `sha256(unpadded JSON)` *is* the
canonical value — the shipped hash is simply stale.

**Why that is harmless:** the hash only matters when the
`EnableEmbeddedAsarIntegrityValidation` fuse is on. Reading the
`__ELECTRON_FUSES` wire out of `Electron Framework` gives
`<version 1><length 9>101100011`:

```
index 0 RunAsNode                          = 1
index 1 EnableCookieEncryption             = 0
index 2 EnableNodeOptionsEnvironmentVariable = 1
index 3 EnableNodeCliInspectArguments      = 1
index 4 EnableEmbeddedAsarIntegrityValidation = 0   ← disabled
index 5 OnlyLoadAppFromAsar                = 0
index 6 LoadBrowserProcessSpecificV8Snapshot = 0
index 7 GrantFileProtocolExtraPrivileges   = 1
index 8 WasmTrapHandlers                   = 1
```

So Electron never validates the hash. The patch still writes the *correct*
value (`sha256(unpadded header JSON)`) so the plist stays internally consistent,
and `tools/verify-asar.mjs` asserts that consistency.

**Confirmed empirically:** the built app launches and stays up (main process +
GPU + utility + **Renderer** helpers all alive). An integrity mismatch would
have terminated it instantly.

## 3. What was built

```
package.json                 manifest + scripts
bin/zcode-rtl-patch.mjs      CLI: dry-run | inspect | patch | install
src/asar.mjs                 reader + append-only writer (no deps)
src/patch-app.mjs            pure edit planner (injectHead, relaxCsp, planEdits)
src/bundle.mjs               plist, helper rename, codesign, fuse reader
runtime/rtl.js               direction engine
runtime/rtl.css              Vazirmatn + RTL styling
runtime/fonts/vazirmatn-var.woff2   111,152 bytes, wght 100..900
tools/inspect-asar.mjs       reconnaissance
tools/verify-asar.mjs        16-check verifier
tools/make-harness.mjs       self-contained browser harness
tools/make-font.py           TTF → WOFF2
test/asar.test.mjs           9 unit tests
docs/*                       this documentation set
```

### Design decisions worth recording

- **Append-only asar rewrite.** New bytes are appended to the data section and
  only the header is rewritten, so no entry offset changes and a 327 MB archive
  costs one streaming copy. Rejected alternative: `asar extract` + `asar pack`.
- **Inject into the HTML, touch no app code.** The main process's `loadFile`
  means a relative `<link>`/`<script>` before `</head>` is enough. No JS patch of
  the minified `out/main/index.js`.
- **`runtime/` mirrors `out/renderer/`.** The CSS's relative font URL resolves in
  the archive and in the local harness with no rewriting.
- **Distinct identity.** `dev.zcode.app.rtl`, `ZCode-RTL`, scheme `zcode-rtl`.
  Without the explicit scheme change the RTL copy would hijack `zcode://` links
  meant for the original.
- **`app-update.yml` removed.** electron-updater only self-updates when the file
  exists; keeping it would let the copy silently discard the patch.
- **Helper bundles renamed and their executables moved with them.** Electron
  looks helpers up as `<outer name> Helper*.app`; renaming only the outer bundle
  fails with *"Unable to find helper app"*.

### One improvement over the reference implementations

The reference engines keep code LTR only through a hardcoded CSS selector list.
Here the direction engine also *tags* any island it walks past with
`data-zcode-rtl-force-ltr`, so a code container nobody anticipated cannot inherit
RTL from a Persian ancestor.

## 4. Evidence

`npm test` — **9/9**

```
✔ reader parses a well-formed archive and walks its tree
✔ header digest is sha256 of the unpadded header JSON
✔ rewriteAsar appends without disturbing existing entries
✔ rewriteAsar refuses to replace a missing entry
✔ injectHead inserts once and is idempotent
✔ relaxCsp widens a restrictive policy and leaves a permissive one alone
✔ planEdits injects every renderer document and adds the payload
✔ planEdits is idempotent and rewrites rather than re-adds the payload
✔ align4 rounds up to the next 4-byte boundary
```

`npm run verify` — **16/16** on the installed bundle: distinct id/name/scheme,
updater removed, 4 helpers renamed with executables, plist hash matches the
archive header, 3 payload assets present, payload linked exactly once in each of
3 documents, `codesign --verify --deep --strict` clean.

`build/rtl-harness.html` (generated from the *real* payload) — **13/13**, plus
computed-style confirmation:

```
fa_dir = rtl          fa_textAlign = right       fa_direction = rtl
composer_font = Vazirmatn                        body_font = Vazirmatn
pre_direction = ltr   pre_attr = ""              fontLoaded = true
```

Runtime: full build (copy → patch → sign → install) completes in **~3.5 s** —
APFS clones the ~736 MB bundle, so the only real work is streaming the archive.
The archive grows 326,914,570 → 327,098,236 bytes (+183,666).

Determinism: two consecutive `--no-install` builds from the same pristine source
produce the identical header digest (`2b56cd64…`) and byte count, so a re-run is
a true rebuild rather than drift. (The digest includes each new entry's
`integrity` hash, so it legitimately changes when the payload changes — an earlier
build reported `737feb6a…` before `runtime/rtl.{js,css}` were improved.)

## 5. Status

Everything requested is implemented, built and verified against the live
ZCode 3.14.4 install. The original `/Applications/ZCode.app` is byte-identical
apart from nothing — it is never written to.

Open follow-ups, none blocking:

- The patch is applied to renderer **documents**; if a future ZCode release moves
  to a custom protocol handler or adds a CSP with a nonce, `relaxCsp` would need
  to grow a nonce-aware path. It currently already widens a static policy.
- No automated test drives the real app's UI; verification of the running app is
  process-level plus the payload harness. A CDP-based smoke test would close
  that gap if the app exposed a debug port.

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
