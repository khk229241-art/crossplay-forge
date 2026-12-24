import argparse
import atexit
import hashlib
import http.client
import http.server
import io
import json
import os
import platform
import re
import shutil
import socket
import socketserver
import subprocess
import sys
import threading
import time
import traceback
import unicodedata
import urllib.parse
import urllib.request
import webbrowser
import zipfile
from collections import deque
from datetime import datetime, timedelta

if getattr(sys, "frozen", False):
    # PyInstaller onefile: __file__ points inside the temporary _MEIPASS extraction dir.
    # Keep all runtime data (logs/, server/, backups/, HTML, config) next to the .exe.
    BASE_DIR = os.path.dirname(os.path.abspath(sys.executable))
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)
try:
    import error_advisor
except ImportError:
    # 선택 모듈(error_advisor.py) 미존재 폴백: 엔진 비활성 여부는 main() 시작 안내에서 표시됩니다.
    error_advisor = None

GUIDE_FILE = os.path.join(BASE_DIR, "필수_준비물_및_유의점_가이드.txt")
SERVER_DIR = os.path.join(BASE_DIR, "server")
PLUGINS_DIR = os.path.join(SERVER_DIR, "plugins")
BACKUP_DIR = os.path.join(BASE_DIR, "backups")
LOGS_DIR = os.path.join(BASE_DIR, "logs")
ERROR_REPORT_DIR = os.path.join(LOGS_DIR, "error_reports")
CONFIG_FILE = os.path.join(BASE_DIR, "panel_config.json")
PROPS_FILE = os.path.join(SERVER_DIR, "server.properties")
EULA_FILE = os.path.join(SERVER_DIR, "eula.txt")
GEYSER_CONFIG_FILE = os.path.join(PLUGINS_DIR, "Geyser-Spigot", "config.yml")

APP_NAME = "PaperMC PC 올인원 제어 패널"
APP_VERSION = "v12.5"

# 포트 안내:
# - PC 대시보드(viewer.py): 기본 8787. 환경변수 PAPERMC_PANEL_PORT 또는 --port 로 변경 가능.
#   이미 사용 중이면 기존 패널인지 확인해 브라우저만 열거나, 다음 빈 포트를 자동으로 찾습니다.
# - 휴대폰 리모컨 브리지(mobile_bridge.py): 8765 고정 (PaperMC_Remote_v12.5.apk v12.5 / 기존 v11 APK 프로토콜 호환).
#   두 포트가 분리되어 있어 대시보드와 모바일 브리지를 동시에 켜도 충돌하지 않습니다.
DEFAULT_PANEL_PORT = 8787
PANEL_PORT_ENV = "PAPERMC_PANEL_PORT"
PORT_SCAN_RANGE = 20
BRIDGE_HTTP_PORT = 8765
BRIDGE_DISCOVERY_PORT = 8766
PORT = DEFAULT_PANEL_PORT
MAX_BACKUPS = 7
MAX_MOBILE_BACKUPS = 5   # mobile_bridge.py 와 같은 기준 (world_mobile_*)
MAX_BT_BACKUPS = 5       # bluetooth_bridge.py 와 같은 기준 (world_bt_*)
MAX_POST_BYTES = 1024 * 1024  # POST 본문 최대 1MB
# 로컬 대시보드 Host 헤더 허용 목록 (DNS 리바인딩 방어)
ALLOWED_HOST_RE = re.compile(r"^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$", re.IGNORECASE)
MAX_CRASH_RESTARTS = 3
CRASH_WINDOW_SEC = 60

# 한 번 클릭 시작에 필요한 PaperMC 코어 자동 다운로드 (start_server.ps1 과 같은 버전·같은 공식 Fill v3 API)
PAPER_MC_VERSION = "1.21.1"
AUTO_DOWNLOAD_SERVER_JAR = True

# Logging & error report settings
MAX_LOG_FILE_BYTES = 5 * 1024 * 1024  # 5 MB per txt part
MAX_LOG_DAYS = 14
MAX_ERROR_REPORTS = 50
ERROR_COOLDOWN_SEC = 15

os.makedirs(BACKUP_DIR, exist_ok=True)
os.makedirs(PLUGINS_DIR, exist_ok=True)
os.makedirs(ERROR_REPORT_DIR, exist_ok=True)

# Thread-safe state & locks
state_lock = threading.RLock()
proc_lock = threading.RLock()
file_lock = threading.RLock()
log_file_lock = threading.RLock()

proc = None
logs = deque(maxlen=500)
app_logs = deque(maxlen=400)
server_logs = deque(maxlen=400)
watchdog_enabled = True
manual_stop = False
last_backup = ""
last_error_report = ""
error_report_count = 0
auto_error_save = True
active_diagnosis = None
recent_diagnoses = deque(maxlen=25)
_srv_context_buf = deque(maxlen=15)
_diag_seq = 0
webhook_url = ""
server_name = ""
server_motd = ""
mode = "auto"  # auto | eco | balanced | lowlat
applied_profile = "balanced"
metrics = {"cpu": 0, "ram": 0, "ping": -1, "java_ok": False, "java_version": "미확인"}
crash_times = deque(maxlen=10)
shutdown_event = threading.Event()
restart_in_progress = False
apply_restart_lock = threading.Lock()
_apply_restart_active = False
_error_cooldowns = {}
_diag_cooldowns = {}
_in_error_handler = threading.local()

PROFILES = {
    "eco": {
        "view-distance": "6",
        "simulation-distance": "4",
        "network-compression-threshold": "512",
        "entity-broadcast-range-percentage": "60",
        "sync-chunk-writes": "false",
        "jvm": [
            "-Xms1G", "-Xmx3G",
            "-XX:+UseG1GC", "-XX:MaxGCPauseMillis=100",
            "-XX:ActiveProcessorCount=2", "-XX:+DisableExplicitGC"
        ]
    },
    "balanced": {
        "view-distance": "8",
        "simulation-distance": "5",
        "network-compression-threshold": "256",
        "entity-broadcast-range-percentage": "75",
        "sync-chunk-writes": "false",
        "jvm": [
            "-Xms2G", "-Xmx4G",
            "-XX:+UseG1GC", "-XX:+ParallelRefProcEnabled",
            "-XX:MaxGCPauseMillis=200", "-XX:+UnlockExperimentalVMOptions",
            "-XX:+DisableExplicitGC", "-XX:+AlwaysPreTouch",
            "-XX:G1NewSizePercent=30", "-XX:G1MaxNewSizePercent=40",
            "-XX:G1HeapRegionSize=8M", "-XX:G1ReservePercent=20",
            "-XX:G1HeapWastePercent=5", "-XX:G1MixedGCCountTarget=4",
            "-XX:InitiatingHeapOccupancyPercent=15",
            "-XX:G1MixedGCLiveThresholdPercent=90",
            "-XX:SurvivorRatio=32", "-XX:+PerfDisableSharedMem",
            "-XX:MaxTenuringThreshold=1"
        ]
    },
    "lowlat": {
        "view-distance": "8",
        "simulation-distance": "6",
        "network-compression-threshold": "128",
        "entity-broadcast-range-percentage": "85",
        "sync-chunk-writes": "false",
        "jvm": [
            "-Xms4G", "-Xmx6G",
            "-XX:+UseZGC", "-XX:+ZGenerational",
            "-XX:+AlwaysPreTouch", "-XX:+DisableExplicitGC"
        ]
    }
}

DEFAULT_PROPS = {
    "server-port": "25565",
    "motd": "My Crossplay Server v12.5",
    "online-mode": "true",
    "enable-command-block": "true",
    "max-tick-time": "60000",
    "white-list": "false",
    "spawn-protection": "0",
}


# ── 서버 이름·MOTD·링크 이름 비속어/은어/성적 표현/혐오·가족 지칭(패드립) 자동 차단 필터 (v2 대폭 강화) ──
# 웹 앱(src/utils/profanityFilter.ts)과 같은 목록·같은 정규화 규칙을 사용합니다.
# 공개 오픈소스 금칙어 목록(LDNOOBW ko·en, korean-profanity-resources 등)과 알려진 커뮤니티
# 은어·성드립·우회 표기를 정리한 결정론적(규칙 기반) 사전입니다.
PROFANITY_BLOCK_MESSAGE = "부적절한 표현(비속어·은어·혐오·가족 지칭/패드립 및 우회 결합 표현)은 서버 이름·소개 문구·링크 이름에 사용할 수 없습니다."

KOREAN_PROFANITY = [
    "시발", "씨발", "시팔", "씨팔", "씨빨", "시빨", "슈발", "슈벌", "쉬발", "쉬벌", "씹", "씹할", "씹년", "씹새", "씹창", "씹덕", "좆", "좆같",
    "좆나", "좆만", "좆밥", "개좆", "개씨발", "개시발", "병신", "빙신", "븅신", "또라이", "지랄", "지랄년", "개새끼", "새끼", "개년", "개놈", "개같",
    "개소리", "미친놈", "미친년", "미친새", "엿먹", "엿같", "염병", "옘병", "니미럴", "니미", "뻐큐", "빡대가리", "대가리", "호로새끼", "후레자식",
    "개쌍놈", "쌍놈", "쌍년", "개또라이", "또라이년", "꺼져", "닥쳐", "죽어라", "귀하신", "닭쳐", "존나", "존맛", "존잘", "졸라", "미친", "좃", "개좃",
    "개죷", "개자식", "개차반", "개쓰레기", "개등신", "개병신", "개지랄", "개잡년", "개걸레", "개십", "개십새", "개십세", "개시키", "개호로", "개쌍년",
    "병쉰", "병싄", "벵신", "뱅신", "붕신", "븅딱", "븅따", "빙쉰", "븅새끼", "도라이", "똘아이", "떠라이", "돌대가리", "돌머리", "돌아이", "머저리",
    "등신", "등쉰", "덩신", "덩쉰", "닭대가리", "닭대갈", "새대가리", "쇠대가리", "대갈통", "대갈빡", "뒤져라", "뒈져", "뒈져라", "뒤질래", "뒈질래",
    "디져라", "디질래", "자살해", "뒤지고싶", "닥처", "닥쵸", "닥춰", "닦처", "닦쳐", "꺼져라", "조낸", "존내", "존만", "존나게", "쌔끼", "쌔키",
    "쉐끼", "쉑끼", "쉑", "새꺄", "쌔꺄", "쉐꺄", "쌍넘", "쌍뇬", "호로자식", "후레아들", "지랄병", "지랄맞", "미친뇬", "미친련", "시벌", "시블",
    "시볼", "시불", "시부랄", "시부럴", "시브랄", "시펄", "시뻘", "시뽈", "시뿔", "씨뻘", "씨블", "씨볼", "씨불", "씨부랄", "씨부럴", "씨브랄", "씨펄",
    "씨뽈", "씨뿔", "씨뱅", "쉬팔", "쉬펄", "쉽발", "쉽팔", "쉽빨", "쉽새", "쉽창", "쉽질", "쉽알", "슈팔", "슈펄", "스발", "스벌", "스팔", "쓰발",
    "쓰벌", "쓰팔", "쒸발", "쒸벌", "쒸팔", "쒸빨", "싯발", "싯팔", "싀발", "싀팔", "개새기", "개세끼", "개쉐끼", "개쌔끼", "개쉑", "개쉑기", "개새꺄",
    "개쉐이", "개새이", "쉐기", "쉑년", "쉐이년", "쉐이놈", "개새끼야", "새끼야", "썅놈", "썅년", "개썅", "개썅놈", "개썅년", "좃같", "좆까", "좆꼬",
    "좆물", "좆판", "좆집", "좆빨", "좆쳐", "씹좆", "씹구멍", "씹빨", "씹탱", "씹떡", "씹질", "씹년아", "지랄하", "지랄떨", "개뿔", "쥐뿔", "개뿔도",
    "쥐뿔도", "뒤져", "죽어버", "죽고싶", "자살", "쳐먹", "쳐죽", "때려죽", "개노답", "노답년", "개한심", "개멍청", "개바보",
]
KOREAN_SLANG = [
    "찐따", "찐따새끼", "찐따년", "찐따놈", "꼬라지", "꼴통", "꼴값", "꼴갑", "양아치", "양아치새끼", "인간쓰레기", "인간말종", "똥꼬", "싸이코", "사이코",
    "버러지", "썩을놈", "썩을년", "잡종새끼", "노답", "한심", "저능", "저능아", "멍청", "멍청이", "멍충", "멍충이", "멍텅구리", "바보", "찌질", "찌질이",
    "쫄보", "쫄랑이", "똘추", "똘마니", "쓰레기", "얼간이", "천치", "백치", "왕따", "사기꾼", "관종", "오지랖", "주둥이", "겁쟁이", "겁보", "꼰대",
    "꼰대충", "꼴좋", "꼴사나", "꼴보기", "허접", "허접새끼", "댕청", "댕청이", "띵신", "띵청", "빡통", "빡통년", "한심충",
]
KOREAN_HATE = [
    "김치녀", "김치남", "한남충", "한녀충", "메갈", "워마드", "틀딱", "급식충", "맘충", "충청", "짱깨", "쪽바리", "양놈", "흑형", "장애인새끼", "정신병자",
    "페미년", "페미충", "된장녀", "김치년", "김치충", "메갈년", "메갈충", "워마녀", "틀딱충", "애자년", "애자놈", "애자새끼", "찐빠", "깜둥이", "검둥이",
    "짱개", "쪽발이", "조센징", "홍어년", "홍어놈", "홍어충", "전라디언", "장애년", "장애놈", "장애충", "일본놈", "일본년", "애자", "여혐", "남혐", "혐오",
    "인종차별", "성차별", "지역비하", "일베충", "일베년", "경상디언", "백인충", "백인년", "장애인놈", "장애인년", "장애인충", "나치", "히틀러", "니거",
    "중국놈", "중국년", "깜둥년", "깜둥놈", "검둥년", "검둥놈", "틀딱년", "맘충년",
]
KOREAN_FAMILY = [
    "어머니", "엄마", "애미", "애비", "엠창", "엠생", "엄창", "느금마", "느금", "느개비", "니엄마", "니엄", "니애미", "니애비", "노애미", "노모",
    "모친", "부친", "엄빠", "아빠", "아버지", "부모님", "느그엄마", "느그애미", "느그애비", "느그에미", "느그에비", "너거애미", "너거애비", "너거어마이",
    "너거에미", "너거에비", "뉘미랄", "뉘미럴", "니머럴", "니매럴", "니매랄", "니미랄", "니미롤", "애미년", "애비년", "애미새", "애비새", "어머님", "할머니",
    "할아버지", "느그", "니애", "너엄", "너애", "느그아버지", "느그아빠", "느그어머니", "느그엄", "느그애", "느금엄마", "느금아비", "어머니없", "엄마없",
    "애비없", "애미없", "애미뒤", "애비뒤", "엄마뒤", "어머니뒤", "호로", "후레", "패드립", "니엄빠", "니애비년", "니애미년", "느그부모", "애미충", "애비충",
    "엄마충", "아빠충", "어머니충", "엄빠충", "애창년", "애창놈",
]
FAMILY_PREFIXES = [
    "누구", "니네", "너네", "너희", "느그", "너거", "느금", "너엄", "너애", "니애", "니엄", "니", "네", "쟤", "걔", "그놈", "이놈",
]
FAMILY_TARGETS = [
    "어머니", "어머님", "엄마", "애미", "애비", "아비", "에미", "에비", "어미", "아버지", "아빠", "모친", "부친", "부모", "가족", "할매", "할배",
    "할머니", "할아버지", "누나", "형", "동생",
]
KOREAN_SEXUAL = [
    "섹스", "섹쓰", "섹쑤", "섹녀", "섹걸", "섹기", "섹끼", "섹보지", "섹파트너", "섹하자", "섹하장", "섹티쉬", "섹남", "섹마", "섹수", "야애니",
    "야설", "음란", "음란물", "음담패설", "포르노", "뽀르노", "뻐르노", "헨타이", "성인물", "성인방송", "성인용품", "성욕", "성폭행", "성폭력", "성관계",
    "성경험", "성체위", "강간", "윤간", "근친", "근친상간", "수간섹스", "스와핑", "난교", "매춘", "사창가", "룸섹스", "조건만남", "성매매", "원조교제",
    "몸파는", "몸파라", "창녀", "창부", "갈보", "잡년", "걸레년", "화냥년", "계집년", "암캐", "변태", "변녀", "변섹", "색녀", "색마", "색걸", "색골",
    "색귀", "색뀌", "보쥐", "뽀지", "뽀쥐", "보오지", "뽀져", "보져", "자쥐", "딸딸이", "딸따리", "딸치", "딸순이", "딸녀", "자위행위", "자위질",
    "자위기구", "사까시", "사까쉬", "사카시", "사카씨", "빠구리", "빠꾸리", "빠구뤼", "젖탱이", "젖탱", "가슴빨아", "가슴핥아", "가슴빨어", "가슴만져", "몰카",
    "오나홀", "펠라치오", "커닐링구스", "오르가즘", "로리타", "로리콘", "쇼타콘", "로리물", "핸드잡", "풋잡", "누드사진", "누드화보", "알몸사진", "개보지",
    "니조개", "쌍보지", "백보지", "굿보지", "보지털", "자지털", "야한", "야한사진", "야한영상", "애널섹스", "펠라", "커닐", "리벤지포르노", "불법촬영",
    "딥페이크", "성희롱", "성추행", "성고문", "성인영상", "성인사이트", "성인웹툰", "성인만화", "성인잡지", "야외노출", "노출증", "음란행위", "공공장소성행위",
    "성기노출", "섹스하자", "섹스영상", "섹스사진", "야동사이트", "야동사진",
]
# 짧거나 일상 단어와 겹치기 쉬운 항목은 '단어 경계(토큰 시작/끝)'에서만 차단한다.
BOUNDARY_TERMS = [
    ("보지", "sexual"), ("자지", "sexual"), ("후장", "sexual"), ("거유", "sexual"), ("빈유", "sexual"), ("야동", "sexual"),
    ("색스", "sexual"), ("색쓰", "sexual"), ("새키", "profanity"), ("새킈", "profanity"), ("상년", "profanity"),
    ("상놈", "profanity"), ("니어미", "family"), ("니에미", "family"), ("니에비", "family"), ("폐급", "slang"),
    ("존예", "slang"), ("존멋", "slang"), ("존좋", "slang"), ("존못", "slang"), ("존웃", "slang"), ("누나", "family"),
    ("동생", "family"), ("가족", "family"), ("부모", "family"), ("할매", "family"), ("할배", "family"), ("조부", "family"),
    ("조모", "family"), ("아비", "family"), ("어미", "family"), ("고아", "family"), ("고모", "family"), ("형제", "family"),
    ("자매", "family"), ("삼촌", "family"), ("형아", "family"), ("형님", "family"), ("호구", "slang"), ("자위", "sexual"),
    ("야사", "sexual"), ("걸레", "sexual"),
]
# 한두 글자라 일반 단어 내부에 우연히 들어가기 쉬운 항목은 '토큰 전체 정확 일치'에서만 차단한다.
EXACT_TERMS = [
    ("형", "family"), ("이모", "family"), ("에미", "family"), ("에비", "family"), ("애창", "family"), ("한남", "hate"),
    ("한녀", "hate"), ("야스", "sexual"), ("애널", "sexual"), ("로리", "sexual"),
]
# 숫자가 포함된 금칙어 (숫자를 보존한 압축 채널에서 검사)
DIGIT_TERMS = [
    ("19금", "sexual"), ("18금", "sexual"),
]
# 정상 단어 안에 우연히 겹치는 경우를 제거할 허용 표현 (매칭 전에 삭제)
SAFE_WORDS = [
    "노모드", "시발점", "보지마", "보지않", "보지못", "보지도", "자지러", "자지않", "자지못", "자지마", "섹션", "섹터", "등신대", "애자일", "폐급수",
    "수간호사", "유모차",
]
JAMO_BLOCKED = [
    "ㄴㄱㅁ", "ㄴㄱㅂ", "ㄴㅇㅁ", "ㄱㅅㄲ", "ㅅㅂ", "ㅆㅂ", "ㅅㅍ", "ㅆㅍ", "ㅂㅅ", "ㅈㄹ", "ㅅㄲ", "ㅈㄴ", "ㅈ같", "ㄲㅈ", "ㅇㅊ", "ㅇㅅ", "ㅇㅁ",
    "ㅄ", "ㅆㅅ", "ㄴㅁ", "ㅁㅊ", "ㅅㅅ", "ㅂㅈ", "ㅈㅈ", "ㅁㅊㄴ", "ㅅㅂㄴ", "ㅅㅂㄹ", "ㅆㅂㄴ", "ㅆㅂㄹ", "ㅈㄹㅂ", "ㅂㅅㄴ", "ㅂㅅㄹ", "ㅁㅊㅅㄲ",
    "ㅈㄴㅅㄲ", "ㄱㅅㄲㅇ", "ㅅㅂㅅㄲ", "ㅆㅂㅅㄲ",
]
# 음절 + 자모 약어가 섞인 우회 표기 (섹ㅅ, 보ㅈ, 자ㅈ, ㅅ발)
MIXED_BLOCKED = [
    ("섹ㅅ", "sexual"), ("섹ㅆ", "sexual"), ("보ㅈ", "sexual"), ("자ㅈ", "sexual"), ("ㅅ발", "profanity"),
    ("ㅆ발", "profanity"), ("ㅅ빨", "profanity"), ("ㅆ빨", "profanity"), ("씨ㅂ", "profanity"), ("시ㅂ", "profanity"),
    ("좃ㅈ", "sexual"), ("ㅈ같", "profanity"),
]
# 영문 비속어·성적 표현·혐오 표현·한국어 로마자 표기 — 토큰 정확 일치 + 2개 이상 토큰 결합 시 경계 가로지르기만 허용
ENGLISH_WORDS = [
    "fuck", "fucking", "fucker", "fucked", "motherfucker", "motherfuck", "fck", "fuk", "shit", "shitty",
    "bullshit", "shithole", "bitch", "bitches", "bitching", "sonofabitch", "bastard", "bastards", "asshole",
    "assholes", "dumbass", "jackass", "dick", "dickhead", "cock", "cunt", "pussy", "whore", "slut", "twat",
    "wanker", "bollocks", "prick", "nigger", "nigga", "niggers", "faggot", "fag", "fags", "retard", "retarded",
    "porn", "rape", "nazi", "hitler", "kkk", "sexy", "sex", "boobs", "penis", "vagina", "fucks", "fuckers",
    "fuckin", "fukin", "fuks", "fuking", "fcking", "fcuk", "fcuking", "phuck", "fux", "motherfuckers",
    "motherfucking", "clusterfuck", "fuckface", "fuckhead", "fuckboy", "fuckwit", "fucktard", "fucktards",
    "fuckstick", "fuckoff", "fuckyou", "fucku", "fuckme", "fuckall", "fuckery", "shits", "shittier",
    "shittest", "shithead", "shitheads", "shitface", "shitbag", "shitbags", "shitholes", "shitting",
    "bullshitting", "bullshitter", "horseshit", "dipshit", "dipshits", "batshit", "apeshit", "pieceofshit",
    "shitstain", "shitlord", "bitchy", "bitched", "bitchass", "bitchface", "sonofabitches", "bitchslap", "ass",
    "asses", "arse", "arses", "arsehole", "arseholes", "asshat", "asshats", "asswipe", "asswipes", "asslick",
    "asslicker", "assfuck", "assfucker", "assclown", "asscrack", "assmunch", "smartass", "dumbasses",
    "jackasses", "fatass", "hardass", "lardass", "kissass", "dicks", "dickheads", "dickface", "dickwad",
    "dickweed", "dickhole", "dickless", "bigdick", "cockhead", "cocks", "cocksucker", "cocksuckers",
    "cockface", "cockbite", "blackcock", "bigcock", "dildo", "dildos", "schlong", "pricks", "prickface",
    "twats", "twatface", "wank", "wanks", "wanking", "wankers", "knobhead", "bellend", "bollock", "cunts",
    "cuntface", "cunthead", "cuntlicker", "cuntshit", "pussies", "pussylicker", "pussylover", "pussyfucker",
    "pussydestroyer", "whorehouse", "whores", "whoring", "sluts", "slutty", "slutting", "slutbag",
    "twatwaffle", "skank", "skanks", "skanky", "sexual", "sexually", "sexuality", "sexcam", "sexting", "sext",
    "sexts", "sexo", "sexgod", "sextoy", "sextoys", "sexshop", "sexvideo", "sexvideos", "sexporn", "porno",
    "pornography", "pornhub", "pornstar", "pornstars", "pornographic", "nsfw", "xxx", "hentai", "ecchi",
    "yaoi", "yiff", "yiffy", "fap", "faps", "fapping", "fapped", "fapper", "fappers", "cum", "cums", "cumming",
    "cumshot", "cumshots", "cumslut", "cumdump", "cumstain", "cumface", "cumdumpster", "jizz", "jizzes",
    "jizzed", "orgasm", "orgasms", "orgasmic", "masturbate", "masturbates", "masturbating", "masturbation",
    "masturbator", "blowjob", "blowjobs", "handjob", "handjobs", "footjob", "rimjob", "rimjobs", "deepthroat",
    "threesome", "foursome", "gangbang", "gangbangs", "gangrape", "rapes", "raped", "raping", "rapist",
    "rapists", "molest", "molester", "molested", "incest", "pedophile", "pedophilia", "paedophile",
    "pedophiles", "pedo", "pedos", "lolicon", "shotacon", "bdsm", "bondage", "fetish", "fetishes", "swinger",
    "swingers", "orgy", "orgies", "creampie", "creampies", "bukkake", "fellatio", "cunnilingus", "anilingus",
    "anal", "anus", "semen", "sperm", "horny", "hornier", "nude", "nudes", "nudity", "doggystyle", "milf",
    "milfs", "bbw", "gilf", "dilf", "clit", "clits", "clitoris", "vulva", "vulvas", "labia", "nipple",
    "nipples", "boob", "boobies", "booby", "tits", "titties", "titty", "tittie", "bigtits", "bigboobs",
    "areola", "areolae", "ballsack", "ballsacks", "shemale", "shemales", "tranny", "trannies", "futanari",
    "pegging", "rimming", "sodomy", "sodomize", "bestiality", "zoophilia", "necrophilia", "niggas", "nigglet",
    "nigglets", "faggots", "faggotry", "fagot", "fagots", "retards", "retardedly", "retarding", "trannies",
    "dyke", "dykes", "kike", "kikes", "spic", "spics", "chink", "chinks", "wetback", "wetbacks", "beaner",
    "beaners", "coon", "coons", "darkie", "darkies", "towelhead", "towelheads", "raghead", "ragheads", "honky",
    "honkies", "gook", "gooks", "paki", "pakis", "spaz", "spazz", "spastic", "mongoloid", "mongoloids",
    "neonazi", "neonazis", "nazis", "swastika", "whitepower", "whitesupremacy", "heilhitler", "kys", "sibal",
    "sipal", "ssibal", "ssipal", "shibal", "siball", "sibalnom", "byungsin", "byeongsin", "byungshin",
    "byeongshin", "jiral", "jirall", "jiralnom", "jotgat", "jot", "jotna", "jonna", "jondda", "gaesaekki",
    "gaesekki", "gaeseggi", "gaesakki", "gyesaekki", "aemi", "eomma", "appa", "ssibalnom", "fack", "facking",
    "facker", "fackers", "fucknut", "fucknuts", "fuckstain", "fuckstains", "fuckholes", "fuckwad", "fuckwits",
    "fuckup", "fuckups", "fuckshit", "fuckers", "fuckface", "bullcrap", "crap", "crappy", "crapper", "biatch",
    "biatches", "damn", "damned", "goddamn", "goddamned", "idiot", "idiots", "idiotic", "idiotically", "moron",
    "morons", "moronic", "stupid", "stupider", "stupidest", "stupidity", "dumb", "dumber", "dumbest", "loser",
    "losers", "dork", "dorks", "dorky", "noob", "noobs", "noobish", "suck", "sucks", "sucked", "sucker",
    "suckers", "suckmy", "suckme", "suckit", "scum", "scumbag", "scumbags", "wtf", "stfu", "gtfo",
    "killyourself", "killyourselves", "bimbo", "bimbos", "boner", "boners", "thot", "thots", "cuck", "cucks",
    "incel", "incels", "paedo", "paedos", "loli", "lolis", "shota", "shotas", "jerkoff", "jackoff", "titjob",
    "titfuck", "onlyfans", "kraut", "krauts", "wop", "wops", "dago", "dagos", "guido", "guidos", "whitetrash",
    "aebi", "nimiral", "nimir", "nimilal", "neogeum", "neogeumma", "neogeur", "gaejot", "ssibaru", "sibaru",
    "sibarnom", "jiralnom", "ssibalnyun", "gaenyeon", "appaya",
]
ENGLISH_CROSS_MIN_LEN = 3
_CHOSEONG = list("ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ")
_JUNGSEONG = list("ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ")
_JONGSEONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
_INVISIBLE_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad\u180e]")
_HANGUL_JAMO_RE = re.compile(r"[가-힣ㄱ-ㅎㅏ-ㅣ]")
_HANGUL_JAMO_CLASS = r"[가-힣ㄱ-ㅎㅏ-ㅣ]"
# NFKC 가 호환 겹받침(ㅄ·ㄳ·ㄵ …)을 고립 자모(U+1121 등)로 바꿔 버리는 것을 되돌리는 역방향 표
_JONGSEONG_NFKC_BACKMAP = {}
for _j in _JONGSEONG:
    if len(_j) == 1:
        _nk = unicodedata.normalize("NFKC", _j)
        if len(_nk) == 1:
            _JONGSEONG_NFKC_BACKMAP[ord(_nk)] = _j
# 두벌식 키보드로 한글을 영문 자판에 잘못 친 경우 (예: tlqkf → 시발, djajsl → 어머니)
_QWERTY_TO_JAMO = {
    "q": "ㅂ", "w": "ㅈ", "e": "ㄷ", "r": "ㄱ", "t": "ㅅ", "y": "ㅛ", "u": "ㅕ", "i": "ㅑ", "o": "ㅐ", "p": "ㅔ",
    "a": "ㅁ", "s": "ㄴ", "d": "ㅇ", "f": "ㄹ", "g": "ㅎ", "h": "ㅗ", "j": "ㅓ", "k": "ㅏ", "l": "ㅣ",
    "z": "ㅋ", "x": "ㅌ", "c": "ㅊ", "v": "ㅍ", "b": "ㅠ", "n": "ㅜ", "m": "ㅡ",
}
# 키릴·그리스 등 유사 문자(호모글리프)를 라틴 소문자로 접는다 (оh비 → oh비 → 애비)
_HOMOGLYPH_MAP = {
    "а": "a", "в": "b", "е": "e", "ё": "e", "к": "k", "м": "m", "н": "h", "о": "o", "р": "p",
    "с": "c", "т": "t", "у": "y", "х": "x", "ѕ": "s", "і": "i", "ї": "i", "ј": "j", "ԁ": "d",
    "ԛ": "q", "ԝ": "w", "ѡ": "w", "һ": "h", "ӏ": "l", "и": "u", "п": "n", "г": "r", "б": "b",
    "α": "a", "β": "b", "γ": "y", "δ": "d", "ε": "e", "ζ": "z", "η": "n", "θ": "o", "ι": "i",
    "κ": "k", "λ": "n", "μ": "m", "ν": "v", "ξ": "e", "ο": "o", "π": "p", "ρ": "p", "σ": "s",
    "ς": "s", "τ": "t", "υ": "u", "φ": "f", "χ": "x", "ψ": "y", "ω": "w",
}


def _fold_homoglyphs(text):
    return "".join(_HOMOGLYPH_MAP.get(ch, ch) for ch in text)


def _fold_mixed_obfuscation(text):
    """한영·숫자·시각/음가 결합 우회를 한글 음가로 접는다.
    OH/oh/0H/o1/oㅣ/oㅐ/oㅔ → 애 (OH비 → 애비, OH미 → 애미), ae → 애,
    엄m → 엄마, 어m니 → 어머니, 애b/애p → 애비, 병s → 병신.
    이 채널은 한글 목록 검사에만 쓰므로 ohio·ohm·echo·john 같은 정상 영문은 통과한다."""
    out = text.lower()
    out = re.sub(r"[o0][h1ㅣㅐㅔ]", "애", out)
    out = out.replace("ae", "애")
    out = out.replace("엄m", "엄마")
    out = out.replace("어m", "어머")
    out = re.sub(r"애[bp]", "애비", out)
    out = out.replace("병s", "병신")
    return out


def _restore_compat_jamo(text):
    out = []
    for ch in text:
        cp = ord(ch)
        if 0x1100 <= cp <= 0x1112:
            out.append(_CHOSEONG[cp - 0x1100])
        elif 0x1113 <= cp <= 0x115F:
            out.append(_JONGSEONG_NFKC_BACKMAP.get(cp, ch))
        elif 0x1161 <= cp <= 0x1175:
            out.append(_JUNGSEONG[cp - 0x1161])
        elif 0x11A8 <= cp <= 0x11C2:
            out.append(_JONGSEONG[cp - 0x11A8 + 1])
        else:
            out.append(ch)
    return "".join(out)


def _compose_jamo(text):
    chars = list(text)
    out = []
    i = 0
    n = len(chars)
    while i < n:
        c = chars[i]
        cho_idx = _CHOSEONG.index(c) if c in _CHOSEONG else -1
        jung_idx = _JUNGSEONG.index(chars[i + 1]) if cho_idx >= 0 and i + 1 < n and chars[i + 1] in _JUNGSEONG else -1
        if cho_idx >= 0 and jung_idx >= 0:
            jong_idx = 0
            if i + 2 < n and chars[i + 2] in _JONGSEONG[1:]:
                cand = _JONGSEONG.index(chars[i + 2])
                if cand > 0:
                    next_is_vowel = i + 3 < n and chars[i + 3] in _JUNGSEONG
                    if not next_is_vowel:
                        jong_idx = cand
            code = 0xAC00 + (cho_idx * 21 + jung_idx) * 28 + jong_idx
            out.append(chr(code))
            i += 3 if jong_idx > 0 else 2
        else:
            out.append(c)
            i += 1
    return "".join(out)


def _collapse_repeats(text):
    out = []
    prev = ""
    for ch in text:
        if ch != prev:
            out.append(ch)
        prev = ch
    return "".join(out)


def _strip_filler_syllables(text):
    out = []
    for ch in text:
        code = ord(ch)
        if 0xAC00 <= code <= 0xD7A3:
            idx = code - 0xAC00
            cho = idx // 588
            jung = (idx % 588) // 28
            if cho == 11 and out:
                prev_code = ord(out[-1])
                if 0xAC00 <= prev_code <= 0xD7A3:
                    prev_jung = ((prev_code - 0xAC00) % 588) // 28
                    if prev_jung == jung:
                        continue
        out.append(ch)
    return "".join(out)


def _leet_to_letters(text):
    for a, b in (("0", "o"), ("1", "i"), ("3", "e"), ("4", "a"), ("5", "s"), ("7", "t"), ("8", "b"), ("9", "g"), ("@", "a"), ("$", "s"), ("!", "i"), ("€", "e")):
        text = text.replace(a, b)
    return text


def _leet_alt(text):
    """보조 leet 복원: 1을 l 로도 읽는다 (s1ut → slut)."""
    for a, b in (("0", "o"), ("1", "l"), ("3", "e"), ("4", "a"), ("5", "s"), ("7", "t"), ("8", "b"), ("9", "g"), ("@", "a"), ("$", "s"), ("!", "i"), ("€", "e")):
        text = text.replace(a, b)
    return text


def _strip_safe_words(text):
    out = text
    for safe in SAFE_WORDS:
        if safe in out:
            out = out.replace(safe, "")
    return out


def _qwerty_to_hangul(text):
    runs = re.findall(r"[a-z]+", text)
    out = []
    for run in runs:
        mapped = "".join(_QWERTY_TO_JAMO.get(ch, "") for ch in run)
        out.append(_compose_jamo(mapped))
    return " ".join(out)


def _loose_strip_safe_words(text):
    out = text
    sep = "[^가-힣ㄱ-ㅎㅏ-ㅣ]*"
    for safe in SAFE_WORDS:
        pattern = sep.join(re.escape(ch) for ch in safe)
        out = re.sub(pattern, "", out)
    return out


def _boundary_tokens_from(cleaned):
    raw_tokens = re.findall(r"[가-힣]+", _loose_strip_safe_words(cleaned))
    tokens = []
    i = 0
    while i < len(raw_tokens):
        if len(raw_tokens[i]) == 1:
            j = i
            while j < len(raw_tokens) and len(raw_tokens[j]) == 1:
                j += 1
            if j - i >= 2:
                for a in range(i, j):
                    for b in range(a + 2, j + 1):
                        tokens.append("".join(raw_tokens[a:b]))
                i = j
                continue
        tokens.append(raw_tokens[i])
        i += 1
    return tokens


def _unique(items):
    return list(dict.fromkeys(items))


def _korean_candidates_from(cleaned):
    hangul = "".join(re.findall(r"[가-힣]+", cleaned))
    if not hangul:
        return []
    compact = _collapse_repeats(hangul)
    no_filler = _collapse_repeats(_strip_filler_syllables(compact))
    raw_no_filler = _strip_filler_syllables(hangul)
    cands = []
    for c in (hangul, compact, no_filler, raw_no_filler):
        c = _strip_safe_words(c)
        if c and c not in cands:
            cands.append(c)
    return cands


def detect_profanity(value):
    """서버 이름·MOTD·링크 이름 비속어/은어/성적 표현/혐오·가족 지칭(패드립) 감지 (v2)."""
    raw = "" if value is None else str(value)
    if not raw.strip():
        return {"blocked": False, "matches": [], "reason": None}
    # 0) NFKC · 제로폭 제거 · 소문자 · 호모글리프 접기 → 호환 자모 복원 → 음절 조합
    normalized = _fold_homoglyphs(_INVISIBLE_RE.sub("", unicodedata.normalize("NFKC", raw)).lower())
    cleaned = _compose_jamo(_restore_compat_jamo(normalized))
    # 우회 표기용: ^/人 → ㅅ, |/1/!/l/i(한글 사이) → ㅣ, r(한글 사이) → ㅏ
    evasion = (
        cleaned.replace("^", "ㅅ").replace("人", "ㅅ")
        .replace("|", "ㅣ").replace("1", "ㅣ").replace("!", "ㅣ")
    )
    evasion = re.sub(r"(?<=[가-힣ㄱ-ㅎㅏ-ㅣ])[li](?=[가-힣ㄱ-ㅎㅏ-ㅣ])", "ㅣ", evasion)
    evasion = re.sub(r"(?<=[가-힣ㄱ-ㅎㅏ-ㅣ])r(?=[가-힣ㄱ-ㅎㅏ-ㅣ])", "ㅏ", evasion)
    cleaned_evasion = _compose_jamo(evasion)
    # 자모·음절 사이 공백/기호를 모두 붙여 다시 조합 (ㅅ ㅣ ㅂ ㅏ ㄹ → 시발, 어 머 니 → 어머니)
    cleaned_tight = _compose_jamo(re.sub(r"[^가-힣ㄱ-ㅎㅏ-ㅣ]", "", cleaned_evasion))
    # 한영·숫자 결합 우회 채널 (OH비 → 애비, ae미 → 애미, 엄M → 엄마, 애B → 애비)
    mixed_compact_source = re.sub(r"[^가-힣ㄱ-ㅎㅏ-ㅣa-z0-9]", "", cleaned_evasion)
    mixed_folded = _fold_mixed_obfuscation(cleaned_evasion)
    mixed_compact_folded = _fold_mixed_obfuscation(mixed_compact_source)
    # 두벌식 영문 타자 우회 (tlqkf → 시발, djajsl → 어머니) — 음절 검사에만 사용
    qwerty_hangul = _qwerty_to_hangul(cleaned)

    matches = []
    seen = set()

    def add(term, category):
        key = (category, term)
        if key not in seen:
            seen.add(key)
            matches.append({"term": term, "category": category})

    # 1) 초성/자모 우회 (완성된 한글 음절 제외)
    for source in _unique([cleaned, cleaned_evasion, cleaned_tight, mixed_compact_folded]):
        for run in re.findall(r"[ㄱ-ㅎ]+", source):
            collapsed = _collapse_repeats(run)
            for bad in JAMO_BLOCKED:
                if bad in run or bad in collapsed:
                    add(bad, "jamo")

    # 2) 한글 정규화 후보 문자열: 원문/우회/공백제거/한영결합
    hangul_candidates = _unique(
        _korean_candidates_from(cleaned)
        + _korean_candidates_from(cleaned_evasion)
        + _korean_candidates_from(cleaned_tight)
        + _korean_candidates_from(mixed_folded)
        + _korean_candidates_from(mixed_compact_folded)
    )

    def check_list(words, category, candidates):
        for term in words:
            for cand in candidates:
                if term in cand:
                    add(term, category)
                    break

    check_list(KOREAN_PROFANITY, "profanity", hangul_candidates)
    check_list(KOREAN_SLANG, "slang", hangul_candidates)
    check_list(KOREAN_HATE, "hate", hangul_candidates)
    check_list(KOREAN_FAMILY, "family", hangul_candidates)
    check_list(KOREAN_SEXUAL, "sexual", hangul_candidates)

    # 2-a) 숫자를 보존한 압축 채널 (19금 · 19 금 같은 표기)
    compact_sources = _unique([
        re.sub(r"[^가-힣ㄱ-ㅎㅏ-ㅣa-z0-9]", "", cleaned),
        mixed_compact_source,
        mixed_compact_folded,
    ])
    for term, category in DIGIT_TERMS:
        if any(term in s for s in compact_sources):
            add(term, category)

    # 2-b) 두벌식 영문 타자 우회 후보 (음절 목록만 검사)
    qwerty_candidates = _unique(
        _korean_candidates_from(qwerty_hangul)
        + _korean_candidates_from(_fold_mixed_obfuscation(qwerty_hangul))
    )
    if qwerty_candidates:
        check_list(KOREAN_PROFANITY, "profanity", qwerty_candidates)
        check_list(KOREAN_SLANG, "slang", qwerty_candidates)
        check_list(KOREAN_HATE, "hate", qwerty_candidates)
        check_list(KOREAN_FAMILY, "family", qwerty_candidates)
        check_list(KOREAN_SEXUAL, "sexual", qwerty_candidates)

    # 2-c) 경계 제한 항목 (보지·자지·후장·야동·누나·가족·형제 등): 한글 토큰의 시작 또는 끝에서만 차단
    has_hangul = bool(_HANGUL_JAMO_RE.search(cleaned))
    boundary_tokens = _unique(
        _boundary_tokens_from(cleaned) + _boundary_tokens_from(cleaned_evasion)
        + _boundary_tokens_from(cleaned_tight) + _boundary_tokens_from(mixed_compact_folded)
        + ([] if has_hangul else _boundary_tokens_from(qwerty_hangul))
    )
    for token in boundary_tokens:
        if not token:
            continue
        for term, category in BOUNDARY_TERMS:
            if token.startswith(term) or token.endswith(term):
                add(term, category)
        # 2-c-2) 정확 일치 전용 항목 (형·이모·에미·에비·애창·한남·한녀·야스·애널·로리)
        for term, category in EXACT_TERMS:
            if token == term:
                add(term, category)

    # 2-d) 음절 + 자모 약어 혼합 우회 (섹ㅅ, 보ㅈ, 자ㅈ, ㅅ발, ㅆ발)
    for source in _unique([cleaned_evasion, cleaned_tight, qwerty_hangul, mixed_folded, mixed_compact_folded]):
        mixed = _collapse_repeats(re.sub(r"[^가-힣ㄱ-ㅎㅏ-ㅣ]", "", source))
        for pattern, category in MIXED_BLOCKED:
            if pattern in mixed:
                add(pattern, category)

    # 3) 패드립 조합 패턴
    for cand in hangul_candidates:
        for prefix in FAMILY_PREFIXES:
            start = 0
            while True:
                at = cand.find(prefix, start)
                if at < 0:
                    break
                rest = cand[at + len(prefix):at + len(prefix) + 8]
                if any(t in rest for t in FAMILY_TARGETS):
                    add(prefix + "+" + next(t for t in FAMILY_TARGETS if t in rest), "family")
                    break
                start = at + 1

    # 4) 영문 비속어 (leet 복원): 토큰 정확 일치 + 2개 이상 토큰 결합 시 경계 가로지르기만 허용
    leet = _leet_to_letters(cleaned)
    leet_alt = _leet_alt(cleaned)
    word_set = set(ENGLISH_WORDS)

    for source in (cleaned, leet, leet_alt):
        for tok in re.findall(r"[a-z]+", source):
            if tok in word_set:
                add(tok, "latin")
            collapsed_tok = _collapse_repeats(tok)
            if collapsed_tok in word_set:
                add(collapsed_tok, "latin")

    def check_cross_token(tokens):
        if len(tokens) < 2:
            return
        compact = ""
        boundaries = []
        for tok in tokens:
            boundaries.append(len(compact))
            compact += tok
        boundary_set = set(boundaries)
        boundary_set.add(len(compact))
        for word in ENGLISH_WORDS:
            if len(word) < ENGLISH_CROSS_MIN_LEN:
                continue
            start = 0
            while True:
                at = compact.find(word, start)
                if at < 0:
                    break
                end = at + len(word)
                crosses = any(at < b < end for b in boundaries)
                aligned = at in boundary_set or end in boundary_set
                if crosses and aligned:
                    add(word, "latin")
                start = at + 1

    for source in (cleaned, leet, leet_alt):
        raw_tokens = re.findall(r"[a-z]+", source)
        check_cross_token(raw_tokens)
        collapsed_tokens = [_collapse_repeats(t) for t in raw_tokens]
        if collapsed_tokens != raw_tokens:
            check_cross_token(collapsed_tokens)

    return {
        "blocked": bool(matches),
        "matches": matches,
        "reason": PROFANITY_BLOCK_MESSAGE if matches else None,
    }


SERVER_ERROR_RE = re.compile(
    r"(?i)(\b(?:ERROR|FATAL|SEVERE)\b"
    r"|OutOfMemoryError"
    r"|UnsupportedClassVersionError"
    r"|Invalid or corrupt jarfile"
    r"|Failed to bind to port"
    r"|Failed to bind to UDP"
    r"|Unable to start Geyser"
    r"|Address already in use"
    r"|You need to agree to the EULA"
    r"|Crash report"
    r"|Exception in thread"
    r"|java\.(?:lang|io|net|util)\.[A-Za-z0-9_]*Exception"
    r"|Could not load 'plugins"
    r"|UnknownDependencyException"
    r"|InvalidPluginException"
    r"|NoClassDefFoundError"
    r"|ClassNotFoundException"
    r"|session\.lock"
    r"|Outdated (?:client|server)"
    r"|Failed to load chunk"
    r"|Server has not responded for"
    r"|No space left on device"
    r"|Invalid maximum heap size"
    r"|Could not reserve enough space"
    r"|no main manifest attribute"
    r"|Failed to verify username"
    r"|Authentication servers are down)"
)

WEBHOOK_REDACT_RE = re.compile(r"https://discord(?:app)?\.com/api/webhooks/\S+", re.IGNORECASE)


def redact_secrets(text):
    if not text:
        return ""
    return WEBHOOK_REDACT_RE.sub("[REDACTED_DISCORD_WEBHOOK]", str(text))


def _sanitize_tag(tag):
    cleaned = re.sub(r"[^a-zA-Z0-9가-힣_-]+", "_", str(tag or "general")).strip("_")
    return cleaned[:40] or "general"


def _active_log_path(prefix):
    """오늘 날짜 기준 활성 .txt 로그 파일 경로를 반환하고 5MB 초과 시 _partN.txt로 회전합니다."""
    date_str = datetime.now().strftime("%Y-%m-%d")
    base_name = f"{prefix}_{date_str}"
    part = 1
    while True:
        suffix = "" if part == 1 else f"_part{part}"
        path = os.path.join(LOGS_DIR, f"{base_name}{suffix}.txt")
        if not os.path.exists(path):
            return path
        try:
            if os.path.getsize(path) < MAX_LOG_FILE_BYTES:
                return path
        except OSError:
            return path
        part += 1
        if part > 100:
            return path


def _append_log_line(prefix, line):
    with log_file_lock:
        try:
            os.makedirs(LOGS_DIR, exist_ok=True)
            path = _active_log_path(prefix)
            with open(path, "a", encoding="utf-8", errors="replace") as f:
                f.write(line + "\n")
                f.flush()
            return path
        except Exception as e:
            try:
                sys.stderr.write(f"[로그 파일 쓰기 실패] {type(e).__name__}: {e}\n")
            except (OSError, ValueError, AttributeError):
                # stderr 자체를 사용할 수 없는 환경(창 없는 실행 등)에서는 더 기록할 곳이 없어 무시합니다.
                pass
            return None


def cleanup_old_logs():
    """오래된 일별 로그 파일(MAX_LOG_DAYS 초과)과 오래된 오류 리포트(MAX_ERROR_REPORTS 초과)를 정리합니다."""
    cutoff = datetime.now() - timedelta(days=MAX_LOG_DAYS)
    with log_file_lock:
        try:
            for fn in os.listdir(LOGS_DIR):
                if not fn.lower().endswith(".txt"):
                    continue
                if fn.lower() == "launcher_log.txt":
                    continue
                m = re.search(r"(\d{4}-\d{2}-\d{2})", fn)
                if m:
                    try:
                        dt = datetime.strptime(m.group(1), "%Y-%m-%d")
                        if dt < cutoff:
                            os.remove(os.path.join(LOGS_DIR, fn))
                    except Exception as e:
                        add_log(f"[로그 정리 경고] 오래된 로그 파일 처리 실패 ({fn}): {type(e).__name__}: {e}", level="WARN")
        except Exception as e:
            add_log(f"[로그 정리 경고] 로그 폴더 정리 실패: {type(e).__name__}: {e}", level="WARN")

        try:
            reports = []
            for fn in os.listdir(ERROR_REPORT_DIR):
                if fn.lower().endswith(".txt"):
                    p = os.path.join(ERROR_REPORT_DIR, fn)
                    try:
                        reports.append((os.stat(p).st_mtime, p))
                    except OSError:
                        pass
            reports.sort(key=lambda x: x[0], reverse=True)
            for _, old_path in reports[MAX_ERROR_REPORTS:]:
                try:
                    os.remove(old_path)
                except Exception as e:
                    add_log(f"[로그 정리 경고] 오래된 오류 리포트 삭제 실패 ({os.path.basename(old_path)}): {type(e).__name__}: {e}", level="WARN")
        except Exception as e:
            add_log(f"[로그 정리 경고] 오류 리포트 폴더 정리 실패: {type(e).__name__}: {e}", level="WARN")


def add_log(msg, level="INFO", category="app"):
    """메모리 콘솔과 logs/*.txt 파일 양쪽에 동시에 로그를 기록합니다."""
    now = datetime.now()
    short_ts = now.strftime("%H:%M:%S")
    full_ts = now.strftime("%Y-%m-%d %H:%M:%S")
    safe_msg = redact_secrets(msg)
    lvl = str(level or "INFO").upper()

    if category == "server":
        mem_line = f"[{short_ts}] [SERVER/{lvl}] {safe_msg}"
        file_line = f"[{full_ts}] [{lvl}] {safe_msg}"
    else:
        mem_line = f"[{short_ts}] [{lvl}] {safe_msg}"
        file_line = f"[{full_ts}] [{lvl}] {safe_msg}"

    with state_lock:
        logs.append(mem_line)
        if category == "server":
            server_logs.append(mem_line)
        else:
            app_logs.append(mem_line)

    prefix = "mc_server" if category == "server" else "app_activity"
    _append_log_line(prefix, file_line)


def atomic_write_text(path, text):
    parent = os.path.dirname(path) or "."
    os.makedirs(parent, exist_ok=True)
    tmp_path = f"{path}.tmp.{threading.get_ident()}"
    with open(tmp_path, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp_path, path)


def _count_error_reports():
    try:
        return sum(1 for f in os.listdir(ERROR_REPORT_DIR) if f.lower().endswith(".txt"))
    except OSError:
        # 폴더가 없거나 읽을 수 없으면 0건으로 처리합니다. (/api/status 폴링마다 호출되므로 로그를 남기지 않음)
        return 0


def _build_env_snapshot():
    with state_lock:
        cur_mode = mode
        cur_prof = applied_profile
        cur_metrics = dict(metrics)
        cur_wd = watchdog_enabled
        cur_backup = last_backup
    return {
        "os": platform.platform(),
        "python": sys.version.splitlines()[0],
        "base_dir": BASE_DIR,
        "local_ip": get_local_ip(),
        "server_running": is_running(),
        "server_jar_exists": os.path.exists(os.path.join(SERVER_DIR, "server.jar")),
        "mode": cur_mode,
        "applied_profile": cur_prof,
        "watchdog_enabled": cur_wd,
        "last_backup": cur_backup or "없음",
        "cpu_percent": cur_metrics.get("cpu", 0),
        "ram_percent": cur_metrics.get("ram", 0),
        "ping_ms": cur_metrics.get("ping", -1),
        "java_ok": cur_metrics.get("java_ok", False),
        "java_version": cur_metrics.get("java_version", "미확인"),
        "plugins": list_plugins(),
    }



def _fallback_diagnose(text, tag="", exit_code=None):
    return {
        "code": "fallback",
        "title": "오류 감지 (세부 진단 확인 필요)",
        "severity": "ERROR",
        "cause": (text or tag or "알 수 없는 오류")[:200],
        "steps": [
            "logs/error_reports/ 폴더의 최신 .txt 파일 내용을 확인하세요.",
            "error_advisor.py 파일이 같은 폴더에 있는지 확인하세요.",
        ],
        "clues": [],
        "quick_action": "open_logs_tab",
        "quick_label": "오류 리포트 열기",
        "matched": False,
        "raw_summary": (text or "")[:200],
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }


def diagnose_and_record(text, tag="", exit_code=None, report_file=None, force=False):
    global active_diagnosis, _diag_seq
    safe_text = redact_secrets(text)
    try:
        if error_advisor is not None:
            diag = error_advisor.diagnose_error(safe_text, tag=tag, exit_code=exit_code)
        else:
            diag = _fallback_diagnose(safe_text, tag=tag, exit_code=exit_code)
    except Exception as e:
        add_log(f"[진단 경고] error_advisor 진단 실패, 기본 진단으로 대체: {type(e).__name__}: {e}", level="WARN")
        diag = _fallback_diagnose(safe_text, tag=tag, exit_code=exit_code)

    diag = dict(diag)
    diag["raw_summary"] = redact_secrets(diag.get("raw_summary", ""))
    diag["cause"] = redact_secrets(diag.get("cause", ""))
    diag["clues"] = [redact_secrets(c) for c in (diag.get("clues") or [])]
    if report_file:
        diag["report_file"] = report_file

    if diag.get("code") == "manual_test":
        with state_lock:
            _diag_seq += 1
            diag["seq"] = _diag_seq
            recent_diagnoses.appendleft(diag)
        return diag

    sig = f"{diag.get('code')}:{diag.get('raw_summary', '')[:80]}"
    now_mono = time.monotonic()
    with state_lock:
        if not force:
            prev_t = _diag_cooldowns.get(sig, 0.0)
            if (now_mono - prev_t) < ERROR_COOLDOWN_SEC:
                return diag
        _diag_cooldowns[sig] = now_mono
        _diag_seq += 1
        diag["seq"] = _diag_seq
        prev = recent_diagnoses[0] if recent_diagnoses else None
        is_dup = bool(prev and prev.get("code") == diag.get("code") and prev.get("raw_summary") == diag.get("raw_summary"))
        if not is_dup:
            recent_diagnoses.appendleft(diag)
        active_diagnosis = diag

    return diag


def save_error_report(tag, summary, exc=None, tb_text=None, extra_lines=None, force=False, severity="ERROR", exit_code=None):
    """
    오류 발생 시 환경 정보 + 트레이스백 + 직전 로그(최대 80줄)를
    logs/error_reports/error_YYYYMMDD_HHMMSS_<tag>.txt 파일로 자동 저장합니다.
    """
    global last_error_report, error_report_count
    if getattr(_in_error_handler, "active", False):
        return None

    if tb_text is None and exc is not None:
        tb_text = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))

    diag_input = "\n".join(
        [str(summary or "")]
        + [str(x) for x in (extra_lines or [])]
        + ([str(tb_text)] if tb_text else [])
        + ([str(exc)] if exc is not None else [])
    )
    diag = diagnose_and_record(diag_input, tag=tag, exit_code=exit_code, force=force)

    with state_lock:
        if not force and not auto_error_save:
            return None

    safe_tag = _sanitize_tag(tag)
    clean_summary = redact_secrets(summary)
    sig = f"{safe_tag}:{clean_summary[:80]}"
    now_mono = time.monotonic()

    if not force:
        with state_lock:
            prev = _error_cooldowns.get(sig, 0.0)
            if (now_mono - prev) < ERROR_COOLDOWN_SEC:
                return None
            _error_cooldowns[sig] = now_mono

    _in_error_handler.active = True
    try:
        os.makedirs(ERROR_REPORT_DIR, exist_ok=True)
        now = datetime.now()
        fname = f"error_{now.strftime('%Y%m%d_%H%M%S_%f')[:19]}_{safe_tag}.txt"
        fpath = os.path.join(ERROR_REPORT_DIR, fname)

        snap = _build_env_snapshot()
        with state_lock:
            recent_app = list(app_logs)[-50:]
            recent_srv = list(server_logs)[-50:]

        diag_block = (
            error_advisor.format_diagnosis_text(diag)
            if error_advisor is not None
            else f"[자동 오류 진단]\n- {diag.get('title')}: {diag.get('cause')}"
        )
        lines = [
            "====================================================================",
            f"  {APP_NAME} {APP_VERSION} - 자동 오류 리포트 & 진단",
            "====================================================================",
            f"발생 시각 : {now.strftime('%Y-%m-%d %H:%M:%S')}",
            f"오류 분류 : {safe_tag}",
            f"심각도    : {severity}",
            f"요약 내용 : {clean_summary}",
            "",
            diag_block,
            "",
            "[실행 환경 스냅샷]",
            f"- OS              : {snap['os']}",
            f"- Python          : {snap['python']}",
            f"- Java 상태       : {'설치됨' if snap['java_ok'] else '미설치'} ({snap['java_version']})",
            f"- server.jar 존재 : {'예' if snap['server_jar_exists'] else '아니오'}",
            f"- 서버 가동 상태  : {'실행 중' if snap['server_running'] else '중지됨'}",
            f"- 운영 모드       : {snap['mode'].upper()} (적용 프로파일: {snap['applied_profile'].upper()})",
            f"- 자동 복구(WD)   : {'ON' if snap['watchdog_enabled'] else 'OFF'}",
            f"- 내부 IP         : {snap['local_ip']}",
            f"- 리소스 상태     : CPU {snap['cpu_percent']}% / RAM {snap['ram_percent']}% / Ping {snap['ping_ms']}ms",
            f"- 최근 백업       : {snap['last_backup']}",
            f"- 설치 플러그인   : {', '.join(snap['plugins']) if snap['plugins'] else '없음'}",
            "",
        ]

        if extra_lines:
            lines.append("[추가 상세 정보]")
            for el in extra_lines:
                lines.append(redact_secrets(el))
            lines.append("")

        if tb_text:
            lines.append("[상세 트레이스백 (Traceback)]")
            lines.append(redact_secrets(tb_text.rstrip()))
            lines.append("")

        lines.append("[오류 직전 앱 동작 로그 (최대 50줄)]")
        lines.extend(recent_app if recent_app else ["(기록 없음)"])
        lines.append("")

        lines.append("[오류 직전 마인크래프트 서버 로그 (최대 50줄)]")
        lines.extend(recent_srv if recent_srv else ["(기록 없음)"])
        lines.append("")

        report_text = "\n".join(lines)
        with log_file_lock:
            atomic_write_text(fpath, report_text)

        cleanup_old_logs()
        with state_lock:
            last_error_report = fname
            error_report_count = _count_error_reports()
            if active_diagnosis and active_diagnosis.get("seq") == diag.get("seq"):
                active_diagnosis["report_file"] = fname
            diag["report_file"] = fname

        add_log(
            f"[오류 자동 진단] {diag.get('title')} -> 해결법과 리포트 저장됨: logs/error_reports/{fname}",
            level="WARN",
            category="app",
        )
        return fname
    except Exception as save_err:
        try:
            sys.stderr.write(f"[오류 리포트 저장 실패] {type(save_err).__name__}: {save_err}\n")
        except (OSError, ValueError, AttributeError):
            # stderr도 사용할 수 없는 환경에서는 더 기록할 곳이 없어 무시합니다.
            pass
        return None
    finally:
        _in_error_handler.active = False


def install_exception_hooks():
    """메인 스레드와 모든 백그라운드 스레드의 미처리 예외를 자동 포착해 txt로 저장합니다."""
    def _sys_hook(exc_type, exc_val, exc_tb):
        if issubclass(exc_type, KeyboardInterrupt):
            sys.__excepthook__(exc_type, exc_val, exc_tb)
            return
        tb = "".join(traceback.format_exception(exc_type, exc_val, exc_tb))
        add_log(f"[치명적 예외] {exc_type.__name__}: {exc_val}", level="CRITICAL", category="app")
        save_error_report("unhandled_main", f"{exc_type.__name__}: {exc_val}", tb_text=tb, force=True, severity="CRITICAL")
        sys.__excepthook__(exc_type, exc_val, exc_tb)

    def _thread_hook(args):
        if issubclass(args.exc_type, (KeyboardInterrupt, SystemExit)):
            return
        tb = "".join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback))
        tname = args.thread.name if args.thread else "unknown_thread"
        add_log(f"[스레드 예외:{tname}] {args.exc_type.__name__}: {args.exc_value}", level="CRITICAL", category="app")
        save_error_report(f"thread_{tname}", f"{args.exc_type.__name__}: {args.exc_value}", tb_text=tb, force=True, severity="CRITICAL")

    sys.excepthook = _sys_hook
    threading.excepthook = _thread_hook


def export_combined_log_file(tag="manual"):
    """현재까지 메모리에 있는 통합 로그를 별도 스냅샷 .txt 파일로 저장합니다."""
    now = datetime.now()
    safe_tag = _sanitize_tag(tag)
    fname = f"snapshot_{now.strftime('%Y%m%d_%H%M%S')}_{safe_tag}.txt"
    fpath = os.path.join(LOGS_DIR, fname)
    with state_lock:
        all_lines = list(logs)
    snap = _build_env_snapshot()
    header = [
        "====================================================================",
        f"  로그 스냅샷 저장 ({now.strftime('%Y-%m-%d %H:%M:%S')})",
        f"  모드: {snap['mode'].upper()} / 프로파일: {snap['applied_profile'].upper()} / IP: {snap['local_ip']}",
        "====================================================================",
        "",
    ]
    with log_file_lock:
        atomic_write_text(fpath, "\n".join(header + all_lines) + "\n")
    add_log(f"[로그 저장] 스냅샷 생성: logs/{fname}", level="ACTION", category="app")
    return fname


def load_config():
    global webhook_url, watchdog_enabled, mode, auto_error_save, server_name, server_motd
    if not os.path.exists(CONFIG_FILE):
        return
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            c = json.load(f)
        with state_lock:
            webhook_url = str(c.get("webhook_url", "")).strip()
            server_name = str(c.get("server_name", "")).strip()
            server_motd = str(c.get("server_motd", "")).strip()
            watchdog_enabled = bool(c.get("watchdog_enabled", True))
            auto_error_save = bool(c.get("auto_error_save", True))
            m = str(c.get("mode", "auto")).lower()
            mode = m if m in ("auto", "eco", "balanced", "lowlat") else "auto"
        add_log(f"[설정 로드] mode={mode}, watchdog={watchdog_enabled}, auto_error_save={auto_error_save}")
    except Exception as e:
        add_log(f"[설정 경고] panel_config.json 읽기 실패: {e}", level="ERROR")
        save_error_report("config_load", f"panel_config.json 파싱 실패: {e}", exc=e)


def save_config():
    try:
        with state_lock:
            payload = {
                "webhook_url": webhook_url,
                "watchdog_enabled": watchdog_enabled,
                "auto_error_save": auto_error_save,
                "mode": mode,
                "server_name": server_name,
                "server_motd": server_motd
            }
        with file_lock:
            atomic_write_text(CONFIG_FILE, json.dumps(payload, ensure_ascii=False, indent=2))
    except Exception as e:
        add_log(f"[설정 오류] panel_config.json 저장 실패: {e}", level="ERROR")
        save_error_report("config_save", f"panel_config.json 저장 실패: {e}", exc=e)


def _current_server_identity():
    """현재 서버 이름·MOTD 를 돌려준다 (panel_config.json → Geyser config.yml → server.properties 순)."""
    with state_lock:
        name = server_name
        motd = server_motd
    if not name:
        if os.path.exists(GEYSER_CONFIG_FILE):
            try:
                with open(GEYSER_CONFIG_FILE, "r", encoding="utf-8", errors="ignore") as f:
                    gtxt = f.read()
                m = re.search(r"(?m)^\s*server-name\s*:\s*(.*)$", gtxt)
                if not m:
                    m = re.search(r"(?m)^\s*motd1\s*:\s*(.*)$", gtxt)
                if m and m.group(1).strip().strip('"').strip("'"):
                    name = m.group(1).strip().strip('"').strip("'")
            except Exception:
                pass
    if not name:
        name = "My Crossplay Server"
    if not motd:
        if os.path.exists(PROPS_FILE):
            try:
                with open(PROPS_FILE, "r", encoding="utf-8", errors="ignore") as f:
                    for line in f:
                        if line.strip().startswith("motd="):
                            motd = line.strip().split("=", 1)[1].strip()
                            break
            except Exception:
                pass
    if not motd:
        motd = DEFAULT_PROPS.get("motd", "My Crossplay Server v12.5")
    return name, motd


def _update_properties_motd(motd_value):
    lines = []
    found = False
    if os.path.exists(PROPS_FILE):
        with open(PROPS_FILE, "r", encoding="utf-8", errors="ignore") as f:
            for raw in f:
                stripped = raw.strip()
                if stripped and not stripped.startswith("#") and "=" in stripped and stripped.split("=", 1)[0].strip() == "motd":
                    lines.append(f"motd={motd_value}\n")
                    found = True
                else:
                    lines.append(raw if raw.endswith("\n") else raw + "\n")
    else:
        lines.append(f"# Minecraft server properties (managed by MC Crossplay Panel {APP_VERSION})\n")
        for k, v in DEFAULT_PROPS.items():
            if k == "motd":
                continue
            lines.append(f"{k}={v}\n")
    if not found:
        lines.append(f"motd={motd_value}\n")
    os.makedirs(SERVER_DIR, exist_ok=True)
    atomic_write_text(PROPS_FILE, "".join(lines))


def _update_geyser_identity(name_value, motd_value):
    if not os.path.exists(GEYSER_CONFIG_FILE):
        return
    with open(GEYSER_CONFIG_FILE, "r", encoding="utf-8", errors="ignore") as f:
        gtxt = f.read()

    def esc(v):
        return str(v).replace("\\", "\\\\").replace('"', '\\"')

    def repl_key(text, key, val):
        pat = re.compile(r"(?m)^(\s*" + re.escape(key) + r"\s*:\s*).*$")
        if pat.search(text):
            return pat.sub(lambda m: m.group(1) + f'"{esc(val)}"', text, count=1)
        return text

    new = gtxt
    new = repl_key(new, "server-name", name_value)
    new = repl_key(new, "motd1", name_value)
    new = repl_key(new, "motd2", motd_value)
    if new != gtxt:
        atomic_write_text(GEYSER_CONFIG_FILE, new)


def save_server_identity(name_value, motd_value):
    """서버 이름·MOTD 를 panel_config.json · server.properties · Geyser config.yml 에 저장한다."""
    global server_name, server_motd
    clean_name = " ".join(str(name_value).split())[:64]
    clean_motd = " ".join(str(motd_value).split())[:128]
    try:
        with file_lock:
            _update_properties_motd(clean_motd)
            _update_geyser_identity(clean_name, clean_motd)
        with state_lock:
            server_name = clean_name
            server_motd = clean_motd
        save_config()
        add_log(f"[서버 설정] 서버 이름·MOTD 저장: {clean_name} / {clean_motd}", level="ACTION")
        return True
    except Exception as e:
        add_log(f"[서버 설정 오류] 서버 이름·MOTD 저장 실패: {e}", level="ERROR")
        save_error_report("server_identity", f"서버 이름·MOTD 저장 실패: {e}", exc=e)
        return False


def check_java():
    try:
        res = subprocess.run(
            ["java", "-version"],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=5
        )
        out = (res.stderr or res.stdout or "").strip()
        first_line = out.splitlines()[0] if out else "알 수 없음"
        if res.returncode != 0:
            return False, f"Java 실행 오류 (코드 {res.returncode}): {first_line}"
        return True, first_line
    except FileNotFoundError:
        return False, "Java 미설치"
    except Exception as e:
        return False, f"확인 실패: {e}"


def get_configured_server_port():
    props_path = os.path.join(SERVER_DIR, "server.properties")
    if error_advisor is not None:
        return error_advisor._read_server_port(props_path)
    if os.path.exists(props_path):
        try:
            with open(props_path, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    if line.strip().startswith("server-port="):
                        val = line.strip().split("=", 1)[1].strip()
                        if val.isdigit():
                            return int(val)
        except Exception as e:
            add_log(f"[설정 경고] server.properties 포트 읽기 실패, 기본 포트 25565 사용: {type(e).__name__}: {e}", level="WARN")
    return 25565


def get_configured_bedrock_port():
    geyser_cfg = os.path.join(PLUGINS_DIR, "Geyser-Spigot", "config.yml")
    if error_advisor is not None:
        bp, _ = error_advisor._read_geyser_ports(geyser_cfg)
        return bp
    return 19132


def is_udp_port_in_use(port, host="0.0.0.0"):
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.settimeout(0.3)
            s.bind((host, int(port)))
        return False
    except OSError:
        return True
    except (ValueError, TypeError):
        # 잘못된 포트 형식(의도된 포트 체크 폴백): '사용 중 아님'으로 처리하고 로그를 남기지 않습니다.
        return False


def get_system_ram_gb():
    try:
        import psutil
        return psutil.virtual_memory().total / (1024 ** 3)
    except ImportError:
        # 선택 패키지(psutil) 미설치 폴백: 기본값 사용 (로그 소음 없음)
        return 8.0
    except Exception as e:
        add_log(f"[환경 경고] psutil RAM 측정 실패, 기본값 8.0GB 사용: {type(e).__name__}: {e}", level="WARN")
        return 8.0


def get_safe_jvm_flags(profile_name):
    """호스트 RAM 용량에 맞춰 안전한 JVM 힙 크기와 UTF-8 인코딩 옵션을 반환합니다."""
    base_flags = list(PROFILES.get(profile_name, PROFILES["balanced"])["jvm"])
    total_gb = get_system_ram_gb()
    if profile_name == "lowlat" and total_gb < 7.5:
        base_flags = [
            "-Xms2G", "-Xmx3G",
            "-XX:+UseZGC", "-XX:+AlwaysPreTouch", "-XX:+DisableExplicitGC"
        ]
    for flag in ("-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8"):
        if flag not in base_flags:
            base_flags.append(flag)
    return base_flags


def is_port_in_use(port, host="127.0.0.1"):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((host, int(port))) == 0


def apply_profile_to_props(profile_name):
    global applied_profile
    p = PROFILES.get(profile_name, PROFILES["balanced"])
    with file_lock:
        lines = []
        found_keys = set()
        target_keys = {
            "view-distance": p["view-distance"],
            "simulation-distance": p["simulation-distance"],
            "network-compression-threshold": p["network-compression-threshold"],
            "entity-broadcast-range-percentage": p["entity-broadcast-range-percentage"],
            "sync-chunk-writes": p["sync-chunk-writes"],
        }
        if os.path.exists(PROPS_FILE):
            with open(PROPS_FILE, "r", encoding="utf-8", errors="ignore") as f:
                for raw in f:
                    stripped = raw.strip()
                    if stripped and not stripped.startswith("#") and "=" in stripped:
                        k, _ = stripped.split("=", 1)
                        k = k.strip()
                        if k in target_keys:
                            lines.append(f"{k}={target_keys[k]}\n")
                            found_keys.add(k)
                            continue
                        found_keys.add(k)
                    lines.append(raw if raw.endswith("\n") else raw + "\n")
        else:
            lines.append(f"# Minecraft server properties (managed by MC Crossplay Panel {APP_VERSION})\n")
            for k, v in DEFAULT_PROPS.items():
                lines.append(f"{k}={v}\n")
                found_keys.add(k)

        for k, v in target_keys.items():
            if k not in found_keys:
                lines.append(f"{k}={v}\n")

        atomic_write_text(PROPS_FILE, "".join(lines))
    with state_lock:
        applied_profile = profile_name


def ensure_eula_accepted():
    """server/eula.txt 파일이 없거나 eula=false(대소문자/공백 무시)이면 eula=true로 자동 변경합니다."""
    with file_lock:
        try:
            os.makedirs(SERVER_DIR, exist_ok=True)
            if os.path.exists(EULA_FILE):
                with open(EULA_FILE, "r", encoding="utf-8", errors="ignore") as f:
                    content = f.read()
                if re.search(r"(?im)^\s*eula\s*=\s*true\s*$", content):
                    return False
                if re.search(r"(?im)^\s*eula\s*=\s*false\s*$", content):
                    new_content = re.sub(
                        r"(?im)^\s*eula\s*=\s*false\s*$",
                        "eula=true",
                        content
                    )
                else:
                    new_content = content.rstrip() + "\neula=true\n"
            else:
                new_content = (
                    f"# Auto-accepted via MC Crossplay Server Panel {APP_VERSION}\n"
                    "# By setting eula=true you agree to https://aka.ms/MinecraftEULA\n"
                    "eula=true\n"
                )
            atomic_write_text(EULA_FILE, new_content)
            add_log("[EULA] server/eula.txt를 자동으로 eula=true로 설정했습니다.", level="ACTION")
            return True
        except Exception as e:
            add_log(f"[EULA 오류] 자동 변경 실패: {e}", level="ERROR")
            save_error_report("eula_update", f"eula.txt 자동 변경 실패: {e}", exc=e)
            return False


def ensure_geyser_floodgate():
    """Geyser config.yml 의 auth-type: online 을 floodgate 로, bedrock.transport 가 nethernet/both 가 아니면 nethernet 으로 자동 보정합니다."""
    if not os.path.exists(GEYSER_CONFIG_FILE):
        return False
    with file_lock:
        try:
            with open(GEYSER_CONFIG_FILE, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
            new_content = content
            changed_items = []
            if re.search(r"(?m)^(\s*auth-type\s*:\s*)online\b", new_content):
                new_content = re.sub(
                    r"(?m)^(\s*auth-type\s*:\s*)online\b",
                    r"\1floodgate",
                    new_content,
                    count=1
                )
                changed_items.append("auth-type: floodgate")
            # Bedrock 26.60+ NetherNet: bedrock.transport 가 nethernet 이 아니면(구버전 raknet/누락) 고칩니다.
            m_bed = re.search(r"(?m)^([ \t]*)bedrock\s*:[ \t]*(\r?\n|$)", new_content)
            if m_bed:
                base_indent = len(m_bed.group(1))
                nl = "\r\n" if m_bed.group(2) == "\r\n" else "\n"
                after_header = m_bed.end()
                # bedrock 섹션 범위 안에서 transport 줄 탐색
                lines = new_content[after_header:].splitlines(keepends=True)
                transport_line = None
                transport_val = ""
                for ln in lines:
                    stripped = ln.strip()
                    if not stripped:
                        continue
                    ind = len(ln) - len(ln.lstrip())
                    if not stripped.startswith("#") and ind <= base_indent:
                        break
                    if stripped.startswith("#"):
                        continue
                    tm = re.match(r"^([ \t]*)transport\s*:\s*(.*?)\s*$", ln.rstrip("\r\n"))
                    if tm:
                        transport_line = ln
                        transport_val = tm.group(2).strip().strip('"\'').lower()
                        break
                if transport_line is None:
                    new_content = new_content[:after_header] + "  transport: nethernet" + nl + new_content[after_header:]
                    changed_items.append("transport: nethernet")
                elif transport_val not in ("nethernet", "both"):
                    line_nl = "\r\n" if transport_line.endswith("\r\n") else ("\n" if transport_line.endswith("\n") else "")
                    t_indent = re.match(r"^([ \t]*)", transport_line).group(1)
                    new_line = f"{t_indent}transport: nethernet{line_nl}"
                    pos = new_content.find(transport_line, after_header)
                    if pos != -1:
                        new_content = new_content[:pos] + new_line + new_content[pos + len(transport_line):]
                        changed_items.append("transport: nethernet")
            if new_content != content:
                atomic_write_text(GEYSER_CONFIG_FILE, new_content)
                add_log("[Geyser] config.yml 자동 수정: " + ", ".join(changed_items), level="ACTION")
                return True
        except Exception as e:
            add_log(f"[Geyser 경고] config.yml 자동 보정 실패: {e}", level="ERROR")
            save_error_report("geyser_config", f"Geyser config.yml 보정 실패: {e}", exc=e)
    return False


def sample_metrics():
    cpu, ram, ping = 0, 0, -1
    try:
        import psutil
        cpu = round(psutil.cpu_percent(interval=0.1))
        ram = round(psutil.virtual_memory().percent)
    except ImportError:
        # 선택 패키지(psutil) 미설치 폴백: CPU/RAM 0 유지 (10초마다 호출되므로 로그 없음)
        pass
    except Exception as e:
        add_log(f"[모니터 경고] psutil 측정 실패: {type(e).__name__}: {e}", level="WARN")
    try:
        t0 = time.time()
        with socket.create_connection(("8.8.8.8", 53), timeout=1.5):
            ping = round((time.time() - t0) * 1000)
    except OSError:
        # 오프라인/방화벽 환경에서의 정상적인 연결 실패 (의도된 폴백, 로그 없음)
        ping = -1
    with state_lock:
        j_ok = metrics.get("java_ok", False)
        j_ver = metrics.get("java_version", "미확인")
    return {"cpu": cpu, "ram": ram, "ping": ping, "java_ok": j_ok, "java_version": j_ver}


def adaptive_loop():
    global metrics
    j_ok, j_ver = check_java()
    with state_lock:
        metrics["java_ok"] = j_ok
        metrics["java_version"] = j_ver

    last_cleanup = datetime.now().date()
    while not shutdown_event.is_set():
        try:
            today = datetime.now().date()
            if today != last_cleanup:
                cleanup_old_logs()
                last_cleanup = today

            m = sample_metrics()
            with state_lock:
                metrics = m
                cur_mode = mode
                cur_applied = applied_profile

            if cur_mode == "auto":
                if m["cpu"] >= 75 or m["ram"] >= 82:
                    target = "eco"
                elif m["ping"] >= 90:
                    target = "lowlat"
                else:
                    target = "balanced"

                if target != cur_applied:
                    apply_profile_to_props(target)
                    ping_txt = f"{m['ping']}ms" if m["ping"] >= 0 else "오프라인"
                    add_log(
                        f"[자동 최적화] 상태(CPU {m['cpu']}%, RAM {m['ram']}%, Ping {ping_txt}) "
                        f"-> '{target.upper()}' 프로파일 적용 (다음 재시작 시 반영)",
                        level="ACTION"
                    )
        except Exception as e:
            add_log(f"[모니터 경고] 상태 측정 오류: {e}", level="ERROR")
            save_error_report("adaptive_loop", f"상태 측정 루프 오류: {e}", exc=e)

        shutdown_event.wait(10)


def send_discord(msg):
    with state_lock:
        url = webhook_url
    if not url or not url.startswith(("https://discord.com/", "https://discordapp.com/")):
        return False
    try:
        data = json.dumps({"content": msg}).encode("utf-8")
        req = urllib.request.Request(
            url, data=data,
            headers={"Content-Type": "application/json", "User-Agent": f"MC-Crossplay-Panel/{APP_VERSION.lstrip('v')}.0"}
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            ok = resp.status in (200, 204)
            add_log(f"[Discord] 알림 전송 {'성공' if ok else '실패'} (HTTP {resp.status})", level="INFO" if ok else "WARN")
            return ok
    except Exception as e:
        add_log(f"[Discord 실패] {e}", level="ERROR")
        save_error_report("discord_webhook", f"Discord 웹훅 전송 실패: {e}", exc=e)
        return False


def _fallback_lan_ipv4():
    """UDP 라우팅이 안 되는 오프라인/LAN 전용 환경에서 비루프백 IPv4를 찾습니다."""
    candidates = []
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and ip != "0.0.0.0":
                candidates.append(ip)
    except OSError:
        pass
    try:
        import psutil  # 선택 패키지 (없으면 건너뜀)
        for addrs in psutil.net_if_addrs().values():
            for a in addrs:
                if getattr(a, "family", None) == socket.AF_INET and a.address and not a.address.startswith("127."):
                    candidates.append(a.address)
    except Exception:
        pass
    return candidates[0] if candidates else ""


_local_ip_cache = {"ip": "", "ts": 0.0}


def get_local_ip():
    now = time.time()
    cached = _local_ip_cache.get("ip")
    if cached and (now - _local_ip_cache.get("ts", 0.0)) < 15.0:
        return cached
    ip = ""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
    except OSError:
        ip = ""
    if not ip or ip.startswith("127."):
        ip = _fallback_lan_ipv4() or "127.0.0.1"
    if not ip.startswith("127."):
        _local_ip_cache["ip"] = ip
        _local_ip_cache["ts"] = now
    return ip


def mask_webhook(url):
    """Discord 웹훅 URL은 끝 4자리만 남기고 가려서 보여 줍니다."""
    url = (url or "").strip()
    if not url:
        return ""
    tail = url[-4:] if len(url) > 4 else ""
    if "discord" in url.lower():
        return "https://discord.com/api/webhooks/••••/••••" + tail
    return "••••" + tail


def is_running():
    with proc_lock:
        return proc is not None and proc.poll() is None


def read_stdout(p):
    try:
        for line in iter(p.stdout.readline, ""):
            if not line:
                break
            line_s = line.rstrip("\r\n")
            _srv_context_buf.append(line_s)
            is_err_line = bool(SERVER_ERROR_RE.search(line_s))
            add_log(line_s, level="ERROR" if is_err_line else "INFO", category="server")

            if "you need to agree to the eula" in line_s.lower():
                ensure_eula_accepted()

            if is_err_line:
                ctx_tail = list(_srv_context_buf)[-6:]
                save_error_report(
                    "mc_server_error",
                    line_s[:200],
                    extra_lines=[f"감지된 서버 콘솔 줄: {line_s}"] + [f"직전 문맥: {c}" for c in ctx_tail[:-1]],
                    severity="ERROR"
                )
    except Exception as e:
        add_log(f"[로그 수집 오류] 서버 콘솔 읽기 중단: {e}", level="ERROR")
        save_error_report("stdout_reader", f"stdout 리더 예외: {e}", exc=e)
    finally:
        code = p.wait()
        add_log(f"[시스템] 서버 프로세스 종료 (종료 코드: {code})", level="INFO" if code == 0 else "ERROR")

    if shutdown_event.is_set() or restart_in_progress:
        return

    with state_lock:
        is_manual = manual_stop
        wd = watchdog_enabled

    if is_manual:
        send_discord("🛑 마크 서버가 안전하게 종료되었습니다.")
        return

    # 수동 종료가 아니면(크래시·외부 종료) 항상 자동 오류 리포트를 저장합니다.
    crash_tail = list(_srv_context_buf)[-10:]
    save_error_report(
        "mc_server_crash",
        f"마크 서버가 비정상 종료되었습니다 (종료 코드: {code})",
        extra_lines=[f"프로세스 종료 코드: {code}", "수동 종료 여부: 아니오"]
        + [f"종료 직전 콘솔: {c}" for c in crash_tail],
        severity="CRITICAL",
        exit_code=code
    )

    if not wd:
        return

    now = time.time()
    with state_lock:
        crash_times.append(now)
        recent = [t for t in crash_times if now - t <= CRASH_WINDOW_SEC]
    if len(recent) >= MAX_CRASH_RESTARTS:
        msg = (
            f"{CRASH_WINDOW_SEC}초 내 {MAX_CRASH_RESTARTS}회 이상 비정상 종료되어 "
            "자동 복구를 중단했습니다."
        )
        add_log(f"[자동 복구 중단] {msg}", level="CRITICAL")
        save_error_report("watchdog_circuit_open", msg, force=True, severity="CRITICAL")
        send_discord("⚠️ 마크 서버가 반복 크래시되어 자동 복구를 일시 중단했습니다.")
        return

    add_log("[자동 복구] 비정상 종료 감지! 5초 후 자동 재시작합니다...", level="WARN")
    send_discord(f"⚠️ 마크 서버 비정상 종료 (코드 {code}). 5초 후 자동 재시작합니다.")
    if not shutdown_event.wait(5):
        with state_lock:
            still_ok = (not manual_stop) and watchdog_enabled
        if still_ok:
            start_server()



def provision_server_jar():
    """server/server.jar 가 없으면 PaperMC 공식 Fill v3 API 로 받아 SHA256 검증 후 저장합니다.

    start_server.ps1 의 자동 다운로드와 같은 버전(PAPER_MC_VERSION)·같은 공식 API 를 사용합니다.
    반환: (성공 여부, 안내 메시지)
    """
    jar_path = os.path.join(SERVER_DIR, "server.jar")
    if os.path.exists(jar_path):
        return True, "server.jar가 이미 있습니다."
    if not AUTO_DOWNLOAD_SERVER_JAR:
        return False, "server/server.jar 파일이 없습니다. PaperMC를 먼저 넣어주세요."
    os.makedirs(SERVER_DIR, exist_ok=True)
    tmp_path = jar_path + ".download"
    headers = {"User-Agent": f"PaperMC-AutoServer-Script/{APP_VERSION.lstrip('v')} (https://papermc.io/downloads/paper)"}
    try:
        builds_url = f"https://fill.papermc.io/v3/projects/paper/versions/{PAPER_MC_VERSION}/builds?channel=STABLE"
        req = urllib.request.Request(builds_url, headers=headers)
        with urllib.request.urlopen(req, timeout=30) as resp:
            builds = json.loads(resp.read().decode("utf-8", errors="replace"))
        if not builds:
            raise RuntimeError(f"PaperMC {PAPER_MC_VERSION} STABLE 빌드를 찾지 못했습니다.")
        latest = builds[0]
        build_num = latest.get("id")
        dl = (latest.get("downloads") or {}).get("server:default") or {}
        url = dl.get("url")
        if not url:
            raise RuntimeError("다운로드 주소(server:default)를 찾지 못했습니다.")
        expected_sha = str((dl.get("checksums") or {}).get("sha256") or "").lower()
        add_log(f"[준비] server.jar가 없어 PaperMC {PAPER_MC_VERSION} #{build_num} 다운로드를 시작합니다...", level="ACTION")
        print(f"[다운로드 중] PaperMC {PAPER_MC_VERSION} #{build_num} ...")
        req2 = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req2, timeout=120) as resp, open(tmp_path, "wb") as out:
            shutil.copyfileobj(resp, out)
        if not os.path.exists(tmp_path) or os.path.getsize(tmp_path) < 1024 * 1024:
            raise RuntimeError("다운로드된 파일 크기가 비정상적으로 작습니다.")
        if expected_sha:
            h = hashlib.sha256()
            with open(tmp_path, "rb") as fh:
                for chunk in iter(lambda: fh.read(1024 * 1024), b""):
                    h.update(chunk)
            actual_sha = h.hexdigest().lower()
            if actual_sha != expected_sha:
                raise RuntimeError(f"SHA256 무결성 검증 실패 (기대값 {expected_sha} / 실제값 {actual_sha})")
        os.replace(tmp_path, jar_path)
        add_log(f"[준비 완료] server.jar 자동 다운로드 완료 (PaperMC {PAPER_MC_VERSION} #{build_num})", level="ACTION")
        return True, f"PaperMC {PAPER_MC_VERSION} #{build_num} 서버 코어를 자동으로 받았습니다."
    except Exception as e:
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except OSError:
            pass
        msg = (
            f"server.jar 자동 다운로드 실패: {e}. "
            "https://papermc.io/downloads/paper 에서 PaperMC 1.21.1 .jar 를 받아 "
            "server 폴더에 server.jar 라는 이름으로 넣어 주세요."
        )
        add_log(f"[준비 실패] {msg}", level="ERROR")
        return False, msg


def start_server():
    global proc, manual_stop
    with proc_lock:
        if proc is not None and proc.poll() is None:
            return False, "이미 서버가 실행 중입니다."

        jar_path = os.path.join(SERVER_DIR, "server.jar")
        if not os.path.exists(jar_path):
            ok_jar, jar_msg = provision_server_jar()
            if not ok_jar:
                add_log(f"[시작 실패] {jar_msg}", level="ERROR")
                save_error_report("server_jar_missing", jar_msg)
                return False, jar_msg
            add_log(f"[준비] {jar_msg}", level="ACTION")
        if os.path.getsize(jar_path) < 512 * 1024 or not zipfile.is_zipfile(jar_path):
            msg = "Invalid or corrupt jarfile server.jar (파일이 너무 작거나 손상되었습니다. PaperMC를 다시 받으세요.)"
            add_log(f"[시작 실패] {msg}", level="ERROR")
            save_error_report("corrupt_jar", msg)
            return False, msg

        if error_advisor is not None:
            jinfo = error_advisor._inspect_jar_contents(jar_path)
            if jinfo.get("is_paper_plugin") and not jinfo.get("has_manifest_main"):
                msg = "플러그인 파일을 server.jar로 잘못 넣었습니다. server/plugins/로 옮기고 PaperMC 코어를 받으세요."
                add_log(f"[시작 실패] {msg}", level="ERROR")
                save_error_report("wrong_jar_type", msg)
                return False, msg
            if jinfo.get("is_forge_or_fabric") and not jinfo.get("has_manifest_main"):
                msg = f"{jinfo.get('mod_type')} 모드 파일을 server.jar 자리에 잘못 넣었습니다. PaperMC 코어를 받으세요."
                add_log(f"[시작 실패] {msg}", level="ERROR")
                save_error_report("wrong_jar_type", msg)
                return False, msg

        j_ok, j_ver = check_java()
        with state_lock:
            metrics["java_ok"] = j_ok
            metrics["java_version"] = j_ver
        if not j_ok:
            msg = f"Java가 설치되어 있지 않거나 PATH에 없습니다 ({j_ver}). Java 21(64비트)을 먼저 설치하세요."
            add_log(f"[시작 실패] {msg}", level="ERROR")
            save_error_report("java_missing", msg)
            return False, msg

        if error_advisor is not None:
            jmaj = error_advisor.parse_java_major(j_ver)
            if jmaj is not None and jmaj < 21:
                add_log(f"[경고] 감지된 Java 버전이 낮습니다 ({j_ver}). 최신 PaperMC(1.20.5+)는 Java 21 이상이 필요합니다.", level="WARN")

        srv_port = get_configured_server_port()
        if is_port_in_use(srv_port):
            msg = f"포트 {srv_port}가 이미 사용 중입니다. 기존 서버를 종료한 뒤 다시 시도하세요."
            add_log(f"[시작 실패] {msg}", level="ERROR")
            save_error_report("port_in_use", msg)
            return False, msg

        br_port = get_configured_bedrock_port()
        if is_udp_port_in_use(br_port):
            add_log(f"[경고] 모바일(Bedrock) UDP 포트 {br_port}가 이미 사용 중일 수 있습니다. Geyser 시작 실패 시 중복 서버를 종료하세요.", level="WARN")
        if is_port_in_use(br_port):
            add_log(f"[경고] 모바일(Bedrock) TCP 포트 {br_port}(NetherNet 시그널링)가 이미 사용 중일 수 있습니다. Geyser 시작 실패 시 중복 서버를 종료하세요.", level="WARN")

        manual_stop = False
        ensure_eula_accepted()
        ensure_geyser_floodgate()
        with state_lock:
            prof = applied_profile
        apply_profile_to_props(prof)
        jvm_flags = get_safe_jvm_flags(prof)
        cmd = ["java"] + jvm_flags + ["-jar", "server.jar", "nogui"]

        try:
            proc = subprocess.Popen(
                cmd,
                cwd=SERVER_DIR,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                bufsize=1
            )
            add_log(f"[시스템] 서버 시작 (프로파일: {prof.upper()}, {j_ver})", level="ACTION")
            add_log(f"[실행 명령] {' '.join(cmd)}", level="INFO", category="server")
            send_discord(f"🟢 마크 서버가 시작되었습니다. (프로파일: `{prof.upper()}`)")
            threading.Thread(target=read_stdout, args=(proc,), daemon=True, name="mc_stdout").start()
            return True, f"서버가 시작되었습니다. ({prof.upper()})"
        except Exception as e:
            proc = None
            add_log(f"[시작 실패] Java 프로세스 실행 예외: {e}", level="ERROR")
            save_error_report("server_start_exception", f"server.jar 실행 실패: {e}", exc=e, extra_lines=[f"실행 명령: {' '.join(cmd)}"])
            return False, f"실행 실패: {e}"


def send_command(cmd):
    cmd = (cmd or "").strip()
    if not cmd:
        return False, "빈 명령어입니다."
    with proc_lock:
        if proc is None or proc.poll() is not None or proc.stdin is None:
            return False, "서버가 실행 중이 아닙니다."
        try:
            proc.stdin.write(cmd + "\n")
            proc.stdin.flush()
            add_log(f"> {cmd}", level="ACTION", category="server")
            return True, "명령어 전송 완료"
        except (BrokenPipeError, OSError) as e:
            add_log(f"[명령어 전송 실패] {cmd} -> {e}", level="ERROR")
            save_error_report("command_send", f"명령어 전송 실패 ({cmd}): {e}", exc=e)
            return False, f"명령어 전송 실패: {e}"


def stop_server():
    global manual_stop
    with state_lock:
        manual_stop = True
    if not is_running():
        return False, "실행 중인 서버가 없습니다."
    add_log("[시스템] 안전 종료(stop) 요청", level="ACTION")
    ok, msg = send_command("stop")
    return ok, ("안전 종료(stop) 명령을 전송했습니다." if ok else msg)



# ── 원클릭 "적용 + 자동 재시작" (POST /api/apply-and-restart) ──────────────────
# 실시간 적용(서버가 켜져 있으면 바로 콘솔 명령): difficulty, defaultgamemode, gamerule, weather, time, effect
# 재시작 필요(server.properties·서버 이름/MOTD·Geyser): 저장 → 5초 공지 → save-all flush → 안전 종료 → 재시작
SIMPLE_DIFFICULTIES = ("peaceful", "easy", "normal", "hard")
SIMPLE_GAMEMODES = ("survival", "creative", "adventure", "spectator")
SIMPLE_WEATHERS = ("clear", "rain", "thunder")
SIMPLE_TIME_NAMES = ("day", "noon", "night", "midnight")
SIMPLE_TIME_TICKS = {"day": 1000, "noon": 6000, "night": 13000, "midnight": 18000}

GAMERULE_BOOL_NAMES = {
    "announceAdvancements", "blockExplosionDropDecay", "commandBlockOutput",
    "disableElytraMovementCheck", "disableRaids", "doDaylightCycle", "doEntityDrops",
    "doFireTick", "doImmediateRespawn", "doInsomnia", "doLimitedCrafting", "doMobLoot",
    "doMobSpawning", "doPatrolSpawning", "doTileDrops", "doTraderSpawning", "doVinesSpread",
    "doWardenSpawning", "doWeatherCycle", "drowningDamage", "enderPearlsVanishOnDeath",
    "fallDamage", "fireDamage", "forgiveDeadPlayers", "freezeDamage", "globalSoundEvents",
    "keepInventory", "lavaSourceConversion", "logAdminCommands", "mobExplosionDropDecay",
    "mobGriefing", "naturalRegeneration", "projectilesCanBreakBlocks", "reducedDebugInfo",
    "sendCommandFeedback", "showDeathMessages", "spectatorsGenerateChunks",
    "tntExplosionDropDecay", "universalAnger", "waterSourceConversion",
}
GAMERULE_INT_RANGES = {
    "commandModificationBlockLimit": (1, 2147483647),
    "maxCommandChainLength": (0, 2147483647),
    "maxCommandForkCount": (0, 2147483647),
    "maxEntityCramming": (0, 1000),
    "playersNetherPortalCreativeDelay": (0, 2147483647),
    "playersNetherPortalDefaultDelay": (0, 2147483647),
    "playersSleepingPercentage": (0, 100),
    "randomTickSpeed": (0, 100000),
    "snowAccumulationHeight": (0, 100),
    "spawnChunkRadius": (0, 32),
    "spawnRadius": (0, 1000),
}

EFFECT_NAMES = {
    "speed", "slowness", "haste", "mining_fatigue", "strength", "instant_health",
    "instant_damage", "jump_boost", "nausea", "regeneration", "resistance",
    "fire_resistance", "water_breathing", "invisibility", "blindness", "night_vision",
    "hunger", "weakness", "poison", "wither", "health_boost", "absorption", "saturation",
    "glowing", "levitation", "luck", "unluck", "slow_falling", "conduit_power",
    "dolphins_grace", "bad_omen", "hero_of_the_village", "darkness", "trial_omen",
    "raid_omen", "wind_charged", "weaving", "oozing", "infested",
}

# server.properties 화이트리스트(재시작 필요 항목). 여기 없는 키는 절대 파일에 쓰지 않습니다.
# view-distance·simulation-distance 등은 프로파일(스마트 모드)이 시작 때 덮어쓰므로 이 API 로 받지 않습니다.
RESTART_PROPERTY_RULES = {
    "motd": ("str", 128),
    "max-players": ("int", 1, 100),
    "spawn-protection": ("int", 0, 100),
    "server-port": ("int", 1024, 65535),
    "pvp": ("bool",),
    "hardcore": ("bool",),
    "allow-flight": ("bool",),
    "enable-command-block": ("bool",),
    "white-list": ("bool",),
    "enforce-whitelist": ("bool",),
    "force-gamemode": ("bool",),
    "allow-nether": ("bool",),
    "enable-status": ("bool",),
    "hide-online-players": ("bool",),
    "require-resource-pack": ("bool",),
    "broadcast-console-to-ops": ("bool",),
    "op-permission-level": ("int", 0, 4),
    "player-idle-timeout": ("int", 0, 1440),
    "max-tick-time": ("int", -1, 600000),
    "difficulty": ("enum", SIMPLE_DIFFICULTIES),
    "gamemode": ("enum", SIMPLE_GAMEMODES),
}
PROFILE_MANAGED_PROPERTIES = (
    "view-distance",
    "simulation-distance",
    "network-compression-threshold",
    "entity-broadcast-range-percentage",
    "sync-chunk-writes",
)


def _as_bool(value):
    """JSON true/false 또는 문자열 true/false 를 bool 로 바꿉니다. 아니면 None."""
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        low = value.strip().lower()
        if low in ("true", "on", "yes", "1"):
            return True
        if low in ("false", "off", "no", "0"):
            return False
    return None


def _as_int(value, lo, hi):
    """bool 이 아닌 정수(또는 정수 문자열)를 lo~hi 범위로 검사합니다. 아니면 None."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        n = value
    elif isinstance(value, str) and re.fullmatch(r"-?\d{1,10}", value.strip()):
        n = int(value.strip())
    else:
        return None
    if n < lo or n > hi:
        return None
    return n


def _validate_restart_property(key, value):
    """화이트리스트 server.properties 항목 하나를 검사해 파일에 쓸 문자열로 바꿉니다.
    반환: (문자열 또는 None, 오류 메시지 또는 None)"""
    rule = RESTART_PROPERTY_RULES.get(key)
    if rule is None:
        if key in PROFILE_MANAGED_PROPERTIES:
            return None, f"'{key}'는 스마트 모드(프로필)가 관리하는 값이라 여기서 바꿀 수 없습니다."
        return None, f"지원하지 않는 server.properties 항목입니다: {key}"
    kind = rule[0]
    if kind == "bool":
        b = _as_bool(value)
        if b is None:
            return None, f"'{key}' 값은 true 또는 false 여야 합니다."
        return ("true" if b else "false"), None
    if kind == "int":
        n = _as_int(value, rule[1], rule[2])
        if n is None:
            return None, f"'{key}' 값은 {rule[1]}~{rule[2]} 사이의 정수여야 합니다."
        return str(n), None
    if kind == "enum":
        s = value.strip().lower() if isinstance(value, str) else ""
        if s not in rule[1]:
            return None, f"'{key}' 값은 {', '.join(rule[1])} 중 하나여야 합니다."
        return s, None
    if kind == "str":
        if not isinstance(value, str):
            return None, f"'{key}' 값은 문자열이어야 합니다."
        clean = " ".join(value.split())
        if len(clean) > rule[1]:
            return None, f"'{key}' 값은 {rule[1]}자 이하여야 합니다."
        if key == "motd":
            prof = detect_profanity(clean)
            if prof["blocked"]:
                return None, PROFANITY_BLOCK_MESSAGE
        return clean, None
    return None, f"'{key}' 규칙을 해석할 수 없습니다."


def validate_apply_payload(body):
    """POST /api/apply-and-restart 본문을 검사합니다.
    반환: (plan, errors). errors 가 비어 있지 않으면 아무것도 변경하지 않습니다."""
    plan = {
        "identity": None,
        "live": [],          # [{"label": ..., "command": ...}]
        "properties": {},    # {key: canonical_str}
        "restart": True,
        "countdown_seconds": 5,
        "start_if_stopped": False,
    }
    errors = []
    if not isinstance(body, dict):
        return None, ["JSON 객체가 아닙니다."]

    # 서버 이름 / MOTD (기존 /api/server-identity 와 같은 규칙·비속어 차단)
    raw_name = body.get("serverName", body.get("server_name"))
    raw_motd = body.get("motd")
    if raw_name is not None or raw_motd is not None:
        if raw_name is not None and not isinstance(raw_name, str):
            errors.append("serverName 은 문자열이어야 합니다.")
        if raw_motd is not None and not isinstance(raw_motd, str):
            errors.append("motd 는 문자열이어야 합니다.")
        if not errors:
            name_val = " ".join((raw_name or "").split()) if raw_name is not None else None
            motd_val = " ".join((raw_motd or "").split()) if raw_motd is not None else None
            if name_val is not None and not name_val:
                errors.append("서버 이름을 입력하세요.")
            elif name_val is not None and len(name_val) > 64:
                errors.append("서버 이름은 64자 이하로 입력하세요.")
            if motd_val is not None and len(motd_val) > 128:
                errors.append("소개 문구(MOTD)는 128자 이하로 입력하세요.")
            for field, val in (("serverName", name_val), ("motd", motd_val)):
                if val:
                    result = detect_profanity(val)
                    if result["blocked"]:
                        errors.append(f"{field}: {PROFANITY_BLOCK_MESSAGE}")
            if not errors:
                plan["identity"] = {"serverName": name_val, "motd": motd_val}

    # 실시간 적용 명령
    if body.get("difficulty") is not None:
        v = str(body.get("difficulty")).strip().lower()
        if v not in SIMPLE_DIFFICULTIES:
            errors.append("difficulty 는 peaceful/easy/normal/hard 중 하나여야 합니다.")
        else:
            plan["live"].append({"label": "난이도", "command": f"difficulty {v}"})
    if body.get("defaultgamemode") is not None:
        v = str(body.get("defaultgamemode")).strip().lower()
        if v not in SIMPLE_GAMEMODES:
            errors.append("defaultgamemode 는 survival/creative/adventure/spectator 중 하나여야 합니다.")
        else:
            plan["live"].append({"label": "기본 게임모드", "command": f"defaultgamemode {v}"})
    if body.get("weather") is not None:
        v = str(body.get("weather")).strip().lower()
        if v not in SIMPLE_WEATHERS:
            errors.append("weather 는 clear/rain/thunder 중 하나여야 합니다.")
        else:
            plan["live"].append({"label": "날씨", "command": f"weather {v}"})
    if body.get("time") is not None:
        tv = body.get("time")
        if isinstance(tv, str) and tv.strip().lower() in SIMPLE_TIME_NAMES:
            plan["live"].append({"label": "시간", "command": f"time set {SIMPLE_TIME_TICKS[tv.strip().lower()]}"})
        else:
            ticks = _as_int(tv, 0, 24000)
            if ticks is None:
                errors.append("time 은 day/noon/night/midnight 또는 0~24000 사이의 틱 수여야 합니다.")
            else:
                plan["live"].append({"label": "시간", "command": f"time set {ticks}"})

    gamerules = body.get("gamerules")
    if gamerules is not None:
        if not isinstance(gamerules, dict):
            errors.append("gamerules 는 {이름: 값} 객체여야 합니다.")
        else:
            for gname, gval in gamerules.items():
                gname_s = str(gname)
                if gname_s in GAMERULE_BOOL_NAMES:
                    b = _as_bool(gval)
                    if b is None:
                        errors.append(f"gamerule '{gname_s}' 값은 true 또는 false 여야 합니다.")
                    else:
                        plan["live"].append({"label": f"게임 규칙 {gname_s}", "command": f"gamerule {gname_s} {'true' if b else 'false'}"})
                elif gname_s in GAMERULE_INT_RANGES:
                    lo, hi = GAMERULE_INT_RANGES[gname_s]
                    n = _as_int(gval, lo, hi)
                    if n is None:
                        errors.append(f"gamerule '{gname_s}' 값은 {lo}~{hi} 사이의 정수여야 합니다.")
                    else:
                        plan["live"].append({"label": f"게임 규칙 {gname_s}", "command": f"gamerule {gname_s} {n}"})
                else:
                    errors.append(f"지원하지 않는 게임 규칙입니다: {gname_s}")

    effects = body.get("effects")
    if effects is not None:
        if not isinstance(effects, list):
            errors.append("effects 는 배열이어야 합니다.")
        else:
            for idx, eff in enumerate(effects[:20]):
                if not isinstance(eff, dict):
                    errors.append(f"effects[{idx}] 는 객체여야 합니다.")
                    continue
                target = str(eff.get("target", "@a")).strip() or "@a"
                if not re.fullmatch(r"@[aeprs]|[A-Za-z0-9_]{1,16}", target):
                    errors.append(f"effects[{idx}].target 은 @a/@p/@r/@s 또는 플레이어 이름이어야 합니다.")
                    continue
                effect = str(eff.get("effect", "")).strip().lower()
                if effect not in EFFECT_NAMES:
                    errors.append(f"effects[{idx}].effect 는 지원하지 않는 효과입니다: {effect}")
                    continue
                seconds = _as_int(eff.get("seconds", 30), 1, 3600)
                amplifier = _as_int(eff.get("amplifier", 0), 0, 255)
                if seconds is None or amplifier is None:
                    errors.append(f"effects[{idx}] 의 seconds(1~3600)·amplifier(0~255) 를 확인하세요.")
                    continue
                hide = _as_bool(eff.get("hideParticles", True))
                cmd = f"effect give {target} {effect} {seconds} {amplifier}" + (" false" if hide is False else "")
                plan["live"].append({"label": f"효과 {effect} → {target}", "command": cmd})

    props = body.get("properties", body.get("serverProperties"))
    if props is not None:
        if not isinstance(props, dict):
            errors.append("properties 는 {항목: 값} 객체여야 합니다.")
        else:
            for pk, pv in props.items():
                if pk == "motd" and plan["identity"] is not None:
                    errors.append("motd 는 최상위 motd 와 properties.motd 중 한 곳에만 넣으세요.")
                    continue
                canonical, perr = _validate_restart_property(str(pk), pv)
                if perr:
                    errors.append(perr)
                else:
                    plan["properties"][str(pk)] = canonical

    if body.get("restart") is not None:
        rb = _as_bool(body.get("restart"))
        if rb is None:
            errors.append("restart 는 true 또는 false 여야 합니다.")
        else:
            plan["restart"] = rb
    if body.get("startIfStopped") is not None:
        sb = _as_bool(body.get("startIfStopped"))
        if sb is None:
            errors.append("startIfStopped 은 true 또는 false 여야 합니다.")
        else:
            plan["start_if_stopped"] = sb
    if body.get("countdownSeconds") is not None:
        cd = _as_int(body.get("countdownSeconds"), 0, 30)
        if cd is None:
            errors.append("countdownSeconds 는 0~30 사이의 정수여야 합니다.")
        else:
            plan["countdown_seconds"] = cd

    if not (plan["identity"] is not None or plan["live"] or plan["properties"] or plan["start_if_stopped"]):
        errors.append("적용할 설정이 없습니다.")
    return plan, errors


def apply_server_properties(updates):
    """server.properties 에 updates(이미 검증된 문자열 값)를 원자적으로 반영합니다.
    반환: (반영된 항목 목록, 오류 메시지 또는 None)"""
    if not updates:
        return [], None
    with file_lock:
        if os.path.exists(PROPS_FILE):
            with open(PROPS_FILE, "r", encoding="utf-8", errors="ignore") as f:
                existing = f.readlines()
        else:
            existing = [f"# Minecraft server properties (managed by MC Crossplay Panel {APP_VERSION})\n"]
            for k, v in DEFAULT_PROPS.items():
                existing.append(f"{k}={v}\n")
        seen = set()
        out = []
        for raw in existing:
            stripped = raw.strip()
            if stripped and not stripped.startswith("#") and "=" in stripped:
                k = stripped.split("=", 1)[0].strip()
                if k in updates:
                    out.append(f"{k}={updates[k]}\n")
                    seen.add(k)
                    continue
                seen.add(k)
            out.append(raw if raw.endswith("\n") else raw + "\n")
        for k, v in updates.items():
            if k not in seen:
                out.append(f"{k}={v}\n")
        new_text = "".join(out)
        old_text = "".join(existing)
        if new_text != old_text:
            atomic_write_text(PROPS_FILE, new_text)
    return sorted(updates.keys()), None


def _read_simple_settings():
    """간단 모드 화면을 채우기 위한 현재 값(server.properties 일부 + 서버 이름/MOTD)."""
    vals = {"difficulty": "easy", "gamemode": "survival", "max-players": "20"}
    wanted = ("difficulty", "gamemode", "max-players", "pvp", "white-list")
    try:
        if os.path.exists(PROPS_FILE):
            with open(PROPS_FILE, "r", encoding="utf-8", errors="ignore") as f:
                for raw in f:
                    stripped = raw.strip()
                    if not stripped or stripped.startswith("#") or "=" not in stripped:
                        continue
                    k, v = stripped.split("=", 1)
                    k = k.strip()
                    if k in wanted:
                        vals[k] = v.strip()
    except OSError:
        pass
    cname, cmotd = _current_server_identity()
    with state_lock:
        cur_mode = mode
    return {
        "ok": True,
        "server_name": cname,
        "motd": cmotd,
        "properties": vals,
        "running": is_running(),
        "mode": cur_mode,
    }


def _apply_restart_worker(plan):
    """저장된 설정을 반영하기 위해 카운트다운 공지 → save-all flush → 안전 종료 → 재시작."""
    global restart_in_progress, _apply_restart_active
    countdown = plan["countdown_seconds"]
    try:
        add_log(f"[원클릭 적용] 서버 재시작 시퀀스 시작 (카운트다운 {countdown}초)", level="ACTION")
        if not is_running():
            add_log("[원클릭 적용] 재시작 시점에 서버가 이미 꺼져 있어 재시작을 건너뜁니다.", level="WARN")
            return
        if countdown > 0:
            ok_say, _ = send_command(f"say [안내] 서버 설정 적용을 위해 {countdown}초 뒤 재시작합니다")
            if not ok_say:
                add_log("[원클릭 적용] 재시작 공지 전송에 실패했습니다.", level="WARN")
        remaining = countdown
        while remaining > 0:
            if not is_running():
                add_log("[원클릭 적용] 서버가 먼저 종료되어 자동 재시작을 중단합니다.", level="WARN")
                return
            if shutdown_event.wait(1.0):
                return
            remaining -= 1
            if remaining in (3, 2, 1) and countdown > 3:
                send_command(f"say [안내] {remaining}초 뒤 재시작합니다")
        if not is_running():
            add_log("[원클릭 적용] 서버가 먼저 종료되어 자동 재시작을 중단합니다.", level="WARN")
            return
        send_command("save-all flush")
        add_log("[원클릭 적용] 월드 저장(save-all flush) 후 안전 종료를 진행합니다.", level="ACTION")
        if shutdown_event.wait(1.5):
            return
        ok_stop, stop_msg = stop_server()
        if not ok_stop:
            add_log(f"[원클릭 적용] 안전 종료 요청 안내: {stop_msg}", level="WARN")
        for _ in range(60):
            if not is_running():
                break
            if shutdown_event.wait(0.5):
                return
        if is_running():
            err = "30초 안에 서버가 종료되지 않아 자동 재시작을 취소했습니다."
            add_log(f"[원클릭 적용 실패] {err}", level="ERROR")
            save_error_report("apply_restart_timeout", err)
            return
        ok_start, start_msg = start_server()
        if ok_start:
            add_log("[원클릭 적용] 설정을 반영해 서버를 다시 시작했습니다.", level="ACTION")
            send_discord("⚙️ 서버 설정을 적용하고 안전하게 재시작했습니다.")
        else:
            add_log(f"[원클릭 적용 실패] 재시작 실패: {start_msg}", level="ERROR")
    except Exception as e:
        add_log(f"[원클릭 적용 예외] {e}", level="ERROR")
        save_error_report("apply_restart_exception", f"원클릭 적용/재시작 예외: {e}", exc=e)
    finally:
        with state_lock:
            restart_in_progress = False
        with apply_restart_lock:
            _apply_restart_active = False


def apply_and_restart(plan):
    """검증된 plan 을 실행합니다. 반환: (http_code, 응답 dict)."""
    global _apply_restart_active, restart_in_progress
    with apply_restart_lock:
        if _apply_restart_active:
            return 409, {"ok": False, "message": "이미 설정 적용/재시작이 진행 중입니다. 잠시 후 다시 시도하세요."}
        _apply_restart_active = True
    response = {
        "ok": True,
        "message": "",
        "identity_saved": False,
        "saved_properties": [],
        "live_applied": [],
        "live_skipped": False,
        "restart_scheduled": False,
        "countdown_seconds": plan["countdown_seconds"],
    }
    release = True
    try:
        # 1) 설정 저장 (server.properties → 서버 이름/MOTD·Geyser)
        if plan["properties"]:
            saved, _ = apply_server_properties(plan["properties"])
            response["saved_properties"] = saved
            add_log(f"[원클릭 적용] server.properties 저장: {', '.join(saved)}", level="ACTION")
        if plan["identity"] is not None:
            cur_name, cur_motd = _current_server_identity()
            new_name = plan["identity"]["serverName"] if plan["identity"]["serverName"] is not None else cur_name
            new_motd = plan["identity"]["motd"] if plan["identity"]["motd"] is not None else cur_motd
            if not save_server_identity(new_name, new_motd):
                response["ok"] = False
                response["message"] = "서버 이름·MOTD 저장에 실패했습니다."
                return 500, response
            response["identity_saved"] = True

        # 2) 서버가 꺼져 있으면: 실시간 명령은 건너뛰고, 원하면(startIfStopped) 서버를 시작
        if not is_running():
            if plan["live"]:
                response["live_skipped"] = True
            if plan["start_if_stopped"]:
                ok_start, start_msg = start_server()
                if ok_start:
                    response["message"] = "설정을 저장하고 서버를 시작했습니다."
                else:
                    response["ok"] = False
                    response["message"] = f"설정은 저장했지만 서버 시작에 실패했습니다: {start_msg}"
                return 200, response
            try:
                external = is_port_in_use(get_configured_server_port())
            except Exception:
                external = False
            if external:
                response["message"] = (
                    "설정을 저장했습니다. 다만 이 대시보드에서 켠 서버가 아니라(다른 창에서 실행 중) "
                    "실시간 명령·자동 재시작은 할 수 없습니다. 기존 서버 콘솔 창에서 stop 후 다시 실행해 주세요."
                )
            else:
                response["message"] = "설정을 저장했습니다. 서버가 꺼져 있어 재시작은 건너뜁니다. [서버 켜기]를 누르면 적용됩니다."
            return 200, response

        # 3) 서버가 켜져 있으면: 실시간 적용 명령을 즉시 전송
        live_failed = 0
        for item in plan["live"]:
            ok_cmd, cmd_msg = send_command(item["command"])
            response["live_applied"].append({
                "label": item["label"],
                "command": item["command"],
                "ok": bool(ok_cmd),
                "message": cmd_msg,
            })
            if not ok_cmd:
                live_failed += 1
        if live_failed:
            response["warning"] = f"실시간 명령 {live_failed}개를 전송하지 못했습니다."

        # 4) 재시작이 필요 없으면 여기서 끝
        if not plan["restart"]:
            if plan["live"]:
                response["message"] = "실시간 설정을 적용했습니다. 파일에 저장한 설정은 다음 재시작 때 반영됩니다."
            else:
                response["message"] = "설정을 저장했습니다. 다음 재시작 때 반영됩니다."
            return 200, response

        # 5) 재시작 예약 (restart_in_progress 를 먼저 세워 /api/restart·watchdog 중복 실행 방지)
        with state_lock:
            if restart_in_progress:
                response["ok"] = False
                response["message"] = "이미 재시작이 진행 중입니다. 잠시 후 다시 시도하세요."
                return 409, response
            restart_in_progress = True
        release = False  # 워커가 finally 에서 해제
        cd = plan["countdown_seconds"]
        response["restart_scheduled"] = True
        response["message"] = "설정을 저장했습니다." + (
            f" {cd}초 뒤 서버를 안전하게 재시작합니다." if cd > 0 else " 지금 서버를 안전하게 재시작합니다."
        )
        threading.Thread(target=_apply_restart_worker, args=(plan,), daemon=True, name="mc_apply_restart").start()
        return 200, response
    except Exception as e:
        add_log(f"[원클릭 적용 오류] {e}", level="ERROR")
        save_error_report("apply_and_restart", f"원클릭 적용/재시작 준비 실패: {e}", exc=e)
        return 500, {"ok": False, "message": f"설정 적용 중 오류가 발생했습니다: {e}"}
    finally:
        if release:
            with apply_restart_lock:
                _apply_restart_active = False


def restart_server_async():
    global restart_in_progress
    with state_lock:
        if restart_in_progress:
            return False, "이미 재시작이 진행 중입니다."
        restart_in_progress = True

    def _worker():
        global restart_in_progress
        try:
            add_log("[시스템] 안전 재시작 시퀀스 시작", level="ACTION")
            if is_running():
                stop_server()
                for _ in range(30):
                    if not is_running():
                        break
                    time.sleep(1)
                if is_running():
                    msg = "30초 내 종료되지 않아 재시작을 중단했습니다."
                    add_log(f"[재시작 경고] {msg}", level="ERROR")
                    save_error_report("restart_timeout", msg)
                    return
            ok, msg = start_server()
            if not ok:
                add_log(f"[재시작 실패] {msg}", level="ERROR")
        finally:
            with state_lock:
                restart_in_progress = False

    threading.Thread(target=_worker, daemon=True, name="mc_restart").start()
    return True, "안전 재시작을 진행합니다 (종료 대기 후 자동 시작)."


backup_lock = threading.RLock()


def cleanup_backups_by_prefix(prefix, keep):
    """같은 종류(접두어)의 백업만 최신 keep개까지 남기고 정리합니다.

    world_backup_* / world_mobile_* / world_bt_* 처럼 종류별로 따로 셉니다.
    사용자가 backups\\ 폴더에 직접 넣은 임의의 zip 파일은 절대 지우지 않습니다.
    """
    removed = 0
    try:
        names = [
            f for f in os.listdir(BACKUP_DIR)
            if f.startswith(prefix) and f.endswith(".zip") and os.path.isfile(os.path.join(BACKUP_DIR, f))
        ]
    except OSError:
        return 0
    names.sort(reverse=True)  # 파일명에는 타임스탬프가 들어 있어 최신순과 같습니다
    for old in names[max(0, int(keep)):]:
        try:
            os.remove(os.path.join(BACKUP_DIR, old))
            removed += 1
        except OSError as e:
            add_log(f"[백업 경고] 오래된 백업 삭제 실패 ({old}): {type(e).__name__}: {e}", level="WARN")
    return removed


def create_backup():
    global last_backup
    world_dir = os.path.join(SERVER_DIR, "world")
    if not os.path.exists(world_dir):
        return False, "백업할 server/world 폴더가 아직 없습니다."

    with backup_lock:
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        zname = f"world_backup_{ts}.zip"
        if os.path.exists(os.path.join(BACKUP_DIR, zname)):
            # 같은 초에 두 번 요청해도 기존 백업을 덮어쓰지 않도록 마이크로초를 붙입니다.
            zname = f"world_backup_{ts}_{datetime.now().strftime('%f')}.zip"
        zpath = os.path.join(BACKUP_DIR, zname)
        tmp_path = zpath + ".part"  # 임시 파일에 쓴 뒤 성공했을 때만 os.replace (부분 zip 방지)

        running = is_running()
        if running:
            send_command("save-off")
            send_command("save-all flush")
            time.sleep(1.0)

        try:
            with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED) as zf:
                for r, _, fs in os.walk(world_dir):
                    for fn in fs:
                        full = os.path.join(r, fn)
                        try:
                            zf.write(full, os.path.relpath(full, SERVER_DIR))
                        except (OSError, PermissionError):
                            pass
            os.replace(tmp_path, zpath)
            with state_lock:
                last_backup = ts

            # 종류별 접두어 단위로 정리합니다 (사용자 zip 삭제 금지)
            cleanup_backups_by_prefix("world_backup_", MAX_BACKUPS)
            cleanup_backups_by_prefix("world_mobile_", MAX_MOBILE_BACKUPS)
            cleanup_backups_by_prefix("world_bt_", MAX_BT_BACKUPS)

            add_log(f"[백업] 생성 완료: {zname} (월드 백업 최신 {MAX_BACKUPS}개 유지)", level="ACTION")
            send_discord(f"💾 월드 백업 완료: `{zname}`")
            return True, f"백업 완료: {zname}"
        except Exception as e:
            add_log(f"[백업 실패] {e}", level="ERROR")
            save_error_report("backup_create", f"월드 백업 생성 실패: {e}", exc=e)
            return False, f"백업 실패: {e}"
        finally:
            if os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
            if running:
                send_command("save-on")


def restore_backup(filename):
    if is_running():
        return False, "복원하기 전에 먼저 서버를 안전 종료(stop)하세요."
    safe_name = os.path.basename(filename or "")
    if not safe_name.endswith(".zip"):
        return False, "올바른 백업 파일이 아닙니다."
    zpath = os.path.join(BACKUP_DIR, safe_name)
    if not os.path.exists(zpath):
        return False, "백업 파일을 찾을 수 없습니다."
    world_dir = os.path.join(SERVER_DIR, "world")
    old_dir = os.path.join(SERVER_DIR, "world_before_restore")
    tmp_dir = os.path.join(SERVER_DIR, f".restore_tmp_{os.getpid()}")
    moved_old = False
    swapped_new = False
    try:
        if os.path.exists(tmp_dir):
            shutil.rmtree(tmp_dir, ignore_errors=True)
        os.makedirs(tmp_dir, exist_ok=True)
        with zipfile.ZipFile(zpath, "r") as zf:
            for member in zf.namelist():
                norm = os.path.normpath(member)
                if norm.startswith("..") or os.path.isabs(norm) or norm.startswith("/") or ".." in norm.split(os.sep):
                    raise ValueError(f"안전하지 않은 경로 감지: {member}")
                target = os.path.realpath(os.path.join(tmp_dir, norm))
                if os.path.commonpath([target, os.path.realpath(tmp_dir)]) != os.path.realpath(tmp_dir):
                    raise ValueError(f"안전하지 않은 경로 감지: {member}")
            zf.extractall(tmp_dir)
        new_world = os.path.join(tmp_dir, "world")
        if not os.path.isdir(new_world):
            raise ValueError("백업 안에 world 폴더가 없습니다.")
        # 여기까지 왔으면 임시 폴더에 새 월드가 온전히 풀린 상태입니다.
        if os.path.exists(old_dir):
            shutil.rmtree(old_dir, ignore_errors=True)
        if os.path.exists(world_dir):
            shutil.move(world_dir, old_dir)
            moved_old = True
        shutil.move(new_world, world_dir)
        swapped_new = True
        add_log(f"[복원] 백업 복원 완료: {safe_name} (이전 월드는 world_before_restore 에 보관)", level="ACTION")
        return True, f"복원 완료: {safe_name}"
    except Exception as e:
        if moved_old and not swapped_new and os.path.exists(old_dir) and not os.path.exists(world_dir):
            try:
                shutil.move(old_dir, world_dir)
                add_log("[복원 복구] 실패한 복원을 되돌려 기존 월드를 그대로 유지했습니다.", level="WARN")
            except OSError as rollback_err:
                add_log(f"[복원 경고] 기존 월드 되돌리기 실패: {rollback_err}. server/world_before_restore 폴더를 확인하세요.", level="ERROR")
        add_log(f"[복원 실패] {safe_name}: {e}", level="ERROR")
        save_error_report("backup_restore", f"백업 복원 실패 ({safe_name}): {e}", exc=e)
        return False, f"복원 실패: {e}"
    finally:
        if os.path.exists(tmp_dir):
            shutil.rmtree(tmp_dir, ignore_errors=True)


def list_backups():
    items = []
    if not os.path.exists(BACKUP_DIR):
        return items
    for f in sorted(os.listdir(BACKUP_DIR), reverse=True):
        if f.endswith(".zip"):
            p = os.path.join(BACKUP_DIR, f)
            try:
                st = os.stat(p)
                items.append({
                    "name": f,
                    "size_mb": round(st.st_size / (1024 * 1024), 2),
                    "mtime": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S")
                })
            except OSError:
                pass
    return items


def list_log_files():
    """logs/ 와 logs/error_reports/ 내부의 .txt 파일 목록을 반환합니다."""
    def _scan(folder, category):
        out = []
        if not os.path.exists(folder):
            return out
        for fn in os.listdir(folder):
            if not fn.lower().endswith(".txt"):
                continue
            full = os.path.join(folder, fn)
            if not os.path.isfile(full):
                continue
            try:
                st = os.stat(full)
                out.append({
                    "name": fn,
                    "category": category,
                    "size_kb": round(st.st_size / 1024, 1),
                    "mtime": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
                    "_ts": st.st_mtime
                })
            except OSError:
                pass
        out.sort(key=lambda x: x["_ts"], reverse=True)
        for item in out:
            item.pop("_ts", None)
        return out

    return {
        "logs": _scan(LOGS_DIR, "logs"),
        "errors": _scan(ERROR_REPORT_DIR, "errors"),
    }


def _resolve_safe_log_path(category, filename):
    base = ERROR_REPORT_DIR if category == "errors" else LOGS_DIR if category == "logs" else None
    if not base:
        return None
    safe_name = os.path.basename(filename or "")
    if not safe_name.lower().endswith(".txt") or safe_name != filename:
        return None
    candidate = os.path.realpath(os.path.join(base, safe_name))
    base_real = os.path.realpath(base)
    if os.path.commonpath([candidate, base_real]) != base_real:
        return None
    if not os.path.isfile(candidate):
        return None
    return candidate


def list_plugins():
    if not os.path.exists(PLUGINS_DIR):
        return []
    return sorted([f for f in os.listdir(PLUGINS_DIR) if f.lower().endswith(".jar")])


def list_folder_preview(folder, suffixes=None, limit=30):
    """대시보드에 보여줄 폴더 안 항목 이름 목록입니다. (없으면 빈 목록)"""
    try:
        if not os.path.isdir(folder):
            return []
        names = []
        for fn in sorted(os.listdir(folder)):
            if fn.startswith(".") or fn.startswith("~"):
                continue
            if suffixes and not fn.lower().endswith(tuple(suffixes)):
                continue
            names.append(fn)
        return names[:limit]
    except OSError:
        return []


def make_qr_png_bytes(data_str):
    try:
        import qrcode
        qr = qrcode.QRCode(border=1, box_size=5)
        qr.add_data(data_str)
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()
    except ImportError:
        # 선택 패키지(qrcode/Pillow) 미설치 폴백
        return None
    except Exception as e:
        add_log(f"[QR 경고] QR 코드 생성 실패: {type(e).__name__}: {e}", level="WARN")
        return None


class ThreadingHTTPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    # Windows에서는 SO_REUSEADDR를 켜면 다른 프로그램이 쓰는 포트에도 bind가 성공해 버려
    # 포트 충돌 감지(8787 -> 다음 빈 포트)가 무력화됩니다. 그래서 Windows에서는 끕니다.
    allow_reuse_address = (os.name != "nt")
    daemon_threads = True


ALLOWED_STATIC_FILES = {
    "/dashboard.html",
    "/주제별 정리.html",
    "/PaperMC_AutoServer_Guide.html",
    "/favicon.ico",
    "/icon-192.png",
    "/icon-512.png",
    "/manifest.json",
}


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def guess_type(self, path):
        # Windows 레지스트리 mimetype 설정과 무관하게 HTML 은 항상 UTF-8 로 내려 한글 깨짐을 막습니다.
        lower = str(path).lower()
        if lower.endswith(".html") or lower.endswith(".htm"):
            return "text/html; charset=utf-8"
        return super().guess_type(path)

    def log_message(self, format, *args):
        msg = format % args
        # 폴링용 정상 요청은 제외해 app_activity 로그 가독성을 유지합니다.
        if ('"/api/status' in msg or '"/api/logs/list' in msg) and " 200 " in msg:
            return
        if " 404 " in msg and "favicon.ico" in msg:
            return
        lvl = "ERROR" if any(c in msg for c in (" 500 ", " 502 ", " 503 ")) else "INFO"
        add_log(f"[HTTP] {msg}", level=lvl)

    def send_json(self, obj, code=200):
        try:
            body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def send_text_file(self, path, download=False):
        try:
            with open(path, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            if download:
                fname = urllib.parse.quote(os.path.basename(path))
                self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{fname}")
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def _host_allowed(self):
        host = (self.headers.get("Host") or "").strip()
        return bool(host) and bool(ALLOWED_HOST_RE.match(host))

    def _forbid(self, reason):
        add_log(
            f"[보안 차단] {getattr(self, 'command', 'REQ')} {self.path}: {reason} "
            f"(Host={self.headers.get('Host')!r}, Origin={self.headers.get('Origin')!r})",
            level="WARN",
        )
        self.send_json({"ok": False, "message": "허용되지 않은 요청입니다."}, 403)

    def _check_host(self):
        """Host 헤더가 127.0.0.1 / localhost / [::1] (+포트) 인지 검사합니다. (DNS 리바인딩 방어)"""
        if not self._host_allowed():
            self._forbid("Host 헤더 불일치 (DNS 리바인딩 방어)")
            return False
        return True

    def do_GET(self):
        try:
            if not self._check_host():
                return
            p = urllib.parse.urlparse(self.path)
            if p.path == "/ip":
                return self.send_json({"ip": get_local_ip()})
            if p.path == "/api/status":
                with state_lock:
                    payload = {
                        "app": "papermc-panel",
                        "version": APP_VERSION,
                        "server_name": _current_server_identity()[0],
                        "motd": _current_server_identity()[1],
                        "panel_port": PORT,
                        "bridge_port": BRIDGE_HTTP_PORT,
                        "bridge_discovery_port": BRIDGE_DISCOVERY_PORT,
                        "running": is_running(),
                        "watchdog": watchdog_enabled,
                        "auto_error_save": auto_error_save,
                        "last_error_report": last_error_report,
                        "error_report_count": _count_error_reports(),
                        "active_diagnosis": active_diagnosis,
                        "recent_diagnoses": list(recent_diagnoses)[:10],
                        "ip": get_local_ip(),
                        "last_backup": last_backup,
                        # 웹훅 원문 URL은 내려보내지 않습니다. 저장 여부 + 끝 4자리만 노출
                        "has_webhook": bool(webhook_url),
                        "webhook_masked": mask_webhook(webhook_url),
                        "logs": list(logs),
                        "app_logs": list(app_logs),
                        "server_logs": list(server_logs),
                        "mode": mode,
                        "applied_profile": applied_profile,
                        "metrics": dict(metrics),
                        "server_jar_exists": os.path.exists(os.path.join(SERVER_DIR, "server.jar")),
                        "plugins": list_plugins(),
                        "java_packs": list_folder_preview(os.path.join(BASE_DIR, "java_packs"), (".zip", ".jar")),
                        "java_mods": list_folder_preview(os.path.join(BASE_DIR, "java_mods"), (".jar", ".zip")),
                        "bedrock_packs": list_folder_preview(os.path.join(BASE_DIR, "bedrock_packs"), (".mcpack",)),
                        "bedrock_addons_out": list_folder_preview(os.path.join(BASE_DIR, "bedrock_addons_out")),
                    }
                return self.send_json(payload)
            if p.path == "/api/server-identity":
                cname, cmotd = _current_server_identity()
                return self.send_json({"ok": True, "server_name": cname, "motd": cmotd})
            if p.path == "/api/simple-settings":
                return self.send_json(_read_simple_settings())
            if p.path == "/api/backups":
                return self.send_json({"backups": list_backups()})
            if p.path == "/api/logs/list":
                return self.send_json(list_log_files())
            if p.path == "/api/diagnose":
                if error_advisor is None:
                    return self.send_json({"ok": False, "message": "error_advisor.py 모듈을 찾을 수 없습니다."}, 500)
                with state_lock:
                    prof = applied_profile
                health = error_advisor.run_health_check(
                    base_dir=BASE_DIR,
                    server_running=is_running(),
                    applied_profile=prof,
                    panel_port=PORT
                )
                return self.send_json(health)
            if p.path == "/api/guide/prerequisites":
                if not os.path.exists(GUIDE_FILE):
                    return self.send_json({"ok": False, "message": "필수_준비물_및_유의점_가이드.txt 파일을 찾을 수 없습니다."}, 404)
                qs = urllib.parse.parse_qs(p.query)
                dl = qs.get("download", ["0"])[0] == "1"
                return self.send_text_file(GUIDE_FILE, download=dl)
            if p.path in ("/api/logs/read", "/api/logs/download"):
                qs = urllib.parse.parse_qs(p.query)
                category = qs.get("category", [""])[0]
                name = qs.get("name", [""])[0]
                fpath = _resolve_safe_log_path(category, name)
                if not fpath:
                    return self.send_json({"ok": False, "message": "잘못되었거나 존재하지 않는 로그 파일입니다."}, 404)
                return self.send_text_file(fpath, download=(p.path.endswith("/download")))
            if p.path == "/qr":
                qs = urllib.parse.parse_qs(p.query)
                png = make_qr_png_bytes(qs.get("data", [""])[0])
                if png:
                    try:
                        self.send_response(200)
                        self.send_header("Content-Type", "image/png")
                        self.send_header("Content-Length", str(len(png)))
                        self.end_headers()
                        self.wfile.write(png)
                    except (BrokenPipeError, ConnectionResetError, OSError):
                        pass
                else:
                    self.send_response(404)
                    self.end_headers()
                return
            if p.path == "/":
                self.path = "/dashboard.html"
                p = urllib.parse.urlparse(self.path)
            # 한글 파일명(예: /주제별 정리.html)은 브라우저가 퍼센트 인코딩해서 보내므로
            # 정적 파일 허용 목록과 비교할 때는 디코딩한 경로를 사용합니다.
            decoded_path = urllib.parse.unquote(p.path)
            # 보안: panel_config.json, .py, .bat 등 민감 파일의 직접 HTTP 열람 차단
            if decoded_path not in ALLOWED_STATIC_FILES:
                return self.send_json({"ok": False, "message": "허용되지 않은 경로입니다."}, 403)
            return super().do_GET()
        except Exception as e:
            add_log(f"[HTTP GET 예외] {self.path}: {e}", level="ERROR")
            save_error_report("http_get", f"GET {self.path} 처리 중 오류: {e}", exc=e)
            return self.send_json({"ok": False, "message": "내부 서버 오류"}, 500)

    def do_POST(self):
        global watchdog_enabled, webhook_url, mode, auto_error_save, active_diagnosis
        try:
            # ── 로컬 CSRF / DNS 리바인딩 방어 (모든 POST 공통) ──
            # 1) Host 헤더: 127.0.0.1 / localhost / [::1] (+포트)만 허용
            if not self._check_host():
                return
            # 2) Origin 헤더가 있으면 http://{Host} 와 정확히 일치할 때만 허용
            origin = self.headers.get("Origin")
            if origin is not None:
                host = (self.headers.get("Host") or "").strip()
                if origin.strip().rstrip("/").lower() != f"http://{host}".lower():
                    return self._forbid("Origin 불일치 (CSRF 방어)")
            # 3) Sec-Fetch-Site 헤더가 있으면 same-origin / none 만 허용
            sfs = self.headers.get("Sec-Fetch-Site")
            if sfs is not None and sfs.strip().lower() not in ("same-origin", "none"):
                return self._forbid("Sec-Fetch-Site 차단 (CSRF 방어)")
            # 4) Content-Type 은 application/json 으로 시작해야 함
            #    (프리플라이트 없는 교차출처 simple request 로 text/plain 을 보내는 CSRF 차단)
            ctype = (self.headers.get("Content-Type") or "").strip().lower()
            if not ctype.startswith("application/json"):
                return self._forbid("Content-Type 이 application/json 이 아님")
            # 5) Content-Length: 비정수/음수/1MB 초과 거부
            raw_len = self.headers.get("Content-Length")
            ln = 0
            if raw_len is not None and str(raw_len).strip() != "":
                try:
                    ln = int(str(raw_len).strip())
                except ValueError:
                    return self.send_json({"ok": False, "message": "잘못된 Content-Length"}, 400)
                if ln < 0:
                    return self.send_json({"ok": False, "message": "잘못된 Content-Length"}, 400)
            if ln > MAX_POST_BYTES:
                return self.send_json({"ok": False, "message": "요청 본문이 너무 큽니다 (최대 1MB)."}, 413)
            try:
                raw = self.rfile.read(ln) if ln else b"{}"
                body = json.loads(raw.decode("utf-8")) if raw else {}
                if not isinstance(body, dict):
                    raise ValueError("JSON 객체가 아닙니다.")
            except Exception as e:
                add_log(f"[HTTP POST JSON 오류] {self.path}: {e}", level="WARN")
                return self.send_json({"ok": False, "message": "잘못된 JSON 요청"}, 400)
        except Exception as e:
            add_log(f"[HTTP POST 검사 예외] {self.path}: {e}", level="ERROR")
            return self.send_json({"ok": False, "message": "요청 검사 오류"}, 400)

        try:
            if self.path == "/api/server-identity":
                raw_name = body.get("serverName", body.get("server_name", ""))
                raw_motd = body.get("motd", "")
                if not isinstance(raw_name, str) or not isinstance(raw_motd, str):
                    return self.send_json({"ok": False, "message": "서버 이름과 MOTD 는 문자열이어야 합니다."}, 400)
                name_val = " ".join(raw_name.split())
                motd_val = " ".join(raw_motd.split())
                if not name_val:
                    return self.send_json({"ok": False, "message": "서버 이름을 입력하세요."}, 400)
                if len(name_val) > 64:
                    return self.send_json({"ok": False, "message": "서버 이름은 64자 이하로 입력하세요."}, 400)
                if len(motd_val) > 128:
                    return self.send_json({"ok": False, "message": "소개 문구(MOTD)는 128자 이하로 입력하세요."}, 400)
                for field, val in (("serverName", name_val), ("motd", motd_val)):
                    result = detect_profanity(val)
                    if result["blocked"]:
                        return self.send_json({
                            "ok": False,
                            "code": "PROFANITY_BLOCKED",
                            "field": field,
                            "message": PROFANITY_BLOCK_MESSAGE,
                            "matches": result["matches"]
                        }, 400)
                ok = save_server_identity(name_val, motd_val)
                if not ok:
                    return self.send_json({"ok": False, "message": "서버 이름·MOTD 저장에 실패했습니다."}, 500)
                return self.send_json({
                    "ok": True,
                    "message": "서버 이름과 소개 문구(MOTD)를 저장했습니다.",
                    "server_name": name_val,
                    "motd": motd_val
                })

            if self.path == "/api/mode":
                m = str(body.get("mode", "auto")).lower()
                if m not in ("auto", "eco", "balanced", "lowlat"):
                    return self.send_json({"ok": False, "message": "지원하지 않는 모드"}, 400)
                with state_lock:
                    mode = m
                if m != "auto":
                    apply_profile_to_props(m)
                    add_log(f"[모드 전환] 수동 모드 적용: {m.upper()} (다음 재시작 시 반영)", level="ACTION")
                else:
                    add_log("[모드 전환] 유기적 자동 전환(AUTO) 활성화", level="ACTION")
                save_config()
                return self.send_json({"ok": True, "message": f"모드 적용: {m.upper()}"})

            if self.path == "/api/start":
                ok, msg = start_server()
                with state_lock:
                    ad = active_diagnosis if not ok else None
                return self.send_json({"ok": ok, "message": msg, "diagnosis": ad})
            if self.path == "/api/stop":
                ok, msg = stop_server()
                return self.send_json({"ok": ok, "message": msg})
            if self.path == "/api/restart":
                ok, msg = restart_server_async()
                return self.send_json({"ok": ok, "message": msg})
            if self.path == "/api/apply-and-restart":
                plan, errors = validate_apply_payload(body)
                if errors:
                    add_log(f"[원클릭 적용 거부] {self.path}: {' / '.join(errors)}", level="WARN")
                    return self.send_json({"ok": False, "message": errors[0], "errors": errors}, 400)
                code, resp = apply_and_restart(plan)
                return self.send_json(resp, code)
            if self.path == "/api/watchdog/toggle":
                with state_lock:
                    watchdog_enabled = not watchdog_enabled
                    wd = watchdog_enabled
                save_config()
                add_log(f"[자동 복구] Watchdog: {'ON' if wd else 'OFF'}", level="ACTION")
                return self.send_json({"ok": True, "watchdog": wd})
            if self.path == "/api/command":
                ok, msg = send_command(body.get("command", ""))
                return self.send_json({"ok": ok, "message": msg})
            if self.path == "/api/backup":
                ok, msg = create_backup()
                return self.send_json({"ok": ok, "message": msg, "diagnosis": active_diagnosis if not ok else None})
            if self.path == "/api/backup/restore":
                ok, msg = restore_backup(body.get("name", ""))
                return self.send_json({"ok": ok, "message": msg, "diagnosis": active_diagnosis if not ok else None})
            if self.path == "/api/webhook":
                with state_lock:
                    webhook_url = str(body.get("url", "")).strip()
                save_config()
                add_log("[설정 변경] Discord 웹훅 URL 갱신", level="ACTION")
                return self.send_json({"ok": True, "message": "Discord 웹훅이 저장되었습니다."})
            if self.path == "/api/webhook/test":
                ok = send_discord(f"✅ 마크 크로스플레이 서버 패널 {APP_VERSION} 웹훅 테스트 알림입니다.")
                return self.send_json({"ok": ok, "message": "전송 성공!" if ok else "전송 실패 (Discord URL 확인)"})
            if self.path == "/api/convert":
                try:
                    import resource_pack_converter
                    summary = resource_pack_converter.main(sync_geyser=False, interactive=False)
                    add_log(f"[리소스팩 변환] {summary}", level="ACTION")
                    return self.send_json({"ok": True, "message": summary})
                except Exception as e:
                    add_log(f"[리소스팩 변환 실패] {e}", level="ERROR")
                    save_error_report("converter_api", f"리소스팩 변환 호출 실패: {e}", exc=e)
                    return self.send_json({"ok": False, "message": f"변환 오류: {e}", "diagnosis": active_diagnosis})
            if self.path == "/api/fix-geyser":
                changed = ensure_geyser_floodgate()
                msg = "auth-type·transport(nethernet)을 수정했습니다. 서버를 재시작하세요." if changed else "수정할 항목이 없거나 config.yml이 아직 없습니다."
                return self.send_json({"ok": True, "message": msg})
            if self.path == "/api/fix-eula":
                changed = ensure_eula_accepted()
                msg = "server/eula.txt를 eula=true로 자동 동의했습니다." if changed else "이미 eula=true로 설정되어 있습니다."
                return self.send_json({"ok": True, "message": msg})
            if self.path == "/api/diagnose/text":
                raw_txt = str(body.get("text", "")).strip()
                if not raw_txt:
                    return self.send_json({"ok": False, "message": "진단할 오류 문구를 입력하세요."}, 400)
                diag = error_advisor.diagnose_error(raw_txt, tag="manual_input") if error_advisor else _fallback_diagnose(raw_txt)
                return self.send_json({"ok": True, "diagnosis": diag})
            if self.path == "/api/diagnose/report":
                name = str(body.get("name", ""))
                fpath = _resolve_safe_log_path("errors", name)
                if not fpath:
                    return self.send_json({"ok": False, "message": "오류 리포트 파일을 찾을 수 없습니다."}, 404)
                with open(fpath, "r", encoding="utf-8", errors="replace") as f:
                    content = f.read(30000)
                diag = error_advisor.diagnose_error(content, tag=name) if error_advisor else _fallback_diagnose(content, tag=name)
                diag["report_file"] = name
                return self.send_json({"ok": True, "diagnosis": diag})
            if self.path == "/api/diagnose/dismiss":
                with state_lock:
                    active_diagnosis = None
                return self.send_json({"ok": True})
            if self.path == "/api/diagnose/save":
                if error_advisor is None:
                    return self.send_json({"ok": False, "message": "error_advisor.py 모듈 없음"}, 500)
                with state_lock:
                    prof = applied_profile
                health = error_advisor.run_health_check(base_dir=BASE_DIR, server_running=is_running(), applied_profile=prof, panel_port=PORT)
                fpath = error_advisor.save_diagnosis_report(health, base_dir=BASE_DIR)
                fname = os.path.basename(fpath)
                add_log(f"[진단 저장] 환경 진단 리포트 생성: logs/error_reports/{fname}", level="ACTION")
                return self.send_json({"ok": True, "file": fname, "message": f"진단 리포트 저장 완료: logs/error_reports/{fname}"})

            # Logging & Error Report endpoints
            if self.path == "/api/logs/toggle-auto-error":
                with state_lock:
                    auto_error_save = not auto_error_save
                    val = auto_error_save
                save_config()
                add_log(f"[로그 설정] 오류 자동 저장: {'ON' if val else 'OFF'}", level="ACTION")
                return self.send_json({"ok": True, "auto_error_save": val})
            if self.path == "/api/logs/save-snapshot":
                fname = export_combined_log_file("manual")
                return self.send_json({"ok": True, "file": fname, "message": f"로그 저장 완료: logs/{fname}"})
            if self.path == "/api/logs/test-error":
                fname = save_error_report(
                    "manual_test",
                    "사용자가 대시보드에서 실행한 오류 자동 저장 테스트 리포트입니다.",
                    extra_lines=["실제 오류가 아니며 자동 저장 기능 정상 작동 확인용입니다."],
                    force=True,
                    severity="TEST"
                )
                return self.send_json({"ok": bool(fname), "file": fname, "message": f"테스트 리포트 저장됨: logs/error_reports/{fname}" if fname else "저장 실패"})
            if self.path == "/api/logs/open-folder":
                target = ERROR_REPORT_DIR if body.get("target") == "errors" else LOGS_DIR
                if os.name == "nt":
                    os.startfile(target)
                    return self.send_json({"ok": True, "message": f"폴더 열기 완료: {target}"})
                return self.send_json({"ok": True, "message": f"이 환경에서는 수동으로 여세요: {target}"})
            if self.path == "/api/client-error":
                msg = str(body.get("message", "알 수 없는 브라우저 오류"))[:500]
                src = str(body.get("source", ""))[:200]
                stack = str(body.get("stack", ""))[:3000]
                add_log(f"[웹 UI 오류] {msg}", level="ERROR")
                fname = save_error_report(
                    "frontend_js",
                    msg,
                    tb_text=stack or None,
                    extra_lines=[f"발생 위치: {src}"] if src else None,
                    severity="ERROR"
                )
                return self.send_json({"ok": True, "file": fname})

            return self.send_json({"ok": False, "message": "알 수 없는 요청"}, 404)
        except Exception as e:
            add_log(f"[HTTP POST 예외] {self.path}: {e}", level="ERROR")
            save_error_report("http_post", f"POST {self.path} 처리 중 오류: {e}", exc=e)
            return self.send_json({"ok": False, "message": f"내부 오류 (리포트 자동 저장됨): {e}"}, 500)


def _on_exit():
    add_log(f"[종료] {APP_NAME} {APP_VERSION} 종료 처리 완료", level="INFO")


def parse_panel_args(argv=None):
    parser = argparse.ArgumentParser(
        prog="viewer.py",
        description=f"{APP_NAME} {APP_VERSION} - PC 대시보드 로컬 서버",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=None,
        help=f"PC 대시보드 HTTP 포트 (기본 {DEFAULT_PANEL_PORT}, 환경변수 {PANEL_PORT_ENV} 로도 변경 가능)",
    )
    parser.add_argument("--no-browser", action="store_true", help="브라우저/창을 자동으로 열지 않습니다.")
    parser.add_argument("--no-window", action="store_true", help="pywebview 독립 창 대신 기본 브라우저를 사용합니다.")
    parser.add_argument("--auto-start", action="store_true", help="패널을 연 뒤 서버가 꺼져 있으면 자동으로 서버를 시작합니다 (1클릭 실행 파일용).")
    args, _unknown = parser.parse_known_args(argv)
    return args


def resolve_preferred_port(cli_port=None):
    """명령행 --port > 환경변수 PAPERMC_PANEL_PORT > 기본 8787 순서로 원하는 포트를 정합니다."""
    raw = cli_port if cli_port is not None else os.environ.get(PANEL_PORT_ENV, "").strip()
    if raw in ("", None):
        return DEFAULT_PANEL_PORT, "기본값"
    try:
        value = int(raw)
        if 1 <= value <= 65535:
            return value, ("명령행 --port" if cli_port is not None else f"환경변수 {PANEL_PORT_ENV}")
    except (TypeError, ValueError):
        pass
    add_log(f"[포트 안내] 잘못된 포트 값({raw})이라 기본 포트 {DEFAULT_PANEL_PORT}을 사용합니다.", level="WARN")
    return DEFAULT_PANEL_PORT, "기본값(잘못된 설정 무시)"


def probe_existing_panel(port, timeout=1.0):
    """같은 포트에서 이미 PaperMC 제어 패널이 응답하는지 확인합니다."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/status", timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
        return isinstance(data, dict) and data.get("app") == "papermc-panel"
    except (OSError, ValueError, http.client.HTTPException, UnicodeError):
        return False


def create_panel_server(preferred, scan_range=PORT_SCAN_RANGE):
    """원하는 포트로 대시보드 서버를 엽니다.

    반환: (httpd 또는 None, port, status, error)
      status == "ok"       : 원하는 포트로 열기 성공
      status == "fallback" : 사용 중이라 다음 빈 포트로 자동 대체 성공
      status == "existing" : 같은 포트에서 기존 제어 패널이 이미 실행 중
      status == "failed"   : 연속된 포트가 모두 사용 중
    """
    last_err = None
    for offset in range(0, max(1, int(scan_range)) + 1):
        candidate = preferred + offset
        if candidate > 65535:
            break
        try:
            return ThreadingHTTPServer(("127.0.0.1", candidate), Handler), candidate, ("ok" if offset == 0 else "fallback"), None
        except OSError as e:
            last_err = e
            if offset == 0 and probe_existing_panel(candidate):
                return None, candidate, "existing", e
            if offset == 0:
                add_log(f"[포트 안내] 포트 {candidate} 사용 중({e}) -> 다음 빈 포트를 찾습니다.", level="WARN")
    return None, preferred, "failed", last_err


def main(argv=None):
    global PORT
    args = parse_panel_args(argv)
    install_exception_hooks()
    atexit.register(_on_exit)
    cleanup_old_logs()
    load_config()
    os.chdir(BASE_DIR)

    preferred, port_source = resolve_preferred_port(args.port)
    add_log("========================================================", level="INFO")
    add_log(f"[시작] {APP_NAME} {APP_VERSION} 시작 (원하는 포트: {preferred}, {port_source})", level="ACTION")
    j_ok, j_ver = check_java()
    add_log(f"[환경] OS={platform.platform()} / Python={sys.version.splitlines()[0]} / Java={j_ver} / IP={get_local_ip()}", level="INFO")
    with state_lock:
        metrics["java_ok"] = j_ok
        metrics["java_version"] = j_ver

    httpd, port, status, err = create_panel_server(preferred)
    if status == "existing":
        url = f"http://127.0.0.1:{port}/dashboard.html"
        add_log(f"[안내] 포트 {port}에서 이미 실행 중인 제어 패널을 찾았습니다. 브라우저만 엽니다: {url}", level="WARN")
        print("=" * 62)
        print(f"  이미 {APP_NAME} {APP_VERSION} 이(가) 실행 중입니다.")
        print(f"  브라우저 주소: {url}")
        print("=" * 62)
        if not args.no_browser:
            webbrowser.open(url)
        return 0
    if httpd is None:
        upper = min(preferred + PORT_SCAN_RANGE, 65535)
        msg = (
            f"제어 패널 포트를 열지 못했습니다. {preferred}~{upper} 범위가 모두 사용 중입니다. "
            f"다른 프로그램을 종료하거나 --port 로 빈 포트를 지정하세요. (마지막 오류: {err})"
        )
        add_log(f"[오류] {msg}", level="ERROR")
        print(f"[오류] {msg}")
        return 1

    PORT = port
    if status == "fallback":
        fallback_msg = (
            f"[안내] 포트 {preferred} ({port_source}) 이(가) 이미 다른 프로그램이 사용 중이라 "
            f"대신 {port} 번 포트로 제어 패널을 열었습니다. 아래 주소를 사용하세요."
        )
        add_log(fallback_msg, level="WARN")
        print(fallback_msg)

    threading.Thread(target=httpd.serve_forever, daemon=True, name="http_server").start()
    threading.Thread(target=adaptive_loop, daemon=True, name="adaptive_loop").start()
    url = f"http://127.0.0.1:{port}/dashboard.html"

    # 1클릭 시작 파일(0_여기만_누르세요_서버시작.bat)이 넘기는 --auto-start 옵션:
    # 대시보드를 먼저 띄우고, 서버가 꺼져 있으면 백그라운드에서 자동으로 시작합니다.
    if args.auto_start:
        def _auto_start_worker():
            if is_running():
                return
            add_log("[1클릭 시작] --auto-start: 서버를 자동으로 시작합니다.", level="ACTION")
            ok_auto, auto_msg = start_server()
            print(f"[자동 시작] {auto_msg}")
            if not ok_auto:
                add_log(f"[자동 시작 실패] {auto_msg}", level="ERROR")
        threading.Thread(target=_auto_start_worker, daemon=True, name="mc_auto_start").start()
    print("=" * 62)
    print(f"  {APP_NAME} {APP_VERSION} 실행 중")
    print("=" * 62)
    print(f"  PC 대시보드 주소      : {url}   (포트 {port}, {port_source})")
    print(f"  휴대폰 리모컨 브리지  : HTTP {BRIDGE_HTTP_PORT} / UDP {BRIDGE_DISCOVERY_PORT} (모바일앱_실행.bat)")
    print("                         -> 포트가 달라 대시보드와 동시에 켜도 충돌하지 않습니다.")
    print(f"  감지된 내부 IP        : {get_local_ip()}")
    print(f"  자동 로그 저장 위치   : {LOGS_DIR}")
    print(f"  자동 오류 리포트 위치 : {ERROR_REPORT_DIR}")
    print(f"  필수 준비물·유의점    : {GUIDE_FILE}")
    print(f"  자동 오류 진단 엔진   : {'활성' if error_advisor else '비활성(error_advisor.py 누락)'}")
    print(f"  다른 포트로 바꾸기     : set {PANEL_PORT_ENV}=8790  (또는 python viewer.py --port 8790)")
    print("=" * 62)

    opened_in_window = False
    if not args.no_browser and not args.no_window:
        try:
            import webview
            webview.create_window(f"마크 크로스플레이 서버 대시보드 {APP_VERSION}", url, width=1200, height=880)
            webview.start()
            opened_in_window = True
        except ImportError:
            # 선택 패키지(pywebview) 미설치 폴백: 아래에서 기본 브라우저로 엽니다.
            pass
        except Exception as e:
            add_log(f"[GUI 경고] pywebview 실행 실패, 기본 브라우저로 엽니다: {type(e).__name__}: {e}", level="WARN")
    if not opened_in_window and not args.no_browser:
        webbrowser.open(url)

    try:
        if sys.stdin is not None and sys.stdin.isatty():
            input("제어 패널을 종료하려면 엔터를 누르세요...\n")
        else:
            # 자동화/창 없는 실행: 프로세스가 종료 신호를 받을 때까지 서버를 유지합니다.
            while True:
                time.sleep(0.5)
    except (KeyboardInterrupt, EOFError):
        pass

    shutdown_event.set()
    if is_running():
        stop_server()
        for _ in range(15):
            if not is_running():
                break
            time.sleep(0.5)
    httpd.shutdown()


if __name__ == "__main__":
    raise SystemExit(main())
