# Changelog

All notable changes to Local-First Domain Management are documented here.

The project follows [Semantic Versioning](https://semver.org/) once a version is published. Until the first supported release, interfaces and local data models may change with a documented migration path.

## [0.2.0-beta.1] - 2026-08-05

### Added

- Main-process schema-v2 encrypted vault service with validated IPC and atomic verified writes.
- Optional secure OS-backed remember-unlock, auto-lock, encrypted import/export, conflict handling, redacted diagnostics, and complete local deletion.
- Profile rename/delete/recovery and connection edit/delete/disable/individual-sync behavior.
- Synthetic tests for vault reopen, migration, corruption rejection, conflicts,
  secure-backend fallback, diagnostics redaction, schema validation, and all five
  read-only registrar adapters.
- x86-64 AppImage, direct Flatpak bundle, native RPM/SRPM, shared COPR instructions, and unsigned Windows installer workflows.
- Isolated future Technology Biased LLC Artifact Signing integration.

### Changed

- Durable encrypted state is owned by Electron's main process instead of renderer `localStorage`.
- Legacy records are deleted only after validated migration and successful reopen; rollback state is retained.
- Domain health remains `unknown` unless available inventory establishes a factual result.
- Enabled connections may be synchronized individually or together; failed connection inventory is preserved.
- `brace-expansion` resolves naturally to patched version `5.0.9`; no audit override or exception is used.

### Fixed

- Namecheap inventory parsing now accepts slash-delimited expiration dates in
  otherwise valid self-closing domain records.

### Security and release gates

- The full locked dependency tree passes the high-severity audit with zero vulnerabilities.
- Windows artifacts remain unsigned pending Technology Biased LLC enrollment.
- Private live registrar acceptance and the independent security-review gate remain external.

## [0.1.0-beta.1] - 2026-07-30

### Added

- AAHA and Adam And His Agents attribution.
- Local-First Series identity and naming documentation.
- Public privacy, security, contribution, architecture, proprietary notice, and license documents.
- GitHub Actions checks for lint and renderer build.
- Portable Linux x64 and Windows x64 release bundles with packaged-startup smoke checks.
- Application icons and reproducible release-candidate packaging.
- Automated tests for request timeout and domain-status presentation behavior.

### Changed

- Product display name to **Local-First Domain Management**.
- Canonical repository and package slug to `lfs-domain-management-aaha`.
- Internal renderer/preload bridge name to `localFirstDomainManagement`.
- Package version from `0.0.0` to `0.1.0`.
- Canonical profile storage key to `lfs-domain-management-aaha:profiles:v1`, with non-destructive fallback and copy-forward from `domain-desk:profiles:v1`.
- Registrar requests now fail after a 30-second application timeout instead of hanging indefinitely.
- External documentation links open only approved HTTPS provider sites in the system browser.
- Electron renderer sandboxing, navigation limits, permission denial, restrictive content policy, and IPC sender validation are enabled.

### Fixed

- Packaged renderer assets now use relative paths instead of opening a blank window.
- Failed connection and sync results no longer use success-styled notices.
- Unknown auto-renew state is shown as **Unknown** instead of **Off**.
- Expired domains are included with domains inside the configured expiry-warning window.
- Invalid stored expiry dates render as **Unknown** instead of throwing.

### Known limitations

- The current registrar adapters test connections and read inventory; they do not perform registrar write operations.
- Health fields beyond the current inventory-derived DNS indicator remain placeholders.
- Release bundles are portable and unsigned; there is no installer, code signing, or automatic updater.
- No automated registrar integration suite is included; live acceptance still requires user-owned test credentials.
- Several modeled settings and profile/connection lifecycle controls do not yet have working UI behavior.
