package com.geonhu.modconverter;

import org.bukkit.Bukkit;
import org.bukkit.ChatColor;
import org.bukkit.command.CommandSender;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.Stream;

/** 비동기 분석/변환 작업 관리, 상태 추적, Geyser packs 복사. */
public final class ConversionService {
    public static final String PREFIX = "&8[&bModConverter&8] &r";

    private final ModConverterPlugin plugin;
    private final Path dataDir;
    private final Path inputDir;
    private final Path outputDir;
    private final AtomicBoolean busy = new AtomicBoolean(false);

    private volatile String currentTask = null;
    private volatile long startedAt = 0L;
    private volatile String lastMode = null;
    private volatile String lastSummary = null;
    private volatile long lastFinishedAt = 0L;
    private volatile ModAnalysisResult lastResult = null;

    public ConversionService(ModConverterPlugin plugin) {
        this.plugin = plugin;
        this.dataDir = plugin.getDataFolder().toPath().toAbsolutePath().normalize();
        this.inputDir = dataDir.resolve("input");
        this.outputDir = dataDir.resolve("output");
    }

    public void ensureDirs() {
        try {
            Files.createDirectories(inputDir);
            Files.createDirectories(outputDir);
        } catch (IOException ex) {
            plugin.getLogger().warning("작업 폴더 생성 실패: " + ex.getMessage());
        }
    }

    public Path inputDir() {
        return inputDir;
    }

    public Path outputDir() {
        return outputDir;
    }

    public boolean isBusy() {
        return busy.get();
    }

    public String currentTask() {
        return currentTask;
    }

    public long startedAt() {
        return startedAt;
    }

    public String lastSummary() {
        return lastSummary;
    }

    public long lastFinishedAt() {
        return lastFinishedAt;
    }

    public ModAnalysisResult lastResult() {
        return lastResult;
    }

    public SecurityLimits limits() {
        SecurityLimits lim = SecurityLimits.defaults();
        lim.maxEntries = plugin.getConfig().getInt("max-entries", lim.maxEntries);
        lim.maxSingleBytes = plugin.getConfig().getLong("max-single-bytes", lim.maxSingleBytes);
        lim.maxTotalBytes = plugin.getConfig().getLong("max-total-bytes", lim.maxTotalBytes);
        lim.maxCompressionRatio = plugin.getConfig().getDouble("max-compression-ratio", lim.maxCompressionRatio);
        lim.clamp();
        return lim;
    }

    // ------------------------------------------------------------------ messages

    public void send(CommandSender sender, String message) {
        String colored = ChatColor.translateAlternateColorCodes('&', message);
        Runnable r = () -> {
            try {
                sender.sendMessage(colored);
            } catch (RuntimeException ignored) {
            }
        };
        if (Bukkit.isPrimaryThread()) {
            r.run();
        } else {
            try {
                Bukkit.getScheduler().runTask(plugin, r);
            } catch (RuntimeException ex) {
                r.run();
            }
        }
    }

    public static String prefix(String msg) {
        return PREFIX + msg;
    }

    // ------------------------------------------------------------------ submit

    public void submitAnalyze(CommandSender sender, String fileName) {
        submit(sender, fileName, false);
    }

    public void submitConvert(CommandSender sender, String fileName) {
        submit(sender, fileName, true);
    }

    private void submit(CommandSender sender, String fileName, boolean convert) {
        if (!busy.compareAndSet(false, true)) {
            send(sender, PREFIX + "&c이미 작업이 진행 중입니다: &f" + currentTask
                    + "&c. &7(/modconvert status 로 확인)");
            return;
        }
        final Path jar;
        try {
            jar = ModAnalyzer.resolveInputJar(inputDir, fileName);
        } catch (Exception ex) {
            busy.set(false);
            send(sender, PREFIX + "&c" + ex.getMessage());
            return;
        }
        final String modeLabel = convert ? "convert" : "analyze";
        currentTask = modeLabel + " " + fileName;
        lastMode = modeLabel;
        startedAt = System.currentTimeMillis();
        final SecurityLimits limits = limits();
        send(sender, PREFIX + "&e" + fileName + (convert ? " 변환(분석+자산 추출)" : " 분석")
                + "을 시작했습니다... &7(비동기 작업 - 서버 틱/TPS 영향 없음)");

        Bukkit.getScheduler().runTaskAsynchronously(plugin, () -> {
            try {
                ModAnalysisResult res = ModAnalyzer.analyze(jar, outputDir, limits, convert);
                lastResult = res;
                if (convert && plugin.getConfig().getBoolean("auto-copy-to-geyser", false) && res.rpZip != null) {
                    try {
                        Path packs = geyserPacksDir();
                        String msg = copyRpZipToGeyser(res.rpZip, packs);
                        res.installedTarget = packs.resolve(res.rpZip.getFileName().toString()).toString();
                        send(sender, PREFIX + "&a자동 복사(auto-copy-to-geyser): &f" + msg);
                    } catch (IOException | RuntimeException ex) {
                        send(sender, PREFIX + "&c자동 복사 실패: &f" + ex.getMessage());
                        plugin.getLogger().warning("자동 복사 실패: " + ex);
                    }
                }
                String summary = summaryText(res, convert);
                lastSummary = ChatColor.stripColor(ChatColor.translateAlternateColorCodes('&', summary));
                lastFinishedAt = System.currentTimeMillis();
                for (String line : summary.split("\n")) {
                    send(sender, line);
                }
                plugin.getLogger().info(modeLabel + " 완료: " + res.jarFile + " → " + res.outputDir);
            } catch (ModArchiveException ex) {
                lastSummary = "차단됨: " + ex.getMessage();
                lastFinishedAt = System.currentTimeMillis();
                send(sender, PREFIX + "&c" + ex.getMessage());
                plugin.getLogger().warning(modeLabel + " 차단: " + resSafe(fileName) + " - " + ex.getMessage());
            } catch (Throwable t) {
                lastSummary = "오류: " + t.getClass().getSimpleName() + ": " + t.getMessage();
                lastFinishedAt = System.currentTimeMillis();
                send(sender, PREFIX + "&c작업 중 오류가 발생했습니다: &f" + t.getClass().getSimpleName()
                        + ": " + (t.getMessage() == null ? "(메시지 없음)" : t.getMessage()));
                plugin.getLogger().log(java.util.logging.Level.WARNING, modeLabel + " 처리 중 오류", t);
            } finally {
                currentTask = null;
                busy.set(false);
            }
        });
    }

    private static String resSafe(String s) {
        return s;
    }

    // ------------------------------------------------------------------ ai-rebuild

    private static String env(String name) {
        String v = System.getenv(name);
        return v == null ? "" : v.trim();
    }

    private static String envOrDefault(String name, String dflt) {
        String v = env(name);
        return v.isEmpty() ? dflt : v;
    }

    /** config.yml(비밀 아닌 설정) + 환경 변수(API 키/선택적 베이스 URL)에서 AI 옵션을 구성합니다. */
    public AiOptions aiOptions(String providerArg, String modelArg) {
        AiOptions o = new AiOptions();
        String cfgProvider = plugin.getConfig().getString("ai.provider", "auto");
        o.provider = (providerArg == null || providerArg.trim().isEmpty()) ? cfgProvider : providerArg.trim();
        // 모델 인자로 '-' (또는 'auto') 를 주면 자동 감지/기본 모델을 사용합니다(명령어에서 예산·모드를 지정하려면 자리표시자가 필요).
        String mArg = modelArg == null ? "" : modelArg.trim();
        o.model = ("-".equals(mArg) || "auto".equalsIgnoreCase(mArg)) ? "" : mArg;
        o.geminiBase = envOrDefault("GEMINI_API_BASE", plugin.getConfig().getString("ai.gemini-url", o.geminiBase));
        o.deepseekBase = envOrDefault("DEEPSEEK_API_BASE", plugin.getConfig().getString("ai.deepseek-url", o.deepseekBase));
        o.openaiBase = envOrDefault("OPENAI_API_BASE", plugin.getConfig().getString("ai.openai-url", o.openaiBase));
        o.claudeBase = envOrDefault("ANTHROPIC_BASE_URL", plugin.getConfig().getString("ai.claude-url", o.claudeBase));
        o.ollamaBase = envOrDefault("OLLAMA_BASE_URL", plugin.getConfig().getString("ai.ollama-url", o.ollamaBase));
        o.lmstudioBase = envOrDefault("LMSTUDIO_BASE_URL", plugin.getConfig().getString("ai.lmstudio-url", o.lmstudioBase));
        // API 키는 환경 변수에서만 읽습니다(config.yml 값은 읽지 않음)
        o.geminiKey = env("GEMINI_API_KEY");
        o.deepseekKey = env("DEEPSEEK_API_KEY");
        o.openaiKey = env("OPENAI_API_KEY");
        o.claudeKey = env("ANTHROPIC_API_KEY");
        o.geminiModelDefault = plugin.getConfig().getString("ai.gemini-model", o.geminiModelDefault);
        o.deepseekModelDefault = plugin.getConfig().getString("ai.deepseek-model", o.deepseekModelDefault);
        o.openaiModelDefault = plugin.getConfig().getString("ai.openai-model", o.openaiModelDefault);
        o.claudeModelDefault = plugin.getConfig().getString("ai.claude-model", o.claudeModelDefault);
        o.ollamaModelDefault = plugin.getConfig().getString("ai.ollama-model", o.ollamaModelDefault);
        o.lmstudioModelDefault = plugin.getConfig().getString("ai.lmstudio-model", o.lmstudioModelDefault);
        // 5단계 파이프라인(기본 켜짐) + 예산 모드 + 복합 라우팅(환경변수 우선, 없으면 config)
        o.pipeline = plugin.getConfig().getBoolean("ai.pipeline", true);
        o.budget = plugin.getConfig().getString("ai.budget", o.budget);
        o.lightProvider = envOrDefault("AI_LIGHT_PROVIDER", plugin.getConfig().getString("ai.light-provider", ""));
        o.lightModel = envOrDefault("AI_LIGHT_MODEL", plugin.getConfig().getString("ai.light-model", ""));
        o.strongProvider = envOrDefault("AI_STRONG_PROVIDER", plugin.getConfig().getString("ai.strong-provider", ""));
        o.strongModel = envOrDefault("AI_STRONG_MODEL", plugin.getConfig().getString("ai.strong-model", ""));
        String cfgMode = AiOptions.normalizeOutputMode(plugin.getConfig().getString("ai.output-mode", "full"));
        o.outputMode = cfgMode == null ? "full" : cfgMode;
        o.connectTimeoutSec = plugin.getConfig().getInt("ai.connect-timeout-seconds", o.connectTimeoutSec);
        o.requestTimeoutSec = plugin.getConfig().getInt("ai.request-timeout-seconds", o.requestTimeoutSec);
        o.detectTimeoutSec = plugin.getConfig().getInt("ai.detect-timeout-seconds", o.detectTimeoutSec);
        o.maxResponseBytes = plugin.getConfig().getLong("ai.max-response-bytes", o.maxResponseBytes);
        o.maxFiles = plugin.getConfig().getInt("ai.max-files", o.maxFiles);
        o.maxFileChars = plugin.getConfig().getInt("ai.max-file-chars", o.maxFileChars);
        o.maxTotalChars = plugin.getConfig().getInt("ai.max-total-chars", o.maxTotalChars);
        o.maxPathDepth = plugin.getConfig().getInt("ai.max-path-depth", o.maxPathDepth);
        return o;
    }

    public void submitAiRebuild(CommandSender sender, String fileName, String providerArg, String modelArg) {
        submitAiRebuild(sender, fileName, providerArg, modelArg, null, null);
    }

    public void submitAiRebuild(CommandSender sender, String fileName, String providerArg, String modelArg, String budgetArg) {
        submitAiRebuild(sender, fileName, providerArg, modelArg, budgetArg, null);
    }

    public void submitAiRebuild(CommandSender sender, String fileName, String providerArg, String modelArg, String budgetArg, String modeArg) {
        if (!busy.compareAndSet(false, true)) {
            send(sender, PREFIX + "&c이미 작업이 진행 중입니다: &f" + currentTask
                    + "&c. &7(/modconvert status 로 확인)");
            return;
        }
        final Path jar;
        try {
            jar = ModAnalyzer.resolveInputJar(inputDir, fileName);
        } catch (Exception ex) {
            busy.set(false);
            send(sender, PREFIX + "&c" + ex.getMessage());
            return;
        }
        final AiOptions opts = aiOptions(providerArg, modelArg);
        if (budgetArg != null && !budgetArg.trim().isEmpty()) {
            String b = budgetArg.trim().toLowerCase(Locale.ROOT);
            if (AiOptions.isBudgetMode(b)) {
                opts.budget = b;
            } else {
                send(sender, PREFIX + "&c알 수 없는 예산 모드: &f" + budgetArg
                        + " &7(지원: auto, low, medium, high, adaptive, unlimited) — auto 로 진행합니다.");
                opts.budget = "auto";
            }
        }
        if (modeArg != null && !modeArg.trim().isEmpty()) {
            String mn = AiOptions.normalizeOutputMode(modeArg);
            if (mn != null) {
                opts.outputMode = mn;
            } else {
                send(sender, PREFIX + "&c알 수 없는 출력 모드: &f" + modeArg
                        + " &7(지원: full, rp-mapping, bedrock-addon, paper-plugin, geyser-extension) — " + opts.outputMode + " 로 진행합니다.");
            }
        }
        currentTask = "ai-rebuild " + fileName;
        lastMode = "ai-rebuild";
        startedAt = System.currentTimeMillis();
        final SecurityLimits limits = limits();
        send(sender, PREFIX + "&e" + fileName + " AI 재구현 &e초안&e 생성을 시작했습니다... &7(비동기 - 서버 틱 영향 없음 / 5단계 파이프라인, 예산 모드: " + opts.budget + ", 출력 모드: " + opts.outputMode + ")");
        send(sender, PREFIX + "&7주의: 결과는 &f검토·빌드 후 사용하는 초안 코드&7이며, 복잡한 모드의 완전 자동 변환을 보장하지 않습니다. " + AiRebuildService.LICENSE_NOTICE);
        Bukkit.getScheduler().runTaskAsynchronously(plugin, () -> {
            try {
                AiRebuildResult res = AiRebuildService.rebuild(jar, outputDir, limits, opts);
                lastFinishedAt = System.currentTimeMillis();
                if ("ok".equals(res.status) || "partial".equals(res.status)) {
                    String summary = aiSummaryText(res);
                    lastSummary = ChatColor.stripColor(ChatColor.translateAlternateColorCodes('&', summary));
                    for (String line : summary.split("\n")) {
                        send(sender, line);
                    }
                    plugin.getLogger().info("ai-rebuild 완료: " + res.analysis.jarFile + " (" + res.providerModelLabel()
                            + ") → " + res.draftDir + " / 파일 " + res.filesWritten.size() + "개");
                } else {
                    String err = AiRebuildService.redact(res.error, opts);
                    lastSummary = "ai-rebuild 실패: " + err;
                    send(sender, PREFIX + "&cAI 재구현 초안 생성 실패: &f" + err);
                    if (res.draftDir != null) {
                        send(sender, PREFIX + "&7초안 폴더/오류 안내: &f" + relToData(res.draftDir) + "/" + AiRebuildService.PLAN_FILE_NAME);
                    }
                    plugin.getLogger().warning("ai-rebuild 실패: " + res.analysis.jarFile + " - " + err);
                }
            } catch (Throwable t) {
                String msg = AiRebuildService.redact(
                        t.getClass().getSimpleName() + (t.getMessage() == null ? "" : ": " + t.getMessage()), opts);
                lastSummary = "ai-rebuild 오류: " + msg;
                lastFinishedAt = System.currentTimeMillis();
                send(sender, PREFIX + "&cAI 재구현 중 오류가 발생했습니다: &f" + msg);
                plugin.getLogger().log(java.util.logging.Level.WARNING, "ai-rebuild 처리 중 오류", t);
            } finally {
                currentTask = null;
                busy.set(false);
            }
        });
    }

    private String aiSummaryText(AiRebuildResult res) {
        StringBuilder sb = new StringBuilder();
        sb.append(PREFIX).append("&aAI 재구현 초안 생성을 마쳤습니다: &f").append(res.analysis.jarFile)
                .append(" &7(상태: " + res.status + ")").append("\n");
        sb.append(PREFIX).append("· provider/model: &f").append(res.providerModelLabel())
                .append(" &7(").append(res.modelSource).append(")\n");
        String sum = res.summary == null ? "" : res.summary.replace("\n", " ");
        if (sum.length() > 180) {
            sum = sum.substring(0, 180) + "...";
        }
        sb.append(PREFIX).append("· 요약: &f").append(sum.isEmpty() ? "(요약 없음)" : sum).append("\n");
        sb.append(PREFIX).append("· 생성 파일 &a").append(res.filesWritten.size()).append("개 &7/ 건너뜀 ").append(res.filesSkipped.size()).append("개\n");
        int shown = 0;
        for (String f : res.filesWritten) {
            if (shown++ >= 8) {
                sb.append(PREFIX).append("  &7... 외 ").append(res.filesWritten.size() - 8).append("개\n");
                break;
            }
            sb.append(PREFIX).append("  &7- &f").append(f).append("\n");
        }
        if (res.pipeline) {
            sb.append(PREFIX).append("· 5단계 파이프라인: Gate0=").append(res.gate0Status)
                    .append(" / 통합검증=").append(res.integratedStatus)
                    .append(" / 예산=").append(res.budgetEffective).append("\n");
            Object om = res.pipelineSummary.get("output_mode");
            if (om instanceof java.util.Map) {
                sb.append(PREFIX).append("· 출력 모드: &f").append(((java.util.Map<?, ?>) om).get("label"))
                        .append(" &7(").append(((java.util.Map<?, ?>) om).get("id")).append(")\n");
            }
            if (res.parityScore >= 0) {
                sb.append(PREFIX).append("· parity_score: &f").append(res.parityScore).append("% → 판정 &e").append(res.verdict).append("\n");
            }
            if (res.guidance != null && !res.guidance.isEmpty()) {
                sb.append(PREFIX).append("· 안내: &f").append(res.guidance).append("\n");
            }
            if (!res.choices.isEmpty()) {
                sb.append(PREFIX).append("&c선택 안내: [").append(String.join(" / ", res.choices)).append("]").append("\n");
                sb.append(PREFIX).append("&7  · 다시 시도: 예산(high/unlimited)·강한 모델(--ai-strong-*)로 재실행 / 수동 전환: 파이프라인_검증리포트.txt 확인 / 포기: 기존 자산만 사용").append("\n");
            }
            sb.append(PREFIX).append("· 상세 리포트: &f").append(relToData(res.pipelineReportPath)).append(" / 파이프라인_검증리포트.txt\n");
        }
        sb.append(PREFIX).append("· 초안 폴더: &f").append(relToData(res.draftDir)).append("/\n");
        sb.append(PREFIX).append("  &7계획: ").append(AiRebuildService.PLAN_FILE_NAME).append(" / 안내: ").append(AiRebuildService.README_FILE_NAME).append("\n");
        sb.append(PREFIX).append("&7· 이 초안은 &f검토·빌드·테스트 후 사용&7해야 합니다. ").append(AiRebuildService.LICENSE_NOTICE);
        return sb.toString().trim();
    }

    private String summaryText(ModAnalysisResult res, boolean convert) {
        ModStats st = res.stats;
        StringBuilder sb = new StringBuilder();
        sb.append(PREFIX).append("&a").append(convert ? "변환 완료: " : "분석 완료: ").append("&f")
                .append(res.jarFile).append(" &7(").append(String.join(", ", res.loaders)).append(")\n");
        sb.append(PREFIX).append("· 모드: &f").append(res.name).append(" &7(").append(res.modId)
                .append(", ").append(res.version.isEmpty() ? "버전 미상" : res.version).append(")\n");
        sb.append(PREFIX).append("· 등급: &e").append(res.grade).append("\n");
        sb.append(PREFIX).append("· 자산: &f텍스처 ").append(st.textures).append(" / 언어 ").append(st.langEntries)
                .append("항목 / 사운드 ").append(st.soundFiles).append(" / 레시피 변환 ").append(st.recipesConverted.size())
                .append("건(건너뜀 ").append(st.recipesSkipped.size()).append(") / Geyser 매핑 ").append(st.mappingEntries).append("건\n");
        sb.append(PREFIX).append("· 코드: &f*.class ").append(res.classCount).append("개, Mixin 설정 ")
                .append(res.mixinFiles.size()).append("개(클래스 ").append(res.mixinClassTotal)
                .append("개) → &7자동 변환 불가, 리포트 참고\n");
        sb.append(PREFIX).append("· 출력: &f").append(relToData(res.outputDir)).append("/\n");
        if (convert) {
            sb.append(PREFIX).append("  - ").append(res.rpZip != null ? res.rpZip.getFileName() : "RP 없음")
                    .append(" / ").append(res.bpZip != null ? res.bpZip.getFileName() : "BP 없음(레시피 없음)")
                    .append(" / ").append(ModAnalyzer.REPORT_FILE_NAME).append("\n");
            if (res.rpZip != null) {
                sb.append(PREFIX).append("· Geyser 설치: &b/modconvert install ").append(res.folderName).append("\n");
            }
        } else {
            sb.append(PREFIX).append("  - ").append(ModAnalyzer.REPORT_FILE_NAME)
                    .append(" &7(자산 추출은 /modconvert convert ").append(res.jarFile).append(")\n");
        }
        return sb.toString().trim();
    }

    public String relToData(Path p) {
        try {
            return "plugins/ModConverter/" + dataDir.relativize(p.toAbsolutePath().normalize()).toString().replace('\\', '/');
        } catch (RuntimeException ex) {
            return p.toString();
        }
    }

    // ------------------------------------------------------------------ install

    public Path geyserPacksDir() {
        Path pluginsDir = plugin.getDataFolder().getParentFile().toPath().toAbsolutePath().normalize();
        return pluginsDir.resolve("Geyser-Spigot").resolve("packs");
    }

    /** 기존 파일이 있으면 덮어쓰기 전에 .bak 으로 1회 백업합니다. */
    public static String copyRpZipToGeyser(Path rpZip, Path packsDir) throws IOException {
        Files.createDirectories(packsDir);
        Path packsAbs = packsDir.toAbsolutePath().normalize();
        Path src = rpZip.toAbsolutePath().normalize();
        if (!Files.isRegularFile(src)) {
            throw new IOException("RP zip 파일을 찾을 수 없습니다: " + src.getFileName());
        }
        String name = src.getFileName().toString();
        if (name.contains("/") || name.contains("\\") || name.contains("..")) {
            throw new IOException("안전하지 않은 파일 이름: " + name);
        }
        Path target = packsAbs.resolve(name).normalize();
        if (!target.startsWith(packsAbs) || target.equals(packsAbs)) {
            throw new IOException("packs 폴더 밖으로 복사할 수 없습니다.");
        }
        boolean backedUp = false;
        if (Files.exists(target)) {
            Path backup = packsAbs.resolve(name + ".bak");
            if (!Files.exists(backup)) {
                Files.copy(target, backup, StandardCopyOption.COPY_ATTRIBUTES);
                backedUp = true;
            } else {
                backedUp = true; // 기존 .bak 보존 (최초 백업 유지)
            }
        }
        Files.copy(src, target, StandardCopyOption.REPLACE_EXISTING);
        return "plugins/Geyser-Spigot/packs/" + name + " 복사 완료"
                + (backedUp ? " (기존 파일은 " + name + ".bak 로 백업)" : "")
                + " / Geyser config.yml 은 수정하지 않았습니다";
    }

    public void install(CommandSender sender, String modId) {
        if (!PathSafety.isPlainDirName(modId)) {
            send(sender, PREFIX + "&c모드 ID(출력 폴더 이름)가 올바르지 않습니다: &f" + modId);
            return;
        }
        if (!Files.isDirectory(outputDir)) {
            send(sender, PREFIX + "&c출력 폴더가 없습니다. 먼저 /modconvert convert <파일명.jar> 를 실행하세요.");
            return;
        }
        final Path modDir = outputDir.resolve(modId).normalize();
        if (!modDir.startsWith(outputDir) || !Files.isDirectory(modDir)) {
            send(sender, PREFIX + "&c출력 폴더에 해당 모드가 없습니다: &f" + modId
                    + " &7(/modconvert status 로 경로 확인)");
            return;
        }
        final List<Path> candidates = new ArrayList<>();
        try (Stream<Path> list = Files.list(modDir)) {
            list.filter(Files::isRegularFile)
                    .filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith("_rp.zip"))
                    .forEach(candidates::add);
        } catch (IOException ex) {
            send(sender, PREFIX + "&c출력 폴더를 읽지 못했습니다: &f" + ex.getMessage());
            return;
        }
        if (candidates.isEmpty()) {
            send(sender, PREFIX + "&c" + modId + " 에 만들어진 *_rp.zip 이 없습니다. 먼저 /modconvert convert 로 변환하세요.");
            return;
        }
        candidates.sort((a, b) -> a.getFileName().toString().compareTo(b.getFileName().toString()));
        Path rpZip = candidates.get(0);
        for (Path c : candidates) {
            if (c.getFileName().toString().equalsIgnoreCase(modId + "_rp.zip")) {
                rpZip = c;
                break;
            }
        }
        final Path chosen = rpZip;
        final Path packs = geyserPacksDir();
        if (!busy.compareAndSet(false, true)) {
            send(sender, PREFIX + "&c이미 작업이 진행 중입니다: &f" + currentTask);
            return;
        }
        currentTask = "install " + modId;
        startedAt = System.currentTimeMillis();
        Bukkit.getScheduler().runTaskAsynchronously(plugin, () -> {
            try {
                String msg = copyRpZipToGeyser(chosen, packs);
                send(sender, PREFIX + "&a" + msg);
                send(sender, PREFIX + "&7Geyser 설정(gameplay.enable-custom-content: true)과 custom_mappings 폴더는 직접 확인하세요.");
                lastSummary = "install " + modId + ": " + msg;
                lastFinishedAt = System.currentTimeMillis();
            } catch (IOException | RuntimeException ex) {
                send(sender, PREFIX + "&c설치 복사 실패: &f" + ex.getMessage());
                lastSummary = "install 실패: " + ex.getMessage();
                lastFinishedAt = System.currentTimeMillis();
            } finally {
                currentTask = null;
                busy.set(false);
            }
        });
    }

    // ------------------------------------------------------------------ status

    public void status(CommandSender sender) {
        send(sender, PREFIX + "&bModConverter 상태");
        if (busy.get()) {
            long elapsed = startedAt > 0 ? (System.currentTimeMillis() - startedAt) / 1000 : 0;
            send(sender, PREFIX + "· 작업 상태: &e진행 중 &f(" + currentTask + ", " + elapsed + "초 경과)");
        } else {
            send(sender, PREFIX + "· 작업 상태: &a대기 중");
        }
        send(sender, PREFIX + "· input 폴더 : &f" + relToData(inputDir));
        send(sender, PREFIX + "· output 폴더: &f" + relToData(outputDir));
        send(sender, PREFIX + "· Geyser packs: &f" + packsRel());
        if (lastFinishedAt > 0 && lastSummary != null) {
            send(sender, PREFIX + "· 마지막 작업: &f" + lastSummary.split("\n")[0]);
        } else {
            send(sender, PREFIX + "· 마지막 작업: &7없음");
        }
    }

    private String packsRel() {
        try {
            return "plugins/Geyser-Spigot/packs";
        } catch (RuntimeException ex) {
            return geyserPacksDir().toString();
        }
    }
}
