$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$env:PYTHONPATH = Join-Path $Root "backend"
if (-not $env:DATABASE_URL) {
    $env:DATABASE_URL = "postgresql+psycopg2://healthsync:healthsync@localhost:5432/healthsync"
}
Write-Host "Starting HealthSync Clinical Decision Support on http://localhost:8000 ..."
Start-Process "http://localhost:8000"
& (Join-Path $Root "venv\Scripts\uvicorn.exe") app.main:app --host 0.0.0.0 --port 8000
