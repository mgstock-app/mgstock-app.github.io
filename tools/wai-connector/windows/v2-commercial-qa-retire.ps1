# QA ONLY: fixed WAI v2 preparation package. No arbitrary commands, no network, no process killing.
param(
 [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')][string]$Sucursal,
 [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')][string]$Equipo,
 [Parameter(Mandatory=$true)][ValidateRange(1,2147483647)][int]$ParentPid
)
$ErrorActionPreference='Stop'
$app = Join-Path $env:LOCALAPPDATA 'GESTLOK-WAI-V2-QA'
$state = Join-Path $env:LOCALAPPDATA 'GESTLOK-WAI-V2-QA-State'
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
# The motor has already been stopped by its signed lifecycle controller.
# Never kill a process; wait only for the exact installed executable to finish.
$parent = Get-CimInstance Win32_Process -Filter "ProcessId = $ParentPid"
if ($parent -and $parent.ExecutablePath -and -not $parent.ExecutablePath.Equals((Join-Path $app 'node.exe'),[StringComparison]::OrdinalIgnoreCase)) {
  throw 'El PID no pertenece a este instalador'
}
$until=(Get-Date).AddSeconds(60)
do {
  $active=@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith(($app+'\'),[StringComparison]::OrdinalIgnoreCase) })
  if ($active.Count -eq 0) { break }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $until)
if ($active.Count -ne 0) { throw 'Cierre aún pendiente, no se desinstaló' }
# Inno Setup's own uninstaller retains any external state/history. No wildcard deletion.
$proc=Start-Process -FilePath $uninstaller -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART' -PassThru -Wait
if ($proc.ExitCode -ne 0) { throw 'Desinstalación no confirmada' }
if ((Test-Path -LiteralPath (Join-Path $app 'node.exe')) -or (Test-Path -LiteralPath (Join-Path $app 'v2-central-ready.mjs'))) {
  throw 'Desinstalación no confirmada: siguen existiendo binarios'
}
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'GESTLOK WAI V2 QA.lnk'
if (Test-Path -LiteralPath $startup) { throw 'Arranque automático inesperado' }
$record.estado='retirado'
$tmp=Join-Path $state ('retirement-'+[Guid]::NewGuid().ToString()+'.tmp')
# Preserve the exact order and the state folder; the evidence is local, not a network ack.
[IO.File]::WriteAllText($tmp, ($record | ConvertTo-Json -Depth 4 -Compress), [Text.UTF8Encoding]::new($false))
Move-Item -LiteralPath $tmp -Destination $stateFile -Force
Write-Output 'WAI_V2_QA_RETIRADO_VERIFICADO_LOCAL'
# Optional single final acknowledgement only if an actual isolated QA runtime wrote its
# exact private config. No retry, no production host, no credentials printed.
$configFile = Join-Path $state 'config.qa.private.json'
if (Test-Path -LiteralPath $configFile) {
  try {
    AssertNotReparse $configFile
    $cfg=Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
    $endpoint=[Uri]$cfg.base
    $d=@($cfg.devices | Where-Object {$_.sucursal -eq $Sucursal -and $_.equipo -eq $Equipo})
    $ms=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if($cfg.version -eq 1 -and $cfg.qaOnly -eq $true -and $cfg.deadline -gt $ms -and $d.Count -eq 1 -and $d[0].token -match '^[a-f0-9]{64}$' -and
       $endpoint.Scheme -eq 'https' -and $endpoint.Host -match '^[a-z0-9]+\.supabase\.co$' -and $endpoint.Host -ne 'vgsepaaewbctjsjcpeta.supabase.co' -and
       $endpoint.AbsolutePath -eq '/functions/v1/gestlok-wai-v2-qa/' -and -not $endpoint.UserInfo -and -not $endpoint.Query -and -not $endpoint.Fragment -and $endpoint.IsDefaultPort) {
      $body=@{sucursal=$Sucursal;equipo=$Equipo;orden=$record.orden;secuencia=$record.secuencia;estado='retirado_confirmado'} | ConvertTo-Json -Compress
      Invoke-RestMethod -Method Post -Uri ([Uri]::new($endpoint,'retiro/confirmar')) -Headers @{Authorization=('Bearer '+$d[0].token)} -ContentType 'application/json' -Body $body -TimeoutSec 5 -MaximumRedirection 0 | Out-Null
    }
  } catch { Write-Output 'Acuse remoto no confirmado; no se reintenta.' }
}
