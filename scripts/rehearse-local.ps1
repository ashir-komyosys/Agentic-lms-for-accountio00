# PowerShell 7. Use a new process so the caller never inherits local service keys.
param([ValidateSet('Build','Start','Check','Present')][string]$Action = 'Check', [switch]$Stabilization, [switch]$V3)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $root
$stack = '.data/presentation-rehearsal'
$folder = if ($V3) { 'local-v3-release' } elseif ($Stabilization) { 'local-stabilization-release' } else { 'local-presentation-app' }
$app = Join-Path $root ".data/$folder"
if ((Test-Path "$stack/supabase/.temp/project-ref") -or
    !(Select-String -LiteralPath "$stack/supabase/config.toml" -Pattern '^project_id = "accountio-rehearsal"$' -Quiet) -or
    !(docker ps --filter 'name=^/supabase_kong_accountio-rehearsal$' --format '{{.Ports}}' | Select-String ':54321->')) {
  throw 'Start the isolated accountio-rehearsal stack with port 54321 first.'
}
$st = npx.cmd --offline supabase status --workdir $stack -o json 2>$null | ConvertFrom-Json
if ($LASTEXITCODE -or $st.API_URL -ne 'http://127.0.0.1:54321' -or !$st.SECRET_KEY -or !$st.PUBLISHABLE_KEY) { throw 'Local Supabase required' }
$env:NEXT_PUBLIC_SUPABASE_URL=$st.API_URL
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$st.PUBLISHABLE_KEY
$env:SUPABASE_SECRET_KEY=$st.SECRET_KEY
$env:ACCOUNTIO_BACKEND_MODE='supabase'
$env:ENABLE_MOCK_DATA='false'
$env:ENABLE_DEMO_ACCOUNTS='false'
$env:QR_SIGNING_SECRET=[Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:NEXT_PUBLIC_APP_URL='http://127.0.0.1:3187'
$env:VERCEL='1'
$env:NEXT_TELEMETRY_DISABLED='1'
$env:ACCOUNTIO_REHEARSAL='accountio-rehearsal'
$next = Join-Path $root 'node_modules/.bin/next.cmd'
if ($Action -eq 'Build') {
  if (Test-Path $app) { throw 'Local copy already exists. Use Start or preserve and rename it before rebuilding.' }
  $null = New-Item -ItemType Directory -Path $app
  foreach ($item in 'src','public','package.json','next.config.ts','tsconfig.json','postcss.config.mjs','.eslintrc.json') {
    Copy-Item -LiteralPath (Join-Path $root $item) -Destination $app -Recurse
  }
  Set-Location -LiteralPath $app
  & $next build
} elseif ($Action -eq 'Start') {
  Set-Location -LiteralPath $app
  & $next start --hostname 127.0.0.1 --port 3187
} else {
  if ($Stabilization -or $V3) { $env:ACCOUNTIO_CHECK_STABILIZATION='1' }
  if ($V3) { $env:ACCOUNTIO_CHECK_V3='1' }
  if ($Action -eq 'Present') { $env:ACCOUNTIO_OPEN_REHEARSAL='1' }
  node scripts/rehearse-local.cjs
}
exit $LASTEXITCODE
