#!/usr/bin/env python3
# =============================================================================
# QwenWork multi-instance patcher — one instance (v2.1, QwenWork 2.0.0-ready)
# -----------------------------------------------------------------------------
# Usage:
#   patch_instance.py <src.asar> <tmp_dir> <user_data_name|-> <app_name>
#
#   user_data_name = "-"  -> SHARED profile: leave userData / SDK root / IPC
#                            socket namespace untouched, so this build reads and
#                            writes the exact same profile as the stock app.
#   user_data_name = NAME -> ISOLATED profile: NAME becomes the userData folder,
#                            the SDK root (~/.<name lowercased>) and the IPC
#                            socket namespace (/tmp/<name lowercased>-*.sock) at
#                            once.
#
# Writes patched files into <tmp_dir> and emits <tmp_dir>/manifest.json:
#   [{"mode": "replace"|"add", "asar": "/out/...", "file": "/tmp/..."}]
# plus <tmp_dir>/profile.json ({"file","symbol","value"}) describing the
# constants-chunk lever so the build script can verify it afterwards.
#
# Why one lever isolates three namespaces
# ---------------------------------------
# The userData dir name is read from one constants symbol (minified, name
# changes between releases):
#   * getExpectedUserDataDirName()  -> ~/Library/Application Support/<sym>
#   * Jt(sym) -> ".<sym lower>" SDK dot-root -> ~/.<sym lowercased>
#   * jt(...) -> IPC socket slug          -> /tmp/<sym lowercased>-{mcp,exec,...}.sock
# In 1.x that symbol was exported as `ag`; in 2.x as `aO`. Instead of hardcoding
# the export name we resolve it structurally: find the readable
# `function getExpectedUserDataDirName(){...}` in main.js, take the
# `stable:<module>.<export>` reference, look `<export>=<sym>` up in the export
# table of every main file, and patch `sym="QwenWork"` (must appear exactly
# once). Falls back to the 1.x `exports.ag` heuristic on older bundles.
#
# Everything is discovered by structure (export tables + anchor strings), never
# by hardcoded chunk hash, so it survives QwenWork point releases.
# =============================================================================
import json
import os
import re
import struct
import sys

HTML_TARGETS = [
    'index.html', 'quickpick.html', 'artifact-preview.html',
    'feedback.html', 'floating-surface.html', 'mcp-app-preview.html',
    'standard-app-http-portal.html',   # 2.x replaces voice-overlay.html
]

AUTO_UPDATE_MARKER = '/*qwenwork-rtl:auto-update-off*/'
AUTO_UPDATE_ANCHOR = ('function isAutoUpdateEnabled(){return getSetting('
                      '"autoUpdateEnabled")!==!1}')

ENTRY_KEY = '/out/main/entry-app.js'
MAIN_KEY = '/out/main/main.js'


def read_asar(path):
    with open(path, 'rb') as f:
        _a, _b, _c, d = struct.unpack('<IIII', f.read(16))
        header = json.loads(f.read(d).decode())
        aligned = (d + 3) // 4 * 4
        f.seek(16 + aligned)
        data = f.read()
    return header, data


def walk(node, prefix=''):
    for key, entry in node.get('files', {}).items():
        path = prefix + '/' + key
        if 'files' in entry:
            yield from walk(entry, path)
        else:
            yield path, entry


def find_profile_anchor(index, read):
    """Return (file_path, symbol, anchor) for the constants profile lever.

    Primary (2.x): getExpectedUserDataDirName() in main.js names the export
    (`stable:constants$N.<export>`); some chunk exports it bound to a symbol
    defined exactly once as sym="QwenWork".
    Fallback (1.x): exports.ag = sym with sym="QwenWork" once.
    """
    # ---- primary: resolve through the readable userData getter --------------
    main_text = read(MAIN_KEY)
    if main_text:
        i = main_text.find('function getExpectedUserDataDirName(){')
        if i >= 0:
            m = re.search(r'stable:(\w[\w$]*)\.(\w+)', main_text[i:i + 500])
            if m:
                export_name = m.group(2)
                for path in index:
                    if not (path.startswith('/out/main/')
                            and path.endswith(('.js', '.cjs', '.mjs'))):
                        continue
                    text = read(path)
                    if not text:
                        continue
                    em = re.search(r'exports\.%s\s*=\s*(\w+)'
                                   % re.escape(export_name), text)
                    if not em:
                        continue
                    symbol = em.group(1)
                    anchor = '%s="QwenWork"' % symbol
                    if text.count(anchor) == 1:
                        return path, symbol, anchor
    # ---- fallback: 1.x exports.ag heuristic ---------------------------------
    for path in index:
        if not (path.startswith('/out/main/')
                and path.endswith(('.js', '.cjs', '.mjs'))):
            continue
        text = read(path)
        if not text:
            continue
        m = re.search(r'exports\.ag\s*=\s*(\w+)', text)
        if not m:
            continue
        symbol = m.group(1)
        anchor = '%s="QwenWork"' % symbol
        if text.count(anchor) == 1:
            return path, symbol, anchor
    return None, None, None


def main():
    if len(sys.argv) != 5:
        sys.exit('usage: patch_instance.py <src.asar> <tmp_dir> '
                 '<user_data_name|-> <app_name>')

    asar_path, tmp_dir, ud_name, app_name = sys.argv[1:5]
    shared = ud_name == '-'

    header, data = read_asar(asar_path)
    index = {p: e for p, e in walk(header)}

    def read(path):
        entry = index.get(path)
        if entry is None or 'offset' not in entry:
            return None
        start = int(entry['offset'])
        return data[start:start + int(entry['size'])].decode('utf-8', errors='replace')

    os.makedirs(os.path.join(tmp_dir, 'html'), exist_ok=True)
    manifest = []
    report = []
    failures = []

    def emit(asar_key, text, filename, mode='replace'):
        out = os.path.join(tmp_dir, filename)
        with open(out, 'w', encoding='utf-8') as f:
            f.write(text)
        manifest.append({'mode': mode, 'asar': asar_key, 'file': out})

    # ---- 1) renderer HTML: inject RTL css/js + instance marker ------------
    inject = ('<link rel="stylesheet" href="./rtl-fa.css">\n'
              '    <script>window.__QWENWORK_RTL_INSTANCE=%s;</script>\n'
              '    <script src="./rtl-fa.js" defer></script>'
              % json.dumps(app_name))

    injected = 0
    for name in HTML_TARGETS:
        key = '/out/renderer/' + name
        html = read(key)
        if html is None:
            report.append('html: skip (missing) %s' % name)
            continue
        if 'rtl-fa.js' in html:
            report.append('html: already injected %s' % name)
        elif '</head>' in html:
            html = html.replace('</head>', '    ' + inject + '\n  </head>', 1)
            report.append('html: injected %s' % name)
        else:
            report.append('html: WARN no </head> %s' % name)
            continue
        emit(key, html, 'html/' + name)
        injected += 1
    if injected == 0:
        failures.append('no renderer HTML could be injected')

    candidates = [p for p in index
                  if p.startswith('/out/main/') and p.endswith(('.js', '.cjs', '.mjs'))]

    # ---- 2) profile isolation: the constants lever -------------------------
    entry = read(ENTRY_KEY)
    entry_dirty = False

    if shared:
        report.append('profile: SHARED with stock QwenWork (no userData patch)')
    else:
        ok = False
        path, symbol, anchor = find_profile_anchor(index, read)
        if path is not None:
            text = read(path)
            emit(path, text.replace(anchor, '%s="%s"' % (symbol, ud_name), 1),
                 'constants.js')
            report.append('profile: %s  %s="QwenWork" -> "%s"'
                          % (path, symbol, ud_name))
            with open(os.path.join(tmp_dir, 'profile.json'), 'w',
                      encoding='utf-8') as f:
                json.dump({'file': path, 'symbol': symbol, 'value': ud_name}, f)
            ok = True
        if not ok:
            failures.append('constants profile anchor not found')

        # entry-app.js sets userData before the main bundle loads. If it keeps
        # the stock name the app "repairs" itself back to the shared directory.
        prefix_anchor = 'const userDataPrefix = "QwenWork";'
        if entry is None:
            failures.append('entry-app.js missing')
        elif entry.count(prefix_anchor) != 1:
            failures.append('entry-app.js userDataPrefix anchor not found (%d)'
                            % entry.count(prefix_anchor))
        else:
            entry = entry.replace(
                prefix_anchor, 'const userDataPrefix = "%s";' % ud_name, 1)
            entry_dirty = True
            report.append('profile: entry-app.js userDataPrefix -> "%s"' % ud_name)

        # The identity / selective-migration bundles recompute the same base and
        # throw SELECTIVE_STARTUP_DIRECTORY_MISMATCH if it disagrees.
        base_anchor = 'PRODUCT_USER_DATA_DIR_BASE = "QwenWork"'
        for path in candidates:
            if path == ENTRY_KEY:
                continue
            text = read(path)
            if not text or base_anchor not in text:
                continue
            n = text.count(base_anchor)
            emit(path,
                 text.replace(base_anchor,
                              'PRODUCT_USER_DATA_DIR_BASE = "%s"' % ud_name),
                 'base-' + os.path.basename(path))
            report.append('profile: %s base -> "%s" (%d site%s)'
                          % (path, ud_name, n, '' if n == 1 else 's'))

    # ---- 2b) distinct app name (every instance) ---------------------------
    # entry-app.js forces app.name, which is what macOS shows in the menu bar
    # and the Dock. Left alone, all six builds present as "QwenWork".
    # NOTE: CFBundleName in Info.plist must stay "QwenWork" — Electron resolves
    # its Helper bundles by that name and crashes with "Unable to find helper
    # app" otherwise. Only the runtime app.name is changed here.
    name_anchor = 'function getEntryProductNameBase() {\n  return "QwenWork";\n}'
    if entry is None:
        failures.append('entry-app.js missing (app name)')
    elif entry.count(name_anchor) != 1:
        report.append('name: ANCHOR MISS (%d) — app stays "QwenWork"'
                      % entry.count(name_anchor))
    else:
        entry = entry.replace(
            name_anchor,
            'function getEntryProductNameBase() {\n  return "%s";\n}' % app_name, 1)
        entry_dirty = True
        report.append('name: appName -> "%s"' % app_name)

    # Emit entry-app.js exactly once, with every patch applied.
    if entry_dirty:
        emit(ENTRY_KEY, entry, 'entry-app.js')

    # ---- 3) auto-update off (every instance) ------------------------------
    main_text = read(MAIN_KEY)
    if main_text is None:
        failures.append('main.js missing')
    else:
        if AUTO_UPDATE_MARKER in main_text:
            report.append('auto-update: already patched')
        elif main_text.count(AUTO_UPDATE_ANCHOR) == 1:
            main_text = main_text.replace(
                AUTO_UPDATE_ANCHOR,
                'function isAutoUpdateEnabled(){return!1}' + AUTO_UPDATE_MARKER, 1)
            report.append('auto-update: disabled')
        else:
            report.append('auto-update: ANCHOR MISS (%d) — left enabled'
                          % main_text.count(AUTO_UPDATE_ANCHOR))
        emit(MAIN_KEY, main_text, 'main.js')

    with open(os.path.join(tmp_dir, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=2)

    for line in report:
        print('  ' + line)
    for line in failures:
        print('  FAIL ' + line)
    if failures:
        sys.exit(1)


if __name__ == '__main__':
    main()
