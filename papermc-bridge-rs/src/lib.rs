//! papermc-bridge (Rust) — PaperMC 모바일 리모컨 PC 브리지
//!
//! 기존 `mobile_bridge.py` (PaperMC_PC_AllInOne v12.2)와 같은 프로토콜을 사용하는
//! 단일 실행 파일 브리지입니다. Python 설치 없이 24시간 구동할 수 있습니다.
//!
//! 모듈 구성
//! - [`config`]    : `mobile_config.json` 고정 PIN 읽기/생성/재발급(원자적 저장)
//! - [`protocol`]  : APK 와 약속된 상수, 라우팅, `X-PIN` 인증 상태(5회 실패마다 1초 지연)
//! - [`backup`]    : `world/` 폴더 원자적 zip 백업(`.part` → rename, 경로 탈출 방지, 락)
//! - [`discovery`] : UDP 8766 자동 탐색 응답기(`MCREMOTE_DISCOVER_V1` → `MCREMOTE_HERE|...`)
//! - [`netinfo`]   : LAN IPv4 선택(비루프백 폴백 포함), PC 이름
//! - [`server`]    : HTTP 8765 서버(`/`, `/api/status`, `/api/backup`, 정적 파일)
//! - [`sysutil`]   : RAM 사용률, 로그 꼬리, 로컬 시각, OS 난수

pub mod backup;
pub mod config;
pub mod discovery;
pub mod netinfo;
pub mod protocol;
pub mod server;
pub mod sysutil;
