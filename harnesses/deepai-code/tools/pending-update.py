#!/usr/bin/env python3
"""pending-update.py — دیدن و نشاندن آپدیتِ دانلودشده‌ای که هنوز نصب نشده.

اپ DeepAI Code با electron-updater آپدیت را در پس‌زمینه دانلود می‌کند و
معمولاً موقع «بستن» نصب می‌کند. اگر آن بستن انجام نشود (کرش، force-quit،
یا بسته‌شدن از طرف اتوماسیون)، نسخهٔ نصب‌شده قدیمی می‌ماند در حالی که
بستهٔ جدید در کش آپدیتر منتظر است. در این حالت:

    ./build.sh --status   می‌گوید «به‌روز است»
    ولی کاربر فکر می‌کند نسخهٔ جدید را نصب کرده است.

این ابزار آن حالت را تشخیص می‌دهد و با `--apply` بستهٔ منتظر را — پس از
بررسی sha512 و شناسه/نسخهٔ باندل — روی نسخهٔ اصلی می‌نشاند.

استفاده:
    python3 tools/pending-update.py --check [--source APP]
    python3 tools/pending-update.py --apply [--source APP] [--force]

کد خروج:
    0  چیزی در انتظار نیست (یا با --apply با موفقیت نصب شد)
    10 آپدیتِ منتظرِ جدیدتر پیدا شد (فقط --check)
    1  خطا (بستهٔ خراب، نسخهٔ قدیمی‌تر، برنامهٔ در حال اجرا و …)
    2  ورودی نامعتبر
"""

import argparse
import base64
import hashlib
import json
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

DEFAULT_SOURCE = "/Applications/DeepAI Code.app"
INNER_PLIST = "DeepAI Code.app/Contents/Info.plist"


def fail(message):
    print(f"pending-update: error: {message}", file=sys.stderr)
    sys.exit(1)


def read_yaml_value(text, key):
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith(key + ":"):
            return stripped.split(":", 1)[1].strip().strip("\"'")
    return None


def cache_dir_for(source):
    yml = Path(source) / "Contents" / "Resources" / "app-update.yml"
    name = None
    if yml.is_file():
        try:
            name = read_yaml_value(yml.read_text(encoding="utf-8"), "updaterCacheDirName")
        except OSError:
            name = None
    return Path.home() / "Library" / "Caches" / (name or "deepai-code-desktop-updater")


def installed_info(source):
    plist_path = Path(source) / "Contents" / "Info.plist"
    if not plist_path.is_file():
        fail(f"Info.plist پیدا نشد: {plist_path}")
    with open(plist_path, "rb") as fh:
        return plistlib.load(fh)


def pending_package(cache):
    info_path = cache / "pending" / "update-info.json"
    if not info_path.is_file():
        return None
    try:
        data = json.loads(info_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    name = data.get("fileName")
    if not name:
        return None
    zip_path = info_path.parent / name
    if not zip_path.is_file():
        return None
    return data, zip_path


def sha512_base64(path):
    digest = hashlib.sha512()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return base64.b64encode(digest.digest()).decode("ascii")


def zip_plist(zip_path):
    try:
        with zipfile.ZipFile(zip_path) as zf:
            with zf.open(INNER_PLIST) as fh:
                return plistlib.load(fh)
    except (KeyError, OSError, zipfile.BadZipFile, plistlib.InvalidFileException) as exc:
        fail(f"خواندن Info.plist داخل بستهٔ آپدیت ممکن نشد: {exc}")


def version_tuple(value):
    parts = []
    for piece in str(value).replace("-", ".").split("."):
        digits = "".join(ch for ch in piece if ch.isdigit())
        parts.append(int(digits) if digits else 0)
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])


def safe_extract(zip_path, destination):
    dest = Path(destination).resolve()
    with zipfile.ZipFile(zip_path) as zf:
        for member in zf.infolist():
            target = (dest / member.filename).resolve()
            if not str(target).startswith(str(dest) + os.sep) and target != dest:
                fail(f"مسیر ناامن در بستهٔ آپدیت: {member.filename}")
        zf.extractall(dest)


def app_is_running(source):
    exe = f"{source}/Contents/MacOS"
    result = subprocess.run(["pgrep", "-f", exe], capture_output=True, text=True)
    return result.returncode == 0 and result.stdout.strip() != ""


def quit_source(source, plist):
    name = plist.get("CFBundleName") or Path(source).stem
    subprocess.run(
        ["osascript", "-e", f'tell application "{name}" to quit'],
        capture_output=True,
        text=True,
    )
    for _ in range(30):
        if not app_is_running(source):
            return True
        time.sleep(0.5)
    return False


def describe(plist, zip_path, zip_plist_data):
    cur = plist.get("CFBundleShortVersionString", "?")
    new = zip_plist_data.get("CFBundleShortVersionString", "?")
    print(
        f"آپدیت منتظر: {new} (نصب‌شده {cur}) — {zip_path.name}",
    )
    return cur, new


def check_only(source):
    plist = installed_info(source)
    package = pending_package(cache_dir_for(source))
    if not package:
        return 0
    data, zip_path = package
    zip_info = zip_plist(zip_path)
    cur, new = describe(plist, zip_path, zip_info)
    if version_tuple(new) > version_tuple(cur):
        print("  نصب آن: ./build.sh --apply-update")
        return 10
    if version_tuple(new) == version_tuple(cur):
        print("  بستهٔ تکراری است (همان نسخه)؛ امن است ولی لازم نیست.")
    else:
        print("  نسخهٔ بسته از نسخهٔ نصب‌شده قدیمی‌تر است؛ نصب نمی‌شود.")
    if data.get("sha512"):
        actual = sha512_base64(zip_path)
        print(f"  sha512: {'درست' if actual == data['sha512'] else 'ناهم‌خوان'}")
    return 0


def apply_update(source, force=False):
    plist = installed_info(source)
    cache = cache_dir_for(source)
    package = pending_package(cache)
    if not package:
        print("pending-update: آپدیتی در انتظار نصب نیست.")
        return 0

    data, zip_path = package
    zip_info = zip_plist(zip_path)
    cur, new = describe(plist, zip_path, zip_info)

    expected_sha = data.get("sha512")
    if not expected_sha:
        fail("sha512 در update-info.json نیست؛ نصب امن نیست")
    actual_sha = sha512_base64(zip_path)
    if actual_sha != expected_sha:
        fail("sha512 بستهٔ آپدیت با update-info.json نمی‌خواند (دانلود ناقص/خراب)")

    if zip_info.get("CFBundleIdentifier") != plist.get("CFBundleIdentifier"):
        fail(
            "شناسهٔ باندل بستهٔ آپدیت با نسخهٔ نصب‌شده یکی نیست "
            f"({zip_info.get('CFBundleIdentifier')} ≠ {plist.get('CFBundleIdentifier')})"
        )
    if version_tuple(new) > version_tuple(cur):
        pass
    elif version_tuple(new) == version_tuple(cur) and force:
        print("  نسخه یکی است؛ با --force دوباره نشانده می‌شود.")
    else:
        fail(f"بستهٔ آپدیت ({new}) از نسخهٔ نصب‌شده ({cur}) جدیدتر نیست")

    parent = Path(source).resolve().parent
    if app_is_running(source):
        print("  برنامه باز است؛ بستن مؤدبانه…")
        if not quit_source(source, plist):
            fail("برنامه بسته نشد؛ دستی ببندید و دوباره اجرا کنید")

    workdir = Path(tempfile.mkdtemp(prefix=".deepai-update-", dir=parent))
    backup = parent / f".{Path(source).name}.bak-{os.getpid()}"
    try:
        safe_extract(zip_path, workdir)
        new_app = workdir / "DeepAI Code.app"
        if not new_app.is_dir():
            fail("داخل بستهٔ آپدیت، «DeepAI Code.app» پیدا نشد")
        verify = subprocess.run(
            ["codesign", "--verify", str(new_app)],
            capture_output=True,
            text=True,
        )
        if verify.returncode != 0:
            fail(f"امضای باندل بستهٔ آپدیت معتبر نیست: {verify.stderr.strip()}")

        if backup.exists():
            shutil.rmtree(backup)
        shutil.move(source, backup)
        shutil.move(new_app, source)
        moved_plist = installed_info(source)
        if moved_plist.get("CFBundleShortVersionString") != new:
            raise RuntimeError("نسخهٔ نصب‌شده پس از جابه‌جایی با بسته یکی نیست")
        shutil.rmtree(backup, ignore_errors=True)
        shutil.rmtree(cache / "pending", ignore_errors=True)
        print(f"pending-update: نسخهٔ {new} نصب شد ({source})؛ کش pending پاک شد.")
        return 0
    except Exception as exc:  # noqa: BLE001 - بازگردانی باید در هر خطایی انجام شود
        if backup.exists() and not Path(source).exists():
            shutil.move(backup, source)
            print("pending-update: بازگردانی به نسخهٔ قبلی انجام شد.", file=sys.stderr)
        fail(str(exc))
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    return 0


def main():
    parser = argparse.ArgumentParser(description="دیدن/نشاندن آپدیت منتظر DeepAI Code")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--apply", action="store_true")
    parser.add_argument("--source", default=DEFAULT_SOURCE)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    source = os.path.abspath(os.path.expanduser(args.source))
    if not os.path.isdir(source):
        print(f"pending-update: error: باندل پیدا نشد: {source}", file=sys.stderr)
        sys.exit(2)
    if source in ("/", "/Applications", os.path.expanduser("~")):
        print(f"pending-update: error: مسیر نامعتبر: {source}", file=sys.stderr)
        sys.exit(2)

    if args.check:
        sys.exit(check_only(source))
    sys.exit(apply_update(source, force=args.force))


if __name__ == "__main__":
    main()
