; WAI v2 commercial QA preparation only. Never starts a service or creates auto-start.
#ifndef Version
 #define Version "2.0.0"
#endif
[Setup]
AppId=GESTLOK-WAI-V2-QA
AppName=GESTLOK WAI V2 QA (preparacion)
AppVersion={#Version}
AppPublisher=GESTLOK
DefaultDirName={localappdata}\GESTLOK-WAI-V2-QA
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=no
OutputBaseFilename=GESTLOK-WAI-V2-CENTRAL-LOCAL-QA
OutputDir=..\..\..\windows-v2-commercial-qa-output
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
[Files]
Source: "..\..\..\windows-v2-commercial-qa-payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; State lives outside the app folder and survives removal. Only helper is installed here, no credentials.
Source: "v2-commercial-qa-retire.ps1"; DestDir: "{localappdata}\GESTLOK-WAI-V2-QA-State"; Flags: ignoreversion uninsneveruninstall
[Icons]
Name: "{userprograms}\GESTLOK WAI V2 QA - Estado"; Filename: "{app}\LEEME.txt"
