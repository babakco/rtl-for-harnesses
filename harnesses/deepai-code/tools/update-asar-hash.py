#!/usr/bin/env python3
"""update-asar-hash.py — هم‌گام‌کردن ElectronAsarIntegrity با app.asar پچ‌شده.

الکترون روی مک، هش SHA256 فایل app.asar را با مقدار داخل Info.plist مقایسه
می‌کند؛ اگر هم‌خوان نباشد برنامه بالا نمی‌آید.

استفاده:
    python3 tools/update-asar-hash.py --app "/Applications/DeepAI Code RTL.app"
"""

import argparse
import hashlib
import os
import plistlib
import sys


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--app", required=True)
    args = parser.parse_args()

    plist_path = os.path.join(args.app, "Contents", "Info.plist")
    asar_path = os.path.join(args.app, "Contents", "Resources", "app.asar")
    for path in (plist_path, asar_path):
        if not os.path.isfile(path):
            sys.exit(f"error: پیدا نشد: {path}")

    digest = hashlib.sha256()
    with open(asar_path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    new_hash = digest.hexdigest()

    with open(plist_path, "rb") as fh:
        info = plistlib.load(fh)

    integrity = info.get("ElectronAsarIntegrity")
    if not isinstance(integrity, dict):
        print("skip: ElectronAsarIntegrity در Info.plist نیست")
        return

    changed = False
    for key, value in integrity.items():
        if isinstance(value, dict) and "hash" in value:
            old = value.get("hash")
            value["hash"] = new_hash
            if old != new_hash:
                changed = True
                print(f"asar integrity: {key}\n  {old} → {new_hash}")

    if changed:
        with open(plist_path, "wb") as fh:
            plistlib.dump(info, fh)
    else:
        print("asar integrity: بدون تغییر")


if __name__ == "__main__":
    main()
