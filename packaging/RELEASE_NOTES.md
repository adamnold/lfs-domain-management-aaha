# Local-First Domain Management v0.2.0 Beta 1

Last Updated: 2026-08-05

This prerelease moves encrypted-vault ownership from renderer storage into a
validated Electron main-process service and adds complete Linux/Windows package
paths. It remains a read-only registrar inventory application.

## Included

- Versioned AES-256-GCM main-process vaults with verified atomic writes
- Safe legacy migration with rollback, encrypted backup/import, and conflicts
- Auto-lock and optional secure OS-backed remember-unlock
- Profile/connection edit, disable, delete, individual sync, and recovery
- Redacted diagnostics, Security Settings, and complete local-data deletion
- x86-64 AppImage, Flatpak, RPM/SRPM, shared-COPR-ready package, and Windows installer
- Synthetic vault/regression tests, offline fixtures for all five read-only
  registrar adapters, and a zero-vulnerability dependency audit

## Distribution and security limits

- The Windows executable and installer are unsigned until Technology Biased LLC
  completes Microsoft Artifact Signing.
- The direct Flatpak bundle grants no broad host filesystem access. Import and
  export use the desktop portal. It is not submitted to Flathub.
- Registrar writes, cloud recovery, telemetry, `.deb`, macOS, and ARM64 builds
  are absent.
- Health remains `unknown` when inventory cannot establish a factual result.
- Live registrar acceptance and the independent security-review gate remain
  external prerequisites; use only user-owned least-privilege credentials.
