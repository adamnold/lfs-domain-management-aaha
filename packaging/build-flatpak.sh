#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo_root"
builder=${FLATPAK_BUILDER:-flatpak-builder}
manifest="$repo_root/packaging/flatpak/com.aaha.lfs-domain-management-aaha.yml"
build_directory="$repo_root/build/flatpak/build"
repository="$repo_root/build/flatpak/repository"
release="$repo_root/release-artifacts/Local-First-Domain-Management-v0.2.0-beta.1-x86_64.flatpak"

if [ ! -x "$repo_root/out/Local-First-Domain-Management-linux-x64/lfs-domain-management-aaha" ]; then
    echo "Build the Linux x64 Electron payload before the Flatpak." >&2
    exit 1
fi
rm -rf "$build_directory" "$repository"
rm -f "$release" "$release.sha256"
mkdir -p "$repo_root/release-artifacts"
if flatpak info --user org.flatpak.Builder >/dev/null 2>&1; then
    # Older Flatpak hosts do not always expand the Builder app's
    # xdg-data/flatpak grant to the user installation. Mount the exact user
    # installation so the pinned SDK remains visible inside the Builder.
    flatpak run --filesystem="$HOME/.local/share/flatpak" org.flatpak.Builder --user --force-clean --repo="$repository" --default-branch=beta "$build_directory" "$manifest"
elif command -v "$builder" >/dev/null 2>&1; then
    "$builder" --user --force-clean --repo="$repository" --default-branch=beta "$build_directory" "$manifest"
else
    echo "Install flatpak-builder or org.flatpak.Builder before building." >&2
    exit 1
fi
flatpak build-bundle "$repository" "$release" com.aaha.lfs-domain-management-aaha beta
(cd "$(dirname "$release")" && sha256sum "$(basename "$release")" > "$(basename "$release").sha256")
echo "Built $release"
