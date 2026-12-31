; WAI v2 commercial preparation only. Never starts a service or creates auto-start.
#ifndef Version
 #define Version "2.0.0"
#endif
[Setup]
AppId=GESTLOK-WAI-V2-COMERCIAL
AppName=GESTLOK WAI V2 Comercial
AppVersion={#Version}
AppPublisher=GESTLOK
DefaultDirName={localappdata}\GESTLOK-WAI-V2-COMERCIAL
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=no
OutputBaseFilename=GESTLOK-WAI-V2-COMERCIAL
OutputDir=..\..\..\windows-v2-commercial-output
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
[Files]
Source: "..\..\..\windows-v2-commercial-payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; State lives outside the app folder and survives removal. Only helper is installed here, no credentials.
Source: "v2-commercial-retire.ps1"; DestDir: "{localappdata}\GESTLOK-WAI-V2-COMERCIAL-State"; Flags: ignoreversion uninsneveruninstall
[Registry]
; Per-user fixed executable handler. No shell interpolation; CLI rejects extra arguments.
Root: HKCU; Subkey: "Software\Classes\gestlok-wai"; ValueType: string; ValueName: ""; ValueData: "URL:GESTLOK WAI"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\gestlok-wai"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\gestlok-wai\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\node.exe"" ""{app}\v2-commercial-cli.mjs"" --enlace-pc ""%1"""
[Icons]
Name: "{userprograms}\GESTLOK WAI - Conectar WhatsApp"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --conectar-pc"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Preparar PC"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --preparar-pc-interactivo"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Autorizar PC"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --autorizar-pc"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Vincular PC"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --vincular-pc"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Iniciar PC"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --ejecutar-pc"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Inicio automatico"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --activar-inicio-pc"; WorkingDir: "{app}"
