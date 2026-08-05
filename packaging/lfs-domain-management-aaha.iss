#define AppName "Local-First Domain Management"
#define AppVersion "0.2.0-beta.1"
#define AppNumericVersion "0.2.0.1"
#define AppExeName "lfs-domain-management-aaha.exe"
#define AppPublisher "Technology Biased LLC"
#define AppUrl "https://github.com/adamnold/lfs-domain-management-aaha"

[Setup]
AppId={{91A64919-3BCE-4D48-8AB2-6C08CCED5830}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppUrl}
AppSupportURL={#AppUrl}/security
AppUpdatesURL={#AppUrl}/releases
DefaultDirName={localappdata}\Programs\AAHA\lfs-domain-management-aaha
DefaultGroupName=AAHA
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
UninstallDisplayName={#AppName} {#AppVersion}
UninstallDisplayIcon={app}\{#AppExeName}
OutputDir=..\release-artifacts
OutputBaseFilename=Local-First-Domain-Management-v0.2.0-beta.1-Windows-x64-Setup
SetupIconFile=..\assets\lfs-domain-management-aaha.ico
LicenseFile=..\LICENSE
InfoBeforeFile=INSTALLER_NOTICE.txt
VersionInfoVersion={#AppNumericVersion}
VersionInfoProductVersion={#AppNumericVersion}
VersionInfoCompany={#AppPublisher}
VersionInfoDescription={#AppName} per-user installer
VersionInfoProductName={#AppName}
WizardStyle=modern
Compression=lzma2/ultra64
SolidCompression=yes
SetupLogging=yes
CloseApplications=yes
RestartApplications=no

[Files]
Source: "..\out\Local-First-Domain-Management-win32-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Local-First Domain Management"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\{#AppExeName}"
Name: "{group}\Uninstall Local-First Domain Management"; Filename: "{uninstallexe}"

[Run]
Filename: "{app}\{#AppExeName}"; Description: "Launch Local-First Domain Management"; Flags: nowait postinstall skipifsilent unchecked
