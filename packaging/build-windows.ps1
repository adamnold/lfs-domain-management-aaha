[CmdletBinding()]
param(
    [string]$InnoCompiler = "",
    [string]$SignTool = "",
    [string]$ArtifactSigningDlib = "",
    [string]$SigningMetadata = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $repoRoot
$expectedVersion = "0.2.0-beta.1"
$bundleRoot = Join-Path $repoRoot "out\Local-First-Domain-Management-win32-x64"
$appExe = Join-Path $bundleRoot "lfs-domain-management-aaha.exe"
$releaseRoot = Join-Path $repoRoot "release-artifacts"

$package = Get-Content -LiteralPath (Join-Path $repoRoot "package.json") -Raw | ConvertFrom-Json
if ($package.version -ne $expectedVersion) {
    throw "Expected package version $expectedVersion; received $($package.version)."
}
$signingValues = @(@($SignTool, $ArtifactSigningDlib, $SigningMetadata) | Where-Object { $_ })
if ($signingValues.Count -notin @(0, 3)) {
    throw "SignTool, ArtifactSigningDlib, and SigningMetadata must be provided together."
}
$signingEnabled = $signingValues.Count -eq 3
$sourceCommit = (& git rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $sourceCommit -notmatch '^[0-9a-f]{40}$') {
    throw "A full source commit is required for package provenance."
}

if (Test-Path -LiteralPath $bundleRoot) {
    Remove-Item -LiteralPath $bundleRoot -Recurse -Force
}
if (Test-Path -LiteralPath $releaseRoot) {
    Remove-Item -LiteralPath $releaseRoot -Recurse -Force
}
New-Item -ItemType Directory -Path $releaseRoot -Force | Out-Null

$oldPlatform = $env:BUILD_PLATFORM
$oldArch = $env:BUILD_ARCH
try {
    $env:BUILD_PLATFORM = "win32"
    $env:BUILD_ARCH = "x64"
    & npm.cmd run package
    if ($LASTEXITCODE -ne 0) { throw "Windows Electron packaging failed with exit code $LASTEXITCODE." }
}
finally {
    $env:BUILD_PLATFORM = $oldPlatform
    $env:BUILD_ARCH = $oldArch
}
if (-not (Test-Path -LiteralPath $appExe -PathType Leaf)) {
    throw "Electron Packager did not produce $appExe."
}

$noticeRoot = Join-Path $bundleRoot "notices"
New-Item -ItemType Directory -Path $noticeRoot -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $repoRoot "LICENSE") -Destination (Join-Path $noticeRoot "AAHA-LICENSE.txt")
Copy-Item -LiteralPath (Join-Path $repoRoot "NOTICE.md") -Destination (Join-Path $noticeRoot "NOTICE.md")
Copy-Item -LiteralPath (Join-Path $repoRoot "PRIVACY.md") -Destination (Join-Path $noticeRoot "PRIVACY.md")
Copy-Item -LiteralPath (Join-Path $repoRoot "SECURITY.md") -Destination (Join-Path $noticeRoot "SECURITY.md")
Copy-Item -LiteralPath (Join-Path $repoRoot "package-lock.json") -Destination (Join-Path $noticeRoot "package-lock.json")

$buildInfo = [ordered]@{
    app_name = "Local-First Domain Management"
    app_version = $expectedVersion
    architecture = "windows-x64"
    source_commit = $sourceCommit
    electron_version = (Get-Content -LiteralPath (Join-Path $repoRoot "node_modules\electron\package.json") -Raw | ConvertFrom-Json).version
    future_signer = "Technology Biased LLC"
    signed = $signingEnabled
}
[System.IO.File]::WriteAllText(
    (Join-Path $bundleRoot "BUILD_INFO.json"),
    ($buildInfo | ConvertTo-Json -Depth 3) + "`n",
    [System.Text.UTF8Encoding]::new($false)
)

if ($signingEnabled) {
    & (Join-Path $repoRoot "packaging\sign-windows.ps1") -SignTool $SignTool -ArtifactSigningDlib $ArtifactSigningDlib -MetadataFile $SigningMetadata -Files @($appExe)
}
if (-not $InnoCompiler) {
    $candidates = @(
        (Join-Path ${env:ProgramFiles(x86)} "Inno Setup 7\ISCC.exe"),
        (Join-Path $env:ProgramFiles "Inno Setup 7\ISCC.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 7\ISCC.exe")
    )
    $InnoCompiler = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1
}
if (-not $InnoCompiler -or -not (Test-Path -LiteralPath $InnoCompiler -PathType Leaf)) {
    throw "Inno Setup 7 ISCC.exe was not found."
}
& $InnoCompiler (Join-Path $repoRoot "packaging\lfs-domain-management-aaha.iss")
if ($LASTEXITCODE -ne 0) { throw "Inno Setup failed with exit code $LASTEXITCODE." }

$installer = @(Get-ChildItem -LiteralPath $releaseRoot -Filter "*.exe" -File)
if ($installer.Count -ne 1) { throw "Expected exactly one installer; found $($installer.Count)." }
if ($signingEnabled) {
    & (Join-Path $repoRoot "packaging\sign-windows.ps1") -SignTool $SignTool -ArtifactSigningDlib $ArtifactSigningDlib -MetadataFile $SigningMetadata -Files @($installer[0].FullName)
}
$hash = (Get-FileHash -LiteralPath $installer[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
[System.IO.File]::WriteAllText(
    (Join-Path $releaseRoot "Windows-x64.sha256"),
    "$hash  $($installer[0].Name)`n",
    [System.Text.UTF8Encoding]::new($false)
)
Write-Host "Built $($installer[0].FullName) from $sourceCommit"
