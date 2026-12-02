/**
 * isolate.mjs — rewrite ZCode's path resolvers so one bundle owns all of its state.
 *
 * ## Why this is a source patch and not an environment variable
 *
 * ZCode already reads four environment overrides (`ZCODE_DATA_BASE_DIR`,
 * `ZCODE_DESKTOP_USER_DATA_DIR`, `ZCODE_HOME`, `ZCODE_DESKTOP_APPLICATION_NAME`),
 * and they do work — verified by launching a copy with all four set and watching
 * it create a private `.zcode/v2` and a private `session/` tree. But there is no
 * way to set them for a *double-clicked* app without either `LSEnvironment` (which
 * LaunchServices caches and which cannot be verified from a script) or a shell
 * wrapper in place of the Electron binary (which breaks the code signature seal
 * that Electron's own helper lookup depends on).
 *
 * So each isolated copy gets its root **baked into the archive**. A literal path
 * is deterministic, survives any launch method, and needs no wrapper. An
 * environment override is still honoured first, so a copy can be relocated
 * without rebuilding it.
 *
 * ## What has to move
 *
 * ZCode resolves its state through several independent helpers, all of which
 * bottom out in `$HOME`. Names below are the 3.19.1 bundle's (the minified
 * identifiers move between releases; the semantic names in the `i(fn,"…")`
 * calls are what identify them):
 *
 *   `getDataBaseDir()` → base dir; `.zcode` hangs off it. Feeds
 *             `getAppConfigDir()` = `.zcode/v2`, which holds `credentials.json`
 *             (the signed-in account), `setting.json`, `provider_config.json`
 *             and `tasks-index.sqlite`. Patched through the
 *             `ZCODE_DATA_BASE_DIR` fallback, not the minified variable.
 *   `os()`  → `.zcode/cli` — CLI config, logs, rollout.
 *   `AR()`  → `.zcode/computer-use/run` — Computer-Use helper run logs.
 *   `Vv()`  → `setting.json` home (`resolveUserHomeDir` in settingService).
 *   `tv()`  → the user `AGENTS.md` (`resolveAgentUserInstructionsHomeDir`).
 *   `Qg()`  → plugin manifests (`resolveUserHomeDir` next to `.zcode-plugin`).
 *   `ri()`  → the Computer-Use helper root (`resolveZcodeHome`).
 *   `mo`    → the Electron **userData** folder name. This is the one that carries
 *             the account: cookies, `Local Storage`, `Session Storage` and the
 *             single-instance lock all live there.
 *
 * ## 4.0.0
 *
 * The two `index.js` helpers were renamed (`os`/`AR` → `os`/`xR`) and the home
 * call became `ot(kR(),…)`, where `kR` is `import{homedir as kR}from"node:os"`
 * — un-minified in 4.0.0. Anchoring on the minified name would break on every
 * release, so those two edits anchor on the call *shape* with a regex
 * (`ot(<fn>(),".zcode","cli")`), which survives a rename of the callee while
 * still failing loudly if the surrounding code is reshaped.
 *
 * 4.0.0 also introduces `.zcode/server` (the remote-agent runtime: a node binary
 * plus agent bundles) built from the literal `$HOME/.zcode/server` inside shell
 * wrappers. It is deliberately **not** isolated: it holds downloaded runtimes
 * and code, never an account, and its path is consumed as a shell variable
 * (`ZCODE_SERVER_RUNTIME_ROOT`), so rewriting it would break that contract.
 *
 * ## 4.1.2
 *
 * Every minified resolver moved again (`Vv` → `Qv`, `tv` → `iv`, `Qg` → `nh`,
 * `ri` → `oi`) and the data chunk became `out/main/chunk-TQ7RO2B7.js`. More
 * importantly, a new *early bootstrap* reads `$HOME/.zcode/v2/setting.json` at
 * module load — before `userData` is known — to apply a `dataBaseDir` through
 * `setDataBaseDir`, and separately to read the locale and the Chromium hardware
 * acceleration flag. `setDataBaseDir` wins over the compiled-in fallback, so a
 * custom data base dir set in the original ZCode would otherwise leak into an
 * isolated copy. All three bootstrap readers are therefore pointed at the
 * copy's root as well (`.zcode/v2/setting.json` inside it), which keeps the
 * bootstrap private while still honouring a setting the copy itself wrote.
 *
 * Anchors were generalised once more: the settingService resolver is matched by
 * its `ZCODE_DESKTOP_HOME_DIR` slot, the plugin resolver by the plain-`$HOME`
 * shape plus `i(fn,"resolveUserHomeDir")`, the AGENTS resolver by
 * `i(fn,"resolveAgentUserInstructionsHomeDir")`, and the CLI/Computer-Use joins
 * by the `<join>(<home>(),".zcode",…)` call shape (the `ot`/`it` alias is now
 * captured rather than assumed). Replacement functions receive the matched
 * groups, so renamed identifiers survive the patch.
 *
 * Patching `mo` is what makes simultaneous running possible: Electron keys
 * `requestSingleInstanceLock` off userData, so distinct userData means distinct
 * locks. Without it, launching a second copy just focuses the first one.
 *
 * Every anchor below is matched exactly once and is asserted to match exactly
 * once, so a ZCode release that reshapes these helpers fails the build loudly
 * instead of silently producing a copy that shares the original's account.
 */

import { readEntry, findEntry, walkEntries } from './asar.mjs';

/** Marker written into patched files so a rebuild is idempotent. */
export const ISOLATION_MARKER = 'ZCODE_ISOLATED_ROOT';

/**
 * The main-process chunk that owns the data-dir resolvers. The filename is a
 * content hash and changes with every release, so it is only a fallback:
 * {@link resolveDataChunk} finds the real one by its stable signature.
 */
export const CHUNK_DATA = 'out/main/chunk-TQ7RO2B7.js';
/** The main-process entry that owns the CLI dir and the userData name. */
export const CHUNK_ENTRY = 'out/main/index.js';

/**
 * Find the main-process chunk that owns `getDataBaseDir()` in this archive.
 *
 * `setDataBaseDir` and `ZCODE_WINDOWS_APP_INSTALL_DIR` are declared only in that
 * chunk; `index.js` imports the resolver but does not define it. Returns the
 * known filename when the signature cannot be found, so a reshaped build still
 * fails on the anchors rather than here.
 *
 * @param {import('./asar.mjs').*} handle open archive handle
 */
export function resolveDataChunk(handle) {
  const candidates = [...walkEntries(handle.json)]
    .map((entry) => entry.path)
    .filter((p) => /^out\/main\/[^/]+\.js$/.test(p));
  const hits = candidates.filter((p) => {
    const text = readEntry(handle, p).toString('utf8');
    return text.includes('setDataBaseDir') && text.includes('ZCODE_WINDOWS_APP_INSTALL_DIR');
  });
  if (hits.length === 1) return hits[0];
  if (hits.length === 0 && findEntry(handle.json, CHUNK_DATA)) return CHUNK_DATA;
  throw new Error(
    `isolation: could not identify the data chunk ` +
      `(signature matched ${hits.length} file(s): ${hits.join(', ') || 'none'})`,
  );
}

/**
 * Read the isolated root at runtime, falling back to the baked literal.
 *
 * `root` is a JSON string literal, e.g. `"/tmp/example-user/Library/Application Support/ZCode-RTL-1"`.
 */
const rootExpr = (root) => `(process.env.${ISOLATION_MARKER}?.trim()||${root})`;

/**
 * The edits that turn a shared copy into an isolated one.
 *
 * Each entry is `{ file, find, replace, why }`. `find` must occur exactly once in
 * that file; `planIsolation` enforces it.
 *
 * @param {string} root absolute path of the copy's private state root
 * @param {string} scheme the copy's deep-link scheme
 */
export function isolationEdits(root, scheme) {
  const R = JSON.stringify(root);
  const root_ = rootExpr(R);

  return [
    /* ── the base dir: `.zcode` and everything under it ───────────────────── */
    /* Anchor on the env fallback rather than the minified variable name: the
       shipped `ZCODE_DATA_BASE_DIR` slot is null, so making its fallback the
       copy root moves `getDataBaseDir()` without touching the home chain. */
    {
      file: CHUNK_DATA,
      why: 'getDataBaseDir() data-base-dir fallback → .zcode/v2 (credentials, settings, provider config, task index)',
      find: 'process.env.ZCODE_DATA_BASE_DIR?.trim()||null',
      replace: `process.env.ZCODE_DATA_BASE_DIR?.trim()||${root_}`,
    },

    /* ── setting.json ─────────────────────────────────────────────────────── */
    /* The minified function names move with every release (Vv in 3.19.1, Qv in
       4.1.2), so anchor on the resolver's *shape* around the stable
       `ZCODE_DESKTOP_HOME_DIR` slot and preserve whatever names the build uses. */
    {
      file: CHUNK_DATA,
      why: 'resolveUserHomeDir() (settingService) home → setting.json',
      find: /function ([A-Za-z_$][\w$]*)\(\)\{let e=process\.env\.ZCODE_DESKTOP_HOME_DIR\?\.trim\(\)\|\|process\.env\.HOME\?\.trim\(\)\|\|process\.env\.USERPROFILE\?\.trim\(\);return e&&e\.length>0\?e:([A-Za-z_$][\w$]*)\(\)\}/,
      replace: (_, name, fallback) =>
        `function ${name}(){let e=process.env.ZCODE_DESKTOP_HOME_DIR?.trim()||${root_};return e&&e.length>0?e:${fallback}()}`,
    },

    /* ── user AGENTS.md ───────────────────────────────────────────────────── */
    {
      file: CHUNK_DATA,
      why: 'resolveAgentUserInstructionsHomeDir() home → user AGENTS.md',
      find: /function ([A-Za-z_$][\w$]*)\(e=process\.env\)\{let t=e\.HOME\?\.trim\(\)\|\|e\.USERPROFILE\?\.trim\(\);return t&&t\.length>0\?t:([A-Za-z_$][\w$]*)\(\)\}i\(\1,"resolveAgentUserInstructionsHomeDir"\)/,
      replace: (_, name, fallback) =>
        `function ${name}(e=process.env){let t=e.ZCODE_DESKTOP_HOME_DIR?.trim()||e.${ISOLATION_MARKER}?.trim()||${R};return t&&t.length>0?t:${fallback}()}i(${name},"resolveAgentUserInstructionsHomeDir")`,
    },

    /* ── plugin manifests ─────────────────────────────────────────────────── */
    /* Two `resolveUserHomeDir` functions exist; the settingService one is
       identified by its `ZCODE_DESKTOP_HOME_DIR` slot, this one by the plain
       `$HOME` shape and its trailing semantic name. */
    {
      file: CHUNK_DATA,
      why: 'resolveUserHomeDir() (plugin manifests) home → .zcode-plugin / .zcode/v2',
      find: /function ([A-Za-z_$][\w$]*)\(\)\{let e=process\.env\.HOME\?\.trim\(\)\|\|process\.env\.USERPROFILE\?\.trim\(\);return e&&e\.length>0\?e:([A-Za-z_$][\w$]*)\(\)\}i\(\1,"resolveUserHomeDir"\)/,
      replace: (_, name, fallback) =>
        `function ${name}(){let e=process.env.${ISOLATION_MARKER}?.trim()||${R};return e&&e.length>0?e:${fallback}()}i(${name},"resolveUserHomeDir")`,
    },

    /* ── Computer-Use helper root ─────────────────────────────────────────── */
    {
      file: CHUNK_DATA,
      why: 'resolveZcodeHome() → Computer-Use helper install root',
      find: /function ([A-Za-z_$][\w$]*)\(e\)\{return e\.ZCODE_HOME\?\.trim\(\)\|\|\(e\.HOME\?\.trim\(\)\?([A-Za-z_$][\w$]*)\(e\.HOME\.trim\(\),".zcode"\):null\)\}/,
      /* Bake the root as a literal too: `e` is `process.env`, and a copy is
         launched by double-click, so the marker env var is never set. */
      replace: (_, name, join) =>
        `function ${name}(e){return ${join}(e.ZCODE_HOME?.trim()||e.${ISOLATION_MARKER}?.trim()||${R},".zcode")}`,
    },

    /* ── early bootstrap readers ──────────────────────────────────────────── */
    /* 4.1.2 reads `.zcode/v2/setting.json` from `$HOME` at module load, before
       `userData` (and therefore before the copy's profile) exists: the file's
       `dataBaseDir` is applied through `setDataBaseDir`, which wins over the
       compiled-in fallback. Left alone, a custom data base dir set in the
       original ZCode would leak into every isolated copy. Point all three
       readers at this copy's root so the bootstrap stays inside the profile. */
    {
      file: CHUNK_ENTRY,
      why: 'resolveBootstrapSettingsFile() home → early dataBaseDir bootstrap',
      find: /function ([A-Za-z_$][\w$]*)\(e=([A-Za-z_$][\w$]*)\(\)\)\{return ([A-Za-z_$][\w$]*)\(e,"\.zcode","v2","setting\.json"\)\}i\(\1,"resolveBootstrapSettingsFile"\)/,
      replace: (_, name, _home, join) =>
        `function ${name}(e=${root_}){return ${join}(e,".zcode","v2","setting.json")}i(${name},"resolveBootstrapSettingsFile")`,
    },
    {
      file: CHUNK_ENTRY,
      why: 'resolveChromiumHardwareAccelerationSettingsFile() home → early settings bootstrap',
      find: /function ([A-Za-z_$][\w$]*)\(e=([A-Za-z_$][\w$]*)\(\)\)\{return ([A-Za-z_$][\w$]*)\(e,"\.zcode","v2","setting\.json"\)\}i\(\1,"resolveChromiumHardwareAccelerationSettingsFile"\)/,
      replace: (_, name, _home, join) =>
        `function ${name}(e=${root_}){return ${join}(e,".zcode","v2","setting.json")}i(${name},"resolveChromiumHardwareAccelerationSettingsFile")`,
    },
    {
      file: CHUNK_ENTRY,
      why: 'resolveBootstrapHomeDir() home → early application-locale bootstrap',
      find: /function ([A-Za-z_$][\w$]*)\(\)\{let e=process\.env\.ZCODE_DESKTOP_HOME_DIR\?\.trim\(\)\|\|process\.env\.HOME\?\.trim\(\)\|\|process\.env\.USERPROFILE\?\.trim\(\);return e&&e\.length>0\?e:([A-Za-z_$][\w$]*)\(\)\}i\(\1,"resolveBootstrapHomeDir"\)/,
      replace: (_, name, fallback) =>
        `function ${name}(){let e=process.env.ZCODE_DESKTOP_HOME_DIR?.trim()||${root_};return e&&e.length>0?e:${fallback}()}i(${name},"resolveBootstrapHomeDir")`,
    },

    /* ── the CLI directory ────────────────────────────────────────────────── */
    /* Anchor on the call shape, not the callee names: `<join>(<home>(),".zcode",
       "cli")` was `ot(PR(),…)` in 3.19.1, `ot(kR(),…)` in 4.0.0 and
       `it(Rk(),…)` in 4.1.2, and the join/homedir aliases change with it. */
    {
      file: CHUNK_ENTRY,
      why: 'getZCodeCliDir() home → .zcode/cli (CLI config, logs, rollout)',
      find: /([A-Za-z_$][\w$]*)\([A-Za-z_$][\w$]*\(\),".zcode","cli"\)/,
      replace: (_, join) =>
        `${join}(process.env.${ISOLATION_MARKER}?.trim()||${R},".zcode","cli")`,
    },

    /* ── Computer-Use helper run directory ────────────────────────────────── */
    {
      file: CHUNK_ENTRY,
      why: 'getCuaHelperRunDir() home → .zcode/computer-use/run',
      find: /([A-Za-z_$][\w$]*)\([A-Za-z_$][\w$]*\(\),".zcode","computer-use","run"\)/,
      replace: (_, join) =>
        `${join}(process.env.${ISOLATION_MARKER}?.trim()||${R},".zcode","computer-use","run")`,
    },

    /* ── the Electron userData name: this is the account ──────────────────── */
    /* Insert the copy name immediately after the app-name env override, so the
       fallback expression that follows (whose minified names change) is never
       evaluated: `env ?? "ZCode-RTL-N" ?? (…)`. */
    {
      file: CHUNK_ENTRY,
      why: 'application-name fallback → userData folder (cookies, session, single-instance lock)',
      find: 'ZCODE_DESKTOP_APPLICATION_NAME")??(',
      replace: `ZCODE_DESKTOP_APPLICATION_NAME")??${JSON.stringify(root.split('/').pop())}??(`,
    },

    /* ── the deep-link scheme ─────────────────────────────────────────────── */
    /* The scheme is a hardcoded literal, not read from Info.plist, so every copy
       would otherwise register `zcode://` and only the last one launched would
       win it. Pinning a per-copy scheme keeps `open zcode-rtl-2://…` unambiguous. */
    {
      file: CHUNK_ENTRY,
      why: 'deep-link scheme → per-copy protocol so copies do not fight over zcode://',
      find: 'let r="zcode";if(process.defaultApp',
      replace: `let r=${JSON.stringify(scheme)};if(process.defaultApp`,
    },
  ];
}

/**
 * How many times `find` occurs in `source`. `find` is a literal string or a
 * RegExp; a regex is counted with the `g` flag regardless of how it is written.
 */
export function countOccurrences(source, find) {
  if (find instanceof RegExp) {
    const flags = find.flags.includes('g') ? find.flags : `${find.flags}g`;
    return (source.match(new RegExp(find.source, flags)) ?? []).length;
  }
  return source.split(find).length - 1;
}

/**
 * Replace the single occurrence of `find`.
 *
 * A string replacement is a *literal*: `$1` / `$&` in it are not interpreted,
 * because the replacement is generated code that may contain `$`. A function
 * replacement is called with the regex match arguments (`match, ...groups`), so
 * an anchor can preserve minified identifiers that change between releases.
 */
export function replaceOnce(source, find, replace) {
  const build = typeof replace === 'function' ? replace : () => replace;
  if (find instanceof RegExp) {
    const flags = find.flags.includes('g') ? find.flags : `${find.flags}g`;
    let done = false;
    return source.replace(new RegExp(find.source, flags), (...args) => {
      if (done) return '';
      done = true;
      return build(...args);
    });
  }
  return source.replace(find, (...args) => build(...args));
}

/**
 * Plan the isolation edits against an archive.
 *
 * Returns the `replace` map for {@link rewriteAsar} plus a per-edit report. A
 * missing or duplicated anchor is a hard error: it means the app changed shape
 * and the copy would silently share the original's profile.
 *
 * @param {import('./asar.mjs').*} handle open archive handle
 * @param {string} root absolute private-state root
 * @param {string} scheme the copy's deep-link scheme
 */
export function planIsolation(handle, root, scheme) {
  const replace = new Map();
  const applied = [];
  const cache = new Map();
  const dataChunk = resolveDataChunk(handle);

  const read = (file) => {
    if (!cache.has(file)) {
      if (!findEntry(handle.json, file)) {
        throw new Error(`isolation: expected main-process file is missing: ${file}`);
      }
      cache.set(file, readEntry(handle, file).toString('utf8'));
    }
    return cache.get(file);
  };

  for (const edit of isolationEdits(root, scheme)) {
    const file = edit.file === CHUNK_DATA ? dataChunk : edit.file;
    const source = read(file);
    const occurrences = countOccurrences(source, edit.find);
    if (occurrences !== 1) {
      throw new Error(
        `isolation anchor matched ${occurrences}× (expected 1) in ${file}: ${edit.why}\n` +
          `  anchor: ${String(edit.find).slice(0, 120)}`,
      );
    }
    cache.set(file, replaceOnce(source, edit.find, edit.replace));
    applied.push({ file, why: edit.why });
  }

  for (const [file, text] of cache) replace.set(file, Buffer.from(text, 'utf8'));
  return { replace, applied };
}

/** Every JavaScript file in the main process, in archive order. */
function mainJsFiles(handle) {
  return [...walkEntries(handle.json)]
    .map((entry) => entry.path)
    .filter((p) => /^out\/main\/.*\.js$/.test(p));
}

/** True when an archive already carries this repository's isolation patch. */
export function isIsolated(handle) {
  try {
    return mainJsFiles(handle).some((file) =>
      readEntry(handle, file).toString('utf8').includes(ISOLATION_MARKER),
    );
  } catch {
    return false;
  }
}

/**
 * Read back the root a built archive is pinned to, for verification.
 *
 * @returns {string | null} the baked literal, or null when the copy is shared
 */
export function readIsolatedRoot(handle) {
  for (const file of mainJsFiles(handle)) {
    const text = readEntry(handle, file).toString('utf8');
    if (!text.includes(ISOLATION_MARKER)) continue;
    const match = text.match(
      new RegExp(`process\\.env\\.${ISOLATION_MARKER}\\?\\.trim\\(\\)\\|\\|("(?:[^"\\\\]|\\\\.)*")`),
    );
    if (!match) continue;
    try {
      return JSON.parse(match[1]);
    } catch {
      return null;
    }
  }
  return null;
}
