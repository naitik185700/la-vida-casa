$ErrorActionPreference = "Stop"
$PgBin = "C:\Program Files\PostgreSQL\16\bin"
$DataDir = Join-Path $PSScriptRoot "..\.pgdata" | Resolve-Path

& "$PgBin\pg_ctl.exe" -D $DataDir stop -m fast
Write-Host "PostgreSQL stopped."
