# Changelog

All notable changes to Local-First Domain Management are documented here.

The project follows [Semantic Versioning](https://semver.org/) once a version is published. Until the first supported release, interfaces and local data models may change with a documented migration path.

## [0.1.0] - Unreleased

### Added

- AAHA and Adam And His Agents attribution.
- Local-First Series identity and naming documentation.
- Public privacy, security, contribution, architecture, proprietary notice, and license documents.
- GitHub Actions checks for lint and renderer build.

### Changed

- Product display name to **Local-First Domain Management**.
- Canonical repository and package slug to `lfs-domain-management-aaha`.
- Internal renderer/preload bridge name to `localFirstDomainManagement`.
- Package version from `0.0.0` to `0.1.0`.
- Canonical profile storage key to `lfs-domain-management-aaha:profiles:v1`, with non-destructive fallback and copy-forward from `domain-desk:profiles:v1`.

### Known limitations

- The current registrar adapters test connections and read inventory; they do not perform registrar write operations.
- Health fields beyond the current inventory-derived DNS indicator remain placeholders.
- No packaged desktop installer or automated registrar integration suite is included.
- Several modeled settings and profile/connection lifecycle controls do not yet have working UI behavior.
