#!/usr/bin/env python3
"""Build a patched launch.cjs for the runtime-seed layout (MiMo >= 26.1106).

Why this file exists
--------------------
Old MiMo versions shipped the renderer inside app.asar
(out/renderer/index.html). patch_asar.py could surgically inject the RTL
payload there. Starting with 26.1106.61620 the app switched layout:

    app.asar                -> stub with only launch.cjs + package.json
    runtime-res/seed/*.zip  -> signed runtime (18k files, Ed25519 manifest)
    runtime-res/*.json      -> manifest + signature (key mimo-runtime-k1)

The renderer now lives in the signed seed zip
(renderer/static/index.html). It is extracted to the *shared* userData
runtime and verified against the signed manifest on launch, so:

  * repacking the zip breaks the signature (no private key available);
  * editing the extracted files pollutes the original app too (same disk
    cache) and is silently repaired on the next verification.

This script takes a different route. launch.cjs (the bootstrap inside the
stub app.asar) is the one place that *is* patchable: ElectronAsarIntegrity
is refreshed by patch-xiaomi-mimo-rtl.sh after any asar change. We embed
the RTL payload (base64) in launch.cjs and hook every webContents via
app.on('web-contents-created') -> on 'dom-ready' inject the CSS
(insertCSS, cssOrigin=user) and the JS (executeJavaScript). Nothing on
disk inside the signed runtime is touched, and the original app (with its
unpatched launch.cjs) is unaffected.

The hook is installed right before the main entry is imported:

    s||l.starting();try{await import((0,Nr.pathToFileURL)(Ve.default.join(o.root,o.entry)).href)}

Everything inside try/catch: a hook failure must never break startup.

Usage:
  patch_launch.py <src.asar> <dst.asar> --js rtl-fa.js --css rtl-fa.css \
      --fonts-dir fonts/ --version 1.1.0
"""
import argparse
import base64
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PATCH_ASAR = os.path.join(HERE, "patch_asar.py")

# Exact anchor in the bootstrap tail (26.1106.61620). If the vendor changes
# this, we fail loudly instead of silently shipping an unhooked app.
ANCHOR = (
    "s||l.starting();try{await import((0,Nr.pathToFileURL)"
    "(Ve.default.join(o.root,o.entry)).href)}"
)
MARKER = "mimo-rtl launch patch"


def die(msg):
    print(f"[patch-launch] {msg}", file=sys.stderr)
    raise SystemExit(1)


def inline_font_data_uris(css, fonts_dir):
    """Replace ./assets/<font>.woff2 refs with data-URI fonts (for insertCSS).

    insertCSS needs self-contained CSS: relative font URLs would not
    resolve from an in-memory stylesheet. Same transform as the classic
    renderer build, done here at patch time.
    """
    refs = sorted(set(re.findall(r"\./assets/([A-Za-z0-9._-]+)", css)))
    out = css
    for f in refs:
        if not f.endswith(".woff2"):
            die(f"unexpected css asset ref: .assets/{f} (only .woff2 supported)")
        fpath = os.path.join(fonts_dir, f)
        if not os.path.isfile(fpath):
            die(f"font referenced by css not found: {fpath}")
        with open(fpath, "rb") as fh:
            uri = "data:font/woff2;base64," + base64.b64encode(fh.read()).decode("ascii")
        out = out.replace("./assets/" + f, uri)
    return out


def build_snippet(js_b64, css_b64, version):
    # NOTE: single quotes around base64 are safe (alphabet has no quotes).
    # Everything is nested in try/catch: the hook must never break startup.
    snippet = (
        "try{/* " + MARKER + " v" + version + " (runtime-seed layout): "
        "inject RTL payload on dom-ready of every webContents */"
        "var __mimoRTL_JS=Buffer.from('" + js_b64 + "','base64').toString('utf8');"
        "var __mimoRTL_CSS=Buffer.from('" + css_b64 + "','base64').toString('utf8');"
        "try{var __mimoEl=require('electron');"
        "var __mimoApp=__mimoEl&&__mimoEl.app;"
        "function __mimoInject(__wc){"
        "try{if(!__wc||__wc.isDestroyed())return;"
        "try{var __p=__wc.insertCSS(__mimoRTL_CSS,{cssOrigin:'user'});"
        "if(__p&&__p.catch)__p.catch(function(){});}catch(__e){}"
        "try{var __q=__wc.executeJavaScript(__mimoRTL_JS);"
        "if(__q&&__q.catch)__q.catch(function(){});}catch(__e){}"
        "}catch(__e){}}"
        "function __mimoHook(__wc){"
        "try{__wc.once('dom-ready',function(){__mimoInject(__wc);});}catch(__e){}}"
        "if(__mimoApp&&__mimoApp.on){"
        "__mimoApp.on('web-contents-created',function(__e,__wc){__mimoHook(__wc);});"
        "}}catch(__e){}"
        "}catch(__e){}"
    )
    return snippet


def build_patched_launch(launch_text, js_path, css_path, fonts_dir, version):
    """Return launch.cjs text with the RTL hook installed (testable core)."""
    count = launch_text.count(ANCHOR)
    if count != 1:
        die(
            f"anchor not found exactly once in launch.cjs (found {count}). "
            "The bootstrap layout changed; resolve this before shipping."
        )
    with open(js_path, encoding="utf-8") as fh:
        js_text = fh.read()
    with open(css_path, encoding="utf-8") as fh:
        css_text = fh.read()
    css_inlined = inline_font_data_uris(css_text, fonts_dir)
    js_b64 = base64.b64encode(js_text.encode("utf-8")).decode("ascii")
    css_b64 = base64.b64encode(css_inlined.encode("utf-8")).decode("ascii")
    snippet = build_snippet(js_b64, css_b64, version)
    replacement = (
        "s||l.starting();" + snippet
        + ";try{await import((0,Nr.pathToFileURL)(Ve.default.join(o.root,o.entry)).href)}"
    )
    patched = launch_text.replace(ANCHOR, replacement, 1)
    # Self-checks: marker present, main import preserved, no anchor left.
    assert MARKER in patched
    assert "Ve.default.join(o.root,o.entry)" in patched
    assert ANCHOR not in patched
    # Payload round-trip: decode what we embedded and compare sizes.
    m_js = re.search(r"__mimoRTL_JS=Buffer\.from\('([A-Za-z0-9+/=]+)'", patched)
    m_css = re.search(r"__mimoRTL_CSS=Buffer\.from\('([A-Za-z0-9+/=]+)'", patched)
    assert m_js and base64.b64decode(m_js.group(1)).decode("utf-8") == js_text
    assert m_css and base64.b64decode(m_css.group(1)).decode("utf-8") == css_inlined
    return patched


def run(cmd):
    print("  [patch-launch] " + " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


def main():
    ap = argparse.ArgumentParser(description="Patch launch.cjs with the RTL hook")
    ap.add_argument("src", help="source app.asar")
    ap.add_argument("dst", help="destination app.asar")
    ap.add_argument("--js", required=True, help="rtl-fa.js payload")
    ap.add_argument("--css", required=True, help="rtl-fa.css payload")
    ap.add_argument("--fonts-dir", required=True, help="dir with vazirmatn-*.woff2")
    ap.add_argument("--version", default="1.1.0", help="payload version")
    args = ap.parse_args()

    if not os.path.isfile(args.src):
        die(f"missing src asar: {args.src}")
    for f in (args.js, args.css):
        if not os.path.isfile(f):
            die(f"missing payload file: {f}")
    if not os.path.isdir(args.fonts_dir):
        die(f"missing fonts dir: {args.fonts_dir}")

    with tempfile.TemporaryDirectory(prefix="mimo-launch.") as tmp:
        src_launch = os.path.join(tmp, "launch.cjs")
        patched_launch = os.path.join(tmp, "launch.patched.cjs")
        run(["python3", PATCH_ASAR, args.src, "--extract", "launch.cjs=" + src_launch])
        with open(src_launch, encoding="utf-8") as fh:
            launch_text = fh.read()
        patched = build_patched_launch(
            launch_text, args.js, args.css, args.fonts_dir, args.version
        )
        with open(patched_launch, "w", encoding="utf-8") as fh:
            fh.write(patched)
        # Syntax gate (CommonJS file): never ship a broken bootstrap.
        r = subprocess.run(["node", "--check", patched_launch],
                           capture_output=True, text=True)
        if r.returncode != 0:
            die(f"patched launch.cjs failed node --check:\n{r.stderr[:2000]}")
        run(["python3", PATCH_ASAR, args.src, args.dst,
             "--replace", "launch.cjs=" + patched_launch])
    print(f"[patch-launch] {args.src} -> {args.dst} "
          f"({len(patched) - len(launch_text):+d} bytes, hook v{args.version})")


if __name__ == "__main__":
    main()
