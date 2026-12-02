/**
 * variants.mjs — the catalogue of ZCode copies this repository builds.
 *
 * Two kinds of copy exist:
 *
 *   shared     `ZCode-RTL` — the RTL/Vazirmatn copy that reads the *original*
 *              ZCode profile (`~/.zcode`, `~/Library/Application Support/ZCode`).
 *              It is a translation of the original, not a second account.
 *
 *   isolated   `ZCode-RTL-1 … ZCode-RTL-5` — RTL/Vazirmatn copies that own every
 *              byte of their state. Each gets its own Electron userData (so its
 *              own cookies, session and therefore its own signed-in account), its
 *              own `~/.zcode` equivalent (credentials, settings, provider config,
 *              task queue) and its own CLI/agent directory. That is what lets all
 *              of them run at the same time without fighting over a lock file, a
 *              SQLite task index or a credentials file.
 *
 * The names are the single source of truth: the bundle name, the folder under
 * `Application Support`, the deep-link scheme and the bundle id are all derived
 * from them, so adding a sixth copy is a one-line change here.
 */

/** Where a copy keeps its private state, relative to the user's home. */
export const STATE_PARENT = 'Library/Application Support';

/**
 * The default build set.
 *
 * `isolated: false` is the original behaviour and must stay first: it is the copy
 * that mirrors the installed ZCode profile.
 */
export const DEFAULT_VARIANTS = Object.freeze([
  { name: 'ZCode-RTL', isolated: false },
  { name: 'ZCode-RTL-1', isolated: true },
  { name: 'ZCode-RTL-2', isolated: true },
  { name: 'ZCode-RTL-3', isolated: true },
  { name: 'ZCode-RTL-4', isolated: true },
  { name: 'ZCode-RTL-5', isolated: true },
]);

/** A filesystem-safe slug for a variant name: `ZCode-RTL-1` → `zcode-rtl-1`. */
export function slug(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * The deep-link scheme for a copy.
 *
 * The shared copy keeps the historical `zcode-rtl`; isolated copies get a
 * scheme of their own so a link opens exactly one of them.
 */
export function schemeFor(name, sourceScheme = 'zcode') {
  return `${sourceScheme}-${slug(name).replace(/^zcode-/, '')}`;
}

/**
 * Everything a build needs to know about one copy.
 *
 * @param {{name: string, isolated: boolean}} variant
 * @param {{home: string, sourceBundleId?: string, sourceScheme?: string, installRoot?: string}} ctx
 */
export function describeVariant(variant, ctx) {
  const home = ctx.home;
  const sourceBundleId = ctx.sourceBundleId || 'dev.zcode.app';
  const sourceScheme = ctx.sourceScheme || 'zcode';
  const installRoot = ctx.installRoot || '/Applications';

  /* `ZCode-RTL` → `dev.zcode.app.rtl`; `ZCode-RTL-3` → `dev.zcode.app.rtl.3`.
     Keeping the `.rtl` stem means the family stays recognisable in LaunchServices
     while every copy is still a distinct app. */
  const suffix = slug(variant.name).replace(/^zcode-/, '').replace(/-/g, '.');
  const bundleId = `${sourceBundleId}.${suffix}`;

  /* An isolated copy roots all of its state in one folder, so a user can back it
     up, move it or delete it as a unit. The shared copy deliberately has none. */
  const stateRoot = variant.isolated ? `${home}/${STATE_PARENT}/${variant.name}` : null;

  return {
    name: variant.name,
    isolated: Boolean(variant.isolated),
    bundleId,
    scheme: schemeFor(variant.name, sourceScheme),
    appPath: `${installRoot}/${variant.name}.app`,
    /** Electron userData; `null` means "use the original's". */
    stateRoot,
    /** The `~/.zcode` equivalent this copy must use. */
    zcodeRoot: stateRoot ? `${stateRoot}/.zcode` : null,
  };
}

/**
 * Parse a `--variants` argument.
 *
 * Accepts names (`ZCode-RTL-2`), bare indexes (`2`), or `all` / `isolated` /
 * `shared`. Unknown names are an error rather than a silent skip: a typo must not
 * quietly produce five bundles when six were wanted.
 *
 * @param {string} spec
 * @param {ReadonlyArray<{name: string, isolated: boolean}>} catalogue
 */
export function selectVariants(spec, catalogue = DEFAULT_VARIANTS) {
  const raw = String(spec || '').trim();
  if (!raw || raw === 'all') return [...catalogue];
  if (raw === 'isolated') return catalogue.filter((v) => v.isolated);
  if (raw === 'shared') return catalogue.filter((v) => !v.isolated);

  const wanted = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (wanted.length === 0) throw new Error('--variants needs at least one name');

  const picked = [];
  for (const token of wanted) {
    const match =
      catalogue.find((v) => v.name === token) ||
      catalogue.find((v) => v.name.toLowerCase() === token.toLowerCase()) ||
      /* `2` selects `ZCode-RTL-2` */
      catalogue.find((v) => v.name === `ZCode-RTL-${token}`);
    if (!match) {
      throw new Error(
        `unknown variant "${token}"; known: ${catalogue.map((v) => v.name).join(', ')}`,
      );
    }
    if (!picked.includes(match)) picked.push(match);
  }
  return picked;
}
