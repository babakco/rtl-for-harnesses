#!/usr/bin/env python3
"""rename-bundle.py — هویت مستقل برای نسخهٔ RTL یک اپالکترون مک.

نسخهٔ کپی‌شده نباید همان CFBundleIdentifier/نام برنامهٔ اصلی را داشته باشد،
وگرنه macOS هر دو را یک اپ می‌بیند و ممکن است اشتباهی نسخهٔ اصلی را باز کند.
الکترون هم helperها را بر اساس CFBundleName پیدا می‌کند، پس نام پوشه و
executable هر helper باید هم‌زمان تغییر کند.

استفاده:
    python3 tools/rename-bundle.py --source "/Applications/DeepAI Code.app" \
                                   --target "/Applications/DeepAI Code RTL.app"
"""

import argparse
import os
import plistlib
import sys


def load_plist(path):
    with open(path, "rb") as fh:
        return plistlib.load(fh)


def save_plist(path, data):
    with open(path, "wb") as fh:
        plistlib.dump(data, fh)


def rename_helpers(target, src_name, tgt_name):
    frameworks = os.path.join(target, "Contents", "Frameworks")
    if not os.path.isdir(frameworks):
        return 0

    renamed = 0
    for entry in sorted(os.listdir(frameworks)):
        if not entry.endswith(".app") or not entry.startswith(src_name + " Helper"):
            continue
        suffix = entry[len(src_name):-len(".app")]  # مثل " Helper (GPU)"
        old_exec = entry[:-len(".app")]
        new_exec = tgt_name + suffix
        old_dir = os.path.join(frameworks, entry)
        new_dir = os.path.join(frameworks, new_exec + ".app")
        os.rename(old_dir, new_dir)

        old_bin = os.path.join(new_dir, "Contents", "MacOS", old_exec)
        new_bin = os.path.join(new_dir, "Contents", "MacOS", new_exec)
        if os.path.isfile(old_bin):
            os.rename(old_bin, new_bin)

        helper_plist = os.path.join(new_dir, "Contents", "Info.plist")
        if os.path.isfile(helper_plist):
            info = load_plist(helper_plist)
            if info.get("CFBundleExecutable") == old_exec:
                info["CFBundleExecutable"] = new_exec
            if info.get("CFBundleName") == old_exec:
                info["CFBundleName"] = new_exec
            save_plist(helper_plist, info)
        renamed += 1
    return renamed


def rename_main_executable(target, src_name, tgt_name):
    """فایل اجرایی اصلی باید همنام CFBundleName شود.

    کد خود اپ مسیر Helper را با الگوی
    ``<نام فایل اجرایی> Helper.app`` از process.execPath می‌سازد؛ اگر فقط
    helperها تغییر نام بدهند، spawn شدن بک‌اند شکست می‌خورد.
    """
    macos_dir = os.path.join(target, "Contents", "MacOS")
    plist_path = os.path.join(target, "Contents", "Info.plist")
    info = load_plist(plist_path)
    exec_name = info.get("CFBundleExecutable")
    if not exec_name:
        return False
    src_bin = os.path.join(macos_dir, exec_name)
    if not os.path.isfile(src_bin):
        print(f"warning: فایل اجرایی پیدا نشد: {src_bin}", file=sys.stderr)
        return False
    tgt_bin = os.path.join(macos_dir, tgt_name)
    if src_bin != tgt_bin:
        os.rename(src_bin, tgt_bin)
    info["CFBundleExecutable"] = tgt_name
    save_plist(plist_path, info)
    return True


def reprefix_bundle_ids(target, src_id, tgt_id):
    count = 0
    for dirpath, _dirnames, filenames in os.walk(target):
        if "Info.plist" not in filenames:
            continue
        plist_path = os.path.join(dirpath, "Info.plist")
        try:
            info = load_plist(plist_path)
        except Exception as exc:  # noqa: BLE001 - پلج خراب نباید کل کار را متوقف کند
            print(f"warning: {plist_path}: {exc}", file=sys.stderr)
            continue
        bid = info.get("CFBundleIdentifier")
        if not isinstance(bid, str) or not bid.startswith(src_id + "."):
            continue
        info["CFBundleIdentifier"] = tgt_id + bid[len(src_id):]
        save_plist(plist_path, info)
        count += 1
    return count


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True)
    parser.add_argument("--target", required=True)
    parser.add_argument("--name-suffix", default=" RTL")
    parser.add_argument("--id-suffix", default=".rtl")
    args = parser.parse_args()

    source_plist = os.path.join(args.source, "Contents", "Info.plist")
    target_plist = os.path.join(args.target, "Contents", "Info.plist")
    if not os.path.isfile(target_plist):
        sys.exit(f"error: Info.plist در نسخهٔ کپی پیدا نشد: {target_plist}")

    src_info = load_plist(source_plist)
    src_id = src_info.get("CFBundleIdentifier", "")
    src_name = src_info.get("CFBundleName") or src_info.get("CFBundleDisplayName") or ""
    if not src_id or not src_name:
        sys.exit("error: CFBundleIdentifier/CFBundleName در نسخهٔ اصلی پیدا نشد")

    tgt_id = src_id + args.id_suffix
    tgt_name = src_name + args.name_suffix

    helpers = rename_helpers(args.target, src_name, tgt_name)
    renamed_main = rename_main_executable(args.target, src_name, tgt_name)
    reprefixed = reprefix_bundle_ids(args.target, src_id, tgt_id)

    info = load_plist(target_plist)
    info["CFBundleIdentifier"] = tgt_id
    info["CFBundleName"] = tgt_name
    info["CFBundleDisplayName"] = tgt_name
    # hash یکپارچگی asar بعد از پچ شدن آرشیو در مرحلهٔ بعد بازنویسی می‌شود.
    save_plist(target_plist, info)

    print(
        f"bundle: {src_id} → {tgt_id} | {src_name} → {tgt_name} | "
        f"{helpers} helper، {reprefixed} شناسهٔ تودرتو، "
        f"exec={'renamed' if renamed_main else 'unchanged'}"
    )


if __name__ == "__main__":
    main()
