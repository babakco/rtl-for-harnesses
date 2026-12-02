# OpenCode v2 RTL Port Plan (v1.9 → v2)

Path: `docs/rtl-v2-port-plan.md` (repo root: `harnesses/opencode`)
Scope: planning/exploration only — no implementation, no mutating shell, no stage/commit.
Basis: local patch scripts, public opencode source, docs, and app-bundle metadata only.

## 0. TL;DR

Recreate the complete v1.9 RTL patch on OpenCode v2 (`2.0.27` installed at
`/Applications/OpenCode.app`) via two coordinated tracks:

1. **Archive-patcher track (primary, daily driver):** update
   `rtl-patch-official.mjs` + `apply-rtl-patch.mjs` anchors for the v2
   `out/renderer/assets/main-*.js|css` bundle, keeping the split-layout /
   backup / `ElectronAsarIntegrity` / ad-hoc-sign flow.
2. **Source-rebuild track (parity, no regression):** re-apply the 8 documented
   source patches plus the 3 archive-only additions (dock question+todo pass,
   Pierre shadow-DOM direct-dir pass) to the v2 source tree, accounting for
   renames.

Do not start implementation until the v2 anchor probe (§5, step 2) is done:
every `replaceOnce` anchor is strict and will fail fast on drift.

---

## 1. v1.9 patch inventory (exact anchors)

### 1.1 Workflows

- `RTL-PATCH.md:1-7` — two supported workflows: `apply-rtl-patch.mjs`
  (installed app) and `rtl-patch-official.mjs` (already-unpacked `app.asar`).
- `RTL-PATCH.md:8-9` — profile: `Vazirmatn` first proportional UI font,
  `16px` V2 prompt editor; shell/code/diff stay LTR/mono.
- `RTL-PATCH.md:14-26` — split layout (recommended):
  `node apply-rtl-patch.mjs --update --rtl-app /Applications/OpenCode-RTL.app`.
- `RTL-PATCH.md:28-37` — wrapper steps 1–8: read version/bundle ID, create
  `OpenCode-original-vX.Y.Z.app`, refuse patched backup, extract untouched
  backup, apply renderer JS/CSS patch, repack, update asar hash, ad-hoc sign +
  verify, replace only after checks.
- `RTL-PATCH.md:57-66` — `--update` / `--version X.Y.Z` / `--check` semantics;
  offline-friendly default (patch as-is).
- `RTL-PATCH.md:79-88` — RTL invariants (JS-set direction, no
  `unicode-bidi: plaintext` on RTL blocks, code/diff/shell LTR, docs-only
  viewer RTL, `16px` V2 editor + Tailwind post-build note, Vazirmatn stacks,
  8 source files + dock-text + Pierre archive-only scope).
- `RTL-PATCH.md:90-96` — source-build pointer to `opencode/AGENTS.md`
  `RTL/Persian Custom Build`.
- `RTL-PATCH.md:100-109` — verified split layout + shared bundle ID
  `ai.opencode.desktop`.
- `opencode/AGENTS.md:162-183` — `RTL/Persian Custom Build` upgrade protocol
  (automatic): archive-wrapper preferred path + source-build path (stash →
  fetch tag → checkout → apply 8 patches → restore AGENTS.md RTL section →
  `bun install` → `/tmp/models-api.json` → build → `package:mac -- --dir`).
- `opencode/AGENTS.md:186-201` — core RTL rules + fixed build parameters
  (name `OpenCode`, ID `ai.opencode.desktop`, `OPENCODE_CHANNEL=prod`,
  output `packages/desktop/dist/mac-arm64/OpenCode.app`).
- `opencode-RTL-export/README.md:1-155` — portable handoff (hashes, prereqs,
  split-layout quickstart, coverage §5, verification §6, troubleshooting §7,
  rollback §8, source-build pointer §9).
- `opencode-RTL-export/SOURCE-PATCH-SPEC.md:1-20` — provenance header + GAP
  NOTE: 3 archive-patcher additions with no source equivalent yet
  (question-dock, todo-list, Pierre shadow-DOM direct-dir pass).

### 1.2 `apply-rtl-patch.mjs` effects

- `apply-rtl-patch.mjs:12-18` — `DEFAULT_APP=/Applications/OpenCode.app`,
  `PATCHER=rtl-patch-official.mjs`, `BUNDLE_ID=ai.opencode.desktop`,
  `RELEASE_API_BASE=https://api.github.com/repos/sst/opencode/releases`,
  `MAC_ARM64_ASSET=opencode-desktop-mac-arm64.zip`.
- `apply-rtl-patch.mjs:90-96` — reads `CFBundleShortVersionString` +
  `CFBundleIdentifier` from `Info.plist`; rejects wrong bundle ID.
- `apply-rtl-patch.mjs:98-110` — non-overwriting
  `<app>-original-v<version>.app` backup; `looksPatched` probe refuses to
  back up an already-patched app.
- `apply-rtl-patch.mjs:112,357-363` — `verifyBackup` (Info.plist + asar exist,
  version + bundle ID match).
- `apply-rtl-patch.mjs:172-247` — `buildPatchedApp`: extract backup asar →
  `node rtl-patch-official.mjs <unpacked>` → `assertPatched` → `pack` →
  `readAsarHeaderHash` → stage via `ditto` from backup → copy packed asar →
  `updateAsarIntegrity` → `verifyPlist` → `codesign --force --deep --sign -` →
  `codesign --verify --deep --strict` → atomic rename swap → final
  `verifyPlist` + hash equality + `codesign --verify`.
- `apply-rtl-patch.mjs:249-261` — `ensureOfficialBackup` (same refusal logic
  for `--update`/`--version` path).
- `apply-rtl-patch.mjs:386-391` — `updateAsarIntegrity`: exactly one
  `Resources/app.asar` hash entry replaced.
- `apply-rtl-patch.mjs:393-417` — `readAsarHeaderHash`: SHA256 over asar
  header string (UInt32LE magic `4`, header/string sizes).
- `apply-rtl-patch.mjs:419-427` — `looksPatched`: `out/renderer/assets`
  `main-*.js|css` contains `PROMPT_INPUT_RTL` / `MARKDOWN_RTL` /
  `QUESTION_RTL` / `DOCK_TEXT_RTL` or `"Vazirmatn"` in CSS.
- `apply-rtl-patch.mjs:429-475` — `assertPatched`: 22 checks (prompt
  direction + `text-[16px] font-sans font-[440]` + inline
  `style=font-size:16px;text-align:start` + placeholder
  `<div style="font-size:16px;"` + composer pin
  `form[data-component="prompt-input-v2"] [data-component="prompt-input"]`;
  markdown; document `DOCUMENT_EXTENSIONS` + `data-document`; message
  `MESSAGE_RTL`; dock `DOCK_TEXT_RTL` + `dockTextDirectionObserver` +
  `session-todo-dock` + question/todo CSS blocks + textarea/todo pins;
  Pierre `observePierreDocViewers` + `diffs-container` + `pierreDocScopeFor` +
  `[data-component="file"][data-mode="text"][data-rtl="true"]` + Pierre font;
  global/V2 Vazirmatn).
- `apply-rtl-patch.mjs:530-563` — `installOfficialApp` + `verifyOfficialApp`:
  download zip → `ditto -x -k` → `findPackagedApp` → plist version/bundle
  check → `codesign --verify --deep` must pass → `codesign -dvvv` must show
  `Authority=` and must NOT show `Signature=adhoc`.
- `apply-rtl-patch.mjs:508-528,623-679` — `--check` (installed vs newest) and
  release resolution (`/latest` or `/tags/<v>`, `normalizeVersion`,
  `compareVersions`); `GH_TOKEN`/`GITHUB_TOKEN` optional.

### 1.3 `rtl-patch-official.mjs` effects (renderer bundle)

Assumes `out/renderer/assets/main-*.js|css` — `rtl-patch-official.mjs:13-15`.

Prompt V2 (`rtl-patch-official.mjs:23-54`, `398-432`):

- Anchor `function PromptInputV2(props) {` → inject `PROMPT_INPUT_RTL`,
  `PROMPT_INPUT_LTR`, `detectPromptInputV2Direction`,
  `applyPromptInputV2Direction`.
- `patchPromptTemplate`: marker `data-component=prompt-input role=textbox`,
  exactly one candidate containing `text-[13px]`; `autocomplete=off` →
  `autocomplete=off dir=auto`; `text-[13px]` → `text-[16px]`;
  `font-[440]` → `font-sans font-[440]`; append
  ` style=font-size:16px;text-align:start`.
- `patchTemplateFont(js, "_tmpl$2$L", …)`: placeholder template
  `text-[13px]` → `text-[16px]`, add `font-sans`, `<div ` →
  `<div style="font-size:16px;" `.
- `props.controller.onInput(…join(""), …)` → append
  `applyPromptInputV2Direction(event.currentTarget);`.
- `renderPromptInputV2Editor(element2, props.controller.parts());` → append
  `applyPromptInputV2Direction(element2);`.

Markdown (`rtl-patch-official.mjs:56-77`):

- Anchor `function Markdown(props) {` → inject `MARKDOWN_RTL`,
  `MARKDOWN_DIRECTION_SELECTOR`, `applyMarkdownDirections`.
- Anchor `    content.forEach((block, index2) => updateBlock(container, index2, block, labels));`
  → append `applyMarkdownDirections(container);`.

Doc viewer (`rtl-patch-official.mjs:80-130`):

- Anchor `const VIRTUALIZE_BYTES = 5e5;` → inject `DOCUMENT_EXTENSIONS`,
  `isDocumentFile`, `RTL_TEXT`.
- Anchor `function ViewerShell(props) {\n  return (() => {` → inject
  `doc2`/`rtlDoc`.
- Anchor `    use((el) => props.viewer.wrapper = el, _el$);` → add
  `data-document` / `data-rtl` attributes.
- Anchor `      var _v$ = props.mode, _v$2 = styleVariables, _v$3 = {` →
  spread `styleVariables` + `--opencode-line-dir/bi​di/align`.
- Anchor `return createComponent(ViewerShell, {\n    mode: "text",\n    viewer,`
  → add `get document()` / `get rtlContents()`.

User message (`rtl-patch-official.mjs:132-151`):

- Anchor `function UserMessageDisplay(props) {` → inject `MESSAGE_RTL`.
- Anchor `data-slot=user-message-body><div data-slot=user-message-text dir=auto>`
  → strip ` dir=auto`.
- Anchor `        createRenderEffect(() => setAttribute(_el$38, "data-comments", …`
  → prepend `createRenderEffect(() => setAttribute(_el$38, "dir", MESSAGE_RTL.test(text2()) ? "rtl" : "ltr"));`.

Dock text (`rtl-patch-official.mjs:161-214`):

- Anchor `const SessionQuestionDock = (props) => {` (×2, order-sensitive) →
  (1) `DOCK_TEXT_RTL`, `DOCK_TEXT_DIRECTION_SELECTOR`,
  `DOCK_TEXT_SCOPE_SELECTOR`, `dockTextDirectionText`,
  `applyDockTextDirections`, `dockTextScopeFor`,
  `dockTextDirectionObserver` (observes `document.documentElement`,
  calls `observePierreDocViewers(mutations)`), `input` listener for
  `textarea[data-slot="question-custom-input"]`, initial
  `applyDockTextDirections(document)`.

Pierre shadow-DOM (`rtl-patch-official.mjs:224-287`, `457-481`):

- Same `const SessionQuestionDock = (props) => {` anchor → inject
  `pierreDocShadowObservers`, `pierreDocScopeFor`
  (`[data-component="file"][data-mode="text"][data-rtl="true"]`),
  `applyPierreDocLines` (shadowRoot `[data-line]` → `dir=rtl`,
  `textAlign=start`, skip `data-column-number`), `watchPierreDocContainer`
  (per-shadow-root MutationObserver), `observePierreDocViewers`, initial
  `observePierreDocViewers(null)`.
- Anchor `  "--diffs-font-family": "var(--font-family-mono)",` → Vazirmatn
  first.
- `patchUnsafeCss`: anchor `const unsafeCSS = \`` … marker
  `  --diffs-bg-selection-text: rgb(from var(--diffs-selection-base) r g b / 0.2);\n}`
  → append `[data-diff]/[data-file] [data-line]` + `[data-column-number]`
  rules.

CSS (`rtl-patch-official.mjs:290-378`):

- `--font-family-sans: ui-sans-serif, …` → `"Vazirmatn", …`.
- `--font-family-text: "Inter", sans-serif;` → Vazirmatn sans stack.
- `--v2-font-family-sans: "Inter", sans-serif;` → Vazirmatn sans stack.
- `  [data-component="markdown"] {` + h1/h2/h3/h4-h6/p/li/blockquote blocks
  → add `text-align: start;`.
- `  [data-component="markdown"] .shiki {` + `pre {` → add
  `direction: ltr; unicode-bidi: normal; text-align: left;`.
- `  [data-component="markdown"] > * {\n    unicode-bidi: plaintext;\n  }` →
  `unicode-bidi: normal;`.
- `  [data-component="user-message"] [data-slot="user-message-text"] {` →
  remove `unicode-bidi: plaintext;`, add `text-align: start;`.
- Question/todo selectors → `text-align: start;` (option button:
  `text-align: left;` → `text-align: start;`).
- Append unlayered pins: `form[data-component="prompt-input-v2"] …{font-family:var(--font-sans);font-size:16px}`,
  `textarea[data-slot="question-custom-input"]{text-align:start}`,
  `[data-slot="session-todo-preview"],[data-slot="session-todo-list"]{text-align:start}`.

Strictness helpers (`rtl-patch-official.mjs:384-455`): `replaceOnce`
(missing/ambiguous → throw), `patchPromptTemplate` (exactly one `text-[13px]`
template), `patchTemplateFont`, `updateCssBlock`, `addDeclaration(s)`.

---

## 2. v2 structure deltas (observed, read-only)

### 2.1 Version drift

- Installed app: `/Applications/OpenCode.app/Contents/Info.plist:19-20`
  `CFBundleShortVersionString=2.0.27` (also `CFBundleVersion=2.0.27` at
  `:34-35`); bundle ID `:11-12` still `ai.opencode.desktop`;
  `ElectronAsarIntegrity` entry `:46-55` still `Resources/app.asar` SHA256
  (`4b0634…`).
- Nested source checkout: `opencode/packages/desktop/package.json:4`
  `version=1.18.25` — i.e. the vendored source is v1.x, NOT v2. The v2 source
  tag/branch was not present locally at plan time.
- `opencode-cli.version:1` under `Resources/` reads `2.0.27`, matching the
  bundle.
- Implication: archive-patcher must be re-based by probing the **v2 asar**,
  not by reusing v1 bundle assumptions; source-rebuild additionally needs a
  v2 tag checkout (network fetch) before any port.

### 2.2 Packages still present in the vendored (v1.x) tree

Glob evidence shows the v1 file layout the patch was written against still
exists in the checkout (so the mapping table in §3 has valid v1 anchors; v2
equivalents are TBD pending a v2 checkout + asar probe):

- `packages/session-ui/src/v2/components/prompt-input/index.tsx` exists;
  v1-patched state observed: helpers at `:35-49`, render call at `:89`,
  editor class at `:181` already `font-sans text-[16px]`, placeholder at
  `:206` already `font-sans text-[16px]`, popover search input at `:652-653`
  still `text-[13px]` (correctly untouched).
- `packages/session-ui/src/components/markdown.tsx` exists; patched state:
  `MARKDOWN_RTL` at `:557`, `applyMarkdownDirections` at `:563`, call at
  `:518-519` (`content.forEach((block, index) => updateBlock(container, index, block, labels))`
  + `applyMarkdownDirections(container)`).
- `packages/session-ui/src/components/file.tsx` exists; patched state:
  `VIRTUALIZE_BYTES` at `:50`, `DOCUMENT_EXTENSIONS` at `:52`,
  `isDocumentFile` at `:67`, `RTL_TEXT` at `:76`, `ViewerShell` with
  `document?/rtlContents?` at `:719-741`, `TextViewer` flags at `:987-990`,
  `DiffViewer` untouched at `:1263`.
- `packages/session-ui/src/components/message-part.tsx` exists; patched
  state: `MESSAGE_RTL` at `:56`, `UserMessageDisplay` at `:1185`,
  reactive `dir` at `:1332-1333`.
- `packages/session-ui/src/pierre/index.ts`: `unsafeCSS` at `:17`,
  `styleVariables` at `:222-232` with Vazirmatn already at `:223`.
- `packages/ui/src/styles/theme.css:2` already
  `--font-family-sans: "Vazirmatn", …`.
- `packages/app/src/pages/session/composer/session-question-dock.tsx:64`
  (`SessionQuestionDock`) and `session-todo-dock.tsx:44`
  (`SessionTodoDock`) exist — but have **no source RTL equivalent** (archive-only
  per `RTL-PATCH.md:85` + `SOURCE-PATCH-SPEC.md:11-20`).
- `Contents/Resources/` layout (`Info.plist` read): locale `.lproj` dirs +
  `app.asar`, `app.asar.unpacked/` (contains only `node_modules/` at probe
  time), `app-update.yml`, `icon.icns`, `opencode-cli`,
  `opencode-cli.version`. Bundle executable/layout unchanged in shape;
  renderer internals inside the packed asar are opaque without extraction.

### 2.3 What is NOT yet known about v2 (must probe, not guess)

- Whether v2 renderer still emits `out/renderer/assets/main-*.js|css`
  (single-JS/single-CSS assumption in `findAsset` + `looksPatched` +
  `assertPatched`). v2 Electron-Vite could emit split chunks, hashed names,
  or a different `out/` prefix.
- Whether minified v2 identifiers (`PromptInputV2`, `Markdown`,
  `ViewerShell`, `UserMessageDisplay`, `SessionQuestionDock`,
  `_tmpl$2$L`, `_el$38`, `styleVariables`, `unsafeCSS`, `VIRTUALIZE_BYTES`)
  survived minification/renaming.
- Whether v2 stock font sizes still include `text-[13px]` composer default
  (if the default moved, the `16px` bump target moves with it per
  `opencode/AGENTS.md:254-257`).
- Whether v2 ships the new Tailwind text utilities (does `text-[16px]` now
  exist post-build, making the inline-style + unlayered pin redundant?).
- Whether v2 `Info.plist` / `app-update.yml` / asset filename
  (`opencode-desktop-mac-arm64.zip`) / release API
  (`sst/opencode/releases`) are unchanged for the `--update` path.
- Whether v2 added new surfaces (new composer, new dock, new viewer) that
  need new selectors — the user reports “major structural change,” so assume
  at least one new/renamed anchor until the probe proves otherwise.

---

## 3. Per-file port mapping (v1 anchor → v2 action)

| # | v1 source file (docs) | v1 archive anchor(s) | v2 status | v2 action |
|---|---|---|---|---|
| 1 | `packages/session-ui/src/v2/components/prompt-input/index.tsx` (`opencode/AGENTS.md:204-257`; patched checkout `:35-49,:89,:167,:181,:206,:291`) | `function PromptInputV2(props) {`; `data-component=prompt-input role=textbox` + `text-[13px]`; `_tmpl$2$L`; `props.controller.onInput(…)`; `renderPromptInputV2Editor(element2, …)` | LIKELY DRIFT (composer is the highest-churn area in a major) | Probe unpacked v2 JS for `PromptInputV2` / `prompt-input-v2` / `prompt-input role=textbox` / `text-[1xpx]` sizes; record actual default size; re-target `patchPromptTemplate` + `patchTemplateFont` + direction calls; keep popover `text-[13px]` exclusion; re-verify Tailwind `text-[16px]` availability before dropping the inline pin |
| 2 | `packages/session-ui/src/components/markdown.tsx` (`opencode/AGENTS.md:259-286`; checkout `:557-566,:518-519`) | `function Markdown(props) {`; `    content.forEach((block, index2) => updateBlock(container, index2, block, labels));` | PROBABLY STABLE (render-loop shape) but VERIFY | Probe for `function Markdown` / `updateBlock(container` / `pendingBlocks`; if renamed, fall back to `MARKDOWN_DIRECTION_SELECTOR` string search + nearest `forEach(updateBlock` site |
| 3 | `packages/session-ui/src/components/markdown.css` (`opencode/AGENTS.md:288-300`; checkout `markdown.css:191,198,246,257,320`) | `  [data-component="markdown"] {` et al.; `> * { unicode-bidi: plaintext; }`; `.shiki` / `pre` | VERIFY (Tailwind/layer churn possible) | List v2 `[data-component="markdown"]` selectors from unpacked CSS; re-apply `text-align:start`-only + `unicode-bidi:normal` reset + `.shiki`/`pre` LTR; never reintroduce `plaintext` |
| 4 | `message-part.css` + `message-part.tsx` (`opencode/AGENTS.md:301-318`; checkout `message-part.tsx:56,1185,1332-1333`; `message-part.css:136,709,1339`) | `function UserMessageDisplay(props) {`; `data-slot=user-message-body><div data-slot=user-message-text dir=auto>`; `_el$38` + `data-comments` render effect | VERIFY (Solid template IDs like `_el$38` are the brittle point) | Probe for `user-message-text` + `UserMessageDisplay` + `data-comments`; re-anchor the reactive `dir` effect to whatever element ID v2 emits; keep CSS as remove-`plaintext`-add-`start` only |
| 5 | `packages/ui/src/styles/theme.css` (`opencode/AGENTS.md:320-328`; checkout `:2`) | `--font-family-sans: ui-sans-serif, …` | TRIVIAL (if v2 theme path unchanged) | Probe v2 CSS for `--font-family-sans:` + `--font-family-text:` + `--v2-font-family-sans:`; prepend `"Vazirmatn"` exactly as v1; confirm `--font-family-mono` untouched |
| 6 | `packages/session-ui/src/pierre/index.ts` (`opencode/AGENTS.md:330-359`; checkout `:17-30,:218,:222-223`) | `"--diffs-font-family": "var(--font-family-mono)",`; `const unsafeCSS = \`` + `--diffs-bg-selection-text…}\n}` marker | VERIFY (Pierre version bump is the risk) | Probe v2 JS for `--diffs-font-family` + `unsafeCSS` + `diffs-container` + `[data-line]`; re-apply font-first + var-driven line rules; check upstream Pierre changelog for shadow-DOM class renames |
| 7 | `packages/session-ui/src/components/file.tsx` (`opencode/AGENTS.md:360-415`; checkout `:50-76,:719-741,:987-990`) | `const VIRTUALIZE_BYTES = 5e5;`; `function ViewerShell(props) {\n  return (() => {`; `    use((el) => props.viewer.wrapper = el, _el$);`; `      var _v$ = props.mode, _v$2 = styleVariables, _v$3 = {`; `return createComponent(ViewerShell, {\n    mode: "text",\n    viewer,` | VERIFY (Solid codegen most likely to rename `_v$`/`_el$`) | Probe for `VIRTUALIZE_BYTES` / `ViewerShell` / `styleVariables` / `data-mode` + `mode: "text"`; re-anchor attribute + CSS-var injection to v2 codegen; keep `DiffViewer` LTR-only |
| 8a | dock question+todo — `session-question-dock.tsx:64`, `session-todo-dock.tsx:44`, `message-part.tsx` question/todos parts (`RTL-PATCH.md:85`; `SOURCE-PATCH-SPEC.md:11-20`) | `const SessionQuestionDock = (props) => {` (double-injected: dock pass + Pierre pass) | ARCHIVE-ONLY, NO SOURCE EQUIVALENT — HIGHEST REGRESSION RISK | Probe v2 JS for `SessionQuestionDock` / `session-question-dock` / `question-answers` / `todos` / `session-todo-dock` / `question-text` / `question-option` / `answer-text` / `message-part-todo-content` / `session-todo-preview`; if any renamed, rebuild `DOCK_TEXT_*` selectors + `assertPatched` dock checks from the v2 DOM (DevTools) rather than patching blindly; then **port to source** (new source patches in the dock + message-part files) so a future source rebuild does not regress |
| 8b | Pierre direct-dir pass (`RTL-PATCH.md:84`; `SOURCE-PATCH-SPEC.md:11-20`) | Same `SessionQuestionDock` anchor + `diffs-container` + `[data-component="file"][data-mode="text"][data-rtl="true"]` | ARCHIVE-ONLY — VERIFY shadow root still `diffs-container`/`[data-line]` | Probe v2 JS + live DOM for `diffs-container` / `[data-line]` / `data-column-number`; if Pierre v2 renamed the host, update `pierreDocScopeFor` + `applyPierreDocLines` + `observePierreDocViewers` together (they share the scope predicate) |

New/removed-anchor watchlist (decide per probe, not by assumption):

- KEEP if found: all §1.3 anchors (update offsets only).
- RENAME if v2 shows new component/data-attribute names (especially composer,
  dock, viewer): add new anchor + keep old as fallback error (do not silently
  accept zero matches — `replaceOnce` must still throw on missing).
- REMOVE only with evidence: if v2 upstream already ships a direction fix
  (e.g. `dir` reactive on user message, `text-align:start` in markdown CSS),
  skip that sub-patch per `opencode/AGENTS.md:179,444` (“skip what upstream
  already ships”) and record the skip in the plan log.
- ADD if v2 introduces a new surface (e.g. second composer, new file panel
  `session-file-panel-v2`, review preview): new `*_RTL` pass + new
  `assertPatched` checks, never piggyback on an unrelated selector.

---

## 4. v2 patch strategy (archive-patcher + source-rebuild)

### A. Archive-patcher (yields the shippable RTL build)

1. Stage from the untouched v2 backup (never patch in place first):
   `ditto /Applications/OpenCode.app` →
   `/Applications/OpenCode-original-v2.0.27.app` (one-time; reuse the
   existing `apply-rtl-patch.mjs:98-110,249-261` logic — version string
   becomes `2.0.27` automatically via `CFBundleShortVersionString`).
2. Extract the backup asar to a temp dir with
   `npx --yes @electron/asar extract` (same `runAsar` path as
   `apply-rtl-patch.mjs:498-500`); list `out/renderer/assets/` and record
   actual JS/CSS filenames (do not assume `main-*` until `findAsset`
   confirms exactly one match each — `rtl-patch-official.mjs:384-388`,
   `apply-rtl-patch.mjs:486-490`).
3. Run the anchor probe (§5 step 2) and classify each §1.3 anchor as
   FOUND / RENAMED / MISSING-UPSTREAM-FIXED / MISSING-NEW-SURFACE.
4. Edit `rtl-patch-official.mjs` minimally: update old strings to v2 anchors,
   keep `replaceOnce` strictness, keep the Tailwind inline-pin until the v2
   utility inventory proves `text-[16px]` exists post-build.
5. Extend `assertPatched` (`apply-rtl-patch.mjs:429-475`) in lockstep: every
   new anchor gets a positive check; every skipped upstream-fixed item gets
   its check inverted to “must already contain upstream fix.”
6. Re-run the wrapper split-layout path
   (`apply-rtl-patch.mjs:118-149,172-247`) to build
   `/Applications/OpenCode-RTL.app` from the v2 backup; keep
   `/Applications/OpenCode.app` untouched official.
7. Complete the integrity/signing gate (§6) before any Finder/Dock use.

### B. Source-rebuild (parity; prevents the next upgrade from regressing)

1. Fetch the v2 tag in the nested source (`opencode/`) per
   `opencode/AGENTS.md:442-451` (stash → fetch → checkout tag → apply →
   restore AGENTS.md RTL section → `bun install` → `/tmp/models-api.json` →
   `OPENCODE_CHANNEL=prod bun run build` → `package:mac -- --dir`).
   Note: current checkout is `1.18.25` (`packages/desktop/package.json:4`);
   v2 tag fetch needs network + `bun` toolchain.
2. Re-apply patches 1–7 from `opencode/AGENTS.md:204-415` to their v2 file
   locations (expect identical paths — `packages/session-ui`, `packages/app`,
   `packages/ui` all exist in the glob — but re-verify each hunk offset).
3. **Add the 3 missing source patches** flagged in
   `opencode-RTL-export/SOURCE-PATCH-SPEC.md:11-20` + `RTL-PATCH.md:84-85`:
   (a) question-dock direction, (b) todo-list direction, (c) Pierre
   shadow-DOM direct-dir — into `session-question-dock.tsx`,
   `session-todo-dock.tsx`, `message-part.tsx` (question/todos parts), and
   `file.tsx`. Without these, any source-built v2 regresses questions, todos,
   and sidebar docs.
4. Enforce the “EXACTLY 8 patched files + AGENTS.md” gate
   (`opencode/AGENTS.md:449`) — updated to count the 3 new source files
   explicitly (do not smuggle unrelated changes).
5. Respect package-localization AGENTS.md rules (observed in
   `packages/session-ui`, `packages/desktop`, `packages/ui`, `packages/app`
   AGENTS.md): RTL adds direction/font only, no user-visible copy changes, so
   no i18n-key migration is triggered; do not hardcode any new visible
   strings while porting.

---

## 5. Step-by-step recreation steps (assignee checklist)

1. **Quit OpenCode.** Confirm no running process before touching
   `/Applications/*.app` (per `RTL-PATCH.md:16,46,53`).
2. **Probe (read-only, keep temp):**
   - `node apply-rtl-patch.mjs --check` (installed `2.0.27` vs newest).
   - Extract a *copy* of the v2 backup asar to `$TMP/v2-probe` and run
     anchored searches for every §1.3 old string (JS) and every §1.3 CSS
     selector; save the FOUND/RENAMED/MISSING table (§3) as the probe log.
     Use `--keep-temp` on any wrapper run taken during diagnosis
     (`apply-rtl-patch.mjs:333-355`).
   - Inventory v2 Tailwind text utilities in the unpacked CSS
     (`text-[11px]`/`12`/`13`/`15`/`21` seen in v1 per `RTL-PATCH.md:86`;
     record the v2 set to decide the inline-pin fate).
   - Record v2 `Info.plist` (`CFBundleShortVersionString`,
     `CFBundleIdentifier`, `ElectronAsarIntegrity`) + `app-update.yml` +
     release asset name for the `--update` path.
3. **Update `rtl-patch-official.mjs`:** change only the stale anchors found
   in step 2; keep `replaceOnce`/`patchPromptTemplate`/`patchTemplateFont`/
   `patchUnsafeCss`/`updateCssBlock` strictness; bump the documented default
   size if v2 stock is no longer `13px` (and sync `opencode/AGENTS.md`
   `FONT SIZE REQUIREMENT` + `RTL-PATCH.md:8`).
4. **Update `apply-rtl-patch.mjs`:** update `looksPatched`/`assertPatched`
   marker lists for any renamed v2 identifiers; update
   `MAC_ARM64_ASSET`/`RELEASE_API_BASE` only with download evidence; do not
   weaken `verifyOfficialApp` (Developer-ID, never ad-hoc) or the
   backup-refusal guard.
5. **Dry-run the low-level patcher** on the unpacked copy:
   `node rtl-patch-official.mjs $TMP/v2-probe` → must print
   `Patched RTL only: …` with no `Missing/Ambiguous` error
   (`rtl-patch-official.mjs:380-382`).
6. **Build the split-layout RTL app:**
   `node apply-rtl-patch.mjs --app /Applications/OpenCode.app --rtl-app /Applications/OpenCode-RTL.app`
   (add `--version 2.0.27` if a reinstall from upstream is needed; prefer
   `--update` only when intentionally moving to newest).
7. **Gate (§6) then relaunch manually.** Do not enable in-app auto-update as
   the upgrade path — re-run the wrapper instead (`RTL-PATCH.md:68-70`).
8. **Docs sync:** update `RTL-PATCH.md` invariants (font size, file list if
   v2 adds a 9th source file), the `opencode/AGENTS.md` RTL section (fresh
   checkout restore), `SOURCE-PATCH-SPEC.md` (close the 3-gap note once
   source patches land), and the export `README.md` tested-versions line
   (`1.18.32–1.18.35` → add `2.0.27` with new hashes).
9. **Source-rebuild (separate change):** perform §4B on the v2 tag; verify
   `git status --short` lists only the intended files; build + package with
   `OPENCODE_CHANNEL=prod`; verify `Info.plist` version.

---

## 6. Signing / integrity / backup considerations for v2

- Unchanged (carry over): shared bundle ID `ai.opencode.desktop`
  (`Info.plist:11-12`); per-version untouched backup
  `OpenCode-original-vX.Y.Z.app` as the only patch source; refusal to back
  up from a patched app; `ElectronAsarIntegrity` single-entry update +
  header-SHA256 recomputation; staged `ditto` + atomic rename swap with
  rollback on failure; ad-hoc sign + `--verify --deep --strict` on staged
  AND final app; official-download gate (Developer-ID, never ad-hoc).
- v2-specific checks:
  - Confirm the v2 `ElectronAsarIntegrity` dict still has exactly one
    `Resources/app.asar` entry before reusing `updateAsarIntegrity` /
    `readAsarIntegrityString` regexes (`apply-rtl-patch.mjs:380-391`).
  - Confirm `codesign --verify --deep --strict` still passes on the v2
    staged app and that `spctl` rejection (if any) is treated as expected
    for ad-hoc (per `RTL-PATCH.md:53-55`), not as a patch failure.
  - Keep the superseded/previous-app rollback dirs
    (`apply-rtl-patch.mjs:128-169,214-246`) until the §7 checklist passes;
    retain `OpenCode-original-v2.0.27.app` indefinitely (rollback = delete
    `OpenCode-RTL.app`, official remains untouched).
  - If the v2 release asset name or repo path changed (still
    `opencode-desktop-mac-arm64.zip` / `sst/opencode` at plan time —
    UNVERIFIED for v2), update `MAC_ARM64_ASSET`/`RELEASE_API_BASE` only
    after a successful manual download + `verifyOfficialApp` on that asset.

---

## 7. Verification checklist (must all pass)

- [ ] `node apply-rtl-patch.mjs --check` shows installed `2.0.27` vs newest
  (no unintended upgrade).
- [ ] Unpacked v2 backup yields exactly one JS + one CSS asset under
  `out/renderer/assets/` (or the new v2 equivalents, documented).
- [ ] `node rtl-patch-official.mjs <unpacked>` exits 0, prints
  `Patched RTL only: …`; re-run refuses (`Already patched …`) — no duplicate
  application.
- [ ] `assertPatched` 22-check suite (as updated for v2) passes; no
  `Patch verification failed: …`.
- [ ] Installed `app.asar` header hash equals staged `Info.plist`
  `ElectronAsarIntegrity` hash (`readAsarHeaderHash` equality).
- [ ] `codesign --verify --deep --strict /Applications/OpenCode-RTL.app`
  passes; `codesign -dvv /Applications/OpenCode.app` still shows official
  `Authority=` (not adhoc).
- [ ] `CFBundleShortVersionString` identical across `OpenCode.app`,
  `OpenCode-RTL.app`, `OpenCode-original-v2.0.27.app` (`2.0.27`).
- [ ] Marker sweep on installed RTL asar (per export `README.md:121-125`):
  `PROMPT_INPUT_RTL`, `MARKDOWN_RTL`, `MESSAGE_RTL`, `DOCK_TEXT_RTL`,
  `DOCUMENT_EXTENSIONS`, `observePierreDocViewers`, `Vazirmatn` all present;
  `QUESTION_RTL` legacy marker disposition documented (kept or retired).
- [ ] Visual RTL checks in `OpenCode-RTL.app` (Persian + mixed
  English-starts-with-Persian-inside): prompt input flips + `16px`;
  markdown blocks flip; user bubble flips; multi-choice question text/options/
  custom textarea flip (container LTR); answered Q/A flip; timeline todos +
  todo dock flip; `.md` sidebar doc with Persian flips per-line while code
  files + all diffs + `pre/.shiki`/line numbers/shell stay LTR; Vazirmatn
  applied to UI/V2/Pierre, mono preserved for code.
- [ ] No `unicode-bidi: plaintext` remains on the RTL blocks; no other-file
  drift (`git status` gate for source track).

---

## 8. Risks & open unknowns

1. **Renderer bundle rename/split (HIGH):** v2 may emit multiple chunks or a
   new `out/` layout; `findAsset` (exactly-one `main-*`) would throw. Mitigate
   by probing first; generalize to multi-file patching only with per-file
   `assertPatched` evidence, never a blind replace-all.
2. **Solid codegen ID churn (HIGH):** `_tmpl$2$L`, `_el$38`, `_v$*`
   template IDs are compiler-output; v2 rebuilds renumber them. The
   `patchPromptTemplate`/`patchTemplateFont`/user-message-effect anchors are
   the most likely `Missing` failures — re-anchor via content markers
   (`data-component=prompt-input`, `data-slot=user-message-text`,
   `data-comments`), not hardcoded IDs.
3. **New/renamed dock + viewer DOM (HIGH):** user-reported major structural
   change most likely lives here; dock/Pierre selectors are also the only
   archive-only coverage, so a miss = silent visual regression (patch “passes”
   but questions/todos/docs stay LTR). Require live-DOM selector confirmation
   (DevTools on the v2 official app) before finalizing `DOCK_TEXT_*`.
4. **Tailwind utility drift (MED):** if v2 now ships `text-[16px]`, the
   inline-style + unlayered composer pin becomes redundant but harmless;
   if v2 dropped other sizes, the pin is still required. Decide from the v2
   CSS inventory, not by deleting preemptively.
5. **Pierre major bump (MED):** `diffs-container`/`[data-line]`/
   `unsafeCSS` marker could rename; shadow-DOM pass + `unsafeCSS` patch must
   move together. Check Pierre changelog in the v2 lockfile.
6. **Signing/notarization tightening (MED):** ad-hoc + `spctl` behavior may
   differ on newer macOS; `codesign --verify --deep --strict` remains the
   health gate, `spctl` rejection stays expected-per-docs.
7. **Release asset/API drift (LOW-MED):** `--update` assumes
   `sst/opencode` + `opencode-desktop-mac-arm64.zip`; verify against the v2
   GitHub release before any `--update` run.
8. **Vendored source is v1 (KNOWN):** `packages/desktop` still `1.18.25`
   while the installed app is `2.0.27` — source-rebuild cannot start until
   the v2 tag is fetched; the current checkout already contains v1 RTL edits
   (Vazirmatn/RTL helpers present), so a clean-tag checkout + stash discipline
   is required to avoid carrying v1 hunks forward blindly.
9. **i18n lint (LOW):** package AGENTS.md bars hardcoded user-visible copy;
   RTL port adds no copy, but reviewers should flag any accidental string
   change in dock/viewer hunks.

---

## 9. Inputs used (evidence index)

- `RTL-PATCH.md` (repo root, 109 lines) — workflows, invariants, split layout.
- `apply-rtl-patch.mjs` (685 lines) — wrapper/integrity/signing/backup logic.
- `rtl-patch-official.mjs` (481 lines) — all renderer JS/CSS anchors.
- `opencode/AGENTS.md` `RTL/Persian Custom Build` (`:162-454`) — 8 source
  patches + build steps; `packages/desktop` build params.
- `opencode-RTL-export/README.md` + `SOURCE-PATCH-SPEC.md` — handoff,
  verification sweep, 3-gap note.
- `/Applications/OpenCode.app/Contents/Info.plist:11-20,34-35,46-55` —
  v2 `2.0.27`, bundle ID, integrity entry (read-only reference).
- `/Applications/OpenCode.app/Contents/Resources/` listing + 
  `opencode-cli.version:1` (`2.0.27`) — bundle shape (read-only).
- `opencode/packages/desktop/package.json:4` (`1.18.25`) — checkout-vs-installed drift.
- Source spot-checks: prompt-input `:35-49,:89,:167,:181,:206,:291,:652-653`;
  `markdown.tsx:557,563,518-519`; `file.tsx:50-76,719-741,987-990,1263`;
  `message-part.tsx:56,1185,1332-1333`; `message-part.css:136,709,1339`;
  `markdown.css:191,198,246,257,320`; `pierre/index.ts:17,218,222-232`;
  `theme.css:2`; `session-question-dock.tsx:64`;
  `session-todo-dock.tsx:44`.

## 10. Remaining uncertainty (for the implementer)

- Unpacked v2 asar contents (filenames, minified IDs, Tailwind utilities,
  Pierre version, dock/viewer selectors) — needs the §5-step-2 probe; no
  shell was executed in this planning task, so all v2-bundle claims above
  are “assumed v1-shaped until probed.”
- v2 source tag name/location (does `sst/opencode` tag v2 as `v2.0.27`?) and
  whether `packages/desktop` build/package scripts are unchanged.
- Whether `QUESTION_RTL` (referenced in `looksPatched` but not in the current
  patcher body) is a legacy marker to retire or a check to restore.

---

*Plan version: v1 (2026-10-12). Next revision after the v2 anchor probe
updates §3 statuses from LIKELY/VERIFY to FOUND/RENAMED with exact v2
old-strings.*

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
