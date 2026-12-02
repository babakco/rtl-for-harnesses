#!/usr/bin/env node
/**
 * zcode-rtl-patch — build the RTL/Vazirmatn ZCode family from the installed `ZCode.app`.
 *
 * Two kinds of copy, both rebuilt from the pristine original every time:
 *
 *   ZCode-RTL          RTL + Vazirmatn, reading the *original* ZCode profile.
 *   ZCode-RTL-1 … -5   RTL + Vazirmatn, each owning its own profile, so each can
 *                      be signed in to a different account and all can run at
 *                      the same time without sharing a lock, a task index or a
 *                      credentials file.
 *
 *   zcode-rtl-patch                       build and install the whole family
 *   zcode-rtl-patch --variants shared     only ZCode-RTL
 *   zcode-rtl-patch --variants isolated   only ZCode-RTL-1 … -5
 *   zcode-rtl-patch --variants 2,4        only ZCode-RTL-2 and ZCode-RTL-4
 *   zcode-rtl-patch --dry-run             report exactly what would change
 *   zcode-rtl-patch --no-install          build into ./build and stop
 *   zcode-rtl-patch --inspect             dump the source archive's RTL facts
 *   zcode-rtl-patch --rebuild-font        regenerate the bundled Vazirmatn WOFF2
 *
 * Options: --source <app> --install-root <dir> --keep-stage
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { readAsar, closeAsar, rewriteAsar, headerDigestFromJson } from '../src/asar.mjs';
import { planEdits, RTL_CSS, RTL_JS, RTL_FONT, rendererDocuments } from '../src/patch-app.mjs';
import { planIsolation, isIsolated, readIsolatedRoot, ISOLATION_MARKER } from '../src/isolate.mjs';
import { DEFAULT_VARIANTS, describeVariant, selectVariants } from '../src/variants.mjs';
import {
  copyBundle,
  hasCommand,
  readFuseWire,
  readPlist,
  renameHelpers,
  run,
  setPlist,
  signBundle,
  FUSE_ENABLE_ASAR_INTEGRITY,
} from '../src/bundle.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(HERE, 'build');
const STAGE = path.join(BUILD, 'stage');
const SKIP_WALK = new Set(['build', 'node_modules', '.git', '.freebuff']);

const c = {
  ok: (s) => `\u001b[1;36m==>\u001b[0m ${s}`,
  warn: (s) => `\u001b[1;33m[!]\u001b[0m ${s}`,
  die: (s) => `\u001b[1;31m[x]\u001b[0m ${s}`,
  dim: (s) => `\u001b[2m${s}\u001b[0m`,
};

function parseArgs(argv) {
  const opts = {
    source: '/Applications/ZCode.app',
    installRoot: '/Applications',
    variants: 'all',
    install: true,
    dryRun: false,
    inspect: false,
    rebuildFont: false,
    keepStage: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${arg} requires a value`);
      return value;
    };
    switch (arg) {
      case '--source': opts.source = path.resolve(next()); break;
      case '--install-root': opts.installRoot = path.resolve(next()); break;
      case '--variants': opts.variants = next(); break;
      case '--no-install': opts.install = false; break;
      case '--dry-run': opts.dryRun = true; opts.install = false; break;
      case '--inspect': opts.inspect = true; break;
      case '--rebuild-font': opts.rebuildFont = true; break;
      case '--keep-stage': opts.keepStage = true; break;
      case '--json': opts.json = true; break;
      case '-h':
      case '--help': opts.help = true; break;
      default: throw new Error(`unknown option: ${arg}`);
    }
  }
  return opts;
}

/* The repository's `runtime/` directory mirrors the in-archive layout of
   `out/renderer/`, so the CSS's relative `./fonts/…` URL works in both. */
const payloadPaths = () => ({
  css: path.join(HERE, 'runtime', 'rtl.css'),
  js: path.join(HERE, 'runtime', 'rtl.js'),
  font: path.join(HERE, 'runtime', 'fonts', 'vazirmatn-var.woff2'),
});

function walkFiles(dir, base = dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (base === HERE && SKIP_WALK.has(name)) continue;
    const full = path.join(dir, name);
    const stat = fs.lstatSync(full);
    if (stat.isDirectory()) walkFiles(full, base, out);
    else out.push(path.relative(HERE, full));
  }
  return out;
}

function readPayload() {
  const p = payloadPaths();
  for (const key of Object.keys(p)) {
    if (!fs.existsSync(p[key])) {
      throw new Error(`missing payload file ${p[key]}; run \`git lfs\`/vendor step or --rebuild-font`);
    }
  }
  return { css: fs.readFileSync(p.css), js: fs.readFileSync(p.js), font: fs.readFileSync(p.font) };
}

function rebuildFont() {
  const sources = [
    path.join(process.env.HOME || '', 'Library/Fonts/Vazirmatn[wght].ttf'),
    '/Library/Fonts/Vazirmatn[wght].ttf',
  ];
  const ttf = sources.find((candidate) => fs.existsSync(candidate));
  if (!ttf) return { rebuilt: false, reason: 'Vazirmatn variable TTF not found on this system' };
  const dest = payloadPaths().font;
  try {
    run('python3', [path.join(HERE, 'tools', 'make-font.py'), ttf, dest]);
    return { rebuilt: true, from: ttf, bytes: fs.statSync(dest).size };
  } catch (error) {
    return { rebuilt: false, reason: error.message };
  }
}

function inspect(source, sourceAsar, fuse) {
  const handle = readAsar(sourceAsar);
  try {
    const docs = rendererDocuments(handle);
    return {
      app: source,
      bundleId: readPlist(path.join(source, 'Contents', 'Info.plist'), 'CFBundleIdentifier'),
      version: readPlist(path.join(source, 'Contents', 'Info.plist'), 'CFBundleShortVersionString'),
      build: readPlist(path.join(source, 'Contents', 'Info.plist'), 'CFBundleVersion'),
      name: readPlist(path.join(source, 'Contents', 'Info.plist'), 'CFBundleName'),
      plistAsarHash: readPlist(
        path.join(source, 'Contents', 'Info.plist'),
        'ElectronAsarIntegrity:Resources/app.asar:hash',
      ),
      headerDigest: headerDigestFromJson(handle.jsonBuf),
      asarBytes: handle.fileSize,
      jsonLen: handle.jsonLen,
      dataStart: handle.dataStart,
      rendererDocuments: docs,
      alreadyIsolated: isIsolated(handle),
      fuse: fuse && {
        version: fuse.version,
        count: fuse.length,
        states: fuse.states,
        asarIntegrityValidation: fuse.states[FUSE_ENABLE_ASAR_INTEGRITY] === '1',
      },
    };
  } finally {
    closeAsar(handle);
  }
}

/**
 * Build one copy from the pristine source into `dest`.
 *
 * Always a fresh copy of the source, so the result is a deterministic function of
 * (source, payload, variant) and re-running after a ZCode update is the workflow.
 */
async function buildVariant({ variant, opts, sourceFacts, payload }) {
  const { name, bundleId, scheme, stateRoot } = variant;
  const destApp = opts.install ? variant.appPath : path.join(STAGE, `${name}.app`);

  process.stdout.write('\n' + c.ok(`${name}`) + (variant.isolated ? c.dim('  (isolated profile)') : c.dim('  (shared profile)')) + '\n');

  /* ── 1. copy the pristine bundle ───────────────────────────────────────── */
  const stagedApp = path.join(STAGE, `${name}.app`);
  copyBundle(opts.source, stagedApp);

  /* ── 2. patch app.asar: RTL payload, then isolation ────────────────────── */
  const stagedAsar = path.join(stagedApp, 'Contents', 'Resources', 'app.asar');
  let handle = readAsar(stagedAsar);
  let rtlPlan;
  try {
    rtlPlan = planEdits(handle, payload);
  } finally {
    closeAsar(handle);
  }

  const replace = new Map(rtlPlan.replace);
  const add = new Map(rtlPlan.add);
  let isolationApplied = [];

  if (variant.isolated) {
    handle = readAsar(stagedAsar);
    let isoPlan;
    try {
      isoPlan = planIsolation(handle, stateRoot, scheme);
    } finally {
      closeAsar(handle);
    }
    /* Isolation rewrites main-process files the RTL pass never touches, so the
       two maps cannot collide; assert it rather than assume it. */
    for (const key of isoPlan.replace.keys()) {
      if (replace.has(key)) throw new Error(`isolation and RTL both replace ${key}`);
      replace.set(key, isoPlan.replace.get(key));
    }
    isolationApplied = isoPlan.applied;
  }

  if (replace.size === 0 && add.size === 0) {
    throw new Error(`${name}: nothing to patch`);
  }

  const result = await rewriteAsar(stagedAsar, { replace, add });
  process.stdout.write(
    c.ok(
      `  app.asar      : ${rtlPlan.changed.length} document(s), ${add.size} new asset(s)` +
        (variant.isolated ? `, ${isolationApplied.length} isolation edit(s)` : ''),
    ) + '\n',
  );

  /* ── 3. Info.plist ─────────────────────────────────────────────────────── */
  const stagedInfo = path.join(stagedApp, 'Contents', 'Info.plist');
  const resources = path.join(stagedApp, 'Contents', 'Resources');
  setPlist(stagedInfo, 'CFBundleIdentifier', bundleId);
  setPlist(stagedInfo, 'CFBundleName', name);
  setPlist(stagedInfo, 'CFBundleDisplayName', name);
  setPlist(stagedInfo, 'CFBundleURLTypes:0:CFBundleURLName', name);
  setPlist(stagedInfo, 'CFBundleURLTypes:0:CFBundleURLSchemes:0', scheme);
  setPlist(stagedInfo, 'ElectronAsarIntegrity:Resources/app.asar:algorithm', 'SHA256');
  setPlist(stagedInfo, 'ElectronAsarIntegrity:Resources/app.asar:hash', result.headerDigest);
  process.stdout.write(c.ok(`  Info.plist    : ${bundleId}, scheme ${scheme}`) + '\n');

  /* ── 4. disable the self-updater ───────────────────────────────────────── */
  const updateYml = path.join(resources, 'app-update.yml');
  if (fs.existsSync(updateYml)) {
    fs.rmSync(updateYml);
    process.stdout.write(c.ok('  auto-update   : disabled') + '\n');
  }

  /* ── 5. rename Electron helpers to match the new bundle name ───────────── */
  const renamed = renameHelpers(stagedApp, `${sourceFacts.name} Helper`, `${name} Helper`, bundleId);
  process.stdout.write(
    (renamed.length ? c.ok : c.warn)(
      renamed.length ? `  helpers       : renamed ${renamed.length}` : '  helpers       : none found',
    ) + '\n',
  );

  /* ── 6. ad-hoc re-sign ─────────────────────────────────────────────────── */
  const signing = signBundle(stagedApp, opts.source, path.join(BUILD, 'entitlements.plist'));
  process.stdout.write(
    (signing.verified ? c.ok : c.warn)(
      `  codesign      : ad-hoc${signing.verified ? ' + verified' : ` (verify: ${signing.warning})`}`,
    ) + '\n',
  );

  /* ── 7. install ────────────────────────────────────────────────────────── */
  if (opts.install) {
    if (fs.existsSync(destApp)) {
      try {
        run('pkill', ['-f', `${destApp}/Contents/MacOS`]);
      } catch {
        /* nothing was running */
      }
      fs.rmSync(destApp, { recursive: true, force: true });
    }
    copyBundle(stagedApp, destApp);
    process.stdout.write(c.ok(`  installed     : ${destApp}`) + '\n');
    if (!opts.keepStage) fs.rmSync(stagedApp, { recursive: true, force: true });
  }

  return {
    name,
    isolated: variant.isolated,
    bundleId,
    scheme,
    appPath: destApp,
    stateRoot,
    zcodeRoot: variant.zcodeRoot,
    headerDigest: result.headerDigest,
    documents: rtlPlan.changed,
    assets: [RTL_CSS, RTL_JS, RTL_FONT],
    isolation: isolationApplied,
    helpers: renamed,
    signed: signing.verified,
    bytesIn: result.bytesIn,
    bytesOut: result.bytesOut,
  };
}

async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(
      fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#![^\n]*\n/, '') + '\n',
    );
    return 0;
  }

  if (process.platform !== 'darwin') throw new Error('this patcher targets macOS app bundles');

  const info = path.join(opts.source, 'Contents', 'Info.plist');
  const sourceAsar = path.join(opts.source, 'Contents', 'Resources', 'app.asar');
  if (!fs.existsSync(sourceAsar)) throw new Error(`source archive not found: ${sourceAsar}`);

  const sourceName = readPlist(info, 'CFBundleName') || 'ZCode';
  const version = readPlist(info, 'CFBundleShortVersionString') || 'unknown';
  const sourceBundleId = readPlist(info, 'CFBundleIdentifier') || 'dev.zcode.app';
  const sourceScheme = readPlist(info, 'CFBundleURLTypes:0:CFBundleURLSchemes:0') || 'zcode';
  const fuse = readFuseWire(opts.source);

  if (opts.inspect) {
    process.stdout.write(JSON.stringify(inspect(opts.source, sourceAsar, fuse), null, 2) + '\n');
    return 0;
  }

  const selected = selectVariants(opts.variants, DEFAULT_VARIANTS);
  const ctx = {
    home: process.env.HOME || '',
    sourceBundleId,
    sourceScheme,
    installRoot: opts.installRoot,
  };
  const variants = selected.map((v) => describeVariant(v, ctx));

  process.stdout.write(c.ok(`source      : ${opts.source} (${sourceName} ${version})`) + '\n');
  process.stdout.write(c.ok(`variants    : ${variants.map((v) => v.name).join(', ')}`) + '\n');
  if (fuse) {
    const enabled = fuse.states[FUSE_ENABLE_ASAR_INTEGRITY] === '1';
    process.stdout.write(
      c.ok(`asar fuse   : integrity ${enabled ? 'ENABLED' : 'DISABLED'} (wire ${fuse.states})`) + '\n',
    );
  }

  const payload = readPayload();
  if (opts.rebuildFont && !opts.dryRun) {
    const font = rebuildFont();
    process.stdout.write(
      font.rebuilt ? c.ok(`font        : rebuilt from ${font.from}`) : c.warn(`font        : ${font.reason}`),
    );
    process.stdout.write('\n');
    if (font.rebuilt) Object.assign(payload, readPayload());
  }

  /* ── dry run: plan every variant against the source, touch nothing ─────── */
  if (opts.dryRun) {
    const report = { dryRun: true, source: sourceAsar, version, variants: [] };
    for (const variant of variants) {
      const handle = readAsar(sourceAsar);
      let rtlPlan;
      let isoPlan = null;
      try {
        rtlPlan = planEdits(handle, payload);
        if (variant.isolated) isoPlan = planIsolation(handle, variant.stateRoot, variant.scheme);
      } finally {
        closeAsar(handle);
      }
      report.variants.push({
        name: variant.name,
        isolated: variant.isolated,
        appPath: variant.appPath,
        bundleId: variant.bundleId,
        scheme: variant.scheme,
        stateRoot: variant.stateRoot,
        zcodeRoot: variant.zcodeRoot,
        rtl: { replace: [...rtlPlan.replace.keys()], add: [...rtlPlan.add.keys()] },
        isolation: isoPlan ? isoPlan.applied : [],
      });
    }
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    return 0;
  }

  for (const command of ['codesign', 'ditto', 'xattr']) {
    if (!hasCommand(command)) throw new Error(`required macOS command not found: ${command}`);
  }

  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(STAGE, { recursive: true });

  const sourceFacts = { name: sourceName };
  const built = [];
  for (const variant of variants) {
    built.push(await buildVariant({ variant, opts, sourceFacts, payload }));
  }

  if (!opts.keepStage) fs.rmSync(STAGE, { recursive: true, force: true });

  const report = {
    generatedAt: new Date().toISOString(),
    source: opts.source,
    sourceVersion: version,
    sourceBundleId,
    asarIntegrityFuseEnabled: fuse ? fuse.states[FUSE_ENABLE_ASAR_INTEGRITY] === '1' : null,
    isolationMarker: ISOLATION_MARKER,
    variants: built,
    payload: walkFiles(HERE).filter((file) => file.startsWith('runtime/')),
  };
  fs.mkdirSync(BUILD, { recursive: true });
  fs.writeFileSync(path.join(BUILD, 'patch-report.json'), JSON.stringify(report, null, 2) + '\n');

  if (opts.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    process.stdout.write('\n' + c.ok(`done — ${built.length} app(s)`) + '\n\n');
    for (const item of built) {
      process.stdout.write(`    ${item.name.padEnd(14)} open -a "${item.name}"\n`);
      if (item.isolated) process.stdout.write(c.dim(`    ${''.padEnd(14)} profile: ${item.stateRoot}\n`));
    }
    process.stdout.write(`\n    The original "${sourceName}" is untouched. Update it, then re-run this script.\n`);
  }
  return 0;
}

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((error) => {
    process.stderr.write(c.die(error && error.stack ? error.stack : String(error)) + '\n');
    process.exit(1);
  });
