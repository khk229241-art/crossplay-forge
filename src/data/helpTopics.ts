// ⚠ 이 파일은 /workspace/final-verify/faq_topics.py (단일 출처)에서 자동 생성됩니다.
// 내용을 고칠 때는 faq_topics.py 를 고치고 `python3 /workspace/final-verify/gen_faq.py` 를 다시 실행하세요.

export type HelpCategoryId =
  | 'all'
  | 'setup'
  | 'ports'
  | 'security'
  | 'ai'
  | 'mods'
  | 'mobile'
  | 'files';

export interface HelpCommand {
  label: string;
  code: string;
}

export interface HelpTopic {
  id: string;
  num: number;
  cat: Exclude<HelpCategoryId, 'all'>;
  title: string;
  summary: string;
  cause: string;
  steps: string[];
  commands: HelpCommand[];
  keywords: string[];
}

export interface HelpCategory {
  id: HelpCategoryId;
  label: string;
}

export const HELP_CATEGORIES: HelpCategory[] = [
  { id: "all", label: "전체" },
  { id: "setup", label: "설치·실행" },
  { id: "ports", label: "포트·접속" },
  { id: "security", label: "스마트 앱·보안" },
  { id: "ai", label: "AI·로컬 LLM" },
  { id: "mods", label: "모드·Geyser" },
  { id: "mobile", label: "모바일 앱" },
  { id: "files", label: "파일·공유" },
];

export const HELP_SYNONYMS: Record<string, string[]> = {
  "자바": ["java", "jdk"],
  "java": ["자바", "jdk"],
  "포트": ["port", "25565", "19132"],
  "port": ["포트"],
  "올라마": ["ollama"],
  "ollama": ["올라마"],
  "기즈": ["geyser"],
  "geyser": ["기즈", "geyser-spigot"],
  "플러그인": ["plugin", "jar"],
  "모드": ["mod", "jar"],
  "리모컨": ["remote", "apk"],
  "백업": ["backup", "world_backup"],
  "비속어": ["profanity", "욕설", "패드립"],
  "욕설": ["비속어", "profanity"],
  "패드립": ["비속어", "가족"],
  "커스텀": ["custom"],
  "메모리": ["ram", "outofmemory", "xmx"],
  "램": ["memory", "ram"],
  "렉": ["lag", "메모리", "최적화"],
  "샌드박스": ["sandbox_builder"],
  "컴파일": ["javac", "빌드"],
  "설명서": ["guide", "html", "매뉴얼"],
  "방화벽": ["firewall"],
  "연결": ["connect", "접속"],
  "키": ["api key", "apikey", "환경변수"],
  "모바일": ["bedrock", "베드락", "모바일 앱"],
  "베드락": ["bedrock", "모바일"],
  "베드락번들러": ["bedrockbundler"],
  "아이템": ["item", "커스텀 아이템"],
  "텍스처": ["texture", "리소스팩"],
  "리소스팩": ["resourcepack", "mcpack", "텍스처"],
  "접속": ["연결", "connect"],
  "안됨": ["실패", "안 됨", "오류"],
  "에러": ["오류", "error"],
  "오류": ["error", "에러"],
  "꺼짐": ["종료", "eula"],
  "종료": ["꺼짐", "eula"],
  "스마트스크린": ["smartscreen", "스마트 앱 컨트롤"],
};

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "java-version",
    num: 1,
    cat: "setup",
    title: "Java 버전 오류 (17 vs 21 · UnsupportedClassVersionError)",
    summary: "서버(Paper)가 필요로 하는 Java보다 PC에 깔린 Java가 낮을 때 나는 오류예요.",
    cause: "원인·경로: `server\\server.jar`이 Paper 1.21.4 이상이면 Java 21+가 필요하고, 1.21.1 이하이면 Java 17+면 됩니다. 콘솔에 `UnsupportedClassVersionError: … class file version 65.0`(65.0 = Java 21)이 보이면 Java가 낮은 것이에요. 실행 스크립트는 `서버실행.bat` / `start_server.ps1`입니다.",
    steps: [
      "PowerShell 또는 CMD에서 `java -version`으로 현재 Java 버전을 확인합니다.",
      "Adoptium Temurin 21(Windows x64 `.msi`)을 설치합니다. 설치 화면에서 `Set JAVA_HOME`·`Add to PATH`를 체크하세요.",
      "새 터미널을 열어 `java -version`이 21로 나오는지 다시 확인한 뒤 `서버실행.bat` 또는 대시보드 `[▶ 서버 시작]`을 누릅니다.",
      "그래도 낮은 버전이 잡히면 Windows 환경 변수 `JAVA_HOME`을 `C:\\Program Files\\Eclipse Adoptium\\jdk-21...`로 지정하거나, Java 21 폴더를 `server\\java21\\`에 두어 스크립트가 자동 탐색하게 합니다.",
    ],
    commands: [
      { label: "Java 버전 확인", code: "java -version" },
      { label: "JAVA_HOME과 버전 확인 (PowerShell)", code: "$env:JAVA_HOME; & \"$env:JAVA_HOME\\bin\\java.exe\" -version" },
    ],
    keywords: ["java", "자바", "17", "21", "jdk", "temurin", "unsupportedclassversionerror", "class file version", "버전", "java_home", "javahome", "버전 오류"],
  },
  {
    id: "smart-app-control",
    num: 2,
    cat: "security",
    title: "Windows 스마트 앱 컨트롤 / SmartScreen 차단 (GUI + CMD)",
    summary: "서명 없는 개인 배포용 `.exe`·`.bat`을 Windows 11이 '신뢰할 수 없는 앱'으로 막는 경우예요.",
    cause: "원인·경로: 유료 코드 서명 인증서가 없는 개인 배포용 파일이라 Windows 11 **스마트 앱 컨트롤(Smart App Control)** 또는 Microsoft Defender **SmartScreen**이 `start_all.bat`·`PaperMC_PC_Server_v12.5.exe` 실행을 막습니다. 파일 자체가 바이러스여서가 아닙니다.",
    steps: [
      "(파일 1개만 막힐 때) 파일 우클릭 → 속성 → 맨 아래 **차단 해제** 체크 → 적용, 또는 실행 창의 **추가 정보 → 실행**.",
      "(계속 막힐 때 — GUI) 시작 → **Windows 보안** → **앱 및 브라우저 컨트롤** → **스마트 앱 컨트롤 설정** → **끄기(Off)** → UAC에서 예.",
      "(CMD 관리자) 아래 명령 한 줄을 실행한 뒤 Enter 또는 재부팅. 다시 켤 때는 `/d 0`을 `/d 1`로 바꿔 실행합니다.",
      "주의: 스마트 앱 컨트롤을 꺼도 Defender 기본 실시간 보호는 유지됩니다. 출처를 아는 파일만 실행하세요.",
    ],
    commands: [
      { label: "CMD(관리자)로 스마트 앱 컨트롤 끄기", code: "reg add \"HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy\" /v VerifiedAndReputablePolicyState /t REG_DWORD /d 0 /f && CiTool.exe -r" },
      { label: "다시 켜기 (/d 1)", code: "reg add \"HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy\" /v VerifiedAndReputablePolicyState /t REG_DWORD /d 1 /f && CiTool.exe -r" },
    ],
    keywords: ["스마트 앱 컨트롤", "smart app control", "smartscreen", "스마트스크린", "차단", "blocked", "defender", "보안", "windows11", "exe", "bat", "신뢰할 수 없는 앱", "verifiedandreputablepolicystate", "citool"],
  },
  {
    id: "server-jar-download",
    num: 3,
    cat: "setup",
    title: "server.jar 다운로드 실패 / 인터넷 연결 오류",
    summary: "`server\\server.jar`가 없을 때 자동 다운로드가 인터넷·방화벽·PaperMC 서버 문제로 실패한 상태예요.",
    cause: "원인·경로: `start_server.ps1`·`서버실행.bat`은 `server\\server.jar`가 없으면 PaperMC 공식 **Fill v3 API**(구 v2 API는 2026-07-01 종료, HTTP 410)로 1.21.1 최신 STABLE을 받고 SHA-256을 검증합니다. 프록시·백신·학교/회사 네트워크 차단, `server\\` 폴더 쓰기 권한 없음, 디스크 부족이 원인일 수 있어요.",
    steps: [
      "브라우저로 https://papermc.io/downloads/paper 에 접속해 **1.21.1 최신 STABLE** `.jar`을 직접 받습니다.",
      "받은 파일 이름을 정확히 `server.jar`로 바꿔 `server\\server.jar`에 저장합니다 (`.jar.txt`가 되지 않게 주의).",
      "`서버실행.bat`을 다시 실행해 콘솔에 `Done (...)!`이 나오면 성공입니다.",
      "계속 실패하면 zip을 `C:\\mc_server` 같은 일반 폴더에 완전히 풀었는지, `logs\\latest.log`에 `Download failed`·`401`·`timeout`이 있는지 확인합니다.",
    ],
    commands: [
      { label: "server.jar 파일 확인 (PowerShell)", code: "Get-ChildItem .\\server\\server.jar | Select-Object Length, LastWriteTime" },
      { label: "최근 서버 로그 보기", code: "Get-Content .\\server\\logs\\latest.log -Tail 40" },
    ],
    keywords: ["server.jar", "서버.jar", "다운로드", "실패", "fill", "v3", "410", "404", "timeout", "ssl", "인터넷", "연결 오류", "papermc", "paper"],
  },
  {
    id: "eula-txt",
    num: 4,
    cat: "setup",
    title: "eula.txt 동의 안 함으로 즉시 종료",
    summary: "Minecraft EULA에 동의(`eula=true`)하지 않으면 서버가 켜지자마자 꺼지는 상태예요.",
    cause: "원인·경로: `server\\eula.txt`가 `eula=false`이거나 파일이 없을 때. 콘솔에 `You need to agree to the EULA in order to run the server`가 나오고 종료됩니다. 대시보드 `[▶ 서버 시작]`은 처음 한 번 자동으로 `eula=true`로 바꿔 주지만, `start_server.ps1`을 직접 실행했거나 파일이 읽기 전용이면 직접 고쳐야 합니다.",
    steps: [
      "서버가 꺼진 상태에서 `server\\eula.txt`를 메모장으로 엽니다.",
      "`eula=false`를 `eula=true`로 바꾸고 저장합니다 (eula.txt는 Mojang 공식 약관 동의 파일입니다).",
      "`서버실행.bat` 또는 대시보드 `[▶ 서버 시작]`으로 다시 켭니다.",
    ],
    commands: [
      { label: "PowerShell로 eula 동의 켜기", code: "(Get-Content .\\server\\eula.txt) -replace 'eula=false','eula=true' | Set-Content .\\server\\eula.txt -Encoding ascii" },
      { label: "파일 내용 확인", code: "Get-Content .\\server\\eula.txt" },
    ],
    keywords: ["eula", "eula.txt", "동의", "종료", "꺼짐", "you need to agree", "eula=false", "mojang", "약관"],
  },
  {
    id: "port-in-use",
    num: 5,
    cat: "ports",
    title: "25565 / 19132 포트 이미 사용 중 (Address already in use)",
    summary: "마인크래프트 서버나 다른 프로그램이 같은 포트(문 번호)를 이미 쓰고 있어서 서버가 못 열리는 상태예요.",
    cause: "원인·경로: PC(Java) 서버는 `TCP 25565`(`server\\server.properties`의 `server-port=25565`), 모바일(Bedrock)은 `TCP 19132`(NetherNet 시그널링)와 `UDP 19132`(게임 통신)를 함께 씁니다(`plugins\\Geyser-Spigot\\config.yml`의 `bedrock.port: 19132`, `bedrock.transport: nethernet`). 콘솔에 `Address already in use` / `FAILED TO BIND TO PORT`가 뜨면 이미 다른 서버나 마크 런처가 켜져 있는 것입니다.",
    steps: [
      "이미 켜져 있는 마크 서버·대시보드·마크 게임을 모두 끕니다 (대시보드 `[■ 안전 종료]`).",
      "`netstat -ano | findstr :25565`로 남아 있는 프로세스 PID를 찾고 `taskkill /PID <숫자> /F`로 종료합니다.",
      "또는 `server\\server.properties`의 `server-port=`를 빈 번호(예: `25566`)로 바꾸고, Geyser `config.yml`의 `bedrock.port`도 겹치지 않게 바꿉니다. 포트를 바꿨다면 방화벽·공유기 포트포워딩도 같은 번호로 맞추세요.",
      "대시보드 포트 8787이 겹치면 8788~8807 중 빈 번호를 자동으로 찾아 줍니다.",
    ],
    commands: [
      { label: "25565 사용 중인 프로세스 찾기 (CMD)", code: "netstat -ano | findstr :25565" },
      { label: "19132 사용 중인 프로세스 찾기 (CMD)", code: "netstat -ano | findstr :19132" },
      { label: "PID 종료 (CMD · 숫자는 실제 PID로)", code: "taskkill /PID 12345 /F" },
    ],
    keywords: ["포트", "port", "25565", "19132", "already in use", "address already in use", "failed to bind", "충돌", "포트 충돌", "사용 중", "server-port", "bedrock.port", "netstat"],
  },
  {
    id: "firewall-block",
    num: 6,
    cat: "ports",
    title: "방화벽 차단으로 친구 접속 불가 (TCP 25565 / UDP·TCP 19132)",
    summary: "내 PC에서는 서버가 켜지는데 외부 친구·모바일이 '접속할 수 없음'이나 Terracotta/Door 오류로 막히는 상태예요.",
    cause: "원인·경로: Windows Defender 방화벽이 **TCP 25565**(PC Java)와 **UDP 19132 + TCP 19132**(모바일 Bedrock NetherNet) 인바운드를 막고 있거나, 공유기 포트포워딩이 안 된 경우예요. Bedrock 26.60+ 는 서버 찾기(TCP)와 게임 통신(UDP)을 둘 다 쓰므로 TCP 만 막혀도 Terracotta(InitialConnection-149), UDP 가 막히면 Door(InitialConnection-83)가 납니다.",
    steps: [
      "패키지 폴더의 **`firewall.bat`**을 관리자 권한으로 실행합니다 (UAC [예]). TCP 25565 · UDP 19132 · TCP 19132 를 추가합니다. 제거는 `remove_firewall.bat`.",
      "같은 Wi-Fi 친구는 PC 내부 IP `192.168.x.x:25565`(PC) / `19132`(모바일 TCP+UDP)로 접속되는지 먼저 확인합니다.",
      "외부 친구는 공유기 관리 페이지(보통 `192.168.0.1`) → 포트포워딩에서 PC IP로 `TCP 25565`, `UDP 19132`, `TCP 19132`를 열고, PC 공인 IP(네이버 '내 IP')를 알려 줍니다.",
      "Windows 보안 → 방화벽 및 네트워크 보호에서 현재 Wi-Fi가 **개인 네트워크**로 설정됐는지 확인합니다.",
    ],
    commands: [
      { label: "방화벽 규칙 추가 (관리자 CMD)", code: "netsh advfirewall firewall add rule name=\"MC Java 25565\" dir=in action=allow protocol=TCP localport=25565 && netsh advfirewall firewall add rule name=\"MC Bedrock 19132 UDP\" dir=in action=allow protocol=UDP localport=19132 && netsh advfirewall firewall add rule name=\"MC Bedrock 19132 TCP\" dir=in action=allow protocol=TCP localport=19132" },
      { label: "내부 IP 확인 (CMD)", code: "ipconfig | findstr /i \"IPv4\"" },
    ],
    keywords: ["방화벽", "firewall", "차단", "접속 불가", "25565", "19132", "tcp", "udp", "포트포워딩", "공유기", "내부 ip", "외부 친구", "firewall.bat"],
  },
  {
    id: "bedrock-only-fail",
    num: 7,
    cat: "ports",
    title: "모바일(Bedrock)만 접속 안 됨 · Terracotta(149) / Door(83) / NetherNet",
    summary: "PC(Java)는 들어오는데 모바일·콘솔(Bedrock)만 서버가 목록에 안 뜨거나 'Terracotta / Door / NetherNet' 오류로 연결이 끊기는 상태예요.",
    cause: "원인·경로: Bedrock 26.60+ 는 NetherNet 으로만 접속합니다. ① Geyser 가 구버전이거나(26.60+ 는 빌드 1273 이상, 26.70+ 는 1326 이상 필요) ② `config.yml`의 `bedrock.transport` 가 `nethernet` 이 아니거나(구버전 raknet) ③ 같은 번호의 **TCP 19132(시그널링)와 UDP 19132(게임)** 중 하나라도 막혀 있으면 실패합니다. InitialConnection-149 = Terracotta(NetherNet 미지원·TCP 막힘), InitialConnection-83 = Door(UDP 막힘·공유기 NAT), InitialConnection-13 = NetherNet(서버 응답 없음), InitialConnection-122 = NetherNet(연결 후 끊김·Geyser 구버전).",
    steps: [
      "`server\\logs\\latest.log`에서 `[Geyser-Spigot] Enabling Geyser`와 `Built-in signaling started on http://0.0.0.0:19132` 줄을 확인합니다. 없으면 Geyser-Spigot.jar 를 최신 빌드(1273+, 26.70+ 는 1326+)로 교체하고 재시작합니다.",
      "Geyser `server\\plugins\\Geyser-Spigot\\config.yml`의 `bedrock:` 아래에 `port: 19132`, `transport: nethernet`, `webrtc-port: 0`, `signaling: { mode: builtin, stun-discovery: true }` 가 있는지 확인합니다(대시보드 [Geyser floodgate 자동 수정] 버튼이 auth-type·transport 를 함께 고칩니다).",
      "`firewall.bat`을 관리자 권한으로 실행해 **TCP 19132 와 UDP 19132 를 둘 다** 허용하고, 공유기 포트포워딩(TCP 19132 + UDP 19132 + TCP 25565)과 playit.gg 터널(Bedrock 은 TCP+UDP)도 같은 번호로 맞춥니다.",
      "Door(InitialConnection-83)가 계속되면 공유기 NAT 뒤 상태이므로 `config.yml`의 `bedrock.signaling.advertise-addresses`에 `\"내 공인 IP\":19132` (NetherNet UDP 포트)를 적고 재시작합니다.",
      "모바일은 같은 Wi-Fi에서 **서버 주소**에 PC 내부 IP(예: `192.168.1.20`), **포트**는 `19132`를 입력합니다 (PC Java는 25565). Xbox 계정으로 로그인되어 있어야 합니다.",
    ],
    commands: [
      { label: "Geyser/Floodgate 로드 확인 (PowerShell)", code: "Select-String -Path .\\server\\logs\\latest.log -Pattern \"Geyser|Floodgate\" | Select-Object -Last 20" },
      { label: "Geyser transport·port 확인 (PowerShell)", code: "Select-String -Path .\\server\\plugins\\Geyser-Spigot\\config.yml -Pattern \"port:|transport:|mode:|advertise-addresses\" | Select-Object -First 12" },
      { label: "plugins 폴더 목록", code: "Get-ChildItem .\\server\\plugins" },
    ],
    keywords: ["모바일", "베드락", "bedrock", "geyser", "floodgate", "기즈", "접속 안 됨", "미로드", "19132", "plugins", "java만 됨", "모바일만 안됨", "terracotta", "door", "nethernet", "initialconnection", "initialconnection-149", "initialconnection-83", "initialconnection-13", "initialconnection-122", "transport", "raknet", "advertise-addresses"],
  },
  {
    id: "enable-custom-content",
    num: 8,
    cat: "mods",
    title: "enable-custom-content: true 위치와 켜는 법",
    summary: "Geyser가 커스텀 아이템·리소스팩을 모바일(Bedrock)에게도 보내게 하는 스위치를 켜는 방법이에요.",
    cause: "원인·경로: `server\\plugins\\Geyser-Spigot\\config.yml` 안의 **`enable-custom-content: false`**가 기본값입니다. 이 값이 `false`면 모바일에는 바닐라(기본) 아이템만 보이고 커스텀 텍스처·모델이 나타나지 않습니다.",
    steps: [
      "서버를 끄고 `server\\plugins\\Geyser-Spigot\\config.yml`을 메모장으로 엽니다.",
      "`enable-custom-content: false` 줄을 찾아 **`enable-custom-content: true`**로 바꾸고 저장합니다 (들여쓰기·대소문자 그대로!).",
      "서버를 다시 켭니다. 콘솔에 커스텀 콘텐츠 관련 안내 문구가 나오면 그 안내를 그대로 따라 주세요.",
      "모바일에 보이려면 리소스팩·커스텀 매핑도 함께 적용해야 합니다 (`plugins\\Geyser-Spigot\\packs\\`, `custom_mappings\\`).",
    ],
    commands: [
      { label: "PowerShell 한 줄로 켜기", code: "(Get-Content .\\server\\plugins\\Geyser-Spigot\\config.yml) -replace 'enable-custom-content: false','enable-custom-content: true' | Set-Content .\\server\\plugins\\Geyser-Spigot\\config.yml" },
      { label: "현재 값 확인", code: "Select-String -Path .\\server\\plugins\\Geyser-Spigot\\config.yml -Pattern \"enable-custom-content|custom-content\"" },
    ],
    keywords: ["enable-custom-content", "enable custom content", "custom content", "커스텀 콘텐츠", "geyser", "config.yml", "플러그인", "설정", "켜기", "true", "위치"],
  },
  {
    id: "custom-item-paper-block",
    num: 9,
    cat: "mods",
    title: "커스텀 아이템이 종이/네모 블록으로 보일 때",
    summary: "서버에 넣은 커스텀 아이템이 모바일에서 종이·보라 네모(검은 블록)로 보이는 상태예요.",
    cause: "원인·경로: Bedrock은 Java 리소스팩을 직접 읽지 못해서 **Geyser packs(베드락 팩)**와 **custom_mappings**가 필요합니다. ① `config.yml`의 `enable-custom-content`가 `false`, ② `plugins\\Geyser-Spigot\\packs\\`에 `.mcpack`이 없음, ③ `custom_mappings\\`의 아이템 매핑이 없거나 ID가 다름, ④ 모바일 앱의 리소스팩이 꺼져 있을 때 순서대로 확인하세요.",
    steps: [
      "`plugins\\Geyser-Spigot\\config.yml` → `enable-custom-content: true` 확인.",
      "PC 리소스팩을 `리소스팩_자동변환.bat`(또는 AI 변환기)으로 `.mcpack`으로 변환해 `plugins\\Geyser-Spigot\\packs\\`에 복사합니다.",
      "AI 모드 변환기 결과의 `custom_mappings\\`(Geyser v2 매핑 JSON)를 `plugins\\Geyser-Spigot\\custom_mappings\\`에 넣고 서버를 재시작합니다.",
      "모바일 앱 → 설정 → 저장 공간 → 리소스 팩에서 Geyser가 보낸 팩을 켜고 다시 접속합니다.",
    ],
    commands: [
      { label: "packs 폴더 확인 (PowerShell)", code: "Get-ChildItem .\\server\\plugins\\Geyser-Spigot\\packs" },
      { label: "custom_mappings 목록", code: "Get-ChildItem .\\server\\plugins\\Geyser-Spigot\\custom_mappings" },
    ],
    keywords: ["커스텀 아이템", "종이", "네모", "보라 블록", "블랙 블록", "텍스처", "모델", "리소스팩", "mcpack", "packs", "custom_mappings", "매핑", "안 보임"],
  },
  {
    id: "geyser-extension",
    num: 10,
    cat: "mods",
    title: "Geyser Extension이 뭔지 / 어디에 넣는지",
    summary: "Geyser 전용 확장 `.jar`로, 모드(비-바닐라) 아이템을 Bedrock에 등록할 때 쓰는 공식 기능이에요.",
    cause: "원인·경로: Geyser Extension은 `GeyserDefineCustomItemsEvent`로 비-바닐라 아이템을 등록하는 Geyser 전용 확장입니다. AI 모드 변환기에서 출력 모드 `geyser-extension`(청크 E)을 고르면 `geyser_ext/extension.yml`과 `geyser_ext/src/main/java/com/geonhu/geyserext/*BridgeExtension.java` 스캐폴드를 만듭니다.",
    steps: [
      "결과 `geyser_ext\\` 폴더를 Java 21+로 빌드해 `.jar`를 만듭니다 (`extension.yml`과 클래스 포함).",
      "만든 jar를 **`server\\plugins\\Geyser-Spigot\\extensions\\`** 폴더에 넣습니다 (Geyser의 extensions 폴더, plugins 바로 아래가 아님!).",
      "`plugins\\Geyser-Spigot\\config.yml`의 `enable-custom-content: true`를 확인하고 서버를 재시작합니다.",
      "콘솔에서 확장 로드(`Loaded extension`)와 `GeyserDefineCustomItemsEvent` 등록 메시지를 확인합니다.",
    ],
    commands: [
      { label: "extensions 폴더 확인 (PowerShell)", code: "Get-ChildItem .\\server\\plugins\\Geyser-Spigot\\extensions" },
      { label: "extension.yml 예시 확인", code: "Get-Content .\\geyser_ext\\extension.yml" },
    ],
    keywords: ["geyser extension", "geyser 확장", "extension", "extensions", "extension.yml", "geyserext", "custom items", "비바닐라", "모드 아이템", "chunk e", "청크 e", "jar"],
  },
  {
    id: "bedrockbundler",
    num: 11,
    cat: "mods",
    title: "BedrockBundler가 뭔지 / 언제 쓰는지 (Nexo/ItemsAdder)",
    summary: "Nexo·ItemsAdder로 만든 Java 리소스팩을 Bedrock 팩 + Geyser 매핑으로 서버에서 자동 변환해 주는 플러그인(베타)이에요.",
    cause: "원인·경로: 직접 리소스팩·매핑을 손으로 옮기지 않고, **Nexo 1.29+ 또는 ItemsAdder 4.0.x** 서버에서 자동 연동할 때 쓰는 선택 기능입니다. 요구 사항: **Java 21+ · Paper 1.21.4+ · Geyser 2.11.0+**. 베타라서 꼭 서버 백업 후 시도하세요.",
    steps: [
      "`server\\plugins\\` 폴더에 `BedrockBundler.jar`를 Nexo/ItemsAdder·Geyser-Spigot과 나란히 넣습니다.",
      "`plugins\\Geyser-Spigot\\config.yml`에 `enable-custom-content: true`가 켜져 있는지 확인합니다.",
      "서버를 시작하면 BedrockBundler가 확장을 `plugins\\Geyser-Spigot\\extensions\\`에 자동 설치합니다.",
      "인게임/콘솔에서 `/bedrockbundler`(줄임 `/bb`)로 상태를 확인합니다. AI 변환 리포트의 `analysis_blueprint.json > integrations.bedrockbundler`에도 안내가 기록됩니다.",
    ],
    commands: [
      { label: "Java 버전 확인 (요구: 21+)", code: "java -version" },
      { label: "plugins 폴더 확인", code: "Get-ChildItem .\\server\\plugins | Select-Object Name" },
    ],
    keywords: ["bedrockbundler", "bedrock bundler", "nexo", "itemsadder", "아이템애더", "넥소", "베드락번들러", "자동 변환", "베타", "확장"],
  },
  {
    id: "profanity-block",
    num: 12,
    cat: "files",
    title: "서버 이름·MOTD·링크 이름 비속어 차단으로 다운로드 막힐 때",
    summary: "서버 이름·MOTD(소개 문구)·링크 이름(초대 주소·도메인)에 비속어·은어·가족 지칭/패드립이나 우회 결합 표현이 들어가면 패키지 다운로드·초대 링크가 막힌 상태예요.",
    cause: "원인·경로: 웹 앱(`App.tsx`)·대시보드(`viewer.py`)·변환기(`mod_converter.py`)에 걸린 강제 차단 필터가 서버 이름·MOTD·링크 이름(공개 주소)·`server.properties` override를 검사합니다. 빨간 배너에 `부적절한 표현(비속어·은어·혐오·가족 지칭/패드립 및 우회 결합 표현)은 서버 이름·소개 문구·링크 이름에 사용할 수 없습니다.`와 감지 단어가 뜹니다.",
    steps: [
      "빨간 배너에 표시된 **감지 단어**를 확인합니다 (영문 leet·초성 변형·`OH비` 같은 한영 결합 우회도 감지됩니다).",
      "서버 빌더의 **서버 이름 / MOTD**, 모바일 초대의 **서버 주소(링크 이름)** 입력칸에서 그 단어를 지우고 순수한 이름으로 바꿉니다. `server.properties` override를 직접 쓴 경우 `motd=`·`server-name=` 줄도 함께 고칩니다.",
      "다시 `서버 팩 다운로드`를 눌러 2단계 안내 모달이 열리는지 확인합니다. 대시보드에서 막히면 같은 방식으로 고친 뒤 다시 저장·빌드하세요.",
    ],
    commands: [
    ],
    keywords: ["비속어", "욕설", "패드립", "가족", "motd", "서버 이름", "링크 이름", "서버 주소", "차단", "다운로드 안됨", "필터", "profanity", "검열", "문구"],
  },
  {
    id: "zip-differences",
    num: 13,
    cat: "files",
    title: "CrossPlay_Extras_v12.5.zip vs AllInOne vs 맞춤 ZIP 차이",
    summary: "세 가지 ZIP의 역할이 달라서, 뭘 받아야 할지 헷갈릴 때 보는 표예요. ⭐ 가장 추천은 풀 패키지(Windows/Linux AllInOne)입니다.",
    cause: "역할 구분: **맞춤 ZIP**(`<서버이름>-crossplay-pack.zip`)은 내가 입력한 서버 이름·포트·MOTD가 들어간 기본 설정 + 자동 설치 런처. **PaperMC_PC_AllInOne_v12.5.zip**(🪟 Windows용 · .bat)은 서버 팩 83개 파일 전체(변환기·대시보드·설명서 포함)를 한 번에 담은 통합본이고, **PaperMC_Linux_AllInOne_v12.5.zip**(🐧 Linux용 · .sh)은 같은 83개 중 Windows 전용 .bat/.ps1/.github 를 뺀 66개 파일입니다. **CrossPlay_Extras_v12.5.zip**은 맞춤 ZIP만 받은 분을 위한 **부가 기능 전용**(대시보드·APK·JAR·변환기·설명서·sandbox_builder 등 77개 파일)으로, AllInOne을 이미 받았다면 필요 없습니다.",
    steps: [
      "처음이면 **⭐ 가장 추천 — PaperMC_PC_AllInOne_v12.5.zip**(🪟 Windows용) 또는 **PaperMC_Linux_AllInOne_v12.5.zip**(🐧 Linux용) 하나만 받아 압축을 풉니다.",
      "웹에서 **맞춤 ZIP**만 받았다면 같은 폴더에 **CrossPlay_Extras_v12.5.zip**을 풀어 덮어쓰기(모두 예)로 합칩니다.",
      "휴대폰 리모컨은 별도로 **PaperMC_Remote_v12.5.1.apk**를, 서버 플러그인만 원하면 **ModConverterPlugin-1.0.0.jar**를 받습니다.",
    ],
    commands: [
      { label: "받은 폴더의 파일 구성 확인 (PowerShell)", code: "Get-ChildItem | Select-Object Name, Length" },
    ],
    keywords: ["extras", "allinone", "맞춤 zip", "차이", "비교", "zip", "CrossPlay_Extras_v12.5.zip", "PaperMC_PC_AllInOne_v12.5.zip", "어떤거", "뭘 받아야", "다운로드"],
  },
  {
    id: "bat-korean-powershell",
    num: 14,
    cat: "setup",
    title: ".bat 실행 시 한글 깨짐 / PowerShell 실행 정책 오류",
    summary: "검은 창의 한글이 깨지거나 '이 시스템에서 스크립트를 실행할 수 없습니다' 오류가 뜨는 상태예요.",
    cause: "원인·경로: ① zip **안에서** 바로 더블클릭하면 임시 폴더에서 실행돼 일부 파일이 사라지거나 글자가 깨집니다. ② `.bat`은 순수 ASCII + CRLF + `chcp 65001 >nul`로 만들어 한글 Windows CP949에서도 줄이 밀리지 않습니다(콘솔 안내는 영어로 표시). 콘솔 글꼴이 깨져 보이면 창 제목 우클릭 → 속성 → 글꼴을 바꿉니다. ③ PowerShell 실행 정책이 `Restricted`면 `start_server.ps1` 실행이 거부됩니다.",
    steps: [
      "zip을 **C:\\mc_server 같은 일반 폴더에 완전히 풀고** 그 폴더에서 실행합니다.",
      "검은 창 글자가 깨지면 창 제목 우클릭 → 속성 → 글꼴을 `굴림체` 또는 `맑은 고딕`으로 바꾸고 `start_all.bat`을 다시 실행합니다.",
      "PowerShell 정책 오류가 나면 관리자 PowerShell에서 아래 한 줄로 허용(현재 사용자만)하고 다시 실행합니다.",
      "대시보드·설명서 HTML이 깨진 글자로 보이면 브라우저에서 F5 새로고침합니다.",
    ],
    commands: [
      { label: "PowerShell 실행 정책 허용 (현재 사용자만)", code: "Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned -Force" },
      { label: "현재 실행 정책 확인", code: "Get-ExecutionPolicy -List" },
    ],
    keywords: ["bat", "한글", "깨짐", "글자", "인코딩", "powershell", "실행 정책", "executionpolicy", "restricted", "스크립트를 실행할 수 없습니다", "chcp", "65001", "cmd"],
  },
  {
    id: "ollama-connection",
    num: 15,
    cat: "ai",
    title: "PC Ollama 연결 실패 (localhost:11434, 모델 안 뜸)",
    summary: "로컬 LLM(Ollama)이 실행 중이 아니거나 주소/모델 감지가 안 되는 상태예요.",
    cause: "원인·경로: `mod_converter.py`·`sandbox_builder.py`의 `--ai-provider ollama`는 기본 주소 `http://127.0.0.1:11434`의 `/api/ps` → `/api/tags` → `/v1/models` 순서로 실행 중인 모델을 자동 감지합니다. Ollama 앱이 꺼져 있거나, 다른 PC에 있는데 `localhost`로 부르거나, 모델을 아직 안 받았을 때 실패합니다.",
    steps: [
      "PC에서 Ollama를 실행합니다 (Windows는 작업 표시줄의 Ollama 아이콘, 또는 `ollama serve`).",
      "`ollama list`로 설치된 모델을 확인하고, 없으면 `ollama pull llama3.1:8b`처럼 하나 받습니다.",
      "`http://127.0.0.1:11434/api/tags`가 응답하는지 확인합니다. 다른 PC라면 `--ai-base-url http://PC주소:11434` 또는 환경 변수 `OLLAMA_BASE_URL`을 씁니다.",
      "모델을 직접 지정하려면 `--ai-model <모델이름>`(예: `llama3.1:8b`)을 붙여 실행합니다.",
    ],
    commands: [
      { label: "Ollama 설치 모델 확인", code: "ollama list" },
      { label: "Ollama 응답 확인 (PowerShell)", code: "Invoke-RestMethod http://127.0.0.1:11434/api/tags" },
      { label: "변환기에서 Ollama 지정 예시", code: "python mod_converter.py --ai-rebuild --no-prompt --ai-provider ollama --ai-model llama3.1:8b" },
    ],
    keywords: ["ollama", "올라마", "로컬 llm", "11434", "localhost", "모델", "연결 실패", "안뜸", "api/ps", "api/tags", "llama"],
  },
  {
    id: "lmstudio-server",
    num: 16,
    cat: "ai",
    title: "LM Studio 로컬 서버 켜는 법 (localhost:1234)",
    summary: "LM Studio에서 Local Server를 켜면 OpenAI 호환 주소 `http://localhost:1234`로 로컬 AI를 쓸 수 있어요.",
    cause: "원인·경로: LM Studio는 기본적으로 서버가 꺼진 상태라서, 앱 안에서 **Developer/Local Server → Start**를 눌러야 `http://127.0.0.1:1234/v1/models`가 열립니다. 변환기는 `--ai-provider lmstudio`로 이 주소를 찾습니다.",
    steps: [
      "LM Studio를 열고 모델을 하나 받습니다 (Discover → 원하는 모델 Download).",
      "왼쪽 **Developer**(또는 Local Server) 탭 → 모델을 선택하고 **Load**, **Start Server**를 눌러 서버를 켭니다.",
      "`http://127.0.0.1:1234/v1/models` 응답을 확인하고, 변환기를 `--ai-provider lmstudio`로 실행합니다.",
      "다른 PC에서 쓸 때는 LM Studio 서버 설정에서 `Serve on Local Network`를 켜고 `--ai-base-url http://PC주소:1234/v1`을 지정합니다.",
    ],
    commands: [
      { label: "LM Studio API 확인 (PowerShell)", code: "Invoke-RestMethod http://127.0.0.1:1234/v1/models" },
      { label: "변환기에서 LM Studio 지정 예시", code: "python mod_converter.py --ai-rebuild --no-prompt --ai-provider lmstudio --ai-model local-model" },
    ],
    keywords: ["lm studio", "lmstudio", "로컬 서버", "1234", "localhost", "openai 호환", "모델 로드", "serve"],
  },
  {
    id: "api-key-env",
    num: 17,
    cat: "ai",
    title: "Claude/Gemini/DeepSeek/OpenAI API 키 환경 변수 설정법 (채팅/파일 노출 금지!)",
    summary: "유료 AI API를 쓰려면 키를 **환경 변수**로만 넣어야 하고, 채팅·파일·스크린샷에 적으면 절대 안 돼요.",
    cause: "원인·경로: `mod_converter.py`·`sandbox_builder.py`는 `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` 환경 변수만 읽습니다. 키를 코드·`.bat`·`config.yml`·채팅에 적으면 노출됩니다. 도구는 로그·리포트에서 키를 가리고, `javac`/`jar` 자식 프로세스에는 키를 넘기지 않습니다.",
    steps: [
      "발급 사이트에서 API 키를 만듭니다 (Anthropic Console / Google AI Studio / DeepSeek Platform / OpenAI Platform).",
      "PowerShell에서 아래처럼 현재 창에만 임시 설정하고 명령을 실행합니다 (창을 닫으면 사라짐).",
      "영구 설정은 Windows `설정 → 시스템 → 정보 → 고급 시스템 설정 → 환경 변수`에서 키 이름·값을 추가합니다. 공용 PC에서는 저장하지 마세요.",
      "키가 노출됐다면 발급 사이트에서 바로 **폐기(Revoke)**하고 새 키를 만드세요.",
    ],
    commands: [
      { label: "Claude 키 설정 (PowerShell · 여기에_키 자리에 실제 키)", code: "$env:ANTHROPIC_API_KEY=\"여기에_키\"" },
      { label: "Gemini 키 설정", code: "$env:GEMINI_API_KEY=\"여기에_키\"" },
      { label: "DeepSeek 키 설정", code: "$env:DEEPSEEK_API_KEY=\"여기에_키\"" },
      { label: "OpenAI 키 설정", code: "$env:OPENAI_API_KEY=\"여기에_키\"" },
      { label: "키 이름만 확인 (값은 출력하지 않음)", code: "Get-ChildItem Env: | Where-Object Name -match \"API_KEY|BASE_URL\" | Select-Object Name" },
    ],
    keywords: ["api key", "api키", "apikey", "anthropic", "claude", "gemini", "deepseek", "openai", "환경 변수", "env", "anthropic_api_key", "gemini_api_key", "deepseek_api_key", "openai_api_key", "키 노출", "보안"],
  },
  {
    id: "openai-compatible",
    num: 18,
    cat: "ai",
    title: "OpenRouter / Groq / vLLM 등 기타 OpenAI 호환 API 연결법",
    summary: "OpenAI 호환 API는 `OPENAI_API_KEY` + `OPENAI_BASE_URL` 두 환경 변수로 연결할 수 있어요.",
    cause: "원인·경로: 변환기의 `openai` 프로바이더는 키 `OPENAI_API_KEY`와 베이스 주소 `OPENAI_BASE_URL`(기본 `https://api.openai.com/v1`)을 읽습니다. OpenRouter·Groq·vLLM·Together 등은 주소만 바꿔 끼우면 됩니다. 로컬 vLLM은 키가 아무 문자열이어도 됩니다.",
    steps: [
      "서비스에서 OpenAI 호환 베이스 URL을 확인합니다 (예: OpenRouter `https://openrouter.ai/api/v1`, Groq `https://api.groq.com/openai/v1`, vLLM `http://127.0.0.1:8000/v1`).",
      "PowerShell에서 `OPENAI_API_KEY`와 `OPENAI_BASE_URL`을 설정합니다.",
      "`--ai-provider openai --ai-model <서비스_모델명>`으로 실행합니다. 모델 이름은 서비스의 `/models` 목록에서 확인하세요.",
      "주의: `OPENAI_BASE_URL`은 **https** 주소만 허용됩니다 (로컬 loopback http는 허용). SSRF 방지를 위해 사설 IP·이상한 주소는 거부됩니다.",
    ],
    commands: [
      { label: "OpenRouter 예시 (PowerShell)", code: "$env:OPENAI_API_KEY=\"여기에_키\"; $env:OPENAI_BASE_URL=\"https://openrouter.ai/api/v1\"; python mod_converter.py --ai-rebuild --no-prompt --ai-provider openai --ai-model \"openai/gpt-4o-mini\"" },
      { label: "로컬 vLLM 예시", code: "$env:OPENAI_API_KEY=\"dummy\"; $env:OPENAI_BASE_URL=\"http://127.0.0.1:8000/v1\"" },
    ],
    keywords: ["openrouter", "groq", "vllm", "together", "openai 호환", "openai base url", "openai_base_url", "compatible", "api", "연결"],
  },
  {
    id: "local-llm-why",
    num: 19,
    cat: "ai",
    title: "로컬 LLM이 API 키 없이 도는 이유 & no-cap(토큰 제한 없이) & .io/폰 앱 제한",
    summary: "Ollama·LM Studio는 내 PC 안에서 돌아 키가 필요 없고, 예산 auto(unlimited)면 출력 토큰 상한(max_tokens)과 12,000자 프롬프트 절단을 없앤 no-cap 모드로 돕니다. 웹사이트·폰 앱은 내 PC의 로컬 AI에 직접 닿을 수 없어요.",
    cause: "원인·구조: 로컬 LLM은 프로그램과 모델이 **내 PC 안**에서 계산되므로 요금(API 키) 대신 내 PC의 **RAM/VRAM**을 씁니다. 반면 공개 `.io` 웹사이트(브라우저)와 폰 앱은 **내 PC 안**의 `localhost:11434`/`localhost:1234`에 접근할 수 없고, 브라우저에서 Python `mod_converter.py`를 실행할 수도 없습니다. 웹 AI 탭은 명령어·안내·문서를 만들어 주는 정적 도우미입니다. 또한 로컬 LLM(ollama · lmstudio · 로컬 OpenAI 호환 URL)이고 예산이 `unlimited`(auto 는 로컬 LLM 이면 자동 unlimited)일 때는 **진짜 no-cap 모드**로, OpenAI 호환 `/v1/chat/completions` 에 `max_tokens` 를 아예 보내지 않거나 Ollama 네이티브 `/api` 는 `options.num_predict = -1` 로 출력 토큰 상한을 없애고 프롬프트도 12,000자로 자르지 않습니다. 실제 한계는 모델 컨텍스트 창(num_ctx)과 내 PC RAM/VRAM 이라, 넘기면 HTTP 400 `CONTEXT_LIMIT_EXCEEDED` 로 정직하게 멈춥니다. 유료/클라우드 API 는 auto 에서 기존처럼 유한 상한(max_tokens 8192 · 프롬프트 6,000자)을 유지합니다.",
    steps: [
      "로컬 AI 자동 수정은 **PC에서** `mod_converter.py`·`sandbox_builder.py`·`ModConverterPlugin`(같은 PC)으로 실행합니다.",
      "`.io` 웹 AI 탭은 실행 명령어를 만들어 복사하고, 실제 변환은 PC 콘솔에서 실행합니다.",
      "PC 메모리가 작으면 더 작은 모델(7B~8B급)을 고르거나 유료 API 키를 쓰는 것이 빠릅니다.",
      "폰만으로 변환할 수는 없으니, 미리 변환한 `output/<모드ID>/` 결과 ZIP을 받아 쓰는 방법을 씁니다 (항목 22).",
      "토큰 제한 없이 끝까지(로컬 LLM no-cap): 로컬 LLM + `--ai-budget auto` 만으로 기본 적용되며, 재시도까지 무제한으로 두려면 `--ai-max-retries 0`(같은 오류 3회 연속이면 `STALLED_IDENTICAL_ERROR` 로 안전 중단) · 프롬프트 무제한 `--ai-prompt-limit 0` · 상한 생략 `--ai-max-tokens 0` · 타임아웃 `--ai-timeout 1800` 을 붙입니다.",
    ],
    commands: [
      { label: "로컬 LLM no-cap — 끝까지 (Ollama · PC)", code: "python mod_converter.py --ai-rebuild --no-prompt --ai-provider ollama --ai-budget auto --ai-prompt-limit 0 --ai-max-retries 0 --ai-output-mode full" },
      { label: "샌드박스 빌더 no-cap (Ollama · 재시도 무제한)", code: "python sandbox_builder.py --source ./paper_bridge --ai-provider ollama --max-rounds 0 --ai-prompt-limit 0" },
      { label: "프롬프트만 늘리기 (예: 30,000자)", code: "python mod_converter.py --ai-rebuild --no-prompt --ai-provider ollama --ai-prompt-limit 30000" },
    ],
    keywords: ["로컬 llm", "api 키", "무료", "ollama", "lm studio", "localhost", "웹", ".io", "폰 앱", "안되는 이유", "ram", "vram", "브라우저", "정적", "no-cap", "노캡", "토큰 제한", "토큰제한", "max_tokens", "무제한", "num_predict", "stalled_identical_error", "context_limit_exceeded", "컨텍스트", "ai-max-retries", "ai-prompt-limit"],
  },
  {
    id: "stage1-why",
    num: 20,
    cat: "ai",
    title: "Stage 1 분석이 꼭 필요한 이유",
    summary: "AI가 코드를 고치기 전에 모드의 설계도를 먼저 읽어 '무엇을 얼마나 바꿀 수 있는지'를 알아내는 첫 단계예요.",
    cause: "원인·구조: Stage 1은 모드 `.jar`의 클래스·Mixin 수·아이콘/레시피 변환률을 분석해 `parity_score`(0~100%)를 계산하고 `analysis_blueprint.json`을 만듭니다. 이 설계도 없이 바로 코드를 쓰면 아이템 ID·리소스 경로를 잘못 맞춰 Bedrock에서 종이/네모로 보이거나 조용히 실패합니다.",
    steps: [
      "`python mod_converter.py --ai-rebuild --no-prompt --ai-output-mode full`처럼 **파이프라인을 켠 채(기본)** 실행합니다.",
      "결과 `analysis_blueprint.json`의 `parity_score`와 통합 항목을 먼저 확인합니다.",
      "90% 이상이면 청크 A~E(리소스팩·Geyser JSON·Bedrock JS·Paper Java·Geyser Extension)를 만들고, 90% 미만이면 약한 단계를 재시도(예산 `high`/`unlimited`, 더 강한 모델)합니다.",
      "Stage 1만 먼저 보고 싶으면 결과 폴더의 `파이프라인_검증리포트.txt`를 읽으면 됩니다.",
    ],
    commands: [
      { label: "전체 파이프라인 예시 (PC)", code: "python mod_converter.py --ai-rebuild --no-prompt --ai-output-mode full" },
      { label: "5단계 결과 리포트 보기 (PowerShell)", code: "Get-Content .\\bedrock_addons_out\\<모드ID>\\파이프라인_검증리포트.txt -Encoding UTF8" },
    ],
    keywords: ["stage 1", "스테이지 1", "분석", "파이프라인", "parity_score", "설계도", "blueprint", "왜", "필요한 이유", "5단계"],
  },
  {
    id: "unconvertible-stop",
    num: 21,
    cat: "mods",
    title: "무거운 모드(Mixin·3D 렌더링) UNCONVERTIBLE_STOP 떴을 때",
    summary: "자동 변환으로는 감당하기 어려운 무거운 모드라는 정직한 신호예요 — 억지로 성공한 척하지 않습니다.",
    cause: "원인·기준: Stage 1이 **Mixin 6개 이상**, 3D 모델/애니메이션·렌더링·엔진 개조·커스텀 AI 등을 감지하거나 `parity_score` 90% 미만·예산 상한 도달 시 `UNCONVERTIBLE_STOP`이 뜹니다. 이때 결과를 완성본으로 속이지 않고 **`[다시 시도 / 수동 전환 / 포기]`** 선택을 안내합니다.",
    steps: [
      "**다시 시도**: 토큰 예산을 `high` 또는 `unlimited`로 올리고 `--ai-strong-provider claude --ai-strong-model claude-sonnet-4-5`처럼 더 강한 모델을 지정해 재실행합니다.",
      "**수동 전환**: 결과 폴더의 `파이프라인_검증리포트.txt` → '수동 확인 필요 파일'을 보고 꼭 필요한 파일만 직접 구현합니다.",
      "**포기**: 자동 변환을 멈추고 Stage 1 자동 추출 결과(텍스처·언어·사운드·레시피)만 사용합니다. 원본 모드 제작자 허락 없이 결과물을 배포하면 저작권 문제가 될 수 있습니다.",
    ],
    commands: [
      { label: "다시 시도 — 강한 모델·무제한 예산 (PC)", code: "python mod_converter.py --ai-rebuild --no-prompt --ai-budget unlimited --ai-strong-provider claude --ai-strong-model claude-sonnet-4-5" },
      { label: "플러그인에서 다시 시도 예시", code: "/mc ai-rebuild my-mod-1.0.0.jar claude - unlimited full" },
      { label: "로컬 LLM no-cap으로 다시 시도 (PC)", code: "python mod_converter.py --ai-rebuild --no-prompt --ai-provider ollama --ai-budget unlimited --ai-prompt-limit 0 --ai-max-retries 0 --ai-output-mode full" },
    ],
    keywords: ["unconvertible_stop", "unconvertible", "무거운 모드", "mixin", "믹스인", "3d", "렌더링", "실패", "변환 불가", "다시 시도", "수동 전환", "포기", "parity_score", "no-cap", "무제한", "ai-max-retries"],
  },
  {
    id: "share-output",
    num: 22,
    cat: "files",
    title: "다른 PC/친구와 output/<모드ID>/ 결과 .zip 공유 방법",
    summary: "한 PC에서 변환한 결과를 ZIP으로 묶어 보내면, 친구는 AI 키나 Ollama 없이 바로 적용할 수 있어요.",
    cause: "원인·경로: 결과는 PC에서 `bedrock_addons_out\\<모드ID>\\`(플러그인은 `plugins\\ModConverter\\output\\<모드ID>\\`)에 생기고, AI 상세 초안은 그 안의 `ai_rebuild_draft\\`에 있습니다. 이 폴더 전체를 ZIP으로 묶어 보내면 됩니다. 단, 저작권 있는 모드 **원본 파일**은 함께 배포하면 안 됩니다.",
    steps: [
      "결과 폴더(`bedrock_addons_out\\<모드ID>\\`)를 통째로 `.zip`으로 압축합니다. 원본 모드 `.jar`는 빼세요.",
      "친구 PC에 같은 server-pack 구조를 풀고 `bedrock_addons_out\\`에 그 ZIP을 풀어 넣습니다.",
      "설명서대로 `.mcpack`은 `plugins\\Geyser-Spigot\\packs\\`, `custom_mappings\\`는 `plugins\\Geyser-Spigot\\custom_mappings\\`, 플러그인 jar는 `plugins\\`, Geyser Extension jar는 `plugins\\Geyser-Spigot\\extensions\\`에 둡니다.",
      "서버를 재시작하고 모바일에서 아이템이 보이는지 확인합니다. AI 키·Ollama 다시 분석은 필요 없습니다.",
    ],
    commands: [
      { label: "결과 폴더를 ZIP으로 묶기 (PowerShell)", code: "Compress-Archive -Path .\\bedrock_addons_out\\내모드ID\\* -DestinationPath .\\내모드ID-결과.zip -Force" },
      { label: "결과 폴더 목록", code: "Get-ChildItem .\\bedrock_addons_out\\<모드ID>\\ai_rebuild_draft" },
    ],
    keywords: ["공유", "결과물", "zip", "다른 pc", "친구", "output", "bedrock_addons_out", "ai_rebuild_draft", "복사", "옮기기", "저작권"],
  },
  {
    id: "sandbox-builder",
    num: 23,
    cat: "setup",
    title: "sandbox_builder.py (로컬 javac 자동 빌드·재수정 러너) 사용법",
    summary: "플러그인 소스 폴더를 안전한 임시 샌드박스에서 실제 JDK 17 `javac`로 컴파일하고, 오류가 나면 AI가 고쳐 다시 빌드해 `.jar`로 묶어 주는 로컬 도구예요.",
    cause: "원인·경로: `CrossPlay_Extras_v12.5.zip` 안의 **`sandbox_builder\\sandbox_builder.py`** + `사용법_왕초보.txt` + 샘플 `paper_bridge\\` 폴더. Python 표준 라이브러리만 쓰고(`pip install` 불필요), 준비물은 JDK 17+ / Python 3.9+ / (선택) Ollama·LM Studio·API 키. 소스 폴더 최상위에 `plugin.yml`이 있어야 합니다.",
    steps: [
      "압축을 푼 `sandbox_builder` 폴더에서 `python sandbox_builder.py --help`로 옵션을 확인합니다.",
      "샘플로 연습: `python sandbox_builder.py --source ./paper_bridge` → `sandbox_out\\PaperBridge-1.0.0\\dist\\PaperBridge-1.0.0.jar`와 `빌드_검증리포트.txt`가 생깁니다.",
      "내 플러그인: `plugin.yml`이 있는 내 폴더를 `--source ./내플러그인폴더`로 지정합니다. 컴파일 오류는 `--max-rounds`(기본 5)까지 AI가 고쳐 다시 컴파일합니다. `--max-rounds 0` 은 오류가 바뀌면 계속 재시도하고 같은 컴파일 오류가 3회 연속이면 `STALLED_IDENTICAL_ERROR` 로 안전 중단합니다.",
      "실제 Paper 서버 로드까지 확인하려면 `--smoke-server <paper.jar 경로>`를 붙입니다. 결과 `dist\\`의 jar를 서버 `plugins\\`에 넣으면 됩니다.",
    ],
    commands: [
      { label: "옵션 확인", code: "python sandbox_builder.py --help" },
      { label: "샘플 빌드", code: "python sandbox_builder.py --source ./paper_bridge" },
      { label: "Paper 로드 스모크까지", code: "python sandbox_builder.py --source ./paper_bridge --smoke-server <paper.jar 경로>" },
      { label: "로컬 LLM no-cap (재시도 무제한)", code: "python sandbox_builder.py --source ./paper_bridge --ai-provider ollama --max-rounds 0 --ai-prompt-limit 0" },
    ],
    keywords: ["sandbox_builder", "샌드박스", "javac", "컴파일", "자동 수정", "빌드", "러너", "jdk", "jar", "plugin.yml", "재수정", "max-rounds", "no-cap", "무제한", "stalled_identical_error"],
  },
  {
    id: "remote-apk",
    num: 24,
    cat: "mobile",
    title: "PaperMC_Remote_v12.5.1.apk 역할·QR/IP 연결 안 될 때",
    summary: "이 APK는 게임 접속 앱이 아니라, 폰에서 PC 서버 상태·접속자·백업을 원격으로 보고 관리하는 선택용 리모컨 앱이에요.",
    cause: "원인·경로: 폰의 `PaperMC_Remote_v12.5.1.apk`(v12.5.1)는 PC에서 켠 **`mobile_bridge.py`**(HTTP 8765 / UDP 8766, 6자리 PIN)에 연결합니다. 같은 Wi-Fi가 아니거나, 브리지를 안 켰거나, PC 방화벽이 8765를 막거나, PIN이 틀리면 연결되지 않습니다. 마크 게임은 공식 앱으로 접속합니다.",
    steps: [
      "PC에서 `모바일앱_실행.bat`(또는 `python mobile_bridge.py`)을 실행합니다. 콘솔에 주소 `http://192.168.x.x:8765`와 **6자리 PIN**이 표시됩니다.",
      "폰이 PC와 **같은 Wi-Fi**인지 확인하고, 앱의 Wi-Fi 탭에서 PC 자동 찾기 또는 IP·포트(8765)·PIN을 입력해 연결합니다 (딥링크 `mcremote://connect?host=...&port=8765&pin=...`도 가능).",
      "연결이 안 되면 PC 방화벽에서 TCP 8765·UDP 8766을 허용하고, PIN을 잊었으면 `모바일앱_실행.bat --reset-pin`으로 새 PIN을 받습니다.",
      "블루투스로 쓰려면 `블루투스_실행.bat`(RFCOMM 채널 4)을 켜고 앱에서 블루투스 탭으로 연결합니다.",
    ],
    commands: [
      { label: "모바일 브리지 실행", code: "python mobile_bridge.py" },
      { label: "PIN 재발급", code: "python mobile_bridge.py --reset-pin" },
      { label: "8765 포트 허용 (관리자 CMD)", code: "netsh advfirewall firewall add rule name=\"MC Remote 8765\" dir=in action=allow protocol=TCP localport=8765" },
    ],
    keywords: ["papermc_remote", "apk", "리모컨", "모바일 앱", "qr", "ip", "연결", "8765", "pin", "브리지", "mobile_bridge", "블루투스", "같은 wifi"],
  },
  {
    id: "html-in-github",
    num: 25,
    cat: "files",
    title: ".html 설명서 GitHub에서 코드로 보일 때 (.io로 여는 법!)",
    summary: "GitHub에서 `.html` 파일을 클릭하면 코드로 보이는데, `.io` 주소로 열면 웹 화면으로 바로 열려요.",
    cause: "원인·경로: GitHub 저장소 파일 화면은 `.html`을 **소스 코드**로 보여 줍니다. 브라우저로 렌더링하려면 GitHub Pages(`.io`) 주소나 내 PC에 내려받은 파일을 열어야 합니다. Pages 주소: `https://khk229241-art.github.io/crossplay-forge/guides/topic-guide.html` · `.../guides/auto-server-guide.html`.",
    steps: [
      "웹 앱 상단 **`☰` 메뉴** 또는 `ReleaseDownload`·`AI 모드 변환기` 탭의 **설명서 바로 열기** 버튼을 누르면 `.io` 웹 화면으로 바로 열립니다.",
      "직접 주소를 입력해도 됩니다: `https://khk229241-art.github.io/crossplay-forge/guides/topic-guide.html`",
      "오프라인에서는 다운로드한 `주제별 정리.html`을 더블클릭(또는 `가이드열기.bat`)하면 브라우저에서 열립니다.",
      "GitHub에서 코드 대신 화면으로 보고 싶으면 파일이 아니라 **Pages 링크**를 공유하세요.",
    ],
    commands: [
      { label: "Pages 설명서 주소 (주제별 정리)", code: "https://khk229241-art.github.io/crossplay-forge/guides/topic-guide.html" },
      { label: "Pages 설명서 주소 (자동 서버 가이드)", code: "https://khk229241-art.github.io/crossplay-forge/guides/auto-server-guide.html" },
    ],
    keywords: ["html", "github", "코드로 보임", "pages", ".io", "설명서", "열기", "topic-guide", "auto-server-guide", "주제별 정리", "링크"],
  },
  {
    id: "server-lag-memory",
    num: 26,
    cat: "setup",
    title: "서버 렉·메모리 부족 (OutOfMemoryError) / G1GC 램 설정",
    summary: "서버가 무겁거나 메모리가 모자라 `OutOfMemoryError`가 뜨는 상태예요 — 시야 거리와 램 설정을 함께 낮추고 조정합니다.",
    cause: "원인·경로: `start_server.ps1`은 PC의 전체 RAM·가용 RAM·CPU 코어를 감지해 **Aikar's Flags(G1GC)**와 `-Xms/-Xmx`를 자동으로 맞춥니다. 램이 부족하면 `java.lang.OutOfMemoryError: Java heap space` 또는 `GC overhead limit exceeded`가 나고, 모드·플러그인이 많거나 시야 거리가 크면 더 심해집니다.",
    steps: [
      "웹 앱 **최적화 · 절전** 탭에서 '24시간 저전력 · 홈서버 모드' 또는 '저사양 노트북 · 튕김 방지 모드' 프리셋을 적용하거나, **서버 빌더**에서 시야 거리(8~10)·시뮬레이션 거리를 줄여 ZIP을 다시 만듭니다.",
      "PC 전체 램의 50% 이상은 OS·브라우저용으로 남기고 `-Xmx`를 조정합니다. `start_server.ps1`의 자동 조정을 쓰면 보통 이 범위로 맞춰 줍니다.",
      "서버를 끄고 `server\\logs\\latest.log`에서 `Can't keep up`·`OutOfMemoryError` 시점을 확인한 뒤, 무거운 플러그인/모드를 하나씩 빼서 원인을 찾습니다.",
      "32비트 Java를 쓰면 2GB 넘게 못 줍니다 — **64비트 Java 21**인지 꼭 확인하세요.",
    ],
    commands: [
      { label: "직접 실행 예시 (G1GC + 4GB, 64비트 Java 21)", code: "java -Xms4G -Xmx4G -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -jar server.jar nogui" },
      { label: "메모리 관련 로그 검색 (PowerShell)", code: "Select-String -Path .\\server\\logs\\latest.log -Pattern \"OutOfMemory|Can't keep up|GC overhead\"" },
    ],
    keywords: ["렉", "메모리", "outofmemory", "outofmemoryerror", "g1gc", "aikar", "xmx", "xms", "램", "heap", "최적화", "느려짐", "gc"],
  },
  {
    id: "backups",
    num: 27,
    cat: "files",
    title: "백업 위치·복구 방법 (backups/)",
    summary: "월드 백업은 `backups\\` 폴더에 쌓이고, 복원은 반드시 서버를 끈 상태에서 대시보드로 해요.",
    cause: "원인·경로: 대시보드 백업은 `backups\\world_backup_날짜.zip`(최신 7개 유지), 휴대폰 백업은 `world_mobile_`(5개), 블루투스는 `world_bt_`(5개)로 쌓입니다. 복원 전 현재 월드는 `server\\world_before_restore\\`에 자동 보관됩니다.",
    steps: [
      "플러그인·버전을 바꾸기 전에 대시보드 **`[💾 백업]` → `[💾 지금 즉시 백업 생성]`**을 누릅니다 (서버가 켜져 있어도 안내에 따라 처리).",
      "복원은 대시보드 **`[💾 백업]`**에서 원하는 백업의 **`[이 백업으로 복원]`**을 누릅니다. 서버가 반드시 안전 종료된 상태여야 합니다.",
      "파일로 직접 복구할 때는 서버를 끄고 `backups\\world_backup_....zip`을 풀어 `server\\world\\`에 덮어씁니다 (먼저 현재 `world`를 다른 이름으로 백업해 두세요).",
      "백업 zip에는 월드가 들어 있으니 남에게 공유하지 마세요 (`oracle_config.bat`·SSH 키처럼 비밀이 든 파일도 공유 금지).",
    ],
    commands: [
      { label: "백업 목록 보기 (PowerShell)", code: "Get-ChildItem .\\backups | Sort-Object LastWriteTime -Descending | Select-Object -First 10 Name, Length, LastWriteTime" },
      { label: "백업 zip을 server 폴더에 풀기 (서버 꺼진 상태)", code: "Expand-Archive -Path .\\backups\\world_backup_2026-12-23.zip -DestinationPath .\\server\\ -Force" },
    ],
    keywords: ["백업", "복구", "백업 위치", "backups", "world_backup", "restore", "복원", "월드", "월드 백업", "실수로 지움"],
  },
  {
    id: "plugin-vs-mod-jar",
    num: 28,
    cat: "mods",
    title: "플러그인 .jar vs 모드 .jar 헷갈릴 때",
    summary: "겉은 똑같은 `.jar`지만 플러그인은 서버용, 모드는 클라이언트(게임)용이라 넣는 곳과 동작 방식이 달라요.",
    cause: "원인·구분: **플러그인**은 Paper 서버 안에서만 돌고 `server\\plugins\\`에 넣습니다 (예: Geyser-Spigot, Floodgate, ViaVersion, ModConverterPlugin — `plugin.yml` 포함). **모드**는 플레이어의 게임(클라이언트)에 넣어야 하고, 서버에도 같은 모드를 넣어야 하는 경우가 많습니다 (예: `server-pack\\java_mods\\`의 PC 모드, Nexo·ItemsAdder·Fabric/Forge/NeoForge 모드). jar 안에 `plugin.yml`이 있으면 플러그인, `fabric.mod.json`·`mods.toml`·`META-INF/mods.toml`이 있으면 모드입니다.",
    steps: [
      "`.jar` 파일을 마우스 우클릭 → 압축 열기(또는 반디집)로 안을 보거나, 아래 PowerShell 명령으로 안의 파일 이름을 확인합니다.",
      "`plugin.yml`이 보이면 → **플러그인**: `server\\plugins\\`에 넣고 서버만 재시작합니다.",
      "`fabric.mod.json` / `mods.toml` / `quilt.mod.json`이 보이면 → **모드**: 게임 클라이언트의 `mods` 폴더에 넣고, 서버 호환이 필요하면 변환기(AI 모드 변환기)로 변환하거나 서버용 대체 플러그인을 찾습니다.",
      "모드는 서버 `plugins\\`에 넣어도 로드되지 않습니다 — 콘솔에 아무것도 안 뜨면 jar 종류부터 확인하세요.",
    ],
    commands: [
      { label: "jar 안의 plugin.yml/mods.toml 확인 (PowerShell)", code: "Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead((Resolve-Path .\\내파일.jar)); $z.Entries | Where-Object {$_.Name -match 'plugin.yml|mods.toml|fabric.mod.json|quilt.mod.json'} | Select-Object FullName; $z.Dispose()" },
    ],
    keywords: ["플러그인", "모드", "jar", "차이", "plugin.yml", "fabric.mod.json", "mods.toml", "plugins", "mods", "헷갈", "어디에 넣어"],
  },
];
