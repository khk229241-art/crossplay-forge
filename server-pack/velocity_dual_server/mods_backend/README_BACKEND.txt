[mods_backend — NeoForge 26.3]
- 127.0.0.1:25567 루프백 전용 (Velocity 뒤). 이 포트를 외부에 열지 마세요.
- NeoForge 26.3 서버 설치 프로그램을 이 폴더에 설치해 run.bat/run.sh/libraries 를 만드세요.
- server.properties: online-mode=false, server-ip=127.0.0.1, server-port=25567 로 생성됨.
- view-distance/simulation-distance/max-players 와 user_jvm_args.txt 힙은 시작 스크립트가 자동 감지 프로필로 갱신합니다.
- eula.txt: eula=false → Mojang EULA 확인 후 직접 true 로 변경.
- modern forwarding 은 VELOCITY_FORWARDING_KO.txt 안내를 따르세요(NeoVelocity/NeoForwarding).
- Geyser 는 프록시(proxy/plugins)에만 설치합니다. 이 mods 폴더에 Geyser 를 넣지 마세요.
