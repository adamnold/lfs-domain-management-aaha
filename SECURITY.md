# Security Policy

Local-First Domain Management handles registrar credentials and should be treated as security-sensitive software. Version `0.1.0-beta.1` is a public prerelease and has not received a formal independent security audit.

## Supported versions

`0.1.0-beta.1` is the current public prerelease. It is not a supported production release; security fixes target the current default branch until AAHA publishes a supported release policy.

## Reporting a vulnerability

Do not disclose a vulnerability involving credentials or private account data in a public issue.

1. Use GitHub's private **Report a vulnerability** option for this repository if it is available.
2. If no private reporting option is visible, open a minimal public issue asking the maintainer to establish private contact. Do not include exploit details, secrets, account identifiers, or affected domain names.
3. Include the affected commit/version, operating system, impact, and a synthetic reproduction when a private channel is established.

AAHA does not need real registrar credentials or a copy of an encrypted vault to evaluate an initial report.

## Current security boundaries

- Renderer code does not receive Node.js integration directly; Electron exposes a narrow preload bridge.
- Registrar requests run in the Electron main process.
- The renderer is sandboxed, and navigation, new windows, permissions, and IPC senders are restricted.
- Registrar requests have a 30-second application timeout.
- Vault contents are encrypted before local persistence.
- Browser preview cannot run live credential tests or registrar sync through the Electron bridge.
- The project currently has no automatic updater, signed installer, operating-system keychain integration, recovery service, or formal hardening audit.
- The locked production and development dependency tree passes `npm audit --audit-level=high` at release time.
- Portable release executables are unsigned and may trigger operating-system unknown-publisher warnings.

These properties reduce some risks but do not make the application or host immune to malware, renderer compromise, local account compromise, provider-side logging, or credential theft while a profile is unlocked.

## Contributor requirements

- Never commit live API credentials, profile vaults, domain inventories, `.env` files, or captured provider responses containing account data.
- Use synthetic fixtures and redacted logs.
- Keep Electron context isolation enabled and Node integration disabled.
- Treat changes to encryption, storage migration, IPC, external navigation, dependencies, or registrar authentication as security-sensitive.
- Run lint and build checks before submitting changes.
