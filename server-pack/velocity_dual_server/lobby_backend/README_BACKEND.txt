[lobby_backend — Paper 26.3]
- 127.0.0.1:25566 루프백 전용 (Velocity 뒤). 이 포트를 외부에 열지 마세요.
- Paper jar(paper-26.3-277.jar / paper-26.3.jar / paper.jar)를 이 폴더에 넣으세요.
- server.properties: online-mode=false, server-ip=127.0.0.1, server-port=25566 로 생성됨.
- view-distance/simulation-distance/max-players 는 시작 스크립트가 자동 감지 프로필로 갱신합니다.
- eula.txt: eula=false → Mojang EULA 확인 후 직접 true 로 변경.
- config/paper-global.yml: start 스크립트가 forwarding.secret 값으로 자동 생성합니다.
- 플러그인/Velocity 명령: 게임에서 /server mods, /server lobby 로 이동.
