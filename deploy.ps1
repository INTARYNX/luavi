# Publishes dist/ to the web server. Nothing is sent unless every test passes.
# Target in deploy.config.ps1 (not committed):  $SshTarget = 'user@host'; $RemoteDir = '/opt/www/luavi'
param([switch]$DryRun)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path .\deploy.config.ps1)) { throw 'deploy.config.ps1 is missing ($SshTarget and $RemoteDir).' }
. .\deploy.config.ps1
if (-not $SshTarget -or $RemoteDir -notmatch '^/opt/www/[A-Za-z0-9._-]+$') { throw 'SshTarget is empty or RemoteDir is outside /opt/www/<name>.' }

function Invoke-Step([scriptblock]$Step) { & $Step; if ($LASTEXITCODE -ne 0) { throw "Failed: $Step" } }
Invoke-Step { npm ci }
Invoke-Step { npm test }
Invoke-Step { npm run test:e2e }
Invoke-Step { npm run build }
if ($DryRun) { Write-Host 'dist/ built, nothing sent.'; return }

# Upload beside the live folder, then swap; the previous release is kept.
Invoke-Step { ssh $SshTarget "rm -rf $RemoteDir.new && mkdir -p $RemoteDir.new" }
Invoke-Step { scp -rq dist/. "${SshTarget}:$RemoteDir.new/" }
Invoke-Step { ssh $SshTarget "rm -rf $RemoteDir.old && if [ -d $RemoteDir ]; then mv $RemoteDir $RemoteDir.old; fi && mv $RemoteDir.new $RemoteDir && restorecon -R $RemoteDir 2>/dev/null || true" }
Write-Host "Published. To roll back: $RemoteDir.old"
