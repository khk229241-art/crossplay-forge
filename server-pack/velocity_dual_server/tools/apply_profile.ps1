param(
  [string]$Root = ".",
  [string]$Requested = "auto",
  [int]$TestTotalMb = 0,
  [int]$TestAvailMb = 0,
  [int]$TestCpu = 0
)
# Zero-config hardware detection + profile selection for Velocity dual-server kit.
# Generates forwarding.secret randomly on first run (never hardcoded) and syncs templates.
$ErrorActionPreference = "Stop"
$rootPath = (Resolve-Path $Root).Path

# ---- hardware detection ----
$cpuCores = if ($TestCpu -gt 0) { $TestCpu } else { [Environment]::ProcessorCount }
$totalMb = $TestTotalMb
$availMb = $TestAvailMb
if ($totalMb -le 0) {
  try {
    $osInfo = Get-CimInstance Win32_OperatingSystem
    $totalMb = [int]([double]$osInfo.TotalVisibleMemorySize / 1024)
    $availMb = [int]([double]$osInfo.FreePhysicalMemory / 1024)
  } catch {
    try {
      $osInfo = Get-WmiObject Win32_OperatingSystem
      $totalMb = [int]([double]$osInfo.TotalVisibleMemorySize / 1024)
      $availMb = [int]([double]$osInfo.FreePhysicalMemory / 1024)
    } catch {
      $totalMb = 0
      $availMb = 0
    }
  }
}
if ($availMb -lt 0) { $availMb = 0 }

$profiles = @{
  low = @{ label = "저사양 라이트"; label_en = "Low auto-light"; rv = "256M"; rn = "3G"; rp = "1.5G"; velocity_mb = 256; neoforge_mb = 3072; paper_mb = 1536; total = "4.75G"; view = 6; sim = 4; maxp = 5 }
  balanced_gaming = @{ label = "16GB 게이밍+서버"; label_en = "16GB Gaming + Server"; rv = "512M"; rn = "4G"; rp = "2G"; velocity_mb = 512; neoforge_mb = 4096; paper_mb = 2048; total = "6.5G"; view = 8; sim = 6; maxp = 10 }
  dedicated_16g = @{ label = "16GB 전용"; label_en = "16GB Dedicated"; rv = "1G"; rn = "6G"; rp = "3G"; velocity_mb = 1024; neoforge_mb = 6144; paper_mb = 3072; total = "10G"; view = 10; sim = 6; maxp = 15 }
  high = @{ label = "고사양 24GB+"; label_en = "High 24GB+"; rv = "1G"; rn = "10G"; rp = "4G"; velocity_mb = 1024; neoforge_mb = 10240; paper_mb = 4096; total = "15G"; view = 12; sim = 8; maxp = 20 }
  max_mods_8g = @{ label = "16GB 전용 + 8G NeoForge"; label_en = "16GB Dedicated + 8G NeoForge"; rv = "1G"; rn = "8G"; rp = "3G"; velocity_mb = 1024; neoforge_mb = 8192; paper_mb = 3072; total = "12G"; view = 10; sim = 6; maxp = 15 }
}

$req = "$Requested".Trim().ToLower()
$auto = 0
$key = ""
if ($req -eq "" -or $req -eq "auto" -or $req -eq "none" -or $req -eq "0") {
  $auto = 1
  if ($totalMb -le 8192 -or $availMb -lt 4096) { $key = "low" }
  elseif ($totalMb -ge 24576) { $key = "high" }
  elseif ($totalMb -lt 12288) { $key = "low" }
  elseif (($availMb * 100) -lt ($totalMb * 55)) { $key = "balanced_gaming" }
  else { $key = "dedicated_16g" }
} elseif ($req -eq "1" -or $req -eq "dedicated_16g") { $key = "dedicated_16g" }
elseif ($req -eq "2" -or $req -eq "balanced_gaming") { $key = "balanced_gaming" }
elseif ($req -eq "3" -or $req -eq "max_mods_8g" -or $req -eq "--max-mods") { $key = "max_mods_8g" }
elseif ($req -eq "low") { $key = "low" }
elseif ($req -eq "high") { $key = "high" }
else {
  Write-Host "[ERROR] Unknown profile: $Requested - use auto, low, balanced_gaming, dedicated_16g, high, 1, 2, 3, --max-mods"
  exit 2
}

$pf = $profiles[$key]
if (($totalMb % 1024) -eq 0) { $totalTxt = "" + [int]($totalMb / 1024) + "GB" } else { $totalTxt = "{0:F1}GB" -f ($totalMb / 1024.0) }
$availTxt = "{0:F1}GB" -f ($availMb / 1024.0)
$modeTxt = if ($auto -eq 1) { "자동" } else { "수동" }
$banner = "감지: RAM $totalTxt (가용 $availTxt) · CPU ${cpuCores}코어 → $modeTxt '$($pf.label)' 적용"

# ---- forwarding.secret: random on first run, never hardcoded ----
$secretPath = Join-Path $rootPath "forwarding.secret"
$need = $true
if (Test-Path $secretPath) {
  $cur = (Get-Content -Path $secretPath -Raw).Trim()
  if ($cur.Length -ge 16 -and $cur -notlike "REPLACE_*" -and $cur -notlike "PLACEHOLDER*" -and $cur -notlike "__*__") { $need = $false }
}
if ($need) {
  $alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
  $bytes = New-Object byte[] 40
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $chars = -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
  $secret = $chars.Substring(0, 32)
  Set-Content -Path $secretPath -Value $secret -NoNewline -Encoding ascii
  Write-Host "[OK] forwarding.secret generated randomly - value not printed"
}
$secret = (Get-Content -Path $secretPath -Raw).Trim()
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Update-FromTemplate([string]$templateRel, [string]$outRel) {
  $t = Join-Path $rootPath $templateRel
  $o = Join-Path $rootPath $outRel
  if (Test-Path $t) {
    $dir = Split-Path -Parent $o
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $text = [System.IO.File]::ReadAllText($t)
    $text = $text.Replace("__VELOCITY_FORWARDING_SECRET__", $secret)
    [System.IO.File]::WriteAllText($o, $text, $utf8NoBom)
  }
}
Update-FromTemplate "lobby_backend\config\paper-global.yml.template" "lobby_backend\config\paper-global.yml"
Update-FromTemplate "mods_backend\config\neovelocity-common.toml.template" "mods_backend\config\neovelocity-common.toml"
Update-FromTemplate "mods_backend\config\neoforwarding-server.toml.template" "mods_backend\config\neoforwarding-server.toml"

# ---- apply profile: logs + server.properties + user_jvm_args ----
$logDir = Join-Path $rootPath "logs"
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }

$bannerLines = @($banner)
if ($key -eq "low") {
  $bannerLines += "경고: RAM $totalTxt (가용 $availTxt) — 듀얼 서버에는 빠듯합니다. Velocity+NeoForge+Paper 3개를 동시에 띄우지 말고 단일 서버(Paper 또는 NeoForge 하나)로 줄이는 폴백을 권장합니다."
}
[System.IO.File]::WriteAllText((Join-Path $logDir "profile_banner.txt"), ($bannerLines -join "`n") + "`n", $utf8NoBom)

$shLines = @("#!/usr/bin/env bash", "# auto-generated by tools/apply_profile.ps1")
$batLines = @("@echo off", "chcp 65001 >nul", "setlocal EnableExtensions", "rem auto-generated by tools/apply_profile.ps1")
$envLines = @()
$envPairs = [ordered]@{
  PROFILE_ID = $key
  PROFILE_LABEL_EN = $pf.label_en
  RAM_VELOCITY = $pf.rv
  RAM_NEOFORGE = $pf.rn
  RAM_PAPER = $pf.rp
  RAM_TOTAL = $pf.total
  VELOCITY_MB = "" + $pf.velocity_mb
  NEOFORGE_MB = "" + $pf.neoforge_mb
  PAPER_MB = "" + $pf.paper_mb
  VIEW_DISTANCE = "" + $pf.view
  SIM_DISTANCE = "" + $pf.sim
  MAX_PLAYERS = "" + $pf.maxp
}
foreach ($k in $envPairs.Keys) {
  $shLines += "export $k=`"$($envPairs[$k])`""
  $batLines += "set `"$k=$($envPairs[$k])`""
  $envLines += "$k=$($envPairs[$k])"
}
$batLines += "endlocal"
[System.IO.File]::WriteAllText((Join-Path $logDir "profile.sh"), ($shLines -join "`n") + "`n", $utf8NoBom)
[System.IO.File]::WriteAllText((Join-Path $logDir "profile.env"), ($envLines -join "`r`n") + "`r`n", [System.Text.Encoding]::ASCII)
[System.IO.File]::WriteAllText((Join-Path $logDir "profile.bat"), ($batLines -join "`r`n") + "`r`n", [System.Text.Encoding]::ASCII)

function Set-Prop([string]$file, [string]$keyName, [string]$val) {
  if (-not (Test-Path $file)) { return }
  $lines = [System.IO.File]::ReadAllLines($file)
  $out = New-Object System.Collections.Generic.List[string]
  $seen = $false
  foreach ($ln in $lines) {
    if ($ln.StartsWith("$keyName=")) { $out.Add("$keyName=$val"); $seen = $true } else { $out.Add($ln) }
  }
  if (-not $seen) { $out.Add("$keyName=$val") }
  [System.IO.File]::WriteAllLines($file, $out, $utf8NoBom)
}
foreach ($rel in @("lobby_backend\server.properties", "mods_backend\server.properties")) {
  $sp = Join-Path $rootPath $rel
  Set-Prop $sp "view-distance" ("" + $pf.view)
  Set-Prop $sp "simulation-distance" ("" + $pf.sim)
  Set-Prop $sp "max-players" ("" + $pf.maxp)
}

$jvmPath = Join-Path $rootPath "mods_backend\user_jvm_args.txt"
[System.IO.File]::WriteAllText($jvmPath, ("# Velocity dual-server NeoForge heap - generated by tools/apply_profile.ps1`n-Xms512M`n-Xmx$($pf.neoforge_mb)M`n"), $utf8NoBom)

$lastLines = @(
  "profile_id=$key",
  "profile_label=$($pf.label)",
  "auto=$auto",
  "velocity=$($pf.rv)",
  "neoforge=$($pf.rn)",
  "paper=$($pf.rp)",
  "view_distance=$($pf.view)",
  "simulation_distance=$($pf.sim)",
  "max_players=$($pf.maxp)",
  "hardware_total_mb=$totalMb",
  "hardware_available_mb=$availMb",
  "hardware_cpu_cores=$cpuCores"
)
[System.IO.File]::WriteAllText((Join-Path $logDir "profile_last.txt"), ($lastLines -join "`n") + "`n", $utf8NoBom)

Write-Host "[OK] $banner"
if ($key -eq "low") {
  Write-Host "경고: RAM $totalTxt (가용 $availTxt) — 듀얼 서버에는 빠듯합니다. 단일 서버(Paper 또는 NeoForge 하나) 폴백을 권장합니다."
}
