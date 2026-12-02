# Profile isolation

How `ZCode-RTL-1 … -5` each own their profile, their account and their process, so
all five can run at once.

Read alongside [`src/isolate.mjs`](../src/isolate.mjs) and
[`src/variants.mjs`](../src/variants.mjs).

## The goal

`ZCode-RTL` is a *translation* of the original: same profile, same account, Persian
text. The numbered copies are *separate installations*: each one can be signed in
to a different account, and all of them can run simultaneously.

That needs three things separated, not one:

| what | why it must differ | where it lives |
| --- | --- | --- |
| Electron **userData** | cookies/session = the signed-in account, and `requestSingleInstanceLock` is keyed off it | `Application Support/<name>/session` |
| the **`.zcode` root** | `credentials.json`, `setting.json`, `provider_config.json`, `tasks-index.sqlite` | `Application Support/<name>/.zcode` |
| the **deep-link scheme** | otherwise every copy registers `zcode://` and only one wins | `zcode-rtl-N://` |

## Why the paths are baked in, not set by the environment

ZCode already reads four environment overrides, and they work. Verified by
launching a copy with all four set:

```bash
ZCODE_DATA_BASE_DIR=/tmp/probe/data \
ZCODE_DESKTOP_USER_DATA_DIR=/tmp/probe/userdata \
ZCODE_HOME=/tmp/probe/home \
ZCODE_DESKTOP_APPLICATION_NAME=ZCodeIsolationProbe \
  /Applications/ZCode-RTL.app/Contents/MacOS/ZCode
```

Result: a private `data/.zcode/v2` tree and a private `userdata/session` tree, and
nothing written to `~/.zcode` or `Application Support/ZCode`. So the hooks are real.

But there is no reliable way to set them for a **double-clicked** app:

- `LSEnvironment` in `Info.plist` is the documented mechanism, and it does exist in
  ZCode's plist already (`MallocNanoZone = 0`). It is cached by LaunchServices and
  cannot be verified from a script without a working `open` round-trip, so relying
  on it would mean shipping an unverified assumption.
- A shell **wrapper** in place of `Contents/MacOS/ZCode` breaks the code-signature
  seal that Electron's own helper lookup depends on; the app dies with
  *"Unable to find helper app"* or a dyld team-id mismatch.

A literal path inside the archive has neither problem: it is deterministic, works
under any launch method (`open`, Finder, `launchd`, direct exec), and needs no
wrapper. So each isolated copy gets its root **baked into the main-process code**,
with the environment override still checked first:

```js
(process.env.ZCODE_ISOLATED_ROOT?.trim() || "/tmp/example-user/Library/Application Support/ZCode-RTL-1")
```

That keeps a copy relocatable without a rebuild, while making the default correct
with no environment at all.

## What has to move

ZCode resolves its state through several independent helpers, all of which bottom
out in `$HOME`. Every one of them has to be redirected, or the copy leaks state
back into the original profile.

| helper (3.19.1) | resolves | holds |
| --- | --- | --- |
| `getDataBaseDir()` | base dir; `.zcode` hangs off it | feeds `getAppConfigDir()` = `.zcode/v2` |
| `getAppConfigDir()` | `.zcode/v2` | `credentials.json`, `setting.json`, `provider_config.json`, `tasks-index.sqlite` |
| `getZCodeCliDir()` (`os`) | `.zcode/cli` | CLI config, logs, rollout |
| `getCuaHelperRunDir()` (`AR`) | `.zcode/computer-use/run` | Computer-Use helper run logs |
| `resolveUserHomeDir()` (`Vv`) | home for `setting.json` | settings |
| `resolveAgentUserInstructionsHomeDir()` (`tv`) | home for the user `AGENTS.md` | agent instructions |
| `resolveUserHomeDir()` (`Qg`) | home for plugin manifests | `.zcode-plugin/plugin.json` |
| `resolveZcodeHome()` (`ri`) | `ZCODE_HOME` → Computer-Use helper root | helper install |
| `mo` | the Electron **userData folder name** | cookies, session, single-instance lock |

`mo` is the one that carries the account and the lock. It is a plain string
expression in `out/main/index.js`:

```js
var mo = pi("ZCODE_DESKTOP_APPLICATION_NAME") ?? (di ? "ZCode Dev" : jd ? "ZCode Preview" : "ZCode")
```

so an isolated copy rewrites the final fallback to its own name, and Electron then
computes `appData/<name>` as userData — a different folder, a different cookie jar,
a different lock.

## The nine edits

`isolationEdits(root, scheme)` returns them; `planIsolation` asserts each anchor
occurs **exactly once** before writing.

| # | file | anchor → replacement | effect |
| --- | --- | --- | --- |
| 1 | data chunk | `ZCODE_DATA_BASE_DIR?.trim()\|\|null` → `…\|\|<root>` | `getDataBaseDir()` data-base-dir fallback |
| 2 | same | `Vv()` HOME chain → `<root>` | `setting.json` |
| 3 | same | `tv()` HOME chain → `<root>` | user `AGENTS.md` |
| 4 | same | `Qg()` HOME chain → `<root>` | plugin manifests |
| 5 | same | `ri()` gains a `<root>/.zcode` branch | Computer-Use root |
| 6 | `out/main/index.js` | `os()` `homedir()` → `<root>` | `.zcode/cli` |
| 7 | same | `AR()` `homedir()` → `<root>` | `.zcode/computer-use/run` |
| 8 | same | `mo` app-name `??` gains `"<name>"` | **userData = the account** |
| 9 | same | `dP()` `let r="zcode"` → `let r="<scheme>"` | deep-link scheme |

The data chunk's filename (`chunk-2BVCDB7Q.js` in 3.19.1) is a build hash. It is
no longer hardcoded: `resolveDataChunk()` finds it by the `setDataBaseDir` /
`ZCODE_WINDOWS_APP_INSTALL_DIR` signature, with `CHUNK_DATA` only as a fallback.
The anchors themselves still fail loudly when ZCode reshapes a resolver.

## What is deliberately *not* patched

- **Renderer documents** — isolation is main-process only. The RTL payload is the
  only thing that touches `out/renderer/`.
- **`CFBundleExecutable`** — `Contents/MacOS/ZCode` is the Electron entry point.
  Renaming it breaks the bundle. The process title is set at runtime from `fn`, so
  each copy still shows its own name in Activity Monitor.
- **`HOME` itself** — never changed. Some code paths (Claude/Codex session import)
  read `process.env.HOME` directly and are meant to see the real home.

## Verification

`tools/verify-asar.mjs` asserts, for an isolated copy:

```
✔ isolated: profile root is baked in
✔ isolated: profile root matches the bundle name
✔ isolated: userData folder is not the original "ZCode"
✔ isolated: deep-link scheme is per-copy
✔ isolated: deep-link scheme matches Info.plist
```

and for the shared copy, that no root is baked in.

Runtime proof (all five at once):

```bash
for i in 1 2 3 4 5; do
  "/Applications/ZCode-RTL-$i.app/Contents/MacOS/ZCode" >/tmp/live-$i.log 2>&1 &
  sleep 6
done
sleep 20
ps ax -o pid=,command= | grep -E 'ZCode-RTL-[0-9]' | grep -v Helper
```

Five distinct main processes, each with its own
`Application Support/ZCode-RTL-N` open. Confirmed on ZCode 3.17.2 and rebuilt on
3.18.2 and 3.19.1.

## Moving or resetting a copy

The profile is one folder, so it moves and resets as a unit:

```bash
# reset copy 3 to a fresh, signed-out state
mv "~/Library/Application Support/ZCode-RTL-3" ~/Desktop/rtl3-backup

# relocate a copy without rebuilding (env override wins over the baked path)
ZCODE_ISOLATED_ROOT=/Volumes/External/rtl3 \
  /Applications/ZCode-RTL-3.app/Contents/MacOS/ZCode
```

Deleting the folder signs that copy out and clears its settings; the app recreates
it on next launch. The original's profile is never touched by any of this.

---

Developer: **Mehdi Ravanbakhsh** — [AUTHORS.md](../../../AUTHORS.md)
