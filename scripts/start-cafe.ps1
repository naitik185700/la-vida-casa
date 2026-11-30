$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

Write-Host "Starting La Vida Casa PostgreSQL 16 (port 5433)..." -ForegroundColor Yellow
& "$PSScriptRoot\db-start.ps1"

Write-Host "Starting La Vida Casa API (http://localhost:4000/api/v1)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$RootDir'; npm.cmd run start:prod --workspace=apps/api"

Write-Host "Starting La Vida Casa Web POS (http://localhost:3000)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$RootDir'; npm.cmd run start --workspace=apps/web"

Write-Host "All La Vida Casa services launched! Open http://localhost:3000 in your browser." -ForegroundColor Green
