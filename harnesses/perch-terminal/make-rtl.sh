#!/bin/bash
# Backwards-compatible alias — the real entry point is patch.sh
# (kept because older notes and the README used ./make-rtl.sh)
exec "$(cd "$(dirname "$0")" && pwd)/patch.sh" "$@"
