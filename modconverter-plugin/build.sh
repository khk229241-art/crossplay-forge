#!/bin/sh
# ModConverter v1.0.0 빌드 스크립트 (JDK 17)
# 사용법: ./build.sh  (libs/ 에 paper-api-1.20.4.jar 와 adventure 관련 jar 가 있어야 합니다)
set -e
cd "$(dirname "$0")"

# JAVA_HOME 이 있으면 그 JDK 를, 없으면 PATH 의 javac/jar(JDK 17+)를 사용합니다.
if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/javac" ]; then
  JAVAC="$JAVA_HOME/bin/javac"
  JAR="$JAVA_HOME/bin/jar"
else
  JAVAC="javac"
  JAR="jar"
fi

CP="libs/paper-api-1.20.4.jar:libs/adventure-api-4.16.0.jar:libs/adventure-key-4.16.0.jar:libs/examination-api-1.3.0.jar:libs/bungeecord-chat.jar"

rm -rf build/classes
mkdir -p build/classes
"$JAVAC" -encoding UTF-8 --release 17 -cp "$CP" -d build/classes $(find src/main/java -name '*.java')
cp src/main/resources/plugin.yml src/main/resources/config.yml build/classes/
"$JAR" --create --file ../ModConverterPlugin-1.0.0.jar -C build/classes .
echo "빌드 완료: ../ModConverterPlugin-1.0.0.jar"
