@echo off
chcp 65001 >nul
title 우리들의 크로스플레이 서버 - CrossPlay Forge Server
echo ===================================================
echo  우리들의 크로스플레이 서버 (PC Java + Mobile Bedrock)
echo  Java Port: 25565/TCP  ^|  Mobile Port: 19132/UDP+TCP (NetherNet)
echo ===================================================
echo.

if not exist "plugins" mkdir plugins

if not exist "server.jar" (
  echo [CrossPlay] Downloading PaperMC 26.4.1 Build #76...
  powershell -Command "Invoke-WebRequest -Uri 'https://fill-data.papermc.io/v1/objects/3c4264b84f88bfe7d08fe83af10a83e6798c61a5f02ce4ce66989c68bfe94e61/paper-26.4.1-76.jar' -OutFile 'server.jar'"
)

if not exist "plugins\Geyser-Spigot.jar" (
  echo [CrossPlay] Downloading Geyser-Spigot.jar...
  powershell -Command "Invoke-WebRequest -Uri 'https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot' -OutFile 'plugins\Geyser-Spigot.jar'"
)

if not exist "plugins\floodgate-spigot.jar" (
  echo [CrossPlay] Downloading floodgate-spigot.jar...
  powershell -Command "Invoke-WebRequest -Uri 'https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot' -OutFile 'plugins\floodgate-spigot.jar'"
)

if not exist "plugins\ViaVersion.jar" (
  echo [CrossPlay] Downloading ViaVersion...
  powershell -Command "Invoke-WebRequest -Uri 'https://cdn.modrinth.com/data/P1OZGk5p/versions/aVsrHTI7/ViaVersion-5.13.3-SNAPSHOT.jar' -OutFile 'plugins\ViaVersion.jar'"
)

if not exist "plugins\ViaBackwards.jar" (
  echo [CrossPlay] Downloading ViaBackwards...
  powershell -Command "Invoke-WebRequest -Uri 'https://cdn.modrinth.com/data/NpvuJQoq/versions/dEwi3U1a/ViaBackwards-5.13.2.jar' -OutFile 'plugins\ViaBackwards.jar'"
)

if not exist "plugins\SkinsRestorer.jar" (
  echo [CrossPlay] Downloading SkinsRestorer...
  powershell -Command "Invoke-WebRequest -Uri 'https://cdn.modrinth.com/data/TsLS8Py5/versions/kDI5xf0m/SkinsRestorer.jar' -OutFile 'plugins\SkinsRestorer.jar'"
)

echo.
echo [CrossPlay] Starting server with 4GB RAM (Aikar Flags)...
java -Xms4096M -Xmx4096M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -jar server.jar nogui

echo.
echo 서버가 종료되었습니다. 아무 키나 누르면 창이 닫힙니다.
pause >nul
