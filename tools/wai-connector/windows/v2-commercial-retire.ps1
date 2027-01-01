# Fixed commercial WAI v2 package. No arbitrary commands, no network, no process killing.
param(
 [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')][string]$Sucursal,
 [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')][string]$Equipo,
 [Parameter(Mandatory=$true)][ValidateRange(1,2147483647)][int]$ParentPid
)
$ErrorActionPreference='Stop'
$app = Join-Path $env:LOCALAPPDATA 'GESTLOK-WAI-V2-COMERCIAL'
$state = Join-Path $env:LOCALAPPDATA 'GESTLOK-WAI-V2-COMERCIAL-State'
$stateFile = Join-Path $state "wai-v2-$Sucursal-$Equipo.json"
$uninstaller = Join-Path $app 'unins000.exe'
$manifest = Join-Path $state 'uninstaller.sha256'
function AssertNotReparse([string]$Path) {
  if (Test-Path -LiteralPath $Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Ruta no autorizada' }
  }
}
foreach ($p in @($app,$state,$stateFile,$uninstaller,$manifest)) { AssertNotReparse $p }
$record = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
if ($record.version -ne 1 -or $record.sucursal -ne $Sucursal -or $record.equipo -ne $Equipo -or $record.estado -ne 'retiro_pendiente' -or
    $record.secuencia -lt 1 -or $record.orden -notmatch '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$') { throw 'Orden local no autorizada' }
$expected = (Get-Content -LiteralPath $manifest -Raw).Trim().ToLowerInvariant()
if ($expected -notmatch '^[a-f0-9]{64}$') { throw 'Huella local inválida' }
if ((Get-FileHash -LiteralPath $uninstaller -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw 'Desinstalador distinto al instalado' }
# The signed lifecycle controller has stopped the motor. Wait for only the
# exact motor PID first, then stop the installed assistant using its existing
# authenticated loopback helper. Waiting for every WAI Node process before
# stopping the idle assistant would deadlock remote uninstall.
$nodePath=Join-Path $app 'node.exe'
$cliPath=Join-Path $app 'v2-commercial-cli.mjs'
foreach ($p in @($nodePath,$cliPath)) { AssertNotReparse $p }
$until=(Get-Date).AddSeconds(60)
do {
  $parent=Get-CimInstance Win32_Process -Filter "ProcessId = $ParentPid"
  if (-not $parent) { break }
  if (-not $parent.ExecutablePath -or -not $parent.ExecutablePath.Equals($nodePath,[StringComparison]::OrdinalIgnoreCase)) {
    throw 'El PID no pertenece a este instalador'
  }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $until)
if ($parent) { throw 'Motor aún activo, no se desinstaló' }
# No process-kill and no arbitrary arguments. The assistant helper only
# accepts its private local token; absence of the helper is harmless.
& $nodePath $cliPath --detener-asistente-pc
if ($LASTEXITCODE -ne 0) { throw 'No se pudo detener el asistente local' }
# Independently prove the whole exact installation is stopped before Inno.
$until=(Get-Date).AddSeconds(15)
do {
  $active=@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith(($app+'\'),[StringComparison]::OrdinalIgnoreCase) })
  if ($active.Count -eq 0) { break }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $until)
if ($active.Count -ne 0) { throw 'Cierre aún pendiente, no se desinstaló' }
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'GESTLOK WAI V2 Comercial.lnk'
if(Test-Path -LiteralPath $startup){AssertNotReparse $startup; $shell=New-Object -ComObject WScript.Shell; $link=$shell.CreateShortcut($startup); if($link.TargetPath -ne (Join-Path $app 'node.exe') -or $link.Arguments -notlike '*v2-commercial-cli.mjs*--ejecutar-pc*'){throw 'Atajo ajeno; no se eliminó'};Remove-Item -LiteralPath $startup}
# Inno Setup's own uninstaller retains any external state/history. No wildcard deletion.
$proc=Start-Process -FilePath $uninstaller -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART' -PassThru -Wait
if ($proc.ExitCode -ne 0) { throw 'Desinstalación no confirmada' }
if ((Test-Path -LiteralPath (Join-Path $app 'node.exe')) -or (Test-Path -LiteralPath (Join-Path $app 'v2-commercial-cli.mjs'))) {
  throw 'Desinstalación no confirmada: siguen existiendo binarios'
}
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'GESTLOK WAI V2 Comercial.lnk'
if (Test-Path -LiteralPath $startup) { throw 'Arranque automático inesperado' }
$record.estado='retirado'
$tmp=Join-Path $state ('retirement-'+[Guid]::NewGuid().ToString()+'.tmp')
# Preserve the exact order and the state folder; the evidence is local, not a network ack.
[IO.File]::WriteAllText($tmp, ($record | ConvertTo-Json -Depth 4 -Compress), [Text.UTF8Encoding]::new($false))
Move-Item -LiteralPath $tmp -Destination $stateFile -Force
Write-Output 'WAI_V2_COMERCIAL_RETIRADO_VERIFICADO_LOCAL'
# Optional single final acknowledgement only if an actual isolated QA runtime wrote its
# exact private config. No retry, no production host, no credentials printed.
$configFile = Join-Path $state 'autorizacion.pc.private.json'
if (Test-Path -LiteralPath $configFile) {
  try {
    AssertNotReparse $configFile
    $cfg=Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
    $endpoint=[Uri]$cfg.base
    $d=@($cfg.device | Where-Object {$_.sucursal -eq $Sucursal -and $_.equipo -eq $Equipo})
    $ms=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if($cfg.version -eq 2 -and $cfg.authorized -eq $true -and $cfg.deadline -gt $ms -and $d.Count -eq 1 -and $d[0].token -match '^[a-f0-9]{64}$' -and
       $endpoint.Scheme -eq 'https' -and $endpoint.Host -eq 'vgsepaaewbctjsjcpeta.supabase.co' -and
       $endpoint.AbsolutePath -eq '/functions/v1/gestlok-wai-v2/' -and -not $endpoint.UserInfo -and -not $endpoint.Query -and -not $endpoint.Fragment -and $endpoint.IsDefaultPort) {
      $body=@{sucursal=$Sucursal;equipo=$Equipo;orden=$record.orden;secuencia=$record.secuencia;estado='retirado_confirmado'} | ConvertTo-Json -Compress
      Invoke-RestMethod -Method Post -Uri ([Uri]::new($endpoint,'retiro/confirmar')) -Headers @{Authorization=('Bearer '+$d[0].token);'x-wai-ticket'=$d[0].ticket} -ContentType 'application/json' -Body $body -TimeoutSec 5 -MaximumRedirection 0 | Out-Null
    }
  } catch { Write-Output 'Acuse remoto no confirmado; no se reintenta.' }
}
