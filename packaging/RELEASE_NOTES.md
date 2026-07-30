# Local-First Domain Management v0.1 Beta 1

Last Updated: 2026-07-30

This is the first packaged public beta from Adam And His Agents (AAHA). It is a read-only domain inventory and registrar-connection application, not a complete domain-control product.

## Included

- Portable Linux x64 and Windows x64 bundles with no separate Node.js installation required.
- Encrypted, passphrase-protected local profiles.
- User-initiated connection tests and inventory sync for Cloudflare, IONOS, Namecheap, Name.com, and Porkbun.
- Preserved inventory for a connection that fails while other successful connections update.
- A 30-second application timeout for each registrar request.
- Packaged-startup smoke checks on both release platforms.

## Important limitations

- The application does not edit DNS records, nameservers, renewals, forwarding, registrations, transfers, or deletions.
- Health views are incomplete. DNS is inventory-derived; SSL, mail, and security values are placeholders unless explicitly shown otherwise.
- There is no profile export, recovery service, operating-system keychain integration, installer, automatic updater, or formal independent security audit.
- The executables are not code-signed. Verify `SHA256SUMS` before use and expect unknown-publisher warnings.
- Live registrar acceptance is not automated because it requires user-owned credentials and provider accounts. Use least-privilege credentials.

The application has no AAHA telemetry or analytics. User-initiated operations contact the selected registrar, and the Namecheap public-IP helper contacts ipify. See `PRIVACY.md` and `SECURITY.md` in the repository for the complete boundaries.
