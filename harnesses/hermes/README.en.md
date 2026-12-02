# Hermes RTL — patch & build kit

Persian (Vazirmatn + presence-based RTL direction) variant of **Hermes**,
derived from the clean official build by applying this patch.

> v0.23 renamed the product: there is no "Hermes Desktop" anymore. The app is
> plain **`Hermes`** (`/Applications/Hermes.app`, bundle id
> `com.nousresearch.hermes`), it builds with **pnpm** instead of npm workspaces,
> and packaging identity lives in `apps/desktop/product-identity.cjs`.
> The RTL variant is therefore **`Hermes-RTL.app`**.

## Architecture

| | Main | RTL |
|---|---|---|
| Path | `/Applications/Hermes.app` (launcher) + `~/.hermes/hermes-agent/apps/desktop/release/mac-arm64/Hermes.app` (the build it starts) | `/Applications/Hermes-RTL.app` |
| Bundle ID | `com.nousresearch.hermes` | `com.nousresearch.hermes.rtl` (+`.helper*`) |
| Source | `~/.hermes/hermes-agent` (official, always clean) | fork mirror + this patch |
| Build | shipped/self-updating artifact | `build-rtl.sh` |
| Updates | self-updates in-app | rebuilt after main updates |

Shared by both (by design): `~/.hermes` backend/state, profile
`~/Library/Application Support/Hermes` (internal `CFBundleName`/`DisplayName`
is `Hermes` in both), provider/model config. **Only one variant runs at a
time** — Electron's single-instance lock plus the shared profile enforce it;
switch via `hermes-switch` (direct double-click bypasses the friendly guard).

Repos & paths:
- Official source: `~/.hermes/hermes-agent` — NEVER patch this tree
  (in-app update rebuilds main from it; local dirt breaks updates).
- Fork mirror: `$HOME/hermes-app` — clone of upstream at
  the installed commit; the patch is committed on the local `rtl-build` branch
  (upstream `main` stays untouched, `git reset --hard` returns to it).
- This kit: `harnesses/hermes/` (source of truth).
- Switcher: `~/.local/bin/hermes-switch` (copy in kit: `hermes-switch.sh`).

## What the patch adds on top of upstream

Upstream already handles bidi *direction* natively (issue #44150:
`unicode-bidi: plaintext` on assistant/user/composer blocks, isolated inline
code, LTR fences) and v0.23 added whole-UI RTL for Arabic
(`RTL_LOCALES`) plus an Appearance → **Text direction** setting
(`auto` / `rtl` / `ltr`, stored as `hermes.desktop.textDirection`).
There is still **no Persian locale and no Persian font**. The patch adds:

1. **Vazirmatn font** — 6 faces (arabic+latin × 400/500/700) + `font-family`
   rules on composer, assistant and user message text.
2. **Presence-based direction** (`rtl-direction.ts`) — any block containing
   even one Persian/Arabic word renders RTL, even when it starts with English
   (`"Hello سلام"` → RTL). CSS cannot match on text content, so a
   MutationObserver sets `dir` per assistant block, list box, user span and
   composer. Load-bearing detail: every `dir` is paired with inline
   `unicode-bidi: normal`, because stylesheet `plaintext` IGNORES `direction`
   (proven: see `tests/bidi/`).
   The reader's explicit Text direction choice wins: when the setting is `rtl`
   or `ltr` the observer simply follows it and only `auto` gets
   presence-based resolution.
3. **Composer whole-editor flip** — the composer is flat text+`<br>`+chips
   (no per-line blocks), so the whole editor flips RTL when Persian appears
   anywhere, LTR otherwise, `dir` removed when empty.

## Kit files

- `fonts/` — 6 Vazirmatn woff2.
- `font-face.css` — the 6 `@font-face` rules (inserted after the JetBrains
  Mono Italic block in `styles.css`).
- `rtl.css` — font-family/plaintext rules appended to end of `styles.css`;
  code stays LTR + monospace.
- `rtl-direction.ts` — direction observer (see §2–3 above); wired via
  `import './rtl-direction'` in `main.tsx`, and it reads the app's own
  `$textDirection` store so the two never fight.
- `apply-rtl.sh` — idempotent applier, steps [1/5]–[5/5]; safe to re-run;
  fails loudly if an upstream anchor moved (see PATCH-SPEC.md).
- `retag-rtl.sh` — rewrites `CFBundleIdentifier` of the finished bundle
  (main + all `*.app` helpers) to the stable RTL id. Runs BEFORE signing.
- `build-rtl.sh` — full flow: sync mirror to the main app's commit → apply
  patch → commit on `rtl-build` → `pnpm run pack` → rename outer dir → retag →
  sign → install → verify → done.
  Options: `--repo`, `--ref`, `--keep-tree`, `--skip-install`, `APP_ID`,
  `HERMES_AGENT`, `PNPM`.
- `hermes-switch.sh` — one-at-a-time guard (install: see below).
- `tests/bidi/` — headless-Chrome direction matrix + `run.sh`.
- `PATCH-SPEC.md`, `TROUBLESHOOTING.md`, `CHANGELOG.md`.

## Workflows

Fresh machine / lost switcher:
```bash
cp harnesses/hermes/hermes-switch.sh ~/.local/bin/hermes-switch
chmod +x ~/.local/bin/hermes-switch
```

Daily switching:
```bash
hermes-switch main    # quit RTL, open Hermes
hermes-switch rtl     # quit main, open Hermes-RTL
hermes-switch status  # which is running
```

After main self-updates (or `hermes update --yes`):
```bash
# RTL app: build from the SAME commit the main app is on (build-rtl.sh does
# this by default: it reads ~/.hermes/hermes-agent HEAD).
harnesses/hermes/build-rtl.sh
hermes-switch rtl
```

Build prerequisites (v0.23+): **Node ≥26**, and a root install done with the
**pinned pnpm 12.15.0** from `pm/lock.json` — the root `preinstall` guard
rejects any other package manager/version, and `assert-root-install.mjs` aborts
the build without a full root install. `build-rtl.sh` resolves or installs that
exact pnpm itself into `~/.local/share/hermes-rtl/`, so the Homebrew `pnpm` on
PATH (12.21.0 here) is never used.

`origin/main` is usually *ahead* of the installed stable tag (the updater
checks out the release tag). `build-rtl.sh` defaults `--ref` to the main app's
HEAD, which is the correct target; pass `--ref` explicitly only to rebuild an
older/newer commit.

Identity (why retag instead of a build flag): upstream moved packaging identity
into `apps/desktop/product-identity.cjs` + `electron-builder.config.cjs` (the
`build` field is gone) and `scripts/run-electron-builder.mjs` rejects any
`-c.appId` override — only `extraMetadata.*`, `directories.output` and
`mac.identity` are admitted. Its sanctioned alternative, a "commit build"
(`HERMES_BUILD_COMMIT`), forces the id to the checkout HEAD, so appId, code
signature, TCC grants and the userData folder would change on every rebuild.
Retagging the packaged bundle keeps ONE identity forever. `CFBundleName` and
`CFBundleDisplayName` stay `Hermes` on purpose: the RTL app then shares the
main app's Electron profile (and its login/session state).

Verify an installed RTL build (ground truth, from the bundle itself):
```bash
# build-rtl.sh does this automatically; manually:
# extract app.asar, then expect: Vazirmatn ≥6 refs + plaintext ≥3 in
# dist/assets/*.css (v0.23+ splits CSS per component), 6 vazirmatn-*.woff2,
# "observer active" in dist/assets/main-*.js
```

First launch of a fresh RTL build needs one-time Gatekeeper approval:
right-click the app → Open → Open (ad-hoc signature; `spctl -a` reports
"rejected" even for the working main app — user approval overrides it).

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
