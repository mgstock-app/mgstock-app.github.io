[Setup]
AppId=GESTLOK-WAI-Local
AppName=GESTLOK WAI · Respaldo local
AppVersion=1.0.0
AppPublisher=GESTLOK
AppPublisherURL=https://gestlok.com.ar/wai/
DefaultDirName={localappdata}\GESTLOK-WAI
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputBaseFilename=GESTLOK-WAI
OutputDir=..\..\..\windows-output
Compression=lzma2
SolidCompression=yes
UninstallDisplayName=GESTLOK WAI · Respaldo local
[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
[Files]
Source: "..\..\..\windows-payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{userprograms}\GESTLOK WAI - Vincular PC"; Filename: "{app}\VINCULAR-WAI-LOCAL.cmd"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI - Abrir panel"; Filename: "https://gestlok.com.ar/wai/"
Name: "{userstartup}\GESTLOK WAI respaldo"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\INICIAR-WAI-LOCAL.vbs"""; WorkingDir: "{app}"
[Run]
Filename: "{cmd}"; Parameters: "/C """"{app}\VINCULAR-WAI-LOCAL.cmd"""""; Description: "Vincular esta PC a mi sucursal"; Flags: postinstall nowait skipifsilent
