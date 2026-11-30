# Word Atlas dev server launcher (called by Task Scheduler at logon).
# Every invocation is recorded in logs\autostart.log so silent failures are visible.
$root = Split-Path -Parent $PSScriptRoot
$port = 5188
$logDir = Join-Path $root "logs"
$outLog = Join-Path $logDir "dev.log"
$errLog = Join-Path $logDir "dev.err.log"
$beatLog = Join-Path $logDir "autostart.log"

function Beat($msg) {
  $line = "[$(Get-Date -Format s)] [$env:USERNAME] $msg"
  try { New-Item -ItemType Directory -Force -Path $logDir | Out-Null } catch {}
  try { $line | Out-File -Append -Encoding utf8 $beatLog } catch {}
}

try {
  Beat "invoked"

  $listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if ($listening) {
    Beat "port $port already listening, skip"
    exit 0
  }

  $candidates = @(
    "F:\agent-build\tools\node-v22.23.5-win-x64\node.exe",
    "C:\Program Files\nodejs\node.exe"
  )
  $node = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  if (-not $node) {
    $found = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($found) { $node = $found.Source }
  }

  $vite = Join-Path $root "node_modules\vite\bin\vite.js"
  if (-not $node -or -not (Test-Path $node)) {
    Beat "ERROR: node.exe not found"
    exit 1
  }
  if (-not (Test-Path $vite)) {
    Beat "ERROR: vite not found at $vite"
    exit 1
  }

  Set-Location $root
  Start-Process -FilePath $node `
    -ArgumentList @($vite, "--host", "127.0.0.1", "--port", "$port", "--strictPort") `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog
  Beat "started vite on $port with $node"
} catch {
  Beat "ERROR: $($_.Exception.Message)"
  exit 1
}
