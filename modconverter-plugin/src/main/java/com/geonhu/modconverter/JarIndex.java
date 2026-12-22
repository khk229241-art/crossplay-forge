package com.geonhu.modconverter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * jar 내부 항목 색인 + zip-bomb/경로 탈출 방어.
 * mod_converter v12.3 의 _index_jar 와 같은 규칙을 적용합니다.
 */
public final class JarIndex {
    public final Map<String, ZipEntry> infos = new LinkedHashMap<>();
    public final List<String> warnings = new ArrayList<>();

    private JarIndex() {
    }

    public static JarIndex index(ZipFile zf, SecurityLimits lim) {
        JarIndex idx = new JarIndex();
        Map<String, String> lowerMap = new HashMap<>();
        int total;
        List<ZipEntry> raw = new ArrayList<>();
        try {
            Enumeration<? extends ZipEntry> en = zf.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                raw.add(e);
                if (raw.size() > lim.maxEntries) {
                    throw new ModArchiveException(
                            "ZIP 안 항목 수가 안전 상한(" + String.format("%,d", lim.maxEntries)
                                    + "개)을 넘어 분석을 중단했습니다(zip-bomb 의심): "
                                    + String.format("%,d", raw.size()) + "개 이상");
                }
            }
        } catch (ModArchiveException e) {
            throw e;
        } catch (RuntimeException e) {
            throw new ModArchiveException("ZIP 목록을 읽지 못했습니다: " + e.getClass().getSimpleName() + ": " + e.getMessage(), e);
        }
        total = raw.size();
        for (ZipEntry e : raw) {
            String orig = e.getName();
            if (orig == null) {
                continue;
            }
            String name = orig.replace('\\', '/');
            if (name.endsWith("/")) {
                continue; // 디렉터리 항목
            }
            String reason = PathSafety.unsafeEntryPathReason(name);
            if (reason != null) {
                if (PathSafety.isFatalEntryReason(reason)) {
                    throw new ModArchiveException("안전하지 않은 경로 감지(" + reason + "): " + quote(orig));
                }
                ZipUtil.addWarning(idx.warnings, lim, "안전상 제외된 항목(" + reason + "): " + cut(orig, 120));
                continue;
            }
            long size = e.getSize();
            long comp = e.getCompressedSize();
            if (size > lim.maxSingleBytes) {
                throw new ModArchiveException(
                        "항목 하나가 너무 큽니다(해제 " + String.format("%,d", size) + " bytes > 상한 "
                                + (lim.maxSingleBytes / (1024 * 1024)) + "MB): " + cut(orig, 120)
                                + " — zip-bomb 의심으로 분석을 중단했습니다.");
            }
            if (comp == 0 && size > 0 && e.getMethod() != ZipEntry.STORED) {
                throw new ModArchiveException("손상된 항목(압축 크기 0, 해제 크기 " + size + "): " + cut(orig, 120));
            }
            if (comp > 0 && size >= lim.ratioMinBytes && ((double) size / (double) comp) > lim.maxCompressionRatio) {
                double ratio = (double) size / (double) comp;
                throw new ModArchiveException(
                        "압축률이 비정상적으로 높은 항목이 있어 분석을 중단했습니다(zip-bomb 의심): " + cut(orig, 120)
                                + " (압축 " + String.format("%,d", comp) + " bytes → 해제 " + String.format("%,d", size)
                                + " bytes, " + String.format("%.0f", ratio) + "배)");
            }
            if (idx.infos.containsKey(name)) {
                ZipUtil.addWarning(idx.warnings, lim, "중복 엔트리 건너뜀(먼저 나온 항목 유지): " + cut(orig, 120));
                continue;
            }
            String low = name.toLowerCase(Locale.ROOT);
            if (lowerMap.containsKey(low) && !lowerMap.get(low).equals(name)) {
                ZipUtil.addWarning(idx.warnings, lim, "대소문자만 다른 경로 충돌 건너뜀: " + cut(orig, 100)
                        + " (이미 있음: " + cut(lowerMap.get(low), 100) + ")");
                continue;
            }
            if (!lowerMap.containsKey(low)) {
                lowerMap.put(low, name);
            }
            idx.infos.put(name, e);
        }
        if (idx.infos.isEmpty()) {
            throw new ModArchiveException("비어 있는 JAR/ZIP 파일이거나 파일 항목이 하나도 없습니다.");
        }
        return idx;
    }

    public static int entryCountHint(ZipFile zf) {
        try {
            return zf.size();
        } catch (RuntimeException ex) {
            return 0;
        }
    }

    private static String cut(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }

    private static String quote(String s) {
        return "'" + s.replace("\0", "\\0") + "'";
    }

    /** ZipFile을 열고 index까지 수행합니다. IO 오류는 ModArchiveException으로 변환. */
    public static ZipFile openAndIndex(java.nio.file.Path jarPath, SecurityLimits lim, JarIndex[] outHolder) {
        ZipFile zf;
        try {
            zf = new ZipFile(jarPath.toFile(), java.nio.charset.StandardCharsets.UTF_8);
        } catch (IOException | RuntimeException e) {
            throw new ModArchiveException("JAR 파일을 열지 못했습니다(손상되었거나 ZIP 형식이 아님): "
                    + e.getClass().getSimpleName() + ": " + e.getMessage(), e);
        }
        try {
            JarIndex idx = index(zf, lim);
            if (outHolder != null && outHolder.length > 0) {
                outHolder[0] = idx;
            }
            return zf;
        } catch (RuntimeException e) {
            try {
                zf.close();
            } catch (IOException ignored) {
            }
            throw e;
        }
    }
}
