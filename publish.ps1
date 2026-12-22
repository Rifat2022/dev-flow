# Builds DevFlow for IIS: the API plus the Angular app (in wwwroot) in ONE folder.
#
#   .\publish.ps1                          -> publish\dev-flow, for https://<server>:<port>/dev-flow/
#   .\publish.ps1 -BasePath /               -> for an IIS site that serves DevFlow at its root
#
# Then copy the output folder to IIS (see DEPLOY.md). The output never contains
# appsettings.Development.json or appsettings.Production.json, so copying it over an
# existing install keeps the server's settings.

param(
    [string]$BasePath = '/dev-flow/',
    [string]$Output = 'publish\dev-flow'
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
if (-not $BasePath.StartsWith('/')) { $BasePath = "/$BasePath" }
if (-not $BasePath.EndsWith('/')) { $BasePath = "$BasePath/" }
$out = Join-Path $root $Output

Write-Host "1/3 Building the frontend (base path $BasePath)..." -ForegroundColor Cyan
Push-Location (Join-Path $root 'frontend')
try {
    if (-not (Test-Path 'node_modules')) { npm install; if ($LASTEXITCODE) { throw 'npm install failed' } }
    npx ng build --configuration production --base-href $BasePath
    if ($LASTEXITCODE) { throw 'Frontend build failed' }
} finally { Pop-Location }

Write-Host '2/3 Publishing the API...' -ForegroundColor Cyan
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
dotnet publish (Join-Path $root 'backend\src\DevManagement.API') -c Release -o $out --nologo
if ($LASTEXITCODE) { throw 'API publish failed' }

Write-Host '3/3 Putting the frontend into wwwroot...' -ForegroundColor Cyan
$wwwroot = Join-Path $out 'wwwroot'
New-Item -ItemType Directory -Force $wwwroot | Out-Null
Copy-Item (Join-Path $root 'frontend\dist\frontend\browser\*') $wwwroot -Recurse -Force

Write-Host "Done: $out" -ForegroundColor Green
