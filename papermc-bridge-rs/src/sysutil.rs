//! 플랫폼 도우미: OS 난수, RAM 사용률, 로그 꼬리, 로컬 시각.

use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

// ---------------------------------------------------------------------------
// OS 난수 (PIN 생성, RakNet GUID)
// ---------------------------------------------------------------------------

pub fn fill_random(buf: &mut [u8]) -> bool {
    getrandom::getrandom(buf).is_ok()
}

/// 64비트 난수. OS 난수원을 쓸 수 없는 비정상 상황에서만 시간+PID 기반으로 대체합니다.
pub fn random_u64() -> u64 {
    let mut buf = [0u8; 8];
    if fill_random(&mut buf) {
        return u64::from_le_bytes(buf);
    }
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let pid = std::process::id() as u64;
    let mut x = nanos ^ pid.wrapping_mul(0x9E37_79B9_7F4A_7C15);
    x ^= x >> 33;
    x = x.wrapping_mul(0xff51_afd7_ed55_8ccd);
    x ^= x >> 33;
    x
}

/// 0 이상 `range` 미만을 편향 없이 고릅니다(거부 표본 추출).
pub fn random_below(range: u64) -> u64 {
    if range == 0 {
        return 0;
    }
    let zone = u64::MAX - (u64::MAX % range);
    loop {
        let v = random_u64();
        if v < zone {
            return v % range;
        }
    }
}

// ---------------------------------------------------------------------------
// 로컬 시각 (백업 파일 이름: world_mobile_YYYYMMDD_HHMMSS[_ffffff].zip)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LocalDateTime {
    pub year: i32,
    pub month: u32,
    pub day: u32,
    pub hour: u32,
    pub minute: u32,
    pub second: u32,
    pub micros: u32,
}

impl LocalDateTime {
    /// `YYYYMMDD_HHMMSS` (Python 의 strftime("%Y%m%d_%H%M%S") 와 동일).
    pub fn stamp_seconds(&self) -> String {
        format!(
            "{:04}{:02}{:02}_{:02}{:02}{:02}",
            self.year, self.month, self.day, self.hour, self.minute, self.second
        )
    }

    /// 6자리 마이크로초 (Python 의 strftime("%f") 와 동일).
    pub fn micros_suffix(&self) -> String {
        format!("{:06}", self.micros % 1_000_000)
    }
}

pub fn local_now() -> LocalDateTime {
    let now = SystemTime::now();
    let (secs, micros) = match now.duration_since(UNIX_EPOCH) {
        Ok(d) => (d.as_secs() as i64, d.subsec_micros()),
        Err(_) => (0, 0),
    };
    local_from_epoch(secs, micros)
}

/// 유닉스 에폭(초)을 로컬 시각으로 바꿉니다. 로컬 시간대 변환에 실패하면 UTC 로 대체합니다.
pub fn local_from_epoch(secs: i64, micros: u32) -> LocalDateTime {
    #[cfg(unix)]
    {
        if let Some(dt) = unix_local_from_epoch(secs, micros) {
            return dt;
        }
    }
    #[cfg(windows)]
    {
        if let Some(dt) = windows_local_now(micros) {
            return dt;
        }
    }
    utc_from_epoch(secs, micros)
}

/// 타임존 변환 없이 UTC 기준으로 계산합니다(폴백용, 순수 산술).
pub fn utc_from_epoch(secs: i64, micros: u32) -> LocalDateTime {
    // Howard Hinnant 의 civil_from_days 알고리즘.
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let z = days + 719_468;
    let era = (if z >= 0 { z } else { z - 146_096 }) / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if month <= 2 { 1 } else { 0 };
    LocalDateTime {
        year: year as i32,
        month: month as u32,
        day: day as u32,
        hour: (rem / 3_600) as u32,
        minute: ((rem % 3_600) / 60) as u32,
        second: (rem % 60) as u32,
        micros: micros % 1_000_000,
    }
}

#[cfg(unix)]
#[allow(deprecated)] // musl 타깃에서 libc::time_t 별칭에 붙은 deprecation 경고만 끕니다 (타입은 그대로 사용)
fn unix_local_from_epoch(secs: i64, micros: u32) -> Option<LocalDateTime> {
    let t = secs as libc::time_t;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    // localtime_r 는 스레드 안전합니다.
    let result = unsafe { libc::localtime_r(&t, &mut tm) };
    if result.is_null() {
        return None;
    }
    Some(LocalDateTime {
        year: tm.tm_year + 1900,
        month: (tm.tm_mon + 1) as u32,
        day: tm.tm_mday as u32,
        hour: tm.tm_hour as u32,
        minute: tm.tm_min as u32,
        second: tm.tm_sec as u32,
        micros: micros % 1_000_000,
    })
}

#[cfg(windows)]
fn windows_local_now(micros: u32) -> Option<LocalDateTime> {
    #[repr(C)]
    #[derive(Default, Clone, Copy)]
    struct SystemTime {
        year: u16,
        month: u16,
        day_of_week: u16,
        day: u16,
        hour: u16,
        minute: u16,
        second: u16,
        milliseconds: u16,
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetLocalTime(lp_system_time: *mut SystemTime);
    }
    let mut st = SystemTime::default();
    unsafe { GetLocalTime(&mut st) };
    if st.year == 0 {
        return None;
    }
    Some(LocalDateTime {
        year: st.year as i32,
        month: st.month as u32,
        day: st.day as u32,
        hour: st.hour as u32,
        minute: st.minute as u32,
        second: st.second as u32,
        micros: micros % 1_000_000,
    })
}

// ---------------------------------------------------------------------------
// RAM 사용률 ( /api/status 의 ram_text )
// ---------------------------------------------------------------------------

#[cfg(target_os = "linux")]
pub fn ram_text() -> String {
    match linux_ram_percent() {
        Some(pct) => format!("{pct}%"),
        None => "-".to_string(),
    }
}

#[cfg(windows)]
pub fn ram_text() -> String {
    match windows_ram_percent() {
        Some(pct) => format!("{pct}%"),
        None => "-".to_string(),
    }
}

#[cfg(not(any(target_os = "linux", windows)))]
pub fn ram_text() -> String {
    "-".to_string()
}

#[cfg(target_os = "linux")]
fn linux_ram_percent() -> Option<u64> {
    let text = fs::read_to_string("/proc/meminfo").ok()?;
    let mut total_kb: Option<u64> = None;
    let mut avail_kb: Option<u64> = None;
    let mut free_kb = 0u64;
    let mut buffers_kb = 0u64;
    let mut cached_kb = 0u64;
    for line in text.lines() {
        let (key, rest) = match line.split_once(':') {
            Some(pair) => pair,
            None => continue,
        };
        let num = rest
            .split_whitespace()
            .next()
            .and_then(|n| n.parse::<u64>().ok())
            .unwrap_or(0);
        match key.trim() {
            "MemTotal" => total_kb = Some(num),
            "MemAvailable" => avail_kb = Some(num),
            "MemFree" => free_kb = num,
            "Buffers" => buffers_kb = num,
            "Cached" => cached_kb = num,
            _ => {}
        }
    }
    let total = total_kb?;
    if total == 0 {
        return None;
    }
    let avail = avail_kb.unwrap_or(free_kb + buffers_kb + cached_kb).min(total);
    let used = total - avail;
    Some(((used as u128 * 100 + total as u128 / 2) / total as u128) as u64)
}

#[cfg(windows)]
fn windows_ram_percent() -> Option<u64> {
    #[repr(C)]
    struct MemoryStatusEx {
        dw_length: u32,
        dw_memory_load: u32,
        ull_total_phys: u64,
        ull_avail_phys: u64,
        ull_total_page_file: u64,
        ull_avail_page_file: u64,
        ull_total_virtual: u64,
        ull_avail_virtual: u64,
        ull_avail_extended_virtual: u64,
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalMemoryStatusEx(lp_buffer: *mut MemoryStatusEx) -> i32;
    }
    let mut mem = MemoryStatusEx {
        dw_length: std::mem::size_of::<MemoryStatusEx>() as u32,
        dw_memory_load: 0,
        ull_total_phys: 0,
        ull_avail_phys: 0,
        ull_total_page_file: 0,
        ull_avail_page_file: 0,
        ull_total_virtual: 0,
        ull_avail_virtual: 0,
        ull_avail_extended_virtual: 0,
    };
    // GlobalMemoryStatusEx 는 성공 시 0 이 아닌 값을 돌려줍니다.
    let ok = unsafe { GlobalMemoryStatusEx(&mut mem) };
    if ok != 0 {
        Some(mem.dw_memory_load as u64)
    } else {
        None
    }
}

// ---------------------------------------------------------------------------
// latest.log 꼬리
// ---------------------------------------------------------------------------

pub const LOG_MISSING_MESSAGE: &str = "(아직 server/logs/latest.log 파일이 없습니다.)";

pub fn log_tail(server_dir: &Path, max_lines: usize) -> String {
    let log_file = server_dir.join("logs").join("latest.log");
    if !log_file.exists() {
        return LOG_MISSING_MESSAGE.to_string();
    }
    let bytes = match fs::read(&log_file) {
        Ok(b) => b,
        Err(e) => return format!("(로그 읽기 오류: {e})"),
    };
    let text = String::from_utf8_lossy(&bytes);
    tail_lines(&text, max_lines)
}

/// Python 의 `"\n".join(text.splitlines()[-max_lines:])` 와 같은 결과를 만듭니다.
pub fn tail_lines(text: &str, max_lines: usize) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let start = lines.len().saturating_sub(max_lines);
    lines[start..].join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn random_below_stays_in_range() {
        for _ in 0..1000 {
            let v = random_below(10);
            assert!(v < 10);
        }
        assert_eq!(random_below(0), 0);
        assert!(random_below(900_000) < 900_000);
    }

    #[test]
    fn utc_from_epoch_matches_known_dates() {
        let epoch = utc_from_epoch(0, 0);
        assert_eq!(
            (epoch.year, epoch.month, epoch.day, epoch.hour, epoch.minute, epoch.second),
            (1970, 1, 1, 0, 0, 0)
        );
        let t = utc_from_epoch(1_700_000_000, 123_456);
        assert_eq!(
            (t.year, t.month, t.day, t.hour, t.minute, t.second, t.micros),
            (2023, 11, 14, 22, 13, 20, 123_456)
        );
        // 윤년 2월 29일
        let leap = utc_from_epoch(1_709_164_800, 0);
        assert_eq!((leap.year, leap.month, leap.day), (2024, 2, 29));
    }

    #[test]
    fn local_now_is_valid_and_formats_like_python() {
        let now = local_now();
        assert!((1970..=9999).contains(&now.year));
        assert!((1..=12).contains(&now.month));
        assert!((1..=31).contains(&now.day));
        assert!(now.hour < 24 && now.minute < 60 && now.second < 60);
        let stamp = now.stamp_seconds();
        assert_eq!(stamp.len(), 15);
        assert!(stamp.bytes().enumerate().all(|(i, b)| if i == 8 { b == b'_' } else { b.is_ascii_digit() }));
        assert_eq!(now.micros_suffix().len(), 6);
    }

    #[test]
    fn tail_lines_keeps_last_lines() {
        let text: String = (1..=50).map(|i| format!("line-{i:03}\n")).collect();
        let tail = tail_lines(&text, 40);
        let lines: Vec<&str> = tail.split('\n').collect();
        assert_eq!(lines.len(), 40);
        assert_eq!(lines[0], "line-011");
        assert_eq!(lines[39], "line-050");
        assert!(!tail.contains("line-010"));

        assert_eq!(tail_lines("a\r\nb\r\n", 40), "a\nb");
        assert_eq!(tail_lines("", 40), "");
        assert_eq!(tail_lines("one", 40), "one");
    }

    #[test]
    fn log_tail_handles_missing_and_present_file() {
        let dir = std::env::temp_dir().join(format!("papermc-bridge-sysutil-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("logs")).unwrap();
        assert_eq!(log_tail(&dir, 40), LOG_MISSING_MESSAGE);
        fs::write(dir.join("logs").join("latest.log"), "first\nsecond\nthird\n").unwrap();
        assert_eq!(log_tail(&dir, 2), "second\nthird");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn ram_text_looks_like_percentage() {
        let text = ram_text();
        assert!(text == "-" || text.ends_with('%'), "ram_text = {text}");
        if let Some(pct) = text.strip_suffix('%') {
            let n: u64 = pct.parse().expect("퍼센트 숫자");
            assert!(n <= 100);
        }
    }
}
