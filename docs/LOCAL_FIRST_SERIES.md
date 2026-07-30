# AAHA Local-First Series

The **Local-First Series** is the Adam And His Agents (AAHA) product family for applications that prioritize user-controlled, on-device state and transparent network boundaries.

## Naming convention

Public repository and package slugs use:

```text
lfs-<product>-aaha
```

This application therefore uses:

```text
lfs-domain-management-aaha
```

Its display name is **Local-First Domain Management**.

## Series principles

Local-First Series applications should:

1. Keep the primary user-owned application state on the user's device where practical.
2. Explain every necessary external service and what crosses the device boundary.
3. Avoid undisclosed telemetry and cloud dependencies.
4. Use least-privilege access for third-party integrations.
5. Preserve user data through explicit schema and naming migrations.
6. Provide clear backup, export, recovery, and deletion boundaries as those capabilities mature.
7. Distinguish implemented behavior from planned features and provider capabilities.
8. Favor auditable builds, documented releases, and reversible changes.

“Local-first” does not imply offline-only, anonymous, risk-free, or automatically secure. Applications that integrate with external providers must connect to those providers for the requested operation.

## Ownership and distribution

Adam And His Agents, AAHA, the Local-First Series identity, and official product names identify the publisher and product family. This project's public source visibility is for transparency and review; it is proprietary, is not open source, and does not grant reuse, modification, or redistribution rights. Third-party dependencies retain their own licenses.

## Series entries

- **Local-First Antivirus** (`lfs-antivirus-aaha`) — local-first endpoint protection application.
- **Local-First Domain Management** (`lfs-domain-management-aaha`) — encrypted local registrar profiles and cross-provider domain inventory; public read-only beta.
