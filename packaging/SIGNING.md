# Windows Artifact Signing

The `v0.2.0-beta.1` installer is published unsigned. The only approved future
signer identity is **Technology Biased LLC**.

`packaging/build-windows.ps1` accepts `SignTool`, `ArtifactSigningDlib`, and
`SigningMetadata` together. When provided, it signs and verifies the packaged
application executable before installer creation, then signs and verifies the
installer. `packaging/sign-windows.ps1` rejects signatures whose verified
certificate subject does not contain `Technology Biased LLC`.

Do not commit Artifact Signing metadata containing tenant/account details,
Azure credentials, certificates, private keys, access tokens, or tool caches.
Provide all signing inputs only through the protected release environment.

After the LLC profile exists, wiring the protected inputs into the release job
and exercising the verification gate is expected to take about 30–60 minutes.
