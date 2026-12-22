//! `mobile_config.json` 고정 PIN 저장/불러오기 (mobile_bridge.py v12.2 규격).

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde_json::{Map, Value};

pub const CONFIG_FILE_NAME: &str = "mobile_config.json";
pub const PIN_LEN: usize = 6;
pub const PIN_MIN: u64 = 100_000;
/// 100000..=999999 (6자리, 첫 자리가 0 이 되지 않음 — Python 의 randint(100000, 999999) 와 동일).
pub const PIN_SPAN: u64 = 900_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PinStatus {
    Reused,
    Created,
    Reset,
}

/// 6자리 숫자인지 검사합니다.
pub fn is_valid_pin(value: &str) -> bool {
    value.len() == PIN_LEN && value.bytes().all(|b| b.is_ascii_digit())
}

/// 100000~999999 사이의 6자리 PIN 을 만듭니다(OS 난수, 편향 없음).
pub fn generate_pin() -> String {
    format!("{:06}", PIN_MIN + crate::sysutil::random_below(PIN_SPAN))
}

/// mobile_config.json 을 읽어 JSON 객체로 돌려줍니다. 없거나 깨졌으면 빈 객체.
pub fn load_config(path: &Path) -> Map<String, Value> {
    if !path.exists() {
        return Map::new();
    }
    let text = match fs::read_to_string(path) {
        Ok(t) => t,
        Err(e) => {
            eprintln!("[경고] mobile_config.json을 읽지 못했습니다({e}). 설정을 새로 만듭니다.");
            return Map::new();
        }
    };
    match serde_json::from_str::<Value>(&text) {
        Ok(Value::Object(map)) => map,
        Ok(_) => {
            eprintln!("[경고] mobile_config.json 내용이 올바른 형식이 아닙니다. 설정을 새로 만듭니다.");
            Map::new()
        }
        Err(e) => {
            eprintln!("[경고] mobile_config.json을 읽지 못했습니다({e}). 설정을 새로 만듭니다.");
            Map::new()
        }
    }
}

fn tmp_path_for(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| CONFIG_FILE_NAME.to_string());
    path.with_file_name(format!("{name}.tmp"))
}

/// 같은 폴더의 `.tmp` 파일에 다 쓴 뒤 rename 해서, 중간에 꺼져도 반쯤 쓰인 파일이 남지 않게 합니다.
pub fn save_config_atomic(path: &Path, config: &Map<String, Value>) -> io::Result<()> {
    let mut body = serde_json::to_string_pretty(&Value::Object(config.clone()))
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    body.push('\n');

    let tmp_path = tmp_path_for(path);
    let write_result = (|| -> io::Result<()> {
        let mut f = fs::File::create(&tmp_path)?;
        f.write_all(body.as_bytes())?;
        f.flush()?;
        f.sync_all()?;
        Ok(())
    })();
    if let Err(e) = write_result {
        let _ = fs::remove_file(&tmp_path);
        return Err(e);
    }
    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(e);
    }
    Ok(())
}

/// PIN 을 불러오거나 새로 발급해 `mobile_config.json` 에 저장합니다.
///
/// - `reset == false` 이고 저장된 PIN 이 6자리 숫자면 그대로 사용(`Reused`)
/// - 저장된 PIN 이 없거나 잘못됐으면 새로 발급(`Created`)
/// - `reset == true` 이면 무조건 새로 발급(`Reset`)
///
/// Python 과 마찬가지로, 저장에 실패해도 새 PIN 자체는 돌려줍니다(콘솔에 오류 출력).
pub fn get_or_create_pin(config_path: &Path, reset: bool) -> (String, PinStatus) {
    let mut config = load_config(config_path);
    if !reset {
        if let Some(Value::String(existing)) = config.get("pin") {
            if is_valid_pin(existing) {
                return (existing.clone(), PinStatus::Reused);
            }
        }
    }
    let pin = generate_pin();
    config.insert("pin".to_string(), Value::String(pin.clone()));
    let status = if reset { PinStatus::Reset } else { PinStatus::Created };
    if let Err(e) = save_config_atomic(config_path, &config) {
        eprintln!("[오류] mobile_config.json을 저장하지 못했습니다: {e}");
    }
    (pin, status)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    static COUNTER: AtomicU32 = AtomicU32::new(0);

    fn temp_dir(tag: &str) -> PathBuf {
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "papermc-bridge-config-{}-{}-{}",
            std::process::id(),
            tag,
            n
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn pin_validation() {
        assert!(is_valid_pin("123456"));
        assert!(is_valid_pin("000001"));
        assert!(!is_valid_pin("12345"));
        assert!(!is_valid_pin("1234567"));
        assert!(!is_valid_pin("12a456"));
        assert!(!is_valid_pin(" 12345"));
        assert!(!is_valid_pin("１２３４５６")); // 전각 숫자는 거부
        assert!(!is_valid_pin(""));
    }

    #[test]
    fn generated_pin_is_6_digits_100000_to_999999() {
        for _ in 0..500 {
            let pin = generate_pin();
            assert!(is_valid_pin(&pin), "pin = {pin}");
            let n: u32 = pin.parse().unwrap();
            assert!((100_000..=999_999).contains(&n));
        }
    }

    #[test]
    fn created_then_reused_then_reset() {
        let dir = temp_dir("pin");
        let path = dir.join(CONFIG_FILE_NAME);

        // 1) 파일이 없으면 새로 발급 + 저장
        let (pin1, st1) = get_or_create_pin(&path, false);
        assert_eq!(st1, PinStatus::Created);
        assert!(is_valid_pin(&pin1));
        assert!(path.exists());
        assert!(!dir.join("mobile_config.json.tmp").exists(), "임시 파일이 남으면 안 됨");

        // 2) 다시 실행하면 같은 PIN 재사용
        let (pin2, st2) = get_or_create_pin(&path, false);
        assert_eq!(st2, PinStatus::Reused);
        assert_eq!(pin1, pin2);

        // 3) --reset-pin 이면 새 PIN
        let (pin3, st3) = get_or_create_pin(&path, true);
        assert_eq!(st3, PinStatus::Reset);
        assert!(is_valid_pin(&pin3));
        assert_ne!(pin1, pin3, "재발급된 PIN 이 기존 PIN 과 같으면 안 됨");

        // 4) 저장된 파일에 새 PIN 이 들어 있고, 다음 실행에서 재사용됨
        let saved = load_config(&path);
        assert_eq!(saved.get("pin").and_then(|v| v.as_str()), Some(pin3.as_str()));
        let (pin4, st4) = get_or_create_pin(&path, false);
        assert_eq!(st4, PinStatus::Reused);
        assert_eq!(pin4, pin3);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn invalid_or_broken_config_gets_new_pin_and_keeps_other_fields() {
        let dir = temp_dir("broken");
        let path = dir.join(CONFIG_FILE_NAME);

        // 잘못된 PIN 형식 → 새로 발급, 다른 키는 보존
        fs::write(&path, r#"{"pin":"12ab","note":"keep-me"}"#).unwrap();
        let (pin, st) = get_or_create_pin(&path, false);
        assert_eq!(st, PinStatus::Created);
        assert!(is_valid_pin(&pin));
        let saved = load_config(&path);
        assert_eq!(saved.get("note").and_then(|v| v.as_str()), Some("keep-me"));
        assert_eq!(saved.get("pin").and_then(|v| v.as_str()), Some(pin.as_str()));

        // 깨진 JSON → 빈 설정으로 새로 시작
        fs::write(&path, "{not json").unwrap();
        let (pin2, st2) = get_or_create_pin(&path, false);
        assert_eq!(st2, PinStatus::Created);
        assert!(is_valid_pin(&pin2));
        assert!(load_config(&path).get("pin").is_some());

        // JSON 이지만 객체가 아님
        fs::write(&path, "[1,2,3]").unwrap();
        let (pin3, st3) = get_or_create_pin(&path, false);
        assert_eq!(st3, PinStatus::Created);
        assert!(is_valid_pin(&pin3));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn config_file_is_pretty_utf8_json_with_trailing_newline() {
        let dir = temp_dir("format");
        let path = dir.join(CONFIG_FILE_NAME);
        let mut cfg = Map::new();
        cfg.insert("pin".into(), Value::String("482910".into()));
        cfg.insert("메모".into(), Value::String("한글".into()));
        save_config_atomic(&path, &cfg).unwrap();
        let raw = fs::read_to_string(&path).unwrap();
        assert!(raw.ends_with('\n'));
        assert!(raw.contains("\"pin\": \"482910\""), "raw = {raw}");
        assert!(raw.contains("한글"), "ensure_ascii=False 처럼 UTF-8 그대로 저장");
        let parsed: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(parsed["pin"], "482910");
        let _ = fs::remove_dir_all(&dir);
    }
}
