#!/usr/bin/env python3
# =============================================================================
# QwenWork-RTL — share skills + MCP config from the stock app into every
# isolated RTL instance.
# -----------------------------------------------------------------------------
# Usage:
#   sync_shared.py [--dry-run] [root ...]
#
# Default roots: ~/.qwenworkrtl1 … ~/.qwenworkrtl5 (plus ~/.qwenworkrtl when the
# base RTL build uses an isolated profile).
#
# Why this is needed
# ------------------
# Each isolated instance gets its own SDK root (~/.qwenworkrtlN) so it can hold
# an independent account. That root also holds the skills and the MCP config, so
# by default an RTL instance starts with only the built-in skills and no MCP
# servers. This script bridges the gap:
#
#   skills/<name>   -> symlinked from ~/.qwenwork/skills/<name> when missing
#                      (built-in skills the instance already provisioned are
#                      left alone; only what is missing gets linked)
#   mcp.json        -> symlinked to ~/.qwenwork/mcp.json
#   mcp_auth.json   -> symlinked to ~/.qwenwork/mcp_auth.json
#
# Symlinks (not copies) so that a server or skill added in the stock app shows
# up in every RTL instance immediately, with no re-run.
#
# Safe to run repeatedly. Never overwrites a real file or directory that already
# exists in the target root.
# =============================================================================
import os
import sys

HOME = os.path.expanduser('~')
MAIN_ROOT = os.path.join(HOME, '.qwenwork')

DEFAULT_ROOTS = ([os.path.join(HOME, '.qwenworkrtl')] +
                 [os.path.join(HOME, '.qwenworkrtl%d' % i) for i in range(1, 6)])

SHARED_FILES = ['mcp.json', 'mcp_auth.json']


def link_path(src, dst, dry_run, report):
    """Create dst as a symlink to src. Never clobber an existing real entry."""
    if os.path.islink(dst):
        if os.path.realpath(dst) == os.path.realpath(src):
            report.append('  = %s (already linked)' % dst)
            return False
        report.append('  ! %s (points elsewhere, left alone)' % dst)
        return False
    if os.path.exists(dst):
        report.append('  ! %s (real entry exists, left alone)' % dst)
        return False
    if dry_run:
        report.append('  + %s -> %s (dry-run)' % (dst, src))
        return True
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    try:
        os.symlink(src, dst)
    except OSError as exc:
        report.append('  x %s (%s)' % (dst, exc))
        return False
    report.append('  + %s -> %s' % (dst, src))
    return True


def sync_root(root, dry_run):
    report = []
    changed = 0

    if not os.path.isdir(root):
        report.append('  - %s (missing, skipped)' % root)
        return report, 0

    # ---- skills: link only what the instance does not already have ----------
    main_skills = os.path.join(MAIN_ROOT, 'skills')
    target_skills = os.path.join(root, 'skills')
    if os.path.isdir(main_skills):
        if not dry_run:
            os.makedirs(target_skills, exist_ok=True)
        for name in sorted(os.listdir(main_skills)):
            if name.startswith('.'):
                continue
            src = os.path.join(main_skills, name)
            if not os.path.isdir(src):
                continue
            dst = os.path.join(target_skills, name)
            if link_path(src, dst, dry_run, report):
                changed += 1
    else:
        report.append('  - %s (no skills dir in stock root)' % main_skills)

    # ---- MCP config ---------------------------------------------------------
    for name in SHARED_FILES:
        src = os.path.join(MAIN_ROOT, name)
        dst = os.path.join(root, name)
        if not os.path.exists(src):
            # Link anyway: a dangling link resolves to ENOENT, which the app
            # already treats as "no config", and the moment the stock app writes
            # the file every RTL instance picks it up.
            if link_path(src, dst, dry_run, report):
                changed += 1
            continue
        if link_path(src, dst, dry_run, report):
            changed += 1

    return report, changed


def main():
    args = [a for a in sys.argv[1:] if a != '--dry-run']
    dry_run = '--dry-run' in sys.argv[1:]

    roots = args or DEFAULT_ROOTS

    if not os.path.isdir(MAIN_ROOT):
        print('[sync] ریشه SDK نسخه اصلی پیدا نشد: %s' % MAIN_ROOT)
        return 1

    total = 0
    for root in roots:
        print('[sync] %s' % root)
        report, changed = sync_root(root, dry_run)
        for line in report:
            print(line)
        total += changed

    print('[sync] %d مورد پیوند شد%s' % (total, ' (dry-run)' if dry_run else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
