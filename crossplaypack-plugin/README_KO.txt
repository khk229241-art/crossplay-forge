===============================================================================
  CrossPlayPackPlugin v1.0.0  +  CrossPlayPack_Bedrock.mcpack  사용 설명서
  대상: Paper 1.21.1 (Java 21) · PC(Java)와 모바일(Bedrock/Geyser) 크로스플레이
===============================================================================

■ 1. 이게 뭔가요?
  모드 없이 Paper 서버 플러그인 하나만 넣으면, PC와 모바일(Bedrock) 양쪽에서
  똑같이 쓸 수 있는 기능 5가지를 더해 줍니다.

    (1) 커스텀 무기 3종 (번개 검 · 질풍 단검 · 치유 지팡이)
    (2) 이동 편의 (홈 · 스폰 · TPA)
    (3) 경제 & 상점 (지갑 · 송금 · 상점 GUI)
    (4) 모바일 친화 통합 메뉴 (/menu)
    (5) 일일 퀘스트 & 미니 보스

  ▶ 기능은 전부 선택식입니다.
     config.yml 의 features 섹션에서 원하는 것만 true/false 로 켜고 끌 수 있고,
     게임 안에서 OP가 /cpp toggle <기능> on|off 로 즉시 바꿀 수도 있습니다.

  ※ 모바일 터치(마우스·키보드 없는 환경) 기준으로 조작을 설계했습니다.
     Shift·우클릭·F키·Q키·숫자키·더블클릭·드래그가 필요 없습니다. (5번 항목 참고)


■ 2. 설치 방법 (PC 서버)
  1) 서버를 완전히 끕니다.
  2) CrossPlayPackPlugin-1.0.0.jar 파일을 서버의 plugins/ 폴더에 넣습니다.
  3) 서버를 시작합니다. (Paper 1.21.1, Java 21)
     - 시작 로그에 아래처럼 뜨면 정상입니다.
       [CrossPlayPackPlugin] CrossPlayPackPlugin v1.0.0 활성화 완료. 기능 상태: {...}
     - plugins/CrossPlayPackPlugin/ 안에 config.yml 이 자동 생성됩니다.
       (balances.yml · homes.yml · quests.yml 은 해당 기능이 처음 쓰일 때 저장됩니다.)
  4) 설정을 바꿨다면 서버 콘솔 또는 OP가 /cpp reload (또는 게임 안 /cpp toggle)로 반영합니다.

  ▶ 필수 설치 파일: CrossPlayPackPlugin-1.0.0.jar
  ▶ 선택 설치 파일: CrossPlayPack_Bedrock.mcpack (아래 3번)
  ▶ 외부 의존성: 없음 (Adventure는 Paper 내장). Floodgate/Geyser는 선택(softdepend).


■ 3. 베드락 리소스팩 (CrossPlayPack_Bedrock.mcpack) 설치
  1) CrossPlayPack_Bedrock.mcpack 파일을 Geyser의 packs 폴더에 복사합니다.
       예) plugins/Geyser-Spigot/packs/CrossPlayPack_Bedrock.mcpack
  2) 서버 재시작 또는 /geyser reload 로 Geyser가 팩을 읽게 합니다.
  3) 모바일 마인크래프트로 접속하면 서버 리소스팩(CrossPlayPack)이 내려옵니다.

  ▶ 팩 구성
     - manifest.json (format_version 2, 고유 UUID 2개, version [1,0,0])
     - pack_icon.png (128x128)
     - textures/items/thunder_blade.png   (32x32 픽셀아트)
     - textures/items/gale_dagger.png     (32x32 픽셀아트)
     - textures/items/healing_staff.png   (32x32 픽셀아트)
     - textures/item_texture.json  (cpp_thunder_blade / cpp_gale_dagger / cpp_healing_staff)
     - texts/ko_KR.lang · texts/en_US.lang

  ★ 솔직히 말씀드리면 (중요)
     - 이 팩은 텍스처·매니페스트·이름 번역을 담은 "유효한 베드락 리소스팩"입니다.
     - 하지만 플러그인이 주는 아이템은 Java 쪽 CustomModelData(12001~12003) + PDC 방식이라,
       Bedrock에서 그 아이템이 "커스텀 텍스처로" 보이려면 Geyser의 custom item 매핑
       (Java CustomModelData ↔ Bedrock item identifier) 설정이 추가로 맞춰져 있어야 합니다.
       이 매핑은 Geyser 버전마다 설정 형식이 달라서 이 패키지에는 넣지 않았습니다.
       Geyser 공식 문서의 custom items / custom mappings 항목을 참고해 주세요.
     - 매핑이 없어도 Bedrock 플레이어는 같은 아이템을 바닐라 기본 외형(예: 네더라이트 검)으로
       정상 사용할 수 있습니다. 기능은 그대로 동작합니다.
     - 실제 모바일 실기기에서 이 팩의 텍스처 로딩·표시는 이 환경에서 검증하지 못했습니다(8번 항목).


■ 4. 명령어 한눈에 보기
  [누구나]
    /menu                         통합 메뉴 (PC=인벤토리 GUI / Bedrock=Floodgate 폼 우선)
    /shop                         상점 (단일 탭: 구매 모드 / 판매 모드 전환)
    /quest                        일일 퀘스트 현황
    /quest claim <hunter|artisan|slayer>   퀘스트 보상 수령 (자동 수령이 기본 ON)
    /sethome [이름]               현재 위치를 홈으로 저장 (기본 이름 home, 최대 3개)
    /home [이름]                  저장한 홈으로 이동
    /delhome [이름]               홈 삭제
    /spawn                        월드 스폰으로 이동
    /tpa                          친구 선택 화면 열기 (온라인 플레이어 목록에서 1탭!)
    /tpa <플레이어>               바로 텔레포트 요청 (요청은 60초 후 만료)
    /tpaccept [플레이어]          요청 수락
    /tpdeny [플레이어]            요청 거절
    /wallet  (별칭: /돈, /money)  내 지갑 잔액 확인
    /pay <플레이어> <금액>        코인 보내기
    /cpp use                      손에 든 커스텀 무기 스킬 발동 (모바일 터치 폴백 · 누구나)
    /cpp help                     도움말

  [OP 전용 · 권한 cpp.admin]
    /cpp give <thunder|gale|heal> [플레이어] [수량 1~64]
                                  커스텀 무기 지급
                                  예) /cpp give thunder        (내 손에 번개 검 1개)
                                      /cpp give heal Steve 1   (Steve에게 치유 지팡이)
    /boss spawn <zombie|skeleton> 미니 보스 소환 (BossBar 체력 표시)
    /cpp toggle <기능> on|off     기능 켜기/끄기 (config.yml 저장 + 즉시 반영)
    /cpp features                 현재 기능 ON/OFF 목록
    /cpp reload                   config.yml 다시 읽기


■ 5. 모바일(베드락 터치) 상호작용 호환성 점검 표
  "마우스·키보드가 없는 모바일 마인크래프트" 기준으로 모든 상호작용을 점검했습니다.

  ┌──────────────────┬────────────────────────────────────────────┬──────────┬──────────────────────────────┐
  │ 기능             │ 모바일 터치 조작                           │ 터치 호환│ 비고                         │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 번개 검          │ ① 적을 탭해서 공격(타격)                   │ OK       │ 추가 피해는 항상, 번개 연출은│
  │                  │ ② 무기를 길게 눌러 '사용'                  │          │ 8초 쿨다운. Shift/F/Q 불필요│
  │                  │ ③ /menu → 「손에 든 무기 스킬 발동」 버튼  │          │                              │
  │                  │ ④ /cpp use                                 │          │                              │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 질풍 단검        │ ① 핫바에서 단검 선택(착용)                 │ OK       │ 짧은 신속 효과(신속 II 5초)  │
  │                  │ ② 무기를 길게 눌러 사용                    │          │ 쿨다운 12초                  │
  │                  │ ③ /menu 스킬 버튼 또는 /cpp use            │          │ 숫자키 핫바 전환은 Bedrock   │
  │                  │                                            │          │ 하단 핫바를 손가락으로 탭    │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 치유 지팡이      │ ① 무기를 길게 눌러 사용                    │ OK       │ 반경 5블록 내 자신·아군 회복 │
  │                  │ ② /menu 스킬 버튼 또는 /cpp use            │          │ (+8), 쿨다운 15초            │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 스킬 안내/쿨다운 │ 화면 아래 ActionBar + 소리 + 파티클       │ OK       │ 채팅 도배 없음               │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 상점 /shop       │ 상단 [구매]/[판매] 버튼을 1탭해 모드 전환  │ OK       │ Shift+클릭·우클릭·드래그     │
  │                  │ → 상품을 1탭하면 현재 모드대로 구매/판매   │          │ 전부 제거. 클릭 종류와 무관  │
  │                  │                                            │          │ 하게 단일 탭만으로 동작      │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 통합 메뉴 /menu  │ Bedrock: Floodgate SimpleForm 큰 버튼 1탭  │ 설계 OK  │ SimpleForm 실패 시 → 단일 탭 │
  │                  │ PC: 아이콘 1탭                             │ (실기기 │ GUI 폴백 → 그래도 실패 시   │
  │                  │                                            │ 미확인)  │ 채팅 클릭 버튼 폴백          │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 친구에게 이동    │ /tpa (인자 없음) 또는 /menu → 「친구에게   │ OK       │ 긴 닉네임·Floodgate '.' 접두사│
  │ (TPA)            │ 이동 (TPA)」 → 친구 버튼/머리 1탭          │          │ 타이핑 불필요. '.닉네임' 과   │
  │                  │                                            │          │ '닉네임' 둘 다 매칭          │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 홈 / 스폰        │ /home · /spawn 또는 /menu 버튼 1탭         │ OK       │ 짧은 명령어 + 메뉴 버튼 제공 │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 지갑 / 송금      │ /wallet(/돈) · /pay <플레이어> <금액>      │ OK       │ 닉네임은 접두사 무시 매칭     │
  │                  │                                            │          │ 잔액은 메뉴의 지갑 버튼으로도 │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 퀘스트 /quest    │ /quest 로 현황 확인. 자동 수령이 기본 ON   │ 주의     │ 수동 수령 모드일 때 채팅의   │
  │                  │ 수동 모드: /quest claim hunter 등 짧게 입력│          │ 클릭 버튼이 안 되면 짧은 id  │
  │                  │                                            │          │ (hunter/artisan/slayer) 입력  │
  ├──────────────────┼────────────────────────────────────────────┼──────────┼──────────────────────────────┤
  │ 미니 보스 /boss  │ OP가 /menu → 미니보스 버튼 1탭, 또는       │ OK       │ 채팅 타이핑 최소화            │
  │                  │ /boss spawn zombie                         │          │                              │
  └──────────────────┴────────────────────────────────────────────┴──────────┴──────────────────────────────┘

  ▶ 없앤 조작들: Shift+좌클릭, Shift+우클릭, 우클릭 분기(상점), F키(양손 스왑),
     Q키(드롭), 숫자키 핫바 전환 의존, 더블클릭, 드래그(인벤토리 GUI 드래그 차단).
  ▶ 상점은 "지금 모드가 구매면 탭=구매, 판매면 탭=판매" 방식이라 실수로 다른 동작이
     섞이지 않습니다. 모드 전환은 상단 탭 버튼 1탭.
  ▶ Floodgate Bedrock 플레이어는 /menu 진입 시 SimpleForm(큰 버튼)을 먼저 시도하고,
     호출에 실패하면 단일 탭 인벤토리 GUI → 그래도 실패하면 채팅 클릭 버튼 순으로 내려갑니다.
  ▶ Floodgate 접두사 '.' 처리: 명령어 인자·탭 완성·TPA 목록·송금에서
     '.Steve' 와 'Steve' 를 같은 사람으로 매칭합니다. (대소문자 무시, 부분 일치는 안 함)
  ▶ 숫자키로만 핫바를 바꾸는 조작은 요구하지 않습니다. Bedrock에서는 하단 핫바를
     손가락으로 탭해 무기를 고르면 됩니다(질풍 단검은 선택 시 자동 발동).
  ▶ 무기를 바꾸거나 /menu 버튼을 쓰는 동안에도 채팅 명령어는 모두 짧은 영문이며,
     메뉴 버튼이 같은 명령을 대신 실행해 줍니다.


■ 6. 기능 선택(토글) 방법
  config.yml 맨 위의 features 섹션이 기능 스위치입니다. 기본값은 모두 true(켜짐).

    features:
      custom-items: true    # 번개 검 / 질풍 단검 / 치유 지팡이 + /cpp give
      teleport: true        # /sethome /home /delhome /spawn /tpa /tpaccept /tpdeny
      economy-shop: true    # /wallet(/돈) /pay /shop 및 상점 GUI
      mobile-menu: true     # /menu (PC GUI + 모바일 Floodgate SimpleForm)
      quests: true          # /quest 일일 처치 퀘스트
      boss: true            # /boss spawn 미니 보스

  ① 파일 편집: 원하는 기능만 false 로 바꾸고 저장 → /cpp reload (또는 재시작)
  ② 게임 안에서 즉시: OP가
       /cpp toggle <기능> on|off     예) /cpp toggle boss off
       /cpp features                 현재 ON/OFF 목록 확인
     → config.yml 에 저장되고 바로 적용됩니다. 재시작 후에도 유지됩니다.

  ┌────────────────┬────────────────────────────────────────────────────────────┐
  │ 기능 키        │ false 로 끄면                                               │
  ├────────────────┼────────────────────────────────────────────────────────────┤
  │ custom-items   │ /cpp give 불가 · 무기 3종 스킬 발동 중지 · 상점에서 커스텀   │
  │                │ 무기 항목 숨김 · 메뉴의 「스킬 발동」 버튼 숨김 · 장인 퀘스트는  │
  │                │ 진행되지 않음                                               │
  │ teleport       │ /sethome /home /delhome /spawn /tpa /tpaccept /tpdeny 사용  │
  │                │ 불가 안내 · 메뉴/모바일 폼에서 이동 항목 숨김               │
  │ economy-shop   │ /wallet(/돈) /pay /shop 사용 불가 안내 · 상점 전체 숨김      │
  │                │ · 메뉴에서 상점/지갑 버튼 숨김                              │
  │ mobile-menu    │ /menu 사용 불가 안내                                        │
  │ quests         │ /quest 사용 불가 안내 · 처치해도 퀘스트 진행 안 됨          │
  │ boss           │ /boss spawn 불가 안내 · 메뉴의 미니보스 버튼 숨김           │
  │                │ (이미 소환된 보스의 BossBar 정리·보상 처리는 계속 동작)     │
  └────────────────┴────────────────────────────────────────────────────────────┘
  ▶ 꺼진 기능의 명령을 쓰면 "이 기능(키)은 지금 꺼져 있습니다. /cpp toggle 키 on" 안내가 나옵니다.
  ▶ 꺼진 기능의 남은 상점 GUI 창이 열려 있었다면, 탭할 때 꺼짐 안내 후 창을 닫습니다.


■ 7. 커스텀 무기 자세히
  [번개 검]  기본 재질: 네더라이트 검 · CustomModelData 12001
    - 적을 때리면 추가 피해 +6 (항상)
    - 8초 쿨다운마다 번개 연출(실제 화재 없음: strikeLightningEffect) + 추가 피해
    - 적이 없을 때 사용하면 "8블록 내 대상 없음" 안내 (쿨다운 소모 없음)
  [질풍 단검] 기본 재질: 철 검 · CustomModelData 12002
    - 손에 들거나(핫바 선택) 사용하면 12초 쿨다운로 신속 II 5초
  [치유 지팡이] 기본 재질: 블레이즈 막대 · CustomModelData 12003
    - 사용하면 15초 쿨다운로 반경 5블록 내 자신·아군 체력 +8 (최대 체력까지)
  * 세 무기 모두 PDC(PersistentDataContainer)로 식별하며, 일반 아이템을 바꿔치기해도
    커스텀 능력은 발동하지 않습니다.
  * 아이템은 "파괴 불가(unbreakable)"이며, 상점에서 판매할 때도 PDC 가 같은 것만 인식합니다.
  * 무기 수치는 config.yml 의 items / cooldowns 섹션에서 조절할 수 있습니다.


■ 8. 검증 결과 (정직 보고)

  [실제로 확인한 것 — 통과]
    ✔ JDK 21 · Paper API 1.21.1 로 컴파일 성공 (경고 0, 오류 0)
    ✔ CrossPlayPackPlugin-1.0.0.jar 생성, jar 안에 plugin.yml · config.yml · 클래스 포함
    ✔ 단위 테스트 168개 전부 통과
        - 경제: 음수/0/소수/문자/오버플로 입력 거부, 상한·일일 한도·잔액 부족·자기 송금 거부
        - 쿨다운: 남은 시간·만료·다른 기능/플레이어 독립
        - TPA: 60초 만료(정확히 60초에 만료), 요청 교체, 최근 요청 수락, 거절, 퇴장 정리
        - 퀘스트: 목표치 상한, 미완료 수령 거부, 중복 수령 차단, 저장값 복원
        - 기능 토글: 기본 ON, OFF 차단, 상점 연동, config 저장→복원, 왕복 토글
        - 모바일 터치: '.' 접두사 닉네임 매칭, 상점 단일 탭 정책(수정키 입력 자체가 없음),
          /cpp use 스킬 폴백·SimpleForm/채팅 폴백 메서드 존재 확인
    ✔ 베드락 .mcpack: ZIP CRC 무결성, manifest format_version 2, UUID 2개(v4·서로 다름),
      텍스처 3종 32x32 RGBA · pack_icon 128x128, item_texture.json, ko_KR/en_US.lang 검증 통과
    ✔ Paper 1.21.1 실서버 기동 테스트 (build 133, Java 21):
      플러그인 정상 로드·활성화, 15개 명령어(한글 별칭 /돈 포함) 등록 확인,
      콘솔에서 /cpp features, /cpp toggle boss off → OFF 즉시 반영,
      economy-shop off 후 /shop · /cpp use · /tpa 안내 정상,
      /cpp toggle <알 수 없는 기능/잘못된 값> 오류 안내,
      config.yml 저장 확인, 서버 재시작 후 economy-shop=false 유지 확인, 정상 종료.

  [확인하지 못한 것 — 실기기·실접속 필요]
    ✘ 실제 Paper 1.21.1 서버에 게임 클라이언트(PC 또는 모바일)로 접속해
      아이템 지급·타격·우클릭/길게 누르기·상점 탭·메뉴 GUI·퀘스트·보스 소환을
      직접 플레이해 보는 인게임 검증은 하지 못했습니다. (이 환경에는 마인크래프트
      클라이언트가 없어 콘솔 명령 검증까지만 수행)
    ✘ 실제 Bedrock 모바일 기기에서 터치 입력(길게 눌러 사용, GUI 탭, 핫바 선택) 동작
    ✘ Floodgate/Cumulus 설치 환경에서 SimpleForm 실제 표시와 버튼 콜백
      (리플렉션 코드라 Floodgate 버전에 따라 실패하면 자동으로 GUI → 채팅 버튼 폴백)
    ✘ Geyser packs/ 폴더에 넣은 .mcpack 의 실제 텍스처 로딩·표시 및 Geyser custom item 매핑
    ✘ BossBar 가 Bedrock 클라이언트 화면에 어떻게 보이는지
    ✘ 다중 플레이어 동시 접속·성능(대규모 서버)

  ▶ 위 미확인 항목은 서버에 들어가 직접 한 번씩 써 보면 바로 드러납니다.
     문제가 생기면 서버 콘솔의 [CrossPlayPackPlugin] / [CrossPlayPack] 로그를 보내 주세요.


■ 9. 참고 · 운영 팁
  - balances.yml / homes.yml / quests.yml 은 plugins/CrossPlayPackPlugin/ 에 생기며
    서버 종료 시에도 저장됩니다. (송금 일일 한도는 서버 재시작 시 초기화됩니다.)
  - 퀘스트 날짜 초기화는 config.yml quests.timezone (기본 Asia/Seoul) 자정 기준입니다.
  - 퀘스트 종류: hunter(몬스터 처치 10) · artisan(커스텀 무기로 처치 3) · slayer(미니 보스 처치 1)
    미니 보스는 hunter 에는 포함되지 않고 slayer 에만 포함됩니다.
  - 미니 보스 보상: 때린 사람 + 처치 위치 반경 30블록 내 플레이어 전원 (중복 1회)
  - /pay 는 온라인 플레이어끼리만 가능하며 1회 최대 10억 코인, 하루 최대 50억 코인,
    잔고 상한 1조 코인입니다. (config.yml economy 섹션에서 조절)
  - 권한 노드: cpp.admin (기본 OP) = 관리자 명령, cpp.homes.unlimited (기본 OP) = 홈 개수 제한 무시
  - 서버가 Java 21 로 실행되어야 합니다 (Paper 1.21.1 요구 사항).
  - 소스 빌드: 소스 zip 에는 build.sh · src · test · tools 가 들어 있습니다.
      libs/ 에 paper-api-1.21.1.jar 와 Adventure API 4.17.0(+ bungeecord-chat) 를 넣고
      JDK 21 로 `bash build.sh` 를 실행하면 JAR 재생성 + 단위 테스트 자동 실행.
      make_mcpack.py 와 validate_mcpack.py 로 .mcpack 재생성·검증도 가능합니다.
===============================================================================
