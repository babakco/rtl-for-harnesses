#!/usr/bin/env python3
"""patch-region-bypass.py — force hasValidAuth=true in Antigravity's language_server.

Why
---
Antigravity 2.x runs a Go "language server" (Contents/Resources/bin/language_server)
that owns sign-in and the model gateway. Before attaching the OAuth token it checks
one boolean (`hasValidAuth`, byte at struct offset 8). When Google decides the
account is not eligible for the current region, that boolean is false, the token is
never attached, and the UI ends at "User location is not supported for the API use"
or "Unable to verify account eligibility".

This script rewrites the single machine-code gate that produces that boolean:

    arm64 : ldrb w3,[x0,#8] ; tbz w3,#0,skip   ->  mov w3,#1 ; strb w3,[x0,#8]
    x86_64: cmp byte [rax+8],0 ; je short      ->  mov byte [rax+8],1 ; nop ; nop

so the token is always attached. It is the same byte gate used by the current
public patchers for Antigravity 2.x:

    - dalroot/antigravity-cleaner          (Apache-2.0)
    - QNIX-Dev/eligibility-antigravity-patcher (MIT)
    - DrAmir0240/Antigravity-Patcher       (GPL-3.0)
    - FTZ-OPUS/antigravity-macos-patcher   (GPL-3.0)

Scope
-----
Only the copy inside the RTL bundle is modified. The original
/Applications/Antigravity.app is never touched, and re-running the harness build
recreates the RTL copy from the pristine source, which restores this binary.

Usage
-----
    patch-region-bypass.py [--app APP] [--check] [--quiet]

    --app APP   App bundle to patch (default: /Applications/Antigravity RTL.app)
    --check     Only report state; do not write
    --quiet     Suppress the success line

Exit codes
----------
    0  patched (or already patched)
    1  --check found an unpatched binary
    2  usage / I/O error
    3  unsupported binary (signature not found or ambiguous)
"""

import argparse
import os
import re
import sys
import tempfile

DEFAULT_APP = "/Applications/Antigravity RTL.app"
BIN_REL = os.path.join("Contents", "Resources", "bin", "language_server")

# arm64: ldrb w3,[x0,#8] ; tbz w3,#0,skip ; <1-2 setup insns> ; stp x3,x4,[x0,#..]
ARM64_UNPATCHED = re.compile(
    rb"\x03\x20\x40\x39"                    # ldrb w3, [x0, #8]
    rb"[\x03\x23\x43\x63\x83\xa3\xc3\xe3]"  # tbz w3, #0 (Rt=w3)
    rb"..\x36"                              # branch + displacement
    rb"(?:....){1,2}"                       # 1-2 setup instructions
    rb"\x03\x10\x06\xa9",                   # stp x3, x4, [x0, #..]
    re.S,
)
ARM64_PATCHED = re.compile(
    rb"\x23\x00\x80\x52"                    # mov w3, #1
    rb"\x03\x20\x00\x39"                    # strb w3, [x0, #8]
    rb"(?:....){1,2}"
    rb"\x03\x10\x06\xa9",
    re.S,
)
ARM64_FIX = b"\x23\x00\x80\x52\x03\x20\x00\x39"

# x86_64: cmp byte [rax+8],0 ; je short
X64_UNPATCHED = re.compile(
    rb"\x80\x78\x08\x00\x74."               # cmp byte [rax+8], 0 ; je rel8
    rb"\x48\x8b.\x24.\x48\x89.\x60",
    re.S,
)
X64_PATCHED = re.compile(
    rb"\xc6\x40\x08\x01\x90\x90"            # mov byte [rax+8], 1 ; nop ; nop
    rb"\x48\x8b.\x24.\x48\x89.\x60",
    re.S,
)
X64_FIX = b"\xc6\x40\x08\x01\x90\x90"

GATES = (
    ("arm64", ARM64_UNPATCHED, ARM64_PATCHED, ARM64_FIX),
    ("x86_64", X64_UNPATCHED, X64_PATCHED, X64_FIX),
)


def fail(message, code=2):
    sys.stderr.write("error: %s\n" % message)
    raise SystemExit(code)


def atomic_write(path, data):
    """Replace path with data atomically, preserving mode and ownership."""
    directory = os.path.dirname(path)
    mode = os.stat(path).st_mode & 0o777
    fd, tmp = tempfile.mkstemp(prefix=".language_server.", dir=directory)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def detect(data):
    """Return (state, arch, offset, fix) where state is patched|unpatched|unknown."""
    for arch, _unpatched, patched, _fix in GATES:
        matches = list(patched.finditer(data))
        if len(matches) > 1:
            return ("ambiguous", arch, matches[0].start(), None)
        if matches:
            return ("patched", arch, matches[0].start(), None)

    hits = []
    for arch, unpatched, _patched, fix in GATES:
        hits.extend((m.start(), arch, fix) for m in unpatched.finditer(data))

    if not hits:
        return ("unknown", None, None, None)
    if len(hits) > 1:
        return ("ambiguous", hits[0][1], hits[0][0], None)
    offset, arch, fix = hits[0]
    return ("unpatched", arch, offset, fix)


def main(argv):
    parser = argparse.ArgumentParser(
        description="Force hasValidAuth=true in Antigravity's language_server.",
    )
    parser.add_argument("--app", default=DEFAULT_APP, help="app bundle to patch")
    parser.add_argument("--check", action="store_true", help="report state only")
    parser.add_argument("--quiet", action="store_true", help="suppress success line")
    args = parser.parse_args(argv)

    binary = os.path.join(args.app, BIN_REL)
    if not os.path.isfile(binary):
        fail("language_server not found: %s" % binary)

    try:
        with open(binary, "rb") as fh:
            data = fh.read()
    except OSError as exc:
        fail("cannot read %s: %s" % (binary, exc))

    state, arch, offset, fix = detect(data)

    if state == "ambiguous":
        fail(
            "gate signature is not unique in %s (arch=%s, first match 0x%x); "
            "refusing to guess" % (binary, arch, offset or 0),
            3,
        )
    if state == "unknown":
        fail(
            "gate signature not found in %s (unsupported Antigravity build?)" % binary,
            3,
        )

    where = "0x%x" % offset
    if state == "patched":
        if not args.quiet:
            print("region-bypass: already patched (%s) @ %s" % (arch, where))
        return 0

    if args.check:
        print("region-bypass: unpatched (%s) @ %s" % (arch, where))
        return 1

    patched = bytearray(data)
    patched[offset:offset + len(fix)] = fix
    try:
        atomic_write(binary, bytes(patched))
    except OSError as exc:
        fail("cannot write %s: %s" % (binary, exc))

    if not args.quiet:
        print("region-bypass: patched (%s) @ %s" % (arch, where))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except KeyboardInterrupt:
        sys.exit(130)
