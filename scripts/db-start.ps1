$ErrorActionPreference = "Stop"
$PgBin = "C:\Program Files\PostgreSQL\16\bin"
$DataDir = Join-Path $PSScriptRoot "..\.pgdata" | Resolve-Path
$LogFile = Join-Path $DataDir "logfile"

& "$PgBin\pg_ctl.exe" -D $DataDir -l $LogFile start
Write-Host "PostgreSQL started on 127.0.0.1:5433 (database: lavidacasa)"
