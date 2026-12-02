# TROUBLESHOOTING — every failure met so far, and its fix

## pnpm installs: `This repository installs with pnpm 12.15.0 (pm/lock.json)`
v0.23+ pins pnpm in `pm/lock.json` and the root `preinstall` guard rejects any
other user agent — including a newer pnpm (`12.21.0` on this machine) and npm.
`build-rtl.sh` resolves the pin itself (installs it under
`~/.local/share/hermes-rtl/pnpm-<pin>/` when PATH has a different version); if
you install by hand, use that binary with `--frozen-lockfile`.

## Pack fails: `Electron binary is missing or stale and lazy installs are disabled`
pnpm skips dependency build scripts by default, so `electron/install.js` never
ran and `electron/dist` is absent. Fix (what `build-rtl.sh` does):
```bash
cd <mirror> && node scripts/build/electron-runtime.mjs --source "$PWD"
```
It unpacks the lock-pinned Electron (44.x) from the local cache.

## RTL app crashes instantly (EXC_BREAKPOINT / SIGTRAP in ElectronMain, ~60ms)
Two distinct causes, same symptom. Diagnose via the crash log (Thread 0 =
`ElectronMain`) plus these checks:
1. **Stripped entitlements.** A plain `codesign --force --deep --sign -`
   removes electron-builder's entitlements → V8/JIT dies under the hardened
   runtime. NEVER sign that way. Always sign via hermes' own
   `_desktop_macos_local_codesign` (inside-out order, entitlement plists,
   identifier-pinned DR) from `hermes_cli.main_desktop`.
   Verify: `codesign --verify --deep --strict <app>` must pass.
2. **Helper/binary name mismatch.** Overriding `executableName` renames the
   Helper `.app`s but NOT the main binary → Electron can't find
   `Hermes Helper.app` → aborts. Check: `Contents/MacOS/` binary name must
   match `Contents/Frameworks/Hermes Helper*.app`. Fix: never set
   `executableName`; keep all internal names `Hermes`; rename only the outer
   `.app` dir post-build (signature-safe). `build-rtl.sh` has a guard for this.

## RTL has no visible effect (renders like main)
Three checks, in order:
1. The pairing rule: `dir` without `unicode-bidi: normal` is neutered by the
   stylesheet `plaintext`. `tests/bidi/run.sh` must print `MATRIX OK`.
2. The reader picked a Text direction (Appearance → Text direction) other than
   `auto` — the observer deliberately follows that choice.
3. The module didn't ship: extract the installed asar and grep `dist/assets`
   for `observer active` (else check the `main.tsx` import + rebuild).
Remember the composer needs actual Persian typed to flip; pure-English stays
LTR by design.

## Gatekeeper blocks launch ("rejected" / won't open)
One-time approval: right-click the app → Open → Open. Note `spctl -a` reports
`rejected` even for the long-working main app — user approval overrides
assessment, so that output alone is not a diagnosis.

## Rebuilding from scratch (dirty mirror / interrupted run)
`build-rtl.sh` resets the mirror itself (`checkout -B rtl-build <ref>` +
`reset --hard` + `clean -fd apps/desktop/src`), so no manual cleanup is needed.
The patch lives as a commit on the local `rtl-build` branch; upstream `main`
stays pure:
```bash
R=$HOME/hermes-app
git -C "$R" log --oneline -1        # hermes-rtl: … (patch commit)
git -C "$R" checkout -q --force -B rtl-build main && git -C "$R" reset -q --hard main
git -C "$R" status --short          # empty -> patch gone
```
The applier touches FIVE things: `styles.css`, `main.tsx` (import),
`src/fonts/vazirmatn-*.woff2` (6), `src/rtl-direction.ts`.

## Build fails in `write-build-stamp.mjs` / `scripts/build.mjs`
Usually a stale `node_modules` after an upstream pipeline change. Fix:
`pnpm install --frozen-lockfile` at the repo root with the pinned pnpm, then
`cd apps/desktop && pnpm run build` to see the real error.

## Sign step: `ImportError: cannot import name …`
The signer moved `hermes_cli.main` → `hermes_cli.main_desktop` (~v0.21); the
kit imports from `hermes_cli.main_desktop` only. If that fails, locate it:
`grep -rn "def _desktop_macos_local_codesign" ~/.hermes/hermes-agent/`.

## Pack fails: missing `@rolldown/plugin-babel` (or similar)
Stale `node_modules` after upstream moved. Fix: `pnpm install --frozen-lockfile`
at the repo root (`build-rtl.sh` only installs when `node_modules` is absent).

## `Argument is not admitted by prepared packaging: -c.appId=…`
Upstream (Sept 2026) moved packaging identity into
`electron-builder.config.cjs` / `product-identity.cjs` and validates CLI args
(`scripts/prepared-packaging.mjs`). Only `extraMetadata.{version,shortVersion,
shortVersionWindows}`, `directories.output` and `mac.identity` are admitted.
Do NOT force identity through electron-builder: use `retag-rtl.sh` (applied by
`build-rtl.sh` before signing).

## `Commit build identity does not match the checkout HEAD`
`HERMES_BUILD_COMMIT` was set to a fixed id. Upstream requires it to equal the
real HEAD, because a "commit build" is *identified* by its commit. That is also
why we don't use that mechanism: it would change appId, code signature, TCC
grants and the userData folder on every rebuild. Keep the stable id in
`retag-rtl.sh` / `APP_ID`.

## Both variants running at once
Electron's single-instance lock + the shared profile normally prevent it; if
someone double-clicked both `.app`s anyway, run `hermes-switch main|rtl`.
The script matches full bundle paths (`…/mac-arm64/Hermes.app/Contents/MacOS/
Hermes` vs `…/Hermes-RTL.app/Contents/MacOS/Hermes`) because the short name is
a substring trap.

## Main app starts showing RTL styling
It didn't get patched — upstream absorbs bidi handling natively over time
(e.g. #44150 in v0.21.0, Arabic `RTL_LOCALES` and the Text direction setting in
v0.23). Ground truth: extract its asar; zero `Vazirmatn` refs + zero
`vazirmatn-*.woff2` = clean. Only the font + presence-based direction remain
RTL-exclusive (see README §What the patch adds).

## Upstream moved on (main app self-updated)
```bash
hermes update --yes                                  # agent + main rebuild
harnesses/hermes/build-rtl.sh  # RTL from the new HEAD
hermes-switch rtl
```
`build-rtl.sh` defaults `--ref` to `~/.hermes/hermes-agent` HEAD, i.e. exactly
the commit the main app now runs.

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../AUTHORS.md)
