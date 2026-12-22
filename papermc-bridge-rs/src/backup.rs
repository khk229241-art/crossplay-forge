//! `world/` 폴더 월드 백업 (mobile_bridge.py v12.2 의 create_backup 호환).
//!
//! - 이름: `backups/world_mobile_YYYYMMDD_HHMMSS.zip`, 같은 초에 다시 요청하면
//!   `world_mobile_YYYYMMDD_HHMMSS_ffffff.zip` (마이크로초) 로 겹치지 않게 합니다.
//! - 원자적: 같은 폴더의 `<이름>.part` 에 다 쓴 뒤 rename.
//! - 동시 요청: 프로세스 안 락(Mutex)으로 한 번에 하나씩.
//! - 경로 탈출 방지: world 밖을 가리키는 심볼릭 링크는 따라가지 않습니다.
//! - 오래된 모바일 백업은 최근 5개만 남기고 정리(사용자가 만든 다른 zip 은 보존).

use std::fs::{self, File};
use std::io::{self, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::SystemTime;

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::protocol::MAX_BACKUPS;
use crate::sysutil::{self, LocalDateTime};

/// 백업 동시 실행 방지용 프로세스 전역 락.
static BACKUP_LOCK: Mutex<()> = Mutex::new(());

pub const WORLD_DIR_NAME: &str = "world";
pub const BACKUP_PREFIX: &str = "world_mobile_";

fn zip_err(e: zip::result::ZipError) -> io::Error {
    io::Error::new(io::ErrorKind::Other, e)
}

/// `/api/status` 의 `backups` 값: `backups/world*.zip` 개수 (Python 의 glob("world*.zip") 과 동일).
pub fn count_backups(backup_dir: &Path) -> usize {
    let iter = match fs::read_dir(backup_dir) {
        Ok(it) => it,
        Err(_) => return 0,
    };
    iter.filter_map(|e| e.ok())
        .filter(|entry| {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            name.starts_with("world") && name.ends_with(".zip")
        })
        .count()
}

/// 자동 정리 대상(`world_mobile_*.zip`) 목록.
fn world_mobile_backups(backup_dir: &Path) -> Vec<PathBuf> {
    let iter = match fs::read_dir(backup_dir) {
        Ok(it) => it,
        Err(_) => return Vec::new(),
    };
    iter.filter_map(|e| e.ok())
        .filter(|entry| {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            name.starts_with(BACKUP_PREFIX) && name.ends_with(".zip")
        })
        .map(|entry| entry.path())
        .collect()
}

/// 아직 없는 백업 파일 경로를 만듭니다. 같은 초에 이미 있으면 마이크로초를 붙입니다.
pub fn unique_zip_path(backup_dir: &Path, now: LocalDateTime) -> PathBuf {
    let stamp = now.stamp_seconds();
    let base = backup_dir.join(format!("{BACKUP_PREFIX}{stamp}.zip"));
    if !base.exists() {
        return base;
    }
    let mut micro = now.micros % 1_000_000;
    loop {
        let candidate = backup_dir.join(format!("{BACKUP_PREFIX}{stamp}_{micro:06}.zip"));
        if !candidate.exists() {
            return candidate;
        }
        micro = (micro + 1) % 1_000_000;
    }
}

/// world 안의 일반 파일을 모아 `(실제 경로, zip 안 이름)` 을 만듭니다.
/// 심볼릭 링크는 따라가지 않고, 정규화한 경로가 world 밖이면 건너뜁니다.
fn collect_world_files(world_dir: &Path) -> io::Result<Vec<(PathBuf, String)>> {
    let world_canon = fs::canonicalize(world_dir)?;
    let mut out = Vec::new();
    let mut stack = vec![(world_canon.clone(), String::new())];

    while let Some((dir, rel_prefix)) = stack.pop() {
        let mut entries: Vec<fs::DirEntry> = fs::read_dir(&dir)?.filter_map(|e| e.ok()).collect();
        entries.sort_by_key(|e| e.file_name());
        for entry in entries {
            let path = entry.path();
            let meta = match fs::symlink_metadata(&path) {
                Ok(m) => m,
                Err(e) => {
                    eprintln!("[경고] 백업 중 파일 정보를 읽지 못했습니다({}): {e}", path.display());
                    continue;
                }
            };
            if meta.file_type().is_symlink() {
                // 경로 탈출 방지: 심볼릭 링크는 건너뜁니다.
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            let rel = if rel_prefix.is_empty() {
                name
            } else {
                format!("{rel_prefix}/{name}")
            };
            if meta.is_dir() {
                stack.push((path, rel));
            } else if meta.is_file() {
                // 이중 확인: 정규화 경로가 world 안에 있는지.
                match fs::canonicalize(&path) {
                    Ok(canon) if canon.starts_with(&world_canon) => {
                        out.push((path, format!("{WORLD_DIR_NAME}/{rel}")));
                    }
                    Ok(_) => {
                        eprintln!("[경고] world 밖을 가리키는 경로를 건너뜁니다: {}", path.display());
                    }
                    Err(e) => {
                        eprintln!("[경고] 백업 중 경로를 확인하지 못했습니다({}): {e}", path.display());
                    }
                }
            }
        }
    }
    out.sort_by(|a, b| a.1.cmp(&b.1));
    Ok(out)
}

/// `.part` 임시 파일에 zip(ZIP_DEFLATED)을 쓴 뒤 flush + sync 합니다.
fn write_world_zip(world_dir: &Path, part_path: &Path) -> io::Result<()> {
    let files = collect_world_files(world_dir)?;
    let file = File::create(part_path)?;
    let mut zip = ZipWriter::new(BufWriter::new(file));
    for (path, entry_name) in files {
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .unix_permissions(0o644);
        zip.start_file(entry_name, options).map_err(zip_err)?;
        let mut src = File::open(&path)?;
        io::copy(&mut src, &mut zip)?;
    }
    let mut writer = zip.finish().map_err(zip_err)?;
    writer.flush()?;
    let file = writer.into_inner().map_err(|e| e.into_error())?;
    file.sync_all()?;
    Ok(())
}

/// 최근 `MAX_BACKUPS` 개만 남기고 오래된 `world_mobile_*.zip` 을 지웁니다. 지운 개수를 돌려줍니다.
fn prune_old_backups(backup_dir: &Path) -> usize {
    let mut entries: Vec<(SystemTime, PathBuf)> = world_mobile_backups(backup_dir)
        .into_iter()
        .filter_map(|path| {
            let meta = fs::metadata(&path).ok()?;
            if !meta.is_file() {
                return None;
            }
            let modified = meta.modified().ok()?;
            Some((modified, path))
        })
        .collect();
    entries.sort_by(|a, b| b.0.cmp(&a.0)); // 최신부터
    let mut removed = 0;
    for (_, old) in entries.into_iter().skip(MAX_BACKUPS) {
        match fs::remove_file(&old) {
            Ok(_) => removed += 1,
            Err(e) => {
                let name = old
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                eprintln!("[경고] 오래된 백업을 지우지 못했습니다({name}): {e}");
            }
        }
    }
    removed
}

/// 월드 백업을 만들고, 휴대폰 앱에 돌려줄 한국어 메시지를 반환합니다.
pub fn create_backup(server_dir: &Path, backup_dir: &Path) -> String {
    let world_dir = server_dir.join(WORLD_DIR_NAME);
    if !world_dir.exists() {
        return "world 폴더가 없습니다.".to_string();
    }

    let _guard = BACKUP_LOCK.lock().unwrap_or_else(|e| e.into_inner());

    if let Err(e) = fs::create_dir_all(backup_dir) {
        eprintln!("[오류] 백업 폴더를 만들지 못했습니다: {e}");
        return format!("백업 실패: {e}");
    }

    let now = sysutil::local_now();
    let zip_path = unique_zip_path(backup_dir, now);
    let file_name = zip_path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let part_path = zip_path.with_file_name(format!("{file_name}.part"));

    if let Err(e) = write_world_zip(&world_dir, &part_path) {
        let _ = fs::remove_file(&part_path);
        eprintln!("[오류] 월드 백업에 실패했습니다: {e}");
        return format!("백업 실패: {e}");
    }
    if let Err(e) = fs::rename(&part_path, &zip_path) {
        let _ = fs::remove_file(&part_path);
        eprintln!("[오류] 월드 백업에 실패했습니다: {e}");
        return format!("백업 실패: {e}");
    }

    let removed = prune_old_backups(backup_dir);
    if removed > 0 {
        format!("백업 완료: {file_name} (오래된 백업 {removed}개 정리됨)")
    } else {
        format!("백업 완료: {file_name}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::time::Duration;

    static COUNTER: AtomicU32 = AtomicU32::new(0);

    fn temp_root(tag: &str) -> PathBuf {
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "papermc-bridge-backup-{}-{}-{}",
            std::process::id(),
            tag,
            n
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn sample_server(root: &Path) {
        let world = root.join("server").join("world");
        fs::create_dir_all(world.join("region")).unwrap();
        fs::create_dir_all(world.join("data").join("nested")).unwrap();
        fs::write(world.join("level.dat"), b"LEVEL-DATA-1234").unwrap();
        fs::write(world.join("region").join("r.0.0.mca"), b"REGION-BYTES").unwrap();
        fs::write(world.join("data").join("nested").join("x.txt"), b"nested").unwrap();
    }

    fn zip_names(path: &Path) -> Vec<String> {
        let mut archive = zip::ZipArchive::new(File::open(path).unwrap()).unwrap();
        let mut names = Vec::new();
        for i in 0..archive.len() {
            names.push(archive.by_index(i).unwrap().name().unwrap().to_string());
        }
        names.sort();
        names
    }

    fn zip_entry_bytes(path: &Path, name: &str) -> Vec<u8> {
        let mut archive = zip::ZipArchive::new(File::open(path).unwrap()).unwrap();
        let mut file = archive.by_name(name).unwrap();
        let mut buf = Vec::new();
        file.read_to_end(&mut buf).unwrap();
        buf
    }

    fn set_mtime(path: &Path, time: SystemTime) {
        let file = fs::OpenOptions::new().write(true).open(path).unwrap();
        file.set_modified(time).unwrap();
    }

    #[test]
    fn backup_creates_valid_zip_with_world_prefix_and_no_part_file() {
        let root = temp_root("basic");
        let server = root.join("server");
        let backups = root.join("backups");
        sample_server(&root);

        let msg = create_backup(&server, &backups);
        assert!(msg.starts_with("백업 완료: world_mobile_"), "msg = {msg}");
        assert!(!msg.contains("정리됨"), "msg = {msg}");

        let files: Vec<PathBuf> = fs::read_dir(&backups)
            .unwrap()
            .map(|e| e.unwrap().path())
            .collect();
        assert_eq!(files.len(), 1, "백업 파일 1개: {files:?}");
        let zip_path = &files[0];
        let name = zip_path.file_name().unwrap().to_string_lossy().into_owned();
        assert!(name.ends_with(".zip"));
        assert!(!name.ends_with(".part"));
        assert!(msg.contains(&name), "메시지에 파일 이름이 있어야 함: msg = {msg}");

        // 파일 이름 규칙: world_mobile_YYYYMMDD_HHMMSS(.zip 또는 _ffffff.zip)
        assert_eq!(&name[..13], "world_mobile_");
        assert_eq!(&name[21..22], "_");
        assert!(name[13..21].bytes().all(|b| b.is_ascii_digit()));
        assert!(name[22..28].bytes().all(|b| b.is_ascii_digit()));

        let names = zip_names(zip_path);
        assert_eq!(
            names,
            vec![
                "world/data/nested/x.txt".to_string(),
                "world/level.dat".to_string(),
                "world/region/r.0.0.mca".to_string(),
            ]
        );
        assert_eq!(zip_entry_bytes(zip_path, "world/level.dat"), b"LEVEL-DATA-1234");
        assert_eq!(zip_entry_bytes(zip_path, "world/region/r.0.0.mca"), b"REGION-BYTES");
        // deflate 로 저장됨 (compress_method 8)
        let mut archive = zip::ZipArchive::new(File::open(zip_path).unwrap()).unwrap();
        assert_eq!(archive.by_index(0).unwrap().compression(), CompressionMethod::Deflated);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn same_second_backups_do_not_overwrite_each_other() {
        let root = temp_root("collision");
        let server = root.join("server");
        let backups = root.join("backups");
        sample_server(&root);

        let mut messages = Vec::new();
        for _ in 0..5 {
            messages.push(create_backup(&server, &backups));
        }
        let zip_count = fs::read_dir(&backups)
            .unwrap()
            .filter(|e| e.as_ref().unwrap().path().extension().map(|x| x == "zip").unwrap_or(false))
            .count();
        assert_eq!(zip_count, 5, "같은 초에 5번 요청해도 5개 파일: {messages:?}");
        let unique: std::collections::HashSet<&String> = messages.iter().collect();
        assert_eq!(unique.len(), 5);
        let part_left: Vec<_> = fs::read_dir(&backups)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| n.ends_with(".part"))
            .collect();
        assert!(part_left.is_empty(), ".part 파일이 남으면 안 됨: {part_left:?}");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn missing_world_returns_exact_python_message() {
        let root = temp_root("noworld");
        let server = root.join("server");
        fs::create_dir_all(&server).unwrap();
        let backups = root.join("backups");
        assert_eq!(create_backup(&server, &backups), "world 폴더가 없습니다.");
        assert!(!backups.exists(), "world 가 없으면 백업 파일을 만들지 않음");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn empty_world_still_makes_a_valid_zip() {
        let root = temp_root("empty");
        let server = root.join("server");
        fs::create_dir_all(server.join("world")).unwrap();
        let backups = root.join("backups");
        let msg = create_backup(&server, &backups);
        assert!(msg.starts_with("백업 완료: "), "msg = {msg}");
        let zip = fs::read_dir(&backups).unwrap().next().unwrap().unwrap().path();
        assert!(zip_names(&zip).is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn symlink_pointing_outside_world_is_not_included() {
        use std::os::unix::fs::symlink;
        let root = temp_root("symlink");
        let server = root.join("server");
        let backups = root.join("backups");
        sample_server(&root);

        // world 바깥의 비밀 파일
        let outside = root.join("secret.txt");
        fs::write(&outside, b"TOP-SECRET").unwrap();
        // world 밖을 가리키는 파일 심볼릭 링크 + 폴더 심볼릭 링크
        symlink(&outside, server.join("world").join("leak.txt")).unwrap();
        symlink(&root, server.join("world").join("escape_dir")).unwrap();
        // world 안의 정상 파일을 가리키는 링크도 심볼릭 링크라 제외
        symlink(server.join("world").join("level.dat"), server.join("world").join("alias.dat")).unwrap();

        let msg = create_backup(&server, &backups);
        assert!(msg.starts_with("백업 완료: "), "msg = {msg}");
        let zip = fs::read_dir(&backups).unwrap().next().unwrap().unwrap().path();
        let names = zip_names(&zip);
        assert!(names.contains(&"world/level.dat".to_string()));
        assert!(!names.iter().any(|n| n.contains("leak")), "names = {names:?}");
        assert!(!names.iter().any(|n| n.contains("escape")), "names = {names:?}");
        assert!(!names.iter().any(|n| n.contains("secret")), "names = {names:?}");
        assert!(!names.iter().any(|n| n.contains("alias")), "names = {names:?}");
        assert!(names.iter().all(|n| n.starts_with("world/")), "names = {names:?}");
        assert!(!names.iter().any(|n| n.contains("..")), "names = {names:?}");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn pruning_keeps_newest_five_world_mobile_backups_and_user_zips() {
        let root = temp_root("prune");
        let server = root.join("server");
        let backups = root.join("backups");
        sample_server(&root);
        fs::create_dir_all(&backups).unwrap();

        let now = SystemTime::now();
        // 오래된 모바일 백업 7개 (7~1일 전)
        for i in 1..=7u64 {
            let p = backups.join(format!("world_mobile_2026010{i}_000000.zip"));
            fs::write(&p, b"old").unwrap();
            set_mtime(&p, now - Duration::from_secs(86_400 * (8 - i)));
        }
        // 사용자가 만든 zip 2개 (아주 오래됨) — 정리 대상 아님
        let user_zip = backups.join("world_backup_manual.zip");
        fs::write(&user_zip, b"user").unwrap();
        set_mtime(&user_zip, now - Duration::from_secs(86_400 * 100));
        let other_zip = backups.join("my_stuff.zip");
        fs::write(&other_zip, b"user2").unwrap();
        set_mtime(&other_zip, now - Duration::from_secs(86_400 * 200));

        assert_eq!(count_backups(&backups), 8, "world*.zip 만 셈 (my_stuff.zip 제외)");

        let msg = create_backup(&server, &backups);
        // 새 백업 1개 + 기존 7개 = 8개 → 최신 5개만 남기고 오래된 모바일 3개 정리
        assert!(msg.contains("오래된 백업 3개 정리됨"), "msg = {msg}");

        let mut remaining: Vec<String> = fs::read_dir(&backups)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        remaining.sort();
        let mobile: Vec<&String> = remaining.iter().filter(|n| n.starts_with("world_mobile_")).collect();
        assert_eq!(mobile.len(), 5, "remaining = {remaining:?}");
        // 가장 오래된 1~3일 전 백업(20260101~03)은 삭제되고, 4일 전(20260104)부터 남음
        assert!(
            !remaining.iter().any(|n| n.contains("20260101")
                || n.contains("20260102")
                || n.contains("20260103")),
            "remaining = {remaining:?}"
        );
        assert!(remaining.iter().any(|n| n.contains("20260104")));
        assert!(remaining.iter().any(|n| n.contains("20260107")));
        // 사용자 zip 보존
        assert!(remaining.contains(&"world_backup_manual.zip".to_string()));
        assert!(remaining.contains(&"my_stuff.zip".to_string()));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn count_backups_counts_only_world_zip_pattern() {
        let root = temp_root("count");
        let backups = root.join("backups");
        fs::create_dir_all(&backups).unwrap();
        fs::write(backups.join("world_mobile_1.zip"), b"").unwrap();
        fs::write(backups.join("world_backup.zip"), b"").unwrap();
        fs::write(backups.join("world.zip"), b"").unwrap();
        fs::write(backups.join("other_world.zip"), b"").unwrap();
        fs::write(backups.join("world_notes.txt"), b"").unwrap();
        assert_eq!(count_backups(&backups), 3);
        assert_eq!(count_backups(&root.join("missing")), 0);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn concurrent_backups_are_serialized_and_all_succeed() {
        let root = temp_root("parallel");
        let server = root.join("server");
        let backups = root.join("backups");
        sample_server(&root);

        let mut handles = Vec::new();
        for _ in 0..4 {
            let server = server.clone();
            let backups = backups.clone();
            handles.push(std::thread::spawn(move || create_backup(&server, &backups)));
        }
        for h in handles {
            let msg = h.join().unwrap();
            assert!(msg.starts_with("백업 완료: "), "msg = {msg}");
        }
        let zip_count = fs::read_dir(&backups)
            .unwrap()
            .filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().ends_with(".zip"))
            .count();
        assert_eq!(zip_count, 4);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn unique_zip_path_uses_micros_when_base_exists() {
        let root = temp_root("unique");
        let backups = root.join("backups");
        fs::create_dir_all(&backups).unwrap();
        let now = LocalDateTime { year: 2026, month: 12, day: 22, hour: 19, minute: 30, second: 5, micros: 123_456 };
        let first = unique_zip_path(&backups, now);
        assert_eq!(first.file_name().unwrap().to_string_lossy(), "world_mobile_20261222_193005.zip");
        fs::write(&first, b"").unwrap();
        let second = unique_zip_path(&backups, now);
        assert_eq!(second.file_name().unwrap().to_string_lossy(), "world_mobile_20261222_193005_123456.zip");
        fs::write(&second, b"").unwrap();
        let third = unique_zip_path(&backups, now);
        assert_eq!(third.file_name().unwrap().to_string_lossy(), "world_mobile_20261222_193005_123457.zip");
        let _ = fs::remove_dir_all(&root);
    }
}
