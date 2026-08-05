[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$version = "0.2.0-beta.1"
$appName = "Local-First Domain Management"
$appExeName = "lfs-domain-management-aaha.exe"
$bundleRoot = Join-Path $repoRoot "out\Local-First-Domain-Management-win32-x64"
$bundleExe = Join-Path $bundleRoot $appExeName
$releaseRoot = Join-Path $repoRoot "release-artifacts"
$evidenceRoot = Join-Path $repoRoot "build\windows-evidence"
$installer = @(Get-ChildItem -LiteralPath $releaseRoot -Filter "*.exe" -File)
if ($installer.Count -ne 1) { throw "Expected one release installer; found $($installer.Count)." }
if (-not (Test-Path -LiteralPath $bundleExe -PathType Leaf)) { throw "Packaged executable is missing: $bundleExe" }

$fileInfo = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($bundleExe)
if ($fileInfo.ProductName -ne $appName) { throw "Unexpected ProductName: $($fileInfo.ProductName)" }
if ($fileInfo.ProductVersion -notlike "0.2.0*") { throw "Unexpected ProductVersion: $($fileInfo.ProductVersion)" }
if ($fileInfo.CompanyName -ne "Technology Biased LLC") { throw "Unexpected CompanyName: $($fileInfo.CompanyName)" }

$appSignature = Get-AuthenticodeSignature -LiteralPath $bundleExe
$installerSignature = Get-AuthenticodeSignature -LiteralPath $installer[0].FullName
foreach ($signature in @($appSignature, $installerSignature)) {
    if ($signature.Status -notin @('NotSigned', 'Valid')) { throw "Unexpected Authenticode status: $($signature.Status)" }
}
if ($appSignature.Status -ne 'NotSigned' -or $installerSignature.Status -ne 'NotSigned') {
    throw "This beta must remain unsigned until Technology Biased LLC provisions Artifact Signing."
}

$verificationRoot = Join-Path ([System.IO.Path]::GetTempPath()) "aaha-domain-package-verification"
$installRoot = Join-Path $verificationRoot "installed app"
$stateRoot = Join-Path $verificationRoot "state"
$smokeRoot = Join-Path $verificationRoot "smoke"
$sentinel = Join-Path $stateRoot "Local-First Domain Management\state-preservation-sentinel.txt"
$installLog = Join-Path $evidenceRoot "install.log"
$upgradeLog = Join-Path $evidenceRoot "upgrade.log"
$uninstallLog = Join-Path $evidenceRoot "uninstall.log"
$oldAppData = $env:APPDATA
$oldSmokeUserData = $env:LFS_DOMAIN_SMOKE_USER_DATA
$launchedProcess = $null

if (Test-Path -LiteralPath $verificationRoot) { Remove-Item -LiteralPath $verificationRoot -Recurse -Force }
if (Test-Path -LiteralPath $evidenceRoot) { Remove-Item -LiteralPath $evidenceRoot -Recurse -Force }
New-Item -ItemType Directory -Path (Split-Path $sentinel), $smokeRoot, $evidenceRoot -Force | Out-Null
[System.IO.File]::WriteAllText($sentinel, "encrypted-state-must-survive`n", [System.Text.UTF8Encoding]::new($false))
$sentinelBefore = (Get-FileHash -LiteralPath $sentinel -Algorithm SHA256).Hash
$env:APPDATA = $stateRoot

try {
    foreach ($pass in @(
        @{ Log = $installLog; Label = "install" },
        @{ Log = $upgradeLog; Label = "same-version upgrade" }
    )) {
        $arguments = @(
            "/VERYSILENT",
            "/SUPPRESSMSGBOXES",
            "/NORESTART",
            "/DIR=`"$installRoot`"",
            "/LOG=`"$($pass.Log)`""
        )
        $process = Start-Process -FilePath $installer[0].FullName -ArgumentList $arguments -PassThru -Wait
        if ($process.ExitCode -ne 0) { throw "The $($pass.Label) pass failed with exit code $($process.ExitCode)." }
        if (-not (Test-Path -LiteralPath (Join-Path $installRoot $appExeName) -PathType Leaf)) {
            throw "The executable is missing after $($pass.Label)."
        }
    }

    $installedExe = Join-Path $installRoot $appExeName
    $env:LFS_DOMAIN_SMOKE_USER_DATA = $smokeRoot
    $smoke = Start-Process -FilePath $installedExe -ArgumentList "--smoke-test" -WorkingDirectory $installRoot -PassThru -Wait
    if ($smoke.ExitCode -ne 0) { throw "Installed smoke test failed with exit code $($smoke.ExitCode)." }
    $env:LFS_DOMAIN_SMOKE_USER_DATA = $null

    $launchedProcess = Start-Process -FilePath $installedExe -WorkingDirectory $installRoot -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(45)
    do {
        Start-Sleep -Milliseconds 250
        $launchedProcess.Refresh()
        if ($launchedProcess.HasExited) {
            throw "The installed application exited before presenting its main window (exit $($launchedProcess.ExitCode))."
        }
    } while ($launchedProcess.MainWindowHandle -eq [IntPtr]::Zero -and [DateTime]::UtcNow -lt $deadline)
    if ($launchedProcess.MainWindowHandle -eq [IntPtr]::Zero) { throw "The application did not present a main window within 45 seconds." }
    if ($launchedProcess.MainWindowTitle -notlike "$appName*") { throw "Unexpected window title: $($launchedProcess.MainWindowTitle)" }
    if (-not $launchedProcess.CloseMainWindow()) { throw "The application window did not accept a close request." }
    if (-not $launchedProcess.WaitForExit(15000)) { throw "The application did not exit cleanly within 15 seconds." }
    if ($launchedProcess.ExitCode -ne 0) { throw "The application exited with code $($launchedProcess.ExitCode)." }
    $launchedProcess = $null

    $uninstaller = Join-Path $installRoot "unins000.exe"
    if (-not (Test-Path -LiteralPath $uninstaller -PathType Leaf)) { throw "The uninstaller was not installed." }
    $uninstall = Start-Process -FilePath $uninstaller -ArgumentList @(
        "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/LOG=`"$uninstallLog`""
    ) -PassThru -Wait
    if ($uninstall.ExitCode -ne 0) { throw "Uninstall failed with exit code $($uninstall.ExitCode)." }
    Start-Sleep -Seconds 2
    if (Test-Path -LiteralPath $installedExe -PathType Leaf) { throw "The executable remains after uninstall." }
    if ((Get-FileHash -LiteralPath $sentinel -Algorithm SHA256).Hash -ne $sentinelBefore) {
        throw "Application state changed during install, upgrade, or removal."
    }

    $evidence = [ordered]@{
        schema_version = 1
        app_name = $appName
        app_version = $version
        source_commit = (& git -C $repoRoot rev-parse HEAD).Trim()
        installer_file = $installer[0].Name
        installer_sha256 = (Get-FileHash -LiteralPath $installer[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        app_signature_status = $appSignature.Status.ToString()
        installer_signature_status = $installerSignature.Status.ToString()
        install_verified = $true
        same_version_upgrade_verified = $true
        packaged_smoke_verified = $true
        ui_launch_and_clean_exit_verified = $true
        uninstall_verified = $true
        state_preserved = $true
    }
    [System.IO.File]::WriteAllText(
        (Join-Path $evidenceRoot "release-evidence.json"),
        ($evidence | ConvertTo-Json -Depth 3) + "`n",
        [System.Text.UTF8Encoding]::new($false)
    )
}
finally {
    if ($null -ne $launchedProcess -and -not $launchedProcess.HasExited) {
        Stop-Process -Id $launchedProcess.Id -Force -ErrorAction SilentlyContinue
    }
    $env:APPDATA = $oldAppData
    $env:LFS_DOMAIN_SMOKE_USER_DATA = $oldSmokeUserData
}

Write-Host "Windows package lifecycle verification passed."
