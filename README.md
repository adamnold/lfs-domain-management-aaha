# Local-First Domain Management

**An Adam And His Agents (AAHA) Local-First Series application.**

Local-First Domain Management keeps encrypted registrar profiles and a
consolidated domain inventory on the user's device. It supports read-only
connection tests and inventory synchronization for Cloudflare, IONOS,
Namecheap, Name.com, and Porkbun.

Repository/package slug: `lfs-domain-management-aaha`

Current version: `0.2.0-beta.1`

## Project status

This is a public prerelease, not a registrar-control product. Implemented:

- Main-process-owned, versioned AES-256-GCM vaults with validated IPC
- PBKDF2-SHA-256 passphrase derivation and atomic verified vault writes
- Optional Electron `safeStorage` remember-unlock when the OS backend is secure
- Validated legacy encrypted-record migration with rollback preservation
- Profile and connection create, edit, enable/disable, delete, and recovery paths
- Individual or all-enabled connection synchronization
- Encrypted export/import with copy, replace, or skip conflict handling
- Auto-lock, redacted diagnostics, and complete local-data deletion
- AppImage, Flatpak, RPM/SRPM, COPR-ready, and unsigned Windows installer builds
- Synthetic vault/registrar tests and a zero-advisory locked dependency audit

Intentionally absent:

- DNS, nameserver, renewal, forwarding, registration, transfer, or deletion writes
- Claims that inventory alone establishes DNS, SSL, mail, or security health
- Cloud recovery, telemetry, automatic update, or background monitoring
- macOS, `.deb`, ARM64, or Flathub artifacts

Health remains **Unknown** unless the available inventory establishes a fact.
Live registrar acceptance is user-private and requires least-privilege test
credentials. Do not send AAHA or a public issue real credentials or vault data.

## Local-first and secure-storage boundaries

Electron's main process owns encrypted vault files under its OS-managed
`userData` directory. The renderer receives only validated preload operations;
it does not own the durable vault or receive filesystem access. A vault contains
registrar credentials, inventory, settings, and local audit events.

Remember-unlock wraps the vault key through Electron `safeStorage`: DPAPI on
Windows, an available Linux secret service/portal on Linux, and Keychain in a
future macOS package. The control is unavailable when encryption is unavailable
or Linux reports Chromium's insecure `basic_text` backend. The passphrase
remains the recovery authority; there is no AAHA recovery service.

“Local-first” is not offline-only. User-requested tests and sync contact the
selected registrar. The Namecheap public-IP helper contacts `api.ipify.org`.
The application contains no AAHA telemetry or analytics.

See [PRIVACY.md](PRIVACY.md), [SECURITY.md](SECURITY.md), and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Install the beta

Download the appropriate x86-64 artifact and its checksum from the
`v0.2.0-beta.1` GitHub prerelease.

AppImage (Ubuntu 22.04 or newer, Debian 12 or newer, and current Fedora):

```sh
sha256sum -c Local-First-Domain-Management-v0.2.0-beta.1-x86_64.AppImage.sha256
chmod 0755 Local-First-Domain-Management-v0.2.0-beta.1-x86_64.AppImage
./Local-First-Domain-Management-v0.2.0-beta.1-x86_64.AppImage
```

Flatpak bundle (explicitly selected files and folders only):

```sh
sha256sum -c Local-First-Domain-Management-v0.2.0-beta.1-x86_64.flatpak.sha256
flatpak install --user ./Local-First-Domain-Management-v0.2.0-beta.1-x86_64.flatpak
flatpak run com.aaha.lfs-domain-management-aaha
```

Fedora RPM or shared COPR:

```sh
sudo dnf install ./lfs-domain-management-aaha-0.2.0-0.1.beta1*.x86_64.rpm
local-first-domain-management
```

Windows 10/11 x64:

```powershell
(Get-FileHash .\Local-First-Domain-Management-v0.2.0-beta.1-Windows-x64-Setup.exe -Algorithm SHA256).Hash.ToLowerInvariant()
```

Compare the hash with `Windows-x64.sha256`, then run the installer. This beta is
unsigned until Technology Biased LLC completes Microsoft Artifact Signing, so
Windows may show an unknown-publisher warning. Application state lives outside
the installed program directory and is preserved by upgrade and uninstall.

Flatpak is distributed directly, not through Flathub. No broad `home` or `host`
filesystem permission is granted; import/export access is mediated by the
desktop file chooser portal.

## Develop and verify

Requirements are Node.js 22 and npm:

```sh
npm ci
npm run verify
npm run desktop
```

Tests use synthetic state and do not contact registrar APIs. Build the current
platform's portable Electron payload with `npm run package`. Linux packaging:

```sh
APPIMAGETOOL=/path/to/pinned-appimagetool APPIMAGE_RUNTIME=/path/to/pinned-runtime npm run package:appimage
npm run package:flatpak
npm run package:rpm
```

The release workflow builds on Ubuntu 22.04, tests the direct Flatpak bundle,
builds/tests the Fedora RPM, and creates/tests the Windows installer. See
`packaging/SIGNING.md` for the later protected signing inputs.

## Legacy migration and backup

Versions through `0.1.0-beta.1` stored encrypted records in renderer storage at
`lfs-domain-management-aaha:profiles:v1` (or the earlier
`domain-desk:profiles:v1`). Version `0.2.0-beta.1` inspects those records without
decrypting them in the renderer. Only after successful passphrase unlock,
schema validation, an atomic main-process write, and successful reopen does the
application authorize removal of that migrated legacy record. A rollback copy
is retained in the main-process migration directory.

Use encrypted export before destructive changes. “Complete local-data deletion”
is intentionally explicit and cannot guarantee forensic erasure on every
storage device.

## Registrar notes

- **Cloudflare:** API token with minimum zone-read permissions.
- **IONOS:** Developer API key prefix and secret.
- **Namecheap:** API key, username, and whitelisted public IPv4 address.
- **Name.com:** username/API token; production and sandbox use separate tokens.
- **Porkbun:** API key and secret API key with access enabled per domain.

Provider capability metadata is informational. It is not an application
authorization layer and does not imply registrar write support.

## Ownership and license

Local-First Domain Management is an AAHA Local-First Series project. The project
is proprietary and all rights are reserved. Public source visibility supports
transparency and review; it does not grant reuse or redistribution rights. See
[LICENSE](LICENSE).
