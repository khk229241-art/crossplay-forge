package com.geonhu.modconverter;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * /modconvert ai-rebuild 의 5단계 파이프라인 (PC mod_converter.py 와 동일 아키텍처).
 *
 * Gate 0: 사전 AI 역량/포맷 체크(짧은 JSON 스키마 핑)
 * Stage 1: 정밀 분해/분석 -> analysis_blueprint.json + 게이트 검증
 * Stage 2: 파일/기능별 분리 생성(Chunk A~D) + 청크별 통과 게이트(검사->수정->재검사)
 * Stage 3: 통합 조립
 * Stage 4: 통합 2회 연속 교차 검증 + 문제 파일 재수정 루프
 * Stage 5: 최종 종합 리포트(pipeline_report.json + 파이프라인_검증리포트.txt)
 * 예산 모드(auto/low/medium/high/adaptive/unlimited) + 복합 AI 라우팅(light/strong) + parity_score.
 */
public final class AiPipelineService {
    private AiPipelineService() {
    }

    public static final String PROMPT_VERSION = "mod-rebuild-pipeline-v1";
    public static final String GATE0_SKILL = "mod-rebuild-v1";
    public static final String GATE0_PROMPT = "[GATE0] AI 역량/포맷 사전 점검입니다. 설명·코드블록 없이 아래 JSON 객체 하나만 정확히 출력하세요.\n"
            + "{\"ok\": true, \"skill\": \"mod-rebuild-v1\"}";
    public static final String PIPELINE_SYSTEM_PROMPT = String.join("\n",
            "You are a Minecraft crossplay engineer building a DRAFT re-implementation of a Java Edition mod for a PaperMC server that also serves Bedrock players through Geyser.",
            "Hard rules:",
            "- Never claim a full or automatic conversion. Outputs are drafts that must be reviewed, built and tested.",
            "- Reply with ONLY one JSON object (optionally inside a ```json code fence) of the form:",
            "  {\"summary\":\"한국어 요약\",\"warnings\":[\"...\"],\"files\":[{\"path\":\"relative/safe/path.ext\",\"content\":\"full file text\"}]}",
            "- Every path is relative, inside the chunk's allowed folder, without '..' or a leading slash. Never include secrets or API keys.",
            "- JSON content must be valid JSON text (a string), not JavaScript objects.",
            "- Explain limitations in Korean inside summary/warnings; mark uncertain APIs as TODO comments.");

    private static final Pattern FENCE_RE = Pattern.compile("```(?:[A-Za-z0-9_+\\-]*)[ \\t]*[^\\n]*\\n(.*?)```", Pattern.DOTALL);
    private static final Pattern UUID_RE = Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
    private static final Pattern BEDROCK_ID_RE = Pattern.compile("^[a-z0-9_.:-]+$");
    private static final String[] TEXTURE_EXTS = {".png", ".jpg", ".jpeg", ".tga"};
    private static final Set<String> HEAVY_CATEGORIES = new LinkedHashSet<>(Arrays.asList(
            "mixins", "entity", "ai", "blockentity", "worldgen", "shader", "gui", "rendering", "networking"));

    // ------------------------------------------------------------------ data classes

    static final class BudgetProfile {
        final int maxRetries;
        final int promptChars;
        final int gateChecks;
        final int integratedRequired;
        final int integratedMaxRepairs;
        final int maxFullRounds;
        final String label;

        BudgetProfile(int maxRetries, int promptChars, int gateChecks, int integratedRequired,
                      int integratedMaxRepairs, int maxFullRounds, String label) {
            this.maxRetries = maxRetries;
            this.promptChars = promptChars;
            this.gateChecks = gateChecks;
            this.integratedRequired = integratedRequired;
            this.integratedMaxRepairs = integratedMaxRepairs;
            this.maxFullRounds = maxFullRounds;
            this.label = label;
        }
    }

    static final Map<String, BudgetProfile> PROFILES = new LinkedHashMap<>();

    static {
        PROFILES.put("low", new BudgetProfile(1, 3500, 1, 2, 1, 1,
                "low(절약: 요약 축소, max_retries=1, 최소 재검사)"));
        PROFILES.put("medium", new BudgetProfile(2, 6000, 2, 2, 2, 2,
                "medium(균형: 핵심 분석, max_retries=2, 단계별 게이트+통합 2회 검사)"));
        PROFILES.put("high", new BudgetProfile(3, 9000, 2, 2, 3, 3,
                "high(정밀: 상세 분석, max_retries=3, 강화 검증)"));
        PROFILES.put("unlimited", new BudgetProfile(5, 12000, 2, 2, 5, 4,
                "unlimited(무제한: 최대 상세도, max_retries=5, 통합 반복 재검사)"));
    }

    private static final String[] ADAPTIVE_ORDER = {"low", "medium", "high"};

    static final class BudgetState {
        String requested = "auto";
        String effective = "medium";
        String reason = "";
        boolean adaptive = false;
        String level = null;
        final List<Object> history = new ArrayList<>();
        int consecutivePasses = 0;
    }

    static final class RoleCfg {
        String provider = "";
        String model = "";
        String base = "";
        String key = "";
        String modelSource = "";
        String endpointHost = "";

        RoleCfg(String provider, String model, String base, String key) {
            this.provider = provider == null ? "" : provider;
            this.model = model == null ? "" : model;
            this.base = base == null ? "" : base;
            this.key = key == null ? "" : key;
        }
    }

    static final class ChunkSpec {
        final String id;
        final String key;
        final String title;
        final String role;
        final String[] prefixes;
        final String[] required;
        final String schemaHint;

        ChunkSpec(String id, String key, String title, String role, String[] prefixes, String[] required, String schemaHint) {
            this.id = id;
            this.key = key;
            this.title = title;
            this.role = role;
            this.prefixes = prefixes;
            this.required = required;
            this.schemaHint = schemaHint;
        }
    }

    static final List<ChunkSpec> CHUNKS = new ArrayList<>();

    static {
        CHUNKS.add(new ChunkSpec("A", "rp_manifest", "Bedrock Resource Pack 보완 메타/설명", "light",
                new String[]{"rp/"}, new String[]{"rp/rp_manifest.json"},
                "files 배열에 rp/rp_manifest.json 을 넣으세요. content 는 다음 스키마의 JSON 문자열이어야 합니다:\n"
                        + "{\"format_version\":2,\"header\":{\"name\":\"...\",\"description\":\"...\",\"uuid\":\"<UUID>\",\"version\":[1,0,0],"
                        + "\"min_engine_version\":[1,20,0]},\"modules\":[{\"type\":\"resources\",\"uuid\":\"<UUID>\",\"version\":[1,0,0]}],"
                        + "\"textures\":{\"item\":{\"<아틀라스 키>\":\"textures/...\"},\"terrain\":{...}},\"icon\":\"pack_icon.png\"}\n"
                        + "규칙: textures 의 모든 경로는 블루프린트의 실제 텍스처 파일 목록(textures.files)에 있는 'textures/...' 경로만 쓰세요. "
                        + "UUID 는 8-4-4-4-12 형식. 아이콘은 pack_icon=true 일 때만 \"pack_icon.png\" 를 쓰세요. 설명은 한국어로."));
        CHUNKS.add(new ChunkSpec("B", "geyser_mapping", "Geyser v2 커스텀 아이템/블록 매핑 JSON", "light",
                new String[]{"geyser/"}, new String[]{"geyser/geyser_custom_mappings.json"},
                "files 배열에 geyser/geyser_custom_mappings.json 을 넣으세요. content 는 다음 스키마의 JSON 문자열이어야 합니다:\n"
                        + "{\"format_version\":2,\"items\":{\"<java:item>\":[{\"type\":\"definition\",\"model\":\"<bedrock_id>\","
                        + "\"bedrock_identifier\":\"<bedrock_id>\"}]},\"blocks\":{}}\n"
                        + "규칙: model/bedrock_identifier 는 소문자 [a-z0-9_.:-] 만 사용하고, 블루프린트 items 의 표시 이름/키와 연결하세요. "
                        + "아이템이 없으면 items 를 {} 로 두세요. 블록은 확실한 것만 blocks(객체)에 넣고 불확실하면 비워 두세요. 주석 금지."));
        CHUNKS.add(new ChunkSpec("C", "bedrock_script", "Bedrock @minecraft/server JavaScript Script API 모듈", "strong",
                new String[]{"bp/"}, new String[]{"bp/manifest.json", "bp/scripts/main.js"},
                "files 배열에 bp/manifest.json 과 bp/scripts/main.js 를 넣으세요.\n"
                        + "bp/manifest.json content(JSON 문자열): {\"format_version\":2,\"header\":{\"name\":\"...\",\"description\":\"...\","
                        + "\"uuid\":\"<UUID>\",\"version\":[1,0,0],\"min_engine_version\":[1,20,0]},\"modules\":[{\"type\":\"script\","
                        + "\"language\":\"javascript\",\"entry\":\"scripts/main.js\",\"uuid\":\"<UUID>\",\"version\":[1,0,0]}],"
                        + "\"dependencies\":[{\"module_name\":\"@minecraft/server\",\"version\":\"1.13.0\"}]}\n"
                        + "bp/scripts/main.js content: 공식 @minecraft/server ES 모듈. `import { world, system } from \"@minecraft/server\";` 를 쓰고, "
                        + "원본 모드의 아이템 사용/이벤트를 흉내내는 기본 이벤트 리스너와 TODO 주석을 작성하세요. 문법 오류(괄호/따옴표/export) 금지."));
        CHUNKS.add(new ChunkSpec("D", "paper_bridge", "Paper 크로스플레이 연동 플러그인 초안", "strong",
                new String[]{"paper_bridge/"}, new String[]{"paper_bridge/plugin.yml"},
                "files 배열에 paper_bridge/plugin.yml 과 paper_bridge/src/main/java/com/geonhu/bridge/BridgePlugin.java 를 넣으세요.\n"
                        + "plugin.yml(content): name, version, main: com.geonhu.bridge.BridgePlugin, api-version: '1.20', commands: modbridge ...\n"
                        + "BridgePlugin.java(content): package com.geonhu.bridge; import org.bukkit.plugin.java.JavaPlugin; "
                        + "public final class BridgePlugin extends JavaPlugin { onEnable/onDisable + 커맨드/이벤트 스텁(TODO) }. "
                        + "Paper API 1.20.4 기준으로 존재하는 클래스만 쓰고, 불확실한 API 는 TODO 주석으로 남기세요. 중괄호/세미콜론 문법을 지키세요."));
        CHUNKS.add(new ChunkSpec("E", "geyser_extension", "Geyser Extension 스캐폴드 (비-바닐라 아이템 등록)", "strong",
                new String[]{"geyser_ext/"}, new String[]{"geyser_ext/extension.yml"},
                "files 배열에 geyser_ext/extension.yml 과 geyser_ext/src/main/java/com/geonhu/geyserext/<클래스>.java 를 넣으세요.\n"
                        + "extension.yml(content): id(소문자로 시작하는 [a-z0-9-_] 64자 이하, 예: modbridge_aimod), name(영문/숫자/_.- 만, 예: ModBridgeAimod), "
                        + "main: com.geonhu.geyserext.<클래스>, api: 2.9.3, version: 1.0.0, authors: [ModConverter].\n"
                        + "Java(content): package com.geonhu.geyserext; ... public class <클래스> implements Extension { "
                        + "@Subscribe public void onDefineCustomItems(GeyserDefineCustomItemsEvent event) { "
                        + "event.register(NonVanillaCustomItemDefinition.builder(Identifier.of(\"<java:item>\"), Identifier.of(\"<bedrock_id>\"), <javaId>)"
                        + ".displayName(\"...\").translationString(\"item.<ns>.<id>\").build()); } }\n"
                        + "규칙: 비-바닐라(모드) 아이템은 JSON 매핑이 아니라 Geyser API(NonVanillaCustomItemDefinition, Geyser 2.9.3+ / 권장 2.11.0+)로만 등록됩니다. "
                        + "import 는 org.geysermc.event.subscribe.Subscribe, org.geysermc.geyser.api.event.lifecycle.GeyserDefineCustomItemsEvent, "
                        + "org.geysermc.geyser.api.extension.Extension, org.geysermc.geyser.api.item.custom.v2.NonVanillaCustomItemDefinition, org.geysermc.geyser.api.util.Identifier 를 쓰세요. "
                        + "블루프린트 items 의 모든 아이템(java_id)을 Identifier.of(\"<java_id>\") 로 등록하고, javaId 는 TODO 주석으로 남기세요. 실제 컴파일에는 Geyser API 의존성이 필요합니다."));
    }

    // ------------------------------------------------------------------ 출력 모드 선택 (Chunk E 포함)

    static final class OutputMode {
        final String id;
        final String label;
        final List<String> chunks;

        OutputMode(String id, String label, List<String> chunks) {
            this.id = id;
            this.label = label;
            this.chunks = chunks;
        }
    }

    static final Map<String, OutputMode> OUTPUT_MODES = new LinkedHashMap<>();

    static {
        OUTPUT_MODES.put("full", new OutputMode("full", "전체 통합", Arrays.asList("A", "B", "C", "D", "E")));
        OUTPUT_MODES.put("rp-mapping", new OutputMode("rp-mapping", "리소스팩+매핑만", Arrays.asList("A", "B")));
        OUTPUT_MODES.put("bedrock-addon", new OutputMode("bedrock-addon", "Bedrock JS 애드온", Arrays.asList("C")));
        OUTPUT_MODES.put("paper-plugin", new OutputMode("paper-plugin", "Paper 플러그인 초안", Arrays.asList("D")));
        OUTPUT_MODES.put("geyser-extension", new OutputMode("geyser-extension", "Geyser Extension", Arrays.asList("E")));
    }

    static OutputMode resolveOutputMode(String requested) {
        String id = AiOptions.normalizeOutputMode(requested);
        if (id == null || !OUTPUT_MODES.containsKey(id)) {
            id = "full";
        }
        return OUTPUT_MODES.get(id);
    }

    static List<ChunkSpec> activeChunks(OutputMode mode) {
        List<ChunkSpec> out = new ArrayList<>();
        for (ChunkSpec ch : CHUNKS) {
            if (mode != null && mode.chunks.contains(ch.id)) {
                out.add(ch);
            }
        }
        return out;
    }

    static Map<String, Object> bedrockBundlerGuide() {
        return map(
                "name", "BedrockBundler",
                "for", "Nexo / ItemsAdder 로 커스텀 아이템·블록·가구·GUI 를 만드는 서버",
                "requires", map("java", "21+", "server", "Paper 1.21.4+ (또는 Purpur/Leaf/Folia 포크)",
                        "geyser", "2.11.0+", "content_plugin", "Nexo 1.29+ 또는 ItemsAdder 4.0.x",
                        "floodgate", "권장(프록시 Geyser 에서 가구 사용 시 필수)"),
                "steps", list(
                        "1) plugins/ 폴더에 BedrockBundler.jar 를 Nexo/ItemsAdder·Geyser-Spigot 과 나란히 넣습니다.",
                        "2) plugins/Geyser-Spigot/config.yml 에 enable-custom-content: true 가 켜져 있는지 확인합니다.",
                        "3) 서버를 시작하면 BedrockBundler 가 확장을 plugins/Geyser-Spigot/extensions/ 에 자동 설치합니다.",
                        "4) /iazip(ItemsAdder) 또는 Nexo 팩 생성(/nexo reload) 후 서버를 한 번 더 재시작합니다. (Geyser 는 시작할 때만 커스텀 콘텐츠를 읽습니다)",
                        "명령어: /bedrockbundler (/bb) · 권한: bedrockbundler.admin · 베타 버전이므로 서버 백업 후 시도하세요. (구 BedrockAdder jar 는 삭제)"),
                "note", "BedrockBundler 는 Nexo·ItemsAdder 의 Java 리소스팩을 Bedrock 리소스팩(.mcpack)과 Geyser 커스텀 아이템/블록 정의로 서버 안에서 자체 변환합니다(외부 업로드 없음).");
    }

    static final class AssetInfo {
        Path folder;
        Path rpDir;
        Map<String, Object> itemAtlas = new LinkedHashMap<>();
        Map<String, Object> terrainAtlas = new LinkedHashMap<>();
        List<String> textureFiles = new ArrayList<>();
        Set<String> textureFileSet = new LinkedHashSet<>();
        List<String> langFiles = new ArrayList<>();
        Map<String, Object> langEntries = new LinkedHashMap<>();
        Map<String, Object> mapping = null;
        String mappingRel = null;
        boolean packIcon = false;
    }

    static final class CallStats {
        int total = 0;
        int gate0 = 0;
        int stage2 = 0;
        int repair = 0;
        int integratedRepair = 0;
        int retriesTotal = 0;
        Map<String, Object> byRole = new LinkedHashMap<>();

        CallStats() {
            byRole.put("light", 0L);
            byRole.put("strong", 0L);
        }
    }

    static final class ValResult {
        final List<String> errors;
        final String validator;

        ValResult(List<String> errors, String validator) {
            this.errors = errors;
            this.validator = validator;
        }
    }

    static final class ChunkFile {
        String path;
        String content;
        String source = "ai";
        String status = "passed";
        String validator = "";

        ChunkFile(String path, String content) {
            this.path = path;
            this.content = content;
        }
    }

    // ------------------------------------------------------------------ small helpers

    static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) {
            m.put(String.valueOf(kv[i]), kv[i + 1]);
        }
        return m;
    }

    static List<Object> list(Object... items) {
        return new ArrayList<>(Arrays.asList(items));
    }

    static List<String> strs(String... items) {
        return new ArrayList<>(Arrays.asList(items));
    }

    static String nz(String s) {
        return s == null ? "" : s;
    }

    static String nowStr() {
        return LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
    }

    static String readText(Path p) {
        try {
            return new String(Files.readAllBytes(p), StandardCharsets.UTF_8);
        } catch (IOException ex) {
            return "";
        }
    }

    static Path prepareDraftDir(Path draftDir) throws IOException {
        if (Files.exists(draftDir, LinkOption.NOFOLLOW_LINKS)) {
            List<Path> all = new ArrayList<>();
            try (Stream<Path> walk = Files.walk(draftDir)) {
                walk.forEach(all::add);
            }
            all.sort(Comparator.reverseOrder());
            for (Path p : all) {
                Files.deleteIfExists(p);
            }
        }
        Files.createDirectories(draftDir);
        return draftDir;
    }

    // ------------------------------------------------------------------ budget + routing

    static BudgetState resolveBudget(String requestedIn, String provider) {
        BudgetState st = new BudgetState();
        String r = requestedIn == null ? "" : requestedIn.trim().toLowerCase(Locale.ROOT);
        if (r.isEmpty()) {
            r = "auto";
        }
        st.requested = r;
        if ("auto".equals(r)) {
            if (AiOptions.isLocalProvider(provider)) {
                st.effective = "unlimited";
                st.reason = "auto 규칙: 로컬 LLM(" + provider + ") → unlimited";
            } else {
                st.effective = "medium";
                st.reason = "auto 규칙: 유료 API(" + provider + ") → medium";
            }
        } else if (PROFILES.containsKey(r) || "adaptive".equals(r)) {
            st.effective = r;
            st.reason = "직접 지정";
        } else {
            st.effective = "medium";
            st.reason = "알 수 없는 예산 모드 '" + r + "' → medium 사용";
        }
        if ("adaptive".equals(st.effective)) {
            st.adaptive = true;
            st.level = "low";
        }
        return st;
    }

    static BudgetProfile profileFor(BudgetState st) {
        if (st == null) {
            return PROFILES.get("medium");
        }
        if (st.adaptive) {
            return PROFILES.getOrDefault(st.level == null ? "low" : st.level, PROFILES.get("low"));
        }
        return PROFILES.getOrDefault(st.effective, PROFILES.get("medium"));
    }

    static void adaptiveEscalate(BudgetState st, String where, String reason) {
        if (st == null || !st.adaptive) {
            return;
        }
        String lvl = st.level == null ? "low" : st.level;
        int idx = Arrays.asList(ADAPTIVE_ORDER).indexOf(lvl);
        if (idx < 0) {
            idx = 0;
        }
        String nxt = ADAPTIVE_ORDER[Math.min(idx + 1, ADAPTIVE_ORDER.length - 1)];
        st.consecutivePasses = 0;
        if (!nxt.equals(lvl)) {
            st.level = nxt;
            st.history.add(map("step", where, "from", lvl, "to", nxt, "direction", "up", "reason", reason));
        }
    }

    static void adaptiveRelax(BudgetState st, String where) {
        if (st == null || !st.adaptive) {
            return;
        }
        st.consecutivePasses++;
        if (st.consecutivePasses < 2) {
            return;
        }
        String lvl = st.level == null ? "low" : st.level;
        int idx = Arrays.asList(ADAPTIVE_ORDER).indexOf(lvl);
        if (idx < 0) {
            idx = 0;
        }
        String nxt = ADAPTIVE_ORDER[Math.max(idx - 1, 0)];
        st.consecutivePasses = 0;
        if (!nxt.equals(lvl)) {
            st.level = nxt;
            st.history.add(map("step", where, "from", lvl, "to", nxt, "direction", "down", "reason", "연속 통과 2회 → 토큰 절약"));
        }
    }

    static String callRole(HttpClient client, RoleCfg role, String roleLabel, String prompt, String systemPrompt,
                           CallStats calls, List<Object> routing, String step, boolean isGate0, AiOptions opts)
            throws AiRebuildService.AiApiException {
        calls.total++;
        if (isGate0) {
            calls.gate0++;
        }
        long prev = calls.byRole.get(roleLabel) instanceof Number ? ((Number) calls.byRole.get(roleLabel)).longValue() : 0L;
        calls.byRole.put(roleLabel, prev + 1);
        routing.add(map("step", step, "role", roleLabel, "provider", role.provider, "model", role.model));
        return AiRebuildService.callModel(client, role.provider, role.base, role.model, role.key,
                systemPrompt, prompt, opts);
    }

    // ------------------------------------------------------------------ assets & blueprint

    static void readAtlas(Path file, Map<String, Object> out) {
        try {
            if (!Files.isRegularFile(file)) {
                return;
            }
            Object parsed = Json.parse(readText(file), 100);
            Map<String, Object> root = Json.asObject(parsed);
            if (root == null) {
                return;
            }
            Map<String, Object> td = Json.asObject(root.get("texture_data"));
            if (td == null) {
                return;
            }
            int n = 0;
            for (Map.Entry<String, Object> e : td.entrySet()) {
                if (n++ >= 300) {
                    break;
                }
                Map<String, Object> v = Json.asObject(e.getValue());
                if (v == null) {
                    continue;
                }
                Object textures = v.get("textures");
                if (textures instanceof List && !((List<?>) textures).isEmpty() && ((List<?>) textures).get(0) instanceof String) {
                    out.put(e.getKey(), ((List<?>) textures).get(0));
                } else if (textures instanceof String) {
                    out.put(e.getKey(), textures);
                }
            }
        } catch (RuntimeException ignored) {
        }
    }

    static AssetInfo collectAssets(Path modFolder, ModAnalysisResult a) {
        AssetInfo info = new AssetInfo();
        info.folder = modFolder;
        info.rpDir = modFolder.resolve("rp");
        readAtlas(info.rpDir.resolve("textures").resolve("item_texture.json"), info.itemAtlas);
        readAtlas(info.rpDir.resolve("textures").resolve("terrain_texture.json"), info.terrainAtlas);
        Path texRoot = info.rpDir.resolve("textures");
        if (Files.isDirectory(texRoot)) {
            List<Path> files = new ArrayList<>();
            try (Stream<Path> walk = Files.walk(texRoot)) {
                walk.filter(Files::isRegularFile).forEach(files::add);
            } catch (IOException ignored) {
            }
            files.sort(Comparator.comparing(Path::toString));
            for (Path p : files) {
                String low = p.getFileName().toString().toLowerCase(Locale.ROOT);
                boolean ok = false;
                for (String ext : TEXTURE_EXTS) {
                    if (low.endsWith(ext)) {
                        ok = true;
                        break;
                    }
                }
                if (!ok) {
                    continue;
                }
                String rel = info.rpDir.relativize(p).toString().replace('\\', '/');
                String noext = rel.substring(0, rel.lastIndexOf('.'));
                if (!info.textureFileSet.contains(noext)) {
                    info.textureFileSet.add(noext);
                    if (info.textureFiles.size() < 400) {
                        info.textureFiles.add(noext);
                    }
                }
            }
        }
        Path textsDir = info.rpDir.resolve("texts");
        if (Files.isDirectory(textsDir)) {
            List<Path> langs = new ArrayList<>();
            try (Stream<Path> ls = Files.list(textsDir)) {
                ls.filter(Files::isRegularFile).forEach(langs::add);
            } catch (IOException ignored) {
            }
            langs.sort(Comparator.comparing(p -> p.getFileName().toString()));
            for (Path p : langs) {
                String fn = p.getFileName().toString();
                if (!fn.toLowerCase(Locale.ROOT).endsWith(".lang")) {
                    continue;
                }
                String loc = fn.substring(0, fn.lastIndexOf('.'));
                info.langFiles.add(loc);
                Map<String, Object> entries = new LinkedHashMap<>();
                try {
                    for (String ln : Files.readAllLines(p, StandardCharsets.UTF_8)) {
                        if (entries.size() >= 120) {
                            break;
                        }
                        int eq = ln.indexOf('=');
                        if (eq > 0) {
                            entries.put(ln.substring(0, eq), ln.substring(eq + 1));
                        }
                    }
                } catch (IOException ignored) {
                }
                info.langEntries.put(loc, entries);
            }
        }
        for (String cand : new String[]{"geyser_mappings/geyser_custom_mappings_draft.json", "geyser_custom_mappings_draft.json"}) {
            Path p = modFolder.resolve(cand.replace("/", java.io.File.separator));
            try {
                if (Files.isRegularFile(p)) {
                    Map<String, Object> doc = Json.asObject(Json.parse(readText(p), 100));
                    if (doc != null) {
                        info.mapping = doc;
                        info.mappingRel = cand;
                        break;
                    }
                }
            } catch (RuntimeException ignored) {
            }
        }
        info.packIcon = Files.isRegularFile(info.rpDir.resolve("pack_icon.png"));
        return info;
    }

    static String normalizeBedrockId(String raw) {
        return PathSafety.normalizeBedrockId(raw == null ? "" : raw);
    }

    static String blueprintTextureForItem(String javaId, Map<String, Object> atlas, Set<String> fileSet) {
        if (atlas.containsKey(javaId) && atlas.get(javaId) instanceof String) {
            return (String) atlas.get(javaId);
        }
        for (Map.Entry<String, Object> e : atlas.entrySet()) {
            if (e.getKey().equalsIgnoreCase(javaId) && e.getValue() instanceof String) {
                return (String) e.getValue();
            }
        }
        String ns = "minecraft";
        String stem = javaId;
        int c = javaId.indexOf(':');
        if (c > 0) {
            ns = javaId.substring(0, c);
            stem = javaId.substring(c + 1);
        }
        for (String cand : new String[]{"textures/" + ns + "/item/" + stem, "textures/" + ns + "/block/" + stem,
                "textures/" + ns + "/items/" + stem}) {
            if (fileSet.contains(cand)) {
                return cand;
            }
        }
        return "";
    }

    static Map<String, Object> buildBlueprint(ModAnalysisResult a, AssetInfo info) {
        Map<String, Object> mappingItems = new LinkedHashMap<>();
        if (info.mapping != null) {
            Map<String, Object> mi = Json.asObject(info.mapping.get("items"));
            if (mi != null) {
                mappingItems = mi;
            }
        }
        List<Object> items = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        List<String> candidates = new ArrayList<>();
        candidates.addAll(a.stats.modelList);
        candidates.addAll(mappingItems.keySet());
        candidates.addAll(info.itemAtlas.keySet());
        for (String jid : candidates) {
            if (!seen.add(jid)) {
                continue;
            }
            if (items.size() >= 120) {
                break;
            }
            String ident = "";
            List<Object> defs = Json.asList(mappingItems.get(jid));
            if (defs != null && !defs.isEmpty()) {
                Map<String, Object> d0 = Json.asObject(defs.get(0));
                if (d0 != null) {
                    ident = Json.str(d0, "bedrock_identifier");
                    if (ident.isEmpty()) {
                        ident = Json.str(d0, "model");
                    }
                }
            }
            if (ident.isEmpty()) {
                ident = normalizeBedrockId(jid);
                if (ident.isEmpty()) {
                    ident = jid;
                }
            }
            String icon = blueprintTextureForItem(jid, info.itemAtlas, info.textureFileSet);
            String display = "";
            for (String loc : new String[]{"ko_kr", "en_us", "ko_KR", "en_US"}) {
                Map<String, Object> ent = Json.asObject(info.langEntries.get(loc));
                if (ent == null) {
                    continue;
                }
                for (String key : new String[]{"item." + jid, "block." + jid, "item." + jid.replace(':', '.')}) {
                    if (ent.get(key) instanceof String) {
                        display = (String) ent.get(key);
                        break;
                    }
                }
                if (!display.isEmpty()) {
                    break;
                }
            }
            List<Object> cmd = new ArrayList<>();
            List<Object> cmds = Json.asList(a.stats.mappingCustomModelData.get(ident));
            if (cmds != null) {
                for (int i = 0; i < cmds.size() && i < 20; i++) {
                    cmd.add(cmds.get(i));
                }
            }
            items.add(map("java_id", jid, "bedrock_identifier", ident, "model", ident,
                    "icon_texture", icon, "icon_exists", !icon.isEmpty() && info.textureFileSet.contains(icon),
                    "display_name", display, "custom_model_data", cmd));
        }
        List<Object> blocks = new ArrayList<>();
        for (int i = 0; i < a.stats.blockModelList.size() && i < 80; i++) {
            String bid = a.stats.blockModelList.get(i);
            String icon = blueprintTextureForItem(bid, info.terrainAtlas, info.textureFileSet);
            String ident = normalizeBedrockId(bid);
            if (ident.isEmpty()) {
                ident = bid;
            }
            blocks.add(map("java_id", bid, "bedrock_identifier", ident, "icon_texture", icon,
                    "icon_exists", !icon.isEmpty() && info.textureFileSet.contains(icon)));
        }
        List<Object> recConv = new ArrayList<>();
        for (int i = 0; i < a.stats.recipesConverted.size() && i < 60; i++) {
            ModStats.ConvertedRecipe r = a.stats.recipesConverted.get(i);
            recConv.add(map("source", r.source, "java_type", r.javaType, "identifier", r.identifier,
                    "output", r.output, "bedrock_type", r.bedrockType));
        }
        List<Object> recSkip = new ArrayList<>();
        for (int i = 0; i < a.stats.recipesSkipped.size() && i < 30; i++) {
            ModStats.SkippedRecipe r = a.stats.recipesSkipped.get(i);
            recSkip.add(map("file", r.file, "type", r.type, "reason", r.reason));
        }
        List<Object> classSamples = new ArrayList<>();
        for (int i = 0; i < a.classSamples.size() && i < 80; i++) {
            classSamples.add(a.classSamples.get(i));
        }
        List<Object> clues = new ArrayList<>();
        for (int i = 0; i < a.stringClues.size() && i < 60; i++) {
            clues.add(a.stringClues.get(i));
        }
        List<Object> eventClues = new ArrayList<>();
        Pattern evPat = Pattern.compile("(Listener|Event|Handler|Command|Tick|Interact|Use|Mixin|Block|Item)");
        for (Object cs : classSamples) {
            if (eventClues.size() >= 30) {
                break;
            }
            String s = String.valueOf(cs);
            if (evPat.matcher(s).find()) {
                eventClues.add(s);
            }
        }
        Map<String, Object> cats = new LinkedHashMap<>();
        for (Map.Entry<String, List<String>> e : a.categories.entrySet()) {
            cats.put(e.getKey(), new ArrayList<Object>(e.getValue().subList(0, Math.min(12, e.getValue().size()))));
        }
        List<Object> packages = new ArrayList<>();
        for (int i = 0; i < a.packages.size() && i < 15; i++) {
            packages.add(a.packages.get(i));
        }
        List<Object> mixinFiles = new ArrayList<>();
        for (MetadataParser.MixinInfo mf : a.mixinFiles) {
            mixinFiles.add(mf.file);
        }
        List<Object> texFiles = new ArrayList<>(info.textureFiles);
        Map<String, Object> bp = new LinkedHashMap<>();
        bp.put("schema_version", 1L);
        bp.put("generated_at", nowStr());
        bp.put("tool", "ModConverter 1.0.0 (Java pipeline)");
        bp.put("source_jar", map("file", a.jarFile, "sha256", a.jarSha256, "size", a.jarSize));
        bp.put("mod", map("id", a.modId.isEmpty() ? a.folderName : a.modId, "folder_name", a.folderName,
                "name", a.name, "version", a.version, "loaders", new ArrayList<Object>(a.loaders),
                "description", a.description, "grade", a.grade, "grade_reasons", new ArrayList<Object>(a.gradeReasons)));
        bp.put("metadata", map("meta_files", new ArrayList<Object>(a.metaFiles), "entrypoint_count", (long) a.entrypointCount,
                "mixin_files", mixinFiles, "mixin_class_total", (long) a.mixinClassTotal));
        bp.put("items", items);
        bp.put("blocks", blocks);
        bp.put("recipes", map("converted", recConv, "skipped", recSkip));
        bp.put("textures", map("count", (long) a.stats.textures, "item_atlas", new LinkedHashMap<>(info.itemAtlas),
                "terrain_atlas", new LinkedHashMap<>(info.terrainAtlas), "files", texFiles));
        bp.put("lang", map("locales", new ArrayList<Object>(info.langFiles), "entries", new LinkedHashMap<>(info.langEntries)));
        bp.put("classes", map("count", (long) a.classCount, "categories", cats, "packages", packages,
                "class_samples", classSamples, "string_clues", clues, "event_clues", eventClues));
        bp.put("assets", map("rp_folder_present", Files.isDirectory(info.rpDir), "pack_icon", info.packIcon,
                "mapping_draft_present", info.mapping != null));
        StringBuilder hay = new StringBuilder();
        for (Object p : packages) hay.append(p).append(' ');
        for (Object p : classSamples) hay.append(p).append(' ');
        for (Object p : clues) hay.append(p).append(' ');
        String h = hay.toString().toLowerCase(Locale.ROOT);
        boolean bbDetected = h.contains("nexo") || h.contains("itemsadder") || h.contains("items_adder");
        Map<String, Object> bb = bedrockBundlerGuide();
        bb.put("detected_nexo_or_itemsadder", bbDetected);
        bp.put("integrations", map("bedrockbundler", bb));
        return bp;
    }

    static List<String> validateBlueprintContent(Map<String, Object> bp) {
        List<String> warnings = new ArrayList<>();
        List<Object> items = Json.asList(bp.get("items"));
        List<Object> blocks = Json.asList(bp.get("blocks"));
        Map<String, Object> textures = Json.asObject(bp.get("textures"));
        Map<String, Object> recipes = Json.asObject(bp.get("recipes"));
        Map<String, Object> classes = Json.asObject(bp.get("classes"));
        Map<String, Object> lang = Json.asObject(bp.get("lang"));
        if (items == null) items = new ArrayList<>();
        if (blocks == null) blocks = new ArrayList<>();
        if (textures == null) textures = new LinkedHashMap<>();
        if (recipes == null) recipes = new LinkedHashMap<>();
        if (classes == null) classes = new LinkedHashMap<>();
        if (lang == null) lang = new LinkedHashMap<>();
        long texCount = textures.get("count") instanceof Number ? ((Number) textures.get("count")).longValue() : 0L;
        List<Object> rc = Json.asList(recipes.get("converted"));
        long clsCount = classes.get("count") instanceof Number ? ((Number) classes.get("count")).longValue() : 0L;
        if (items.isEmpty() && blocks.isEmpty() && texCount == 0 && (rc == null || rc.isEmpty()) && clsCount == 0) {
            warnings.add("빈 모드 jar 로 보입니다: 아이템·블록·텍스처·클래스·레시피가 모두 없습니다.");
        }
        if (items.isEmpty()) {
            warnings.add("아이템 모델을 찾지 못했습니다(블록/자원 전용 모드일 수 있음).");
        }
        List<String> missingIcon = new ArrayList<>();
        for (Object o : items) {
            Map<String, Object> it = Json.asObject(o);
            if (it != null && !Boolean.TRUE.equals(it.get("icon_exists"))) {
                missingIcon.add(Json.str(it, "java_id"));
            }
        }
        if (!missingIcon.isEmpty()) {
            warnings.add("아이콘 텍스처를 찾지 못한 아이템 " + missingIcon.size() + "개: "
                    + String.join(", ", missingIcon.subList(0, Math.min(8, missingIcon.size()))));
        }
        Map<String, Object> assets = Json.asObject(bp.get("assets"));
        if (!items.isEmpty() && assets != null && !Boolean.TRUE.equals(assets.get("mapping_draft_present"))) {
            warnings.add("Geyser 매핑 초안이 없어 기본 스캐폴드로 생성합니다.");
        }
        Map<String, Object> entries = Json.asObject(lang.get("entries"));
        if (entries == null || entries.isEmpty()) {
            warnings.add("언어 파일 항목이 없습니다.");
        }
        List<Object> skip = Json.asList(recipes.get("skipped"));
        if ((rc == null || rc.isEmpty()) && skip != null && !skip.isEmpty()) {
            warnings.add("변환된 레시피 0건(건너뜀 " + skip.size() + "건).");
        }
        return warnings;
    }

    static List<String> validateBlueprintFile(Path path) {
        List<String> errors = new ArrayList<>();
        Map<String, Object> data;
        try {
            data = Json.asObject(Json.parse(readText(path), 100));
        } catch (RuntimeException ex) {
            errors.add("analysis_blueprint.json JSON 파싱 오류: " + ex.getClass().getSimpleName());
            return errors;
        }
        if (data == null) {
            errors.add("analysis_blueprint.json 최상위가 JSON 객체가 아닙니다");
            return errors;
        }
        for (String key : new String[]{"schema_version", "mod", "items", "blocks", "recipes", "textures", "lang", "classes"}) {
            if (!data.containsKey(key)) {
                errors.add("필수 키 누락: " + key);
            }
        }
        Map<String, Object> mod = Json.asObject(data.get("mod"));
        if (mod == null || Json.str(mod, "id").isEmpty()) {
            errors.add("mod.id 가 비어 있습니다.");
        }
        if (data.containsKey("items") && !(data.get("items") instanceof List)) {
            errors.add("'items' 형식이 올바르지 않습니다.");
        }
        if (data.containsKey("blocks") && !(data.get("blocks") instanceof List)) {
            errors.add("'blocks' 형식이 올바르지 않습니다.");
        }
        for (String k : new String[]{"recipes", "textures", "lang", "classes"}) {
            if (data.containsKey(k) && !(data.get(k) instanceof Map)) {
                errors.add("'" + k + "' 형식이 올바르지 않습니다.");
            }
        }
        return errors;
    }

    static String blueprintPromptJson(Map<String, Object> bp, int maxChars) {
        Map<String, Object> data = new LinkedHashMap<>(bp);
        data.remove("validation");
        int scalePercent = 100;
        String text = Json.stringifyCompact(data);
        while (text.length() > maxChars && scalePercent > 16) {
            scalePercent = (int) Math.round(scalePercent * 0.7);
            int percent = Math.max(8, scalePercent);
            data = new LinkedHashMap<>(bp);
            data.remove("validation");
            shrinkBpLists(data, percent);
            text = Json.stringifyCompact(data);
        }
        if (text.length() > maxChars) {
            text = text.substring(0, maxChars);
        }
        return text;
    }

    @SuppressWarnings("unchecked")
    static void shrinkBpLists(Map<String, Object> data, int percent) {
        double f = percent / 100.0;
        Map<String, Object> t = Json.asObject(data.get("textures"));
        if (t != null) {
            List<Object> files = Json.asList(t.get("files"));
            if (files != null) {
                t.put("files", new ArrayList<>(files.subList(0, Math.min(files.size(), Math.max(8, (int) (files.size() * f))))));
            }
            for (String k : new String[]{"item_atlas", "terrain_atlas"}) {
                Map<String, Object> at = Json.asObject(t.get(k));
                if (at != null && at.size() > 30) {
                    Map<String, Object> cut = new LinkedHashMap<>();
                    int n = 0;
                    for (Map.Entry<String, Object> e : at.entrySet()) {
                        if (n++ >= 30) break;
                        cut.put(e.getKey(), e.getValue());
                    }
                    t.put(k, cut);
                }
            }
        }
        Map<String, Object> lg = Json.asObject(data.get("lang"));
        if (lg != null) {
            Map<String, Object> ents = Json.asObject(lg.get("entries"));
            if (ents != null) {
                Map<String, Object> cutLg = new LinkedHashMap<>();
                for (Map.Entry<String, Object> e : ents.entrySet()) {
                    Map<String, Object> ent = Json.asObject(e.getValue());
                    if (ent != null && ent.size() > 25) {
                        Map<String, Object> cut = new LinkedHashMap<>();
                        int n = 0;
                        for (Map.Entry<String, Object> x : ent.entrySet()) {
                            if (n++ >= 25) break;
                            cut.put(x.getKey(), x.getValue());
                        }
                        cutLg.put(e.getKey(), cut);
                    } else {
                        cutLg.put(e.getKey(), e.getValue());
                    }
                }
                lg.put("entries", cutLg);
            }
        }
        Map<String, Object> cl = Json.asObject(data.get("classes"));
        if (cl != null) {
            for (String k : new String[]{"packages", "class_samples", "string_clues", "event_clues"}) {
                List<Object> arr = Json.asList(cl.get(k));
                if (arr != null) {
                    cl.put(k, new ArrayList<>(arr.subList(0, Math.min(arr.size(), Math.max(4, (int) (arr.size() * f))))));
                }
            }
        }
        Map<String, Object> rc = Json.asObject(data.get("recipes"));
        if (rc != null) {
            List<Object> conv = Json.asList(rc.get("converted"));
            if (conv != null) {
                rc.put("converted", new ArrayList<>(conv.subList(0, Math.min(conv.size(), Math.max(4, (int) (conv.size() * f))))));
            }
        }
        List<Object> items = Json.asList(data.get("items"));
        if (items != null) {
            data.put("items", new ArrayList<>(items.subList(0, Math.min(items.size(), Math.max(4, (int) (items.size() * f))))));
        }
    }

    static String buildChunkPrompt(Map<String, Object> bp, ChunkSpec chunk, int promptChars) {
        String bpJson = blueprintPromptJson(bp, Math.max(1200, promptChars - 1200));
        return "[STAGE2-CHUNK-" + chunk.id + "] Bedrock/Paper 재구현 초안 생성 — " + chunk.title + "\n"
                + "아래 analysis_blueprint.json 요약을 근거로 이 청크가 담당하는 파일만 생성하세요.\n"
                + "응답은 반드시 ```json 코드 블록 하나(또는 순수 JSON 객체)로, "
                + "{\"summary\":\"한국어 요약\",\"warnings\":[\"...\"],\"files\":[{\"path\":\"...\",\"content\":\"...\"}]} 형식이어야 합니다.\n"
                + "허용 경로 접두사: " + String.join(", ", chunk.prefixes) + " (그 밖의 경로는 차단됩니다).\n"
                + "필수 파일: " + String.join(", ", chunk.required) + "\n"
                + "규칙: 파일 content 안에는 비밀값/API 키를 넣지 마세요. 초안이며 자동 완전 변환이 아님을 summary/warnings 에 밝히세요.\n"
                + "[청크 스키마 안내]\n" + chunk.schemaHint + "\n"
                + "=== analysis_blueprint.json 요약 ===\n" + bpJson + "\n=== 끝 ===\n";
    }

    static final class ParsedChunk {
        String summary = "";
        List<String> warnings = new ArrayList<>();
        List<ChunkFile> files = new ArrayList<>();
    }

    static ParsedChunk parseChunkFiles(String text) {
        if (text == null) {
            return null;
        }
        String stripped = text.replace("\uFEFF", "").trim();
        Map<String, Object> obj = null;
        if (stripped.startsWith("{")) {
            obj = tryObject(stripped);
        }
        if (obj == null) {
            Matcher m = FENCE_RE.matcher(text);
            while (m.find()) {
                Map<String, Object> cand = tryObject(m.group(1).trim());
                if (cand != null && (cand.containsKey("files") || cand.containsKey("summary"))) {
                    obj = cand;
                    break;
                }
            }
        }
        if (obj == null) {
            int first = stripped.indexOf('{');
            int last = stripped.lastIndexOf('}');
            if (first >= 0 && last > first) {
                obj = tryObject(stripped.substring(first, last + 1));
            }
        }
        if (obj == null) {
            return null;
        }
        ParsedChunk p = new ParsedChunk();
        p.summary = Json.str(obj, "summary");
        List<Object> warns = Json.asList(obj.get("warnings"));
        if (warns != null) {
            for (Object w : warns) {
                if (w != null && p.warnings.size() < 30) {
                    p.warnings.add(String.valueOf(w));
                }
            }
        }
        Object rawFiles = obj.get("files");
        if (rawFiles instanceof List) {
            for (Object fo : (List<?>) rawFiles) {
                Map<String, Object> fm = Json.asObject(fo);
                if (fm != null && fm.get("path") instanceof String && fm.get("content") instanceof String) {
                    p.files.add(new ChunkFile(((String) fm.get("path")).trim(), (String) fm.get("content")));
                }
            }
        } else if (rawFiles instanceof Map) {
            for (Map.Entry<?, ?> e : ((Map<?, ?>) rawFiles).entrySet()) {
                if (e.getKey() instanceof String && e.getValue() instanceof String) {
                    p.files.add(new ChunkFile(((String) e.getKey()).trim(), (String) e.getValue()));
                }
            }
        }
        if (p.files.isEmpty()) {
            return null;
        }
        return p;
    }

    static Map<String, Object> tryObject(String s) {
        try {
            Object o = Json.parse(s, 100);
            return Json.asObject(o);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    static String uuidDeterministic(String sha, String kind) {
        return UUID.nameUUIDFromBytes(("modconverter:" + sha + ":" + kind).getBytes(StandardCharsets.UTF_8)).toString();
    }

    // ------------------------------------------------------------------ base scaffolds

    static Map<String, String> scaffoldForChunk(ChunkSpec chunk, Map<String, Object> bp, AssetInfo info) {
        Map<String, String> out = new LinkedHashMap<>();
        Map<String, Object> mod = Json.asObject(bp.get("mod"));
        Map<String, Object> src = Json.asObject(bp.get("source_jar"));
        String modId = mod == null ? "mod" : Json.str(mod, "id");
        if (modId.isEmpty()) modId = "mod";
        String name = mod == null ? "mod" : Json.str(mod, "name");
        if (name.isEmpty()) name = modId;
        String sha = src == null ? "" : Json.str(src, "sha256");
        if ("A".equals(chunk.id)) {
            Map<String, Object> doc = new LinkedHashMap<>();
            doc.put("format_version", 2L);
            doc.put("header", map("name", name + " RP 보완",
                    "description", name + " Bedrock 리소스팩 보완 메타 초안. 비-AI 기본 스캐폴드이며 검토 후 사용하세요.",
                    "uuid", uuidDeterministic(sha, "rp_header"), "version", list(1L, 0L, 0L),
                    "min_engine_version", list(1L, 20L, 0L)));
            doc.put("modules", list(map("type", "resources", "uuid", uuidDeterministic(sha, "rp_module"),
                    "version", list(1L, 0L, 0L))));
            doc.put("textures", map("item", new LinkedHashMap<>(info.itemAtlas), "terrain", new LinkedHashMap<>(info.terrainAtlas)));
            if (info.packIcon) {
                doc.put("icon", "pack_icon.png");
            }
            out.put("rp/rp_manifest.json", Json.stringify(doc));
        } else if ("B".equals(chunk.id)) {
            Map<String, Object> items = new LinkedHashMap<>();
            if (info.mapping != null && info.mapping.get("items") instanceof Map) {
                items = new LinkedHashMap<>(Json.asObject(info.mapping.get("items")));
            } else {
                List<Object> bpItems = Json.asList(bp.get("items"));
                if (bpItems != null) {
                    for (Object o : bpItems) {
                        Map<String, Object> it = Json.asObject(o);
                        if (it == null) continue;
                        String jid = Json.str(it, "java_id");
                        String ident = Json.str(it, "bedrock_identifier");
                        if (ident.isEmpty()) ident = Json.str(it, "model");
                        if (!jid.isEmpty() && !ident.isEmpty()) {
                            items.put(jid, list(map("type", "definition", "model", ident, "bedrock_identifier", ident)));
                        }
                    }
                }
            }
            out.put("geyser/geyser_custom_mappings.json",
                    Json.stringify(map("format_version", 2L, "items", items, "blocks", new LinkedHashMap<>())));
        } else if ("C".equals(chunk.id)) {
            Map<String, Object> manifest = new LinkedHashMap<>();
            manifest.put("format_version", 2L);
            manifest.put("header", map("name", name + " BP Script 초안",
                    "description", name + " Bedrock @minecraft/server 기본 스캐폴드 초안(비-AI). 검토 후 사용하세요.",
                    "uuid", uuidDeterministic(sha, "bp_header"), "version", list(1L, 0L, 0L),
                    "min_engine_version", list(1L, 20L, 0L)));
            manifest.put("modules", list(map("type", "script", "language", "javascript", "entry", "scripts/main.js",
                    "uuid", uuidDeterministic(sha, "bp_script_module"), "version", list(1L, 0L, 0L))));
            manifest.put("dependencies", list(map("module_name", "@minecraft/server", "version", "1.13.0")));
            List<Object> ids = new ArrayList<>();
            List<Object> bpItems = Json.asList(bp.get("items"));
            if (bpItems != null) {
                for (Object o : bpItems) {
                    Map<String, Object> it = Json.asObject(o);
                    if (it == null) continue;
                    String id = Json.str(it, "bedrock_identifier");
                    if (id.isEmpty()) id = Json.str(it, "java_id");
                    if (!id.isEmpty() && !ids.contains(id) && ids.size() < 40) {
                        ids.add(id);
                    }
                }
            }
            String varId = modId.replaceAll("[^a-zA-Z0-9_]", "_");
            String js = "// ModConverter 비-AI 기본 스캐폴드 (초안) - 원본 모드: " + name + " (" + modId + ")\n"
                    + "// Bedrock 정식 Script API(@minecraft/server)용 기본 뼈대이며, 모드 로직을 자동 변환한 것이 아닙니다.\n"
                    + "// 검토 후 world.afterEvents / system.afterEvents 에 실제 기능을 직접 구현하세요.\n"
                    + "import { world, system } from \"@minecraft/server\";\n\n"
                    + "const MOD_ID = \"" + varId + "\";\n"
                    + "const ITEM_IDS = " + Json.stringifyCompact(ids) + ";\n\n"
                    + "system.afterEvents.scriptEventReceive.subscribe((event) => {\n"
                    + "  if (event.id === `mc:${MOD_ID}_status`) {\n"
                    + "    const player = event.sourceEntity;\n"
                    + "    if (player && typeof player.sendMessage === \"function\") {\n"
                    + "      player.sendMessage(`[${MOD_ID}] 아이템 ${ITEM_IDS.length}개 / 초안 스캐폴드 동작 중`);\n"
                    + "    }\n"
                    + "  }\n"
                    + "});\n\n"
                    + "world.afterEvents.itemUse.subscribe((event) => {\n"
                    + "  const item = event.itemStack;\n"
                    + "  if (!item) {\n"
                    + "    return;\n"
                    + "  }\n"
                    + "  // TODO: 원본 모드의 아이템 사용 로직을 Paper 브리지 명령/스코어보드 연동으로 구현하세요.\n"
                    + "  if (ITEM_IDS.includes(item.typeId)) {\n"
                    + "    event.source.sendMessage(`[${MOD_ID}] ${item.typeId} 사용 (기본 스캐폴드)`);\n"
                    + "  }\n"
                    + "});\n";
            out.put("bp/manifest.json", Json.stringify(manifest));
            out.put("bp/scripts/main.js", js);
        } else if ("E".equals(chunk.id)) {
            String rawId = modId;
            String extId = ("modbridge_" + rawId.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_")).substring(0,
                    Math.min(64, ("modbridge_" + rawId.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_")).length()));
            if (extId.isEmpty() || !Character.isLetter(extId.charAt(0))) {
                extId = "modbridge_mod";
            }
            String nameField = "ModBridge" + (rawId.replaceAll("[^A-Za-z0-9_.-]", "").isEmpty() ? "Mod" : rawId.replaceAll("[^A-Za-z0-9_.-]", ""));
            String title = rawId.isEmpty() ? "Mod" : (Character.toUpperCase(rawId.charAt(0)) + rawId.substring(1));
            String clsName = title.replaceAll("[^A-Za-z0-9]", "") + "BridgeExtension";
            String pkg = "com.geonhu.geyserext";
            StringBuilder yml = new StringBuilder();
            yml.append("# Geyser Extension 메타데이터 (Geyser 가 extensions/ 폴더의 jar 에서 extension.yml 을 찾아 로드합니다)\n")
                    .append("id: ").append(extId).append("\n")
                    .append("name: ").append(nameField).append("\n")
                    .append("main: ").append(pkg).append(".").append(clsName).append("\n")
                    .append("api: 2.9.3\n")
                    .append("version: 1.0.0\n")
                    .append("authors:\n")
                    .append("  - ModConverter\n");
            StringBuilder regs = new StringBuilder();
            List<Object> bpItems = Json.asList(bp.get("items"));
            int count = 0;
            if (bpItems != null) {
                for (Object o : bpItems) {
                    if (count >= 64) break;
                    Map<String, Object> it = Json.asObject(o);
                    if (it == null) continue;
                    String jid = Json.str(it, "java_id").trim();
                    if (jid.isEmpty()) continue;
                    String bid = Json.str(it, "bedrock_identifier").trim();
                    if (bid.isEmpty()) bid = Json.str(it, "model").trim();
                    if (bid.isEmpty()) bid = normalizeBedrockId(jid);
                    if (bid.isEmpty()) bid = jid.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
                    String disp = Json.str(it, "display_name").trim().isEmpty() ? jid : Json.str(it, "display_name").trim();
                    String escDisp = disp.replace("\\", "\\\\").replace("\"", "\\\"");
                    String escJid = jid.replace("\\", "\\\\").replace("\"", "\\\"");
                    String escBid = bid.replace("\\", "\\\\").replace("\"", "\\\"");
                    String trans = ("item." + jid.replace(":", ".")).replace("\\", "\\\\").replace("\"", "\\\"");
                    regs.append("        // TODO: javaId(").append(count).append(")는 모드 아이템 등록 ID(BuiltInRegistries.ITEM.getId)로 맞추세요.\n")
                            .append("        event.register(NonVanillaCustomItemDefinition.builder(\n")
                            .append("                Identifier.of(\"").append(escJid).append("\"),\n")
                            .append("                Identifier.of(\"").append(escBid).append("\"),\n")
                            .append("                ").append(count).append(")\n")
                            .append("                .displayName(\"").append(escDisp).append("\")\n")
                            .append("                .translationString(\"").append(trans).append("\")\n")
                            .append("                .build());\n");
                    count++;
                }
            }
            if (count == 0) {
                regs.append("        // TODO: 블루프린트에 아이템이 없어 예시 등록만 넣었습니다. 실제 아이템으로 바꾸세요.\n")
                        .append("        event.register(NonVanillaCustomItemDefinition.builder(\n")
                        .append("                Identifier.of(\"").append(extId).append(":example_item\"),\n")
                        .append("                Identifier.of(\"").append(extId).append("_example_item\"),\n")
                        .append("                0)\n")
                        .append("                .displayName(\"Example Item\")\n")
                        .append("                .translationString(\"item.").append(extId).append(".example_item\")\n")
                        .append("                .build());\n");
            }
            String safeName = name.replace("*/", "*");
            String safeId = modId.replace("*/", "*");
            String java = "package " + pkg + ";\n\n"
                    + "import org.geysermc.event.subscribe.Subscribe;\n"
                    + "import org.geysermc.geyser.api.event.lifecycle.GeyserDefineCustomItemsEvent;\n"
                    + "import org.geysermc.geyser.api.extension.Extension;\n"
                    + "import org.geysermc.geyser.api.item.custom.v2.NonVanillaCustomItemDefinition;\n"
                    + "import org.geysermc.geyser.api.util.Identifier;\n\n"
                    + "/**\n"
                    + " * ModConverter 비-AI 기본 스캐폴드 (초안) — Geyser Extension.\n"
                    + " * 원본 모드: " + safeName + " (" + safeId + ")\n"
                    + " * 비-바닐라(모드) 아이템은 JSON custom_mappings 가 아니라 이 이벤트(GeyserDefineCustomItemsEvent)에서\n"
                    + " * NonVanillaCustomItemDefinition 으로 등록합니다(공식 Geyser API 2.9.3+ / 권장 Geyser 2.11.0+).\n"
                    + " * 빌드에는 Geyser API 의존성(org.geysermc.geyser:api)이 필요하며, 완성 jar 를\n"
                    + " * plugins/Geyser-Spigot/extensions/ 폴더에 넣으면 Geyser 시작 시 로드됩니다.\n"
                    + " */\n"
                    + "public class " + clsName + " implements Extension {\n\n"
                    + "    @Subscribe\n"
                    + "    public void onDefineCustomItems(GeyserDefineCustomItemsEvent event) {\n"
                    + regs
                    + "    }\n"
                    + "}\n";
            out.put("geyser_ext/extension.yml", yml.toString());
            out.put("geyser_ext/src/main/java/com/geonhu/geyserext/" + clsName + ".java", java);
        } else {
            String yml = "name: ModBridgeDraft\n"
                    + "version: 0.1.0\n"
                    + "main: com.geonhu.bridge.BridgePlugin\n"
                    + "api-version: '1.20'\n"
                    + "author: ModConverter\n"
                    + "description: ModConverter 재구현 초안용 Paper 크로스플레이 브리지 플러그인 (비-AI 기본 스캐폴드, 미검증)\n"
                    + "commands:\n"
                    + "  modbridge:\n"
                    + "    description: 모드 재구현 브리지 상태 확인 (초안)\n"
                    + "    usage: /modbridge\n"
                    + "    permission: modconverter.admin\n"
                    + "permissions:\n"
                    + "  modconverter.admin:\n"
                    + "    description: ModConverter 브리지 명령 사용\n"
                    + "    default: op\n";
            String safeName = name.replace("*/", "*");
            String safeId = modId.replace("*/", "*");
            String java = "package com.geonhu.bridge;\n\n"
                    + "import org.bukkit.plugin.java.JavaPlugin;\n\n"
                    + "/**\n"
                    + " * ModConverter 비-AI 기본 스캐폴드 (초안) - 원본 모드: " + safeName + " (" + safeId + ")\n"
                    + " * PaperMC 서버에서 Bedrock(Geyser) 플레이어와 연동하기 위한 브리지 플러그인 뼈대입니다.\n"
                    + " * 원본 모드 로직을 자동 변환한 것이 아니므로 반드시 직접 검토·구현하세요.\n"
                    + " */\n"
                    + "public final class BridgePlugin extends JavaPlugin {\n"
                    + "    @Override\n"
                    + "    public void onEnable() {\n"
                    + "        getLogger().info(\"ModBridgeDraft 초안 활성화 - TODO: 원본 모드 로직을 Paper API 이벤트/커맨드로 재구현하세요.\");\n"
                    + "    }\n\n"
                    + "    @Override\n"
                    + "    public void onDisable() {\n"
                    + "        getLogger().info(\"ModBridgeDraft 초안 비활성화\");\n"
                    + "    }\n"
                    + "}\n";
            out.put("paper_bridge/plugin.yml", yml);
            out.put("paper_bridge/src/main/java/com/geonhu/bridge/BridgePlugin.java", java);
        }
        return out;
    }

    // ------------------------------------------------------------------ validation

    static boolean isVersionList(Object v) {
        if (!(v instanceof List)) {
            return false;
        }
        List<?> l = (List<?>) v;
        if (l.size() != 3) {
            return false;
        }
        for (Object x : l) {
            if (!(x instanceof Number)) {
                return false;
            }
            double d = ((Number) x).doubleValue();
            if (d < 0 || d != Math.rint(d)) {
                return false;
            }
        }
        return true;
    }

    static boolean textureExistsInRp(Path rpDir, String texPath) {
        String rel = texPath.replace('\\', '/');
        while (rel.startsWith("/")) {
            rel = rel.substring(1);
        }
        int dot = rel.lastIndexOf('.');
        String base = dot > rel.lastIndexOf('/') ? rel.substring(0, dot) : rel;
        for (String ext : TEXTURE_EXTS) {
            if (Files.isRegularFile(rpDir.resolve((base + ext).replace("/", java.io.File.separator)))) {
                return true;
            }
        }
        return false;
    }

    static String normalizeKeyForMatch(String raw) {
        return raw == null ? "" : raw.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_.:-]+", "_");
    }

    static ValResult validateRpManifest(String content, AssetInfo info, Path filesRoot) {
        List<String> errs = new ArrayList<>();
        Map<String, Object> doc;
        try {
            doc = Json.asObject(Json.parse(content, 100));
        } catch (RuntimeException ex) {
            return new ValResult(strs("JSON 파싱 오류: " + ex.getClass().getSimpleName()), "json");
        }
        if (doc == null) {
            return new ValResult(strs("rp_manifest.json 최상위가 JSON 객체가 아닙니다"), "json");
        }
        if (!(doc.get("format_version") instanceof Number) || ((Number) doc.get("format_version")).intValue() != 2) {
            errs.add("format_version 은 2 여야 합니다.");
        }
        Map<String, Object> header = Json.asObject(doc.get("header"));
        if (header == null) {
            errs.add("header 객체가 없습니다.");
        } else {
            if (Json.str(header, "name").trim().isEmpty()) errs.add("header.name 이 비어 있습니다.");
            if (Json.str(header, "description").trim().isEmpty()) errs.add("header.description 이 비어 있습니다.");
            if (!UUID_RE.matcher(Json.str(header, "uuid")).matches()) errs.add("header.uuid 가 UUID 형식이 아닙니다.");
            if (header.get("version") != null && !isVersionList(header.get("version"))) errs.add("header.version 이 [정수,정수,정수] 형식이 아닙니다.");
        }
        List<Object> modules = Json.asList(doc.get("modules"));
        if (modules == null || modules.isEmpty()) {
            errs.add("modules 배열이 비어 있습니다.");
        } else {
            boolean seenRes = false;
            for (Object mo : modules) {
                Map<String, Object> m = Json.asObject(mo);
                if (m == null) {
                    errs.add("modules 항목이 객체가 아닙니다.");
                    continue;
                }
                if ("resources".equals(Json.str(m, "type"))) seenRes = true;
                if (!UUID_RE.matcher(Json.str(m, "uuid")).matches()) errs.add("modules[].uuid 가 UUID 형식이 아닙니다.");
                if (m.get("version") != null && !isVersionList(m.get("version"))) errs.add("modules[].version 이 [정수,정수,정수] 형식이 아닙니다.");
            }
            if (!seenRes) errs.add("modules 에 type=resources 모듈이 없습니다.");
        }
        Map<String, Object> textures = Json.asObject(doc.get("textures"));
        if (textures == null) {
            errs.add("textures 객체(item/terrain 매핑)가 없습니다.");
        } else {
            for (String group : new String[]{"item", "terrain"}) {
                Object gObj = textures.get(group);
                if (gObj == null) continue;
                Map<String, Object> g = Json.asObject(gObj);
                if (g == null) {
                    errs.add("textures." + group + " 는 객체여야 합니다.");
                    continue;
                }
                int n = 0;
                for (Map.Entry<String, Object> e : g.entrySet()) {
                    if (n++ >= 200) break;
                    if (!(e.getValue() instanceof String)) {
                        errs.add("textures." + group + "." + e.getKey() + " 경로가 문자열이 아닙니다.");
                        continue;
                    }
                    String path = (String) e.getValue();
                    if (!path.startsWith("textures/") || path.startsWith("/") || ("/" + path + "/").contains("/../")) {
                        errs.add("textures." + group + "." + e.getKey() + " 경로가 안전한 'textures/...' 형식이 아닙니다: " + cut(path, 80));
                        continue;
                    }
                    String norm = path.contains(".") && path.lastIndexOf('.') > path.lastIndexOf('/') ? path.substring(0, path.lastIndexOf('.')) : path;
                    if (!info.textureFileSet.contains(norm) && !textureExistsInRp(info.rpDir, path)) {
                        errs.add("텍스처 경로가 존재하지 않습니다: " + path + " (키 " + e.getKey() + ")");
                    }
                }
            }
        }
        String icon = Json.str(doc, "icon");
        if (doc.containsKey("icon") && doc.get("icon") != null) {
            if (icon.contains("..") || icon.startsWith("/")) {
                errs.add("icon 경로가 안전하지 않습니다.");
            } else if (!Files.isRegularFile(info.rpDir.resolve(icon.replace("/", java.io.File.separator)))
                    && !Files.isRegularFile(filesRoot.resolve("rp").resolve(icon.replace("/", java.io.File.separator)))) {
                errs.add("icon 파일이 rp 폴더에 없습니다: " + icon);
            }
        }
        return new ValResult(errs, "json+schema+texture");
    }

    static String cut(String s, int n) {
        if (s == null) return "";
        return s.length() <= n ? s : s.substring(0, n);
    }

    static ValResult validateGeyserMapping(String content, Map<String, Object> bp, AssetInfo info) {
        List<String> errs = new ArrayList<>();
        Map<String, Object> doc;
        try {
            doc = Json.asObject(Json.parse(content, 100));
        } catch (RuntimeException ex) {
            return new ValResult(strs("JSON 파싱 오류: " + ex.getClass().getSimpleName()), "json");
        }
        if (doc == null) {
            return new ValResult(strs("geyser_custom_mappings.json 최상위가 JSON 객체가 아닙니다"), "json");
        }
        if (!(doc.get("format_version") instanceof Number) || ((Number) doc.get("format_version")).intValue() != 2) {
            errs.add("format_version 은 2 (Geyser v2 매핑)여야 합니다.");
        }
        Map<String, Object> items = Json.asObject(doc.get("items"));
        if (items == null) {
            errs.add("items 객체가 없습니다.");
            items = new LinkedHashMap<>();
        }
        Set<String> atlasKeys = new LinkedHashSet<>();
        for (String k : info.itemAtlas.keySet()) {
            atlasKeys.add(normalizeKeyForMatch(k));
        }
        Set<String> bpIdents = new LinkedHashSet<>();
        Set<String> bpIcons = new LinkedHashSet<>();
        List<Object> bpItems = Json.asList(bp.get("items"));
        if (bpItems != null) {
            for (Object o : bpItems) {
                Map<String, Object> it = Json.asObject(o);
                if (it == null) continue;
                bpIdents.add(normalizeKeyForMatch(Json.str(it, "bedrock_identifier")));
                bpIcons.add(Json.str(it, "icon_texture"));
            }
        }
        Set<String> fileLeafs = new LinkedHashSet<>();
        for (String f : info.textureFileSet) {
            int sl = f.lastIndexOf('/');
            fileLeafs.add(normalizeKeyForMatch(sl >= 0 ? f.substring(sl + 1) : f));
        }
        int n = 0;
        for (Map.Entry<String, Object> e : items.entrySet()) {
            if (n++ >= 200) break;
            String javaId = e.getKey();
            if (!javaId.contains(":")) {
                errs.add("items 키가 'namespace:id' 형식이 아닙니다: " + cut(javaId, 60));
            }
            List<Object> defs = Json.asList(e.getValue());
            if (defs == null || defs.isEmpty()) {
                errs.add("items['" + cut(javaId, 60) + "'] 정의 목록이 비어 있습니다.");
                continue;
            }
            for (int i = 0; i < defs.size() && i < 5; i++) {
                Map<String, Object> d = Json.asObject(defs.get(i));
                if (d == null) {
                    errs.add("items['" + cut(javaId, 60) + "'] 정의가 객체가 아닙니다.");
                    continue;
                }
                String model = Json.str(d, "model");
                if (model.isEmpty()) model = Json.str(d, "bedrock_identifier");
                if (model.isEmpty() || !BEDROCK_ID_RE.matcher(model).matches()) {
                    errs.add("items['" + cut(javaId, 60) + "'] model/bedrock_identifier 가 비었거나 허용 문자([a-z0-9_.:-])가 아닙니다: " + cut(model, 60));
                    continue;
                }
                String norm = normalizeKeyForMatch(model);
                boolean linked = atlasKeys.contains(norm) || bpIdents.contains(norm) || fileLeafs.contains(norm);
                if (!linked) {
                    for (String p : bpIcons) {
                        if (normalizeKeyForMatch(p).contains(norm)) {
                            linked = true;
                            break;
                        }
                    }
                }
                if (!linked && (!atlasKeys.isEmpty() || !bpIdents.isEmpty())) {
                    errs.add("매핑 모델 '" + model + "' 에 대응하는 텍스처/아이템을 찾을 수 없습니다.");
                }
            }
        }
        if (doc.get("blocks") != null && Json.asObject(doc.get("blocks")) == null) {
            errs.add("blocks 는 객체여야 합니다.");
        }
        return new ValResult(errs, "json+schema+texture");
    }

    static ValResult validateBpManifest(String content, Path filesRoot) {
        List<String> errs = new ArrayList<>();
        Map<String, Object> doc;
        try {
            doc = Json.asObject(Json.parse(content, 100));
        } catch (RuntimeException ex) {
            return new ValResult(strs("JSON 파싱 오류: " + ex.getClass().getSimpleName()), "json");
        }
        if (doc == null) {
            return new ValResult(strs("bp/manifest.json 최상위가 JSON 객체가 아닙니다"), "json");
        }
        if (!(doc.get("format_version") instanceof Number) || ((Number) doc.get("format_version")).intValue() != 2) {
            errs.add("format_version 은 2 여야 합니다.");
        }
        String headerUuid = null;
        Map<String, Object> header = Json.asObject(doc.get("header"));
        if (header == null) {
            errs.add("header 객체가 없습니다.");
        } else {
            headerUuid = Json.str(header, "uuid");
            if (!UUID_RE.matcher(headerUuid).matches()) errs.add("header.uuid 가 UUID 형식이 아닙니다.");
            if (Json.str(header, "name").trim().isEmpty()) errs.add("header.name 이 비어 있습니다.");
            if (Json.str(header, "description").trim().isEmpty()) errs.add("header.description 이 비어 있습니다.");
            if (header.get("version") != null && !isVersionList(header.get("version"))) errs.add("header.version 이 [정수,정수,정수] 형식이 아닙니다.");
        }
        List<Object> modules = Json.asList(doc.get("modules"));
        String scriptEntry = null;
        String scriptUuid = null;
        if (modules == null || modules.isEmpty()) {
            errs.add("modules 배열이 비어 있습니다.");
        } else {
            for (Object mo : modules) {
                Map<String, Object> m = Json.asObject(mo);
                if (m == null) {
                    errs.add("modules 항목이 객체가 아닙니다.");
                    continue;
                }
                if (m.get("uuid") != null && !UUID_RE.matcher(Json.str(m, "uuid")).matches()) {
                    errs.add("modules[].uuid 가 UUID 형식이 아닙니다.");
                }
                if ("script".equals(Json.str(m, "type"))) {
                    scriptEntry = Json.str(m, "entry");
                    scriptUuid = Json.str(m, "uuid");
                    if (!"javascript".equals(Json.str(m, "language"))) errs.add("script 모듈의 language 는 javascript 여야 합니다.");
                    if (scriptEntry.isEmpty() || !scriptEntry.endsWith(".js") || scriptEntry.contains("..")) {
                        errs.add("script 모듈의 entry 가 안전한 .js 경로가 아닙니다.");
                    }
                }
            }
            if (scriptEntry == null) errs.add("type=script 모듈이 없습니다.");
        }
        if (scriptUuid != null && !scriptUuid.isEmpty() && scriptUuid.equals(headerUuid)) {
            errs.add("header.uuid 와 script 모듈 uuid 가 같습니다(달라야 합니다).");
        }
        List<Object> deps = Json.asList(doc.get("dependencies"));
        boolean hasDep = false;
        if (deps != null) {
            for (Object d : deps) {
                Map<String, Object> dm = Json.asObject(d);
                if (dm != null && "@minecraft/server".equals(Json.str(dm, "module_name")) && !Json.str(dm, "version").isEmpty()) {
                    hasDep = true;
                    break;
                }
            }
        }
        if (!hasDep) errs.add("dependencies 에 @minecraft/server 모듈(version 포함)이 없습니다.");
        if (scriptEntry != null && !scriptEntry.isEmpty()) {
            Path cand = filesRoot.resolve("bp").resolve(scriptEntry.replace("/", java.io.File.separator));
            if (!Files.isRegularFile(cand)) {
                errs.add("script entry 파일이 없습니다: bp/" + scriptEntry);
            }
        }
        return new ValResult(errs, "json+manifest+uuid+dependency");
    }

    static final class LexOut {
        final String code;
        final List<String> errors;

        LexOut(String code, List<String> errors) {
            this.code = code;
            this.errors = errors;
        }
    }

    /** JS/Java 공용 어휘 검사: 주석/문자열 내용을 공백으로 치환하고 문자열 이탈 오류를 모읍니다. */
    static LexOut stripLexical(String text) {
        StringBuilder out = new StringBuilder();
        List<String> errors = new ArrayList<>();
        int i = 0, n = text.length(), line = 1;
        String state = null;
        while (i < n) {
            char ch = text.charAt(i);
            char nxt = i + 1 < n ? text.charAt(i + 1) : '\0';
            if (ch == '\n') line++;
            if (state != null && (state.equals("'") || state.equals("\"") || state.equals("`"))) {
                if (ch == '\\') {
                    if (i + 1 >= n) {
                        errors.add("줄 " + line + ": 문자열 끝의 이스케이프가 잘렸습니다.");
                        break;
                    }
                    out.append("  ");
                    i += 2;
                    continue;
                }
                if (state.charAt(0) == ch) {
                    state = null;
                    out.append(ch);
                } else if (ch == '\n' && !state.equals("`")) {
                    errors.add("줄 " + line + ": 문자열이 닫히지 않았습니다.");
                    out.append("\n");
                    state = null;
                    i++;
                    continue;
                } else {
                    out.append(ch == '\n' ? '\n' : ' ');
                }
                i++;
                continue;
            }
            if ("//".equals(state)) {
                if (ch == '\n') {
                    state = null;
                    out.append("\n");
                } else {
                    out.append(' ');
                }
                i++;
                continue;
            }
            if ("/*".equals(state)) {
                if (ch == '*' && nxt == '/') {
                    state = null;
                    out.append("  ");
                    i += 2;
                    continue;
                }
                out.append(ch == '\n' ? '\n' : ' ');
                i++;
                continue;
            }
            if (ch == '\'' || ch == '"' || ch == '`') {
                state = String.valueOf(ch);
                out.append(ch);
                i++;
                continue;
            }
            if (ch == '/' && nxt == '/') {
                state = "//";
                out.append("  ");
                i += 2;
                continue;
            }
            if (ch == '/' && nxt == '*') {
                state = "/*";
                out.append("  ");
                i += 2;
                continue;
            }
            out.append(ch);
            i++;
        }
        if (state != null && (state.equals("'") || state.equals("\"") || state.equals("`"))) {
            errors.add("파일 끝까지 문자열이 닫히지 않았습니다.");
        }
        if ("/*".equals(state)) {
            errors.add("블록 주석이 닫히지 않았습니다.");
        }
        return new LexOut(out.toString(), errors);
    }

    static List<String> staticJsCheck(String text) {
        LexOut lex = stripLexical(text);
        List<String> errors = new ArrayList<>(lex.errors);
        String code = lex.code;
        List<Character> stack = new ArrayList<>();
        List<Integer> stackLine = new ArrayList<>();
        int line = 1;
        for (int i = 0; i < code.length(); i++) {
            char ch = code.charAt(i);
            if (ch == '\n') line++;
            else if (ch == '(' || ch == '[' || ch == '{') {
                stack.add(ch);
                stackLine.add(line);
            } else if (ch == ')' || ch == ']' || ch == '}') {
                char want = ch == ')' ? '(' : (ch == ']' ? '[' : '{');
                if (stack.isEmpty() || stack.get(stack.size() - 1) != want) {
                    errors.add("괄호 불일치: '" + ch + "' (줄 " + line + ")");
                } else {
                    stack.remove(stack.size() - 1);
                    stackLine.remove(stackLine.size() - 1);
                }
            }
        }
        for (int i = 0; i < stack.size() && i < 5; i++) {
            errors.add("괄호 '" + stack.get(i) + "' 가 닫히지 않았습니다(줄 " + stackLine.get(i) + ")");
        }
        Matcher exAll = Pattern.compile("\\bexport\\b").matcher(code);
        int exports = 0;
        while (exAll.find()) exports++;
        Matcher exOk = Pattern.compile("\\bexport\\s+(?:default\\s+|async\\s+)?(?:function|class|const|let|var|\\{|\\*)").matcher(code);
        int validExports = 0;
        while (exOk.find()) validExports++;
        if (exports != validExports) {
            errors.add("export 구문 형식 오류(" + exports + "개 중 " + validExports + "개만 유효한 export 문)");
        }
        Matcher imp = Pattern.compile("^[ \\t]*import\\s+([^\\n]+)$", Pattern.MULTILINE).matcher(code);
        while (imp.find()) {
            String stmt = imp.group(1).trim();
            if (stmt.matches("^['\"][^'\"]+['\"]\\s*;?$")) {
                continue;
            }
            if (!Pattern.compile("\\bfrom\\s+['\"][^'\"]+['\"]\\s*;?$").matcher(stmt).find()) {
                errors.add("import 구문 형식 오류: " + cut(stmt, 60));
            }
        }
        return errors;
    }

    static ValResult jsSyntaxCheck(String text) {
        String node = findOnPath("node");
        if (node != null) {
            Path tmp = null;
            try {
                tmp = Files.createTempFile("mc_js_check_", ".mjs");
                Files.writeString(tmp, text, StandardCharsets.UTF_8);
                ProcessBuilder pb = new ProcessBuilder(node, "--check", tmp.toString());
                pb.redirectErrorStream(true);
                Process proc = pb.start();
                byte[] outBytes;
                try (InputStream in = proc.getInputStream()) {
                    outBytes = in.readAllBytes();
                }
                boolean done = proc.waitFor(20, java.util.concurrent.TimeUnit.SECONDS);
                if (!done) {
                    proc.destroyForcibly();
                } else if (proc.exitValue() == 0) {
                    return new ValResult(new ArrayList<>(), "js:node-check");
                } else {
                    String raw = new String(outBytes, StandardCharsets.UTF_8).trim();
                    String[] lines = raw.split("\\r?\\n");
                    StringBuilder sb = new StringBuilder();
                    for (int i = 0; i < lines.length && i < 4; i++) {
                        if (sb.length() > 0) sb.append(" / ");
                        sb.append(lines[i].trim());
                    }
                    return new ValResult(strs("node --check 구문 오류: " + cut(sb.toString(), 600)), "js:node-check");
                }
            } catch (IOException | InterruptedException | RuntimeException ex) {
                if (ex instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
            } finally {
                if (tmp != null) {
                    try {
                        Files.deleteIfExists(tmp);
                    } catch (IOException ignored) {
                    }
                }
            }
        }
        return new ValResult(staticJsCheck(text), "js:static");
    }

    static String findOnPath(String exe) {
        String pathEnv = System.getenv("PATH");
        if (pathEnv == null) {
            return null;
        }
        for (String dir : pathEnv.split(java.io.File.pathSeparator)) {
            try {
                Path p = Path.of(dir, exe);
                if (Files.isExecutable(p)) {
                    return p.toString();
                }
                Path pWin = Path.of(dir, exe + ".exe");
                if (Files.isExecutable(pWin)) {
                    return pWin.toString();
                }
            } catch (RuntimeException ignored) {
            }
        }
        return null;
    }

    static ValResult staticJavaCheck(String text, String path) {
        List<String> errors = new ArrayList<>();
        LexOut lex = stripLexical(text);
        for (String e : lex.errors) {
            errors.add("Java " + e);
        }
        List<Character> stack = new ArrayList<>();
        List<Integer> lines = new ArrayList<>();
        int line = 1;
        for (char ch : lex.code.toCharArray()) {
            if (ch == '\n') line++;
            else if (ch == '(' || ch == '[' || ch == '{') {
                stack.add(ch);
                lines.add(line);
            } else if (ch == ')' || ch == ']' || ch == '}') {
                char want = ch == ')' ? '(' : (ch == ']' ? '[' : '{');
                if (stack.isEmpty() || stack.get(stack.size() - 1) != want) {
                    errors.add("Java 괄호 불일치: '" + ch + "' (줄 " + line + ")");
                } else {
                    stack.remove(stack.size() - 1);
                    lines.remove(lines.size() - 1);
                }
            }
        }
        for (int i = 0; i < stack.size() && i < 5; i++) {
            errors.add("Java 괄호 '" + stack.get(i) + "' 가 닫히지 않았습니다(줄 " + lines.get(i) + ")");
        }
        if (!Pattern.compile("^\\s*package\\s+[A-Za-z0-9_.]+\\s*;", Pattern.MULTILINE).matcher(text).find()) {
            errors.add("Java package 선언이 없습니다.");
        }
        String base = path;
        int sl = base.lastIndexOf('/');
        if (sl >= 0) base = base.substring(sl + 1);
        if (base.endsWith(".java")) base = base.substring(0, base.length() - 5);
        if (!Pattern.compile("\\b(class|interface|enum|record)\\s+" + Pattern.quote(base) + "\\b").matcher(lex.code).find()) {
            errors.add("파일 이름(" + base + ".java)과 같은 클래스 선언이 없습니다.");
        }
        return new ValResult(errors, "java:static");
    }

    static List<String> validatePluginYml(String content, Path filesRoot) {
        List<String> errs = new ArrayList<>();
        Map<String, String> kv = new LinkedHashMap<>();
        for (String ln : content.split("\\r?\\n")) {
            Matcher m = Pattern.compile("^([A-Za-z0-9_-]+)\\s*:\\s*(.+?)\\s*$").matcher(ln);
            if (m.matches() && !kv.containsKey(m.group(1))) {
                String v = m.group(2).trim();
                if (v.length() >= 2 && (v.startsWith("'") && v.endsWith("'") || v.startsWith("\"") && v.endsWith("\""))) {
                    v = v.substring(1, v.length() - 1);
                }
                kv.put(m.group(1), v);
            }
        }
        for (String req : new String[]{"name", "version", "main", "api-version"}) {
            if (kv.getOrDefault(req, "").isEmpty()) {
                errs.add("plugin.yml 필수 키 누락: " + req);
            }
        }
        String main = kv.getOrDefault("main", "");
        if (!main.isEmpty()) {
            int dot = main.lastIndexOf('.');
            if (dot <= 0 || dot == main.length() - 1) {
                errs.add("plugin.yml main 은 '패키지.클래스' 형식이어야 합니다.");
            } else {
                String pkg = main.substring(0, dot);
                String cls = main.substring(dot + 1);
                String javaRel = "paper_bridge/src/main/java/" + pkg.replace('.', '/') + "/" + cls + ".java";
                Path jp = filesRoot.resolve(javaRel.replace("/", java.io.File.separator));
                if (!Files.isRegularFile(jp)) {
                    errs.add("plugin.yml main 클래스 파일이 없습니다: " + javaRel);
                } else {
                    String jt = readText(jp);
                    if (!jt.contains("package " + pkg + ";")) {
                        errs.add("Java 파일 package 가 plugin.yml main 과 일치하지 않습니다.");
                    }
                }
            }
        }
        return errs;
    }

    static Map<String, String> parseSimpleYamlKv(String content) {
        Map<String, String> kv = new LinkedHashMap<>();
        if (content == null) return kv;
        for (String ln : content.split("\r?\n")) {
            if (ln.startsWith(" ") || ln.startsWith("\t") || ln.startsWith("#")) continue;
            Matcher m = Pattern.compile("^([A-Za-z0-9_-]+)\\s*:\\s*(.+?)\\s*$").matcher(ln);
            if (m.matches() && !kv.containsKey(m.group(1))) {
                String v = m.group(2).trim();
                if (v.length() >= 2 && (v.startsWith("\"") && v.endsWith("\"") || v.startsWith("'") && v.endsWith("'"))) {
                    v = v.substring(1, v.length() - 1);
                }
                kv.put(m.group(1), v);
            }
        }
        return kv;
    }

    static final Pattern GEYSER_EXT_ID_RE = Pattern.compile("^[a-z][a-z0-9-_]{0,63}$");
    static final Pattern GEYSER_EXT_NAME_RE = Pattern.compile("^[A-Za-z_.-]+$");
    static final Pattern GEYSER_EXT_API_RE = Pattern.compile("^\\d+\\.\\d+\\.\\d+$");

    static List<String> validateExtensionYml(String content, Path filesRoot) {
        List<String> errs = new ArrayList<>();
        if (content.contains("\t")) {
            errs.add("YAML 에 탭 문자가 있습니다(공백으로 바꾸세요).");
        }
        Map<String, String> kv = parseSimpleYamlKv(content);
        for (String req : new String[]{"id", "name", "main", "api", "version"}) {
            if (kv.getOrDefault(req, "").isEmpty()) {
                errs.add("extension.yml 필수 키 누락: " + req);
            }
        }
        if (!kv.getOrDefault("id", "").isEmpty() && !GEYSER_EXT_ID_RE.matcher(kv.get("id")).matches()) {
            errs.add("extension.yml id 형식 오류: 소문자로 시작하는 [a-z0-9-_] 64자 이하 (예: modbridge_aimod)");
        }
        if (!kv.getOrDefault("name", "").isEmpty() && !GEYSER_EXT_NAME_RE.matcher(kv.get("name")).matches()) {
            errs.add("extension.yml name 형식 오류: 영문/숫자/_.- 만 사용 (예: ModBridgeAimod)");
        }
        if (!kv.getOrDefault("api", "").isEmpty() && !GEYSER_EXT_API_RE.matcher(kv.get("api")).matches()) {
            errs.add("extension.yml api 형식 오류: x.y.z (예: 2.9.3)");
        }
        String main = kv.getOrDefault("main", "");
        if (!main.isEmpty()) {
            int dot = main.lastIndexOf('.');
            if (dot <= 0 || dot == main.length() - 1) {
                errs.add("extension.yml main 은 '패키지.클래스' 형식이어야 합니다.");
            } else {
                String pkg = main.substring(0, dot);
                String cls = main.substring(dot + 1);
                String javaRel = "geyser_ext/src/main/java/" + pkg.replace('.', '/') + "/" + cls + ".java";
                Path jp = filesRoot.resolve(javaRel.replace("/", java.io.File.separator));
                if (!Files.isRegularFile(jp)) {
                    errs.add("extension.yml main 클래스 파일이 없습니다: " + javaRel);
                } else {
                    String jt = readText(jp);
                    if (!jt.contains("package " + pkg + ";")) {
                        errs.add("Java 파일 package 가 extension.yml main 과 일치하지 않습니다.");
                    }
                    if (!Pattern.compile("\\bclass\\s+" + Pattern.quote(cls) + "\\b").matcher(jt).find()) {
                        errs.add("Java 파일에 클래스 선언 " + cls + " 이 없습니다.");
                    }
                }
            }
        }
        return errs;
    }

    static List<String> validateGeyserExtJava(String content, String relPath) {
        List<String> errs = new ArrayList<>(staticJavaCheck(content, relPath).errors);
        String flat = content == null ? "" : content.replaceAll("\\s+", " ");
        if (!flat.contains("implements Extension")) {
            errs.add("Geyser Extension 클래스는 'implements Extension' 이어야 합니다.");
        }
        if (!content.contains("GeyserDefineCustomItemsEvent")
                || !content.contains("org.geysermc.geyser.api.event.lifecycle.GeyserDefineCustomItemsEvent")) {
            errs.add("GeyserDefineCustomItemsEvent import/사용이 필요합니다(아이템 등록은 Geyser 시작 시 이 이벤트에서 수행).");
        }
        if (!content.contains("@Subscribe") || !content.contains("org.geysermc.event.subscribe.Subscribe")) {
            errs.add("이벤트 메서드에는 @Subscribe (org.geysermc.event.subscribe.Subscribe) 가 필요합니다.");
        }
        if (!content.contains("NonVanillaCustomItemDefinition")
                || !content.contains("org.geysermc.geyser.api.item.custom.v2.NonVanillaCustomItemDefinition")) {
            errs.add("비-바닐라(모드) 아이템은 NonVanillaCustomItemDefinition 으로 등록해야 합니다.");
        }
        if (!content.contains("Identifier.of(") || !content.contains("org.geysermc.geyser.api.util.Identifier")) {
            errs.add("아이템 식별자에 Identifier.of(\"namespace:item\") 를 사용하고 Identifier 를 import 하세요.");
        }
        if (!content.contains("event.register(")) {
            errs.add("event.register(...) 호출이 없습니다.");
        }
        return errs;
    }

    static ValResult validateChunkFile(String chunkId, String relPath, String content, Map<String, Object> bp,
                                       AssetInfo info, Path filesRoot) {
        if (content == null || content.trim().isEmpty()) {
            return new ValResult(strs("파일 내용이 비어 있습니다."), "content");
        }
        if ("rp/rp_manifest.json".equals(relPath)) {
            return validateRpManifest(content, info, filesRoot);
        }
        if ("geyser/geyser_custom_mappings.json".equals(relPath)) {
            return validateGeyserMapping(content, bp, info);
        }
        if ("geyser_ext/extension.yml".equals(relPath)) {
            return new ValResult(validateExtensionYml(content, filesRoot), "yaml+extension-schema+main-class");
        }
        if (relPath.startsWith("geyser_ext/") && relPath.toLowerCase(Locale.ROOT).endsWith(".java")) {
            return new ValResult(validateGeyserExtJava(content, relPath), "java:geyser-extension");
        }
        if ("bp/manifest.json".equals(relPath)) {
            return validateBpManifest(content, filesRoot);
        }
        if ("paper_bridge/plugin.yml".equals(relPath)) {
            return new ValResult(validatePluginYml(content, filesRoot), "yaml+schema+main-class");
        }
        String low = relPath.toLowerCase(Locale.ROOT);
        if (low.endsWith(".json")) {
            try {
                Object o = Json.parse(content, 100);
                if (Json.asObject(o) == null) {
                    return new ValResult(strs("JSON 최상위가 객체가 아닙니다."), "json");
                }
            } catch (RuntimeException ex) {
                return new ValResult(strs("JSON 파싱 오류: " + ex.getClass().getSimpleName()), "json");
            }
            return new ValResult(new ArrayList<>(), "json");
        }
        if (low.endsWith(".js") || low.endsWith(".mjs")) {
            return jsSyntaxCheck(content);
        }
        if (low.endsWith(".java")) {
            return staticJavaCheck(content, relPath);
        }
        if (low.endsWith(".yml") || low.endsWith(".yaml")) {
            if (content.contains("\t")) {
                return new ValResult(strs("YAML 에 탭 문자가 있습니다(공백으로 바꾸세요)."), "yaml");
            }
            return new ValResult(new ArrayList<>(), "yaml");
        }
        return new ValResult(new ArrayList<>(), "text");
    }

    static boolean chunkPathAllowed(ChunkSpec chunk, String relPath) {
        if (relPath == null || relPath.isEmpty()) {
            return false;
        }
        String np = relPath.replace('\\', '/');
        if (np.startsWith("/")) {
            return false;
        }
        for (String seg : np.split("/")) {
            if ("..".equals(seg)) {
                return false;
            }
        }
        for (String pref : chunk.prefixes) {
            if (np.startsWith(pref)) {
                return true;
            }
        }
        return false;
    }

    /** 공통 안전 경로 검증 후 filesRoot 아래에 기록. 성공 시 상대경로, 실패 시 null + 사유. */
    static final Set<String> ALLOWED_EXTS = new LinkedHashSet<>(Arrays.asList(
            ".java", ".kt", ".kts", ".gradle", ".groovy", ".yml", ".yaml", ".json", ".md", ".txt",
            ".properties", ".toml", ".xml", ".mcfunction", ".lang", ".js", ".ts", ".css", ".html",
            ".sh", ".bat", ".ps1", ".ini", ".cfg", ".conf", ".mcmeta"));

    static String writePipelineFile(Path filesRoot, String relPath, String content, List<String> reasonOut) {
        String low = relPath == null ? "" : relPath.toLowerCase(Locale.ROOT);
        int dot = low.lastIndexOf('.');
        String ext = dot >= 0 ? low.substring(dot) : "";
        if (!ALLOWED_EXTS.contains(ext)) {
            reasonOut.add("허용되지 않은 확장자(" + (ext.isEmpty() ? "없음" : ext) + ") — 차단");
            return null;
        }
        String safe = AiRebuildService.validateDraftRelPath(relPath, 8);
        if (safe != null) {
            reasonOut.add("안전하지 않은 경로(" + safe + ") — 차단");
            return null;
        }
        Path rootAbs = filesRoot.toAbsolutePath().normalize();
        Path dest;
        try {
            dest = rootAbs.resolve(relPath.replace('/', java.io.File.separatorChar)).normalize();
        } catch (RuntimeException ex) {
            reasonOut.add("경로 오류");
            return null;
        }
        if (!dest.startsWith(rootAbs) || dest.equals(rootAbs)) {
            reasonOut.add("경로 탈출 차단(commonpath)");
            return null;
        }
        try {
            Path parent = dest.getParent();
            if (parent != null) {
                Files.createDirectories(parent);
                if (!parent.toRealPath().startsWith(rootAbs.toRealPath())) {
                    reasonOut.add("경로 탈출 차단(canonical)");
                    return null;
                }
            }
            String text = content.endsWith("\n") ? content : content + "\n";
            Files.writeString(dest, text, StandardCharsets.UTF_8, StandardOpenOption.CREATE,
                    StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE);
            return relPath;
        } catch (IOException ex) {
            reasonOut.add("저장 실패: " + ex.getClass().getSimpleName());
            return null;
        }
    }

    static List<String> buildRepairPrompt(ChunkSpec chunk, List<Map<String, Object>> failing, int promptChars) {
        List<String> parts = new ArrayList<>();
        parts.add("[REPAIR-CHUNK-" + chunk.id + "] 이전 응답에서 다음 파일들이 검증을 통과하지 못했습니다. "
                + "오류를 고친 '전체 파일'을 다시 제시하세요.");
        parts.add("응답은 ```json 코드 블록 하나(또는 순수 JSON 객체): "
                + "{\"summary\":\"수정 요약\",\"warnings\":[],\"files\":[{\"path\":\"...\",\"content\":\"...\"}]}");
        parts.add("허용 경로 접두사: " + String.join(", ", chunk.prefixes));
        int budget = Math.max(1500, promptChars - 500);
        for (Map<String, Object> item : failing) {
            String path = String.valueOf(item.get("path"));
            String content = String.valueOf(item.getOrDefault("content", ""));
            List<Object> errs = Json.asList(item.get("errors"));
            StringBuilder sb = new StringBuilder();
            sb.append("\n--- 파일: ").append(path).append(" ---\n[정확한 오류 로그]\n");
            if (errs != null) {
                for (int i = 0; i < errs.size() && i < 12; i++) {
                    sb.append("- ").append(errs.get(i)).append('\n');
                }
            }
            String snippet = content.length() > budget ? content.substring(0, budget) + "\n...(생략)" : content;
            sb.append("--- 현재 파일 내용 ---\n").append(snippet);
            parts.add(sb.toString());
        }
        parts.add("\n규칙: 오류가 지적된 파일만 같은 경로로 반환하세요. content 는 파일 전체 내용이어야 합니다.");
        return List.of(String.join("\n", parts));
    }

    // ------------------------------------------------------------------ integrated cross-check

    static List<Map<String, Object>> integratedCrossCheck(Path filesRoot, Map<String, Object> bp, AssetInfo info,
                                                          Map<String, ChunkFile> fileMeta) {
        List<Map<String, Object>> errors = new ArrayList<>();
        List<String> present = new ArrayList<>();
        try (Stream<Path> walk = Files.walk(filesRoot)) {
            walk.filter(Files::isRegularFile).forEach(p -> present.add(filesRoot.relativize(p).toString().replace('\\', '/')));
        } catch (IOException ignored) {
        }
        Collections.sort(present);
        Map<String, Map<String, Object>> jsonDocs = new LinkedHashMap<>();
        Map<String, String> texts = new LinkedHashMap<>();
        for (String rel : present) {
            String chunkId = rel.startsWith("rp/") ? "A" : rel.startsWith("geyser/") ? "B"
                    : rel.startsWith("bp/") ? "C" : rel.startsWith("paper_bridge/") ? "D"
                    : rel.startsWith("geyser_ext/") ? "E" : null;
            String content = readText(filesRoot.resolve(rel.replace("/", java.io.File.separator)));
            texts.put(rel, content);
            if (chunkId == null) {
                errors.add(map("path", rel, "errors", list("허용된 청크 폴더(rp/, geyser/, bp/, paper_bridge/, geyser_ext/) 밖의 파일입니다.")));
                continue;
            }
            ValResult vr = validateChunkFile(chunkId, rel, content, bp, info, filesRoot);
            if (!vr.errors.isEmpty()) {
                errors.add(map("path", rel, "errors", new ArrayList<Object>(vr.errors), "content", content, "validator", vr.validator));
            }
            if (rel.endsWith(".json")) {
                Map<String, Object> doc = tryObject(content);
                if (doc != null) {
                    jsonDocs.put(rel, doc);
                }
            }
        }
        // UUID 유일성/형식 교차 검사
        Map<String, String> seenUuids = new LinkedHashMap<>();
        for (Map.Entry<String, Map<String, Object>> e : jsonDocs.entrySet()) {
            String rel = e.getKey();
            Map<String, Object> doc = e.getValue();
            Map<String, Object> header = Json.asObject(doc.get("header"));
            if (header != null && header.get("uuid") instanceof String) {
                String u = ((String) header.get("uuid")).toLowerCase(Locale.ROOT);
                if (!UUID_RE.matcher(u).matches()) {
                    errors.add(map("path", rel, "errors", list("header.uuid 형식 오류: " + cut(u, 60))));
                } else if (seenUuids.containsKey(u)) {
                    errors.add(map("path", rel, "errors", list("UUID 중복: " + u + " (다른 파일 " + seenUuids.get(u) + " 와 겹침)")));
                } else {
                    seenUuids.put(u, rel);
                }
            }
            List<Object> mods = Json.asList(doc.get("modules"));
            if (mods != null) {
                for (Object mo : mods) {
                    Map<String, Object> m = Json.asObject(mo);
                    if (m != null && m.get("uuid") instanceof String) {
                        String u = ((String) m.get("uuid")).toLowerCase(Locale.ROOT);
                        if (!UUID_RE.matcher(u).matches()) {
                            errors.add(map("path", rel, "errors", list("modules[].uuid 형식 오류: " + cut(u, 60))));
                        } else if (seenUuids.containsKey(u)) {
                            errors.add(map("path", rel, "errors", list("UUID 중복: " + u + " (다른 파일/module " + seenUuids.get(u) + " 와 겹침)")));
                        } else {
                            seenUuids.put(u, rel);
                        }
                    }
                }
            }
        }
        Map<String, Object> bpMan = jsonDocs.get("bp/manifest.json");
        if (bpMan != null) {
            List<Object> deps = Json.asList(bpMan.get("dependencies"));
            boolean hasDep = false;
            if (deps != null) {
                for (Object d : deps) {
                    Map<String, Object> dm = Json.asObject(d);
                    if (dm != null && "@minecraft/server".equals(Json.str(dm, "module_name"))) {
                        hasDep = true;
                        break;
                    }
                }
            }
            if (!hasDep) {
                errors.add(map("path", "bp/manifest.json", "errors", list("dependencies 에 @minecraft/server 가 없습니다.")));
            }
            List<Object> mods = Json.asList(bpMan.get("modules"));
            if (mods != null) {
                for (Object mo : mods) {
                    Map<String, Object> m = Json.asObject(mo);
                    if (m != null && "script".equals(Json.str(m, "type"))) {
                        String entry = Json.str(m, "entry");
                        Path target = entry.isEmpty() ? null : filesRoot.resolve("bp").resolve(entry.replace("/", java.io.File.separator));
                        if (target == null || !Files.isRegularFile(target)) {
                            errors.add(map("path", "bp/manifest.json", "errors", list("script entry 파일이 없습니다: bp/" + entry)));
                        }
                    }
                }
            }
        }
        if (jsonDocs.containsKey("bp/manifest.json") && !present.contains("bp/scripts/main.js")) {
            errors.add(map("path", "bp/scripts/main.js", "errors", list("main.js 파일이 누락되었습니다.")));
        }
        Map<String, Object> rpMan = jsonDocs.get("rp/rp_manifest.json");
        if (rpMan != null) {
            Map<String, Object> textures = Json.asObject(rpMan.get("textures"));
            if (textures != null) {
                for (String group : new String[]{"item", "terrain"}) {
                    Map<String, Object> g = Json.asObject(textures.get(group));
                    if (g == null) continue;
                    for (Map.Entry<String, Object> te : g.entrySet()) {
                        if (te.getValue() instanceof String && ((String) te.getValue()).startsWith("textures/")) {
                            String path = (String) te.getValue();
                            String norm = path.contains(".") && path.lastIndexOf('.') > path.lastIndexOf('/') ? path.substring(0, path.lastIndexOf('.')) : path;
                            if (!info.textureFileSet.contains(norm) && !textureExistsInRp(info.rpDir, path)) {
                                errors.add(map("path", "rp/rp_manifest.json", "errors",
                                        list("텍스처 경로가 실제 rp 폴더에 없습니다: " + path + " (" + te.getKey() + ")")));
                            }
                        }
                    }
                }
            }
        }
        Map<String, Object> geyser = jsonDocs.get("geyser/geyser_custom_mappings.json");
        if (geyser != null) {
            Map<String, Object> gItems = Json.asObject(geyser.get("items"));
            if (gItems != null && !gItems.isEmpty()) {
                Set<String> known = new LinkedHashSet<>();
                for (String k : info.itemAtlas.keySet()) known.add(normalizeKeyForMatch(k));
                if (rpMan != null) {
                    Map<String, Object> tex = Json.asObject(rpMan.get("textures"));
                    Map<String, Object> itemTex = tex == null ? null : Json.asObject(tex.get("item"));
                    if (itemTex != null) {
                        for (String k : itemTex.keySet()) known.add(normalizeKeyForMatch(k));
                    }
                }
                for (Map.Entry<String, Object> e : gItems.entrySet()) {
                    List<Object> defs = Json.asList(e.getValue());
                    if (defs == null) continue;
                    for (Object d : defs) {
                        Map<String, Object> dm = Json.asObject(d);
                        if (dm == null) continue;
                        String model = Json.str(dm, "model");
                        if (!model.isEmpty() && !known.isEmpty() && !known.contains(normalizeKeyForMatch(model))
                                && !known.contains(normalizeKeyForMatch(Json.str(dm, "bedrock_identifier")))) {
                            errors.add(map("path", "geyser/geyser_custom_mappings.json", "errors",
                                    list("매핑 모델 '" + model + "' 이 rp_manifest/아틀라스 텍스처 키와 연결되지 않습니다.")));
                        }
                    }
                }
            }
        }
        if (present.contains("paper_bridge/plugin.yml")) {
            List<String> perrs = validatePluginYml(texts.getOrDefault("paper_bridge/plugin.yml", ""), filesRoot);
            if (!perrs.isEmpty()) {
                errors.add(map("path", "paper_bridge/plugin.yml", "errors", new ArrayList<Object>(perrs)));
            }
        }
        // Geyser Extension: extension.yml ↔ Java 클래스 교차 + 블루프린트 아이템 등록 여부
        if (present.contains("geyser_ext/extension.yml")) {
            List<String> eerrs = validateExtensionYml(texts.getOrDefault("geyser_ext/extension.yml", ""), filesRoot);
            if (!eerrs.isEmpty()) {
                errors.add(map("path", "geyser_ext/extension.yml", "errors", new ArrayList<Object>(eerrs)));
            }
            List<String> extJavaRels = new ArrayList<>();
            StringBuilder joined = new StringBuilder();
            for (String rel : present) {
                if (rel.startsWith("geyser_ext/") && rel.toLowerCase(Locale.ROOT).endsWith(".java")) {
                    extJavaRels.add(rel);
                    joined.append(texts.getOrDefault(rel, "")).append("\n");
                }
            }
            if (!extJavaRels.isEmpty()) {
                List<Object> bpItemList = Json.asList(bp.get("items"));
                if (bpItemList != null && !bpItemList.isEmpty() && bpItemList.size() <= 64) {
                    List<String> missing = new ArrayList<>();
                    for (Object o : bpItemList) {
                        Map<String, Object> it = Json.asObject(o);
                        if (it == null) continue;
                        String jid = Json.str(it, "java_id");
                        if (jid.isEmpty()) continue;
                        if (!joined.toString().contains("Identifier.of(\"" + jid + "\")")
                                && !joined.toString().contains("Identifier.of('" + jid + "')")) {
                            missing.add(jid);
                        }
                    }
                    if (!missing.isEmpty()) {
                        int lim = Math.min(8, missing.size());
                        String msg = "Geyser Extension 에 등록되지 않은 블루프린트 아이템 " + missing.size() + "개: "
                                + String.join(", ", missing.subList(0, lim));
                        errors.add(map("path", extJavaRels.get(0), "errors", list(msg)));
                    }
                }
            }
        }
        // 중복 제거
        List<Map<String, Object>> dedup = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (Map<String, Object> e : errors) {
            String key = e.get("path") + "|" + e.get("errors");
            if (seen.add(key)) {
                dedup.add(e);
            }
        }
        return dedup;
    }

    // ------------------------------------------------------------------ parity score

    static Map<String, Object> computeParityScore(Map<String, Object> bp, AssetInfo info, Path filesRoot,
                                                  List<String> assembled, List<String> filesPassed,
                                                  List<String> filesRepaired, List<String> filesManual,
                                                  String stage1Status, Map<String, Object> gate0,
                                                  String intStatus, BudgetState budget, int fullRoundsUsed,
                                                  List<String> activeChunkIds) {
        Set<String> active = new LinkedHashSet<>();
        if (activeChunkIds == null || activeChunkIds.isEmpty()) {
            active.addAll(Arrays.asList("A", "B", "C", "D", "E"));
        } else {
            active.addAll(activeChunkIds);
        }
        boolean includeAsset = active.contains("A") || active.contains("B");
        double threshold = 90.0;
        List<Object> components = new ArrayList<>();
        List<Object> penalties = new ArrayList<>();
        List<Object> bpItems = Json.asList(bp.get("items"));
        if (bpItems == null) bpItems = new ArrayList<>();
        int withIcon = 0;
        for (Object o : bpItems) {
            Map<String, Object> it = Json.asObject(o);
            if (it != null && Boolean.TRUE.equals(it.get("icon_exists"))) withIcon++;
        }
        double itemRatio = bpItems.isEmpty() ? 1.0 : (withIcon / (double) bpItems.size());
        int rpValid = 0, rpTotal = 0;
        Map<String, Object> rpDoc = tryObject(readText(filesRoot.resolve("rp").resolve("rp_manifest.json")));
        if (rpDoc != null) {
            Map<String, Object> tex = Json.asObject(rpDoc.get("textures"));
            if (tex != null) {
                for (String group : new String[]{"item", "terrain"}) {
                    Map<String, Object> g = Json.asObject(tex.get(group));
                    if (g == null) continue;
                    for (Object v : g.values()) {
                        rpTotal++;
                        if (v instanceof String) {
                            String p = (String) v;
                            String norm = p.contains(".") && p.lastIndexOf('.') > p.lastIndexOf('/') ? p.substring(0, p.lastIndexOf('.')) : p;
                            if (info.textureFileSet.contains(norm)) rpValid++;
                        }
                    }
                }
            }
        }
        int atlasTotal = info.itemAtlas.size() + info.terrainAtlas.size();
        double atlasRatio = atlasTotal > 0 ? Math.min(1.0, rpValid / (double) atlasTotal)
                : (rpTotal == 0 ? 1.0 : rpValid / (double) Math.max(1, rpTotal));
        Map<String, Object> rc = Json.asObject(bp.get("recipes"));
        int convN = rc == null ? 0 : sizeOf(Json.asList(rc.get("converted")));
        int skipN = rc == null ? 0 : sizeOf(Json.asList(rc.get("skipped")));
        double recipeRatio = (convN + skipN) > 0 ? convN / (double) (convN + skipN) : 1.0;
        double assetEarned = round1(35.0 * (0.5 * itemRatio + 0.25 * atlasRatio + 0.25 * recipeRatio));
        components.add(map("name", "자산 변환 커버리지", "weight", includeAsset ? 35L : 0L, "earned", includeAsset ? assetEarned : 0.0,
                "evidence", map("items_with_icon", withIcon + "/" + bpItems.size(),
                        "rp_manifest_textures_valid", rpValid + "/" + rpTotal + " (아틀라스 " + atlasTotal + "개)",
                        "recipes_converted", convN + "/" + (convN + skipN))));
        int totalFiles = assembled.size();
        int okFiles = 0;
        for (String f : assembled) {
            if (!filesManual.contains(f)) okFiles++;
        }
        double fileRatio = totalFiles > 0 ? okFiles / (double) totalFiles : 0.0;
        double structEarned = round1(30.0 * fileRatio);
        components.add(map("name", "구조 검증 통과율(manifest/매핑/JS/JSON/plugin.yml)", "weight", 30L, "earned", structEarned,
                "evidence", map("validated_files", okFiles + "/" + totalFiles, "passed", (long) filesPassed.size(),
                        "repaired", (long) filesRepaired.size(), "manual_check", (long) filesManual.size())));
        double intEarned = 0.0;
        Map<String, Object> intEv = new LinkedHashMap<>();
        if ("PASSED".equals(String.valueOf(gate0.get("status")))) intEarned += 5;
        intEv.put("gate0", gate0.get("status"));
        if ("PASSED".equals(stage1Status)) intEarned += 5;
        intEv.put("stage1_gate", stage1Status);
        if ("PASSED_2X".equals(intStatus)) intEarned += 10;
        else if ("PASSED_AFTER_REPAIR_2X".equals(intStatus)) intEarned += 7;
        intEv.put("integrated_cross_check", intStatus);
        components.add(map("name", "게이트/통합 2회 교차 검증", "weight", 20L, "earned", intEarned, "evidence", intEv));
        double bridgeEarned = 0.0;
        boolean bpOk = assembled.contains("bp/manifest.json") && assembled.contains("bp/scripts/main.js")
                && !filesManual.contains("bp/scripts/main.js") && !filesManual.contains("bp/manifest.json");
        boolean hasJava = false;
        for (String f : assembled) {
            if (f.startsWith("paper_bridge/src/main/java/") && f.endsWith(".java")) hasJava = true;
        }
        boolean pbOk = assembled.contains("paper_bridge/plugin.yml") && hasJava && !filesManual.contains("paper_bridge/plugin.yml");
        boolean hasExtJava = false;
        boolean extManual = false;
        for (String f : assembled) {
            if (f.startsWith("geyser_ext/src/main/java/") && f.endsWith(".java")) hasExtJava = true;
            if (f.startsWith("geyser_ext/") && filesManual.contains(f)) extManual = true;
        }
        boolean geOk = assembled.contains("geyser_ext/extension.yml") && hasExtJava
                && !filesManual.contains("geyser_ext/extension.yml") && !extManual;
        List<String> bridgeParts = new ArrayList<>();
        List<Boolean> bridgeOk = new ArrayList<>();
        if (active.contains("C")) { bridgeParts.add("C"); bridgeOk.add(bpOk); }
        if (active.contains("D")) { bridgeParts.add("D"); bridgeOk.add(pbOk); }
        if (active.contains("E")) { bridgeParts.add("E"); bridgeOk.add(geOk); }
        double perPart = bridgeParts.isEmpty() ? 0.0 : 15.0 / bridgeParts.size();
        int okParts = 0;
        for (Boolean b : bridgeOk) if (b) okParts++;
        bridgeEarned = round1(perPart * okParts);
        components.add(map("name", "Bedrock Script / Paper 브리지 / Geyser Extension 산출", "weight", bridgeParts.isEmpty() ? 0L : 15L,
                "earned", bridgeEarned,
                "evidence", map("bedrock_script_files_ok", bpOk, "paper_bridge_files_ok", pbOk,
                        "geyser_extension_files_ok", geOk, "mode_chunks", new ArrayList<Object>(active))));
        Map<String, Object> meta = Json.asObject(bp.get("metadata"));
        int mixinTotal = meta != null && meta.get("mixin_class_total") instanceof Number
                ? ((Number) meta.get("mixin_class_total")).intValue() : 0;
        Map<String, Object> classes = Json.asObject(bp.get("classes"));
        Map<String, Object> cats = classes == null ? null : Json.asObject(classes.get("categories"));
        List<String> heavyKeys = new ArrayList<>();
        if (cats != null) {
            for (String k : cats.keySet()) {
                if (HEAVY_CATEGORIES.contains(k)) heavyKeys.add(k);
            }
        }
        if (mixinTotal > 0) {
            penalties.add(map("name", "Mixin 코드 감점", "points", round1(Math.min(25.0, 8.0 + mixinTotal * 2.0)),
                    "evidence", "Mixin 클래스 " + mixinTotal + "개 - Bedrock으로 자동 이식 불가"));
        }
        if (!heavyKeys.isEmpty()) {
            penalties.add(map("name", "무거운 Java 코드 카테고리 감점", "points", round1(Math.min(15.0, heavyKeys.size() * 4.0)),
                    "evidence", "감지 카테고리: " + String.join(", ", heavyKeys)));
        }
        if (!"PASSED".equals(String.valueOf(gate0.get("status")))) {
            penalties.add(map("name", "AI 생성 미실행", "points", 30.0,
                    "evidence", "Gate0=" + gate0.get("status") + " — AI 파일 생성이 실행되지 않아 비-AI 기본 스캐폴드만 반영"));
        }
        double penaltySum = 0.0;
        for (Object p : penalties) {
            Map<String, Object> pm = Json.asObject(p);
            if (pm != null && pm.get("points") instanceof Number) penaltySum += ((Number) pm.get("points")).doubleValue();
        }
        double penalty = Math.min(55.0, penaltySum);
        // 출력 모드별 정규화: 이 모드가 만들 수 없는 구성요소는 분모에서 제외합니다.
        double totalWeight = 0.0;
        double earnedSum = 0.0;
        if (includeAsset) { totalWeight += 35.0; earnedSum += assetEarned; }
        totalWeight += 30.0; earnedSum += structEarned;
        totalWeight += 20.0; earnedSum += intEarned;
        if (!bridgeParts.isEmpty()) { totalWeight += 15.0; earnedSum += bridgeEarned; }
        if (totalWeight <= 0) totalWeight = 100.0;
        double scaledPenalty = penalty * totalWeight / 100.0;
        double score = Math.max(0.0, Math.min(100.0, round1((earnedSum / totalWeight * 100.0) - scaledPenalty)));
        BudgetProfile prof = profileFor(budget);
        int maxFullRounds = prof.maxFullRounds;
        boolean unconvertible = mixinTotal >= 6 || heavyKeys.size() >= 4 || (mixinTotal > 0 && bpItems.isEmpty());
        String verdict;
        String guidance;
        String weakest = null;
        if (score >= threshold) {
            verdict = "PASS";
            guidance = "90% 기준선 이상입니다. 다만 초안이므로 직접 검토·빌드·테스트 후 사용하세요.";
        } else {
            double worstRatio = Double.MAX_VALUE;
            String worstName = null;
            for (Object c : components) {
                Map<String, Object> cm = Json.asObject(c);
                if (cm == null) continue;
                double w = ((Number) cm.get("weight")).doubleValue();
                double e = ((Number) cm.get("earned")).doubleValue();
                double r = w > 0 ? e / w : 0;
                if (r < worstRatio) {
                    worstRatio = r;
                    worstName = String.valueOf(cm.get("name"));
                }
            }
            weakest = worstName;
            if (unconvertible || fullRoundsUsed >= maxFullRounds) {
                verdict = "UNCONVERTIBLE_STOP";
                guidance = "도저히 자동 변환이 어려운 모드입니다. (parity_score " + score + "% < " + (int) threshold + "% / 사유: "
                        + (unconvertible ? "Mixin/무거운 Java 코드 과다" : "재시도 상한선 max_full_rounds=" + maxFullRounds + " 도달")
                        + ") 선택: [다시 시도 / 수동 전환 / 포기]";
            } else {
                verdict = "BELOW_THRESHOLD";
                guidance = "parity_score " + score + "% < " + (int) threshold + "% — '" + weakest + "' 단계가 가장 약합니다. "
                        + "상한선(max_full_rounds=" + maxFullRounds + ", 사용 " + fullRoundsUsed + ") 이내이므로 "
                        + "부족한 단계부터 예산 모드를 올리거나 더 강한 모델로 재시도 권장.";
            }
        }
        List<Object> choices = new ArrayList<>();
        if ("UNCONVERTIBLE_STOP".equals(verdict)) {
            choices.add("다시 시도");
            choices.add("수동 전환");
            choices.add("포기");
        }
        return map("score", score, "threshold", (long) threshold, "verdict", verdict, "guidance", guidance,
                "components", components, "penalties", penalties, "penalty_total", round1(penalty),
                "max_full_rounds", (long) maxFullRounds, "full_rounds_used", (long) fullRoundsUsed,
                "weakest_stage", weakest == null ? "" : weakest, "choices", choices);
    }

    static int sizeOf(List<Object> l) {
        return l == null ? 0 : l.size();
    }

    static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    // ------------------------------------------------------------------ provider resolution

    static RoleCfg resolveMain(AiOptions opts, HttpClient detectClient) throws AiRebuildService.AiApiException {
        String requested = opts.provider == null ? "auto" : opts.provider.trim().toLowerCase(Locale.ROOT);
        if (requested.isEmpty()) requested = "auto";
        if (!AiOptions.isSupported(requested)) {
            throw new AiRebuildService.AiApiException("지원하지 않는 provider 입니다: " + opts.provider
                    + " (지원: gemini, deepseek, openai, claude, ollama, lmstudio, auto)");
        }
        String modelArg = opts.model == null ? "" : opts.model.trim();
        String provider;
        String model;
        String modelSource;
        if ("auto".equals(requested)) {
            AiRebuildService.LocalModel local = AiRebuildService.detectLocalModel(detectClient, opts, opts.ollamaBase);
            if (local != null) {
                provider = "ollama";
                model = modelArg.isEmpty() ? local.model : modelArg;
                modelSource = modelArg.isEmpty() ? "자동 감지: ollama " + local.source : "요청 값";
            } else {
                local = AiRebuildService.detectLocalModel(detectClient, opts, opts.lmstudioBase);
                if (local != null) {
                    provider = "lmstudio";
                    model = modelArg.isEmpty() ? local.model : modelArg;
                    modelSource = modelArg.isEmpty() ? "자동 감지: lmstudio " + local.source : "요청 값";
                } else if (!opts.geminiKey.isEmpty()) {
                    provider = "gemini";
                    model = modelArg.isEmpty() ? opts.geminiModelDefault : modelArg;
                    modelSource = modelArg.isEmpty() ? "기본값" : "요청 값";
                } else if (!opts.deepseekKey.isEmpty()) {
                    provider = "deepseek";
                    model = modelArg.isEmpty() ? opts.deepseekModelDefault : modelArg;
                    modelSource = modelArg.isEmpty() ? "기본값" : "요청 값";
                } else if (!opts.openaiKey.isEmpty()) {
                    provider = "openai";
                    model = modelArg.isEmpty() ? opts.openaiModelDefault : modelArg;
                    modelSource = modelArg.isEmpty() ? "기본값" : "요청 값";
                } else if (!opts.claudeKey.isEmpty()) {
                    provider = "claude";
                    model = modelArg.isEmpty() ? opts.claudeModelDefault : modelArg;
                    modelSource = modelArg.isEmpty() ? "기본값" : "요청 값";
                } else {
                    throw new AiRebuildService.AiApiException("사용 가능한 AI 제공자를 찾지 못했습니다. "
                            + "로컬 ollama/lmstudio 를 실행하거나 환경 변수 GEMINI_API_KEY / DEEPSEEK_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY 중 하나를 설정하세요. "
                            + "(또는 /modconvert ai-rebuild <파일> <provider> [model] [budget])");
                }
            }
        } else if (AiOptions.isLocalProvider(requested)) {
            provider = requested;
            if (modelArg.isEmpty()) {
                AiRebuildService.LocalModel local = AiRebuildService.detectLocalModel(detectClient, opts, opts.baseFor(provider));
                if (local == null) {
                    throw new AiRebuildService.AiApiException(provider + " 에서 실행 중이거나 설치된 모델을 찾지 못했습니다. "
                            + "서버 실행/모델 설치를 확인하거나 모델명을 직접 지정하세요(예: /modconvert ai-rebuild mod.jar "
                            + provider + " llama3:8b).");
                }
                model = local.model;
                modelSource = "자동 감지: " + provider + " " + local.source;
            } else {
                model = modelArg;
                modelSource = "요청 값";
            }
        } else {
            provider = requested;
            String key = opts.keyFor(provider);
            if (key == null || key.isEmpty()) {
                throw new AiRebuildService.AiApiException("환경 변수 " + AiOptions.envKeyName(provider)
                        + " 가 설정되지 않았습니다. 서버를 실행하는 환경에 해당 환경 변수를 설정한 뒤 서버를 재시작하세요. "
                        + "(API 키는 config.yml 에 저장하지 않습니다)");
            }
            model = modelArg.isEmpty() ? opts.defaultModelFor(provider) : modelArg;
            modelSource = modelArg.isEmpty() ? "기본값" : "요청 값";
        }
        String base = AiRebuildService.stripTrailingSlash(opts.baseFor(provider));
        AiRebuildService.checkBaseUrlAllowed(base);
        RoleCfg c = new RoleCfg(provider, model, base, opts.keyFor(provider));
        c.modelSource = modelSource;
        c.endpointHost = AiRebuildService.hostOf(base);
        return c;
    }

    static RoleCfg resolveRole(String label, String provArg, String modelArg, RoleCfg main, AiOptions opts,
                               HttpClient detectClient, List<String> notes) {
        String p = provArg == null ? "" : provArg.trim().toLowerCase(Locale.ROOT);
        String m = modelArg == null ? "" : modelArg.trim();
        if (p.isEmpty() && m.isEmpty()) {
            return main;
        }
        if (p.isEmpty()) {
            p = main.provider;
        }
        if (!AiOptions.isSupported(p) || "auto".equals(p)) {
            notes.add(label + ": provider '" + p + "' 미지원/auto → 단일 제공자 폴백");
            return main;
        }
        if (p.equals(main.provider) && m.isEmpty()) {
            return main;
        }
        try {
            if (AiOptions.isLocalProvider(p)) {
                String base = AiRebuildService.stripTrailingSlash(opts.baseFor(p));
                AiRebuildService.checkBaseUrlAllowed(base);
                String model = m;
                if (model.isEmpty()) {
                    AiRebuildService.LocalModel lm = AiRebuildService.detectLocalModel(detectClient, opts, base);
                    if (lm != null) {
                        model = lm.model;
                    }
                }
                if (model.isEmpty()) {
                    model = main.model;
                }
                RoleCfg c = new RoleCfg(p, model, base, "");
                c.modelSource = "복합 라우팅 " + label + " (로컬)";
                c.endpointHost = AiRebuildService.hostOf(base);
                return c;
            }
            String key = opts.keyFor(p);
            if (key == null || key.isEmpty()) {
                notes.add(label + ": " + p + " API 키 없음(" + AiOptions.envKeyName(p) + ") → 단일 제공자 폴백");
                return main;
            }
            String model = m.isEmpty() ? opts.defaultModelFor(p) : m;
            String base = AiRebuildService.stripTrailingSlash(opts.baseFor(p));
            AiRebuildService.checkBaseUrlAllowed(base);
            RoleCfg c = new RoleCfg(p, model, base, key);
            c.modelSource = "복합 라우팅 " + label + " (직접 지정)";
            c.endpointHost = AiRebuildService.hostOf(base);
            return c;
        } catch (Exception ex) {
            notes.add(label + ": " + ex.getMessage() + " → 단일 제공자 폴백");
            return main;
        }
    }

    // ------------------------------------------------------------------ main pipeline

    public static AiRebuildResult rebuild(Path jarPath, Path outputRoot, SecurityLimits limits, AiOptions opts) {
        long start = System.currentTimeMillis();
        AiRebuildResult res = new AiRebuildResult();
        res.pipeline = true;
        if (limits == null) {
            limits = SecurityLimits.defaults();
        }
        if (opts == null) {
            opts = new AiOptions();
        }
        OutputMode outMode = resolveOutputMode(opts.outputMode);
        List<ChunkSpec> activeSpecs = activeChunks(outMode);
        List<Object> routing = new ArrayList<>();
        CallStats calls = new CallStats();
        try {
            // ---------- 분석 + Stage 1 ----------
            ModAnalysisResult analysis = ModAnalyzer.analyze(jarPath, outputRoot, limits, true);
            res.analysis = analysis;
            Path modDir = analysis.outputDir;
            if (modDir == null || !modDir.startsWith(outputRoot.toAbsolutePath().normalize())) {
                throw new IOException("출력 폴더 경로 검증 실패");
            }
            Path draftDir = modDir.resolve(AiRebuildService.DRAFT_DIR_NAME).normalize();
            if (!draftDir.startsWith(modDir) || draftDir.equals(modDir)) {
                throw new IOException("초안 폴더 경로 검증 실패");
            }
            prepareDraftDir(draftDir);
            Path filesRoot = draftDir.resolve("files");
            Files.createDirectories(filesRoot);
            res.draftDir = draftDir;
            res.filesRoot = filesRoot;
            Path bpPath = draftDir.resolve("analysis_blueprint.json");

            AssetInfo info = collectAssets(modDir, analysis);
            Map<String, Object> bp = buildBlueprint(analysis, info);
            List<String> bpWarnings = validateBlueprintContent(bp);
            bp.put("validation", map("ok", true, "errors", new ArrayList<>(), "warnings", new ArrayList<Object>(bpWarnings),
                    "gate", "Stage 1 blueprint"));
            Files.writeString(bpPath, Json.stringify(bp), StandardCharsets.UTF_8);
            List<String> s1Errors = validateBlueprintFile(bpPath);
            int s1Checks = 1;
            if (!s1Errors.isEmpty()) {
                bp = buildBlueprint(analysis, info);
                bpWarnings = validateBlueprintContent(bp);
                bp.put("validation", map("ok", true, "errors", new ArrayList<>(), "warnings", new ArrayList<Object>(bpWarnings),
                        "gate", "Stage 1 blueprint"));
                Files.writeString(bpPath, Json.stringify(bp), StandardCharsets.UTF_8);
                s1Errors = validateBlueprintFile(bpPath);
                s1Checks++;
            }
            String stage1Status = s1Errors.isEmpty() ? "PASSED" : "FAILED_NEEDS_MANUAL_REVIEW";
            res.blueprintPath = bpPath;

            // ---------- AI 역할/프로바이더 해석 ----------
            HttpClient detectClient = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(Math.max(1, opts.detectTimeoutSec)))
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build();
            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(Math.max(1, opts.connectTimeoutSec)))
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build();
            RoleCfg main = null;
            String noKeyReason = null;
            try {
                main = resolveMain(opts, detectClient);
            } catch (AiRebuildService.AiApiException ex) {
                noKeyReason = AiRebuildService.redact(ex.getMessage(), opts);
            }
            boolean aiOk = main != null;
            List<String> roleNotes = new ArrayList<>();
            RoleCfg light = main;
            RoleCfg strong = main;
            if (aiOk) {
                light = resolveRole("light", opts.lightProvider, opts.lightModel, main, opts, detectClient, roleNotes);
                strong = resolveRole("strong", opts.strongProvider, opts.strongModel, main, opts, detectClient, roleNotes);
                res.provider = main.provider;
                res.model = main.model;
                res.modelSource = main.modelSource;
                res.endpointHost = main.endpointHost;
            }
            BudgetState budget = resolveBudget(opts.budget, aiOk ? main.provider : null);
            String budgetReason = aiOk ? budget.reason
                    : "AI 미사용(키/제공자 없음): 예산 모드와 무관하게 비-AI 기본 스캐폴드만 생성";

            // ---------- Gate 0 ----------
            Map<String, Object> gate0 = new LinkedHashMap<>();
            gate0.put("status", aiOk ? "FAILED_NEEDS_MANUAL_REVIEW" : "SKIPPED_NO_KEY");
            gate0.put("attempts", 0L);
            gate0.put("expected", GATE0_SKILL);
            gate0.put("response_excerpt", "");
            gate0.put("note", aiOk ? "아직 점검하지 않음" : "AI 키/제공자가 없어 사전 점검을 건너뛰었습니다. 비-AI 기본 스캐폴드만 생성합니다.");
            if (aiOk) {
                String gatePrompt = GATE0_PROMPT;
                for (int attempt = 1; attempt <= 2; attempt++) {
                    gate0.put("attempts", (long) attempt);
                    String text;
                    try {
                        text = callRole(client, light, "light", gatePrompt, PIPELINE_SYSTEM_PROMPT, calls, routing, "gate0", true, opts);
                    } catch (AiRebuildService.AiApiException exc) {
                        gate0.put("note", cut(AiRebuildService.redact(exc.getMessage(), opts), 300));
                        if (attempt == 1) {
                            gatePrompt = GATE0_PROMPT + "\n중요: 이전 응답이 실패했습니다. 오직 JSON 객체 {\"ok\": true, \"skill\": \"mod-rebuild-v1\"} 만 출력하세요.";
                            continue;
                        }
                        break;
                    }
                    gate0.put("response_excerpt", cut(AiRebuildService.redact(text, opts).replace("\n", " "), 200));
                    Map<String, Object> obj = null;
                    String stripped = text.trim();
                    if (stripped.startsWith("{")) {
                        obj = tryObject(stripped);
                    }
                    if (obj == null) {
                        Matcher fm = FENCE_RE.matcher(text);
                        while (fm.find()) {
                            Map<String, Object> cand = tryObject(fm.group(1).trim());
                            if (cand != null) {
                                obj = cand;
                                break;
                            }
                        }
                    }
                    if (obj != null && Boolean.TRUE.equals(obj.get("ok")) && GATE0_SKILL.equals(obj.get("skill"))) {
                        gate0.put("status", "PASSED");
                        gate0.put("note", attempt + "회 만에 유효한 JSON/지시 준수 확인");
                        break;
                    }
                    gate0.put("note", "응답이 기대 JSON 스키마와 다릅니다(ok=true, skill=mod-rebuild-v1 필요)");
                    if (attempt == 1) {
                        gatePrompt = GATE0_PROMPT + "\n중요: 이전 응답이 형식과 달랐습니다. 다른 문장 없이 {\"ok\": true, \"skill\": \"mod-rebuild-v1\"} 만 출력하세요.";
                    }
                }
                if (!"PASSED".equals(gate0.get("status"))) {
                    gate0.put("note", nz(String.valueOf(gate0.get("note")))
                            + " → 1회 안내 재시도 후에도 실패: Stage 2 AI 생성을 중단하고 비-AI 기본 스캐폴드만 유지합니다.");
                }
            }
            res.gate0Status = String.valueOf(gate0.get("status"));

            // ---------- Stage 2: 기본 스캐폴드 먼저 + 청크별 AI/게이트 ----------
            Map<String, ChunkFile> fileMeta = new LinkedHashMap<>();
            List<Map<String, Object>> blockedAll = new ArrayList<>();
            for (ChunkSpec ch : activeSpecs) {
                Map<String, String> scaffold = scaffoldForChunk(ch, bp, info);
                for (Map.Entry<String, String> e : scaffold.entrySet()) {
                    if (!chunkPathAllowed(ch, e.getKey())) {
                        blockedAll.add(map("path", e.getKey(), "reason", "청크 허용 접두사 밖"));
                        continue;
                    }
                    List<String> reason = new ArrayList<>();
                    String wp = writePipelineFile(filesRoot, e.getKey(), e.getValue(), reason);
                    if (wp == null) {
                        blockedAll.add(map("path", e.getKey(), "reason", String.join("; ", reason)));
                    } else {
                        ChunkFile cf = new ChunkFile(wp, e.getValue());
                        cf.source = "base_scaffold";
                        cf.status = "passed";
                        fileMeta.put(wp, cf);
                    }
                }
            }
            List<Map<String, Object>> chunksReport = new ArrayList<>();
            for (ChunkSpec ch : activeSpecs) {
                Map<String, Object> chunkRec = new LinkedHashMap<>();
                chunkRec.put("id", ch.id);
                chunkRec.put("key", ch.key);
                chunkRec.put("title", ch.title);
                chunkRec.put("status", "");
                chunkRec.put("error", null);
                List<Object> gateChecks = new ArrayList<>();
                Map<String, Object> gate = new LinkedHashMap<>();
                gate.put("checks", gateChecks);
                gate.put("passed", false);
                gate.put("retries", 0L);
                chunkRec.put("gate", gate);
                List<Object> blockedThis = new ArrayList<>();
                chunkRec.put("blocked_paths", blockedThis);
                List<Object> chunkFileReports = new ArrayList<>();
                chunkRec.put("files", chunkFileReports);

                Map<String, String> scaffold = scaffoldForChunk(ch, bp, info);
                List<ChunkFile> chunkFiles = new ArrayList<>();
                for (Map.Entry<String, String> e : scaffold.entrySet()) {
                    if (chunkPathAllowed(ch, e.getKey())) {
                        chunkFiles.add(new ChunkFile(e.getKey(), e.getValue()));
                    }
                }
                List<Map<String, Object>> lastFailing = new ArrayList<>();
                if (!aiOk) {
                    chunkRec.put("status", "SKIPPED_NO_KEY");
                    chunkRec.put("error", noKeyReason);
                } else if (!"PASSED".equals(gate0.get("status"))) {
                    chunkRec.put("status", "SKIPPED_GATE0_FAILED");
                    chunkRec.put("error", "Gate 0 사전 AI 역량/포맷 체크 실패로 Stage 2 AI 생성을 중단했습니다.");
                } else {
                    BudgetProfile prof = profileFor(budget);
                    String prompt = buildChunkPrompt(bp, ch, prof.promptChars);
                    int attempts = 0;
                    String aiSummary = "";
                    while (true) {
                        List<String> ignoredReason = new ArrayList<>();
                        String text;
                        String callRoleLbl = attempts == 0 ? ch.role : "strong";
                        String callStep = attempts == 0 ? ("chunk-" + ch.id + ".generate") : ("chunk-" + ch.id + ".repair-" + attempts);
                        RoleCfg roleCfg = attempts == 0 ? ("light".equals(ch.role) ? light : strong) : strong;
                        if (attempts == 0) calls.stage2++;
                        else calls.repair++;
                        try {
                            text = callRole(client, roleCfg, callRoleLbl, prompt, PIPELINE_SYSTEM_PROMPT, calls, routing, callStep, false, opts);
                        } catch (AiRebuildService.AiApiException exc) {
                            chunkRec.put("error", cut(AiRebuildService.redact(exc.getMessage(), opts), 400));
                            budget.consecutivePasses = 0;
                            if (attempts == 0) {
                                chunkRec.put("status", "API_ERROR");
                            }
                            break;
                        }
                        ParsedChunk parsed = parseChunkFiles(text);
                        if (parsed == null) {
                            gateChecks.add(map("attempt", (long) attempts, "errors", 1L, "validator", "json-response",
                                    "error", "AI 응답 JSON files 배열 없음"));
                            if (attempts >= prof.maxRetries) {
                                chunkRec.put("status", "FAILED_NEEDS_MANUAL_REVIEW");
                                chunkRec.put("error", "AI 응답에서 files 배열 JSON을 찾지 못했습니다.");
                                break;
                            }
                            attempts++;
                            calls.retriesTotal++;
                            adaptiveEscalate(budget, "chunk-" + ch.id, "AI 응답 JSON 파싱 실패");
                            prof = profileFor(budget);
                            gate.put("retries", ((Number) gate.get("retries")).longValue() + 1);
                            prompt = "[REPAIR-CHUNK-" + ch.id + "] 이전 응답에서 JSON 파일 배열을 찾지 못했습니다.\n"
                                    + "[정확한 오류 로그]\n- AI 응답에서 JSON 객체(files 배열)를 찾지 못했습니다.\n"
                                    + "응답 원문 일부: " + cut(text, 300) + "\n"
                                    + "다시 ```json 코드 블록 하나로 {\"summary\":\"...\",\"warnings\":[],\"files\":[{\"path\":\"...\",\"content\":\"...\"}]} 를 반환하세요.";
                            continue;
                        }
                        aiSummary = parsed.summary;
                        // 경로/안전 검사 + 기록
                        Map<String, ChunkFile> latest = new LinkedHashMap<>();
                        boolean blockedNow = false;
                        for (ChunkFile f : parsed.files) {
                            String rel = f.path.replace('\\', '/');
                            if (!chunkPathAllowed(ch, rel)) {
                                blockedThis.add(map("path", cut(rel, 120),
                                        "reason", "청크 " + ch.id + " 허용 접두사(" + String.join(", ", ch.prefixes) + ") 밖 — 차단"));
                                blockedAll.add(map("path", cut(rel, 120), "reason", "청크 " + ch.id + " 허용 접두사 밖 — 차단"));
                                blockedNow = true;
                                continue;
                            }
                            List<String> reas = new ArrayList<>();
                            String wp = writePipelineFile(filesRoot, rel, f.content, reas);
                            if (wp == null) {
                                blockedThis.add(map("path", cut(rel, 120), "reason", String.join("; ", reas)));
                                blockedAll.add(map("path", cut(rel, 120), "reason", String.join("; ", reas)));
                                blockedNow = true;
                                continue;
                            }
                            ChunkFile cf = new ChunkFile(wp, f.content);
                            cf.source = attempts == 0 ? "ai" : "ai_repaired";
                            latest.put(wp, cf);
                            fileMeta.put(wp, cf);
                        }
                        chunkFiles = new ArrayList<>(latest.values());
                        // 게이트 검증(1~2회)
                        ValResult agg = runChunkGate(ch, chunkFiles, bp, info, filesRoot, prof.gateChecks);
                        int totalErrs = agg.errors.size();
                        gateChecks.add(map("attempt", (long) attempts, "errors", (long) totalErrs,
                                "validator", agg.validator));
                        List<Map<String, Object>> failing = new ArrayList<>();
                        for (int i = 0; i < chunkFiles.size(); i++) {
                            ChunkFile cf = chunkFiles.get(i);
                            ValResult vr = validateChunkFile(ch.id, cf.path, cf.content, bp, info, filesRoot);
                            if (!vr.errors.isEmpty()) {
                                Map<String, Object> fm = new LinkedHashMap<>();
                                fm.put("path", cf.path);
                                fm.put("errors", new ArrayList<Object>(vr.errors));
                                fm.put("content", cf.content);
                                fm.put("validator", vr.validator);
                                failing.add(fm);
                            }
                        }
                        if (failing.isEmpty() && !blockedNow) {
                            if (attempts == 0) {
                                chunkRec.put("status", "PASSED");
                                for (ChunkFile cf : chunkFiles) {
                                    if (fileMeta.get(cf.path) != null) fileMeta.get(cf.path).status = "passed";
                                }
                            } else {
                                for (ChunkFile cf : chunkFiles) {
                                    if (fileMeta.get(cf.path) != null) {
                                        fileMeta.get(cf.path).status = "repaired";
                                        fileMeta.get(cf.path).source = "ai_repaired";
                                    }
                                }
                                chunkRec.put("status", "PASSED_AFTER_REPAIR");
                            }
                            adaptiveRelax(budget, "chunk-" + ch.id);
                            break;
                        }
                        lastFailing = failing;
                        if (attempts >= prof.maxRetries) {
                            budget.consecutivePasses = 0;
                            chunkRec.put("status", "FAILED_NEEDS_MANUAL_REVIEW");
                            chunkRec.put("error", "검증 오류가 재시도 한도(max_retries=" + prof.maxRetries + ") 안에 해결되지 않았습니다.");
                            break;
                        }
                        attempts++;
                        calls.retriesTotal++;
                        adaptiveEscalate(budget, "chunk-" + ch.id, "검증 오류 " + totalErrs + "건 → 수정/재검사");
                        prof = profileFor(budget);
                        gate.put("retries", ((Number) gate.get("retries")).longValue() + 1);
                        prompt = buildRepairPrompt(ch, failing, prof.promptChars).get(0);
                    }
                    chunkRec.put("ai_summary", aiSummary);
                    gate.put("passed", "PASSED".equals(chunkRec.get("status")) || "PASSED_AFTER_REPAIR".equals(chunkRec.get("status")));
                }
                // 최종 스냅샷(비AI/실패 포함) 검증 기록
                List<ChunkFile> finalPairs = new ArrayList<>();
                for (String rel : scaffold.keySet()) {
                    if (!chunkPathAllowed(ch, rel)) continue;
                    Path fp = filesRoot.resolve(rel.replace("/", java.io.File.separator));
                    if (Files.isRegularFile(fp)) {
                        finalPairs.add(new ChunkFile(rel, readText(fp)));
                    }
                }
                List<Map<String, Object>> finalFailing = new ArrayList<>();
                String lastValidator = "content";
                for (ChunkFile cf : finalPairs) {
                    ValResult vr = validateChunkFile(ch.id, cf.path, cf.content, bp, info, filesRoot);
                    lastValidator = vr.validator;
                }
                if ("SKIPPED_NO_KEY".equals(chunkRec.get("status")) || "SKIPPED_GATE0_FAILED".equals(chunkRec.get("status"))
                        || "API_ERROR".equals(chunkRec.get("status"))) {
                    int totalErrs = 0;
                    List<Object> errList = new ArrayList<>();
                    for (ChunkFile cf : finalPairs) {
                        ValResult vr = validateChunkFile(ch.id, cf.path, cf.content, bp, info, filesRoot);
                        lastValidator = vr.validator;
                        totalErrs += vr.errors.size();
                        errList.addAll(vr.errors);
                    }
                    gateChecks.add(map("attempt", 0L, "errors", (long) totalErrs, "validator", lastValidator, "source", "base_scaffold"));
                    gate.put("passed", totalErrs == 0 && !"API_ERROR".equals(chunkRec.get("status")));
                }
                for (ChunkFile cf : finalPairs) {
                    ValResult vr = validateChunkFile(ch.id, cf.path, cf.content, bp, info, filesRoot);
                    ChunkFile meta = fileMeta.get(cf.path);
                    String st;
                    if (!vr.errors.isEmpty() || (meta != null && "manual_check".equals(meta.status))) {
                        st = "manual_check";
                        if (meta != null) meta.status = "manual_check";
                    } else if (meta != null && "repaired".equals(meta.status)) {
                        st = "repaired";
                    } else {
                        st = "passed";
                    }
                    chunkFileReports.add(map("path", cf.path, "status", st,
                            "source", meta == null ? "ai" : meta.source, "validator", vr.validator,
                            "errors", new ArrayList<Object>(vr.errors)));
                }
                for (Map<String, Object> fm : lastFailing) {
                    String pth = String.valueOf(fm.get("path"));
                    boolean already = false;
                    for (Object o : chunkFileReports) {
                        Map<String, Object> cm = Json.asObject(o);
                        if (cm != null && pth.equals(cm.get("path"))) {
                            already = true;
                            break;
                        }
                    }
                    if (!already) {
                        chunkFileReports.add(map("path", pth, "status", "manual_check",
                                "source", fileMeta.containsKey(pth) ? fileMeta.get(pth).source : "ai",
                                "validator", fm.get("validator"), "errors", fm.get("errors")));
                    }
                }
                chunksReport.add(chunkRec);
            }

            // ---------- Stage 3: 통합 조립 ----------
            List<String> assembled = new ArrayList<>();
            try (Stream<Path> walk = Files.walk(filesRoot)) {
                walk.filter(Files::isRegularFile).forEach(p -> assembled.add(filesRoot.relativize(p).toString().replace('\\', '/')));
            } catch (IOException ignored) {
            }
            Collections.sort(assembled);
            Set<String> dirs = new LinkedHashSet<>();
            for (String rel : assembled) {
                int sl = rel.indexOf('/');
                if (sl > 0) dirs.add(rel.substring(0, sl));
            }
            Map<String, Object> stage3 = map("stage", 3L, "name", "통합 조립", "status", "PASSED", "files_root", "files",
                    "directories", new ArrayList<Object>(dirs), "files", new ArrayList<Object>(assembled),
                    "blocked_paths", blockedAll,
                    "linking", map("uuid_linked", assembled.contains("rp/rp_manifest.json") || assembled.contains("bp/manifest.json"),
                            "dependency_linked", assembled.contains("bp/manifest.json"),
                            "texture_paths", (long) (info.itemAtlas.size() + info.terrainAtlas.size())));

            // ---------- Stage 4: 통합 2회 연속 교차 검증 + 재수정 ----------
            BudgetProfile prof = aiOk ? profileFor(budget) : PROFILES.get("low");
            int requiredClean = 2;
            int maxIntRepairs = aiOk ? prof.integratedMaxRepairs : 0;
            int intRepairs = 0;
            int consecutive = 0;
            int checkNo = 0;
            List<Object> intHistory = new ArrayList<>();
            while (checkNo < 12) {
                checkNo++;
                List<Map<String, Object>> errs = integratedCrossCheck(filesRoot, bp, info, fileMeta);
                List<Object> detail = new ArrayList<>();
                for (int i = 0; i < errs.size() && i < 20; i++) {
                    Map<String, Object> e = errs.get(i);
                    List<Object> errList = Json.asList(e.get("errors"));
                    detail.add(map("path", e.get("path"),
                            "errors", errList == null ? new ArrayList<>() : new ArrayList<>(errList.subList(0, Math.min(6, errList.size())))));
                }
                intHistory.add(map("check", (long) checkNo, "errors", (long) errs.size(), "detail", detail,
                        "note", "통합 교차 검증(구문+UUID+의존성+텍스처+참조)"));
                if (errs.isEmpty()) {
                    consecutive++;
                    if (consecutive >= requiredClean) {
                        break;
                    }
                    continue;
                }
                consecutive = 0;
                if (!aiOk || !"PASSED".equals(gate0.get("status")) || intRepairs >= maxIntRepairs) {
                    break;
                }
                intRepairs++;
                calls.integratedRepair++;
                calls.retriesTotal++;
                adaptiveEscalate(budget, "integrated-check-" + checkNo, "통합 교차 검증 오류 " + errs.size() + "건 → 문제 파일 재수정");
                prof = profileFor(budget);
                maxIntRepairs = prof.integratedMaxRepairs;
                List<Map<String, Object>> failing = new ArrayList<>();
                for (int i = 0; i < errs.size() && i < 8; i++) {
                    Map<String, Object> e = errs.get(i);
                    String pth = String.valueOf(e.get("path"));
                    String content = e.get("content") instanceof String ? (String) e.get("content")
                            : readText(filesRoot.resolve(pth.replace("/", java.io.File.separator)));
                    Map<String, Object> fm = new LinkedHashMap<>();
                    fm.put("path", pth);
                    fm.put("errors", e.get("errors"));
                    fm.put("content", content);
                    failing.add(fm);
                }
                String firstPath = failing.isEmpty() ? "" : String.valueOf(failing.get(0).get("path"));
                ChunkSpec chunkFor = firstPath.startsWith("rp/") ? CHUNKS.get(0)
                        : firstPath.startsWith("geyser_ext/") ? CHUNKS.get(4)
                        : firstPath.startsWith("geyser/") ? CHUNKS.get(1)
                        : firstPath.startsWith("bp/") ? CHUNKS.get(2) : CHUNKS.get(3);
                String prompt = "[INTEGRATED-REPAIR attempt=" + intRepairs + "] 통합 교차 검증에서 아래 파일들이 실패했습니다. "
                        + "오류를 고친 '전체 파일'을 같은 경로로 반환하세요.\n"
                        + "응답: ```json 코드 블록 하나 {\"summary\":\"...\",\"warnings\":[],\"files\":[{\"path\":\"...\",\"content\":\"...\"}]}\n"
                        + buildRepairPrompt(chunkFor, failing, prof.promptChars).get(0);
                String text;
                try {
                    text = callRole(client, strong, "strong", prompt, PIPELINE_SYSTEM_PROMPT, calls, routing,
                            "integrated.repair-" + intRepairs, false, opts);
                } catch (AiRebuildService.AiApiException exc) {
                    Map<String, Object> lastH = Json.asObject(intHistory.get(intHistory.size() - 1));
                    if (lastH != null) {
                        lastH.put("note", nz(String.valueOf(lastH.get("note"))) + " / 수정 호출 오류: "
                                + cut(AiRebuildService.redact(exc.getMessage(), opts), 160));
                    }
                    break;
                }
                ParsedChunk parsed = parseChunkFiles(text);
                if (parsed == null) {
                    Map<String, Object> lastH = Json.asObject(intHistory.get(intHistory.size() - 1));
                    if (lastH != null) {
                        lastH.put("note", nz(String.valueOf(lastH.get("note"))) + " / 수정 응답 파싱 실패");
                    }
                    continue;
                }
                for (ChunkFile f : parsed.files) {
                    String rel = f.path.replace('\\', '/');
                    if (!(rel.startsWith("rp/") || rel.startsWith("geyser/") || rel.startsWith("geyser_ext/")
                            || rel.startsWith("bp/") || rel.startsWith("paper_bridge/"))) {
                        blockedAll.add(map("path", cut(rel, 120), "reason", "통합 수정 응답이 허용 디렉토리 밖 — 차단"));
                        continue;
                    }
                    List<String> reas = new ArrayList<>();
                    String wp = writePipelineFile(filesRoot, rel, f.content, reas);
                    if (wp == null) {
                        blockedAll.add(map("path", cut(rel, 120), "reason", String.join("; ", reas)));
                        continue;
                    }
                    ChunkFile meta = fileMeta.get(wp);
                    if (meta == null) {
                        meta = new ChunkFile(wp, f.content);
                        fileMeta.put(wp, meta);
                    }
                    meta.source = "ai_repaired";
                    meta.status = "repaired";
                }
            }
            String intStatus;
            if (consecutive >= requiredClean) {
                intStatus = intRepairs == 0 ? "PASSED_2X" : "PASSED_AFTER_REPAIR_2X";
            } else {
                intStatus = "FAILED_NEEDS_MANUAL_REVIEW";
            }
            res.integratedStatus = intStatus;

            // 최종 파일 분류
            List<Map<String, Object>> finalCheck = integratedCrossCheck(filesRoot, bp, info, fileMeta);
            Set<String> finalErrPaths = new LinkedHashSet<>();
            for (Map<String, Object> e : finalCheck) {
                finalErrPaths.add(String.valueOf(e.get("path")));
            }
            List<String> filesPassed = new ArrayList<>();
            List<String> filesRepaired = new ArrayList<>();
            List<String> filesManual = new ArrayList<>();
            for (String rel : assembled) {
                ChunkFile meta = fileMeta.get(rel);
                if (finalErrPaths.contains(rel) || (meta != null && "manual_check".equals(meta.status))) {
                    filesManual.add(rel);
                } else if (meta != null && ("repaired".equals(meta.status) || "ai_repaired".equals(meta.source))) {
                    filesRepaired.add(rel);
                } else {
                    filesPassed.add(rel);
                }
            }
            for (Map<String, Object> cr : chunksReport) {
                List<Object> cfs = Json.asList(cr.get("files"));
                if (cfs == null) continue;
                for (Object fo : cfs) {
                    Map<String, Object> fm = Json.asObject(fo);
                    if (fm != null && "manual_check".equals(fm.get("status"))) {
                        String pth = String.valueOf(fm.get("path"));
                        if (!filesManual.contains(pth)) filesManual.add(pth);
                    }
                }
            }
            res.filesWritten.addAll(assembled);
            for (Map<String, Object> b : blockedAll) {
                res.filesSkipped.add(b.get("path") + " (" + b.get("reason") + ")");
            }

            int chunkRetries = 0;
            for (Map<String, Object> cr : chunksReport) {
                Map<String, Object> g = Json.asObject(cr.get("gate"));
                if (g != null && g.get("retries") instanceof Number) chunkRetries += ((Number) g.get("retries")).intValue();
            }
            int fullRoundsUsed = chunkRetries + intRepairs;

            // ---------- 전체 상태 ----------
            boolean allChunksOk = true;
            boolean anyChunkOk = false;
            for (Map<String, Object> cr : chunksReport) {
                String st = String.valueOf(cr.get("status"));
                if ("PASSED".equals(st) || "PASSED_AFTER_REPAIR".equals(st)) anyChunkOk = true;
                else allChunksOk = false;
            }
            String overall;
            if (!aiOk) {
                overall = "error";
                res.error = noKeyReason;
            } else if (!"PASSED".equals(gate0.get("status"))) {
                overall = "error";
                res.error = "Gate 0 사전 AI 역량/포맷 체크 실패: " + nz(String.valueOf(gate0.get("note")));
            } else if (intStatus.startsWith("PASSED") && allChunksOk && "PASSED".equals(stage1Status)) {
                overall = "ok";
            } else if (anyChunkOk || intStatus.startsWith("PASSED")) {
                overall = "partial";
                List<String> failedIds = new ArrayList<>();
                for (Map<String, Object> cr : chunksReport) {
                    String st = String.valueOf(cr.get("status"));
                    if (!"PASSED".equals(st) && !"PASSED_AFTER_REPAIR".equals(st)) failedIds.add(String.valueOf(cr.get("id")));
                }
                res.error = "일부 청크/검증이 재시도 한도 내 통과하지 못했습니다(수동 확인 필요): 청크 "
                        + (failedIds.isEmpty() ? "-" : String.join(",", failedIds)) + " / 통합 " + intStatus;
            } else {
                overall = "error";
                String firstErr = chunksReport.isEmpty() ? "원인 미상" : String.valueOf(chunksReport.get(0).get("error"));
                res.error = "모든 AI 청크가 실패했습니다: " + firstErr;
            }
            res.status = overall;

            // ---------- parity_score ----------
            Map<String, Object> parity = computeParityScore(bp, info, filesRoot, assembled, filesPassed, filesRepaired,
                    filesManual, stage1Status, gate0, intStatus, budget, fullRoundsUsed, outMode.chunks);
            res.parityScore = parity.get("score") instanceof Number ? ((Number) parity.get("score")).doubleValue() : 0.0;
            res.verdict = String.valueOf(parity.get("verdict"));
            res.guidance = String.valueOf(parity.get("guidance"));
            List<Object> choices = Json.asList(parity.get("choices"));
            if (choices != null) {
                for (Object c : choices) res.choices.add(String.valueOf(c));
            }

            // ---------- 리포트 작성 ----------
            res.budgetEffective = aiOk ? budget.effective : "unused(no_ai_key)";
            Map<String, Object> budgetReport = new LinkedHashMap<>();
            budgetReport.put("requested", budget.requested);
            budgetReport.put("effective", res.budgetEffective);
            budgetReport.put("reason", budgetReason);
            budgetReport.put("max_retries", (long) prof.maxRetries);
            budgetReport.put("prompt_chars", (long) prof.promptChars);
            budgetReport.put("adaptive_history", budget.history);
            budgetReport.put("label", prof.label);
            budgetReport.put("max_full_rounds", parity.get("max_full_rounds"));
            budgetReport.put("full_rounds_used", (long) fullRoundsUsed);
            if (budget.adaptive) {
                budgetReport.put("adaptive_final_level", budget.level);
            }
            Map<String, Object> routingReport = new LinkedHashMap<>();
            boolean fallbackSingle = nz(opts.lightProvider).isEmpty() && nz(opts.lightModel).isEmpty()
                    && nz(opts.strongProvider).isEmpty() && nz(opts.strongModel).isEmpty();
            routingReport.put("fallback_single", fallbackSingle);
            routingReport.put("light", map("provider", light == null ? "" : light.provider, "model", light == null ? "" : light.model));
            routingReport.put("strong", map("provider", strong == null ? "" : strong.provider, "model", strong == null ? "" : strong.model));
            Map<String, Object> roleMap = new LinkedHashMap<>();
            for (ChunkSpec ch : activeSpecs) roleMap.put(ch.id, ch.role);
            routingReport.put("role_map", roleMap);
            routingReport.put("calls", routing);
            routingReport.put("output_mode", outMode.id);
            if (!roleNotes.isEmpty()) routingReport.put("notes", new ArrayList<Object>(roleNotes));

            Map<String, Object> stage1 = map("stage", 1L, "name", "정밀 분해/분석", "status", stage1Status,
                    "file", "analysis_blueprint.json",
                    "gate", map("checks", (long) s1Checks, "errors", (long) s1Errors.size(),
                            "warnings", new ArrayList<Object>(bpWarnings)),
                    "counts", map("items", (long) sizeOf(Json.asList(bp.get("items"))),
                            "blocks", (long) sizeOf(Json.asList(bp.get("blocks"))),
                            "recipes", (long) (Json.asObject(bp.get("recipes")) == null ? 0 : sizeOf(Json.asList(Json.asObject(bp.get("recipes")).get("converted")))),
                            "textures", Json.asObject(bp.get("textures")) == null ? 0L : Json.asObject(bp.get("textures")).get("count"),
                            "classes", Json.asObject(bp.get("classes")) == null ? 0L : Json.asObject(bp.get("classes")).get("count")),
                    "errors", new ArrayList<Object>(s1Errors));
            boolean stage2All = allChunksOk;
            boolean stage2Any = anyChunkOk;
            String stage2Status = stage2All ? "PASSED" : (stage2Any ? "PARTIAL" : (aiOk ? "FAILED_NEEDS_MANUAL_REVIEW" : "SKIPPED_NO_KEY"));
            Map<String, Object> stage2 = map("stage", 2L, "name", "파일/기능별 분리 생성 (Chunk-by-chunk)",
                    "status", stage2Status, "chunks", chunksReport);
            List<Object> chunkGates = new ArrayList<>();
            for (Map<String, Object> cr : chunksReport) {
                Map<String, Object> g = Json.asObject(cr.get("gate"));
                List<Object> gc = g == null ? null : Json.asList(g.get("checks"));
                chunkGates.add(map("id", cr.get("id"), "status", cr.get("status"),
                        "gate_passed", g != null && Boolean.TRUE.equals(g.get("passed")),
                        "checks", gc == null ? 0L : (long) gc.size(),
                        "retries", g == null ? 0L : g.get("retries")));
            }
            Map<String, Object> stage4 = map("stage", 4L, "name", "단계별 자동 검증 & 오류 재수정 루프",
                    "status", intStatus,
                    "integrated_cross_check", map("required_consecutive_clean", (long) requiredClean,
                            "consecutive_clean", (long) consecutive, "repairs", (long) intRepairs,
                            "max_repairs", (long) (aiOk ? prof.integratedMaxRepairs : 0),
                            "status", intStatus, "checks", intHistory),
                    "chunk_gates", chunkGates);
            Map<String, Object> stage5 = map("stage", 5L, "name", "최종 종합 리포트", "status", "PASSED",
                    "text_report", "파이프라인_검증리포트.txt", "json_report", "pipeline_report.json");

            Map<String, Object> callsReport = new LinkedHashMap<>();
            callsReport.put("total", (long) calls.total);
            callsReport.put("gate0", (long) calls.gate0);
            callsReport.put("stage2", (long) calls.stage2);
            callsReport.put("repair", (long) calls.repair);
            callsReport.put("integrated_repair", (long) calls.integratedRepair);
            callsReport.put("retries_total", (long) calls.retriesTotal);
            callsReport.put("by_role", calls.byRole);
            List<Object> blockedPaths = new ArrayList<>();
            for (Map<String, Object> b : blockedAll) blockedPaths.add(b.get("path"));

            Map<String, Object> report = new LinkedHashMap<>();
            report.put("schema_version", 1L);
            report.put("prompt_version", PROMPT_VERSION);
            report.put("pipeline", "5-stage");
            report.put("generated_at", nowStr());
            report.put("tool", "ModConverter 1.0.0 (Java pipeline)");
            report.put("jar", analysis.jarFile);
            report.put("jar_sha256", analysis.jarSha256);
            report.put("mod_id", analysis.modId.isEmpty() ? analysis.folderName : analysis.modId);
            report.put("mod_name", analysis.name);
            report.put("provider", main == null ? null : main.provider);
            report.put("model", main == null ? null : main.model);
            report.put("ai_available", aiOk);
            report.put("pipeline_status", overall);
            report.put("output_mode", map("id", outMode.id, "label", outMode.label, "chunks", new ArrayList<Object>(outMode.chunks)));
            report.put("bedrockbundler_guide", bedrockBundlerGuide());
            report.put("budget", budgetReport);
            report.put("gate0", gate0);
            report.put("routing", routingReport);
            report.put("parity_score", parity);
            report.put("stages", list(stage1, stage2, stage3, stage4, stage5));
            report.put("files", map("passed", new ArrayList<Object>(filesPassed),
                    "repaired", new ArrayList<Object>(filesRepaired),
                    "manual_check", new ArrayList<Object>(filesManual), "blocked", blockedPaths));
            report.put("calls", callsReport);
            report.put("elapsed_ms", System.currentTimeMillis() - start);
            report.put("notices", list(
                    "이 결과물은 AI/비-AI 스캐폴드가 만든 초안이며 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다.",
                    "직접 만든 모드이거나 라이선스상 허용된 오픈소스 모드만 분석·재구현하세요. 라이선스가 불명확한 모드의 코드를 복제·배포하지 마세요.",
                    "API 키는 환경변수에서만 읽으며 리포트/로그/파일에 저장·출력하지 않습니다.",
                    "AI 생성 코드는 서버에 넣기 전에 모두 직접 검토하세요(임의 명령 실행/네트워크 접근 여부 확인)."));
            res.pipelineReportPath = draftDir.resolve("pipeline_report.json");
            Files.writeString(res.pipelineReportPath, Json.stringify(report), StandardCharsets.UTF_8);
            res.textReportPath = draftDir.resolve("파이프라인_검증리포트.txt");
            Files.writeString(res.textReportPath, buildTextReport(report), StandardCharsets.UTF_8);
            res.planPath = draftDir.resolve(AiRebuildService.PLAN_FILE_NAME);
            Files.writeString(res.planPath, buildPlanMd(analysis, report), StandardCharsets.UTF_8);
            res.readmePath = draftDir.resolve(AiRebuildService.README_FILE_NAME);
            Files.writeString(res.readmePath, buildReadme(), StandardCharsets.UTF_8);
            if (main != null) {
                res.summary = "5단계 파이프라인: Gate0=" + gate0.get("status") + ", 통합=" + intStatus
                        + ", parity_score=" + parity.get("score") + "% (" + parity.get("verdict") + "). " + parity.get("guidance");
            }
            res.warnings.add(AiRebuildService.HONEST_NOTICE);

            // 요약 맵
            Map<String, Object> chunkStatusMap = new LinkedHashMap<>();
            for (Map<String, Object> cr : chunksReport) chunkStatusMap.put(String.valueOf(cr.get("id")), cr.get("status"));
            res.pipelineSummary.put("gate0", gate0.get("status"));
            res.pipelineSummary.put("budget", budgetReport);
            res.pipelineSummary.put("integrated", intStatus);
            res.pipelineSummary.put("output_mode", map("id", outMode.id, "label", outMode.label, "chunks", new ArrayList<Object>(outMode.chunks)));
            res.pipelineSummary.put("chunks", chunkStatusMap);
            res.pipelineSummary.put("passed_files", (long) filesPassed.size());
            res.pipelineSummary.put("repaired_files", (long) filesRepaired.size());
            res.pipelineSummary.put("manual_check_files", (long) filesManual.size());
            res.pipelineSummary.put("blocked", (long) blockedAll.size());
            res.pipelineSummary.put("calls", callsReport);
            res.pipelineSummary.put("parity_score", parity.get("score"));
            res.pipelineSummary.put("verdict", parity.get("verdict"));
            res.pipelineSummary.put("guidance", parity.get("guidance"));
            res.pipelineSummary.put("choices", new ArrayList<Object>(res.choices));
            res.pipelineSummary.put("routing", routingReport);
        } catch (ModArchiveException ex) {
            res.status = "error";
            res.error = ex.getMessage();
        } catch (IOException ex) {
            res.status = "error";
            res.error = AiRebuildService.redact("파일 처리 오류: " + ex.getClass().getSimpleName() + ": " + ex.getMessage(), opts);
        } catch (RuntimeException ex) {
            res.status = "error";
            res.error = AiRebuildService.redact("예상치 못한 오류: " + ex.getClass().getSimpleName() + ": " + ex.getMessage(), opts);
        }
        res.elapsedMs = System.currentTimeMillis() - start;
        return res;
    }

    /**
     * 청크 게이트 검증(1~2회 반복). 반환 규약: [0]=누적 오류를 담은 ValResult(validator=마지막 validator),
     * [1]=오류 건수(Number) 또는 null.
     */
    static ValResult runChunkGate(ChunkSpec ch, List<ChunkFile> chunkFiles, Map<String, Object> bp,
                                  AssetInfo info, Path filesRoot, int maxChecks) {
        String lastValidator = "content";
        List<String> allErrors = new ArrayList<>();
        for (ChunkFile cf : chunkFiles) {
            ValResult vr = null;
            int loops = Math.max(1, Math.min(2, maxChecks));
            for (int i = 0; i < loops; i++) {
                vr = validateChunkFile(ch.id, cf.path, cf.content, bp, info, filesRoot);
                if (vr.errors.isEmpty()) {
                    break;
                }
            }
            lastValidator = vr.validator;
            allErrors.addAll(vr.errors);
        }
        return new ValResult(allErrors, lastValidator);
    }

    // ------------------------------------------------------------------ text reports

    static String buildTextReport(Map<String, Object> report) {
        StringBuilder sb = new StringBuilder();
        String nl = "\r\n";
        sb.append("======================================================================").append(nl);
        sb.append("  모드 재구현 5단계 AI 파이프라인 검증 리포트 (ModConverter 1.0.0)").append(nl);
        sb.append("======================================================================").append(nl);
        sb.append("생성 시각        : ").append(report.get("generated_at")).append(nl);
        sb.append("대상 jar         : ").append(report.get("jar")).append(nl);
        sb.append("AI 제공자/모델   : ").append(report.get("provider")).append(" / ").append(report.get("model")).append(nl);
        Map<String, Object> om = Json.asObject(report.get("output_mode"));
        if (om != null) {
            sb.append("출력 모드        : ").append(om.get("label")).append(" (").append(om.get("id")).append(") — 청크 ")
                    .append(om.get("chunks")).append(nl);
        }
        Map<String, Object> bud = Json.asObject(report.get("budget"));
        sb.append("토큰 예산 모드   : 요청=").append(bud.get("requested")).append(" → 적용=").append(bud.get("effective"))
                .append(" (").append(bud.get("reason")).append(")").append(nl);
        sb.append("  · 최대 재시도(max_retries): ").append(bud.get("max_retries"))
                .append(" / 프롬프트 한도: ").append(bud.get("prompt_chars")).append("자").append(nl);
        List<Object> hist = Json.asList(bud.get("adaptive_history"));
        if (hist != null && !hist.isEmpty()) {
            sb.append("  · adaptive 전환 이력:").append(nl);
            for (Object ho : hist) {
                Map<String, Object> h = Json.asObject(ho);
                if (h == null) continue;
                sb.append("      - ").append(h.get("step")).append(": ").append(h.get("from")).append(" → ").append(h.get("to"))
                        .append(" (").append(h.get("direction")).append(", ").append(h.get("reason")).append(")").append(nl);
            }
        }
        sb.append(nl).append("[고지]").append(nl);
        sb.append("· 이 결과물은 AI와 비-AI 스캐폴드가 만든 '초안'이며 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다.").append(nl);
        sb.append("· 직접 만든 모드이거나 라이선스상 허용된 오픈소스 모드만 분석·재구현하세요.").append(nl);
        sb.append("· API 키는 환경변수에서만 읽으며 이 리포트·폴더·로그에 저장하지 않습니다.").append(nl).append(nl);

        Map<String, Object> g0 = Json.asObject(report.get("gate0"));
        sb.append("----------------------------------------------------------------------").append(nl);
        sb.append("Gate 0 — 사전 AI 역량/포맷 체크 (짧은 JSON 스키마 핑)").append(nl);
        sb.append("  상태     : ").append(g0.get("status")).append(nl);
        sb.append("  시도 횟수: ").append(g0.get("attempts")).append(" / 기대 스킬 태그: ").append(g0.get("expected")).append(nl);
        sb.append("  메모     : ").append(g0.get("note")).append(nl);
        sb.append("  응답 요약: ").append(cut(String.valueOf(g0.getOrDefault("response_excerpt", "")), 200)).append(nl).append(nl);

        Map<String, Object> routing = Json.asObject(report.get("routing"));
        sb.append("----------------------------------------------------------------------").append(nl);
        sb.append("복합 AI 라우팅 (light=가벼운 단계 / strong=어려운 단계)").append(nl);
        sb.append("  · 단일 제공자 폴백 여부: ").append(routing.get("fallback_single")).append(nl);
        Map<String, Object> lp = Json.asObject(routing.get("light"));
        Map<String, Object> sp = Json.asObject(routing.get("strong"));
        sb.append("  · light : ").append(lp.get("provider")).append(" / ").append(lp.get("model")).append(nl);
        sb.append("  · strong: ").append(sp.get("provider")).append(" / ").append(sp.get("model")).append(nl);
        sb.append("  · 역할 배정: Gate0·Chunk A/B=light, Chunk C/D·모든 재수정=strong").append(nl);
        List<Object> rcalls = Json.asList(routing.get("calls"));
        if (rcalls != null) {
            for (int i = 0; i < rcalls.size() && i < 40; i++) {
                Map<String, Object> c = Json.asObject(rcalls.get(i));
                if (c == null) continue;
                sb.append("      - ").append(c.get("step")).append(": ").append(c.get("role")).append(" → ")
                        .append(c.get("provider")).append("/").append(c.get("model")).append(nl);
            }
        }
        sb.append(nl);

        List<Object> stages = Json.asList(report.get("stages"));
        if (stages != null) {
            for (Object so : stages) {
                Map<String, Object> st = Json.asObject(so);
                if (st == null) continue;
                sb.append("----------------------------------------------------------------------").append(nl);
                sb.append("Stage ").append(st.get("stage")).append(" — ").append(st.get("name")).append(" : ").append(st.get("status")).append(nl);
                long num = st.get("stage") instanceof Number ? ((Number) st.get("stage")).longValue() : 0;
                if (num == 1) {
                    Map<String, Object> gate = Json.asObject(st.get("gate"));
                    List<Object> warns = Json.asList(gate.get("warnings"));
                    sb.append("  · 게이트 검사: ").append(gate.get("checks")).append("회 / 오류 ").append(gate.get("errors"))
                            .append("건 / 경고 ").append(warns == null ? 0 : warns.size()).append("건").append(nl);
                    if (warns != null) {
                        for (int i = 0; i < warns.size() && i < 12; i++) sb.append("      - 경고: ").append(warns.get(i)).append(nl);
                    }
                    Map<String, Object> c = Json.asObject(st.get("counts"));
                    sb.append("  · 설계도: 아이템 ").append(c.get("items")).append(" / 블록 ").append(c.get("blocks"))
                            .append(" / 레시피(변환) ").append(c.get("recipes")).append(" / 텍스처 ").append(c.get("textures"))
                            .append(" / 클래스 ").append(c.get("classes")).append(nl);
                    sb.append("  · 파일: ").append(st.get("file")).append(nl);
                } else if (num == 2) {
                    List<Object> chunks = Json.asList(st.get("chunks"));
                    if (chunks != null) {
                        for (Object co : chunks) {
                            Map<String, Object> ch = Json.asObject(co);
                            if (ch == null) continue;
                            Map<String, Object> gate = Json.asObject(ch.get("gate"));
                            List<Object> checks = Json.asList(gate.get("checks"));
                            sb.append("  · Chunk ").append(ch.get("id")).append(" [").append(ch.get("title")).append("] : ")
                                    .append(ch.get("status")).append(" (검사 ").append(checks == null ? 0 : checks.size())
                                    .append("회, 재시도 ").append(gate.get("retries")).append("회)").append(nl);
                            List<Object> cfs = Json.asList(ch.get("files"));
                            if (cfs != null) {
                                for (Object fo : cfs) {
                                    Map<String, Object> fe = Json.asObject(fo);
                                    if (fe == null) continue;
                                    sb.append("      - ").append(fe.get("path")).append(" : ").append(fe.get("status"))
                                            .append(" [").append(fe.get("source")).append("] (").append(fe.get("validator")).append(")").append(nl);
                                    List<Object> errs = Json.asList(fe.get("errors"));
                                    if (errs != null) {
                                        for (int i = 0; i < errs.size() && i < 5; i++) sb.append("          ! ").append(errs.get(i)).append(nl);
                                    }
                                }
                            }
                            List<Object> bps = Json.asList(ch.get("blocked_paths"));
                            if (bps != null) {
                                for (Object bo : bps) {
                                    Map<String, Object> b = Json.asObject(bo);
                                    if (b != null) sb.append("      - 차단된 경로: ").append(b.get("path")).append(" (").append(b.get("reason")).append(")").append(nl);
                                }
                            }
                            if (ch.get("error") != null && !String.valueOf(ch.get("error")).isEmpty()) {
                                sb.append("      - 오류: ").append(ch.get("error")).append(nl);
                            }
                        }
                    }
                } else if (num == 3) {
                    List<Object> fs = Json.asList(st.get("files"));
                    sb.append("  · 조립 위치: ").append(st.get("files_root")).append(" / 디렉토리: ").append(st.get("directories")).append(nl);
                    sb.append("  · 조립 파일 ").append(fs == null ? 0 : fs.size()).append("개: ").append(fs == null ? "" : String.join(", ", toStrings(fs))).append(nl);
                } else if (num == 4) {
                    Map<String, Object> ic = Json.asObject(st.get("integrated_cross_check"));
                    sb.append("  · 통합 교차 검증: ").append(ic.get("status")).append(" (연속 통과 ").append(ic.get("consecutive_clean"))
                            .append("/").append(ic.get("required_consecutive_clean")).append(", 재수정 ").append(ic.get("repairs")).append("회)").append(nl);
                    List<Object> checks = Json.asList(ic.get("checks"));
                    if (checks != null) {
                        for (Object cko : checks) {
                            Map<String, Object> ck = Json.asObject(cko);
                            if (ck == null) continue;
                            sb.append("      - 검사 #").append(ck.get("check")).append(": 오류 ").append(ck.get("errors")).append("건")
                                    .append(ck.get("note") == null ? "" : " (" + ck.get("note") + ")").append(nl);
                            List<Object> det = Json.asList(ck.get("detail"));
                            if (det != null) {
                                for (int i = 0; i < det.size() && i < 8; i++) {
                                    Map<String, Object> d = Json.asObject(det.get(i));
                                    if (d != null) sb.append("          ! ").append(d.get("path")).append(": ").append(d.get("errors")).append(nl);
                                }
                            }
                        }
                    }
                }
                sb.append(nl);
            }
        }
        sb.append("----------------------------------------------------------------------").append(nl);
        sb.append("Stage 5 — 최종 종합 분류").append(nl);
        Map<String, Object> files = Json.asObject(report.get("files"));
        sb.append("  · 통과한 파일: ").append(files.get("passed")).append(nl);
        sb.append("  · 자동 수정으로 복구된 파일: ").append(files.get("repaired")).append(nl);
        sb.append("  · 수동 확인 필요 파일: ").append(files.get("manual_check")).append(nl);
        sb.append("  · 차단된 경로: ").append(files.get("blocked")).append(nl);
        Map<String, Object> calls = Json.asObject(report.get("calls"));
        sb.append("  · AI 호출 추정/실측: 총 ").append(calls.get("total")).append("회 (Gate0 ").append(calls.get("gate0"))
                .append(", Stage2 생성 ").append(calls.get("stage2")).append(", 파일 수정 ").append(calls.get("repair"))
                .append(", 통합 수정 ").append(calls.get("integrated_repair")).append(", light ").append(calls.get("by_role"))
                .append(")").append(nl);
        sb.append("  · 재시도 횟수 합계: ").append(calls.get("retries_total")).append("회").append(nl).append(nl);

        Map<String, Object> ps = Json.asObject(report.get("parity_score"));
        sb.append("----------------------------------------------------------------------").append(nl);
        sb.append("Java↔Bedrock 일치율/완성도 점수(parity_score): ").append(ps.get("score")).append("% (기준선 ")
                .append(ps.get("threshold")).append("%)").append(nl);
        sb.append("  · 판정: ").append(ps.get("verdict")).append(" / 최대 재시도 라운드 ").append(ps.get("max_full_rounds"))
                .append(" (사용 ").append(ps.get("full_rounds_used")).append(")").append(nl);
        sb.append("  · 안내: ").append(ps.get("guidance")).append(nl);
        List<Object> comps = Json.asList(ps.get("components"));
        if (comps != null) {
            for (Object co : comps) {
                Map<String, Object> c = Json.asObject(co);
                if (c != null) sb.append("      - ").append(c.get("name")).append(": ").append(c.get("earned")).append("/")
                        .append(c.get("weight")).append(" · ").append(c.get("evidence")).append(nl);
            }
        }
        List<Object> pens = Json.asList(ps.get("penalties"));
        if (pens != null) {
            for (Object po : pens) {
                Map<String, Object> p = Json.asObject(po);
                if (p != null) sb.append("      - 감점 ").append(p.get("name")).append(": -").append(p.get("points"))
                        .append(" (").append(p.get("evidence")).append(")").append(nl);
            }
        }
        List<Object> choices = Json.asList(ps.get("choices"));
        if (choices != null && !choices.isEmpty()) {
            sb.append("  · 선택 안내: [").append(String.join(" / ", toStrings(choices))).append("]").append(nl);
        }
        sb.append(nl);
        sb.append("----------------------------------------------------------------------").append(nl);
        sb.append("[선택] Geyser Extension 스캐폴드 사용 방법 (비-바닐라 모드 아이템 등록)").append(nl);
        sb.append("  · Geyser Extension 은 plugins/Geyser-Spigot/extensions/ 폴더에 넣는 확장 jar 입니다.").append(nl);
        sb.append("  · 비-바닐라(모드) 아이템은 JSON custom_mappings 로는 등록할 수 없고,").append(nl);
        sb.append("    GeyserDefineCustomItemsEvent + NonVanillaCustomItemDefinition (Geyser API 2.9.3+, 권장 Geyser 2.11.0+) 로만 등록됩니다.").append(nl);
        sb.append("  · 생성 파일: files/geyser_ext/extension.yml + files/geyser_ext/src/main/java/.../*.java (초안 스캐폴드)").append(nl);
        sb.append("  · 빌드: Geyser API 의존성(org.geysermc.geyser:api:2.9.3+)을 추가해 컴파일 → jar 생성 → extensions/ 에 배치 → 서버 재시작").append(nl);
        sb.append("  · 서버 설정: plugins/Geyser-Spigot/config.yml 의 enable-custom-content: true 필요").append(nl);
        sb.append(nl);
        sb.append("----------------------------------------------------------------------").append(nl);
        sb.append("[선택] BedrockBundler 자동 연동 안내 — Nexo / ItemsAdder 사용 서버").append(nl);
        Map<String, Object> bb = Json.asObject(report.get("bedrockbundler_guide"));
        if (bb == null) bb = bedrockBundlerGuide();
        sb.append("  · ").append(bb.get("note")).append(nl);
        Map<String, Object> req = Json.asObject(bb.get("requires"));
        if (req != null) {
            sb.append("  · 요구 사항: Java ").append(req.get("java")).append(" / ").append(req.get("server"))
                    .append(" / Geyser ").append(req.get("geyser")).append(" / ").append(req.get("content_plugin")).append(nl);
        }
        List<Object> steps = Json.asList(bb.get("steps"));
        if (steps != null) {
            for (Object s : steps) sb.append("  ").append(s).append(nl);
        }
        sb.append(nl);
        sb.append("· 이 리포트는 파이프라인이 실제로 실행한 검증 결과만 기록합니다. 실패/수동 확인 항목은 숨기지 않았습니다.").append(nl);
        sb.append("======================================================================").append(nl);
        return sb.toString();
    }

    static List<String> toStrings(List<Object> l) {
        List<String> out = new ArrayList<>();
        for (Object o : l) out.add(String.valueOf(o));
        return out;
    }

    static String buildPlanMd(ModAnalysisResult analysis, Map<String, Object> report) {
        StringBuilder sb = new StringBuilder();
        sb.append("# AI 재구현 초안 계획 (5단계 파이프라인) - ").append(analysis.name).append(" (").append(analysis.modId).append(")\n\n");
        sb.append("- 생성 시각: ").append(report.get("generated_at")).append('\n');
        sb.append("- 원본 jar: ").append(analysis.jarFile).append('\n');
        sb.append("- AI 제공자/모델: ").append(report.get("provider")).append(" / ").append(report.get("model")).append('\n');
        Map<String, Object> bud = Json.asObject(report.get("budget"));
        sb.append("- 토큰 예산 모드: ").append(bud.get("requested")).append(" → ").append(bud.get("effective"))
                .append(" (").append(bud.get("reason")).append(")\n");
        sb.append("- 파이프라인 상태: ").append(report.get("pipeline_status")).append('\n');
        Map<String, Object> g0 = Json.asObject(report.get("gate0"));
        sb.append("- Gate 0 사전 점검: ").append(g0.get("status")).append('\n');
        Map<String, Object> ps = Json.asObject(report.get("parity_score"));
        sb.append("- parity_score: ").append(ps.get("score")).append("% → ").append(ps.get("verdict")).append('\n');
        sb.append("- 안내: ").append(ps.get("guidance")).append('\n');
        sb.append('\n').append("> ⚠️ 이 계획과 파일은 AI/비-AI 스캐폴드가 만든 재구현 **초안**이며, 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다.\n");
        sb.append("> 서버에 넣기 전에 직접 검토·컴파일·테스트하세요. 라이선스가 허용된 모드만 사용하세요.\n\n");
        sb.append("## 정직 고지\n- ").append(AiRebuildService.HONEST_NOTICE).append('\n');
        sb.append("- ").append(AiRebuildService.LICENSE_NOTICE).append('\n');
        sb.append("- API 키는 환경 변수에서만 읽었으며 이 문서/초안 파일/로그에 저장·출력되지 않습니다.\n\n");
        Map<String, Object> files = Json.asObject(report.get("files"));
        sb.append("## 생성 파일 (files/)\n");
        List<Object> passed = Json.asList(files.get("passed"));
        List<Object> repaired = Json.asList(files.get("repaired"));
        List<Object> manual = Json.asList(files.get("manual_check"));
        if (passed != null) for (Object f : passed) sb.append("- files/").append(f).append('\n');
        if (repaired != null) for (Object f : repaired) sb.append("- files/").append(f).append(" (자동 수정으로 복구)\n");
        if (manual != null) for (Object f : manual) sb.append("- files/").append(f).append(" (수동 확인 필요)\n");
        sb.append("\n## 상세 검증 결과\n- pipeline_report.json / 파이프라인_검증리포트.txt 를 확인하세요.\n\n---\n");
        sb.append("이 문서는 ModConverter 5단계 AI 파이프라인(/modconvert ai-rebuild)으로 생성된 초안입니다. 자동 완전 변환이 아닙니다.\n");
        return sb.toString();
    }

    static String buildReadme() {
        return "[ModConverter AI 재구현 초안 - 주의사항]\r\n"
                + "============================================================\r\n"
                + "· 이 폴더의 파일은 AI/비-AI 스캐폴드가 만든 '초안 코드'입니다. 컴파일·동작·원본 모드와의 동등성을 보장하지 않습니다.\r\n"
                + "· 반드시 직접 검토하고 빌드·테스트한 뒤에만 사용하세요.\r\n"
                + "· Mixin/바이트코드/렌더링/AI/월드젠/네트워크 기능은 완전 자동 변환되지 않으며,\r\n"
                + "  PaperMC 플러그인(Java 17, Bukkit/Paper API) 등으로 다시 구현해야 합니다.\r\n"
                + "· 라이선스 안내: " + AiRebuildService.LICENSE_NOTICE + "\r\n"
                + "· API 키는 환경 변수에서만 읽으며 이 폴더/로그/리포트/채팅에 저장·출력되지 않습니다.\r\n"
                + "· AI가 제안한 파일 경로는 draft/files 내부로만 제한되며, 탈출 경로는 자동으로 차단·기록됩니다.\r\n";
    }
}
