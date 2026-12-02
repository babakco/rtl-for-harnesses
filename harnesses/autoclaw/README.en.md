# AutoClaw-RTL — Persian (RTL) patch for AutoClaw

Builds **`/Applications/AutoClaw-RTL.app`** from the installed
`/Applications/AutoClaw2.app` and applies:

1. **Per-paragraph RTL direction.** A paragraph renders right-to-left when it
   contains **at least one Persian/Arabic character anywhere inside it** — even
   when the paragraph starts with English words, digits or punctuation
   (`API docs: این روش کار می‌کند` → RTL).
2. **Vazirmatn** as the display font in the composer and in the answers.
3. Code, the source viewer, math and terminals stay **LTR** and keep their
   monospace face.

## Where the rules apply

| Surface | Element | Handled by |
|---|---|---|
| The box you type into | `textarea.input-textarea` | `autoclaw-rtl.js` (input/paste listeners) |
| The answers / message stream | `.markdown-body`, `.msg-block-text` | block sweep + `MutationObserver` |
| Opened files (`.md` and other non-code files) | `.artifact-preview-pane__document` → same markdown renderer | block sweep |

Markdown files are rendered by the app through the same markdown component as
the answers (`Nm` → `div.markdown-body.msg-block-text`), so one engine covers
both. Files the app classifies as *source* are shown in the Shiki source viewer
(`[data-source-code-view]`), which is deliberately pinned to LTR.

## Install

```bash
./patch-autoclaw-rtl.sh              # build + install to /Applications
./patch-autoclaw-rtl.sh --no-install # build into ./build only
./patch-autoclaw-rtl.sh --check      # is the installed copy still patched?
./patch-autoclaw-rtl.sh --uninstall  # remove the RTL copy
```

Launch with `open -a "AutoClaw-RTL"`.

The script always rebuilds from the pristine original, so it is idempotent and
safe to re-run after every update of AutoClaw.

## What the script does

1. `ditto` the whole bundle (~760 MB) into `build/stage`.
2. Copy `payload/autoclaw-rtl.{js,css}` and the Vazirmatn WOFF2 into
   `Contents/Resources/app/dist/renderer/assets/`.
3. Append the stylesheet `<link>` and the deferred `<script>` to
   `dist/renderer/zwork.html`, after the app's own stylesheets so the cascade
   is won without `!important` everywhere.
4. Rewrite `Info.plist`: bundle id `com.zhipuai.autoclaw.rtl`, display name
   `AutoClaw-RTL`. The `zwork://` URL scheme is **kept** — it carries the OAuth
   return callback.
5. Rename the Electron helper bundles (`AutoClaw Helper*` →
   `AutoClaw-RTL Helper*`) together with their executables and plist entries;
   Electron looks the helpers up by the outer bundle name.
6. Re-sign ad-hoc with the original's JIT entitlements and strip quarantine.

## Behaviour notes

* **Shared profile.** The app derives its profile directory from a hard-coded
  product name, not from the bundle, so the RTL copy uses the same
  `~/Library/Application Support/AutoClaw-oversea-official` directory. You stay
  logged in, and the original and the RTL copy cannot run at the same time
  (Electron single-instance lock).
* **Updates.** AutoClaw updates itself. If it does, the RTL copy is replaced by
  the official build and the patch is gone — run
  `./patch-autoclaw-rtl.sh --check` and re-run the patch.
* **Scope.** Only the composer, the answer stream and the file preview are
  swept. The rest of the chrome (sidebar, settings, buttons) keeps its original
  LTR layout, which is what the patch was asked to change and nothing else.

## Layout

```
autoclaw-rtl/
├── patch-autoclaw-rtl.sh        # the patch (build + install)
├── payload/
│   ├── autoclaw-rtl.js          # direction engine
│   ├── autoclaw-rtl.css         # Vazirmatn + alignment + LTR islands
│   └── fonts/vazirmatn-var.woff2
└── README.md
```

## Updating the patch

The script is the single source of truth: it always rebuilds from the pristine
`/Applications/AutoClaw2.app`, so there is no drift to clean up. The workflow is
the same for every kind of update.

```bash
cd harnesses/autoclaw

# 1. is the installed copy still patched, and on which app version?
./patch-autoclaw-rtl.sh --check

# 2. rebuild + reinstall (kills the running RTL copy first)
./patch-autoclaw-rtl.sh

# 3. smoke-test it
open -a "AutoClaw-RTL"
```

### When AutoClaw updates itself

AutoClaw's own updater replaces the bundle with the official build, which drops
the payload. `--check` reports the mismatch (installed version ≠ original
version, or missing assets). Just re-run `./patch-autoclaw-rtl.sh`.

### When the app's markup changes

If a future version renames the composer or the markdown container, the engine
stops matching. Re-derive the selectors from the running app rather than
guessing:

```bash
# launch with a debugging port (see Troubleshooting for the env var)
open -n -a "/Applications/AutoClaw2.app" --args --remote-debugging-port=9333
curl -s http://127.0.0.1:9333/json/list | head -c 400
```

Then evaluate in the page (DevTools console or any CDP client):

```js
// composer
[...document.querySelectorAll('textarea')].map(t => ({ cls: t.className, ph: t.placeholder }));
// answer surface
[...document.querySelectorAll('.markdown-body')].map(e => e.className);
// file preview (open a .md file in the workspace first)
[...document.querySelectorAll('[class*=artifact-preview-pane]')].map(e => e.className);
```

Update `CONTENT_ROOT_SELECTOR` / `CONTROL_SELECTOR` in
`payload/autoclaw-rtl.js` and the font rules in `payload/autoclaw-rtl.css`, then
re-run the patch.

### Changing the app name

`DST_NAME` at the top of `patch-autoclaw-rtl.sh` is the only place the name
lives. Everything else — the `.app` folder, `CFBundleName`,
`CFBundleDisplayName`, the helper bundles and their executables — is derived
from it.

```bash
DST_NAME="AutoClaw-RTL"   # current value
```

After changing it, delete the previous copy so you do not end up with three
apps:

```bash
./patch-autoclaw-rtl.sh --uninstall   # removes the current DST_APP
# ... edit DST_NAME ...
./patch-autoclaw-rtl.sh
```

### Changing the font

Replace `payload/fonts/vazirmatn-var.woff2` with another variable WOFF2 and keep
the `@font-face` family name in `payload/autoclaw-rtl.css` in sync. The system
copy the payload was generated from is
`~/Library/Fonts/Vazirmatn[wght].ttf`.

### Changing what gets swept

`CONTENT_ROOT_SELECTOR` in `payload/autoclaw-rtl.js` is the whole scope. Adding
a selector there widens the patch; removing one narrows it. Keep code surfaces
(`pre`, `code`, `[data-source-code-view]`) in `FORCE_LTR_SELECTOR` — reordering
code is never correct.

## Debugging in the running app

Two things worth knowing before you start:

* A shell with `ELECTRON_RUN_AS_NODE=1` exported makes every Electron app exit
  silently with code 0 and no window. Launch with `env -u ELECTRON_RUN_AS_NODE`.
* The app accepts `--remote-debugging-port=<port>` only when it is passed
  through `open --args`; the binary itself rejects unknown options with
  `bad option`.

```bash
env -u ELECTRON_RUN_AS_NODE open -n -a "/Applications/AutoClaw-RTL.app" \
  --args --remote-debugging-port=9334
curl -s http://127.0.0.1:9334/json/list
```

Useful checks in the page console:

```js
window.__AUTOCLAW_RTL_INSTALLED__                    // engine booted?
document.documentElement.getAttribute('data-autoclaw-rtl')
[...document.fonts].filter(f => f.family.includes('Vazirmatn'))  // font loaded?
document.querySelector('.markdown-body p')?.getAttribute('dir')  // a real answer
```

To test the rules without waiting for a Persian answer, inject a fixture:

```js
const host = document.createElement('div');
host.className = 'markdown-body msg-block-text';
host.innerHTML = '<p id="t1">API docs: این روش کار می‌کند</p>' +
                 '<p id="t2">Plain English.</p>' +
                 '<pre><code id="t3">x=1</code></pre>';
document.body.appendChild(host);
// t1 → dir=rtl, t2 → no dir, t3 → direction:ltr
```

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| App quits instantly, exit code 0, no window | `ELECTRON_RUN_AS_NODE=1` in the shell | `env -u ELECTRON_RUN_AS_NODE open -a …` |
| `bad option: --remote-debugging-port` | passed to the binary directly | use `open --args` |
| `Unable to find helper app` | helper bundles not renamed with the outer bundle | re-run the script; it renames all four |
| App is killed on launch after signing | ad-hoc signature lost the JIT entitlements | re-run the script; it copies them from the original |
| RTL copy and original fight over the window | shared profile + single-instance lock | quit one before launching the other |
| Patch silently gone after a while | AutoClaw auto-updated itself | `--check`, then re-run the patch |

## How the engine decides

* Text nodes are mapped to their nearest **block** owner (`p`, `li`, `h1..h6`,
  `blockquote`, `td`, `th`, … and `div` only when it directly holds text).
* If any text node of that block matches the Arabic-script range
  `[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]`, the
  block gets `dir="rtl"`; otherwise the attribute this file wrote is removed.
* `pre`, `code`, `kbd`, `samp`, KaTeX, Monaco, xterm and the source viewer are
  hard-excluded, both from the sweep and in CSS.
* A Persian `<li>` also marks its parent `ul`/`ol` so bullets move to the right.
* A `MutationObserver` re-runs the pass on mutated subtrees, so streaming
  answers flip to RTL as they arrive; a 2.5 s sweep catches nodes the app
  reuses without an observed mutation.
* `window.__AUTOCLAW_RTL_DISABLED__ = true` turns the engine off at runtime.

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
