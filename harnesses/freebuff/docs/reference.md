# Freebuff Desktop — RTL + Vazirmatn Patch

Patch that adds **Persian/Arabic RTL text rendering** to the Freebuff Desktop GUI
and makes **Farsi/Arabic glyphs render with the Vazirmatn** variable font.
English/Latin keeps using the app's UI font. **The overall app layout stays LTR.**

> **Architecture change (0.0.196+).** The chat UI is no longer served from
> `Contents/Resources/orchestrator/ui`. That folder now holds only the
> sign-in/splash shell. The real UI is a Next.js web app loaded from
> `https://freebuff.com` in a **separate BrowserWindow** (the "hosted
> workspace"), created by `electron/hosted-workspace.cjs` with its own session
> partition and preload. A patch that only rewrites `ui/assets/*.css` therefore
> has **no effect on the chat UI** — it only styles the splash screen.
>
> The harness now patches both:
> 1. the local shell (splash/sign-in), as before;
> 2. `electron/hosted-workspace.cjs` **inside `app.asar`**, adding a hook that
>    injects `Contents/Resources/rtl-inject/patch.css` (via
>    `webContents.insertCSS`) and `rtl-inject/rtl.js` (via
>    `executeJavaScript`) on every hosted document's `dom-ready`.

## 🖥️ Two editions side by side

`patch/patch.sh` **never modifies the original app**. It copies it to a
separate RTL edition and patches only the copy:

| Edition | Path | Bundle id | Role |
|---|---|---|---|
| Original | `/Applications/Freebuff.app` | `com.freebuff.desktop` | stays pristine — install updates here |
| RTL | `/Applications/Freebuff-RTL.app` | `com.freebuff.desktop.rtl` | patched (Vazirmatn + `dir` logic), re-signed ad-hoc |

Both editions are installed side by side, but **run only one at a time**:
they share the same Electron profile (`~/Library/Application Support/Freebuff`,
so all settings/logins carry over) and the second launch would block on the
single-instance lock.

## ⚡ Fast rebuild after an update (one command)

```bash
bash patch/patch.sh --relaunch
```

That single command does everything: verifies the original is pristine →
deletes the old RTL copy → copies the original → renames bundle + helper apps
→ patches UI (font + `rtl.js`) → re-signs → launches the RTL edition →
verifies over HTTP (`ALL CHECKS PASSED`). Takes ~1–3 min (mostly file copy +
re-sign).

Update flow:

```bash
# 1. Update the ORIGINAL (manual install / in-app update of Freebuff.app)
# 2. Rebuild the RTL edition from it:
bash patch/patch.sh --relaunch
# 3. Use /Applications/Freebuff-RTL.app (quit the original first)
```

If the source already carries an old patch, the script still works as long as
clean `.patchbak` backups exist — it normalizes the COPY to pristine bytes
(the source itself is never touched). Without clean backups it aborts and asks
for a pristine reinstall.

Direction rule (per text block):
- **any** Persian/Arabic character → block renders **RTL** (right-aligned,
  readable right-to-left), **even if the sentence starts with English words**
  e.g. "WiGate: از نظر فنی ..."
- only Latin/English characters → block renders **LTR**
- code / terminal blocks always stay **LTR**
- **Opened files** (CodeMirror editor):
  - **documentation/text files** (Markdown, plain text, RST, AsciiDoc, LaTeX,
    …) follow the same rule → Persian lines render RTL
  - **code files ALWAYS stay LTR** — never RTL (critical requirement)
  - file type is detected from the editor's `data-language` attribute

> History: forcing RTL was temporarily replaced by `dir="auto"` (first-strong-char)
> because the forced RTL moved leading English words to the right. But the user
> confirmed that an LTR base for Persian-containing sentences is **unreadable**
> for a Persian reader, so the final rule is: **any Persian/Arabic char → RTL**.
> A stale CSS accumulation bug (7 stacked copies from a marker mismatch) also
> polluted rendering during testing — fixed by pinning the marker. The marker is
> now `FBF-RTL-PATCH-V5`, and `patch.sh` recognises any `FBF-RTL-PATCH-V*`
> prefix so an older generation is stripped instead of stacked.

- Applied version: **Freebuff Desktop 0.0.204** (`@codebuff/freebuff-desktop`, Electron + Bun orchestrator)
- Also verified on: 0.0.196 (first hosted-workspace release), 0.0.200
- Patch date: Nov 2026 (clone workflow: original + `Freebuff-RTL.app`)
- Patch generations: V2 for 0.0.86–0.0.128 (Inter fonts,
  textarea composer); V3 for 0.0.146–0.0.156 (Google Sans + DM Mono +
  Outfit fonts, contentEditable composer); V4 for 0.0.161 (questions +
  to-do list); V5 (local shell only) adds the generic text-node layer so
  selectors stop tracking class churn; **V6 (0.0.196+) — hosted workspace**:
  the chat UI moved to `https://freebuff.com` in a separate window, so the patch
  moved from `ui/*.css` to an `app.asar` hook plus an `rtl-inject/` payload.
  The local-shell CSS keeps marker `FBF-RTL-PATCH-V5`; `patch.sh` detects any
  `FBF-RTL-PATCH-V*` for dirty/normalize checks.
- Author/user decision: "فقط متن RTL، چیدمان LTR" + "فقط متن فارسی/عربی با Vazirmatn"

---

## 🚀 Re-patching after an update

After updating the **original** Freebuff, the RTL edition is stale (it is a
copy). One command from the repository root quits both editions, rebuilds from
the updated original, verifies, and launches:

```bash
./rtl-harness build freebuff --yes --relaunch
```

`--relaunch` is implemented in the CLI (not forwarded to the harness script),
so it works for every harness: it quits the source and output bundles with an
Apple Event and falls back to `pkill` if the app ignores it, then runs
`verify` and only launches when verification passes. Without the flag the
command behaves as before and prints a note when the output is still running.

Direct script use is equivalent:

```bash
bash patch/patch.sh --relaunch
```

The script deletes the old RTL copy, re-copies the original, re-detects the
new hashed asset filenames, re-applies the patch, re-signs, and verifies.
The original is never modified. Custom locations:

```bash
bash patch/patch.sh --src /path/to/Freebuff.app --dst /path/to/Freebuff-RTL.app --relaunch
```

Legacy in-place patching (modifies + re-signs the target directly) is still
available but NOT recommended: `bash patch/patch.sh --in-place [--force] [--relaunch]`.

### Self-update is disabled in the RTL copy

An electron-updater install replaces `app.asar` with the vendor build, so the
hosted hook and the local-shell patch disappear without any error — the app
still launches, it is just LTR again. The build therefore writes
`LSEnvironment → FREEBUFF_DISABLE_UPDATE_CHECK = 1` into the RTL copy's
`Info.plist`. That is the app's own switch (`electron/updater.cjs`:
`autoChecksEnabled = isPackaged && !process.env.FREEBUFF_DISABLE_UPDATE_CHECK`)
and LaunchServices passes it to Finder/Dock/`open` launches. Verify it with:

```bash
ps eww -p "$(pgrep -f 'Freebuff-RTL.app/Contents/MacOS/Freebuff' | head -1)" \
  | tr ' ' '\n' | grep FREEBUFF_DISABLE_UPDATE_CHECK   # expect =1
```

`LSEnvironment` already contains `MallocNanoZone`, so the build edits the
existing dict instead of replacing it. Update the ORIGINAL, then rebuild.

The updater **cache directory** is also renamed to `…-rtl` (the previous
single-quote-only `sed` never matched the double-quoted YAML value, so both
editions silently shared one download cache). The build now rewrites the value
with `python3`, which is why the harness lists `python3` as a requirement.

## ✅ Verifying the patch worked

**Local shell** (splash/sign-in) — the built CSS is served by the Bun
orchestrator over local HTTP (port varies). This does **not** prove the chat UI
is patched on 0.0.196+.

```bash
UI=/Applications/Freebuff-RTL.app/Contents/Resources/orchestrator/ui
PORT=$(lsof -nP -iTCP -sTCP:LISTEN | awk '/bun/{print $9}' | sed 's/.*://' | head -1)
CSS=$(basename "$(ls "$UI"/assets/index-*.css | head -1)")
curl -s "http://127.0.0.1:$PORT/assets/$CSS" | grep -c Vazirmatn   # expect >= 1
curl -s -o /dev/null -w "%{http_code} %{size_download}\n" \
  "http://127.0.0.1:$PORT/assets/vazirmatn-wght.woff2"           # expect 200 111152
curl -s -o /dev/null -w "%{http_code}\n" \
  "http://127.0.0.1:$PORT/assets/rtl.js"                          # expect 200
```

**Hosted workspace** (the real chat UI) — check the payload and the hook:

```bash
ls -l "/Applications/Freebuff-RTL.app/Contents/Resources/rtl-inject/"
grep -a -c "FBF-RTL-INJECT" "/Applications/Freebuff-RTL.app/Contents/Resources/app.asar"  # expect 1
```

Behavioural check (no DevTools port exists — the app strips
`--remote-debugging-*`): launch the RTL app, wait for the chat window, then click
into the composer and type Persian. It must align right and shape with
Vazirmatn. The sidebar thread title and tab title behave the same way.

Note: quote the CSS filename — an unquoted `assets/index-*.css` inside the URL
is **not** expanded by the shell, so `curl` asks for a literal `*` path.

---

## 📚 Knowledge / how the app is built (IMPORTANT for future patches)

### Architecture
- **Freebuff.app** is an Electron app split into parts (see
  `electron/main.cjs` header comment):
  1. **Electron shell** — `Contents/MacOS/Freebuff`, defined in `app.asar`
     (`electron/main.cjs`, `preload.cjs`, …). Creates the window and spawns…
  2. **Bun orchestrator** — `Contents/Resources/orchestrator/orchestrator.js`
     (a single ~9.4 MB Bun bundle). Spawned as a child via
     `Contents/Resources/bun/bun`. Listens on a localhost HTTP port.
  3. **Hosted workspace (0.0.196+)** — `electron/hosted-workspace.cjs` opens a
     second `BrowserWindow` that loads the real chat UI from
     `https://freebuff.com` (or `https://staging-2-auth.freebuffweb.site`), with
     its own session partition (`persist:freebuff-hosted-v1-<hash>`) and preload
     (`hosted-preload.cjs`). The local shell only shows the sign-in/splash.
- The **local shell renderer is NOT bundled into the app**: the orchestrator
  **serves** `orchestrator/ui/` from disk at request time (`Bun.file`):

```js
let rel = pathname === "/" ? "index.html" : pathname.slice(1),
    root = resolve15(uiDir), ...
let index = Bun.file(join28(root, "index.html"));
```

- → **Two patch targets:**
  1. `Contents/Resources/orchestrator/ui/` of the RTL copy (local shell), and
  2. `electron/hosted-workspace.cjs` **inside `app.asar`** (hosted hook).
     The hook injects `Contents/Resources/rtl-inject/{patch.css,rtl.js}` into
     each hosted document; no remote asset is ever modified.
  The RTL copy is re-signed ad-hoc afterward (preserving entitlements) because
  editing bundle files breaks the code signature seal — otherwise macOS reports
  "app is damaged". The original app is never touched, so its vendor signature
  and update path stay intact. `electron-updater` files inside the RTL copy keep
  their feed URL but get a separated updater cache dir (`…-rtl`); update the
  ORIGINAL, then rebuild the RTL copy.

### File locations inside the bundle
| What | Path |
|---|---|
| UI entry HTML (shell) | `Contents/Resources/orchestrator/ui/index.html` |
| Built JS (shell) | `Contents/Resources/orchestrator/ui/assets/index-*.js` (hashed) |
| Built CSS (shell) | `Contents/Resources/orchestrator/ui/assets/index-*.css` (hashed) |
| Google Sans / DM Mono / Outfit | `ui/fonts/google-sans/*.woff2`, `ui/fonts/dm-mono/*.ttf`, `ui/fonts/outfit/*.ttf` (no Arabic subset in Google Sans!) |
| Legacy Inter fonts (<=0.0.128) | `ui/assets/inter-*.woff2` (from `@fontsource-variable/inter`) |
| Our font (shell) | `ui/assets/vazirmatn-wght.woff2` |
| Hosted hook | `app.asar → electron/hosted-workspace.cjs` |
| Hosted payload | `Contents/Resources/rtl-inject/patch.css`, `rtl-inject/rtl.js` |

`ui/assets/` also contains ~313 shiki syntax-highlight language/theme files —
those are noise. Do not glob them; always match `index-*.css` / `index-*.js`.

### How the patch works (design)

`patch/patch.css` is **appended** to the built CSS (cascade: later rules win, so
appending is safe with a minified file):

1. **Fonts via `unicode-range`** — we add one `@font-face` for a
   **Vazirmatn variable** woff2 (`fonts/webfonts/Vazirmatn[wght].woff2` from the
   `vazirmatn` npm package, v33.x) whose `unicode-range` covers only
   Arabic/Persian codepoints:
   `U+0600-06FF, U+0750-077F, U+0870-089F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200F, U+202B, U+202E, U+25CC`.
   Then we redefine `--font-sans` to `"Google Sans", "Inter Variable", Inter,
   Vazirmatn, …` (Google Sans first — it is the 0.0.146+ live font; Inter is a
   harmless legacy fallback) and `--font-mono` to `"DM Mono", …, Vazirmatn`.
   → Latin resolves to Google Sans/DM Mono, Arabic **falls through** to
   Vazirmatn. **Font-alias trick (V3):** extra `@font-face` blocks NAMED
   `"Google Sans"`, `"DM Mono"` and `"Freebuff Outfit"` with the same Arabic
   `unicode-range` pointing at the Vazirmatn file — the bundle hard-codes
   `font-family:Google Sans` in 50+ rules that ignore `--font-sans`, and
   Google Sans ships NO Arabic subset, so without the alias Persian would
   fall back to the system font. The alias makes every such rule render
   Persian with Vazirmatn automatically.
2. **Per-block direction (`dir` from a Persian/Arabic regex)** — a small script
   **`rtl.js`** (injected into `index.html`, served from `ui/assets/`) runs a
   `MutationObserver` and sets `dir="rtl"` on any leaf text block whose text
   contains ANY Persian/Arabic character, and `dir="ltr"` on pure-English
   blocks. Covered blocks: `.prose p, li, h1–h6, blockquote, td, th`,
   `.bubble` + `.user-message-text` (user messages), `.tool-row-details`
   (tool output), `.composer textarea` + `.composer [data-composer-input]` /
   `.composer-input` (input — the composer migrated from `<textarea>` to a
   contentEditable div in 0.0.146+; the `input` event hook covers both).
   Multiple-choice questions (`.question-text`, `.question-option-label` /
   `-desc`, `.question-plan`, `.question-free` input) and the agent to-do
   list (`.todo-dock-text`) follow the same rule (V4). Only leaf text spans
   get `dir` — flex-row containers (`.question-option`, `.todo-dock-item`)
   stay LTR so checkboxes keep their position (text RTL, layout LTR).
   **V5 generic layer:** 0.0.169 ships **1318 distinct classNames** and adds
   new text surfaces every release, so `SEL` alone can never keep up.
   `scanGeneric()` walks *text nodes* and flags the element that directly
   owns Persian text — anywhere — with `dir="rtl" data-fbf-rtl="1"`. One
   CSS rule (`[data-fbf-rtl="1"]`) then covers every present and future
   Persian surface. JS enforces the exclusions, not CSS:
   `NEVER_SEL` (code, terminal, CodeMirror, diffs, svg, `sr-only`,
   `aria-hidden`) and `LAYOUT_SEL` (buttons/tabs/menu items/`label`/… so
   flex row order never flips).
   The regex is ZWNJ-aware (`U+200C–200F, U+202A–202E` included — critical
   for Persian "می‌کنم"). Streaming text (`textContent` swaps) and
   newly-added messages are handled by the observer + a periodic re-scan.
   Code blocks are excluded (`.md-code`, `.md-pre`, `.md-inline`, `pre`,
   `code`) and forced `direction: ltr; text-align: left` in CSS.
3. **Opened files (CodeMirror)** — Freebuff displays files in a CodeMirror 6
   editor (`cm-editor`). rtl.js also manages every `.cm-line`:
   - The editor's `data-language` (set by CodeMirror on `.cm-content`) decides
     the file type via the `DOCS_LANG` whitelist
     (`markdown|mdx|rst|asciidoc|textile|org|latex|tex|typst|text|plain|log|…`).
   - **Documentation/text files**: Persian lines get `dir="rtl"` (matching the
     prose rule); English lines `dir="ltr"`.
   - **Code files**: every line is forced `dir="ltr"` — code must never be RTL.
   - Vazirmatn is added to the editor font stack (`.cm-editor` family) so
     Persian glyphs render with Vazirmatn in ALL files (code + docs); direction
     is only RTL for docs files.
4. **index.html** — only gets one injected `<script src="./assets/rtl.js"
   defer></script>` tag (placed just before the app module script). `lang="en"`
   stays. The only `dir="ltr"` in the JS bundle is the **xterm terminal**, which
   we leave alone — terminals must stay LTR.

### Testing the direction rules

`patch/rtl.test.cjs` mounts the real `rtl.js` in a DOM (jsdom) and asserts the
resulting `dir` per surface — chat prose, questions, to-do list, code blocks,
the terminal, diffs, both CodeMirror cases, composer inputs, and the generic
layer:

```bash
node patch/rtl.test.cjs    # expect: 26/26 passed; exit 0
```

Expectation values use `''` to mean **the `dir` attribute must be absent**, so
"never flip" is asserted as strictly as "must flip". Run it after touching
`rtl.js` — a single misplaced `dir` on a flex row silently moves a checkbox to
the wrong side, and an over-broad generic rule silently RTL-flips a code block.
Both are invisible to `grep`/HTTP checks, which only prove the patch landed.

### Re-applying after a patch.css/rtl.js change
`patch/patch.sh` rebuilds the RTL copy fresh from the original every run, so
after editing `patch.css` or `rtl.js` just re-run it (no `--force` needed in
clone mode; `--force` only affects legacy `--in-place`):

```bash
bash patch/patch.sh --relaunch
```

### Pitfalls / rules for future patches
- Hashed filenames (`index-Bc1bh1ka.css`) change every release — locate them with
  a glob, never hard-code.
- **Renamed bundles MUST rename the Electron helpers too.** Electron resolves
  helpers strictly as
  `Frameworks/<CFBundleName> Helper*.app/Contents/MacOS/<CFBundleName> Helper*`
  (`ElectronMainDelegate::OverrideChildProcessPath` — verified against Electron
  v33 source). Rename the helper dirs AND the binaries inside AND
  `CFBundleExecutable` (+ display name / identifier for hygiene), otherwise the
  copy crashes on launch with `FATAL: Unable to find helper app`. Proven by
  elimination: dir-only rename still crashed; only after the binary rename did
  it launch. `patch.sh` does all of this + a sanity check for the exact
  executable path.
- **Use `dir="rtl"` for any block containing Persian/Arabic (regex match on the
  text), NOT `dir="auto"`.** `dir="auto"` (first-strong-char) leaves English-leading
  sentences LTR, which is unreadable for Persian readers. `dir="rtl"` makes the
  whole block right-to-left even when it starts with English words.
- **Opened files: code must NEVER be RTL.** The editor's `.cm-line` direction is
  gated behind the `DOCS_LANG` whitelist (the `data-language` attribute CodeMirror
  sets on `.cm-content`). If a docs file type isn't picked up, add its language
  name to `DOCS_LANG` in `rtl.js`. Do NOT extend RTL to unknown/empty languages —
  an unclassified file should default to LTR to protect code.
- Do NOT forget the `[dir="rtl"] { text-align: right }` CSS rule — `dir` alone
  doesn't right-align if an ancestor sets `text-align:left`.
- **Never put `dir` on a flex/grid row.** `dir` reorders flex children, so
  setting it on `.question-option` / `.todo-dock-item` moves the checkbox to
  the wrong side. Always flag the leaf that *owns the text*
  (`LAYOUT_SEL` in `rtl.js` blocks this); the generic layer exists for
  exactly this reason.
- The `FBF-RTL-PATCH-V5` marker in `patch.css` MUST match `CSS_MARKER` in
  `patch.sh` exactly (ASCII). A past em-dash/ASCII mismatch silently broke
  `--force` and stacked 7 copies of the CSS patch. Dirty/normalize detection
  uses the `FBF-RTL-PATCH-V` prefix so older V2 patches are still recognized.
- The app **must be restarted** (or the renderer reloaded) to pick up new
  assets: quit the RTL edition with Cmd+Q, re-run the script, then
  `open /Applications/Freebuff-RTL.app`.
- The RTL copy is re-signed ad-hoc (entitlements preserved) and its quarantine
  is cleared — never skip the re-sign step, or macOS reports "app is damaged"
  (editing bundle files breaks the sealed-resource check). The ORIGINAL must
  never be patched in place; always rebuild the copy. Notes from debugging:
  - Extract entitlements with `codesign -d --xml --entitlements <file>` — plain
    `-` output and non-`--xml` file output are human-readable display format,
    NOT a valid plist (the old `path:` form is deprecated and fails).
  - `spctl --assess` says "rejected" for ad-hoc signatures — harmless as long
    as quarantine is cleared (assessment is only enforced on quarantined files).
- If the orchestrator serving changes (e.g. UI becomes embedded in a single JS),
  the patch location moves — search `main.cjs` for `uiDir` / `index.html`.
- If the Vazirmatn npm payload changes, the woff2 is at
  `fonts/webfonts/Vazirmatn[wght].woff2` (jsdelivr npm path). Only `unicode-range`
  + font-family lines are order-sensitive: Vazirmatn must come **after** Inter in
  the stack.
- Do **NOT** patch the original in place and do NOT re-sign / xattr the
  original — only the RTL copy's UI dir is edited and only the copy is
  re-signed; the original's `app.asar`, `MacOS/` and vendor signature stay
  untouched.

## 🔄 Reverting
The pristine CSS/HTML are saved next to the patched files inside the RTL copy
(`.patchbak`). To drop the RTL edition entirely, just delete it — the original
was never modified:

```bash
rm -rf /Applications/Freebuff-RTL.app
```

(Or rebuild it after an original update: `bash patch/patch.sh --relaunch`.)

## 📁 Files in this repo
| Path | Purpose |
|---|---|
| `patch/patch.sh` | Builds `/Applications/Freebuff-RTL.app` from the pristine original (`--relaunch` launches + verifies); `--in-place` is legacy |
| `patch/patch.css` | The CSS injected into the local shell's bundled stylesheet (splash/sign-in) |
| `patch/hosted.patch.css` | The CSS injected into the **hosted** window; the font is substituted with a `data:` URL at build time |
| `patch/rtl.js` | Per-block `dir` script (any Persian/Arabic → rtl) for chat + editor; code files forced LTR. Loaded by both windows |
| `patch/patch-hosted.mjs` | Rewrites `app.asar` and installs the hook in `electron/hosted-workspace.cjs` (in-process, no npx/network) |
| `patch/rtl.test.cjs` | jsdom regression tests for the direction rules (`node patch/rtl.test.cjs`) |
| `patch/assets/vazirmatn-wght.woff2` | The Vazirmatn variable font (111 KB) |
| `README.md` | This knowledge file |

## 🧩 The hosted-workspace hook (0.0.196+)

`patch/patch-hosted.mjs` opens `Contents/Resources/app.asar`, replaces the body of
`electron/hosted-workspace.cjs` with the same file plus a hook, and rewrites the
container. Facts that cost time to discover:

- **The asar data section must start on a 4-byte boundary.** The header JSON is
  padded with spaces and `headerSize` covers the padding
  (`headerSize = 8 + jsonLen` rounded up to a multiple of 4). A miss-aligned
  rebuild does not fail loudly: Electron still boots the local shell, but the
  hosted window never opens and no error is printed.
- `ElectronAsarIntegrity` in `Info.plist` and the `EnableEmbeddedAsarIntegrityValidation`
  fuse are both inert here (fuse disabled), so a rebuilt `app.asar` loads after
  an ad-hoc re-sign. `OnlyLoadAppFromAsar` is enabled, so there is no `app/`
  directory fallback to exploit.
- The hook reads `process.resourcesPath/rtl-inject/{patch.css,rtl.js}` and fires
  on `dom-ready` (once per document). `did-navigate-in-page` is deliberately not
  used: SPA route changes keep the document, the injected `rtl.js` observer keeps
  working, and re-running `insertCSS` would stack duplicate sheets.
- **The hosted font family is `"Desktop Google Sans"`**, not `"Google Sans"` and
  not `"Inter"`. It ships no Arabic subset, so Persian falls back to `Times`
  unless Vazirmatn is forced.
- Because the hosted page is an `https` origin, a `file://` font URL is blocked;
  the build embeds the woff2 as `data:font/woff2;base64,…`.
- **The `@font-face` alias trick alone is not enough on the hosted page.** Its
  stylesheet chunks load *after* `insertCSS`, so the app's own
  `"Desktop Google Sans"` faces win the cascade and the alias never activates
  (`document.fonts` shows the alias faces as `unloaded` forever). The CSS
  therefore forces `font-family: Vazirmatn, … !important` on `[data-fbf-rtl="1"]`
  and `[dir="rtl"]` blocks. Verified with `document.fonts.check` and canvas width
  comparison (Vazirmatn ≠ system sans ≠ mono).
- Hosted UI text surfaces seen in 0.0.196 and still present in 0.0.200/0.0.204:
  `.thread-body`, `.composer-input`, `.sidebar-thread-title`, `.user-message-text`.
  0.0.204 renamed the UI font stack to `"Google Sans Flex", "Desktop Google Sans"`;
  the forced Vazirmatn stack still wins on RTL blocks.
  (`contentEditable`, `[data-composer-input]`, `role="textbox"`),
  `.sidebar-thread-title`, `.tab-title`, `.sidebar-project-name`. The generic
  text-node layer in `rtl.js` covers the rest.
- Verification without DevTools: the app has **no** remote-debugging port (the
  `debug-switches.cjs` guard strips the flag), so DOM checks are done by
  temporarily injecting a probe through the same hook and writing results to
  `/tmp`. Do not ship probes.

## Extras
- Font download source:
  `https://cdn.jsdelivr.net/npm/vazirmatn@33.0.3/fonts/webfonts/Vazirmatn%5Bwght%5D.woff2`
- `app.asar` can be inspected with `npx @electron/asar list|extract`.
---

توسعه‌دهنده: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
