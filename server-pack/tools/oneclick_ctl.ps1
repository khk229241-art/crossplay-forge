# oneclick_ctl.ps1 - 딸깍 1클릭 실행 도우미 (v12.5-oneclick-1)
# 0_여기만_누르세요_서버시작.bat / 0_여기만_누르세요_종료및백업.bat 에서 호출합니다.
#   -Action precheck   : Java·IP·포트·EULA·서버 파일 상태를 KEY=VALUE 줄로 출력 (bat 가 읽어 감)
#   -Action stop-backup: 대시보드(127.0.0.1:8787~8806)를 찾아 월드 백업 + 안전 종료
param(
    [ValidateSet("precheck", "stop-backup")]
    [string]$Action = "precheck"
)

$ErrorActionPreference = "Continue"
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}

$scriptDir = $PSScriptRoot
$baseDir = Split-Path -Parent $scriptDir
if (-not (Test-Path (Join-Path $baseDir "viewer.py"))) { $baseDir = $scriptDir }

function Write-Kv([string]$key, [string]$value) {
    if ($null -eq $value) { $value = "" }
    $clean = ($value -replace "[\r\n]+", " ").Trim()
    # bat 의 echo 줄을 깨뜨릴 수 있는 특수문자는 표시용 전각 문자로 바꿔 내보냅니다. (실제 경로는 그대로 유지)
    $clean = $clean -replace '&', '＆' -replace '\|', '｜' -replace '<', '＜' -replace '>', '＞'
    $clean = $clean -replace '\^', '＾' -replace '\(', '（' -replace '\)', '）' -replace '%', '％'
    Write-Output ($key + "=" + $clean)
}

function Get-JavaInfo {
    $cmd = Get-Command java -ErrorAction SilentlyContinue
    if (-not $cmd) {
        Write-Kv "JAVA_FOUND" "0"
        Write-Kv "JAVA_PATH" ""
        Write-Kv "JAVA_VER" ""
        Write-Kv "JAVA_MAJOR" "0"
        return
    }
    $exe = $cmd.Source
    $ver = ""
    try { $ver = ((& java -version 2>&1) | Out-String).Trim() } catch {}
    $first = ""
    if ($ver) { $first = ($ver -split "`r?`n")[0] }
    $major = 0
    if ($ver -match 'version\s+"1\.(\d+)') { $major = [int]$Matches[1] }
    elseif ($ver -match 'version\s+"?(\d+)') { $major = [int]$Matches[1] }
    Write-Kv "JAVA_FOUND" "1"
    Write-Kv "JAVA_PATH" $exe
    Write-Kv "JAVA_VER" $first
    Write-Kv "JAVA_MAJOR" ([string]$major)
}

function Get-LocalIPv4 {
    $ip = $null
    try {
        $cands = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
            Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' }
        $pref = $cands | Where-Object { $_.InterfaceAlias -match 'Wi-?Fi|WLAN|무선|이더넷|Ethernet' } | Select-Object -First 1
        if (-not $pref) { $pref = $cands | Select-Object -First 1 }
        if ($pref) { $ip = $pref.IPAddress }
    } catch {}
    if (-not $ip) {
        try {
            $ip = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
                Where-Object { $_.AddressFamily -eq 'InterNetwork' -and $_.IPAddressToString -notlike '127.*' } |
                Select-Object -First 1 -ExpandProperty IPAddressToString
        } catch {}
    }
    if (-not $ip) { $ip = "127.0.0.1" }
    return $ip
}

function Get-GamePort {
    $p = 25565
    try {
        $props = Join-Path $baseDir "server\server.properties"
        if (Test-Path $props) {
            $line = Select-String -Path $props -Pattern '^\s*server-port\s*=\s*(\d+)' | Select-Object -First 1
            if ($line) { $p = [int]$line.Matches[0].Groups[1].Value }
        }
    } catch {}
    return $p
}

function Get-BedrockPort {
    $p = 19132
    try {
        $gy = Join-Path $baseDir "server\plugins\Geyser-Spigot\config.yml"
        if (Test-Path $gy) {
            $lines = Get-Content $gy -ErrorAction Stop
            $inBedrock = $false
            $baseIndent = -1
            foreach ($l in $lines) {
                if ($l -match '^(\s*)bedrock\s*:\s*$') {
                    $inBedrock = $true
                    $baseIndent = $Matches[1].Length
                    continue
                }
                if ($inBedrock) {
                    if ($l -match '^(\s*)\S') {
                        if ($Matches[1].Length -le $baseIndent) { $inBedrock = $false; continue }
                    }
                    if ($l -match '^\s+port\s*:\s*(\d+)') {
                        $p = [int]$Matches[1]
                        $inBedrock = $false
                    }
                }
            }
        }
    } catch {}
    return $p
}

function Test-Eula {
    try {
        $f = Join-Path $baseDir "server\eula.txt"
        if (Test-Path $f) {
            $txt = Get-Content $f -Raw -ErrorAction Stop
            if ($null -ne $txt -and ($txt -match '(?im)^\s*eula\s*=\s*true\s*$')) { return 1 }
        }
    } catch {}
    return 0
}

function Test-Port([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne(120)) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        try { $client.Close() } catch {}
    }
}

function Find-Panel {
    foreach ($p in 8787..8806) {
        if (-not (Test-Port $p)) { continue }
        try {
            $r = Invoke-RestMethod -Uri ("http://127.0.0.1:{0}/api/status" -f $p) -TimeoutSec 2 -ErrorAction Stop
            if ($r -and $r.app -eq "papermc-panel") { return $p }
        } catch {}
    }
    return $null
}

function Get-SimpleSettings([int]$PanelPort) {
    try {
        return (Invoke-RestMethod -Uri ("http://127.0.0.1:{0}/api/simple-settings" -f $PanelPort) -TimeoutSec 2 -ErrorAction Stop)
    } catch {
        return $null
    }
}

function Invoke-PanelPost([int]$PanelPort, [string]$Path, [string]$JsonBody, [int]$TimeoutSec = 30) {
    $uri = "http://127.0.0.1:{0}{1}" -f $PanelPort, $Path
    return Invoke-RestMethod -Uri $uri -Method Post -ContentType "application/json" -Body $JsonBody -TimeoutSec $TimeoutSec
}

# ── precheck ────────────────────────────────────────────────────────────────
if ($Action -eq "precheck") {
    Get-JavaInfo
    Write-Kv "LOCAL_IP" (Get-LocalIPv4)
    Write-Kv "GAME_PORT" ([string](Get-GamePort))
    Write-Kv "BEDROCK_PORT" ([string](Get-BedrockPort))
    Write-Kv "EULA_ACCEPTED" ([string](Test-Eula))
    Write-Kv "JAR_FOUND" $(if (Test-Path (Join-Path $baseDir "server\server.jar")) { "1" } else { "0" })
    Write-Kv "GEYSER_FOUND" $(if (Test-Path (Join-Path $baseDir "server\plugins\Geyser-Spigot.jar")) { "1" } else { "0" })
    Write-Kv "FLOODGATE_FOUND" $(if (Test-Path (Join-Path $baseDir "server\plugins\Floodgate-Spigot.jar")) { "1" } else { "0" })
    exit 0
}

# ── stop-backup ─────────────────────────────────────────────────────────────
if ($Action -eq "stop-backup") {
    Write-Host ""
    $port = Find-Panel
    if (-not $port) {
        Write-Host "[안내] 실행 중인 대시보드(127.0.0.1:8787)를 찾지 못했습니다."
        Write-Host "       대시보드 없이 서버 콘솔 창(서버실행.bat)만 켜 두셨다면,"
        Write-Host "       그 검은 콘솔 창에 stop 이라고 입력하고 Enter 를 누르면 안전하게 종료됩니다."
        Write-Host "       (검은 창의 X 로 끄면 월드가 저장되지 않을 수 있습니다.)"
        Read-Host "닫으려면 Enter 를 누르세요"
        exit 2
    }

    Write-Host ("[확인] 대시보드를 찾았습니다: http://127.0.0.1:{0}" -f $port)
    $st = $null
    try { $st = Invoke-RestMethod -Uri ("http://127.0.0.1:{0}/api/status" -f $port) -TimeoutSec 3 } catch {}
    $running = ($st -and $st.running)

    if ($running) {
        $ans = Read-Host "서버를 안전하게 종료하고 월드를 백업할까요? (y 입력 = 예 / 그냥 Enter = 취소)"
        if ($ans -notmatch '^[Yy]') {
            Write-Host "[취소] 아무것도 하지 않았습니다."
            Read-Host "닫으려면 Enter 를 누르세요"
            exit 0
        }
        Write-Host ""
        Write-Host "[1/2] 월드 백업 중... 잠시만 기다려 주세요. (월드 크기에 따라 수십 초 걸릴 수 있습니다)"
        try {
            $b = Invoke-PanelPost $port "/api/backup" "{}" 600
            if ($b -and $b.ok) { Write-Host ("[완료] " + $b.message) }
            else { Write-Host ("[주의] 백업 실패: " + $b.message) }
        } catch {
            Write-Host ("[주의] 백업 요청 오류: " + $_.Exception.Message)
        }

        Write-Host ""
        Write-Host "[2/2] 서버를 안전하게 종료하는 중... (월드 저장 후 종료, 최대 30초)"
        try {
            $r = Invoke-PanelPost $port "/api/stop" "{}" 15
            if ($r -and (-not $r.ok)) { Write-Host ("[주의] " + $r.message) }
        } catch {
            Write-Host ("[주의] 종료 요청 오류: " + $_.Exception.Message)
        }
        $stopped = $false
        for ($i = 0; $i -lt 60; $i++) {
            Start-Sleep -Milliseconds 500
            try {
                $s2 = Invoke-RestMethod -Uri ("http://127.0.0.1:{0}/api/status" -f $port) -TimeoutSec 3
                if ($s2 -and (-not $s2.running)) { $stopped = $true; break }
            } catch {}
        }
        Write-Host ""
        if ($stopped) {
            Write-Host "[완료] 서버가 안전하게 종료되었고 월드가 저장되었습니다."
            Write-Host "       대시보드 창은 그대로 열어 두셔도 됩니다. 다시 켜려면 0_여기만_누르세요_서버시작.bat 을 누르세요."
        } else {
            Write-Host "[주의] 30초 안에 종료 확인이 되지 않았습니다."
            Write-Host "       대시보드 화면의 [안전하게 끄기] 버튼이나 상태를 확인해 주세요."
        }
    } else {
        Write-Host "[안내] 서버가 이미 꺼져 있습니다. 월드 백업만 만들 수 있습니다."
        $ans = Read-Host "월드 백업을 만들까요? (y 입력 = 예 / 그냥 Enter = 닫기)"
        if ($ans -match '^[Yy]') {
            Write-Host "[1/1] 월드 백업 중... 잠시만 기다려 주세요."
            try {
                $b = Invoke-PanelPost $port "/api/backup" "{}" 600
                if ($b -and $b.ok) { Write-Host ("[완료] " + $b.message) }
                else { Write-Host ("[주의] " + $b.message) }
            } catch {
                Write-Host ("[주의] 백업 요청 오류: " + $_.Exception.Message)
            }
        }
    }
    Read-Host "닫으려면 Enter 를 누르세요"
    exit 0
}
