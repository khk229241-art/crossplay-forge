#!/bin/sh
# ModConverter v1.0.0 테스트 스크립트 (핵심 E2E + AI 재구현 mock HTTP 통합 테스트)
set -e
cd "$(dirname "$0")"

# JAVA_HOME 이 있으면 그 JDK 를, 없으면 PATH 의 javac/java(JDK 17+)를 사용합니다.
if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/javac" ]; then
  JAVAC="$JAVA_HOME/bin/javac"
  JAVA="$JAVA_HOME/bin/java"
else
  JAVAC="javac"
  JAVA="java"
fi
CP="libs/paper-api-1.20.4.jar:libs/adventure-api-4.16.0.jar:libs/adventure-key-4.16.0.jar:libs/examination-api-1.3.0.jar:libs/bungeecord-chat.jar"

mkdir -p build/classes build/test-classes
"$JAVAC" -encoding UTF-8 --release 17 -cp "$CP" -d build/classes $(find src/main/java -name '*.java')
cp src/main/resources/plugin.yml src/main/resources/config.yml build/classes/
"$JAVAC" -encoding UTF-8 --release 17 -cp "build/classes:$CP" -d build/test-classes $(find src/test/java -name '*.java')

echo "=== 핵심 E2E 테스트 ==="
"$JAVA" -cp "build/classes:build/test-classes:$CP" com.geonhu.modconverter.ModConverterSelfTest build/selftest-work
echo "=== AI 재구현 통합 테스트 (mock HTTP) ==="
"$JAVA" -cp "build/classes:build/test-classes:$CP" com.geonhu.modconverter.AiRebuildSelfTest build/ai-selftest-work
echo "=== 5단계 AI 파이프라인 통합 테스트 (mock HTTP: Gate0/게이트/통합2회/Claude/예산/라우팅/parity) ==="
"$JAVA" -cp "build/classes:build/test-classes:$CP" com.geonhu.modconverter.AiPipelineSelfTest build/pipeline-selftest-work test-fixtures
