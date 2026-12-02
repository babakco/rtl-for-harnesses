# PATCH-SPEC — exact anatomy of the RTL patch

Target tree: `<repo>/apps/desktop/src/` (fork mirror, v0.23+ layout).
Applied by `apply-rtl.sh`, idempotent via content markers.

## Part 1 — fonts (`[1/5]`)
Copies `fonts/vazirmatn-*.woff2` (6 files) to `src/fonts/`.
`cp -n`: never overwrites.

## Part 2 — font-face block (`[2/5]`)
File: `font-face.css` (6 `@font-face`, family `Vazirmatn`, weights 400/500/700
× arabic/latin subsets, `src: url('./fonts/…')` relative to `src/`).
Insertion: after the JetBrains Mono Italic block. Anchor (must exist):
```
src: url('./fonts/JetBrainsMono-Italic.woff2') format('woff2');
}
```
Marker (skip if present): `Vazirmatn — Persian UI`.
If the anchor is gone, the step FAILS — inspect the new `styles.css` head and
choose a new stable insertion point after a bundled `@font-face`.

## Part 3 — RTL rules (`[3/5]`)
File: `rtl.css`, appended to end of `styles.css`:
- `font-family: 'Vazirmatn', var(--dt-font-sans), system-ui, sans-serif` on
  `composer-rich-input`, `aui_assistant-message-content`,
  `aui_user-message-text`, `aui_user-inline-text`.
- `unicode-bidi: plaintext; text-align: start` on composer + assistant `.aui-md`
  / user text (fallback for blocks the JS observer hasn't tagged yet; also the
  no-JS fallback).
- `direction: ltr !important; text-align: left !important; unicode-bidi: embed
  !important; font-family: JetBrains Mono…` on `pre/code` descendants.
Marker (skip if present): `Persian RTL + Vazirmatn (custom fork)`.

## Part 4 — selector check (`[4/5]`, warn-only)
Greps `src/` for `composer-rich-input`, `aui_assistant-message-content`,
`aui_user-message-text`, `aui_user-inline-text`. Warns (does not fail) when
upstream renamed a slot — in that case update the selectors in `rtl.css` +
`rtl-direction.ts`.

## Part 5 — direction observer (`[5/5]`)
File: `rtl-direction.ts` → copied to `src/rtl-direction.ts`.
Wiring: `import './rtl-direction'` inserted after the side-effect import
containing `store/translucency` in `src/main.tsx`.
Marker (skip if present): `rtl-direction` in `main.tsx`.
If the anchor is gone, the step FAILS — find the new side-effect import block
at the top of `main.tsx` (any top-level position works; imports hoist).

### Observer behavior
- Scope: `[data-slot='aui_assistant-message-content']`,
  `[data-slot='aui_user-message-text']`, `[data-slot='composer-rich-input']`.
- Assistant blocks `p,li,h1-h6,blockquote,td,th,figcaption` plus list boxes
  `ul,ol` (so Persian bullets/indents sit on the right): per-block
  `dir = contains-Persian ? rtl : ltr`.
- User spans `aui_user-inline-text` (pre-line, per-line granularity
  impossible): whole-span rule.
- Composer root: whole-editor rule (flat text+br+chips); empty → `dir`
  removed. Serializer/caret/placeholder never read `dir` — attribute-safe.
- Excluded (stay LTR): `pre, code, code-card, tool-block, file-diff-panel,
  aui_user-fence, aui_user-inline-code, .katex`.
- Persian test: `/\p{Script=Arabic}/u` (lint-safe; covers Arabic-script blocks
  incl. presentation forms and Persian digits).
- Upstream's own **Text direction** setting wins: the observer subscribes to
  `$textDirection` (`hermes.desktop.textDirection`) and, when it is `rtl`/`ltr`,
  stamps that value everywhere instead of resolving from content. Only `auto`
  (default, stored as absence) gets presence-based direction.
- Mechanics: observes `{childList, characterData}` only (never attributes, so
  setting `dir` cannot loop); targets flushed on `requestAnimationFrame`;
  attributes set only when the value differs (React-safe; replaced elements
  re-trigger the fix).
- **Pairing rule (load-bearing): every `dir` is set together with inline
  `unicode-bidi: normal`.** Stylesheet `plaintext` ignores `direction`, so
  `dir` alone is a no-op. Proven matrix (`tests/bidi/run.sh`):
  plaintext→LTR, dir=rtl+plaintext→LTR, dir=rtl+normal→RTL, pure-EN→LTR.

## Bundle verification strings (minifier-safe)
DO NOT rely on the `__HERMES_RTL_DIRECTION__` comment — production minifiers
strip comments. Grep the built renderer instead:
- any `dist/assets/*.css`: `Vazirmatn` ≥6, `plaintext` ≥3 (v0.23+ splits CSS
  per component, so never assume `index-*.css`).
- asar file list: 6 × `vazirmatn-*.woff2` under `/dist/assets/`.
- `dist/assets/main-*.js`: the runtime string `observer active`
  (`[hermes-rtl] paragraph direction observer active`).

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
