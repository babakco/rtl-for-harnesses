#!/usr/bin/env bash
#
# test-rtl-logic.sh — تست مستقل منطق تشخیص RTL
#
# Cargo target را بیرون از مخزن می‌گذارد تا `target/` داخل ریپو ساخته نشود
# (check-repo هر پوشهٔ target داخل مخزن را رد می‌کند).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MANIFEST="${SCRIPT_DIR}/../tests/rtl_logic/Cargo.toml"

# rustup shims باید بر cargo های دیگر اولویت داشته باشند.
if [[ -d "${HOME}/.cargo/bin" ]]; then
    export PATH="${HOME}/.cargo/bin:${PATH}"
fi

export CARGO_TARGET_DIR="${TMPDIR:-/tmp}/zed-rtl-logic-target"

exec cargo test --manifest-path "${MANIFEST}" "$@"
