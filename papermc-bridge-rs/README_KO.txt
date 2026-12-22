================================================================
 papermc-bridge (Rust) — PaperMC 모바일 리모컨 PC 브리지
 초보자용 사용 설명서 (v1.0.0)
================================================================

이 프로그램은 기존 Python 브리지(mobile_bridge.py, PaperMC PC AllInOne v12.2)와
"똑같은 약속(프로토콜)"으로 동작하는 Rust 단일 실행 파일입니다.
Python 설치 없이 Windows(.exe) / Linux(x86_64) / Linux ARM64(aarch64)에서
가볍게 24시간 돌릴 수 있고, 기존 PaperMC_Remote_v11.apk · v12.2.apk 와 그대로 호환됩니다.

  - HTTP 8765 : 휴대폰 앱 / 웹 브라우저용 브리지 서버 (X-PIN 인증)
  - UDP  8766 : 휴대폰 앱의 'PC 자동 찾기' 응답기
  - mobile_config.json : 6자리 PIN 고정 저장 (다시 켜도 유지)
  - 콘솔에 mcremote://connect?host=...&port=8765&pin=XXXXXX 원클릭 주소 출력


----------------------------------------------------------------
 1. 들어 있는 파일
----------------------------------------------------------------
papermc-bridge-rs/
  Cargo.toml, Cargo.lock          빌드 설정 (필요한 라이브러리 목록 고정)
  src/main.rs                     실행 진입점, 명령줄 옵션, 콘솔 안내문
  src/config.rs                   mobile_config.json PIN 읽기/생성/재발급 (원자적 저장)
  src/protocol.rs                 APK 와의 약속 상수, 경로 라우팅, X-PIN 인증 상태
  src/backup.rs                   world/ -> backups/world_mobile_날짜.zip 백업
  src/discovery.rs                UDP 8766 자동 탐색 응답기
  src/netinfo.rs                  LAN IP 선택(오프라인 폴백 포함), PC 이름
  src/server.rs                   HTTP 8765 서버 (/api/status, /api/backup, 정적 파일)
  src/sysutil.rs                  RAM 사용률, 로그 꼬리, 로컬 시각, OS 난수
  src/lib.rs                      모듈 목록
  tests/integration.rs            실제 소켓을 여는 통합 테스트
  .github/workflows/build.yml     GitHub Actions 자동 빌드 (Windows / Linux x86_64 / ARM64)
  README_KO.txt                   이 파일

GitHub Actions 가 만들어 주는 실행 파일 3종 (또는 직접 빌드):
  - papermc-bridge-windows-x86_64.exe   Windows 10/11 64비트 PC
  - papermc-bridge-linux-x86_64         Linux x86_64 (일반 PC/서버)
  - papermc-bridge-linux-aarch64        Linux ARM64 (Oracle Cloud 무료 ARM VM용)


----------------------------------------------------------------
 2. 가장 빠른 사용법 (Windows)
----------------------------------------------------------------
1) 실행 파일 준비
   - GitHub 저장소의 Actions 탭에서 최신 빌드의 Artifact 를 내려받거나,
     Releases 에 올라온 papermc-bridge-windows-x86_64.exe 를 내려받습니다.
   - (직접 빌드하는 방법은 아래 9번을 보세요.)

2) 기존 PaperMC PC 폴더에 복사
   - 안에 server 폴더와 mobile_app.html, manifest.json, icon-192.png,
     icon-512.png 가 들어 있는 폴더(예: PaperMC_PC_AllInOne_v12.2)에
     papermc-bridge-windows-x86_64.exe 를 복사합니다.
   - 파일 이름은 바꿔도 되지만, 반드시 "실행 파일이 있는 폴더"에
     server 폴더와 mobile_app.html 이 있어야 합니다.
     (mobile_config.json, backups 폴더도 실행 파일 옆에 만들어집니다.)

3) 더블클릭해서 실행
   - 검은 콘솔 창이 열리고 PC 이름 / IP, PIN 번호, mcremote:// 주소가 표시됩니다.
   - "Windows Defender 방화벽에서 앱의 일부 기능을 차단했습니다" 창이 뜨면
     '개인 네트워크'만 체크하고 [액세스 허용]을 누르세요. (공용 네트워크는 열지 마세요.)

4) 휴대폰 앱(PaperMC_Remote)으로 접속
   - 휴대폰이 PC와 같은 Wi-Fi 에 연결되어 있어야 합니다.
   - 앱의 Wi-Fi 탭에서 'PC 자동 찾기' 를 누르거나,
     콘솔에 표시된 mcremote://connect?host=...&port=8765&pin=XXXXXX 주소를
     복사해 붙여넣습니다.
   - 또는 PC IP(예: 192.168.0.10), 포트 8765, PIN 6자리를 직접 입력합니다.

5) 유지 / 종료
   - 콘솔 창을 닫지 말고 그대로 두면 계속 동작합니다.
   - 끄려면 콘솔 창에서 Ctrl + C 를 누르거나 창을 닫습니다.

참고:
  - PC 브라우저에서 http://<PC IP>:8765 로 접속해도 같은 화면(mobile_app.html)을
    쓸 수 있습니다. PIN 을 입력하면 상태 확인/백업이 됩니다.
  - 실행 파일만 복사하고 mobile_app.html 을 안 가져왔을 때는 브라우저 접속 시
    "mobile_app.html 이 없습니다" 안내 페이지만 간단히 보여 주며,
    휴대폰 앱은 그와 상관없이 정상 동작합니다.


----------------------------------------------------------------
 3. 명령줄 옵션
----------------------------------------------------------------
papermc-bridge [옵션]

  (옵션 없음)               HTTP 8765, UDP 8766 (기본)
  --port <번호>             HTTP 브리지 포트 변경 (기본 8765, 1~65535)
  --discovery-port <번호>   UDP 자동 탐색 포트 변경 (기본 8766, 1~65535)
  --reset-pin               새 6자리 PIN 을 발급해 mobile_config.json 에 저장
  --server-dir <폴더>       서버 폴더(world/, logs/ 가 있는 곳) 지정
                            기본: 실행 파일 옆의 server 폴더 (없으면 실행 파일 폴더)
  --backup-dir <폴더>       백업 zip 저장 폴더 지정. 기본: 실행 파일 옆의 backups
  --no-udp                  UDP 자동 탐색 응답기(8766)를 켜지 않음
  --no-qr                   (호환용) 받기만 함 — 이 Rust 버전은 원래 터미널 QR 을 출력하지 않음
  -h, --help                도움말
  -V, --version             버전 출력

예시:
  papermc-bridge-windows-x86_64.exe --port 8765
  papermc-bridge-windows-x86_64.exe --reset-pin
  papermc-bridge-windows-x86_64.exe --server-dir D:\PaperMC\server --backup-dir D:\PaperMC\backups
  ./papermc-bridge-linux-aarch64 --no-udp

종료 코드:
  0  정상 종료 (Ctrl+C, --help, --version)
  1  HTTP 포트를 열지 못함 (이미 다른 브리지가 실행 중 등)
  2  명령줄 옵션이 잘못됨 (포트 번호 범위 초과 등)


----------------------------------------------------------------
 4. PIN 번호와 mobile_config.json
----------------------------------------------------------------
  - 처음 실행하면 100000~999999 사이의 6자리 PIN 을 만들어
    실행 파일 옆의 mobile_config.json 에 저장합니다. 예:
        {
          "pin": "482910"
        }
  - 다음 실행부터는 저장된 PIN 을 그대로 불러옵니다(같은 PIN 유지).
  - PIN 을 바꾸려면 브리지를 끄고 --reset-pin 을 붙여 실행하세요.
  - PIN 은 휴대폰 앱이 보내는 X-PIN 헤더와 비교합니다.
      * 헤더 이름은 대소문자를 구분하지 않습니다(x-pin / X-PIN / X-Pin 모두 가능).
      * PIN 값이 정확히 같아야 통과하며, 틀리면 401 {"error":"unauthorized"} 를 돌려줍니다.
      * 틀린 PIN 이 연속 5회가 될 때마다 1초 지연됩니다. (6~9회는 즉시, 10회째 또 1초 지연)
        중간에 올바른 PIN 으로 성공하면 실패 횟수는 0 으로 초기화됩니다.
  - mobile_config.json 에는 다른 항목을 직접 추가해도 유지됩니다(예: 메모).
  - 저장은 임시 파일(mobile_config.json.tmp)에 다 쓴 뒤 이름을 바꾸는 방식이라,
    저장 도중 PC 가 꺼져도 파일이 반쯤 쓰인 채로 남지 않습니다.


----------------------------------------------------------------
 5. 폴더 구조 / 백업 / 로그
----------------------------------------------------------------
기본 서버 폴더:
  - 실행 파일 옆에 server 폴더가 있으면 -> 그 server 폴더
  - 없으면 -> 실행 파일이 있는 폴더
  (--server-dir 로 직접 지정 가능)

로그:
  - <서버 폴더>/logs/latest.log 의 마지막 40줄을 상태 응답의 log_tail 로 보냅니다.
  - 파일이 없으면 "(아직 server/logs/latest.log 파일이 없습니다.)" 를 보냅니다.

월드 백업 (POST /api/backup 또는 앱의 '월드 백업' 버튼):
  - <서버 폴더>/world 폴더 전체를 <백업 폴더>/world_mobile_YYYYMMDD_HHMMSS.zip 로 압축합니다.
    (압축 안 이름은 world/... 형태로 기존 Python 브리지와 같습니다.)
  - 같은 초에 두 번 요청하면 world_mobile_YYYYMMDD_HHMMSS_ffffff.zip 처럼
    마이크로초가 붙어 기존 파일을 덮어쓰지 않습니다.
  - 먼저 <이름>.zip.part 임시 파일에 다 쓴 뒤 이름을 바꿉니다(원자적).
    실패하면 .part 파일을 지우고 "백업 실패: ..." 메시지를 돌려줍니다.
  - 동시에 여러 번 요청해도 프로세스 안 잠금으로 한 번에 하나씩 처리합니다.
  - world 폴더가 없으면 "world 폴더가 없습니다." 를 돌려줍니다.
  - world 안의 심볼릭 링크(다른 곳을 가리키는 링크)는 따라가지 않습니다. (경로 탈출 방지)
  - 오래된 world_mobile_*.zip 은 최신 5개만 남기고 자동으로 지웁니다.
    (world_backup_manual.zip 처럼 이름이 world_mobile_ 로 시작하지 않는 파일은 건드리지 않습니다.)
  - 상태 응답의 backups 개수는 backups 폴더의 world*.zip 파일 개수입니다.
  - 월드가 아주 크면 백업이 60초 넘게 걸릴 수 있습니다. (앱은 60초 뒤 시간 초과 안내)
  - 기본 백업 폴더: 실행 파일 옆의 backups (--backup-dir 로 변경 가능)


----------------------------------------------------------------
 6. 휴대폰 앱과의 약속 (프로토콜 요약)
----------------------------------------------------------------
[HTTP] TCP 0.0.0.0:8765

  GET  /  ,  /index.html  ,  /mobile_app.html
       -> mobile_app.html 파일을 그대로 보냄 (없으면 안내 HTML, 200)
  GET  /manifest.json , /icon-192.png , /icon-512.png , /favicon.ico(= icon-192.png)
       -> 해당 파일 (없으면 404)
  GET  /api/status   (X-PIN 헤더 필요)
       200 {"java_open":false,"bedrock_open":false,"ram_text":"31%","backups":0,
            "local_ip":"192.168.0.10","log_tail":"..."}
       401 {"error":"unauthorized"}
  POST /api/backup   (X-PIN 헤더 필요)
       200 {"message":"백업 완료: world_mobile_20261222_193524.zip"}
       401 {"error":"unauthorized"}
  그 밖의 경로/메서드 -> 404

  * java_open    : 127.0.0.1:25565 에 TCP 연결 (0.4초 안에 되면 true)
  * bedrock_open : 127.0.0.1:19132 에 RakNet Unconnected Ping(0x01) 을 보내
                   Unconnected Pong(0x1C + RakNet Magic) 응답이 오면 true (0.6초)
  * ram_text     : PC RAM 사용률 ("31%" 형태. 읽지 못하면 "-")
  * local_ip     : 휴대폰이 접속할 PC 의 LAN IPv4. 오프라인 환경에서도
                   호스트 이름 해석 / 네트워크 인터페이스 열거로 비루프백 주소를 찾고,
                   정말 없을 때만 127.0.0.1 을 쓰며 경고를 한 번 출력합니다.

[UDP] 0.0.0.0:8766 (자동 탐색)
  요청 : "MCREMOTE_DISCOVER_V1"  (앞뒤 NUL/공백/줄바꿈은 무시)
  응답 : "MCREMOTE_HERE|port=8765|name=<PC 이름>"
  (PC 이름에 '|' 가 있으면 '_' 로 바꿔서 보냅니다.)

[콘솔 딥링크]
  mcremote://connect?host=<LAN IP>&port=8765&pin=<PIN>

[HTTP 헤더]
  요청이 끝나면 Connection: close 로 응답하고 연결을 닫습니다.
  응답은 HTTP/1.1, Content-Type / Content-Length 포함.
  앱의 PC 자동 찾기 스캔은 PIN 없이 GET /api/status 를 보내 401 unauthorized 응답을 받고
  브리지인지 확인합니다. (같은 동작을 그대로 유지)


----------------------------------------------------------------
 7. Linux 에서 실행하기
----------------------------------------------------------------
  cd ~/papermc-bridge
  chmod +x papermc-bridge-linux-x86_64      (또는 papermc-bridge-linux-aarch64)
  ./papermc-bridge-linux-x86_64

  - 실행 파일 옆에 server/(world, logs) 와 mobile_app.html 등을 두면 됩니다.
  - 같은 폴더에 mobile_config.json, backups/ 가 자동으로 만들어집니다.
  - systemd 등에서 돌릴 때는 WorkingDirectory 를 실행 파일 폴더로 지정하세요.
  - 터미널이 없으면 콘솔 안내문 대신 journalctl 등으로 로그를 확인합니다.
    PIN 은 mobile_config.json 파일을 열어도 확인할 수 있습니다.


----------------------------------------------------------------
 8. 오라클 클라우드 ARM VM에서 24시간 돌리기
----------------------------------------------------------------
Oracle Cloud Always Free ARM(Ampere, aarch64) VM 에서 쓰는 파일은
  papermc-bridge-linux-aarch64
입니다. (x86_64 VM/PC 는 papermc-bridge-linux-x86_64)

준비:
  - VM 안에 폴더를 하나 만듭니다. 예: ~/papermc-bridge
  - 그 안에 실행 파일과 서버 폴더 구조를 넣습니다.
        ~/papermc-bridge/papermc-bridge-linux-aarch64
        ~/papermc-bridge/mobile_app.html
        ~/papermc-bridge/server/world/...
        ~/papermc-bridge/server/logs/latest.log
  - 파일 복사는 PC 의 scp 를 쓰면 됩니다.
        scp papermc-bridge-linux-aarch64 ubuntu@<VM 공인 IP>:~/papermc-bridge/
        scp -r server ubuntu@<VM 공인 IP>:~/papermc-bridge/
    (World 폴더가 아주 크면 오래 걸릴 수 있습니다.)

한 번 실행해 보기:
  cd ~/papermc-bridge
  chmod +x papermc-bridge-linux-aarch64
  ./papermc-bridge-linux-aarch64
  -> 콘솔에 PC 이름 / IP, PIN, mcremote:// 주소가 표시됩니다. Ctrl+C 로 끕니다.

24시간 계속 돌리기 (방법 A: screen — 간단):
  sudo apt update && sudo apt install -y screen
  screen -S bridge
  cd ~/papermc-bridge && ./papermc-bridge-linux-aarch64
  (Ctrl + A, 그다음 D 를 누르면 화면에서 빠져나옵니다. 브리지는 계속 동작)
  다시 화면 보기: screen -r bridge
  끄기: screen -r bridge 후 Ctrl + C

24시간 계속 돌리기 (방법 B: systemd — 부팅할 때 자동 시작, 권장):
  sudo tee /etc/systemd/system/papermc-bridge.service > /dev/null <<'EOF'
  [Unit]
  Description=PaperMC mobile bridge (Rust)
  After=network-online.target
  Wants=network-online.target

  [Service]
  WorkingDirectory=/home/ubuntu/papermc-bridge
  ExecStart=/home/ubuntu/papermc-bridge/papermc-bridge-linux-aarch64
  Restart=always
  RestartSec=5

  [Install]
  WantedBy=multi-user.target
  EOF

  sudo systemctl daemon-reload
  sudo systemctl enable --now papermc-bridge
  sudo systemctl status papermc-bridge          (상태 보기, q 로 빠져나오기)
  journalctl -u papermc-bridge -n 40 --no-pager  (최근 안내문/PIN/오류 보기)

  * VM 의 world 폴더에서 월드 백업을 만들면 VM 의 디스크에 zip 이 쌓입니다.
    (최신 5개만 유지되지만 디스크 여유를 가끔 확인하세요: df -h)

휴대폰 앱과 연결하기 (중요):
  - VM 의 IP 는 보통 사설 IP(10.x.x.x)라서 집 Wi-Fi 에서는 그 주소로 바로 갈 수 없습니다.
  - 'PC 자동 찾기'(UDP 8766 브로드캐스트)는 같은 Wi-Fi/같은 LAN 안에서만 동작합니다.
    VM 브리지의 자동 탐색은 같은 가상 네트워크 안에서만 보입니다.
  - 권장 방법 — 집 PC 에서 SSH 터널을 열어 VM 의 8765 를 집 PC 를 거쳐 연결:
        [A] 이 PC 브라우저에서만 보기:
            ssh -i <키 파일> -p 22 -L 8765:127.0.0.1:8765 -N ubuntu@<VM 공인 IP>
            -> 터널이 켜져 있는 동안 PC 브라우저에서 http://127.0.0.1:8765 접속 -> PIN 입력
        [B] 같은 Wi-Fi 의 휴대폰에서 보기 (이 PC의 IPv4 로 바인딩):
            ssh -i <키 파일> -p 22 -L <이 PC의 IPv4>:8765:127.0.0.1:8765 -N ubuntu@<VM 공인 IP>
            -> 휴대폰 앱 Wi-Fi 탭에 PC IP(예: 192.168.0.10), 포트 8765, PIN 6자리 입력
        (오라클 방화벽/OCI 보안 목록에 8765 를 열지 않아도 되고, 인터넷에 브리지가 노출되지 않습니다.)
  - 꼭 필요하면 보안 목록에서 TCP 8765 를 열 수도 있지만 권장하지 않습니다.
    (8765/8766 은 절대 공유기 포트포워딩으로 인터넷에 열지 마세요.)


----------------------------------------------------------------
 9. 직접 빌드하기 (Rust 설치 후)
----------------------------------------------------------------
1) Rust 설치: https://rustup.rs 에서 안내대로 설치 (Windows 는 Visual Studio Build Tools 필요)
2) 소스 폴더로 이동
     cd papermc-bridge-rs
3) 테스트
     cargo test
4) 빌드 (release)
     cargo build --release
   -> Windows:   target\release\papermc-bridge.exe
   -> Linux:     target/release/papermc-bridge

   다른 OS 용 크로스 빌드 예 (Linux 에서 ARM64):
     rustup target add aarch64-unknown-linux-gnu
     sudo apt-get install -y gcc-aarch64-linux-gnu
     CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_LINKER=aarch64-linux-gnu-gcc \
       cargo build --release --target aarch64-unknown-linux-gnu
   -> target/aarch64-unknown-linux-gnu/release/papermc-bridge

사용 라이브러리(모두 순수 Rust 또는 OS 기본 API 호출이라 C 컴파일러 불필요):
  serde_json, socket2, zip(+flate2), if-addrs, hostname, getrandom, libc(unix)

GitHub Actions (.github/workflows/build.yml):
  - push / pull request / 수동 실행(workflow_dispatch) 때마다 3종 실행 파일을 자동 빌드합니다.
      Windows:      x86_64-pc-windows-msvc  (windows-latest 에서 테스트 + 빌드)
      Linux x86_64:  x86_64-unknown-linux-gnu (ubuntu-latest 에서 테스트 + 빌드)
      Linux ARM64:  aarch64-unknown-linux-gnu (ubuntu-latest 에서 크로스 빌드)
  - 결과물은 Actions 실행 화면의 Artifacts 에서 내려받을 수 있습니다.
  - v1.0.0 처럼 v 로 시작하는 태그를 푸시하면 같은 파일이 GitHub Release 에도 첨부됩니다.
        git tag v1.0.0
        git push origin v1.0.0


----------------------------------------------------------------
10. 문제 해결
----------------------------------------------------------------
Q. "HTTP 포트 8765를 열지 못했습니다" 가 뜹니다.
A. 이미 다른 브리지(모바일 브리지 창, 이전 브리지)가 8765 를 쓰고 있습니다. 창을 하나만 켜세요.
   PC 대시보드(8787)와는 포트가 달라 함께 켜도 됩니다.

Q. [경고] UDP 자동 탐색 포트(8766)를 열지 못했습니다
A. 다른 프로그램이 8766 을 쓰고 있습니다. HTTP 브리지는 계속 동작합니다.
   이미 실행 중인 브리지가 없는지 확인하거나 --discovery-port 8767 로 바꾸세요.

Q. 휴대폰에서 'PC 자동 찾기'가 안 됩니다.
A. PC와 휴대폰이 같은 Wi-Fi 인지 확인하세요. 공유기의 "AP 격리/클라이언트 격리" 기능이 켜져 있으면
   자동 탐색이 막힐 수 있습니다. 이때는 PC IP, 포트 8765, PIN 을 직접 입력하세요.
   Windows 방화벽에서 '개인 네트워크'로 허용했는지도 확인하세요.

Q. PIN 번호가 틀렸다고 나옵니다 (401).
A. 콘솔에 표시된 PIN 또는 mobile_config.json 의 pin 값과 같은지 확인하세요.
   5회 연속 틀리면 1초씩 지연됩니다. 잊었다면 --reset-pin 으로 새로 발급하세요.

Q. 상태의 local_ip 가 127.0.0.1 로 나옵니다.
A. 인터넷/라우터가 없는 아주 특수한 환경에서 비루프백 주소를 못 찾은 경우입니다.
   이때는 휴대폰 앱에 PC의 실제 IP(ipconfig / ip addr)를 직접 입력하세요.

Q. 백업이 "world 폴더가 없습니다." 로 실패합니다.
A. --server-dir 로 지정한 폴더(또는 기본 서버 폴더) 안에 world 폴더가 있는지 확인하세요.
   폴더 구조는 <서버 폴더>/world/... 이어야 합니다.

Q. 백업이 오래 걸립니다 / 앱에 시간 초과라고 나옵니다.
A. 월드가 크면 60초가 넘을 수 있습니다. PC(또는 VM)에서 백업은 계속 진행되므로
   잠시 뒤 상태를 새로고침하세요. .part 파일이 사라지고 world_mobile_*.zip 이 생기면 완료입니다.

Q. Windows 에서 창이 열리자마자 닫힙니다.
A. 명령 프롬프트(cmd)에서 exe 를 실행해 오류 문구를 확인하세요.
   포트 번호 오류(2번 종료 코드)나 권한 문제 메시지가 표시됩니다.

Q. 브라우저에서 "mobile_app.html 이 없습니다" 안내 페이지만 나옵니다.
A. 실행 파일과 같은 폴더에 mobile_app.html (그리고 manifest.json, icon-192.png, icon-512.png)
   을 복사하세요. 기존 PaperMC PC 폴더에 실행 파일만 복사해 넣으면 됩니다.


----------------------------------------------------------------
11. 원본 Python mobile_bridge.py(v12.2)와의 차이
----------------------------------------------------------------
[같은 점]
  - HTTP 0.0.0.0:8765, UDP 0.0.0.0:8766, 경로/메서드/상태 코드, X-PIN 인증(대소문자 무관)
  - /api/status 6개 필드 이름·순서·의미, /api/backup 메시지 문구, 401 응답
  - mobile_config.json 형식·저장 위치, 6자리 PIN 규칙, --reset-pin
  - 백업 파일 이름 규칙(world_mobile_YYYYMMDD_HHMMSS[_ffffff].zip), world/... 압축 구조,
    .part -> rename, 최근 5개만 유지, 5회 실패마다 1초 지연
  - 콘솔 안내문 위치와 딥링크 형식 mcremote://connect?host=...&port=...&pin=...
  - Windows 에서 SO_REUSEADDR 를 끄는 처리(중복 실행 방지), --port/--discovery-port/--server-dir/--backup-dir 추가
[다른 점 · 개선]
  - Python 불필요 — 단일 실행 파일(약 1MB 이하) 하나로 동작
  - ram_text: 원본은 Linux 에서 "-" 이지만, 이 버전은 Linux 에서도 실제 RAM 사용률(%)을 표시
  - mobile_app.html 이 없을 때 GET / 는 원본의 404 대신 한국어 안내 HTML(200)을 보여 줌
  - mobile_config.json 저장도 .tmp -> rename 원자적 저장
  - world 안의 심볼릭 링크는 압축하지 않음(경로 탈출 방지)
  - --no-udp 옵션 추가 (UDP 자동 탐색 끄기)
  - 터미널 ASCII QR 코드는 출력하지 않음(--no-qr 는 호환용으로 받기만 함)
  - Linux/Mac 에서도 RAM 사용률을 읽으며, Windows 는 기존처럼 GlobalMemoryStatusEx 사용


----------------------------------------------------------------
12. 보안 체크리스트
----------------------------------------------------------------
[ ] 8765/8766 포트는 같은 Wi-Fi(사설 LAN) 안에서만 쓰세요. 공유기 포트포워딩으로 인터넷에 열지 마세요.
[ ] Windows 방화벽은 '개인 네트워크'만 허용하세요.
[ ] mobile_config.json( PIN )을 남에게 보내거나 스크린샷에 찍어 공유하지 마세요.
[ ] 오라클 VM 은 SSH 터널로 접속하고, 꼭 필요할 때만 보안 목록에 포트를 여세요.
[ ] PIN 이 새어 나간 것 같으면 --reset-pin 으로 새 PIN 을 발급하세요.
================================================================
