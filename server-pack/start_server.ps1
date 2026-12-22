# start_server.ps1 - 올인원 자동 세팅 & PC 사양 유기적 최적화 실행 스크립트 (v12.3: Fill v3 다운로드·G1 플래그 위치 수정·Java 버전 확인)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

# PowerShell 5.1에서 PaperMC API TLS 1.2 연결 오류 방지
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
} catch {}

# 스크립트 위치로 작업 디렉터리 고정 (바로가기/다른 경로 실행 시 경로 깨짐 방지)
$baseDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
Set-Location -Path $baseDir

# 크로스플레이 패키지(server/ 폴더)가 있으면 server 폴더를 사용하여 구조 통일
$serverDir = if (Test-Path (Join-Path $baseDir "server")) { Join-Path $baseDir "server" } else { $baseDir }
$backupDir = Join-Path $baseDir "backups"
if (-Not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir | Out-Null }

# 설정값 (필요시 변경)
$jarFile       = "server.jar"
$autoRestart   = $true     # 비정상 종료(크래시) 시 자동 재시작 여부 ($true / $false)
$maxCrashCount = 3         # 짧은 시간 내 연속 크래시 허용 횟수 (무한 루프 방지)
$autoBackup    = $true     # 서버 종료 후 world 자동 zip 백업 ($true / $false)
$maxBackups    = 5         # 최대 백업 파일 보관 개수 (디스크 용량 보호)
$mcVersion     = "1.21.1"  # server.jar가 없을 때 자동으로 받을 PaperMC 기본 버전

Set-Location -Path $serverDir

function Test-Java {
    $cmd = Get-Command java -ErrorAction SilentlyContinue
    if (-Not $cmd) { return $null }
    try {
        return ((& java -version 2>&1) | Out-String)
    } catch {
        return $null
    }
}

# 1. Java 확인 및 winget 자동 설치 안내
$javaInfo = Test-Java
if (-Not $javaInfo) {
    Write-Host "[오류] Java가 설치되어 있지 않거나 환경 변수(PATH)에 없습니다." -ForegroundColor Red
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        $ans = Read-Host "winget으로 Java 21(Eclipse Temurin)을 자동 설치할까요? (Y/N)"
        if ($ans -match "^[Yy]") {
            winget install -e --id EclipseAdoptium.Temurin.21.JDK
            Write-Host "[안내] 설치가 끝났습니다. 새 창을 열어 서버실행.bat을 다시 실행해주세요." -ForegroundColor Green
            Read-Host "종료하려면 Enter를 누르세요"
            exit 0
        }
    }
    Write-Host "수동 다운로드: https://adoptium.net/temurin/releases/?version=21" -ForegroundColor Yellow
    Read-Host "종료하려면 Enter를 누르세요"
    exit 1
}
if ($javaInfo -match 'version\s+"(\d+)(?:\.(\d+))?') {
    $jMajor = [int]$matches[1]
    if ($jMajor -eq 1 -and $matches[2]) { $jMajor = [int]$matches[2] }
    if ($jMajor -lt 21) {
        Write-Host "[경고] 감지된 Java 버전이 $jMajor 입니다. 마인크래프트 1.21.x 서버는 Java 21 이상이 필요합니다." -ForegroundColor Yellow
    } else {
        Write-Host "[확인] Java $jMajor 감지 완료" -ForegroundColor Green
    }
}

# 2. server.jar가 없으면 자동으로 다운로드 (PaperMC 공식 Fill v3 API · TLS 1.2 · User-Agent · SHA256 검증)
if (-Not (Test-Path $jarFile)) {
    Write-Host "[안내] '$serverDir\$jarFile' 파일이 없습니다. PaperMC $mcVersion 최신 STABLE 빌드를 자동으로 다운로드합니다..." -ForegroundColor Yellow
    $tmpJar = "$jarFile.download"
    $headers = @{ "User-Agent" = "PaperMC-AutoServer-Script/12.3 (https://papermc.io/downloads/paper)" }
    try {
        # 2026-07-01 종료된 구 v2 API 대신 공식 Fill v3 API를 사용합니다. (목록은 최신 빌드가 먼저 옵니다)
        $buildsApi = "https://fill.papermc.io/v3/projects/paper/versions/$mcVersion/builds?channel=STABLE"
        $builds = Invoke-RestMethod -Uri $buildsApi -Headers $headers -Method Get -TimeoutSec 30 -ErrorAction Stop
        if (-not $builds -or @($builds).Count -eq 0) { throw "PaperMC $mcVersion STABLE 빌드를 찾지 못했습니다." }
        $latestBuild = @($builds)[0]
        $buildNum = $latestBuild.id
        $dl = $latestBuild.downloads.'server:default'
        if (-not $dl -or -not $dl.url) { throw "다운로드 주소(server:default)를 찾지 못했습니다." }
        $downloadUrl = $dl.url
        $expectedSha = if ($dl.checksums -and $dl.checksums.sha256) { ([string]$dl.checksums.sha256).ToLower() } else { "" }

        Write-Host "[다운로드 중] PaperMC $mcVersion #$buildNum ..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $downloadUrl -Headers $headers -OutFile $tmpJar -TimeoutSec 120 -ErrorAction Stop
        if ((Test-Path $tmpJar) -and (Get-Item $tmpJar).Length -lt 1MB) {
            throw "다운로드된 파일 크기가 비정상적으로 작습니다."
        }
        if ($expectedSha) {
            $actualSha = (Get-FileHash -Path $tmpJar -Algorithm SHA256).Hash.ToLower()
            if ($actualSha -ne $expectedSha) {
                throw "SHA256 무결성 검증 실패 (기대값 $expectedSha / 실제값 $actualSha)"
            }
        }
        Move-Item -Path $tmpJar -Destination $jarFile -Force
        Write-Host "[완료] '$jarFile' 자동 다운로드 및 SHA256 무결성 확인 완료!" -ForegroundColor Green
    } catch {
        if (Test-Path $tmpJar) { Remove-Item $tmpJar -Force -ErrorAction SilentlyContinue }
        Write-Host "[오류] 자동 다운로드에 실패했습니다: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host "수동 다운로드: https://papermc.io/downloads/paper 에서 PaperMC $mcVersion .jar 를 받아 이름을 '$jarFile'로 바꿔 '$serverDir' 폴더에 넣어주세요."
        Read-Host "종료하려면 Enter를 누르세요"
        exit 1
    }
}

# 3. EULA 동의 확인 (자동 강제 동의 대신 사용자 확인)
$eulaPath = Join-Path $serverDir "eula.txt"
$eulaAgreed = $false
if (Test-Path $eulaPath) {
    $eulaContent = Get-Content $eulaPath -Raw
    if ($eulaContent -match "eula\s*=\s*true") { $eulaAgreed = $true }
}
if (-Not $eulaAgreed) {
    Write-Host ""
    Write-Host "[안내] 마인크래프트 서버 실행을 위해 Mojang EULA 동의가 필요합니다." -ForegroundColor Yellow
    Write-Host "약관 확인: https://aka.ms/MinecraftEULA"
    $eulaAns = Read-Host "Mojang EULA에 동의하시겠습니까? (Y/N)"
    if ($eulaAns -match "^[Yy]") {
        Set-Content -Path $eulaPath -Value "eula=true" -Encoding UTF8
        Write-Host "[완료] eula.txt에 동의가 저장되었습니다." -ForegroundColor Green
    } else {
        Write-Host "[취소] EULA에 동의하지 않아 서버 실행을 중단합니다." -ForegroundColor Red
        Read-Host "종료하려면 Enter를 누르세요"
        exit 0
    }
}

# 4. server.properties 기본 최적화 (파일이 없을 때만 생성)
if (-Not (Test-Path "server.properties")) {
    $props = @(
        "motd=Auto-Optimized Paper/Hybrid Server"
        "view-distance=8"
        "simulation-distance=6"
        "max-players=10"
        "online-mode=true"
        "allow-flight=true"
        "enable-command-block=true"
    )
    Set-Content -Path "server.properties" -Value $props -Encoding UTF8
    Write-Host "[자동 설정] server.properties 기본 최적화(시야거리 8, 연산거리 6) 적용 완료" -ForegroundColor Green
}

# 5. 필수 폴더 생성 (plugins, mods)
foreach ($dir in @("plugins", "mods")) {
    if (-Not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir | Out-Null
    }
}

function Backup-World {
    $worldPath = Join-Path $serverDir "world"
    if (-Not (Test-Path $worldPath)) { return }
    $stamp = Get-Date -Format "yyyyMMdd_HHmmss"
    $zipPath = Join-Path $backupDir "world_$stamp.zip"
    try {
        Write-Host "[자동 백업] world 폴더 백업 중 -> $zipPath" -ForegroundColor Cyan
        Compress-Archive -Path $worldPath -DestinationPath $zipPath -Force -ErrorAction Stop
        Write-Host "[자동 백업] 완료!" -ForegroundColor Green

        # 오래된 백업 자동 정리 (디스크 용량 보호)
        # 이 스크립트가 만든 world_날짜.zip 만 정리합니다. (월드 백업·모바일·블루투스 백업, 사용자가 넣은 zip은 건드리지 않음)
        $oldBackups = Get-ChildItem -Path $backupDir -Filter "world_*.zip" | Where-Object { $_.Name -match '^world_\d{8}_\d{6}\.zip$' } | Sort-Object LastWriteTime -Descending | Select-Object -Skip $maxBackups
        foreach ($old in $oldBackups) {
            Remove-Item $old.FullName -Force -ErrorAction SilentlyContinue
        }
    } catch {
        Write-Host "[경고] 자동 백업 실패: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

# 6. 서버 실행 루프 (크래시 루프 방지 + 정상 종료 구분)
$crashCount = 0
while ($true) {
    $os = Get-CimInstance Win32_OperatingSystem
    $totalRamGB = [math]::Floor($os.TotalVisibleMemorySize / 1MB)
    $freeRamGB  = [math]::Floor($os.FreePhysicalMemory / 1MB)
    $cpuCores   = (Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum

    # OS가 멈추지 않도록 안전한 RAM 계산 (저사양 PC OOM 방지)
    $reserveRam = if ($totalRamGB -le 6) { 2 } elseif ($totalRamGB -le 12) { 3 } elseif ($totalRamGB -le 16) { 4 } else { 6 }
    $safeMax = [math]::Max(1, $totalRamGB - $reserveRam)
    $safeFree = [math]::Max(1, $freeRamGB - 1)
    $allocGB = [math]::Min($safeFree, $safeMax)
    if ($allocGB -lt 2) {
        Write-Host "[경고] 현재 가용 RAM이 매우 부족합니다 (${freeRamGB}GB). 최소 1GB로 실행합니다. 다른 프로그램을 닫아주세요." -ForegroundColor Yellow
    }

    $gcThreads = [math]::Max(1, [math]::Min($cpuCores, 8))

    # Aikar's Flags 구간별 자동 튜닝 (단일 정의로 중복 플래그 제거)
    if ($allocGB -ge 12) {
        $g1NewSize    = 40
        $g1MaxNewSize = 50
        $g1HeapRegion = "16M"
        $g1Reserve    = 15
        $ihop         = 20
    } else {
        $g1NewSize    = 30
        $g1MaxNewSize = 40
        $g1HeapRegion = "8M"
        $g1Reserve    = 20
        $ihop         = 15
    }
    $g1Flags = @(
        "-XX:G1NewSizePercent=${g1NewSize}",
        "-XX:G1MaxNewSizePercent=${g1MaxNewSize}",
        "-XX:G1HeapRegionSize=${g1HeapRegion}",
        "-XX:G1ReservePercent=${g1Reserve}",
        "-XX:InitiatingHeapOccupancyPercent=${ihop}"
    )

    Write-Host ""
    Write-Host "=====================================================" -ForegroundColor Cyan
    Write-Host " 실행 폴더      : $serverDir"
    Write-Host " 감지된 PC 사양 : 총 RAM ${totalRamGB}GB (가용 ${freeRamGB}GB) / CPU ${cpuCores}스레드"
    Write-Host " 자동 할당 자원 : 서버 RAM ${allocGB}GB / GC 스레드 ${gcThreads}개" -ForegroundColor Green
    Write-Host " 안전 기능      : 백업=$(if ($autoBackup) {"켜짐(최대 ${maxBackups}개)"} else {'꺼짐'}) / 크래시 재시작=$(if ($autoRestart) {'켜짐'} else {'꺼짐'})"
    Write-Host "=====================================================" -ForegroundColor Cyan

    $javaArgs = @(
        "-Xms${allocGB}G",
        "-Xmx${allocGB}G",
        "-XX:+UseG1GC",
        "-XX:ParallelGCThreads=${gcThreads}",
        "-XX:+ParallelRefProcEnabled",
        "-XX:MaxGCPauseMillis=200",
        "-XX:+UnlockExperimentalVMOptions",
        "-XX:+DisableExplicitGC",
        "-XX:+AlwaysPreTouch",
        "-XX:G1HeapWastePercent=5",
        "-XX:G1MixedGCCountTarget=4",
        "-XX:G1MixedGCLiveThresholdPercent=90",
        "-XX:G1RSetUpdatingPauseTimePercent=5",
        "-XX:SurvivorRatio=32",
        "-XX:+PerfDisableSharedMem",
        "-XX:MaxTenuringThreshold=1",
        "-Dusing.aikars.flags=https://mcflags.emc.gs",
        "-Daikars.new.flags=true"
    ) + $g1Flags + @(
        "-jar", $jarFile, "nogui"
    )

    $startTime = Get-Date
    & java @javaArgs
    $exitCode = $LASTEXITCODE
    $runSeconds = ((Get-Date) - $startTime).TotalSeconds

    # 60초 이상 정상 작동한 뒤 종료되었을 때만 백업 (즉시 크래시 시 손상/빈 백업 방지)
    if ($autoBackup -and $runSeconds -ge 60) {
        Backup-World
    }

    # 정상 종료(stop 명령 등, exitCode = 0)인 경우 무한 재시작 방지
    if ($exitCode -eq 0) {
        Write-Host "`n[안내] 서버가 정상 종료되었습니다." -ForegroundColor Green
        break
    }

    if (-Not $autoRestart) {
        Write-Host "`n[안내] 서버가 비정상 종료되었습니다 (코드: $exitCode)." -ForegroundColor Yellow
        break
    }

    # 짧은 시간 내 연속 크래시 감지 (무한 루프 방지)
    if ($runSeconds -lt 30) {
        $crashCount++
        if ($crashCount -ge $maxCrashCount) {
            Write-Host "`n[안전 중단] 30초 이내 연속 ${maxCrashCount}회 크래시가 발생했습니다. 무한 재시작을 멈춥니다." -ForegroundColor Red
            Write-Host "위 로그 또는 logs\latest.log / 자동진단_실행.bat으로 원인을 확인해주세요." -ForegroundColor Yellow
            break
        }
    } else {
        $crashCount = 0
    }

    Write-Host "`n[자동 재시작] 비정상 종료 감지(코드: $exitCode). 10초 후 사양을 다시 측정해 재시작합니다... ($crashCount/$maxCrashCount, 취소: Ctrl+C)" -ForegroundColor Yellow
    Start-Sleep -Seconds 10
}

Read-Host "창을 닫으려면 Enter를 누르세요"
