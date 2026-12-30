param([Parameter(Mandatory=$true)][ValidateSet('Enable','Disable')][string]$Action)
$ErrorActionPreference='Stop'
$app=Join-Path $env:LOCALAPPDATA 'GESTLOK-WAI-V2-COMERCIAL'
$startup=Join-Path ([Environment]::GetFolderPath('Startup')) 'GESTLOK WAI V2 Comercial.lnk'
$node=Join-Path $app 'node.exe';$cli=Join-Path $app 'v2-commercial-cli.mjs';$args='"'+$cli+'" --ejecutar-pc'
$shell=New-Object -ComObject WScript.Shell
if(Test-Path -LiteralPath $startup){$item=Get-Item -LiteralPath $startup -Force;if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint)-ne 0){throw 'Atajo no autorizado'};$l=$shell.CreateShortcut($startup);if($l.TargetPath -ne $node -or $l.Arguments -ne $args){throw 'Atajo distinto al instalado'};if($Action -eq 'Disable'){Remove-Item -LiteralPath $startup};return}
if($Action -eq 'Enable'){if((-not (Test-Path -LiteralPath $node)) -or (-not (Test-Path -LiteralPath $cli))){throw 'Instalación incompleta'};$l=$shell.CreateShortcut($startup);$l.TargetPath=$node;$l.Arguments=$args;$l.WorkingDirectory=$app;$l.WindowStyle=7;$l.Save()}
