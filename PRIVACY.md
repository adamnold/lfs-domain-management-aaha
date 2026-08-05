# Privacy

Local-First Domain Management `0.2.0-beta.1` keeps primary application state on
the user's device. It has no AAHA telemetry, analytics, account, or server.

## Local data

Electron's main process stores versioned encrypted profile vaults under the
operating system's application-data location. A vault contains credentials,
domain inventory, profile settings, and local audit events. AES-256-GCM protects
the payload; PBKDF2-SHA-256 derives its key from the user's passphrase.

The renderer does not own the durable vault. It may inspect legacy encrypted
renderer records only for validated migration. The old record is removed only
after main-process import and successful reopen, and a rollback copy remains.

Optional remember-unlock uses Electron `safeStorage`. It is disabled when secure
OS storage is unavailable and whenever Linux reports the insecure `basic_text`
backend. Losing both the passphrase and usable encrypted backup can make a vault
unrecoverable; AAHA has no recovery copy.

## Network activity

| User action | Destination | Data sent |
| --- | --- | --- |
| Detect public IP | `api.ipify.org` | Ordinary request metadata and requesting IP |
| Test/sync Cloudflare | `api.cloudflare.com` | Token and requested read operation |
| Test/sync IONOS | `api.hosting.ionos.com` | API credentials and read operation |
| Test/sync Namecheap | `api.namecheap.com` | Username, key, public IP, and read operation |
| Test/sync Name.com | `api.name.com` or `api.dev.name.com` | Username, token, environment, and read operation |
| Test/sync Porkbun | `api.porkbun.com` | API key, secret, and read operation |

Providers process requests under their own policies. Use least-privilege API
credentials. Registrar writes are not implemented.

## Packaging boundaries

AppImage and RPM can access paths readable by the user. Flatpak has no broad
host filesystem permission and sees import/export paths only when explicitly
selected through the desktop portal. Windows/Linux application state is outside
the installed program directory and is preserved by ordinary package removal.

Encrypted export is the supported backup path. Redacted diagnostics omit vault
contents, credentials, passphrases, keys, and domain inventory. Complete local
deletion removes application-owned vault state and Electron storage, but cannot
promise forensic erasure on every storage technology.

Never place API keys, passphrases, encrypted vaults, private domain inventory,
or account identifiers in a public issue. See [SECURITY.md](SECURITY.md).
