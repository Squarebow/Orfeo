#!/usr/bin/env bash
# Checks that each Linux package can update itself in-app (linux.yml): every one
# carries resources/app-update.yml (where to look for new versions), the .deb and
# .rpm say what they are in resources/package-type, and the AppImage says nothing
# there (electron-updater would otherwise update it as a .deb or .rpm).
#
# usage: bash scripts/check-linux-update-files.sh <release folder>
set -euo pipefail
dir=$1
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fail() { echo "::error::$1"; exit 1; }

appimage=$(realpath "$dir"/*.AppImage)
deb=$(realpath "$dir"/*.deb)
rpm=$(realpath "$dir"/*.rpm)

# AppImage: the file system starts where the start-up program's section table ends
hdr=$(readelf -h "$appimage")
offset=$(( $(awk -F: '/Start of section headers/ {print $2+0}' <<< "$hdr") + $(awk -F: '/Size of section headers/ {print $2+0}' <<< "$hdr") * $(awk -F: '/Number of section headers/ {print $2+0}' <<< "$hdr") ))
tail -c "+$((offset + 1))" "$appimage" > "$work/a.squashfs"
unsquashfs -q -d "$work/a" "$work/a.squashfs" resources/app-update.yml resources/package-type > /dev/null 2>&1 || true
[ -f "$work/a/resources/app-update.yml" ] || fail "AppImage: no resources/app-update.yml"
[ ! -e "$work/a/resources/package-type" ] || fail "AppImage: resources/package-type says '$(cat "$work/a/resources/package-type")'"

mkdir -p "$work/d" "$work/r"
dpkg-deb -x "$deb" "$work/d"
(cd "$work/r" && rpm2cpio "$rpm" | cpio -idm --quiet)
for kind in d:deb r:rpm; do
  root="$work/${kind%%:*}" want=${kind#*:}
  res=$(dirname "$(find "$root" -path '*/resources/app.asar' | head -1)")
  [ -f "$res/app-update.yml" ] || fail ".$want: no resources/app-update.yml"
  got=$(cat "$res/package-type" 2>/dev/null || echo none)
  [ "$got" = "$want" ] || fail ".$want: resources/package-type says '$got'"
done

echo "In-app updates: AppImage, .deb and .rpm each carry app-update.yml; package-type deb / rpm / none for the AppImage ✓"
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || echo "- In-app updates: each package knows how it was installed ✓" >> "$GITHUB_STEP_SUMMARY"
