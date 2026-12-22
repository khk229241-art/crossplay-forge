#!/usr/bin/env bash
set -e
mkdir -p plugins
if [ ! -f server.jar ]; then
  echo "[CrossPlay] Downloading PaperMC 26.4.1..."
  curl -fsSL "https://fill-data.papermc.io/v1/objects/3c4264b84f88bfe7d08fe83af10a83e6798c61a5f02ce4ce66989c68bfe94e61/paper-26.4.1-76.jar" -o server.jar
fi
if [ ! -f "plugins/Geyser-Spigot.jar" ]; then
  echo "[CrossPlay] Downloading Geyser-Spigot.jar..."
  curl -fsSL "https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot" -o "plugins/Geyser-Spigot.jar"
fi
if [ ! -f "plugins/floodgate-spigot.jar" ]; then
  echo "[CrossPlay] Downloading floodgate-spigot.jar..."
  curl -fsSL "https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot" -o "plugins/floodgate-spigot.jar"
fi
if [ ! -f "plugins/ViaVersion.jar" ]; then
  curl -fsSL "https://cdn.modrinth.com/data/P1OZGk5p/versions/aVsrHTI7/ViaVersion-5.13.3-SNAPSHOT.jar" -o "plugins/ViaVersion.jar"
fi
if [ ! -f "plugins/ViaBackwards.jar" ]; then
  curl -fsSL "https://cdn.modrinth.com/data/NpvuJQoq/versions/dEwi3U1a/ViaBackwards-5.13.2.jar" -o "plugins/ViaBackwards.jar"
fi
if [ ! -f "plugins/SkinsRestorer.jar" ]; then
  curl -fsSL "https://cdn.modrinth.com/data/TsLS8Py5/versions/kDI5xf0m/SkinsRestorer.jar" -o "plugins/SkinsRestorer.jar"
fi
exec java -Xms4096M -Xmx4096M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -jar server.jar nogui
