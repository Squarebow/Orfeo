#!/usr/bin/env bash
# Checks the Native sound engine inside finished Mac apps (macos.yml, release.yml):
#   • the engine and FluidSynth are there, for both Apple Silicon and Intel, and
#     say which macOS they need at least;
#   • both carry a valid signature, and the helper Orfeo starts the engine from
#     may load them;
#   • a C major chord plays through the engine, loaded by that helper exactly as
#     Orfeo loads it (check-native-package.mjs). An Intel app is played through
#     Rosetta when the machine has it, and only checked otherwise.
#
# usage: bash scripts/check-native-mac.sh <Orfeo.app> [<Orfeo.app> …]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
rosetta=no
arch -x86_64 /usr/bin/true 2>/dev/null && rosetta=yes

[ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "### Native engine (macOS)" >> "$GITHUB_STEP_SUMMARY"
say() { echo "$1"; [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "- $1" >> "$GITHUB_STEP_SUMMARY"; true; }

for app in "$@"; do
  res="$app/Contents/Resources"
  addon="$res/native/orfeo_audio.node"
  lib="$res/native/fluidsynth/libfluidsynth.3.dylib"
  helper="$app/Contents/Frameworks/Orfeo Helper (Plugin).app"
  helperExe="$helper/Contents/MacOS/Orfeo Helper (Plugin)"
  for f in "$addon" "$lib" "$helperExe"; do
    [ -e "$f" ] || { echo "::error::$f is missing"; exit 1; }
  done

  # both architectures in each file, and the oldest macOS each one runs on
  for f in "$addon" "$lib"; do
    lipo "$f" -verify_arch arm64 x86_64 || { echo "::error::$(basename "$f") lacks Apple Silicon or Intel: $(lipo -archs "$f")"; exit 1; }
    for a in arm64 x86_64; do
      minos=$(vtool -arch "$a" -show-build "$f" | awk '/minos/ {print $2; exit}')
      say "$(basename "$f") ($a): needs macOS ${minos:-?} or newer"
    done
  done

  codesign --verify --strict "$addon"
  codesign --verify --strict "$lib"
  # the helper may load libraries that aren't signed by Apple or by the same team
  codesign -d --entitlements - "$helper" 2>/dev/null | grep -q disable-library-validation \
    || { echo "::error::$helper may not load the engine (no disable-library-validation)"; exit 1; }

  kind=$(lipo -archs "$app/Contents/MacOS/Orfeo")
  if [ "$kind" = x86_64 ] && [ "$(uname -m)" = arm64 ]; then
    if [ "$rosetta" = yes ]; then
      ELECTRON_RUN_AS_NODE=1 arch -x86_64 "$helperExe" "$here/check-native-package.mjs" "$res"
      say "$(basename "$(dirname "$app")")/Orfeo.app (Intel, through Rosetta): chord played ✓"
    else
      say "$(basename "$(dirname "$app")")/Orfeo.app (Intel): files and signatures checked; not played (no Rosetta here)"
    fi
  else
    ELECTRON_RUN_AS_NODE=1 "$helperExe" "$here/check-native-package.mjs" "$res"
    say "$(basename "$(dirname "$app")")/Orfeo.app ($kind): chord played ✓"
  fi
done
