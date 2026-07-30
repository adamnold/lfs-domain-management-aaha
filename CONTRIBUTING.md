# Contributing

Thank you for helping improve Local-First Domain Management, an Adam And His Agents (AAHA) Local-First Series project.

## Before starting

- Read [README.md](README.md), [SECURITY.md](SECURITY.md), [PRIVACY.md](PRIVACY.md), and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Check existing issues and pull requests before duplicating work.
- Open an issue for broad architecture, storage-format, encryption, or registrar-behavior changes before implementation.
- Never use or request another person's live registrar credentials.

## Development setup

Use Node.js 22 and npm:

```bash
npm install
npm run dev
```

Use the Electron shell when exercising the IPC boundary:

```bash
npm run desktop
```

## Required checks

Before submitting a pull request:

```bash
npm run lint
npm run build
```

The repository does not yet include an automated unit or integration test suite. Explain any manual verification performed and use only synthetic data.

## Change guidelines

- Keep the product display name **Local-First Domain Management**.
- Keep the canonical slug `lfs-domain-management-aaha`.
- Attribute the product to **Adam And His Agents (AAHA)** and the **AAHA Local-First Series**.
- Preserve backward-compatible local-data migration whenever a storage key or schema changes.
- Keep registrar network requests in the Electron main process.
- Use least-privilege provider scopes and avoid logging request secrets.
- Update documentation and `CHANGELOG.md` with user-visible changes or newly discovered limitations.
- Do not describe a provider capability as an implemented application feature unless the behavior is present and verified.

## Pull-request checklist

- [ ] Scope and user impact are explained.
- [ ] No secrets or private account data are present.
- [ ] `npm run lint` passes.
- [ ] `npm run build` passes.
- [ ] Storage and migration behavior are documented when applicable.
- [ ] Privacy and security effects are described.
- [ ] Screenshots use synthetic domains and accounts.

Public repository access does not grant a license to the project. Coordinate with the maintainer before contributing material that carries separate license terms or requires a contributor agreement.
