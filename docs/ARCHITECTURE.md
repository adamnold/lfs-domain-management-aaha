# Architecture

## Boundaries

```text
React renderer
  -> narrow preload API
  -> validated Electron IPC
  -> main-process vault service and registrar adapters
       -> OS-managed userData storage
       -> Electron safeStorage / OS secret backend
       -> user-requested registrar APIs and ipify
```

The renderer is sandboxed, has no Node integration, and does not receive a raw
filesystem or cryptographic key interface. `electron/preload.cjs` exposes
specific operations for vault lifecycle, profiles, settings, encrypted
import/export, redacted diagnostics, deletion, connection tests, and inventory
sync. Main-process IPC handlers reject calls from untrusted renderer URLs.

## Versioned vault

`electron/vault.cjs` owns schema-v2 vaults. Each encrypted profile uses
AES-256-GCM with a random salt and IV; its key is derived from the user's
passphrase with PBKDF2-SHA-256 and 250,000 iterations. Writes go to a candidate
file, are decrypted and schema-validated, and are atomically activated only
after verification. The previous working envelope remains available for
rollback.

The main process validates object shapes, IDs, settings, connections, inventory,
health fields, and conflicts. It rejects malformed or duplicate identifiers.
Profile keys exist only in main-process memory while unlocked.

Legacy renderer records are migrated only after successful unlock and schema
validation. The new file is reopened before the renderer may remove that one
legacy record, and the main process retains a rollback copy.

## Secure remember-unlock

Optional remember-unlock encrypts the derived profile key using Electron
`safeStorage`. It is unavailable when the OS encryption backend is unavailable;
on Linux it is also explicitly unavailable when Electron reports `basic_text`.
The packaging layer provides access to Linux secret service/KWallet interfaces,
Windows maps to DPAPI, and later macOS packaging maps to Keychain. No secret or
signing credential is stored in the repository.

## Registrar and health behavior

Five main-process adapters implement connection tests and inventory reads for
Cloudflare, IONOS, Namecheap, Name.com, and Porkbun. Connections can be disabled;
users may synchronize one enabled connection or all enabled connections.
Failures preserve prior inventory while successful connections update.

Requests time out after 30 seconds. Registrar writes are absent. Domain health
is `unknown` whenever available inventory does not establish a factual result;
zone inventory is not treated as proof of DNS, registrar, SSL, mail, or security
health.

## Packaging isolation

The stable application ID is `com.aaha.lfs-domain-management-aaha`.

- AppImage embeds the Electron payload built on Ubuntu 22.04 with a pinned
  AppImage tool and runtime.
- Flatpak pins Freedesktop/Electron 25.08, uses `zypak`, grants no broad host
  filesystem access, and uses desktop portals for file selection.
- RPM embeds the verified Electron payload, supplies desktop integration, and
  relies on RPM ownership so user state is not removed.
- Windows uses a stable per-user Inno Setup AppId and an optional isolated
  Technology Biased LLC Artifact Signing layer.

Platform paths, secure storage, process lifecycle, icons, and package metadata
remain outside renderer application logic. A future macOS package therefore
adds an `.icns` asset and Apple build/sign/notarization layer without redesigning
the vault or registrar features.
