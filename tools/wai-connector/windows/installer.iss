; GESTLOK WAI Â· Respaldo local. Dos ediciones del mismo cÃ³digo:
;   ensayo    -> solo entorno de Prueba (cÃ³digos T-), para la prueba fÃ­sica.
;   comercial -> ProducciÃ³n y Prueba; se publica Ãºnicamente tras la prueba fÃ­sica.
#ifndef Edicion
  #define Edicion "ensayo"
#endif
#ifndef Version
  #define Version "1.0.0"
#endif
#if Edicion == "comercial"
  #define Id "GESTLOK-WAI-Local"
  #define Nombre "GESTLOK WAI Â· Respaldo local"
  #define Carpeta "GESTLOK-WAI"
  #define Salida "GESTLOK-WAI"
  #define Inicio "GESTLOK WAI respaldo"
  #define Menu "GESTLOK WAI"
  #define Panel "https://gestlok.com.ar/wai/"
  #define Entorno "produccion"
#else
  #define Id "GESTLOK-WAI-Local-Ensayo"
  #define Nombre "GESTLOK WAI Â· Respaldo local Â· ENSAYO"
  #define Carpeta "GESTLOK-WAI-Ensayo"
  #define Salida "GESTLOK-WAI-ENSAYO"
  #define Inicio "GESTLOK WAI respaldo (ensayo)"
  #define Menu "GESTLOK WAI (ensayo)"
  #define Panel "https://gestlok-prueba.vercel.app/chat/wai/prueba/"
  #define Entorno "prueba"
#endif

[Setup]
AppId={#Id}
AppName={#Nombre}
AppVersion={#Version}
VersionInfoVersion={#Version}
AppPublisher=GESTLOK
AppPublisherURL=https://gestlok.com.ar/wai/
DefaultDirName={localappdata}\{#Carpeta}
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputBaseFilename={#Salida}
OutputDir=..\..\..\windows-output
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#Nombre}
UninstallDisplayIcon={app}\GESTLOK-WAI-Respaldo.exe
CloseApplications=no

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Files]
Source: "..\..\..\windows-payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
; Una instalación explícita reemplaza solo la caché de código, no la sesión privada.
Type: filesandordirs; Name: "{app}\.wai-engine"
; Lanzadores anteriores (consola y VBScript) reemplazados por GESTLOK-WAI-Respaldo.exe.
Type: files; Name: "{app}\VINCULAR-WAI-LOCAL.cmd"
Type: files; Name: "{app}\INICIAR-WAI-LOCAL.vbs"
Type: files; Name: "{userstartup}\{#Inicio}.lnk"
Type: files; Name: "{userprograms}\GESTLOK WAI - Vincular PC.lnk"
Type: files; Name: "{userprograms}\GESTLOK WAI - Abrir panel.url"

[Icons]
Name: "{userprograms}\{#Menu}\Vincular esta PC"; Filename: "{app}\GESTLOK-WAI-Respaldo.exe"; Parameters: "--abrir-wai {#Entorno}"; WorkingDir: "{app}"
Name: "{userprograms}\{#Menu}\Estado del respaldo"; Filename: "{app}\GESTLOK-WAI-Respaldo.exe"; Parameters: "--estado"; WorkingDir: "{app}"
Name: "{userprograms}\{#Menu}\Abrir panel WAI"; Filename: "{app}\GESTLOK-WAI-Respaldo.exe"; Parameters: "--abrir-wai {#Entorno}"; WorkingDir: "{app}"
Name: "{userstartup}\{#Inicio}"; Filename: "{app}\GESTLOK-WAI-Respaldo.exe"; WorkingDir: "{app}"

[Run]
; ActualizaciÃ³n: si la PC ya estaba vinculada, el respaldo vuelve a iniciarse solo.
Filename: "{app}\GESTLOK-WAI-Respaldo.exe"; Flags: nowait runasoriginaluser
Filename: "{app}\GESTLOK-WAI-Respaldo.exe"; Parameters: "--abrir-wai {#Entorno}"; Description: "Abrir GESTLOK WAI"; Flags: postinstall nowait skipifsilent runasoriginaluser

[UninstallRun]
Filename: "{app}\GESTLOK-WAI-Respaldo.exe"; Parameters: "--detener"; Flags: runhidden waituntilterminated; RunOnceId: "DetenerRespaldo"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\.wai-engine"

[Code]
// Detiene solo el runtime de esta instalaciÃ³n para poder reemplazar sus archivos.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  Result := '';
  if FileExists(ExpandConstant('{app}\GESTLOK-WAI-Respaldo.exe')) then
    Exec(ExpandConstant('{app}\GESTLOK-WAI-Respaldo.exe'), '--detener', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;
