#!/usr/bin/env bash
# Adds update information to Orfeo's AppImage (linux.yml, after electron-builder),
# so AppImage managers (AppImageUpdate, AppManager, Gear Lever …) can find a newer
# release on GitHub and download only the parts that changed (issue #71):
#   • the update address, in the AppImage's own .upd_info slot:
#       gh-releases-zsync|Squarebow|Orfeo|latest|Orfeo-*-linux-x86_64.AppImage.zsync
#   • X-AppImage-Name / Version / Arch / Homepage / UpdateURL in its desktop entry;
#   • Orfeo-<version>-linux-x86_64.AppImage.zsync next to it, uploaded with the release.
# The AppImage is taken apart and put back together around the same start-up program
# (electron-builder's) and the same compression; nothing else inside changes.
#
# usage: bash scripts/appimage-update-info.sh <Orfeo-…-linux-x86_64.AppImage> <version>
# needs: binutils (readelf), squashfs-tools, zsync
set -euo pipefail
img=$(realpath "$1")
version=$2
owner=Squarebow repo=Orfeo
name=$(basename "$img")
pattern="${name/$version/*}.zsync"
[ "$pattern" != "$name.zsync" ] || { echo "::error::$name doesn't contain the version $version"; exit 1; }
info="gh-releases-zsync|$owner|$repo|latest|$pattern"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# ── 1. Start-up program and file system: the program ends where its section table ends
hdr=$(readelf -h "$img")
shoff=$(awk -F: '/Start of section headers/ {print $2+0}' <<< "$hdr")
shsize=$(awk -F: '/Size of section headers/ {print $2+0}' <<< "$hdr")
shnum=$(awk -F: '/Number of section headers/ {print $2+0}' <<< "$hdr")
offset=$((shoff + shsize * shnum))
head -c "$offset" "$img" > "$work/runtime"
tail -c "+$((offset + 1))" "$img" > "$work/fs.squashfs"

# ── 2. The update address, in the program's .upd_info slot (zeros in electron-builder's)
read -r upd_off upd_size < <(readelf -S -W "$work/runtime" | sed -E 's/^\s*\[\s*[0-9]+\]\s*//' | awk '$1 == ".upd_info" {print $4, $5}')
[ -n "${upd_off:-}" ] || { echo "::error::The AppImage's start-up program has no .upd_info slot"; exit 1; }
upd_off=$((16#$upd_off)) upd_size=$((16#$upd_size))
[ "${#info}" -lt "$upd_size" ] || { echo "::error::Update information longer than its slot ($upd_size bytes)"; exit 1; }
dd if=/dev/zero of="$work/runtime" bs=1 seek="$upd_off" count="$upd_size" conv=notrunc status=none
printf '%s' "$info" | dd of="$work/runtime" bs=1 seek="$upd_off" conv=notrunc status=none

# ── 3. The desktop entry: unpack, add the keys, pack with the same settings
super=$(unsquashfs -s "$work/fs.squashfs")
comp=$(awk '/^Compression/ {print $2; exit}' <<< "$super")
block=$(awk '/^Block size/ {print $3; exit}' <<< "$super")
unsquashfs -q -no-xattrs -d "$work/root" "$work/fs.squashfs" > /dev/null
# In-app updates (electron-updater): app-update.yml says where to look; a
# resources/package-type left by the .deb/.rpm build would make the AppImage
# update itself as a .deb or .rpm, so it goes
[ -f "$work/root/resources/app-update.yml" ] || { echo "::error::The AppImage has no resources/app-update.yml"; exit 1; }
rm -f "$work/root/resources/package-type"
shopt -s nullglob
desktops=("$work/root"/*.desktop)
[ "${#desktops[@]}" = 1 ] || { echo "::error::Expected one desktop entry in the AppImage, found ${#desktops[@]}"; exit 1; }
desktop=$(realpath "${desktops[0]}")
sed -i '/^X-AppImage-\(Name\|Version\|Arch\|Homepage\|UpdateURL\)=/d' "$desktop"
sed -i "/^\[Desktop Entry\]/a X-AppImage-Name=Orfeo\nX-AppImage-Version=$version\nX-AppImage-Arch=x86_64\nX-AppImage-Homepage=https://github.com/$owner/$repo\nX-AppImage-UpdateURL=https://github.com/$owner/$repo" "$desktop"
mksquashfs "$work/root" "$work/new.squashfs" -comp "$comp" -b "$block" -all-root -noappend -no-xattrs -quiet > /dev/null

# ── 4. Back together, then the .zsync for downloading only what changed
cat "$work/runtime" "$work/new.squashfs" > "$work/new.AppImage"
chmod +x "$work/new.AppImage"
mv "$work/new.AppImage" "$img"
(cd "$(dirname "$img")" && zsyncmake -u "$name" -o "$name.zsync" "$name" > /dev/null)

# ── 5. Read it all back from the finished file
got=$(readelf -p .upd_info "$img" | sed -n 's/^\s*\[\s*[0-9a-f]*\]\s*//p' | head -1)
[ "$got" = "$info" ] || { echo "::error::Update information reads back as '$got'"; exit 1; }
tail -c "+$((offset + 1))" "$img" > "$work/check.squashfs"
unsquashfs -cat "$work/check.squashfs" "$(basename "${desktops[0]}")" > "$work/check.desktop" 2>/dev/null \
  || unsquashfs -cat "$work/check.squashfs" "${desktop#"$work/root/"}" > "$work/check.desktop"
grep -qx "X-AppImage-Version=$version" "$work/check.desktop" || { echo "::error::Desktop entry lacks X-AppImage-Version"; exit 1; }
[ -s "$img.zsync" ] || { echo "::error::$name.zsync wasn't made"; exit 1; }

echo "Update information: $info"
echo "Desktop entry:"; grep '^X-AppImage-' "$work/check.desktop"
echo "Compression $comp, block $block; $(du -h "$img" | cut -f1) AppImage, $(du -h "$img.zsync" | cut -f1) .zsync"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  { echo "### AppImage updates"
    echo "- Update information: \`$info\`"
    echo "- Desktop entry: $(grep '^X-AppImage-' "$work/check.desktop" | tr '\n' ' ')"
    echo "- \`$name.zsync\` made"; } >> "$GITHUB_STEP_SUMMARY"
fi
