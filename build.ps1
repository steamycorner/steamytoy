# steamytoy release build – one command, short output.
#   .\build.ps1          build the exe into release\steamytoy-<version>-portable.exe
#   .\build.ps1 -Test    run the Rust tests first (stops if one fails)
#   .\build.ps1 -Installer  also make the Windows installer: release\steamytoy-<version>-setup.exe
#                          (the first time, Tauri downloads its NSIS installer tools)
# Every build first checks the licenses of all libraries (tools\notices.py) and rewrites
# THIRD-PARTY-NOTICES.txt – a library with a license we haven't allowed stops the build.
# Version comes from app\src-tauri\tauri.conf.json (bump it there and in Cargo.toml).
# Keeps the build cache small: old copies of steamytoy's own build are removed every time,
# and the whole cache is cleared once it grows past 15 GB.
param([switch]$Test, [switch]$Installer)
# native tools write progress to stderr: run them through cmd so PowerShell 5.1 doesn't treat that as an error
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
$tauri = Join-Path $root 'app\src-tauri'
$target = Join-Path $tauri 'target'

$ver = (Get-Content (Join-Path $tauri 'tauri.conf.json') -Raw | ConvertFrom-Json).version
$cargoVer = (Select-String -Path (Join-Path $tauri 'Cargo.toml') -Pattern '^version = "(.+)"' | Select-Object -First 1).Matches[0].Groups[1].Value
if ($ver -ne $cargoVer) { Write-Host "Version mismatch: tauri.conf.json $ver vs Cargo.toml $cargoVer"; exit 1 }

# our own check that the plan says the same as the to-do lists (only there on our own PCs, not in the public copy)
$plan = Join-Path $root 'desk\roadmap.mjs'
if (Test-Path $plan) {
    $said = cmd /c "node `"$plan`" check $ver 2>&1" | Out-String
    if ($LASTEXITCODE -ne 0) { Write-Host $said.Trim(); Write-Host 'Plan not up to date - no build'; exit 1 }
}

# a marker file while a build runs (other tools can show "Build running")
$busy = Join-Path $root 'build-busy.json'
@{ busy = $true; at = (Get-Date).ToString('o'); kind = $(if ($Test) { 'Tests + build' } else { 'Build' }) } | ConvertTo-Json -Compress | Set-Content $busy -Encoding ascii
trap { Remove-Item $busy -ErrorAction SilentlyContinue; break }

# Rust writes the source paths of every library into the exe (for its error messages) - those paths
# contain the Windows user name. Rewrite them to neutral ones, so no personal folder ends up in the exe.
# (Later rules win, so the general home folder comes first.)
$cargoHome = $(if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' })
$rustupHome = $(if ($env:RUSTUP_HOME) { $env:RUSTUP_HOME } else { Join-Path $env:USERPROFILE '.rustup' })
$env:RUSTFLAGS = "--remap-path-prefix=$($env:USERPROFILE)=/home --remap-path-prefix=$cargoHome=/cargo --remap-path-prefix=$rustupHome=/rustup --remap-path-prefix=$root=/steamytoy"

# 1. keep the cache small
if (Test-Path $target) {
    $gb = [math]::Round(((Get-ChildItem $target -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum) / 1GB, 1)
    Push-Location $tauri
    if ($gb -gt 15) { cmd /c 'cargo clean --quiet >nul 2>&1'; Write-Host "Cache was $gb GB - cleared" }
    else { cmd /c 'cargo clean -p steamytoy --quiet >nul 2>&1'; cmd /c 'cargo clean -p steamytoy --release --quiet >nul 2>&1' }
    Pop-Location
}

# 2. tests (optional)
if ($Test) {
    Push-Location $tauri
    $out = cmd /c 'cargo test --lib --quiet 2>&1' | Out-String
    Pop-Location
    $sum = ($out -split "`n" | Where-Object { $_ -match 'test result|panicked|^error' }) -join "`n"
    Write-Host $sum.Trim()
    if ($LASTEXITCODE -ne 0) { Write-Host 'Tests failed - no build'; Remove-Item $busy -ErrorAction SilentlyContinue; exit 1 }
}

# 2b. the window's scripts: a syntax error in one of them would stop the window from starting
$jsBad = @()
# (1.67.0: the scripts live in the tabs' folders)
foreach ($js in Get-ChildItem (Join-Path $root 'app\src') -Filter *.js -Recurse) {
    $chk = cmd /c "node --check `"$($js.FullName)`" 2>&1" | Out-String
    if ($LASTEXITCODE -ne 0) { $jsBad += "$($js.Name): $(($chk -split "`n" | Where-Object { $_ -match 'Error' } | Select-Object -First 1).Trim())" }
}
# (1.151.3) all scripts share one space: a function name used twice silently replaces the first one (exBtn closed the export popup for 20 versions)
$twice = Get-ChildItem (Join-Path $root 'app\src') -Filter *.js -Recurse | Select-String -Pattern '^(?:async )?function\*? ([\w$]+)' -CaseSensitive | ForEach-Object { $_.Matches[0].Groups[1].Value } | Group-Object -CaseSensitive | Where-Object Count -gt 1
foreach ($g in $twice) { $jsBad += "the function $($g.Name) exists $($g.Count) times" }
if ($jsBad) { $jsBad | ForEach-Object { Write-Host $_ }; Write-Host 'Window script broken - no build'; Remove-Item $busy -ErrorAction SilentlyContinue; exit 1 }

# 2c. (1.92.1) What's new: every line is one sentence in quotes. 1.90.0 to 1.92.0 had pairs there, and the window ran title and text together
$news = cmd /c "node -e `"const s=require('fs').readFileSync('app/src/whatsnew.js','utf8');const W=new Function(s+';return WHATS_NEW')();const b=W.filter(e=>e.items.some(t=>typeof t!=='string')).map(e=>e.v);if(W[0].v!=='$ver')b.push('the newest entry is '+W[0].v+', not $ver');if(b.length){console.log(b.join(', '));process.exit(1)}`" 2>&1" | Out-String
if ($LASTEXITCODE -ne 0) { Write-Host "What's new (whatsnew.js) is wrong: $($news.Trim()) - no build"; Remove-Item $busy -ErrorAction SilentlyContinue; exit 1 }

# 3. licenses: check every library and rewrite the notices (shipped inside the app)
Push-Location $root
$lic = cmd /c 'python -I tools\notices.py 2>&1' | Out-String
$licCode = $LASTEXITCODE
Pop-Location
Write-Host $lic.Trim()
if ($licCode -ne 0) { Write-Host 'License check failed - no build'; Remove-Item $busy -ErrorAction SilentlyContinue; exit 1 }

# 4. build
Push-Location (Join-Path $root 'app')
$cmd = $(if ($Installer) { 'npx tauri build --bundles nsis 2>&1' } else { 'npx tauri build --no-bundle 2>&1' })
$log = cmd /c $cmd | Out-String
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) {
    ($log -split "`n" | Where-Object { $_ -match '^error|^\s+-->|^warning: unused' } | Select-Object -First 30) | ForEach-Object { Write-Host $_ }
    Write-Host 'BUILD FAILED'; Remove-Item $busy -ErrorAction SilentlyContinue; exit 1
}

# 5. copy
$exe = Join-Path $root "release\steamytoy-$ver-portable.exe"
Copy-Item (Join-Path $target 'release\steamytoy.exe') $exe -Force
# steamygen Pro (0.30.0): the ONNX Runtime wants a newer DirectML.dll than Windows has – next to the exe (else the AI falls
# back to the processor). The AI models themselves are never copied or built in: Pro finds them in its models folders.
Get-ChildItem (Join-Path $target 'release') -Filter 'DirectML.dll' | Where-Object { $there = Get-Item (Join-Path $root "release\$($_.Name)") -ErrorAction SilentlyContinue; -not $there -or $there.Length -ne $_.Length -or $there.LastWriteTime -ne $_.LastWriteTime } | ForEach-Object { Copy-Item $_.FullName (Join-Path $root 'release') -Force }
if ($Installer) {
    $setup = Get-ChildItem (Join-Path $target 'release\bundle\nsis') -Filter "*$ver*setup.exe" | Select-Object -First 1
    if ($setup) { Copy-Item $setup.FullName (Join-Path $root "release\steamytoy-$ver-setup.exe") -Force; Write-Host "Installer: release\steamytoy-$ver-setup.exe" }
    else { Write-Host 'Installer was not found in target\release\bundle\nsis' }
}
$mb = [math]::Round((Get-Item $exe).Length / 1MB, 1)
$cache = [math]::Round(((Get-ChildItem $target -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum) / 1GB, 1)
Remove-Item $busy -ErrorAction SilentlyContinue
if (Test-Path $plan) { cmd /c "node `"$plan`" fill $ver 2>&1" | Out-Host }
Write-Host "OK  release\steamytoy-$ver-portable.exe  ($mb MB)  cache $cache GB"
