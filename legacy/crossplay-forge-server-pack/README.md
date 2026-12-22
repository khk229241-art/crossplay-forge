# legacy — CrossPlay Forge 서버 팩 템플릿 (v12.1 이전 · 보존용)

이 폴더는 v12.1 정본으로 `server-pack/` 을 동기화하기 전에 `server-pack/` 에 있던
**CrossPlay Forge 웹 빌더 / 데스크톱 앱용 템플릿 파일 10개**의 원본입니다. 내용은 수정하지 않고 원형 그대로 옮겨 두었습니다.

- `server.properties`, `eula.txt`, `spigot.yml`, `config/paper-world-defaults.yml`,
  `plugins/Geyser-Spigot/config.yml`, `plugins/floodgate/config.yml`
  — 웹 빌더(`server.ts` / `src/utils/configGenerator.ts`)가 생성하던 기본 설정 예시와 같은 구성입니다.
- `start-server.bat`, `start-server.sh`
  — PaperMC 26.4.1 Build #76, GeyserMC, Floodgate, ViaVersion, SkinsRestorer 를 내려받아 실행하던 구형 런처입니다.
- `모바일-접속-가이드.txt`, `안정화-최적화-전력절감-설명서.txt`
  — 구형 안내 문서입니다.

`apps/desktop` Electron 앱은 이 폴더를 `extraResources` 로 묶어 `start-server.bat` 을 실행합니다.

> 최신 패키지는 `server-pack/` (v12.1 정본 소스)과 GitHub Release `v12.1` 을 사용하세요.
> <https://github.com/khk229241-art/crossplay-forge/releases/tag/v12.1>
