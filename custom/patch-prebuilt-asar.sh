#!/usr/bin/env bash
# Byte-patch a *prebuilt* Orfeo app.asar so it defaults to the 49-key
# (portable) on-screen keyboard, without rebuilding from source.
#
#   sudo bash patch-prebuilt-asar.sh [/opt/Orfeo/resources/app.asar]
#
# The two compiled defaults are replaced with equal-length strings, so the
# asar's internal offsets stay valid and Electron loads it unchanged on Linux:
#
#   keyboardSize:73,portableKeyboards:!1  ->  keyboardSize:49,portableKeyboards:!0
#
# A backup is written to <asar>.orig the first time. Re-run after an upgrade.
set -euo pipefail

ASAR="${1:-/opt/Orfeo/resources/app.asar}"
[ -f "$ASAR" ] || { echo "not found: $ASAR" >&2; exit 1; }

if [ ! -f "$ASAR.orig" ]; then
  cp -a "$ASAR" "$ASAR.orig"
  echo "backup written: $ASAR.orig"
fi

python3 - "$ASAR" <<'PY'
import sys
p = sys.argv[1]
old = b"keyboardSize:73,portableKeyboards:!1"
new = b"keyboardSize:49,portableKeyboards:!0"
assert len(old) == len(new)
data = open(p, "rb").read()
n = data.count(old)
if n == 0:
    if data.count(new):
        print("already patched")
    else:
        print("pattern not found (different Orfeo build?)", file=sys.stderr)
        sys.exit(2)
    sys.exit(0)
open(p, "wb").write(data.replace(old, new))
print(f"patched {n} occurrence(s)")
PY
echo "done - relaunch Orfeo"
