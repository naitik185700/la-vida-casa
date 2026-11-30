$ErrorActionPreference = "Stop"
$PgBin = "C:\Program Files\PostgreSQL\16\bin"
$BackupDir = Join-Path $PSScriptRoot "..\backups"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$OutputFile = Join-Path $BackupDir "lavidacasa_backup_$Timestamp.sql"

$env:PGPASSWORD = if ($env:PGPASSWORD) { $env:PGPASSWORD } else { "lavidacasa_dev_2026" }
& "$PgBin\pg_dump.exe" -h 127.0.0.1 -p 5433 -U lavidacasa -d lavidacasa -F p -f $OutputFile
Write-Host "Database backup created at: $OutputFile"
