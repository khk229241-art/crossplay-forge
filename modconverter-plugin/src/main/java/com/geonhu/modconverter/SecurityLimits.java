package com.geonhu.modconverter;

/**
 * zip-bomb / 경로 탈출 / 파서 폭주 방어 상한.
 * config.yml 값으로 조정할 수 있습니다(기본값은 mod_converter v12.3 과 동일).
 */
public final class SecurityLimits {
    public int maxEntries = 15_000;
    public long maxSingleBytes = 64L * 1024 * 1024;
    public long maxTotalBytes = 256L * 1024 * 1024;
    public double maxCompressionRatio = 100.0;

    // 파서/자산 공통 고정 상한
    public long maxTextBytes = 4L * 1024 * 1024;
    public int maxJsonDepth = 100;
    public int maxTomlLines = 50_000;
    public long ratioMinBytes = 1024L * 1024;
    public int maxModelFiles = 5_000;
    public int maxLangEntriesPerLocale = 50_000;
    public int maxAssetList = 200;
    public int maxClassFileBytes = 64 * 1024;
    public int maxWarningBucket = 60;

    public static SecurityLimits defaults() {
        return new SecurityLimits();
    }

    public void clamp() {
        if (maxEntries <= 0) maxEntries = 15_000;
        if (maxSingleBytes <= 0) maxSingleBytes = 64L * 1024 * 1024;
        if (maxTotalBytes <= 0) maxTotalBytes = 256L * 1024 * 1024;
        if (maxCompressionRatio < 2.0) maxCompressionRatio = 100.0;
    }
}
