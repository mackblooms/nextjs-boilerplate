function Get-ManagedLocalhostProcess([string]$RepoRoot) {
  $statePath = Join-Path $RepoRoot ".localhost\server.json"
  if (-not (Test-Path -LiteralPath $statePath)) { return $null }
  try {
    $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    $managed = Get-Process -Id $state.pid -ErrorAction Stop
    if ($managed.StartTime.ToUniversalTime().Ticks -ne $state.startedAtUtcTicks) { return $null }
    $details = Get-CimInstance Win32_Process -Filter "ProcessId = $($managed.Id)"
    $expectedCli = '"' + (Join-Path $RepoRoot "node_modules\next\dist\bin\next") + '"'
    if (-not $details.CommandLine.Contains($expectedCli)) { return $null }
    return $managed
  } catch {
    return $null
  }
}

function Stop-LocalhostProcessTree([System.Diagnostics.Process]$Process) {
  if ($Process.HasExited) { return }
  # A scheduled task has no usable console, including after Windows resumes.
  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = Join-Path $env:SystemRoot "System32\taskkill.exe"
  $startInfo.Arguments = "/PID $($Process.Id) /T /F"
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  $terminator = [System.Diagnostics.Process]::Start($startInfo)
  try {
    $output = $terminator.StandardOutput.ReadToEnd()
    $errorOutput = $terminator.StandardError.ReadToEnd()
    $terminator.WaitForExit()
    if (-not $Process.WaitForExit(10000)) {
      throw "Could not stop Next PID $($Process.Id): $output $errorOutput"
    }
  } finally {
    $terminator.Dispose()
  }
}

function Stop-ManagedLocalhostProcess([string]$RepoRoot) {
  $managed = Get-ManagedLocalhostProcess $RepoRoot
  if ($null -ne $managed) { Stop-LocalhostProcessTree $managed }
}

function Get-LocalhostPageStatus {
  param(
    [ValidateSet('/cbb/player-projections', '/api/admin/cbb-player-projections', '/api/admin/cbb-player-projection-research')]
    [string]$Path = '/cbb/player-projections'
  )
  $request = [System.Net.WebRequest]::CreateHttp("http://127.0.0.1:3000$Path")
  $request.Proxy = $null
  $request.Timeout = 20000
  $request.ReadWriteTimeout = 20000
  $response = $null
  try {
    $response = $request.GetResponse()
    return [int]$response.StatusCode
  } catch [System.Net.WebException] {
    if ($null -eq $_.Exception.Response) { throw }
    $response = $_.Exception.Response
    return [int]$response.StatusCode
  } finally {
    if ($null -ne $response) { $response.Close() }
  }
}

function Reset-LocalhostDevCache([string]$RepoRoot) {
  $root = [System.IO.Path]::GetFullPath($RepoRoot).TrimEnd('\')
  $cache = [System.IO.Path]::GetFullPath((Join-Path $root ".next\dev"))
  $backup = [System.IO.Path]::GetFullPath((Join-Path $root ".localhost\next-dev-recovery"))
  if (-not $cache.StartsWith($root + '\') -or -not $backup.StartsWith($root + '\')) {
    throw "Cache recovery paths must stay inside the workspace."
  }
  # Keep one backup and never discard files automatically during recovery.
  if (-not (Test-Path -LiteralPath $cache) -or (Test-Path -LiteralPath $backup)) { return $false }
  Move-Item -LiteralPath $cache -Destination $backup
  return $true
}
