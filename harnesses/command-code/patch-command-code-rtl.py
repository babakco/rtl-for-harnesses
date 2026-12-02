#!/usr/bin/env python3
"""
Command Code -> Command Code-RTL patcher (macOS).

Creates/refreshes a separate RTL copy of the installed Command Code app.
The original app is never modified. Re-run after every Command Code update to
rebuild the RTL copy from the current original.

What it does:
  1. Copies /Applications/Command Code.app to /Applications/Command Code-RTL.app
     and gives the copy its own bundle identifier and display name. CFBundleName
     stays "Command Code" because Electron locates its Helper apps from it.
  2. Injects a self-contained RTL engine into
     Contents/Resources/app/out/renderer/index.html inside the copy:
       - Vazirmatn font embedded as a data: URI (no network needed)
       - every paragraph/sentence containing a Persian character is displayed
         RTL as a whole, even when it starts with Latin text
       - applies to the chat composer, model answers, and other displayed
         text (file viewers / Markdown / HTML previews included).
  3. Ad-hoc re-signs the modified copy.

Usage:
  python3 patch-command-code-rtl.py
  python3 patch-command-code-rtl.py --source "/Applications/Command Code.app" --dest "/Applications/Command Code-RTL.app"
  python3 patch-command-code-rtl.py --uninstall
  python3 patch-command-code-rtl.py --dry-run
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import plistlib
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

DEFAULT_SOURCE = Path("/Applications/Command Code.app")
DEFAULT_DEST = Path("/Applications/Command Code-RTL.app")
RTL_MARKER = "COMMAND_CODE_RTL_PATCH_V2"
RTL_BUNDLE_ID = "ai.commandcode.desktop.rtl"
RTL_DISPLAY_NAME = "Command Code-RTL"
RTL_USER_DATA_NAME = "Command Code-RTL"
RTL_USER_DATA_MARKER = "COMMAND_CODE_RTL_USER_DATA_V2"

# Stale copies from earlier attempts. Only these are removed; the original is
# never touched.
STALE_COPIES = [
    Path("/Applications/Command Code - RTL.app"),
    Path("/Applications/Command Code RTL.app"),
]

# Vazirmatn font files. The variable TTF in ~/Library/Fonts covers the full
# Unicode range in one file and is preferred; the subset woff2 files are a
# fallback. All are embedded as data: URIs, so the CSP allows them and the app
# needs no internet connection for the font.
FONT_CANDIDATES = [
    Path(__file__).resolve().parent / "assets/vazirmatn-var.woff2",
    Path.home() / "Library/Fonts/Vazirmatn[wght].ttf",
]
FONT_SUBSETS = []

# The injected script. Kept as a plain string so the patcher has no JS
# dependencies. Everything is defensive: a failure in one observer must not
# break the app's own rendering.
INJECT_SCRIPT = r"""
<script data-command-code-rtl="1" data-marker="COMMAND_CODE_RTL_PATCH_V2">
/* COMMAND_CODE_RTL_PATCH_V2: Vazirmatn + block-level RTL for Persian text.
   Design notes (do not regress these):
   - We NEVER rewrite text nodes or innerHTML. The host app is React-based;
     replacing text nodes with <bdi>/<span> markup breaks reconciliation and
     produced the "some lines stayed LTR" bug. Instead we only set dir/style
     on the nearest BLOCK ancestor and let the browser's own bidi algorithm
     order the mixed Latin/Persian runs inside it.
   - We NEVER draw an overlay on top of the composer. That produced the
     "text doubled with a shadow" bug: the overlay text sat on top of the
     textarea's own text. A plain dir="rtl" on the field is correct. */
(() => {
  'use strict';
  if (window.__commandCodeRtl) return;
  window.__commandCodeRtl = true;

  /* ---- font (data URI, works under the app's CSP) ---- */
  const FONT_CSS = __FONT_CSS__;
  try {
    const style = document.createElement('style');
    style.setAttribute('data-command-code-rtl-font', '1');
    style.textContent = FONT_CSS;
    (document.head || document.documentElement).appendChild(style);
  } catch (_) {}

  /* ---- Persian/Arabic detection ---- */
  const FA = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const hasFa = (s) => typeof s === 'string' && FA.test(s);

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO',
    'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'CODE', 'PRE', 'KBD', 'SAMP',
    'VAR', 'MATH', 'PATH', 'LINE', 'CIRCLE', 'RECT', 'POLYGON', 'POLYLINE',
    'ELLIPSE', 'TEXT', 'TSPAN', 'DEFS', 'CLIPPATH', 'MASK', 'PATTERN'
  ]);

  const BLOCK_TAGS = new Set([
    'P', 'DIV', 'LI', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'BLOCKQUOTE', 'FIGCAPTION', 'LABEL', 'DD', 'DT', 'ADDRESS', 'ARTICLE',
    'SECTION', 'ASIDE', 'HEADER', 'FOOTER', 'MAIN', 'NAV', 'SUMMARY',
    'DETAILS', 'CAPTION', 'UL', 'OL', 'TABLE', 'TBODY', 'THEAD', 'TR'
  ]);

  const MARK = 'data-cc-rtl';
  const COMPOSER_SEL = 'textarea, [contenteditable="true"], [contenteditable=""], [role="textbox"]';

  const isBlock = (el) => {
    if (!el || el.nodeType !== 1) return false;
    if (BLOCK_TAGS.has(el.tagName)) return true;
    try {
      const d = getComputedStyle(el).display;
      return d === 'block' || d === 'flex' || d === 'grid' ||
             d === 'list-item' || d === 'table-cell' || d === 'flow-root';
    } catch (_) { return false; }
  };

  const inEditable = (el) => {
    try {
      return el.isContentEditable ||
        !!el.closest('[contenteditable="true"],[contenteditable=""],[role="textbox"]');
    } catch (_) { return false; }
  };

  const mark = (el) => {
    if (!el || el.nodeType !== 1) return;
    if (el === document.body || el === document.documentElement) return;
    if (el.hasAttribute(MARK)) return;
    el.setAttribute(MARK, '1');
    el.setAttribute('dir', 'rtl');
    el.style.setProperty('direction', 'rtl', 'important');
    el.style.setProperty('text-align', 'right', 'important');
  };

  const unmark = (el) => {
    el.removeAttribute(MARK);
    if (el.getAttribute('dir') === 'rtl') el.removeAttribute('dir');
    el.style.removeProperty('direction');
    el.style.removeProperty('text-align');
  };

  /* Nearest block ancestor that is safe to flip. Walking up from the text
     node gives the INNERMOST block, so a <p> containing <strong> still gets
     flipped as a whole instead of only the inline child. */
  const blockOf = (node) => {
    let el = node.parentElement;
    while (el) {
      if (el === document.body || el === document.documentElement) return null;
      if (SKIP_TAGS.has(el.tagName)) return null;
      if (inEditable(el)) return null;
      if (isBlock(el)) return el;
      el = el.parentElement;
    }
    return null;
  };

  const scan = (root) => {
    if (!root || !root.querySelectorAll) return;
    const doc = root.ownerDocument || document;
    let walker;
    try {
      walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (!node.nodeValue || !hasFa(node.nodeValue)) return NodeFilter.FILTER_REJECT;
          const p = node.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          if (SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });
    } catch (_) { return; }

    const targets = new Set();
    let n;
    while ((n = walker.nextNode())) {
      const b = blockOf(n);
      if (b) targets.add(b);
    }
    for (const el of targets) {
      try { mark(el); } catch (_) {}
    }
  };

  /* Drop the RTL flag from blocks whose text no longer contains Persian
     (e.g. a streamed answer that was replaced, or a reused virtual row). */
  const unmarkStale = (root) => {
    const scope = (root && root.querySelectorAll) ? root : document;
    let marked;
    try { marked = scope.querySelectorAll('[' + MARK + ']'); } catch (_) { return; }
    for (const el of marked) {
      if (!hasFa(el.textContent || '')) {
        try { unmark(el); } catch (_) {}
      }
    }
  };

  /* ---- composer / text fields: native RTL only, no overlay ---- */
  const syncComposer = (el) => {
    if (!el || el.nodeType !== 1) return;
    const isField = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';
    const text = isField ? (el.value || '') : (el.textContent || '');
    if (hasFa(text)) {
      if (el.getAttribute('dir') !== 'rtl') el.setAttribute('dir', 'rtl');
      el.style.setProperty('direction', 'rtl', 'important');
      el.style.setProperty('text-align', 'right', 'important');
    } else {
      if (el.getAttribute('dir') === 'rtl') el.removeAttribute('dir');
      el.style.removeProperty('direction');
      el.style.removeProperty('text-align');
    }
  };

  const scanComposers = (root) => {
    const scope = (root && root.querySelectorAll) ? root : document;
    let list;
    try { list = scope.querySelectorAll(COMPOSER_SEL); } catch (_) { return; }
    for (const el of list) {
      try { syncComposer(el); } catch (_) {}
    }
  };

  /* Delegated input handling: works for fields React mounts later. */
  const onFieldEvent = (e) => {
    const t = e.target;
    if (!t || t.nodeType !== 1) return;
    try {
      if (t.matches && t.matches(COMPOSER_SEL)) syncComposer(t);
    } catch (_) {}
  };
  for (const ev of ['input', 'keyup', 'change', 'paste', 'focusin']) {
    document.addEventListener(ev, onFieldEvent, true);
  }

  /* ---- observe DOM changes (React re-renders, streaming answers) ---- */
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    const run = () => {
      queued = false;
      try { scan(document.body); } catch (_) {}
      try { unmarkStale(document.body); } catch (_) {}
      try { scanComposers(document.body); } catch (_) {}
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  };

  /* ---- iframes: file viewers, Markdown/HTML previews, artifact panes ---- */
  const watchFrames = () => {
    let frames;
    try { frames = document.querySelectorAll('iframe, frame'); } catch (_) { return; }
    for (const f of frames) {
      if (f.dataset.commandCodeRtlFrame === '1') continue;
      f.dataset.commandCodeRtlFrame = '1';
      const attach = () => {
        try {
          const d = f.contentDocument;
          if (!d || !d.body) return;
          if (!d.querySelector('style[data-command-code-rtl-font]')) {
            const st = d.createElement('style');
            st.setAttribute('data-command-code-rtl-font', '1');
            st.textContent = FONT_CSS;
            (d.head || d.documentElement).appendChild(st);
          }
          scan(d.body);
          scanComposers(d.body);
          new MutationObserver(() => {
            try { scan(d.body); scanComposers(d.body); } catch (_) {}
          }).observe(d.body, { childList: true, subtree: true, characterData: true });
        } catch (_) { /* cross-origin: cannot touch */ }
      };
      f.addEventListener('load', attach, true);
      attach();
    }
  };

  const start = () => {
    try { scan(document.body); } catch (_) {}
    try { scanComposers(document.body); } catch (_) {}
    try {
      new MutationObserver(schedule).observe(document.documentElement || document.body, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['class', 'dir', 'style', 'contenteditable', 'role']
      });
    } catch (_) {}
    try {
      new MutationObserver(watchFrames).observe(document.documentElement || document.body, {
        childList: true, subtree: true
      });
    } catch (_) {}
    watchFrames();
    /* Safety net for virtualised lists that swap nodes without mutations
       we can see, and for content that finishes streaming. */
    setInterval(() => {
      try { scan(document.body); scanComposers(document.body); watchFrames(); } catch (_) {}
    }, 1500);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
  window.addEventListener('load', schedule, { once: true });
})();
</script>
"""


def fail(msg: str) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def build_font_css() -> str:
    font_data = None
    mime = None
    for p in FONT_CANDIDATES:
        if p.is_file():
            font_data = p.read_bytes()
            mime = "font/ttf" if p.suffix.lower() == ".ttf" else "font/woff2"
            break
    if font_data is None:
        for p in FONT_SUBSETS:
            if p.is_file():
                font_data = p.read_bytes()
                mime = "font/woff2"
                break
    if font_data is None:
        fail("no Vazirmatn font file found; install Vazirmatn in ~/Library/Fonts")
    b64 = base64.b64encode(font_data).decode("ascii")
    fmt = "truetype" if mime == "font/ttf" else "woff2"
    src = f"url(data:{mime};base64,{b64}) format('{fmt}')"
    return (
        "@font-face{font-family:'Vazirmatn';font-style:normal;font-weight:100 900;"
        f"font-display:swap;src:{src};}}\n"
        "@font-face{font-family:'Vazirmatn Fallback';font-style:normal;font-weight:100 900;"
        f"font-display:swap;src:{src};}}\n"
        "html,body,input,textarea,button,select{font-family:'Vazirmatn'!important;}\n"
        "html{--font-ui:'Vazirmatn'!important;--font-mono:'Vazirmatn'!important;}\n"
        "body[dir='rtl'],[dir='rtl'],[data-cc-rtl]{font-family:'Vazirmatn'!important;}\n"
        "[data-cc-rtl]{unicode-bidi:plaintext;}\n"
    )


def patch_main_css(app: Path, font_css: str) -> str:
    """Append the Vazirmatn override to the renderer's main CSS bundle.

    This is the authoritative font fix: it does not depend on JavaScript or
    CSP at all. Returns the path of the patched CSS file.
    """
    css_dir = app / "Contents/Resources/app/out/renderer/assets"
    files = sorted(
        f for f in css_dir.glob("index-*.css")
        if RTL_MARKER not in f.read_text(encoding="utf-8", errors="ignore")
    )
    if not files:
        fail("could not find renderer index-*.css (unexpected app version)")
    css_path = files[0]
    with css_path.open("r", encoding="utf-8") as f:
        css = f.read()
    override = (
        "\n/* COMMAND_CODE_RTL_PATCH_V2: Vazirmatn override */\n"
        + font_css
        + "\n"
    )
    with css_path.open("w", encoding="utf-8") as f:
        f.write(css + override)
    return str(css_path)


def patch_main_process(app: Path) -> str:
    """Give the RTL copy its own userData directory.

    The app hardcodes its Electron app name through the bundled main process;
    changing Info.plist alone is not enough. Without this, both builds share
    ~/Library/Application Support/Command Code and can overwrite each other's
    settings and session state. We inject a guarded setPath() call using the
    exact Electron `app` binding from the bundle, so it survives minification
    changes as long as the import shape is the same.
    """
    main_js = app / "Contents/Resources/app/out/main/index.js"
    if not main_js.is_file():
        fail(f"main process bundle not found: {main_js}")
    text = main_js.read_text(encoding="utf-8", errors="ignore")
    if RTL_USER_DATA_MARKER in text:
        return str(main_js)

    m = re.search(r'\bapp\s+as\s+([A-Za-z_$][\w$]*)', text)
    if not m:
        fail("could not locate the Electron app binding in main/index.js")
    app_alias = m.group(1)
    injection = (
        f";/* {RTL_USER_DATA_MARKER} */"
        f"try{{{app_alias}.setPath('userData',"
        f"{app_alias}.getPath('appData')+'/'+{json.dumps(RTL_USER_DATA_NAME)});}}catch(e){{}}"
    )
    text = injection + text
    main_js.write_text(text, encoding="utf-8")
    return str(main_js)


def patch_index_html(original: bytes, font_css: str) -> bytes:
    text = original.decode("utf-8")
    if RTL_MARKER in text:
        return original  # already patched (idempotent)
    injection = INJECT_SCRIPT.replace("__FONT_CSS__", json.dumps(font_css))
    # The app ships a strict CSP with a SHA-256 allowlist for inline scripts.
    # An injected <script> is blocked unless its exact hash is added to
    # script-src. Compute the hash over the script's TEXT (no attributes).
    m = re.match(r"\s*(<script[^>]*>)(.*)(</script>)\s*$", injection, re.S)
    if not m:
        fail("internal error: injected script is not a single script tag")
    script_text = m.group(2)
    script_hash = "sha256-" + base64.b64encode(
        hashlib.sha256(script_text.encode("utf-8")).digest()
    ).decode("ascii")
    csp = re.search(r'(<meta http-equiv="Content-Security-Policy" content=")([^"]+)("\s*/>)', text)
    if not csp:
        fail("could not find CSP meta tag in index.html (unexpected app version)")
    policy = csp.group(2)
    sm = re.search(r"(script-src\s+)([^;]*)", policy)
    if not sm:
        fail("CSP has no script-src directive")
    if "unsafe-inline" not in sm.group(2):
        policy = policy[:sm.start(2)] + sm.group(2) + " '" + script_hash + "'" + policy[sm.end(2):]
        text = text[:csp.start(2)] + policy + text[csp.end(2):]
    # Put the engine AFTER </body>. It still runs during parsing, before React
    # paints, and this position survives changes to the <head> bundle tags.
    pos = text.rfind("</body>")
    if pos < 0:
        fail("could not find </body> in index.html (unexpected app version)")
    text = text[:pos] + injection + "\n" + text[pos:]
    return text.encode("utf-8")


def patch_info_plist(plist_path: Path) -> None:
    with plist_path.open("rb") as f:
        plist = plistlib.load(f)
    # Distinct identity so the RTL copy has its own preferences, keychain
    # entries and userData folder; the original stays untouched.
    plist["CFBundleIdentifier"] = RTL_BUNDLE_ID
    # CRITICAL: do NOT change CFBundleName. Electron locates its Helper apps
    # as "<CFBundleName> Helper*.app". Changing it causes a fatal startup
    # "Unable to find helper app" crash.
    plist["CFBundleDisplayName"] = RTL_DISPLAY_NAME
    with plist_path.open("wb") as f:
        plistlib.dump(plist, f)


def patch_localized_display_names(app: Path) -> int:
    """Rewrite CFBundleDisplayName in every *.lproj/InfoPlist.strings."""
    resources = app / "Contents" / "Resources"
    changed = 0
    for strings in resources.glob("*.lproj/InfoPlist.strings"):
        try:
            text = strings.read_bytes().decode("utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        new_text, n = re.subn(
            r'(CFBundleDisplayName\s*=\s*)"[^"]*"',
            rf'\1"{RTL_DISPLAY_NAME}"',
            text,
        )
        if n and new_text != text:
            strings.write_bytes(new_text.encode("utf-8"))
            changed += 1
    return changed


def resign(app: Path) -> None:
    subprocess.run(["codesign", "--force", "--sign", "-", "--deep", str(app)], check=True)


def verify(app: Path, smoke_test: bool = True) -> None:
    r = subprocess.run(
        ["codesign", "--verify", "--deep", "--strict", str(app)],
        capture_output=True, text=True,
    )
    if r.returncode != 0:
        fail(f"code signature verification failed: {r.stderr.strip()}")
    html = app / "Contents/Resources/app/out/renderer/index.html"
    if RTL_MARKER not in html.read_text(encoding="utf-8"):
        fail("RTL marker missing after patching; aborting")
    css_files = list((app / "Contents/Resources/app/out/renderer/assets").glob("index-*.css"))
    if not any(RTL_MARKER in f.read_text(encoding="utf-8", errors="ignore") for f in css_files):
        fail("Vazirmatn CSS override missing after patching; aborting")
    main_js = app / "Contents/Resources/app/out/main/index.js"
    if RTL_USER_DATA_MARKER not in main_js.read_text(encoding="utf-8", errors="ignore"):
        fail("separate userData patch missing after patching; aborting")
    print(f"  verified: signature OK, RTL marker present, index.html {html.stat().st_size:,} bytes, CSS override present, userData isolated")

    if smoke_test and sys.platform == "darwin":
        # Launch the real executable briefly and confirm it does NOT die with
        # a startup fatal (e.g. "Unable to find helper app").
        with (app / "Contents/Info.plist").open("rb") as f:
            exe_name = plistlib.load(f).get("CFBundleExecutable", "Command Code")
        exe = app / "Contents/MacOS" / exe_name
        proc = subprocess.Popen(
            [str(exe)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
        )
        try:
            time.sleep(12)
            if proc.poll() is not None:
                out = ""
                try:
                    out = proc.stdout.read() if proc.stdout else ""
                except Exception:
                    pass
                fail(f"RTL app exited during startup smoke test (code {proc.returncode}):\n{out[:1500]}")
            print("  smoke test: app stayed alive for 12s (no startup crash)")
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    proc.kill()


def remove_app(path: Path) -> bool:
    if not path.exists() and not path.is_symlink():
        return False
    if path.is_symlink():
        path.unlink()
    else:
        shutil.rmtree(path)
    print(f"  removed stale copy: {path}")
    return True


def uninstall(dest: Path) -> None:
    removed = False
    for path in dict.fromkeys([dest] + STALE_COPIES):
        removed = remove_app(path) or removed
    if not removed:
        print("Nothing to remove: no RTL copies found")


def main() -> None:
    ap = argparse.ArgumentParser(description="Build an RTL copy of Command Code")
    ap.add_argument("--source", type=Path, default=DEFAULT_SOURCE, help="original .app bundle")
    ap.add_argument("--dest", type=Path, default=DEFAULT_DEST, help="RTL .app bundle to create/refresh")
    ap.add_argument("--dry-run", action="store_true", help="validate inputs without writing")
    ap.add_argument("--uninstall", action="store_true", help="remove the RTL copy")
    args = ap.parse_args()

    if args.uninstall:
        uninstall(args.dest)
        return

    source: Path = args.source
    dest: Path = args.dest
    if not source.exists():
        fail(f"source app not found: {source}")
    html_path = source / "Contents/Resources/app/out/renderer/index.html"
    if not html_path.is_file():
        fail(f"renderer index.html not found in {source} (unexpected app layout)")
    if dest.resolve() == source.resolve():
        fail("destination must differ from source")
    font_css = build_font_css()
    old_html = html_path.read_bytes()
    new_html = patch_index_html(old_html, font_css)
    version = "unknown"
    try:
        with (source / "Contents/Info.plist").open("rb") as f:
            version = plistlib.load(f).get("CFBundleShortVersionString", "unknown")
    except Exception:
        pass
    print(f"Source : {source} (v{version})")
    print(f"Dest   : {dest}")
    print(f"Font   : Vazirmatn embedded ({len(font_css):,} bytes CSS)")
    print(f"HTML   : {len(old_html):,} -> {len(new_html):,} bytes")
    if args.dry_run:
        print("Dry run: no changes written")
        return

    print("Removing previous/stale RTL copies...")
    for path in dict.fromkeys(STALE_COPIES + [dest]):
        remove_app(path)

    print("Copying app bundle...")
    shutil.copytree(source, dest, symlinks=True)

    print("Patching main process (separate userData)...")
    main_path = patch_main_process(dest)
    print(f"  patched: {main_path}")

    print("Patching renderer CSS (Vazirmatn)...")
    css_path = patch_main_css(dest, font_css)
    print(f"  patched: {css_path}")

    print("Patching renderer index.html...")
    dst_html = dest / "Contents/Resources/app/out/renderer/index.html"
    dst_html.write_bytes(new_html)

    print("Updating Info.plist...")
    patch_info_plist(dest / "Contents/Info.plist")

    print("Updating localized display names...")
    n_locales = patch_localized_display_names(dest)
    print(f"  updated {n_locales} localized display names")

    print("Re-signing (ad-hoc)...")
    resign(dest)

    print("Verifying...")
    verify(dest)
    print(f"Done. Launch with: open \"{dest}\"")
    print("After each Command Code update, re-run this script to rebuild the RTL copy.")


if __name__ == "__main__":
    main()
