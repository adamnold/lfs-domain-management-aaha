#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo_root"
payload="$repo_root/out/Local-First-Domain-Management-linux-x64"
topdir="$repo_root/build/rpmbuild"
source_name="lfs-domain-management-aaha-0.2.0-beta.1"
source_archive="$topdir/SOURCES/$source_name.tar.gz"
spec="$repo_root/packaging/rpm/lfs-domain-management-aaha.spec"

if [ ! -x "$payload/lfs-domain-management-aaha" ]; then
    echo "Build the Linux x64 Electron payload before the RPM." >&2
    exit 1
fi
rm -rf "$topdir"
mkdir -p "$topdir/BUILD" "$topdir/BUILDROOT" "$topdir/RPMS" "$topdir/SOURCES" "$topdir/SPECS" "$topdir/SRPMS" "$topdir/TMP" "$repo_root/release-artifacts"
tar -C "$payload" -czf "$source_archive" .
cp "$repo_root/packaging/linux/local-first-domain-management" "$topdir/SOURCES/"
cp "$repo_root/packaging/linux/com.aaha.lfs-domain-management-aaha.desktop" "$topdir/SOURCES/"
cp "$repo_root/packaging/linux/com.aaha.lfs-domain-management-aaha.metainfo.xml" "$topdir/SOURCES/"
cp "$repo_root/assets/lfs-domain-management-aaha.svg" "$topdir/SOURCES/"
cp "$repo_root/LICENSE" "$topdir/SOURCES/LICENSE"
cp "$repo_root/NOTICE.md" "$topdir/SOURCES/NOTICE.md"
cp "$spec" "$topdir/SPECS/"
rpmbuild --define "_topdir $topdir" --define "_tmppath $topdir/TMP" -ba "$topdir/SPECS/lfs-domain-management-aaha.spec"

find "$topdir/RPMS" -type f -name '*.rpm' -exec cp {} "$repo_root/release-artifacts/" \;
find "$topdir/SRPMS" -type f -name '*.src.rpm' -exec cp {} "$repo_root/release-artifacts/" \;
(cd "$repo_root/release-artifacts" && sha256sum lfs-domain-management-aaha-*.rpm > RPM-SOURCE-and-x86_64.sha256)
echo "Built RPM and SRPM under $repo_root/release-artifacts"
