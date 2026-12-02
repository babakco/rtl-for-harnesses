#!/usr/bin/env python3
"""Unit tests for patch_launch.build_patched_launch (runtime-seed hook).

Run:  python3 tests/test_patch_launch.py
No app or asar needed: uses a synthetic launch.cjs with the real anchor.
"""
import base64
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
HARNESS = os.path.dirname(HERE)
sys.path.insert(0, HARNESS)

import patch_launch  # noqa: E402

FAKE_LAUNCH = (
    '"use strict";\n'
    "// fake bootstrap head\n"
    "n.businessReady=()=>{};s||l.starting();try{await import((0,Nr.pathToFileURL)"
    "(Ve.default.join(o.root,o.entry)).href)}catch(P){console.error(P)}\n"
    'var Xe=require("electron");hn().catch(()=>{});\n'
)


class TestBuildPatchedLaunch(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="mimo-launch-test.")
        self.addCleanup(self.tmp.cleanup)
        self.js = os.path.join(self.tmp.name, "rtl-fa.js")
        self.css = os.path.join(self.tmp.name, "rtl-fa.css")
        self.fonts = os.path.join(self.tmp.name, "fonts")
        os.makedirs(self.fonts)
        with open(self.js, "w", encoding="utf-8") as fh:
            fh.write('/* rtl js v0 */ (function(){console.log("[mimo-rtl] active");})();\n')
        with open(self.css, "w", encoding="utf-8") as fh:
            fh.write(
                "@font-face{font-family:\"Vazirmatn\";"
                "src:url(\"./assets/vazirmatn-regular.woff2\");}\n"
                ".mimo-rtl-fa{direction:rtl;}\n"
            )
        with open(os.path.join(self.fonts, "vazirmatn-regular.woff2"), "wb") as fh:
            fh.write(b"FAKEWOFF2DATA")

    def build(self, launch_text=FAKE_LAUNCH):
        return patch_launch.build_patched_launch(
            launch_text, self.js, self.css, self.fonts, "9.9.9"
        )

    def test_hook_installed_and_anchor_preserved(self):
        patched = self.build()
        self.assertIn("mimo-rtl launch patch v9.9.9", patched)
        self.assertIn("Ve.default.join(o.root,o.entry)", patched)
        self.assertIn("await import((0,Nr.pathToFileURL)", patched)
        self.assertNotIn(patch_launch.ANCHOR, patched)
        # Hook wires the right Electron APIs.
        for needle in ("web-contents-created", "dom-ready", "insertCSS",
                       "executeJavaScript", "cssOrigin", "__mimoRTL_JS",
                       "__mimoRTL_CSS", "require('electron')"):
            self.assertIn(needle, patched, needle)

    def test_payload_roundtrip_and_fonts_inlined(self):
        patched = self.build()
        import re
        m_js = re.search(r"__mimoRTL_JS=Buffer\.from\('([A-Za-z0-9+/=]+)'", patched)
        m_css = re.search(r"__mimoRTL_CSS=Buffer\.from\('([A-Za-z0-9+/=]+)'", patched)
        self.assertIsNotNone(m_js)
        self.assertIsNotNone(m_css)
        self.assertIn("[mimo-rtl] active", base64.b64decode(m_js.group(1)).decode())
        css = base64.b64decode(m_css.group(1)).decode()
        self.assertIn("data:font/woff2;base64,", css)
        self.assertNotIn("./assets/", css)
        self.assertIn("FAKEWOFF2DATA", base64.b64decode(
            css.split("data:font/woff2;base64,")[1].split('"')[0]).decode(
            "utf-8", "ignore"))

    def test_missing_anchor_fails_loudly(self):
        with self.assertRaises(SystemExit):
            self.build('"use strict";\n// no anchor here\n')

    def test_missing_font_fails_loudly(self):
        with open(self.css, "w", encoding="utf-8") as fh:
            fh.write('@font-face{src:url("./assets/nope.woff2");}\n')
        with self.assertRaises(SystemExit):
            self.build()


if __name__ == "__main__":
    unittest.main(verbosity=2)
