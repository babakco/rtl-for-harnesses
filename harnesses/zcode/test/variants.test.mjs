import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_VARIANTS,
  describeVariant,
  schemeFor,
  selectVariants,
  slug,
} from '../src/variants.mjs';
import { isolationEdits, ISOLATION_MARKER, countOccurrences, replaceOnce } from '../src/isolate.mjs';

const CTX = {
  home: '/tmp/example-user',
  sourceBundleId: 'dev.zcode.app',
  sourceScheme: 'zcode',
  installRoot: '/Applications',
};

test('the default set is the shared copy plus five isolated ones', () => {
  assert.equal(DEFAULT_VARIANTS.length, 6);
  assert.deepEqual(
    DEFAULT_VARIANTS.map((v) => v.name),
    ['ZCode-RTL', 'ZCode-RTL-1', 'ZCode-RTL-2', 'ZCode-RTL-3', 'ZCode-RTL-4', 'ZCode-RTL-5'],
  );
  assert.equal(DEFAULT_VARIANTS.filter((v) => v.isolated).length, 5);
});

test('slug and scheme are filesystem- and URL-safe', () => {
  assert.equal(slug('ZCode-RTL-1'), 'zcode-rtl-1');
  assert.equal(schemeFor('ZCode-RTL-1'), 'zcode-rtl-1');
  assert.equal(schemeFor('ZCode-RTL'), 'zcode-rtl');
});

test('every variant gets a distinct bundle id and scheme', () => {
  const described = DEFAULT_VARIANTS.map((v) => describeVariant(v, CTX));
  const ids = described.map((d) => d.bundleId);
  const schemes = described.map((d) => d.scheme);
  assert.equal(new Set(ids).size, ids.length, 'bundle ids must be unique');
  assert.equal(new Set(schemes).size, schemes.length, 'schemes must be unique');
  assert.ok(ids.every((id) => id !== 'dev.zcode.app'), 'no copy may reuse the original id');
});

test('the shared copy has no private state root', () => {
  const shared = describeVariant(DEFAULT_VARIANTS[0], CTX);
  assert.equal(shared.isolated, false);
  assert.equal(shared.stateRoot, null);
  assert.equal(shared.zcodeRoot, null);
});

test('an isolated copy roots its state in one folder named after the bundle', () => {
  const iso = describeVariant(DEFAULT_VARIANTS[3], CTX);
  assert.equal(iso.isolated, true);
  assert.equal(iso.stateRoot, '/tmp/example-user/Library/Application Support/ZCode-RTL-3');
  assert.equal(iso.zcodeRoot, '/tmp/example-user/Library/Application Support/ZCode-RTL-3/.zcode');
  assert.equal(iso.appPath, '/Applications/ZCode-RTL-3.app');
});

test('isolated roots never collide with each other or with the original', () => {
  const roots = DEFAULT_VARIANTS.filter((v) => v.isolated).map(
    (v) => describeVariant(v, CTX).stateRoot,
  );
  assert.equal(new Set(roots).size, roots.length);
  assert.ok(!roots.some((r) => r.endsWith('/ZCode')), 'must not land in the original profile');
});

test('selectVariants understands names, indexes and groups', () => {
  assert.equal(selectVariants('all').length, 6);
  assert.equal(selectVariants('isolated').length, 5);
  assert.equal(selectVariants('shared').length, 1);
  assert.deepEqual(
    selectVariants('2,4').map((v) => v.name),
    ['ZCode-RTL-2', 'ZCode-RTL-4'],
  );
  assert.deepEqual(
    selectVariants('ZCode-RTL-5').map((v) => v.name),
    ['ZCode-RTL-5'],
  );
});

test('selectVariants rejects a typo instead of silently building fewer copies', () => {
  assert.throws(() => selectVariants('ZCode-RTL-9'), /unknown variant/);
  assert.throws(() => selectVariants('nope'), /unknown variant/);
});

test('selectVariants de-duplicates without reordering', () => {
  assert.deepEqual(
    selectVariants('3,1,3').map((v) => v.name),
    ['ZCode-RTL-3', 'ZCode-RTL-1'],
  );
});

test('isolation edits carry a unique anchor each and pin the root', () => {
  const root = '/tmp/example-user/Library/Application Support/ZCode-RTL-2';
  const edits = isolationEdits(root, 'zcode-rtl-2');

  assert.ok(edits.length >= 7, 'all resolvers must be covered');
  for (const edit of edits) {
    assert.ok(edit.file, 'every edit names its file');
    assert.ok(edit.why, 'every edit explains itself');
    assert.ok(
      typeof edit.find === 'string' || edit.find instanceof RegExp,
      'an anchor is a literal string or a regex',
    );
    assert.ok(String(edit.find).length > 0);
  }

  /* The anchors must be distinct, or two edits would fight over one site. */
  const anchors = edits.map((e) => `${e.file}::${String(e.find)}`);
  assert.equal(new Set(anchors).size, anchors.length);

  const joined = edits.map((e) => e.replace).join('\n');
  assert.ok(joined.includes(root), 'the root must be baked into the replacements');
  assert.ok(joined.includes(ISOLATION_MARKER), 'the env override must be honoured first');
  assert.ok(joined.includes('zcode-rtl-2'), 'the scheme must be baked in');
});

test('isolation edits never rewrite the renderer payload', () => {
  const edits = isolationEdits('/tmp/root', 'zcode-rtl-1');
  assert.ok(
    edits.every((e) => !e.file.includes('out/renderer/')),
    'isolation must stay in the main process',
  );
});

/* The home-call anchors must survive a rename of the minified callee: 3.19.1 used
   `ot(PR(),…)`, 4.0.0 uses `ot(kR(),…)` where kR is node:os#homedir. */
test('the CLI and Computer-Use anchors match both 3.x and 4.x call shapes', () => {
  const edits = isolationEdits('/tmp/root', 'zcode-rtl-1');
  const cli = edits.find((e) => e.why.includes('getZCodeCliDir'));
  const cua = edits.find((e) => e.why.includes('getCuaHelperRunDir'));

  const samples = [
    'function os(){return ot(PR(),".zcode","cli")}i(os,"getZCodeCliDir")',
    'function os(){return ot(kR(),".zcode","cli")}i(os,"getZCodeCliDir")',
  ];
  for (const sample of samples) assert.equal(countOccurrences(sample, cli.find), 1);

  const cuaSample = 'function xR(){return ot(kR(),".zcode","computer-use","run")}';
  assert.equal(countOccurrences(cuaSample, cua.find), 1);

  /* A renamed callee is fine; a reshaped call is not, and must not match. */
  assert.equal(countOccurrences('function os(){return ot(PR()".zcode","cli")}', cli.find), 0);
});

/* 4.1.2 renamed every minified resolver again (settingService home `Vv` →
   `Qv`, AGENTS `tv` → `iv`, plugins `Qg` → `nh`, Computer-Use `ri` → `oi`) and
   added three early bootstrap readers that read `$HOME/.zcode/v2/setting.json`
   before `userData` is known. The anchors therefore key on stable slots
   (`ZCODE_DESKTOP_HOME_DIR`, `resolveUserHomeDir` + plain-`$HOME` shape, the
   semantic `i(fn,"…")` name) and keep whatever names the build uses. */
test('4.1.x resolver shapes are rewritten with their minified names preserved', () => {
  const root = '/tmp/example-user/Library/Application Support/ZCode-RTL-2';
  const edits = isolationEdits(root, 'zcode-rtl-2');
  const editFor = (why) => edits.find((e) => e.why.includes(why));

  const cases = [
    {
      why: 'settingService',
      name: 'Qv',
      sample:
        'function Qv(){let e=process.env.ZCODE_DESKTOP_HOME_DIR?.trim()||process.env.HOME?.trim()||process.env.USERPROFILE?.trim();return e&&e.length>0?e:wu()}',
    },
    {
      why: 'resolveAgentUserInstructionsHomeDir',
      name: 'iv',
      sample:
        'function iv(e=process.env){let t=e.HOME?.trim()||e.USERPROFILE?.trim();return t&&t.length>0?t:Ul()}i(iv,"resolveAgentUserInstructionsHomeDir")',
    },
    {
      why: 'plugin manifests',
      name: 'nh',
      sample:
        'function nh(){let e=process.env.HOME?.trim()||process.env.USERPROFILE?.trim();return e&&e.length>0?e:Lx()}i(nh,"resolveUserHomeDir")',
    },
    {
      why: 'resolveZcodeHome',
      name: 'oi',
      sample:
        'function oi(e){return e.ZCODE_HOME?.trim()||(e.HOME?.trim()?yn(e.HOME.trim(),".zcode"):null)}',
    },
    {
      why: 'resolveBootstrapSettingsFile',
      name: 'HN',
      sample:
        'function HN(e=WN()){return FN(e,".zcode","v2","setting.json")}i(HN,"resolveBootstrapSettingsFile")',
    },
    {
      why: 'resolveChromiumHardwareAccelerationSettingsFile',
      name: 'jN',
      sample:
        'function jN(e=VN()){return qN(e,".zcode","v2","setting.json")}i(jN,"resolveChromiumHardwareAccelerationSettingsFile")',
    },
    {
      why: 'resolveBootstrapHomeDir',
      name: 'L$',
      sample:
        'function L$(){let e=process.env.ZCODE_DESKTOP_HOME_DIR?.trim()||process.env.HOME?.trim()||process.env.USERPROFILE?.trim();return e&&e.length>0?e:_$()}i(L$,"resolveBootstrapHomeDir")',
    },
  ];

  for (const item of cases) {
    const edit = editFor(item.why);
    assert.ok(edit, `an edit for ${item.why} exists`);
    assert.equal(countOccurrences(item.sample, edit.find), 1, `${item.why} matches exactly once`);
    const out = replaceOnce(item.sample, edit.find, edit.replace);
    assert.ok(out.includes(root), `${item.why} bakes the isolated root`);
    assert.ok(out.includes(`function ${item.name}(`), `${item.why} keeps the minified name`);
  }
});

test('the CLI anchor does not steal the CLI log or config joins', () => {
  const cli = isolationEdits('/tmp/root', 'zcode-rtl-1').find((e) =>
    e.why.includes('getZCodeCliDir'),
  );
  const text =
    'ot(kR(),".zcode","cli");Lo.join(".zcode","cli","log");ot(s,"config.json")';
  assert.equal(countOccurrences(text, cli.find), 1);
});

test('replaceOnce is literal: a `$` in the replacement is not a backreference', () => {
  const out = replaceOnce('a"b".c', /a"b"/, 'x$1y$&z');
  assert.equal(out, 'x$1y$&z.c');
});

test('countOccurrences handles both anchor kinds', () => {
  assert.equal(countOccurrences('aa', 'a'), 2);
  assert.equal(countOccurrences('aa', /a/), 2);
  assert.equal(countOccurrences('aa', /a/g), 2);
  assert.equal(countOccurrences('ab', /a/), 1);
});
