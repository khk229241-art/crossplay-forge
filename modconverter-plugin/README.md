# ModConverter v1.0.0

PaperMC(Geyser + Floodgate 크로스플레이) 서버용 **Java 모드(.jar) 분석·Bedrock 초안 변환 플러그인**입니다.
`plugins/` 폴더에 `.jar` 파일 하나만 넣으면 파이썬 없이 단독으로 동작합니다.

## 기술적 한계 (정직 고지)

- Java 모드의 JVM 바이트코드(`*.class`), Mixin, 커스텀 AI/GUI/월드젠/셰이더/네트워킹을
  Bedrock용으로 **자동 실행·완벽 변환하지 않습니다**.
- 이 플러그인은 `mod_converter.py v12.3`의 핵심 기능(안전한 `.jar` 분석, 메타데이터 파싱,
  자산 추출, 리소스팩/Geyser v2 매핑/레시피 BP 초안 생성, 한국어 호환성 리포트,
  선택적 `plugins/Geyser-Spigot/packs/` 복사)을 순수 Java(Paper API)로 구현한 것입니다.
- `/modconvert ai-rebuild`는 **5단계 파이프라인**(Gate 0 사전 AI 역량/포맷 체크 → Stage 1 정밀 분해
  `analysis_blueprint.json` → Stage 2 파일/기능별 청크(A~D) 생성 + 청크별 통과 게이트(검사→수정→재검사)
  → Stage 3 통합 조립 → Stage 4 통합 2회 연속 교차 검증 + 문제 파일 재수정 → Stage 5 최종 리포트)으로
  **검토·빌드 후 사용하는 초안 코드**를 `output/<modId>/ai_rebuild_draft/`에 만듭니다.
  실제 검증 근거로 `parity_score`(0~100%)를 계산해 90% 이상 `PASS` / 미만 `BELOW_THRESHOLD` /
  상한선 도달·복구 불가 시 `UNCONVERTIBLE_STOP`(+ `[다시 시도 / 수동 전환 / 포기]` 안내)을 기록합니다.
  복잡한 모드를 완벽히 자동 완성하지 않습니다.
- 직접 만든 모드이거나 라이선스상 허용된 오픈소스 모드만 분석·재구현하세요.

## 명령어

| 명령어 | 설명 |
|---|---|
| `/modconvert` 또는 `/modconvert help` | 한국어 사용법 |
| `/modconvert list` | `plugins/ModConverter/input/` 의 `.jar` 목록 |
| `/modconvert analyze <파일명.jar>` | 비동기 분석 + `output/<modId>/호환성_리포트.txt` |
| `/modconvert convert <파일명.jar>` | 비동기 분석 + 자산 추출 + `<mod>_rp.zip` + `<mod>_bp.zip` + `geyser_mappings/` + 리포트 |
| `/modconvert install <모드ID>` | `*_rp.zip` 을 `plugins/Geyser-Spigot/packs/` 로 복사(기존 파일 `.bak` 백업, Geyser config.yml 무변경) |
| `/modconvert ai-rebuild <파일명.jar> [provider] [model] [budget] [mode]` | 비동기 5단계 AI 재구현 파이프라인 **초안** 생성 (`output/<modId>/ai_rebuild_draft/`) |
| `/modconvert status` | 작업 상태 + 폴더 경로 |

별칭: `/mc`. 권한: `modconverter.admin` (기본 `op`).

## 출력 모드 (`mode`, `config.yml ai.output-mode`, 기본 `full`)

| mode | 청크 | 생성 파일 |
|---|---|---|
| `full` (전체 통합) | A·B·C·D·E | RP 메타 + Geyser v2 매핑 + Bedrock JS + Paper 브리지 + **Geyser Extension 스캐폴드** |
| `rp-mapping` (리소스팩+매핑만) | A·B | `rp/rp_manifest.json` · `geyser/geyser_custom_mappings.json` |
| `bedrock-addon` (Bedrock JS) | C | `bp/manifest.json` · `bp/scripts/main.js` |
| `paper-plugin` (Paper 플러그인) | D | `paper_bridge/plugin.yml` · `BridgePlugin.java` |
| `geyser-extension` | E | `geyser_ext/extension.yml` · `geyser_ext/src/main/java/com/geonhu/geyserext/*BridgeExtension.java` |

- **Chunk E — Geyser Extension 스캐폴드**: 비-바닐라(모드) 아이템은 JSON `custom_mappings` 로는 등록할 수 없고
  공식 Geyser API 의 `GeyserDefineCustomItemsEvent` 에서 `NonVanillaCustomItemDefinition` 으로만 등록됩니다
  (Geyser API 2.9.3+ / 권장 Geyser 2.11.0+). 생성된 `extension.yml` + Java 클래스는 초안이며, Geyser API 의존성을
  추가해 컴파일한 `.jar` 를 `plugins/Geyser-Spigot/extensions/` 에 넣으면 Geyser 시작 시 로드됩니다.
- **BedrockBundler(선택)**: Nexo / ItemsAdder 서버라면 BedrockBundler 가 Java 리소스팩을 Bedrock 팩 + Geyser
  커스텀 정의로 자동 변환합니다(요구: Java 21+ · Paper 1.21.4+ · Geyser 2.11.0+ · Nexo 1.29+/ItemsAdder 4.0.x).
  `plugins/Geyser-Spigot/config.yml` 의 `enable-custom-content: true` 를 켜고 BedrockBundler.jar 를 `plugins/` 에 두면
  확장이 자동 설치됩니다. 실행 후 서버를 한 번 더 재시작하세요. 자세한 단계는 파이프라인 검증 리포트에 출력됩니다.

## AI provider

- 지원: `gemini`, `deepseek`, `openai`, `claude`, `ollama`, `lmstudio`, `auto`
- **`claude`**: Anthropic Messages API(`POST https://api.anthropic.com/v1/messages`, 헤더 `x-api-key`,
  `anthropic-version: 2023-06-01`), 키는 `ANTHROPIC_API_KEY` 환경 변수 전용, 기본 모델 `claude-sonnet-4-5`.
- 생략 시 `config.yml` 의 `ai.provider` (기본 `auto`) → 실행 중인 로컬 `ollama` → `lmstudio` → 키가 있는 클라우드 순.
- **토큰 예산 모드(`ai.budget` / 명령 인자 `[budget]`)**: `auto`(로컬 LLM=unlimited, 유료 API=medium),
  `low`(max_retries=1, 요약 축소), `medium`(max_retries=2, 게이트+통합 2회), `high`(max_retries=3, 상세),
  `adaptive`(low 시작 → 실패 시 medium→high 격상, 연속 통과 시 하향, 전환 이력 기록), `unlimited`(max_retries=5, 최대 상세).
- **복합 AI 라우팅(선택)**: 환경 변수 `AI_LIGHT_PROVIDER/AI_LIGHT_MODEL/AI_STRONG_PROVIDER/AI_STRONG_MODEL`
  (또는 `ai.light-*`/`ai.strong-*`). `light`=Gate0 핑·Chunk A(RP 메타)·Chunk B(Geyser JSON),
  `strong`=Chunk C(@minecraft/server JS)·Chunk D(Paper Java)·모든 실패 재수정. 비우면 단일 설정으로 폴백.
- 로컬 모델 자동 감지: `GET /api/ps`(실행 중) → `/api/tags`(설치됨) → `/v1/models`(OpenAI 호환).
  `hf.co/owner/repo:quant` 같은 태그는 원형 그대로 보존합니다.
- **API 키는 환경 변수에서만 읽습니다**: `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`.
  `config.yml` 에 저장하지 않으며 로그·채팅·리포트·초안 파일에 평문 출력하지 않습니다(오류 메시지에서 `***` 마스킹).
- 선택 환경 변수(베이스 URL): `GEMINI_API_BASE`, `DEEPSEEK_API_BASE`, `OPENAI_API_BASE`, `OLLAMA_BASE_URL`, `LMSTUDIO_BASE_URL`.
  클라우드 베이스 URL 은 `https` 만 허용(로컬 loopback `http` 예외).
- 타임아웃: 연결 15초 / 응답 90초 / 로컬 감지 3초(설정 가능), 응답 본문 상한 2MB.
- AI가 반환한 파일 경로는 `ai_rebuild_draft/files/` 내부 canonical path 로 제한(경로 탈출·절대경로·드라이브 문자·예약 이름·숨김 경로 차단).
- **parity_score 는 출력 모드 기준으로 정규화**됩니다(예: `rp-mapping` 모드는 RP·매핑 관련 구성요소만 100점 만점으로 계산).
- 로컬 LLM(Ollama/LM Studio)은 API 키 없이 서버가 돌아가는 PC 내부(`localhost:11434`/`localhost:1234`)에서 직접 계산합니다.
  공개 웹사이트나 휴대폰 리모컨 앱에서는 이 localhost 에 접근할 수 없습니다. 결과물(`output/<modId>/`)은 같은 PC 의
  `ModConverterPlugin` 과 `mod_converter.py`/.bat 에서만 자동 연동됩니다. 결과 폴더를 `.zip` 으로 묶어 다른 PC/서버에 보내면
  받는 쪽은 AI 키나 Ollama 없이 바로 적용할 수 있습니다(단, 저작권 있는 모드 원본 `.jar` 와 개인 API 키는 절대 포함 금지).

## 빌드

```sh
./build.sh      # JDK 17, paper-api-1.20.4.jar(compileOnly) + adventure/bungee jars in libs/
./test.sh       # 핵심 E2E 188개 + AI mock 135개 + 5단계 파이프라인 mock 207개(Chunk E Geyser Extension·출력 모드 포함) 검증 = 530개
```

> `libs/` 의 컴파일용 jar(paper-api · adventure · examination · bungeecord-chat)와 완성된
> `ModConverterPlugin-1.0.0.jar` 는 저장소에 커밋하지 않습니다. Release 의
> `ModConverterPlugin-1.0.0-source.zip` 에 `libs/` 와 함께 들어 있으니 풀어서 그대로 빌드하면 됩니다.

- 컴파일 대상: Java 17 (class version 61), `plugin.yml` `api-version: '1.20'` → Paper 1.20.4 ~ 1.21.x 호환.
- 런타임 외부 라이브러리 0개(JDK 표준 + 서버가 제공하는 Bukkit/Paper API만 사용, Gson 미사용).
- 최종 `.jar` 에 `org/bukkit/**`, `io/papermc/**` 등 서버 API 클래스는 포함되지 않습니다.

## 구조

```
src/main/java/com/geonhu/modconverter/
  ModConverterPlugin.java   플러그인 진입점
  ModConvertCommand.java    /modconvert 명령어 + 탭 완성
  ConversionService.java    비동기 작업 관리, Geyser packs 복사, AI 옵션 구성
  ModAnalyzer.java          모드 분석 오케스트레이션(순수 Java 코어)
  AssetExtractor.java       텍스처/언어/사운드/모델/블록상태/레시피 추출
  RecipeConverter.java      레시피 7종 → Bedrock 초안
  MetadataParser.java       fabric/quilt/mods.toml/neoforge.mods.toml 파싱
  TomlMini.java             TOML 멀티라인 최소 파서
  JarIndex.java             zip-bomb/경로 탈출 방어 색인
  PathSafety.java           경로/식별자 안전 정규화
  Json.java                 경량 JSON 파서/라이터(깊이 상한)
  Categories.java           카테고리/등급/대체 플러그인 안내
  Report.java               한국어 호환성 리포트
  AiRebuildService.java     AI 호출(claude 포함) + 레거시 단일 초안 생성
  AiPipelineService.java    5단계 파이프라인(Gate0/청크 게이트/통합 2회 교차검증/예산/라우팅/parity_score)
  AiOptions.java / AiRebuildResult.java
```
