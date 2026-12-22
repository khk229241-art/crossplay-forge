package com.geonhu.modconverter;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 모드 1개 분석/변환 결과. */
public final class ModAnalysisResult {
    public String jarFile = "";
    public String jarSha256 = "";
    public long jarSize = 0;
    public String folderName = "";
    public String modId = "";
    public String modIdSource = "메타데이터";
    public String name = "";
    public String version = "";
    public String description = "";
    public final List<String> loaders = new ArrayList<>();
    public final List<String> metaFiles = new ArrayList<>();
    public final List<String> parseWarnings = new ArrayList<>();
    public final List<String> archiveWarnings = new ArrayList<>();
    public int entrypointCount = 0;
    public String grade = "";
    public final List<String> gradeReasons = new ArrayList<>();
    public int classCount = 0;
    public final List<MetadataParser.MixinInfo> mixinFiles = new ArrayList<>();
    public int mixinClassTotal = 0;
    public final Map<String, List<String>> categories = new LinkedHashMap<>();
    public final List<Map<String, Object>> packages = new ArrayList<>();
    public final List<String> classSamples = new ArrayList<>();
    public final List<String> stringClues = new ArrayList<>();
    public long classBytesTotal = 0;
    public final ModStats stats = new ModStats();

    public boolean assetsWritten = false;
    public Path outputDir;
    public Path rpFolder;
    public Path bpFolder;
    public Path rpZip;
    public Path bpZip;
    public Path mappingPath;
    public Path normalizedPath;
    public Path reportPath;
    public int rpZipFiles = 0;
    public int bpZipFiles = 0;
    public String installedTarget = null;
}
