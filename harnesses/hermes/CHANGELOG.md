# CHANGELOG — RTL patch & kit evolution

## v10 — 2026-11-23 — upstream v0.23.3 (`caafe5389ae`) — the "no more Desktop" rebuild

The installed Hermes was replaced by the new installer (`Hermes-Setup.dmg`,
Tauri bootstrap) and now carries **no "Desktop" in its name**: the product is
plain `Hermes` (id `com.nousresearch.hermes`, `CFBundleName`/`DisplayName`
`Hermes`), and the real working bundle is the checkout's own build at
`~/.hermes/hermes-agent/apps/desktop/release/mac-arm64/Hermes.app`, which
`/Applications/Hermes.app` (the small launcher) starts. Kit renamed to match:
`Hermes-RTL.app`, `hermes-switch`, mirror `hermes-app`.

Build system changes that broke the old kit (all fixed here):
1. **pnpm workspaces, not npm.** The root `preinstall` guard rejects any user
   agent that is not exactly `pnpm/12.15.0` (the pin in `pm/lock.json`).
   `build-rtl.sh` now resolves that exact pnpm — PATH first only when the
   version matches, otherwise it installs it into
   `~/.local/share/hermes-rtl/pnpm-12.15.0/`. A plain `pnpm install` with the
   Homebrew pnpm 12.21.0 is refused by design.
2. **Electron is not unpacked by `pnpm install`** (pnpm blocks dependency build
   scripts), so `pnpm run pack` died with "Electron binary is missing or stale
   and lazy installs are disabled". The kit now runs
   `scripts/build/electron-runtime.mjs` explicitly.
3. **`pnpm run pack`** (= `build.mjs` → vite renderer → electron-builder
   `--dir --publish never`) replaces `npm run pack`; output is still
   `apps/desktop/release/mac-arm64/Hermes.app`.
4. The patch commit on the mirror's local `rtl-build` branch is made with
   `--no-verify`: upstream's pre-commit hook boots the whole `just`/pm toolchain.

Patch changes for the new layout:
- **Observer follows the app's own Text direction setting.** v0.23 ships
  Appearance → Text direction (`auto|rtl|ltr`, key
  `hermes.desktop.textDirection`) and stamps `dir` itself for `rtl`/`ltr`.
  `rtl-direction.ts` now subscribes to `$textDirection` and follows that value;
  presence-based resolution only applies to `auto`.
- Persian detection is now `/\p{Script=Arabic}/u` (lint-clean; the old literal
  range tripped `no-irregular-whitespace`).
- `ul/ol` added to the block selector so Persian lists get right-side bullets
  and indents.
- The observer file is eslint-clean under the repo's config, so the mirror can
  be committed and linted like upstream code.
- `rtl.css` no longer forces a composer font size (upstream now has its own text
  scale setting) and falls back to `var(--dt-font-sans)`.

Verified on the installed bundle (ground truth from `app.asar`): `Vazirmatn`
≥6 + `plaintext` ≥3 across `dist/assets/*.css`, 6 × `vazirmatn-*.woff2`,
`observer active` in `main-*.js`, id `com.nousresearch.hermes.rtl`
(+ helpers), `codesign --verify --deep --strict` OK.

## v9 — 2026-11-08 — upstream v0.23.0 (`2bd378ed1b8`)
Agent v0.22.3 → **v0.23.0** via the in-app update (`hermes update --yes
--gateway`; the finish-update phase rebuilt the desktop bundle at 09:07).
Installed the rebuilt main app by hand to `/Applications/Hermes Desktop.app`
(`_install_rebuilt_macos_bundles`, stamp `2bd378ed1b8d`, id
`com.nousresearch.hermes`, adhoc sign), then rebuilt RTL from the same commit.

Two build requirements changed in v0.23.0:
1. **Node ≥26** (root `engines`). AutoClaw's bundled Node 24 is rejected with
   `EBADENGINE`; use `/opt/homebrew/opt/node@26/bin` (v26.13.0, npm 11.20.0)
   on PATH for both `npm install` and `build-rtl.sh`.
2. The desktop workspace gained a new root dependency (`pele`) and
   `assert-root-install.mjs` fails the build when it is missing — run a full
   root `npm install`; the shallow `@rolldown` check is not enough.

Also: v0.23.0 splits the renderer CSS per component (`dist/assets/main-*.css`,
no more `index-*.css`), so `build-rtl.sh`'s verify step now counts over every
CSS chunk and fails hard if the patch is absent. Verified on the installed
bundle: `Vazirmatn` ×7 + `plaintext` ×3 in `main-*.css`, 6 × `vazirmatn-*.woff2`,
`observer active` in `main-*.js`, id `com.nousresearch.hermes.rtl` (+ 4
helpers), `codesign --verify --deep --strict` OK. Launched through
`hermes-desktop-switch rtl`; gateway ready, no new errors.

## v8 — 2026-10-21 — upstream v0.22.3 (`5b147ab036d`)
Agent v0.21.6+529.g6660547 → **v0.22.3** (`hermes update --yes`; gateway
restarted under launchd). Main Desktop rebuilt by the updater and installed to
`/Applications/Hermes Desktop.app` with upstream's own
`_install_rebuilt_macos_bundles` (ditto → identifier-pinned DR
`com.nousresearch.hermes`).

**Repaired the installed RTL app.** The `/Applications/Hermes Desktop RTL.app`
sitting on disk was *not* a patched build: 0 `vazirmatn-*.woff2`, 0 `Vazirmatn`
CSS refs, no `observer active` in the renderer, and bundle id
`com.nousresearch.hermes` — a plain Hermes build under the RTL name (its stamp
also read `dirty: false`). The rebuild from the same commit as the main app
(`build-rtl.sh --ref 5b147ab036d6`) produced a genuinely patched bundle:
`Vazirmatn` ×7, `plaintext` ×3, 6 × `vazirmatn-*.woff2`, `observer active`,
retagged `com.nousresearch.hermes.rtl` (+ 4 helpers), `codesign --verify
--deep --strict` OK, DR `identifier "com.nousresearch.hermes.rtl"`.

Live proof in the installed app: the renderer logged `[hermes-rtl] paragraph
direction observer active`, and over CDP the real composer answered
`dir=rtl` + `unicode-bidi: normal` + Vazirmatn for `سلام دنیا`, `dir=ltr` for
`Hello world`, `dir` removed when empty. `tests/bidi/run.sh` still prints
`MATRIX OK`.

Two new facts for the next run:
1. `hermes update` refreshes **only** `/Applications/Hermes.app`. The main app
   of this two-app layout lives at `/Applications/Hermes Desktop.app`, so it
   must be installed by hand after every update (see README).
2. Build the RTL from the *same commit the main app is on* — read it with
   `git -C ~/.hermes/hermes-agent rev-parse HEAD` and pass it as `--ref`;
   `origin/main` is usually ahead of the installed stable tag.

Also updated outside this kit: `hermes-swift-mac` (the native "Hermes Agent"
client) was rebased onto upstream `cf6e092` with its two Persian-RTL commits
replayed on top, and its `build.sh` no longer ships an empty
`CFBundleShortVersionString` (the release tags are not ancestors of `main`, so
`git describe` fails and the old `|| echo dev` never fired).

## v7 — 2026-09-29 — survived the new packaging pipeline
Upstream moved desktop identity into `electron-builder.config.cjs` +
`product-identity.cjs`, dropped the `build` field, replaced `prebuild` with
`scripts/build.mjs`, and now rejects `-c.appId`. New `retag-rtl.sh` rewrites
`CFBundleIdentifier` on the finished bundle (main + helpers, roles preserved)
before signing, so the RTL identity stays `com.nousresearch.hermes.rtl` across
rebuilds. `build-rtl.sh` self-heals a dirty mirror, and its cleanup now covers
all four files the applier touches. Also: the stale local proxy in
`~/.hermes/.env` was removed (it broke `hermes update`); github hosts added to
NO_PROXY.

## v6 — 2026-09-04 — dir + unicode-bidi pairing (load-bearing fix)
`dir` alone is ignored under stylesheet `plaintext` (proven in headless
Chrome). Observer now pairs every `dir` with inline `unicode-bidi: normal`.
Added `tests/bidi/` (matrix + runner). This fixed the user-visible "no effect"
report in both messages and composer.

## v5 — 2026-09-04 — composer whole-editor flip
Composer is flat text+`<br>`+chips (no per-line blocks), so the whole editor
flips RTL on any Persian, LTR otherwise, `dir` removed when empty.

## v4 — 2026-09-04 — direction observer for messages
New `rtl-direction.ts`: per-block `dir` for assistant blocks
(`p,li,h1-h6,blockquote,td,th`), whole-span rule for user pre-line spans;
code/fences/tools excluded. Wired via `main.tsx` side-effect import.

## v3 — 2026-09-04 — kit extraction + two-app architecture (base 63279301b)
Patch extracted from fork commits into `rtl-patch/` (anchor-based applier,
no line-number dependence). Established: clean `Hermes Desktop.app` (official
source, self-updating) + `Hermes Desktop RTL.app` (appId-only branding),
`hermes-desktop-switch` guard, proper entitlement-preserving signing.
Documented crash causes: stripped entitlements, helper/binary name mismatch.

## v2 — 2026-08-21 — re-application on v0.20.5 (`fcbd1076a`)
Upstream HUD block collided at end of `styles.css`; resolved keeping both
blocks. Rebuilt + reinstalled; verified in packaged asar.

## v1 — 2026-08 — initial CSS-only patch (base 863e31318, v0.20.0)
6 Vazirmatn faces + 82-line RTL block (font-family, plaintext bidi, LTR code).
Committed in fork (`be3f5eede`); built via `npm run pack`; installed over
`/Applications/Hermes Desktop.app` (single-app era, before the split).

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
