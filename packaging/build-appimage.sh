#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo_root"
appimagetool=${APPIMAGETOOL:-appimagetool}
runtime=${APPIMAGE_RUNTIME:-}
payload="$repo_root/out/Local-First-Domain-Management-linux-x64"
appdir="$repo_root/build/appimage/Local-First-Domain-Management.AppDir"
release="$repo_root/release-artifacts/Local-First-Domain-Management-v0.2.0-beta.1-x86_64.AppImage"

if [ ! -x "$payload/lfs-domain-management-aaha" ]; then
    echo "Build the Linux x64 Electron payload before the AppImage." >&2
    exit 1
fi
if [ ! -f "$runtime" ]; then
    echo "APPIMAGE_RUNTIME must point to the pinned type-2 x86-64 runtime." >&2
    exit 1
fi
rm -rf "$appdir"
rm -f "$release" "$release.sha256"
mkdir -p "$appdir/usr/bin" "$appdir/usr/libexec/lfs-domain-management-aaha" "$appdir/usr/share/applications" "$appdir/usr/share/icons/hicolor/scalable/apps" "$appdir/usr/share/metainfo" "$repo_root/release-artifacts"
cp -a "$payload/." "$appdir/usr/libexec/lfs-domain-management-aaha/"
cp "$repo_root/packaging/linux/local-first-domain-management" "$appdir/usr/bin/local-first-domain-management"
cp "$repo_root/packaging/linux/com.aaha.lfs-domain-management-aaha.desktop" "$appdir/usr/share/applications/"
cp "$repo_root/packaging/linux/com.aaha.lfs-domain-management-aaha.metainfo.xml" "$appdir/usr/share/metainfo/"
cp "$repo_root/packaging/linux/com.aaha.lfs-domain-management-aaha.metainfo.xml" "$appdir/usr/share/metainfo/com.aaha.lfs-domain-management-aaha.appdata.xml"
cp "$repo_root/assets/lfs-domain-management-aaha.svg" "$appdir/usr/share/icons/hicolor/scalable/apps/com.aaha.lfs-domain-management-aaha.svg"
cp "$repo_root/packaging/linux/com.aaha.lfs-domain-management-aaha.desktop" "$appdir/com.aaha.lfs-domain-management-aaha.desktop"
cp "$repo_root/assets/lfs-domain-management-aaha.svg" "$appdir/com.aaha.lfs-domain-management-aaha.svg"
ln -s com.aaha.lfs-domain-management-aaha.svg "$appdir/.DirIcon"
cp "$repo_root/packaging/linux/local-first-domain-management" "$appdir/AppRun"
chmod 0755 "$appdir/AppRun" "$appdir/usr/bin/local-first-domain-management"

ARCH=x86_64 "$appimagetool" --runtime-file "$runtime" "$appdir" "$release"
(cd "$(dirname "$release")" && sha256sum "$(basename "$release")" > "$(basename "$release").sha256")
echo "Built $release"
