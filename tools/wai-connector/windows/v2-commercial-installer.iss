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
[Icons]
Name: "{userstartup}\GESTLOK WAI - Asistente de vinculación"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoLogo -NoProfile -WindowStyle Hidden -Command ""& (Join-Path (Get-Location) 'node.exe') (Join-Path (Get-Location) 'v2-commercial-cli.mjs') --asistente-pc"""; WorkingDir: "{app}"; Flags: runminimized
Name: "{userprograms}\GESTLOK WAI V2 - Preparar PC"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --preparar-pc-interactivo"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Autorizar PC"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --autorizar-pc"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Vincular PC"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --vincular-pc"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Iniciar PC"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --ejecutar-pc"; WorkingDir: "{app}"
Name: "{userprograms}\GESTLOK WAI V2 - Inicio automatico"; Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --activar-inicio-pc"; WorkingDir: "{app}"

[Run]
; Only the local event-driven assistant, never the bot. Silent CI stays stopped.
Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --asistente-pc"; WorkingDir: "{app}"; Flags: nowait runhidden skipifsilent
[UninstallRun]
Filename: "{app}\node.exe"; Parameters: """{app}\v2-commercial-cli.mjs"" --detener-asistente-pc"; Flags: runhidden waituntilterminated; RunOnceId: "WAI-stop-assistant"

[Code]
function InitializeSetup(): Boolean;
var
  ExistingNode, ExistingCli: String;
  ResultCode: Integer;
begin
  Result := True;
  ExistingNode := ExpandConstant('{localappdata}\GESTLOK-WAI-V2-COMERCIAL\node.exe');
  ExistingCli := ExpandConstant('{localappdata}\GESTLOK-WAI-V2-COMERCIAL\v2-commercial-cli.mjs');
  if FileExists(ExistingNode) and FileExists(ExistingCli) then
    Exec(ExistingNode, '"' + ExistingCli + '" --detener-asistente-pc', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;
