# COPR Packaging

Last Updated: 2026-08-05

`packaging/build-rpm.sh` creates a self-contained source RPM containing the
verified Electron application payload. This avoids network dependency fetching
inside COPR. Submit the SRPM to the shared `aaha-local-first` project that also
contains Local-First Antivirus, using only currently supported Fedora x86-64
chroots. Never commit COPR credentials or signing material.

Example after interactive `copr-cli` authentication:

```sh
copr-cli build aaha-local-first release-artifacts/lfs-domain-management-aaha-0.2.0-0.1.beta1*.src.rpm
```

Before publishing the repository link, verify repository enablement, `dnf`
install, same-repository upgrade, graphical startup, state preservation, and
removal on an ordinary Fedora account.
