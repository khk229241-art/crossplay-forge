package com.geonhu.modconverter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * 모드 jar 1개를 분석하고(원하면) 자산 초안을 추출합니다.
 * Bukkit API에 의존하지 않는 순수 Java 코어라서 단독 테스트도 가능합니다.
 */
public final class ModAnalyzer {
    private ModAnalyzer() {
    }

    public static final String REPORT_FILE_NAME = "호환성_리포트.txt";

    private static final Pattern ID_CLUE_RE = Pattern.compile("^[a-z0-9_.\\-]+:[a-z0-9_./\\-]+$");
    private static final Pattern DOTTED_CLUE_RE = Pattern.compile("^[A-Za-z][A-Za-z0-9_]*(?:\\.[A-Za-z0-9_]+){1,5}$");
    private static final Pattern ASCII_RUN_RE = Pattern.compile("[\\x20-\\x7e]{6,60}");
    private static final String[] CLUE_SKIP_PREFIXES = {
            "java/", "javax/", "sun/", "ljav", "org/objectweb", "com/google", "net/minecraft",
            "org/apache", "io/netty", "com/mojang", "org/spongepowered", "org/jetbrains"
    };

    public static ModAnalysisResult analyze(Path jarPath, Path outputRoot, SecurityLimits limits)
            throws IOException {
        return analyze(jarPath, outputRoot, limits, true);
    }

    /**
     * @param writeAssets false 면 리포트만 생성합니다(analyze 명령). true 면 RP/BP/매핑/정규화 초안까지 생성합니다(convert 명령).
     */
    public static ModAnalysisResult analyze(Path jarPath, Path outputRoot, SecurityLimits limits, boolean writeAssets)
            throws IOException {
        if (limits == null) {
            limits = SecurityLimits.defaults();
        }
        limits.clamp();
        Path outRoot = outputRoot.toAbsolutePath().normalize();
        Files.createDirectories(outRoot);
        ModAnalysisResult res = new ModAnalysisResult();
        res.assetsWritten = writeAssets;
        res.jarFile = jarPath.getFileName().toString();
        String jarStem = res.jarFile;
        int dot = jarStem.lastIndexOf('.');
        if (dot > 0) {
            jarStem = jarStem.substring(0, dot);
        }
        res.jarSha256 = ZipUtil.sha256(jarPath);
        res.jarSize = Files.size(jarPath);

        JarIndex[] holder = new JarIndex[1];
        try (ZipFile zf = JarIndex.openAndIndex(jarPath, limits, holder)) {
            JarIndex idx = holder[0];
            Map<String, ZipEntry> infos = idx.infos;
            List<String> zipNames = new ArrayList<>(infos.keySet());
            List<String> classNames = new ArrayList<>();
            for (String n : zipNames) {
                if (n.toLowerCase(Locale.ROOT).endsWith(".class")) {
                    classNames.add(n);
                }
            }
            Collections.sort(classNames);

            MetadataParser.ModMetadata meta = MetadataParser.detect(zf, infos, jarStem, limits);
            List<MetadataParser.MixinInfo> mixinFiles =
                    MetadataParser.detectMixins(zf, infos, meta.fabricMixins, meta.quiltMixins, limits);

            Map<String, List<String>> cats = Categories.scanCategories(classNames, zipNames);
            if (!mixinFiles.isEmpty()) {
                List<String> samples = new ArrayList<>();
                for (MetadataParser.MixinInfo mf : mixinFiles) {
                    if (samples.size() < 5) {
                        samples.add(mf.file);
                    }
                }
                cats.put("mixins", samples);
            }
            String[] gradePair = Categories.classifyGrade(classNames.size(), cats);

            res.modId = meta.modId;
            res.modIdSource = meta.modIdSource;
            res.name = meta.name;
            res.version = meta.version;
            res.description = headText(meta.description, 200);
            res.loaders.addAll(meta.loaders);
            res.metaFiles.addAll(meta.metaFiles);
            res.parseWarnings.addAll(meta.parseWarnings);
            res.archiveWarnings.addAll(headList(idx.warnings, 60));
            res.entrypointCount = meta.entrypointCount;
            res.grade = gradePair[0];
            res.gradeReasons.addAll(splitReasons(gradePair[1]));
            res.classCount = classNames.size();
            res.mixinFiles.addAll(mixinFiles);
            res.categories.putAll(cats);
            for (MetadataParser.MixinInfo mf : mixinFiles) {
                res.mixinClassTotal += mf.mixins.size() + mf.client.size() + mf.server.size();
            }

            // 패키지 통계 / 클래스 샘플 / 문자열 단서
            computeStructure(zf, infos, classNames, res, limits);

            // 출력 폴더 이름
            String nsId = PathSafety.sanitizeIdentifier(res.modId).replace("/", "_");
            String folderName = PathSafety.sanitizeFsName(nsId);
            res.folderName = folderName;
            Path modFolder = outRoot.resolve(folderName).normalize();
            if (!modFolder.startsWith(outRoot) || modFolder.equals(outRoot)) {
                throw new ModArchiveException("안전하지 않은 출력 폴더 이름: " + folderName);
            }
            res.outputDir = modFolder;

            Path rpRoot = null;
            Path bpRoot = null;
            Path geyserDir = null;
            if (writeAssets) {
                cleanPrevious(modFolder, outRoot, folderName);
                Files.createDirectories(modFolder);
                rpRoot = modFolder.resolve("rp");
                bpRoot = modFolder.resolve("bp");
                geyserDir = modFolder.resolve("geyser_mappings");
                Files.createDirectories(rpRoot);
                Files.createDirectories(bpRoot);
                Files.createDirectories(geyserDir);
            } else {
                Files.createDirectories(modFolder);
            }

            ModStats stats = res.stats;
            stats.archiveWarnings.addAll(headList(idx.warnings, 60));
            AssetExtractor.ExtractBudget budget = new AssetExtractor.ExtractBudget(limits.maxTotalBytes);
            AssetExtractor.extractTextures(zf, infos, rpRoot, stats, budget, folderName, limits);
            AssetExtractor.extractLang(zf, infos, rpRoot, stats, limits);
            AssetExtractor.extractSounds(zf, infos, rpRoot, stats, budget, limits);
            AssetExtractor.extractBlockstates(zf, infos, stats, limits);
            res.mappingPath = AssetExtractor.extractModels(zf, infos, geyserDir, stats, limits);
            AssetExtractor.extractRecipes(zf, infos, bpRoot, stats, limits);
            res.normalizedPath = AssetExtractor.writeNormalizedAssets(writeAssets ? modFolder : null, stats, limits);

            if (writeAssets) {
                res.rpFolder = rpRoot;
                res.bpFolder = bpRoot;
                // ---- RP 매니페스트 + zip ----
                String rpManifest = Json.stringify(buildManifest("resources", res.name + " RP Draft",
                        res.name + " (" + res.modId + ") Java 자산 추출 초안 - 텍스처/언어/사운드 일부. 코드(엔티티/GUI/월드젠 등)는 미변환."));
                Files.writeString(rpRoot.resolve("manifest.json"), rpManifest, StandardCharsets.UTF_8);
                Path rpZip = modFolder.resolve(folderName + "_rp.zip");
                res.rpZipFiles = ZipPacker.zipFolder(rpRoot, rpZip);
                res.rpZip = rpZip;

                // ---- BP 매니페스트 + zip (레시피가 하나라도 변환된 경우만) ----
                if (!stats.recipesConverted.isEmpty()) {
                    String bpManifest = Json.stringify(buildManifest("data", res.name + " BP Draft",
                            res.name + " (" + res.modId + ") 레시피 초안 " + stats.recipesConverted.size()
                                    + "건. 서버 플러그인용이 아니라 월드/애드온용입니다."));
                    Files.writeString(bpRoot.resolve("manifest.json"), bpManifest, StandardCharsets.UTF_8);
                    Path bpZip = modFolder.resolve(folderName + "_bp.zip");
                    res.bpZipFiles = ZipPacker.zipFolder(bpRoot, bpZip);
                    res.bpZip = bpZip;
                } else {
                    // 변환 가능한 레시피가 없으면 빈 bp 폴더 제거(산출물 혼동 방지)
                    try {
                        Files.writeString(bpRoot.resolve("README.txt"),
                                "변환 가능한 표준 레시피가 없어 Behavior Pack 초안(_bp.zip)을 만들지 않았습니다.\n",
                                StandardCharsets.UTF_8);
                    } catch (IOException ignored) {
                    }
                }
            }
        }

        // ---- 리포트 작성 ----
        List<String> lines = new ArrayList<>();
        lines.addAll(Report.header(Report.nowStr(), writeAssets));
        lines.addAll(Report.modLines(res, 1, writeAssets));
        lines.addAll(Report.footer(writeAssets));
        Path reportPath = res.outputDir.resolve(REPORT_FILE_NAME);
        Files.writeString(reportPath, String.join("\r\n", lines) + "\r\n", StandardCharsets.UTF_8);
        res.reportPath = reportPath;
        return res;
    }

    private static List<String> splitReasons(String joined) {
        // classifyGrade 는 " / " 로 이유를 합칩니다. 문장 안의 '/' 와 구분하기 위해 알려진 접두로 나눕니다.
        List<String> out = new ArrayList<>();
        String[] parts = joined.split(" / ");
        StringBuilder cur = new StringBuilder();
        for (String p : parts) {
            if (p.startsWith("클래스 파일 ") || p.startsWith("핵심 코드 카테고리 감지") || p.startsWith("*.class")
                    || p.startsWith("코드(로직)") || p.startsWith("자산은 추출")) {
                if (cur.length() > 0) {
                    out.add(cur.toString());
                }
                cur = new StringBuilder(p);
            } else {
                if (cur.length() > 0) {
                    cur.append(" / ");
                }
                cur.append(p);
            }
        }
        if (cur.length() > 0) {
            out.add(cur.toString());
        }
        return out;
    }

    private static String headText(String s, int max) {
        if (s == null) {
            return "";
        }
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static List<String> headList(List<String> list, int max) {
        return list.size() <= max ? new ArrayList<>(list) : new ArrayList<>(list.subList(0, max));
    }

    /** 이전 변환 산출물(rp/bp/geyser_mappings/zip/정규화 요약)만 정리합니다. */
    private static void cleanPrevious(Path modFolder, Path outRoot, String folderName) throws IOException {
        if (!modFolder.startsWith(outRoot) || modFolder.equals(outRoot)) {
            return;
        }
        for (String sub : new String[]{"rp", "bp", "geyser_mappings"}) {
            deleteRecursively(modFolder.resolve(sub));
        }
        for (String f : new String[]{folderName + "_rp.zip", folderName + "_bp.zip", "normalized_assets.json"}) {
            Files.deleteIfExists(modFolder.resolve(f));
        }
    }

    private static void deleteRecursively(Path dir) throws IOException {
        if (!Files.exists(dir, java.nio.file.LinkOption.NOFOLLOW_LINKS)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            List<Path> all = new ArrayList<>();
            walk.forEach(all::add);
            Collections.sort(all, Comparator.reverseOrder());
            for (Path p : all) {
                Files.deleteIfExists(p);
            }
        }
    }

    public static Map<String, Object> buildManifest(String kind, String name, String description) {
        Map<String, Object> manifest = new LinkedHashMap<>();
        manifest.put("format_version", 2);
        Map<String, Object> header = new LinkedHashMap<>();
        header.put("name", name);
        header.put("description", description);
        header.put("uuid", UUID.randomUUID().toString());
        header.put("version", List.of(1, 0, 0));
        header.put("min_engine_version", List.of(1, 20, 0));
        manifest.put("header", header);
        Map<String, Object> module = new LinkedHashMap<>();
        module.put("type", kind);
        module.put("uuid", UUID.randomUUID().toString());
        module.put("version", List.of(1, 0, 0));
        List<Object> modules = new ArrayList<>();
        modules.add(module);
        manifest.put("modules", modules);
        return manifest;
    }

    private static void computeStructure(ZipFile zf, Map<String, ZipEntry> infos, List<String> classNames,
                                         ModAnalysisResult res, SecurityLimits lim) {
        Map<String, long[]> pk = new LinkedHashMap<>();
        long totalBytes = 0;
        for (String c : classNames) {
            int slash = c.lastIndexOf('/');
            String pkg = slash >= 0 ? c.substring(0, slash).replace('/', '.') : "(default)";
            long[] ent = pk.computeIfAbsent(pkg, k -> new long[2]);
            ent[0] += 1;
            ZipEntry e = infos.get(c);
            if (e != null && e.getSize() > 0) {
                ent[1] += e.getSize();
                totalBytes += e.getSize();
            }
        }
        List<Map.Entry<String, long[]>> entries = new ArrayList<>(pk.entrySet());
        entries.sort((a, b) -> {
            int cmp = Long.compare(b.getValue()[1], a.getValue()[1]);
            return cmp != 0 ? cmp : a.getKey().compareTo(b.getKey());
        });
        for (int i = 0; i < entries.size() && i < 25; i++) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("package", entries.get(i).getKey());
            m.put("classes", entries.get(i).getValue()[0]);
            m.put("bytes", entries.get(i).getValue()[1]);
            res.packages.add(m);
        }
        res.classBytesTotal = totalBytes;
        for (int i = 0; i < classNames.size() && i < 120; i++) {
            res.classSamples.add(classNames.get(i));
        }
        res.stringClues.addAll(extractClassClues(zf, infos, classNames, lim));
    }

    private static List<String> extractClassClues(ZipFile zf, Map<String, ZipEntry> infos,
                                                  List<String> classNames, SecurityLimits lim) {
        List<String> clues = new ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        int total = 0;
        int checked = 0;
        for (String name : classNames) {
            if (checked++ >= 80) {
                break;
            }
            ZipEntry info = infos.get(name);
            if (info == null || info.getSize() > lim.maxClassFileBytes) {
                continue;
            }
            byte[] raw = ZipUtil.readBytes(zf, info, lim.maxClassFileBytes);
            if (raw == null || raw.length == 0) {
                continue;
            }
            String ascii = new String(raw, StandardCharsets.ISO_8859_1);
            Matcher m = ASCII_RUN_RE.matcher(ascii);
            while (m.find()) {
                String s = m.group().trim();
                if (s.isEmpty() || seen.contains(s)) {
                    continue;
                }
                String low = s.toLowerCase(Locale.ROOT);
                boolean skip = false;
                for (String pre : CLUE_SKIP_PREFIXES) {
                    if (low.startsWith(pre)) {
                        skip = true;
                        break;
                    }
                }
                if (skip || s.endsWith(".class")) {
                    continue;
                }
                if (!ID_CLUE_RE.matcher(s).matches() && !DOTTED_CLUE_RE.matcher(s).matches()) {
                    continue;
                }
                seen.add(s);
                clues.add(s);
                total += s.length() + 3;
                if (clues.size() >= 60 || total >= 2200) {
                    return clues;
                }
            }
        }
        return clues;
    }

    /** 파일명 인자가 inputDir 내부의 실제 .jar 파일인지 canonical 경로로 검증합니다. */
    public static Path resolveInputJar(Path inputDir, String fileName) throws IOException {
        if (fileName == null || fileName.isEmpty()) {
            throw new IllegalArgumentException("파일명이 비어 있습니다.");
        }
        if (fileName.contains("/") || fileName.contains("\\") || fileName.contains("..")
                || fileName.indexOf('\0') >= 0 || fileName.contains(":")) {
            throw new IllegalArgumentException("파일명에 경로 문자를 넣을 수 없습니다. input 폴더 안의 파일명만 입력하세요.");
        }
        if (!fileName.toLowerCase(Locale.ROOT).endsWith(".jar")) {
            throw new IllegalArgumentException(".jar 파일만 분석할 수 있습니다.");
        }
        Path inRoot = inputDir.toAbsolutePath().normalize();
        Files.createDirectories(inRoot);
        Path inReal = inRoot.toRealPath();
        Path candidate = inRoot.resolve(fileName).normalize();
        if (!candidate.startsWith(inRoot)) {
            throw new IllegalArgumentException("input 폴더 밖의 경로는 사용할 수 없습니다.");
        }
        if (!Files.exists(candidate, java.nio.file.LinkOption.NOFOLLOW_LINKS) || !Files.isRegularFile(candidate)) {
            throw new IllegalArgumentException("input 폴더에 해당 파일이 없습니다: " + fileName);
        }
        Path real = candidate.toRealPath();
        if (!real.startsWith(inReal)) {
            throw new IllegalArgumentException("input 폴더 밖을 가리키는 파일(심볼릭 링크 등)은 사용할 수 없습니다.");
        }
        return real;
    }
}
