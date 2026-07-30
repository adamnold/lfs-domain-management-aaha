# Local-First Domain Management

**An Adam And His Agents (AAHA) Local-First Series application.**

Local-First Domain Management is an early desktop application for keeping encrypted registrar connection profiles and a consolidated domain inventory on the user's machine. It currently supports connection tests and inventory sync for Cloudflare, IONOS, Namecheap, Name.com, and Porkbun.

Repository and package slug: `lfs-domain-management-aaha`

Current version: `0.1.0-beta.1`

## Project status

This repository is a public read-only inventory beta, not a finished domain-control product.

Implemented:

- Encrypted, passphrase-protected local profiles
- Registrar credential fields and setup guidance
- Electron IPC paths for connection tests and inventory sync
- Domain inventory, connection status, audit history, and placeholder health views
- Browser preview for renderer development
- Portable Linux x64 and Windows x64 release bundles
- Packaged-startup smoke tests and zero-advisory locked npm dependencies

Not yet implemented:

- DNS, nameserver, renewal, forwarding, or other registrar write operations
- Live SSL, MX, SPF, DKIM, or DMARC health checks
- Editing or deleting saved registrar connections through the UI
- Profile export, import, backup, recovery, or operating-system keychain storage
- Local alerts and sync-on-unlock behavior represented by the current settings model
- Automated integration tests against registrar APIs

The registrar capability matrix describes provider capabilities; it does not mean every capability is implemented in this application.

Known limitations:

- Release bundles are portable and unsigned; there is no installer, code signing, or automatic updater.
- The current DNS health value reflects inventory metadata rather than a complete DNS test; other health categories remain unknown.
- Live registrar acceptance is not automated and requires the user's own least-privilege test credentials.
- Profiles have no export, recovery, or keychain integration and can be lost with application data or the passphrase.
- Collapsed navigation and responsive data-table behavior still need a broader accessibility review.

## Local-first boundary

Encrypted profile vaults are persisted locally. Credentials, inventory, settings, and audit events inside a vault are encrypted with Web Crypto using PBKDF2-SHA-256 and AES-GCM. The profile name, timestamps, encrypted-vault envelope, salt, and IV remain visible to the local application environment.

“Local-first” does not mean offline-only. User-initiated connection tests and sync operations contact the selected registrar. The Namecheap public-IP helper contacts `api.ipify.org`. The project contains no application telemetry or analytics implementation.

See [PRIVACY.md](PRIVACY.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the exact trust and network boundaries.

## Install the packaged beta

Download the Linux x64 or Windows x64 portable bundle and `SHA256SUMS` from the GitHub `v0.1.0-beta.1` prerelease. Verify the archive before opening it.

Linux x64:

```bash
sha256sum -c SHA256SUMS --ignore-missing
tar -xzf Local-First-Domain-Management-v0.1.0-beta.1-Linux-x64.tar.gz
./Local-First\ Domain\ Management-linux-x64/lfs-domain-management-aaha
```

Windows x64 PowerShell:

```powershell
(Get-FileHash .\Local-First-Domain-Management-v0.1.0-beta.1-Windows-x64.zip -Algorithm SHA256).Hash.ToLowerInvariant()
Get-Content .\SHA256SUMS
Expand-Archive .\Local-First-Domain-Management-v0.1.0-beta.1-Windows-x64.zip
& ".\Local-First-Domain-Management-v0.1.0-beta.1-Windows-x64\Local-First Domain Management-win32-x64\lfs-domain-management-aaha.exe"
```

The hash printed for the archive must match `SHA256SUMS`. These builds are not code-signed, so the operating system may show an unknown-publisher warning. The bundles do not auto-update.

## Run locally

Requirements:

- Node.js 22
- npm

Install the locked dependencies and start the browser preview:

```bash
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`.

Start the Electron development shell:

```bash
npm run desktop
```

Live credential tests and registrar sync require the Electron shell. The browser preview intentionally returns a message explaining that those operations are unavailable.

## Verify

```bash
npm test
npm run lint
npm run build
npm audit --audit-level=high
```

The GitHub Actions workflow runs the same checks after a clean `npm ci`. The locked production and development dependency tree passes the high-severity audit. Tests use synthetic state and do not contact registrar APIs.

Build a portable bundle for the current platform and architecture:

```bash
npm run package
```

Run the packaged renderer smoke gate against an empty temporary profile directory:

```bash
LFS_DOMAIN_SMOKE_USER_DATA="$(mktemp -d)" npm run smoke
```

## Local profile compatibility

Version `0.1.0-beta.1` uses the canonical storage key:

```text
lfs-domain-management-aaha:profiles:v1
```

On first access, the application checks the former `domain-desk:profiles:v1` key when the canonical key is absent. Valid legacy encrypted profile records are copied byte-for-byte to the canonical key. The old key is retained as a rollback path, so the branding change does not intentionally orphan existing encrypted profiles.

Browser preview, Electron development, and the packaged Electron build have different browser-storage origins. A profile stored in one environment should not be assumed to exist in another.

## Registrar notes

- **Cloudflare:** user API token; Zone Read and the minimum necessary DNS permissions for selected zones.
- **IONOS:** Developer API key prefix and secret sent as `key_prefix.key_secret`.
- **Namecheap:** enabled API access, API key, username, and whitelisted public IPv4 address.
- **Name.com:** username and API token; production and sandbox use separate tokens, and sandbox usernames use `-test`.
- **Porkbun:** API key and secret API key, with API access enabled for each intended domain.

Use least-privilege credentials wherever the provider supports them. Do not place real credentials in issues, pull requests, screenshots, test fixtures, or logs.

## Repository layout

```text
electron/             Electron main process and preload bridge
src/                  React renderer, encrypted profile store, and registrar models
src/registrars/       Registrar catalog and runtime bridge calls
public/               Static renderer assets
assets/               Source and packaged application icons
scripts/              Portable release-bundle packaging
tests/                Synthetic unit and timeout tests
docs/                 Architecture and AAHA Local-First Series documentation
.github/workflows/    Continuous-integration and release-candidate checks
```

## Project documents

- [Architecture](docs/ARCHITECTURE.md)
- [AAHA Local-First Series](docs/LOCAL_FIRST_SERIES.md)
- [Privacy](PRIVACY.md)
- [Security](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Notices](NOTICE.md)

## Ownership and license

Local-First Domain Management is an AAHA Local-First Series project. The project is proprietary and all rights are reserved by Adam And His Agents (AAHA). Public source visibility supports transparency and review; it does not make the project open source or grant reuse, modification, or redistribution rights. See [LICENSE](LICENSE).

Copyright © 2026 Adam And His Agents (AAHA).
