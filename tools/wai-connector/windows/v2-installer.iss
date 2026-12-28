; Preparation only, never install or launch a service.
#ifndef Version
 #define Version "2.0.0"
#endif
[Setup]
AppId=GESTLOK-WAI-V2-Munro-Piloto
AppName=GESTLOK WAI V2 - Munro (ensayo)
AppVersion={#Version}
AppPublisher=GESTLOK
DefaultDirName={localappdata}\GESTLOK-WAI-V2-Munro-Piloto
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=no
OutputBaseFilename=GESTLOK-WAI-V2-MUNRO-ENSAYO
OutputDir=..\..\..\windows-v2-output
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
[Files]
Source: "..\..\..\windows-v2-payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{userprograms}\GESTLOK WAI V2 Munro - Estado e instrucciones"; Filename: "{app}\LEEME.txt"
