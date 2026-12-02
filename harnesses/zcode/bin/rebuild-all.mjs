#!/usr/bin/env node
/**
 * rebuild-all.mjs — rebuild the whole ZCode-RTL family from whatever ZCode is installed.
 *
 * This is the one command to run after ZCode updates. It:
 *
 *   1. finds the installed original (`/Applications/ZCode.app` by default);
 *   2. reads its version and compares it with the last build in `build/patch-report.json`;
 *   3. rebuilds every variant from that pristine original;
 *   4. verifies each result independently with `tools/verify-asar.mjs`;
 *   5. prints a per-copy summary of where each profile lives.
 *
 * Nothing is inferred from the previous build: every copy is regenerated from the
 * source bundle, so a stale `build/` can never leak into a new release.
 *
 *   node bin/rebuild-all.mjs                 rebuild + verify + install all six
 *   node bin/rebuild-all.mjs --dry-run       show the plan, change nothing
 *   node bin/rebuild-all.mjs --no-verify     skip the independent verification
 *   node bin/rebuild-all.mjs --variants isolated
 *   node bin/rebuild-all.mjs --source /Applications/ZCode.app --install-root /Applications
 *
 * exits: 0 everything built and verified, 1 otherwise
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { DEFAULT_VARIANTS, describeVariant, selectVariants } from '../src/variants.mjs';
import { readPlist } from '../src/bundle.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(HERE, 'build');
const REPORT = path.join(BUILD, 'patch-report.json');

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
    dryRun: false,
    verify: true,
    install: true,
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
      case '--dry-run': opts.dryRun = true; break;
      case '--no-verify': opts.verify = false; break;
      case '--no-install': opts.install = false; break;
      case '-h':
      case '--help': opts.help = true; break;
      default: throw new Error(`unknown option: ${arg}`);
    }
  }
  return opts;
}

/** The version of the last successful build, if any. */
function lastBuiltVersion() {
  try {
    return JSON.parse(fs.readFileSync(REPORT, 'utf8')).sourceVersion || null;
  } catch {
    return null;
  }
}

function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(
      fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#![^\n]*\n/, '') + '\n',
    );
    return 0;
  }

  if (process.platform !== 'darwin') throw new Error('this builder targets macOS app bundles');

  const info = path.join(opts.source, 'Contents', 'Info.plist');
  if (!fs.existsSync(info)) {
    throw new Error(
      `no ZCode at ${opts.source}\n` +
        `  Install ZCode, or point at it with --source /path/to/ZCode.app`,
    );
  }

  const version = readPlist(info, 'CFBundleShortVersionString') || 'unknown';
  const previous = lastBuiltVersion();
  const selected = selectVariants(opts.variants, DEFAULT_VARIANTS);
  const ctx = {
    home: process.env.HOME || '',
    sourceBundleId: readPlist(info, 'CFBundleIdentifier') || 'dev.zcode.app',
    sourceScheme: readPlist(info, 'CFBundleURLTypes:0:CFBundleURLSchemes:0') || 'zcode',
    installRoot: opts.installRoot,
  };
  const variants = selected.map((v) => describeVariant(v, ctx));

  process.stdout.write(c.ok(`source   : ${opts.source} (ZCode ${version})`) + '\n');
  if (previous && previous !== version) {
    process.stdout.write(c.ok(`upgrade  : ${previous} → ${version} — rebuilding every copy`) + '\n');
  } else if (previous) {
    process.stdout.write(c.ok(`version  : ${version} (unchanged since last build)`) + '\n');
  } else {
    process.stdout.write(c.ok('version  : no previous build recorded') + '\n');
  }

  process.stdout.write('\n' + c.ok('plan') + '\n');
  for (const v of variants) {
    process.stdout.write(
      `    ${v.name.padEnd(14)} ${v.isolated ? 'isolated' : 'shared  '}  ${c.dim(v.bundleId)}\n` +
        (v.stateRoot ? c.dim(`    ${''.padEnd(14)} profile: ${v.stateRoot}\n`) : ''),
    );
  }

  if (opts.dryRun) {
    process.stdout.write('\n' + c.ok('dry run — nothing written') + '\n');
    return 0;
  }

  /* ── build ─────────────────────────────────────────────────────────────── */
  const patchArgs = [
    path.join(HERE, 'bin', 'zcode-rtl-patch.mjs'),
    '--source',
    opts.source,
    '--install-root',
    opts.installRoot,
    '--variants',
    selected.map((v) => v.name).join(','),
  ];
  if (!opts.install) patchArgs.push('--no-install');

  process.stdout.write('\n');
  execFileSync(process.execPath, patchArgs, { stdio: 'inherit', cwd: HERE });

  /* ── verify ────────────────────────────────────────────────────────────── */
  if (!opts.verify) return 0;

  process.stdout.write('\n' + c.ok('verify') + '\n');
  const failures = [];
  for (const v of variants) {
    const app = opts.install ? v.appPath : path.join(BUILD, 'stage', `${v.name}.app`);
    try {
      const out = execFileSync(process.execPath, [path.join(HERE, 'tools', 'verify-asar.mjs'), app], {
        encoding: 'utf8',
        cwd: HERE,
      });
      const summary = out.trim().split('\n').filter((line) => /checks passed/.test(line)).pop();
      process.stdout.write(`    ${v.name.padEnd(14)} ${c.dim(summary || 'ok')}\n`);
    } catch (error) {
      failures.push(v.name);
      const detail = (error.stdout || '').toString().split('\n').filter((l) => l.includes('✘'));
      process.stdout.write(`    ${v.name.padEnd(14)} \u001b[31mFAILED\u001b[0m\n`);
      for (const line of detail) process.stdout.write(`      ${line.replace(/\u001b\[[0-9;]*m/g, '')}\n`);
    }
  }

  if (failures.length) {
    process.stderr.write('\n' + c.die(`verification failed: ${failures.join(', ')}`) + '\n');
    return 1;
  }

  process.stdout.write('\n' + c.ok(`all ${variants.length} copy/copies built and verified`) + '\n');
  return 0;
}

try {
  process.exit(main(process.argv.slice(2)));
} catch (error) {
  process.stderr.write(c.die(error && error.stack ? error.stack : String(error)) + '\n');
  process.exit(1);
}
