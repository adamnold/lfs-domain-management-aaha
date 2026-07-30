# Architecture

## Overview

Local-First Domain Management is an Electron application with a React/Vite renderer. It separates local UI and encrypted state from registrar network adapters through a preload-mediated IPC boundary.

```text
React renderer
  ├─ profile and vault UI
  ├─ domain inventory, health placeholders, and audit views
  └─ window.localFirstDomainManagement
             │
             ▼
Electron preload bridge
             │ IPC invoke
             ▼
Electron main process
  ├─ public-IP lookup
  ├─ registrar connection tests
  └─ registrar inventory synchronization
             │
             ▼
Third-party registrar APIs and ipify
```

## Renderer

`src/App.tsx` contains the current navigation and views. `src/registrars/catalog.ts` describes provider credential fields, setup guidance, and provider capability metadata. `src/registrars/runtime.ts` selects the Electron bridge when present and returns explicit browser-preview limitations otherwise.

The capability metadata describes registrar APIs. It is not an application authorization layer and does not establish that a write feature exists.

## Electron boundary

`electron/preload.cjs` exposes `window.localFirstDomainManagement` with four operations:

- `getRuntimeMode()`
- `getPublicIp()`
- `testConnection(request)`
- `syncDomains(connections)`

`electron/main.cjs` implements their IPC handlers and the five current registrar adapters. Context isolation is enabled and renderer Node integration is disabled. The current pre-release implementation has not yet completed a broader Electron hardening review.

## Local vault

`src/lib/profileStore.ts` persists profile records in `localStorage`. `src/lib/cryptoVault.ts` encrypts the vault payload with AES-GCM using a key derived from the profile passphrase with PBKDF2-SHA-256.

Canonical key:

```text
lfs-domain-management-aaha:profiles:v1
```

Legacy compatibility key:

```text
domain-desk:profiles:v1
```

When the canonical key is absent, the store reads valid legacy records and attempts to copy their original serialized encrypted records to the canonical key. It does not remove the legacy key. There is currently no schema validator, recovery service, cross-origin synchronization, or transactional database layer.

## Data model

Each encrypted vault contains:

- Registrar connections and credentials
- Managed-domain inventory snapshots
- Audit events
- Profile settings

Domain health includes DNS, SSL, mail, and security fields. In `0.1.0`, most are placeholders. The DNS value is derived from inventory metadata and is not a complete live DNS-health test.

## Registrar adapters

The current adapters support connection tests and inventory reads for:

- Cloudflare zones
- IONOS DNS zones
- Namecheap domains
- Name.com domains
- Porkbun domains

They do not implement record editing, nameserver changes, renewal changes, registration, transfer, or deletion. Cloudflare and IONOS zone inventory should not be interpreted as proof that the account is the domain registrar.

## Build paths

- `npm run dev` starts the Vite browser preview on loopback.
- `npm run desktop` starts Vite and the Electron development shell.
- `npm run build` type-checks and builds the renderer.

No supported packaging, signing, updater, installer, or release-artifact pipeline exists yet.

## Future design considerations

Possible future work includes a validated data schema, transactional application-owned storage, backup/export and recovery paths, finer IPC validation, request cancellation, explicit health checks, and packaging. These are design considerations, not commitments or implemented behavior.
