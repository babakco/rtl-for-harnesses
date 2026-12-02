#!/usr/bin/env python3
"""
AWS Quick -> AWS Quick-RTL patcher (macOS).

Creates/refreshes a separate RTL copy of the installed Amazon Quick / AWS Quick
app. The original app is never modified. Re-run after every AWS Quick update to
rebuild the RTL copy from the current original.

What it does:
  1. Copies /Applications/Amazon Quick.app to /Applications/AWS Quick-RTL.app
     and sets the bundle display name to "AWS Quick-RTL". The bundle folder
     name keeps the original prefix because Electron locates its Helper apps
     from the bundle's file name; renaming the folder breaks the launch.
  2. Injects a self-contained RTL engine into dist/renderer/index.html inside
     the copy's app.asar:
       - Vazirmatn font (bundled as data: URIs, no network needed)
       - any paragraph/sentence containing a Persian character is displayed
         RTL as a whole, even when it starts with Latin text
       - applies to chat input, model answers, and other displayed text
         (file viewers / Markdown / HTML viewers included where they use
         normal DOM text)
  3. Renames the copy's bundle identifiers so it is a distinct app, updates
     the asar integrity hash in Info.plist, and ad-hoc re-signs the copy.
  4. Verifies the result: code signature, the RTL marker in index.html, and
     EVERY file in the rebuilt asar against its recorded SHA-256 (so a wrong
     payload offset cannot ship silently), then starts the copy once with a
     throw-away profile to prove it does not crash on launch.

ASAR FORMAT NOTE (learned the hard way on 1.2.4759): the header is a chain of
Chromium Pickles whose innermost length field is the JSON length BEFORE 4-byte
alignment. The payload starts at 16 + align4(json_len), not 16 + json_len.
1.2.4759's header length is not 4-aligned, so using the raw length shifts every
file by 2 bytes (leading junk, truncated tails, corrupt JS bundles) even though
the archive still parses.

Usage:
  python3 patch-aws-quick-rtl.py
  python3 patch-aws-quick-rtl.py --source "/Applications/Amazon Quick.app" --dest "/Applications/AWS Quick-RTL.app"
  python3 patch-aws-quick-rtl.py --uninstall     # removes only the RTL copy
  python3 patch-aws-quick-rtl.py --dry-run       # validate, no writes
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

DEFAULT_SOURCE = Path("/Applications/Amazon Quick.app")
# The .app FOLDER name is what the user sees in /Applications / Finder, so it
# carries the "-RTL" suffix exactly as requested. Electron finds its Helper
# apps via CFBundleName (NOT the folder name), so we deliberately leave
# CFBundleName = "AWS Quick" untouched in Info.plist; only CFBundleDisplayName
# is changed. This is the same arrangement the original app already uses
# (folder "Amazon Quick", CFBundleName "AWS Quick", helpers "AWS Quick Helper").
DEFAULT_DEST = Path("/Applications/AWS Quick-RTL.app")
RTL_MARKER = "AWS_QUICK_RTL_PATCH_V1"

# Stale copies from earlier attempts. Removing them on every run guarantees a
# single, unambiguous RTL app in /Applications. The original is never touched.
STALE_COPIES = [
    Path("/Applications/Amazon Quick - RTL.app"),
    Path("/Applications/AWS Quick - RTL.app"),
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
<script data-aws-quick-rtl="1" data-marker="AWS_QUICK_RTL_PATCH_V1">
/* AWS_QUICK_RTL_PATCH_V1: Vazirmatn + block-level RTL for Persian text.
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
  if (window.__awsQuickRtl) return;
  window.__awsQuickRtl = true;

  /* ---- font (data URI, works under the app's CSP) ---- */
  const FONT_CSS = __FONT_CSS__;
  try {
    const style = document.createElement('style');
    style.setAttribute('data-aws-quick-rtl-font', '1');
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

  const MARK = 'data-aws-rtl';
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
      if (f.dataset.awsQuickRtlFrame === '1') continue;
      f.dataset.awsQuickRtlFrame = '1';
      const attach = () => {
        try {
          const d = f.contentDocument;
          if (!d || !d.body) return;
          if (!d.querySelector('style[data-aws-quick-rtl-font]')) {
            const st = d.createElement('style');
            st.setAttribute('data-aws-quick-rtl-font', '1');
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


def align4(n: int) -> int:
    """Chromium Pickle pads every written value to a 4-byte boundary."""
    return n + (-n) % 4


def read_asar_entry(asar_path: Path, parts: list[str]) -> tuple[dict, bytes, int, bytes]:
    """Return (header, entry bytes, payload_base, raw_header) for a path in an asar."""
    with asar_path.open("rb") as f:
        head = f.read(16)
        if len(head) < 16 or not head[:4] in (b"\x04\x00\x00\x00", b"\x02\x00\x00\x00"):
            fail(f"unexpected asar header in {asar_path}")
        header_size = struct.unpack("<I", head[12:16])[0]
        raw_header = f.read(header_size)
        header = json.loads(raw_header.decode("utf-8"))
        # The JSON string is padded to a 4-byte boundary before the payload. The
        # length field stores the UNPADDED size, so using 16 + header_size lands
        # 2 bytes early whenever header_size % 4 == 2 and silently shifts every
        # file in the archive (corrupts JS bundles). 1.2.4759 is such a build.
        payload_base = 16 + align4(header_size)
        node = header
        for part in parts:
            node = node["files"][part]
        f.seek(payload_base + int(node["offset"]))
        data = f.read(int(node["size"]))
    return header, data, payload_base, raw_header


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
    src = f"url(data:{mime};base64,{b64}) format('{'truetype' if mime == 'font/ttf' else 'woff2'}')"
    return (
        "@font-face{font-family:'Vazirmatn';font-style:normal;font-weight:100 900;"
        f"font-display:swap;src:{src};}}\n"
        "html,body,input,textarea,button,select{font-family:'Vazirmatn',-apple-system,"
        "BlinkMacSystemFont,'Segoe UI',sans-serif!important;}\n"
        "body[dir='rtl'],[dir='rtl'],[data-aws-rtl]{font-family:'Vazirmatn',sans-serif!important;}\n"
        "[data-aws-rtl]{unicode-bidi:plaintext;}\n"
    )


def patch_index_html(original: bytes, font_css: str) -> bytes:
    text = original.decode("utf-8")
    if RTL_MARKER in text:
        return original  # already patched (idempotent)
    marker = '<script type="module" crossorigin src="./assets/index-'
    pos = text.find(marker)
    if pos < 0:
        fail("could not find renderer module script tag in index.html (unexpected app version)")
    injection = INJECT_SCRIPT.replace("__FONT_CSS__", json.dumps(font_css))
    text = text[:pos] + injection + "\n    " + text[pos:]
    return text.encode("utf-8")


def write_asar_with_patch(src_asar: Path, dst_asar: Path, new_index: bytes) -> str:
    """Copy the asar, replacing only dist/renderer/index.html in place.

    Returns the new SHA-256 of the asar HEADER (for Info.plist integrity).
    """
    header, old_index, payload_base, raw_header = read_asar_entry(src_asar, ["dist", "renderer", "index.html"])
    node = header["files"]["dist"]["files"]["renderer"]["files"]["index.html"]
    old_offset = int(node["offset"])
    old_size = int(node["size"])
    delta = len(new_index) - old_size
    new_size = old_size + delta

    # Recompute per-file and per-block hashes for the changed entry.
    digest = hashlib.sha256(new_index).hexdigest()
    node["size"] = new_size
    node["integrity"] = {
        "algorithm": "SHA256",
        "hash": digest,
        "blockSize": 4 * 1024 * 1024,
        "blocks": [digest],
    }
    # Offsets of files after the replaced one shift by delta.
    def shift(node_: dict) -> None:
        for entry in node_.get("files", {}).values():
            if "files" in entry:
                shift(entry)
            elif "offset" in entry and int(entry["offset"]) > old_offset:
                entry["offset"] = str(int(entry["offset"]) + delta)
    shift(header)

    new_header = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    # Canonical asar header is a chain of Chromium Pickles before the JSON:
    #   [4][align4(json_len) + 8][align4(json_len) + 4][json_len][JSON][NUL pad]
    # The innermost length field (bytes 12:16) is the UNPADDED JSON byte length
    # and the payload starts at 16 + align4(json_len). 1.2.4759 uses a JSON
    # length of 1467966 (not 4-aligned), so the padding is mandatory here.
    n = len(new_header)
    pad = (-n) % 4
    new_prefix = struct.pack("<IIII", 4, align4(n) + 8, align4(n) + 4, n)

    # Electron's ElectronAsarIntegrity hash covers the ASAR HEADER only: the
    # JSON string of exactly `n` bytes, WITHOUT the alignment padding.
    header_hash = hashlib.sha256(new_header).hexdigest()

    dst_asar.parent.mkdir(parents=True, exist_ok=True)
    with src_asar.open("rb") as src, dst_asar.open("wb") as dst:
        # write new header
        dst.write(new_prefix)
        dst.write(new_header)
        dst.write(b"\x00" * pad)
        # copy payload before the changed file (same relative offsets)
        src.seek(payload_base)
        remaining = old_offset
        while remaining > 0:
            chunk = src.read(min(1024 * 1024, remaining))
            if not chunk:
                fail("unexpected end of source asar")
            dst.write(chunk)
            remaining -= len(chunk)
        # write patched file
        dst.write(new_index)
        # copy rest of payload
        src.seek(payload_base + old_offset + old_size)
        while True:
            chunk = src.read(1024 * 1024)
            if not chunk:
                break
            dst.write(chunk)
    return header_hash


def patch_info_plist(plist_path: Path, asar_sha256: str) -> None:
    with plist_path.open("rb") as f:
        plist = plistlib.load(f)
    # Distinct identity so the RTL copy has its own preferences, keychain
    # entries and userData folder; the original stays untouched.
    plist["CFBundleIdentifier"] = "com.amazon.QuickWork.mac.rtl"
    # CRITICAL: do NOT change CFBundleName. Electron locates its Helper apps
    # as "<CFBundleName> Helper*.app" (here: "AWS Quick Helper*.app"). Changing
    # it causes the fatal "Unable to find helper app" crash on launch. The
    # original app already has folder "Amazon Quick" but CFBundleName
    # "AWS Quick" — the folder name and helper name are independent.
    plist["CFBundleDisplayName"] = "AWS Quick-RTL"
    integrity = plist.get("ElectronAsarIntegrity", {}).get("Resources/app.asar")
    if isinstance(integrity, dict):
        integrity["hash"] = asar_sha256
    with plist_path.open("wb") as f:
        plistlib.dump(plist, f)


def patch_localized_display_names(app: Path) -> int:
    """Rewrite CFBundleDisplayName in every *.lproj/InfoPlist.strings.

    The app sets LSHasLocalizedDisplayName=true, so Finder shows the name from
    these files, NOT from Info.plist. If they keep saying "AWS Quick" the RTL
    copy appears in /Applications under the same name as the original.
    Files are old-style ASCII .strings ("Key" = "Value";), handled as text.
    """
    resources = app / "Contents" / "Resources"
    changed = 0
    for strings in resources.glob("*.lproj/InfoPlist.strings"):
        try:
            raw = strings.read_bytes()
            text = raw.decode("utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        # Replace only the value of the CFBundleDisplayName entry.
        new_text, n = re.subn(
            r'(CFBundleDisplayName\s*=\s*)"[^"]*"',
            r'\1"AWS Quick-RTL"',
            text,
        )
        if n == 0:
            continue
        if new_text != text:
            strings.write_bytes(new_text.encode("utf-8"))
            changed += 1
    return changed


def resign(app: Path) -> None:
    # Remove the original signature (copied from the source app) before
    # ad-hoc signing the modified bundle.
    subprocess.run(["codesign", "--force", "--sign", "-", "--deep", str(app)], check=True)


def verify_asar(app: Path) -> None:
    """Re-read the built asar and check every file against its recorded hash.

    This is the guard that catches a wrong payload_base: an off-by-N payload
    start still produces a structurally valid asar, but every file's SHA-256
    stops matching the integrity block stored in the header.
    """
    asar = app / "Contents/Resources/app.asar"
    with asar.open("rb") as f:
        head = f.read(16)
        if len(head) < 16:
            fail("asar is truncated")
        header_size = struct.unpack("<I", head[12:16])[0]
        raw = f.read(header_size)
        header = json.loads(raw.decode("utf-8"))
        base = 16 + align4(header_size)
        with (app / "Contents/Info.plist").open("rb") as pf:
            plist = plistlib.load(pf)
        expected = (plist.get("ElectronAsarIntegrity", {})
                    .get("Resources/app.asar", {}).get("hash"))
        if hashlib.sha256(raw).hexdigest() != expected:
            fail("asar header hash does not match Info.plist ElectronAsarIntegrity")

        def walk(node):
            for entry in node.get("files", {}).values():
                if "files" in entry:
                    yield from walk(entry)
                else:
                    yield entry

        checked = 0
        for entry in walk(header):
            if "offset" not in entry or "integrity" not in entry:
                continue
            size = int(entry["size"])
            f.seek(base + int(entry["offset"]))
            data = f.read(size)
            if len(data) != size:
                fail(f"asar truncated while reading an entry of {size:,} bytes")
            if hashlib.sha256(data).hexdigest() != entry["integrity"]["hash"]:
                fail(f"asar payload misaligned: entry hash mismatch at offset "
                     f"{entry['offset']} (size {size:,})")
            checked += 1
    print(f"  verified: {checked:,} asar entries match their integrity hashes")


def verify(app: Path, smoke_test: bool = True) -> None:
    r = subprocess.run(["codesign", "--verify", "--deep", "--strict", str(app)], capture_output=True, text=True)
    if r.returncode != 0:
        fail(f"code signature verification failed: {r.stderr.strip()}")
    # Confirm the injected marker is present in the final asar.
    asar = app / "Contents/Resources/app.asar"
    _, data, _, _ = read_asar_entry(asar, ["dist", "renderer", "index.html"])
    if RTL_MARKER not in data.decode("utf-8"):
        fail("RTL marker missing after patching; aborting")
    print(f"  verified: signature OK, RTL marker present, asar {asar.stat().st_size:,} bytes")
    verify_asar(app)

    if smoke_test and sys.platform == "darwin":
        # Launch the real executable briefly and confirm it does NOT die with
        # a startup fatal (e.g. "Unable to find helper app"). This is what
        # caught the earlier broken copy. We terminate it after the check.
        #
        # Two environment details are mandatory here:
        #   - ELECTRON_RUN_AS_NODE must be unset. Agent shells (and anything
        #     spawned from an Electron host) often export it; with it set the
        #     binary runs as plain Node, rejects every Chromium switch and
        #     exits 0 in ~0.07s, which looks exactly like a broken build.
        #   - QUICKWORK_USER_DATA_DIR gives the probe a throw-away profile and
        #     an isolated mode, so it neither fights the original app for the
        #     single-instance lock nor touches the real settings.
        import time
        exe = app / "Contents/MacOS"  # executable name read from Info.plist
        with (app / "Contents/Info.plist").open("rb") as f:
            exe_name = plistlib.load(f).get("CFBundleExecutable", "Amazon Quick")
        probe_profile = tempfile.mkdtemp(prefix="aws-quick-rtl-smoke-")
        env = {k: v for k, v in os.environ.items() if k != "ELECTRON_RUN_AS_NODE"}
        env["QUICKWORK_USER_DATA_DIR"] = probe_profile
        proc = subprocess.Popen(
            [str(exe / exe_name)],
            env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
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
            shutil.rmtree(probe_profile, ignore_errors=True)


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
    ap = argparse.ArgumentParser(description="Build an RTL copy of AWS Quick")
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
    asar = source / "Contents/Resources/app.asar"
    if not asar.is_file():
        fail(f"app.asar not found in {source}")
    font_css = build_font_css()
    _, old_html, _, _ = read_asar_entry(asar, ["dist", "renderer", "index.html"])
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

    # Remove ALL prior RTL copies (including stale ones from earlier attempts)
    # so /Applications ends up with exactly one RTL app.
    print("Removing previous/stale RTL copies...")
    for path in dict.fromkeys(STALE_COPIES + [dest]):
        remove_app(path)

    print("Copying app bundle...")
    shutil.copytree(source, dest, symlinks=True)

    print("Patching app.asar...")
    asar_sha = write_asar_with_patch(asar, dest / "Contents/Resources/app.asar", new_html)

    print("Updating Info.plist...")
    patch_info_plist(dest / "Contents/Info.plist", asar_sha)

    print("Updating localized display names...")
    n_locales = patch_localized_display_names(dest)
    print(f"  updated {n_locales} localized display names")

    print("Re-signing (ad-hoc)...")
    resign(dest)

    print("Verifying...")
    verify(dest)
    print(f"Done. Launch with: open \"{dest}\"")
    print("After each AWS Quick update, re-run this script to rebuild the RTL copy.")


if __name__ == "__main__":
    main()
