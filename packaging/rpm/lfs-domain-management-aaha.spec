Name:           lfs-domain-management-aaha
Version:        0.2.0
Release:        0.1.beta1%{?dist}
Summary:        Encrypted local-first domain inventory across registrars
License:        LicenseRef-AAHA-Proprietary
URL:            https://github.com/adamnold/lfs-domain-management-aaha
Source0:        lfs-domain-management-aaha-0.2.0-beta.1.tar.gz
Source1:        local-first-domain-management
Source2:        com.aaha.lfs-domain-management-aaha.desktop
Source3:        com.aaha.lfs-domain-management-aaha.metainfo.xml
Source4:        lfs-domain-management-aaha.svg
Source5:        LICENSE
Source6:        NOTICE.md
BuildArch:      x86_64
Requires:       alsa-lib
Requires:       at-spi2-atk
Requires:       cups-libs
Requires:       gtk3
Requires:       libdrm
Requires:       libX11
Requires:       libXcomposite
Requires:       libXdamage
Requires:       libXext
Requires:       libXfixes
Requires:       libXrandr
Requires:       mesa-libgbm
Requires:       nss

%description
Local-First Domain Management stores encrypted registrar connection profiles and
domain inventory on the user's device. It supports user-requested connection
tests and inventory synchronization, but does not perform registrar writes.

%prep
mkdir -p payload
tar -C payload -xzf %{SOURCE0}

%build

%install
mkdir -p %{buildroot}%{_libexecdir}/lfs-domain-management-aaha
cp -a payload/. %{buildroot}%{_libexecdir}/lfs-domain-management-aaha/
chmod 4755 %{buildroot}%{_libexecdir}/lfs-domain-management-aaha/chrome-sandbox
install -Dm755 %{SOURCE1} %{buildroot}%{_bindir}/local-first-domain-management
install -Dm644 %{SOURCE2} %{buildroot}%{_datadir}/applications/com.aaha.lfs-domain-management-aaha.desktop
install -Dm644 %{SOURCE3} %{buildroot}%{_metainfodir}/com.aaha.lfs-domain-management-aaha.metainfo.xml
install -Dm644 %{SOURCE4} %{buildroot}%{_datadir}/icons/hicolor/scalable/apps/com.aaha.lfs-domain-management-aaha.svg
install -Dm644 %{SOURCE5} %{buildroot}%{_licensedir}/%{name}/LICENSE
install -Dm644 %{SOURCE6} %{buildroot}%{_docdir}/%{name}/NOTICE.md

%files
%license %{_licensedir}/%{name}/LICENSE
%doc %{_docdir}/%{name}/NOTICE.md
%{_bindir}/local-first-domain-management
%{_libexecdir}/lfs-domain-management-aaha
%{_datadir}/applications/com.aaha.lfs-domain-management-aaha.desktop
%{_metainfodir}/com.aaha.lfs-domain-management-aaha.metainfo.xml
%{_datadir}/icons/hicolor/scalable/apps/com.aaha.lfs-domain-management-aaha.svg

%changelog
* Wed Aug 05 2026 Technology Biased LLC - 0.2.0-0.1.beta1
- AAHA 0.2.0 beta 1 Linux package
