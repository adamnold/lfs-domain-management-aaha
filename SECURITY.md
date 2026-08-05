# Security Policy

Local-First Domain Management handles registrar credentials and should be treated as security-sensitive software. Version `0.2.0-beta.1` is a public prerelease and has not received the required independent security review.

## Supported versions

`0.2.0-beta.1` is the current public prerelease. It is not a supported production release; security fixes target the current default branch until AAHA publishes a supported release policy.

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
- Vault contents are schema-validated and encrypted by the main process before local persistence; candidate writes are reopened before atomic activation.
- Optional remember-unlock uses Electron `safeStorage` and is unavailable for Linux's insecure `basic_text` backend.
- Encrypted exports, redacted diagnostics, explicit deletion, and auto-lock are available through validated IPC.
- Browser preview cannot run live credential tests or registrar sync through the Electron bridge.
- The project currently has no automatic updater, signed installer, cloud recovery service, or completed independent review.
- The locked production and development dependency tree passes `npm audit --audit-level=high` at release time.
- Windows release executables are unsigned pending Technology Biased LLC Artifact Signing and may trigger unknown-publisher warnings.
- Flatpak grants no broad host filesystem access; user-selected import/export paths are mediated by the desktop portal.

These properties reduce some risks but do not make the application or host immune to malware, renderer compromise, local account compromise, provider-side logging, or credential theft while a profile is unlocked.

## Contributor requirements

- Never commit live API credentials, profile vaults, domain inventories, `.env` files, or captured provider responses containing account data.
- Use synthetic fixtures and redacted logs.
- Keep Electron context isolation enabled and Node integration disabled.
- Treat changes to encryption, storage migration, IPC, external navigation, dependencies, or registrar authentication as security-sensitive.
- Run tests, lint, build, full dependency audit, and relevant packaged-startup checks before submitting changes.
