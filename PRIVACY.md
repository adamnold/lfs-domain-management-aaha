# Privacy

Local-First Domain Management is designed by Adam And His Agents (AAHA) to keep its primary application state on the user's device. This document describes the current `0.1.0-beta.1` implementation, not planned behavior.

## Data stored locally

The application stores profile records in renderer `localStorage`. Each record includes a visible profile name, creation/update timestamps, and an encrypted vault envelope. The encrypted vault contains:

- Registrar connection labels and credentials
- Synced domain inventory
- Local audit events
- Profile settings

Vault contents are encrypted with AES-GCM. The encryption key is derived from the user's passphrase using PBKDF2-SHA-256. The passphrase is held in application memory while the profile is unlocked and is not intentionally persisted.

This design does not use an operating-system keychain, SQLite database, cloud account, AAHA server, recovery service, or remote backup. Losing the passphrase or local browser/application storage can make the vault unrecoverable.

## Network activity

The application has no telemetry or analytics implementation. It makes network requests only for the following current features:

| User action | Destination | Data sent |
| --- | --- | --- |
| Detect public IP | `api.ipify.org` | The ordinary request metadata needed for the service to return the requesting public IP |
| Test or sync Cloudflare | `api.cloudflare.com` | Cloudflare API token and the requested API operation |
| Test or sync IONOS | `api.hosting.ionos.com` | IONOS API credentials and the requested API operation |
| Test or sync Namecheap | `api.namecheap.com` | Namecheap username, API key, public IP, and the requested API operation |
| Test or sync Name.com | `api.name.com` or `api.dev.name.com` | Username, API token, selected environment, and the requested API operation |
| Test or sync Porkbun | `api.porkbun.com` | Porkbun API key, secret API key, and the requested API operation |
| Open provider documentation | Provider documentation sites linked in the UI | Normal browser request metadata after the user opens the link |

Those providers process requests under their own privacy and logging practices. Use least-privilege API credentials where available.

## Browser and Electron storage boundaries

The browser preview, Electron development server, and packaged Electron build use different storage origins. Their profile stores are not automatically synchronized. Clearing site data or application data can permanently delete the only copy of a profile.

Version `0.1.0-beta.1` copies valid encrypted records from the former `domain-desk:profiles:v1` key when the new `lfs-domain-management-aaha:profiles:v1` key is absent. It retains the former key for rollback compatibility.

## Removing local data

The current UI does not provide a complete profile-deletion or secure-erasure workflow. Clearing the relevant browser/Electron site data removes the application's local records but is destructive and may not constitute forensic erasure on every storage device. Back up anything needed before clearing data.

## Sensitive-data reporting

Never submit API keys, passphrases, encrypted vaults, domain inventories, account identifiers, or screenshots containing private data in a public issue. Follow [SECURITY.md](SECURITY.md) for vulnerability reports.
