package com.geonhu.modconverter;

import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** 경로 탈출 / Windows 예약 이름 / 식별자 정규화 안전 유틸. */
public final class PathSafety {
    private PathSafety() {
    }

    private static final Set<String> WINDOWS_RESERVED = new HashSet<>(Arrays.asList(
            "CON", "PRN", "AUX", "NUL",
            "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
            "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"));

    private static final Pattern DRIVE_RE = Pattern.compile("^[A-Za-z]:");
    private static final Pattern BEDROCK_ID_RE = Pattern.compile("^[a-z0-9_.:-]+$");

    public static boolean isWindowsReserved(String name) {
        if (name == null) {
            return false;
        }
        String base = name;
        int slash = base.lastIndexOf('/');
        if (slash >= 0) {
            base = base.substring(slash + 1);
        }
        if (base.isEmpty()) {
            return false;
        }
        int dot = base.indexOf('.');
        String stem = (dot >= 0 ? base.substring(0, dot) : base);
        // 끝 공백 제거
        int end = stem.length();
        while (end > 0 && stem.charAt(end - 1) == ' ') {
            end--;
        }
        stem = stem.substring(0, end).toUpperCase(Locale.ROOT);
        return WINDOWS_RESERVED.contains(stem);
    }

    /** 안전하지 않으면 사유(한국어), 안전하면 null. */
    public static String unsafeEntryPathReason(String name) {
        if (name == null || name.isEmpty()) {
            return "빈 이름";
        }
        if (name.indexOf('\0') >= 0) {
            return "널 문자(\\0) 포함";
        }
        if (name.startsWith("/")) {
            return "절대경로";
        }
        if (DRIVE_RE.matcher(name).find()) {
            return "드라이브 문자 경로(C:\\)";
        }
        String[] segs = name.split("/", -1);
        for (String seg : segs) {
            if ("..".equals(seg)) {
                return "상위 폴더 탈출(..)";
            }
        }
        for (String seg : segs) {
            if (seg.isEmpty()) {
                continue;
            }
            if (seg.endsWith(" ") || seg.endsWith(".")) {
                return "끝에 공백/점이 붙은 경로(Windows에서 충돌 위험)";
            }
            if (isWindowsReserved(seg)) {
                return "Windows 예약 이름(CON/PRN/NUL 등)";
            }
        }
        return null;
    }

    public static boolean isFatalEntryReason(String reason) {
        return "널 문자(\\0) 포함".equals(reason)
                || "절대경로".equals(reason)
                || "드라이브 문자 경로(C:\\)".equals(reason)
                || "상위 폴더 탈출(..)".equals(reason);
    }

    public static String sanitizeFsName(String name) {
        String s = String.valueOf(name == null ? "mod" : name).replaceAll("[^A-Za-z0-9_.-]+", "_");
        int start = 0;
        int end = s.length();
        while (start < end && (s.charAt(start) == '.' || s.charAt(start) == '_')) start++;
        while (end > start && (s.charAt(end - 1) == '.' || s.charAt(end - 1) == '_')) end--;
        s = s.substring(start, end);
        return s.isEmpty() ? "mod" : s;
    }

    public static String sanitizeIdentifier(String raw) {
        String s = String.valueOf(raw == null ? "" : raw).toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9_./-]+", "_");
        int start = 0;
        int end = s.length();
        while (start < end && (s.charAt(start) == '.' || s.charAt(start) == '_' || s.charAt(start) == '/')) start++;
        while (end > start && (s.charAt(end - 1) == '.' || s.charAt(end - 1) == '_' || s.charAt(end - 1) == '/')) end--;
        s = s.substring(start, end);
        return s.isEmpty() ? "mod" : s;
    }

    public static String sanitizeAssetSegment(String seg) {
        String s = String.valueOf(seg == null ? "" : seg).toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9_.-]+", "_");
        int start = 0;
        int end = s.length();
        while (start < end && (s.charAt(start) == ' ' || s.charAt(start) == '.')) start++;
        while (end > start && (s.charAt(end - 1) == ' ' || s.charAt(end - 1) == '.')) end--;
        s = s.substring(start, end);
        if (s.isEmpty()) {
            s = "_";
        }
        if (isWindowsReserved(s)) {
            s = "_" + s;
        }
        return s;
    }

    public static String normalizeAssetRelpath(String rel) {
        if (rel == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (String seg : rel.split("/", -1)) {
            if (seg.isEmpty() || ".".equals(seg)) {
                continue;
            }
            if (sb.length() > 0) {
                sb.append('/');
            }
            sb.append(sanitizeAssetSegment(seg));
        }
        return sb.toString();
    }

    public static String normalizeJavaItemId(String ns, String stem) {
        String nsN = String.valueOf(ns == null ? "" : ns).toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9_.-]+", "_");
        if (nsN.isEmpty()) {
            nsN = "mod";
        }
        String stemN = String.valueOf(stem == null ? "" : stem).toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9_./-]+", "_");
        if (stemN.isEmpty()) {
            stemN = "item";
        }
        return nsN + ":" + stemN;
    }

    /** Geyser/Bedrock 식별자 정규화: ^[a-z0-9_.:-]+$ , minecraft 네임스페이스 불가. */
    public static String normalizeBedrockId(String raw) {
        if (raw == null) {
            return "";
        }
        String s = raw.trim().toLowerCase(Locale.ROOT);
        if (s.isEmpty()) {
            return "";
        }
        s = s.replaceAll("[^a-z0-9_.:-]+", "_");
        s = s.replaceAll("_+", "_");
        s = strip(s, "_.-");
        if (s.isEmpty()) {
            return "";
        }
        if (s.contains(":")) {
            String[] partsRaw = s.split(":", -1);
            List<String> parts = new java.util.ArrayList<>();
            for (String p : partsRaw) {
                if (!p.isEmpty()) {
                    parts.add(p);
                }
            }
            if (parts.size() >= 2) {
                String ns = strip(parts.get(0).replaceAll("_+", "_"), "_.-");
                if (ns.isEmpty()) {
                    ns = "mod";
                }
                StringBuilder rest = new StringBuilder();
                for (int i = 1; i < parts.size(); i++) {
                    if (rest.length() > 0) {
                        rest.append(':');
                    }
                    rest.append(parts.get(i));
                }
                String path = strip(rest.toString().replaceAll("_+", "_"), "_.-");
                if (path.isEmpty()) {
                    path = "item";
                }
                s = ns + ":" + path;
            } else {
                s = "mod:" + (parts.isEmpty() ? "item" : parts.get(0));
            }
        } else {
            s = "mod:" + s;
        }
        if (s.startsWith("minecraft:")) {
            return "";
        }
        if (!BEDROCK_ID_RE.matcher(s).matches()) {
            return "";
        }
        return s;
    }

    public static String sanitizeSoundEvent(String event) {
        String s = String.valueOf(event == null ? "" : event).toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9_.-]+", "_");
        return strip(s, "_.-");
    }

    public static String localeName(String stem) {
        String low = stem.toLowerCase(Locale.ROOT);
        if ("en_pt".equals(low)) {
            return "en_PT";
        }
        String[] parts = low.split("_", -1);
        if (parts.length == 2 && parts[0].length() == 2 && parts[1].length() == 2) {
            return parts[0] + "_" + parts[1].toUpperCase(Locale.ROOT);
        }
        return stem;
    }

    private static String strip(String s, String chars) {
        int start = 0;
        int end = s.length();
        while (start < end && chars.indexOf(s.charAt(start)) >= 0) start++;
        while (end > start && chars.indexOf(s.charAt(end - 1)) >= 0) end--;
        return s.substring(start, end);
    }

    /** root 하위의 안전한 절대 경로만 반환합니다(방어적 경로 검증). */
    public static Path safeJoin(Path root, String rel) {
        if (rel == null || rel.isEmpty()) {
            throw new ModArchiveException("빈 출력 경로");
        }
        String[] parts = rel.split("/", -1);
        Path rootAbs = root.toAbsolutePath().normalize();
        Path dest = rootAbs;
        for (String p : parts) {
            if (p.isEmpty() || ".".equals(p)) {
                continue;
            }
            if ("..".equals(p) || p.indexOf(':') >= 0 || p.indexOf('\0') >= 0 || isWindowsReserved(p)) {
                throw new ModArchiveException("안전하지 않은 출력 경로: " + rel);
            }
            dest = dest.resolve(p);
        }
        dest = dest.normalize();
        if (!dest.startsWith(rootAbs) || dest.equals(rootAbs)) {
            throw new ModArchiveException("경로 탈출 차단: " + rel);
        }
        return dest;
    }

    /** output 폴더 바로 아래의 단일 폴더 이름인지 검사합니다. */
    public static boolean isPlainDirName(String name) {
        if (name == null || name.isEmpty() || name.length() > 120) {
            return false;
        }
        if (name.startsWith(".") || name.contains("/") || name.contains("\\") || name.contains(":")) {
            return false;
        }
        if (name.contains("..") || name.indexOf('\0') >= 0) {
            return false;
        }
        return name.matches("[A-Za-z0-9_.-]+");
    }
}
