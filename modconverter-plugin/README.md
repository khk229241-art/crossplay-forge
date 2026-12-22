# ModConverter v1.0.0

PaperMC(Geyser + Floodgate 크로스플레이) 서버용 **Java 모드(.jar) 분석·Bedrock 초안 변환 플러그인**입니다.
`plugins/` 폴더에 `.jar` 파일 하나만 넣으면 파이썬 없이 단독으로 동작합니다.

## 기술적 한계 (정직 고지)

- Java 모드의 JVM 바이트코드(`*.class`), Mixin, 커스텀 AI/GUI/월드젠/셰이더/네트워킹을
  Bedrock용으로 **자동 실행·완벽 변환하지 않습니다**.
- 이 플러그인은 `mod_converter.py v12.3`의 핵심 기능(안전한 `.jar` 분석, 메타데이터 파싱,
  자산 추출, 리소스팩/Geyser v2 매핑/레시피 BP 초안 생성, 한국어 호환성 리포트,
  선택적 `plugins/Geyser-Spigot/packs/` 복사)을 순수 Java(Paper API)로 구현한 것입니다.
- `/modconvert ai-rebuild`는 분석 단서만 AI에게 보내 **검토·빌드 후 사용하는 초안 코드**를
  `output/<modId>/ai_rebuild_draft/`에 만듭니다. 복잡한 모드를 완벽히 자동 완성하지 않습니다.
- 직접 만든 모드이거나 라이선스상 허용된 오픈소스 모드만 분석·재구현하세요.

## 명령어

| 명령어 | 설명 |
|---|---|
| `/modconvert` 또는 `/modconvert help` | 한국어 사용법 |
| `/modconvert list` | `plugins/ModConverter/input/` 의 `.jar` 목록 |
| `/modconvert analyze <파일명.jar>` | 비동기 분석 + `output/<modId>/호환성_리포트.txt` |
| `/modconvert convert <파일명.jar>` | 비동기 분석 + 자산 추출 + `<mod>_rp.zip` + `<mod>_bp.zip` + `geyser_mappings/` + 리포트 |
| `/modconvert install <모드ID>` | `*_rp.zip` 을 `plugins/Geyser-Spigot/packs/` 로 복사(기존 파일 `.bak` 백업, Geyser config.yml 무변경) |
| `/modconvert ai-rebuild <파일명.jar> [provider] [model]` | 비동기 AI 재구현 **초안** 생성 (`output/<modId>/ai_rebuild_draft/`) |
| `/modconvert status` | 작업 상태 + 폴더 경로 |

별칭: `/mc`. 권한: `modconverter.admin` (기본 `op`).

## AI provider

- 지원: `gemini`, `deepseek`, `openai`, `ollama`, `lmstudio`, `auto`
- 생략 시 `config.yml` 의 `ai.provider` (기본 `auto`) → 실행 중인 로컬 `ollama` → `lmstudio` → 키가 있는 클라우드 순.
- 로컬 모델 자동 감지: `GET /api/ps`(실행 중) → `/api/tags`(설치됨) → `/v1/models`(OpenAI 호환).
  `hf.co/owner/repo:quant` 같은 태그는 원형 그대로 보존합니다.
- **API 키는 환경 변수에서만 읽습니다**: `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `OPENAI_API_KEY`.
  `config.yml` 에 저장하지 않으며 로그·채팅·리포트·초안 파일에 평문 출력하지 않습니다(오류 메시지에서 `***` 마스킹).
- 선택 환경 변수(베이스 URL): `GEMINI_API_BASE`, `DEEPSEEK_API_BASE`, `OPENAI_API_BASE`, `OLLAMA_BASE_URL`, `LMSTUDIO_BASE_URL`.
  클라우드 베이스 URL 은 `https` 만 허용(로컬 loopback `http` 예외).
- 타임아웃: 연결 15초 / 응답 90초 / 로컬 감지 3초(설정 가능), 응답 본문 상한 2MB.
- AI가 반환한 파일 경로는 `ai_rebuild_draft/files/` 내부 canonical path 로 제한(경로 탈출·절대경로·드라이브 문자·예약 이름·숨김 경로 차단).

## 빌드

```sh
./build.sh      # JDK 17, paper-api-1.20.4.jar(compileOnly) + adventure/bungee jars in libs/
./test.sh       # 핵심 E2E 188개 + AI mock 통합 134개 검증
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
  AiRebuildService.java     AI 재구현 초안 생성(mock HTTP 테스트 포함)
  AiOptions.java / AiRebuildResult.java
```
