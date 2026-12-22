package com.geonhu.modconverter;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * 5단계 AI 재구현 파이프라인 통합 테스트(로컬 mock HTTP 서버, 외부 네트워크 불필요).
 * Gate0 역량 핑(성공/재시도/중단), 청크별 게이트+재수정 루프, 통합 2회 교차검증+복구,
 * claude(Anthropic Messages) 형식, 예산 모드(auto/low/adaptive/unlimited), 복합 라우팅(light/strong),
 * parity_score(>=90/<90/UNCONVERTIBLE_STOP), 경로 탈출 차단, API 키 미노출, JS/manifest 검증.
 */
public final class AiPipelineSelfTest {
    private static int passed = 0;
    private static int failed = 0;
    private static final List<String> failures = new ArrayList<>();

    private static final String SECRET_CLAUDE = "SECRET-ANTHROPIC-KEY-PIPELINE-1";
    private static final String SECRET_GEMINI = "SECRET-GEMINI-KEY-PIPELINE-2";

    static Path fixturesDir;
    static Path work;

    // ------------------------------------------------------------------ mock state

    static final class Req {
        String path;
        String raw;
        String prompt;
        Map<String, String> headers = new LinkedHashMap<>();
        String model = "";
    }

    static final class State {
        String mode = "normal";
        final List<Req> requests = new ArrayList<>();
        final Map<String, Integer> counters = new LinkedHashMap<>();
        final Map<String, String> lastAuth = new LinkedHashMap<>();
        final Map<String, String> lastApiKey = new LinkedHashMap<>();
        final Map<String, String> lastAnthropicVersion = new LinkedHashMap<>();
        final AtomicInteger total = new AtomicInteger();
    }

    static final State ST = new State();

    static synchronized void resetState(String mode) {
        ST.mode = mode;
        ST.requests.clear();
        ST.counters.clear();
        ST.lastAuth.clear();
        ST.lastApiKey.clear();
        ST.lastAnthropicVersion.clear();
        ST.total.set(0);
    }

    // ------------------------------------------------------------------ mock server

    static final class MockServer implements AutoCloseable {
        final HttpServer server;

        MockServer() throws IOException {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.setExecutor(Executors.newCachedThreadPool(r -> {
                Thread t = new Thread(r, "pipeline-mock");
                t.setDaemon(true);
                return t;
            }));
            server.createContext("/", this::handle);
            server.start();
        }

        String base() {
            return "http://127.0.0.1:" + server.getAddress().getPort();
        }

        private void handle(HttpExchange ex) throws IOException {
            String path = ex.getRequestURI().getPath();
            String method = ex.getRequestMethod();
            Req rec = new Req();
            rec.path = path;
            for (Map.Entry<String, List<String>> e : ex.getRequestHeaders().entrySet()) {
                if (!e.getValue().isEmpty()) {
                    rec.headers.put(e.getKey().toLowerCase(Locale.ROOT), e.getValue().get(0));
                }
            }
            ST.lastAuth.put(path, rec.headers.getOrDefault("authorization", ""));
            ST.lastApiKey.put(path, rec.headers.getOrDefault("x-api-key", ""));
            ST.lastAnthropicVersion.put(path, rec.headers.getOrDefault("anthropic-version", ""));
            String bodyStr = new String(readAll(ex.getRequestBody()), StandardCharsets.UTF_8);
            rec.raw = bodyStr;
            ex.getRequestBody().close();
            ST.total.incrementAndGet();

            if ("GET".equalsIgnoreCase(method)) {
                synchronized (ST) {
                    ST.requests.add(rec);
                }
                if (path.equals("/api/ps")) {
                    send(ex, 200, "{\"models\":[]}");
                } else if (path.equals("/api/tags")) {
                    send(ex, 200, "{\"models\":[{\"name\":\"hf.co/acme/demo:Q4_K_M\"},{\"name\":\"qwen2.5-coder:7b\"}]}");
                } else if (path.equals("/v1/models")) {
                    send(ex, 200, "{\"object\":\"list\",\"data\":[{\"id\":\"lmstudio-model:7b\"}]}");
                } else {
                    send(ex, 404, "{\"error\":\"not found\"}");
                }
                return;
            }
            Map<String, Object> body = null;
            try {
                body = tryObj(bodyStr);
            } catch (RuntimeException ignored) {
            }
            String provider;
            String prompt = "";
            if (path.endsWith("/messages")) {
                provider = "claude";
                prompt = extractPrompt(body, true);
            } else if (path.contains(":generateContent")) {
                provider = "gemini";
                prompt = extractPrompt(body, false);
            } else if (path.endsWith("/chat/completions")) {
                provider = "openai";
                prompt = extractPrompt(body, false);
            } else {
                send(ex, 404, "{\"error\":{\"message\":\"unknown path\"}}");
                return;
            }
            rec.prompt = prompt;
            rec.model = extractModel(body);
            synchronized (ST) {
                ST.requests.add(rec);
            }
            String content = makeResponse(prompt, provider);
            String resp;
            if ("gemini".equals(provider)) {
                resp = "{\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":" + Json.stringify(content) + "}]},\"finishReason\":\"STOP\"}]}";
            } else if ("claude".equals(provider)) {
                resp = "{\"id\":\"msg_test\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-test\","
                        + "\"content\":[{\"type\":\"text\",\"text\":" + Json.stringify(content) + "}],\"stop_reason\":\"end_turn\"}";
            } else {
                resp = "{\"id\":\"chatcmpl-test\",\"object\":\"chat.completion\",\"choices\":[{\"index\":0,"
                        + "\"message\":{\"role\":\"assistant\",\"content\":" + Json.stringify(content) + "},\"finish_reason\":\"stop\"}]}";
            }
            send(ex, 200, resp);
        }

        private void send(HttpExchange ex, int status, String body) throws IOException {
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
            ex.sendResponseHeaders(status, b.length);
            try (OutputStream os = ex.getResponseBody()) {
                os.write(b);
            }
        }

        @Override
        public void close() {
            server.stop(0);
        }
    }

    static Map<String, Object> tryObj(String s) {
        try {
            return Json.asObject(Json.parse(s, 100));
        } catch (RuntimeException ex) {
            return null;
        }
    }

    static String extractPrompt(Map<String, Object> body, boolean claude) {
        if (body == null) {
            return "";
        }
        if (claude) {
            List<Object> msgs = Json.asList(body.get("messages"));
            if (msgs != null) {
                for (Object o : msgs) {
                    Map<String, Object> m = Json.asObject(o);
                    if (m != null && "user".equals(Json.str(m, "role")) && m.get("content") instanceof String) {
                        return (String) m.get("content");
                    }
                }
            }
            return "";
        }
        List<Object> msgs = Json.asList(body.get("messages"));
        if (msgs != null) {
            String last = "";
            for (Object o : msgs) {
                Map<String, Object> m = Json.asObject(o);
                if (m != null && "user".equals(Json.str(m, "role")) && m.get("content") instanceof String) {
                    last = (String) m.get("content");
                }
            }
            if (!last.isEmpty()) {
                return last;
            }
        }
        List<Object> contents = Json.asList(body.get("contents"));
        if (contents != null) {
            StringBuilder sb = new StringBuilder();
            for (Object c : contents) {
                Map<String, Object> cm = Json.asObject(c);
                List<Object> parts = cm == null ? null : Json.asList(cm.get("parts"));
                if (parts != null) {
                    for (Object p : parts) {
                        Map<String, Object> pm = Json.asObject(p);
                        if (pm != null && pm.get("text") instanceof String) {
                            sb.append((String) pm.get("text"));
                        }
                    }
                }
            }
            return sb.toString();
        }
        return "";
    }

    static String extractModel(Map<String, Object> body) {
        if (body == null) {
            return "";
        }
        return Json.str(body, "model");
    }

    static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) {
            bos.write(buf, 0, n);
        }
        return bos.toByteArray();
    }

    // ------------------------------------------------------------------ response builders

    static String filesJson(String summary, List<Object> files) {
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("summary", summary);
        o.put("warnings", List.of("초안 - 검토 필요"));
        o.put("files", files);
        return Json.stringify(o);
    }

    static Map<String, Object> file(String path, String content) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("path", path);
        m.put("content", content);
        return m;
    }

    static String firstMatch(String text, String regex, String dflt) {
        Matcher m = Pattern.compile(regex).matcher(text);
        if (m.find()) {
            return m.group(1);
        }
        return dflt;
    }

    static List<String> allMatches(String text, String regex) {
        List<String> out = new ArrayList<>();
        Matcher m = Pattern.compile(regex).matcher(text);
        while (m.find()) {
            if (!out.contains(m.group(1))) out.add(m.group(1));
        }
        return out;
    }

    static String bpText(String prompt) {
        int a = prompt.indexOf("=== analysis_blueprint.json 요약 ===");
        int b = prompt.indexOf("=== 끝 ===");
        if (a < 0) return "";
        if (b < 0) b = prompt.length();
        return prompt.substring(a, b);
    }

    static String buildRpManifest(String prompt, String dupUuid) {
        String source = bpText(prompt);
        String sha = firstMatch(source, "\"sha256\":\"([0-9a-f]+)\"", "sha");
        String javaId = firstMatch(source, "\"java_id\":\"([^\"]+)\"", "aimod:magic_wand");
        String icon = firstMatch(source, "\"(textures/[a-z0-9_/:-]+)\"", "textures/aimod/item/magic_wand");
        String name = firstMatch(source, "\"name\":\"([^\"]+)\"", "mod");
        Map<String, Object> item = new LinkedHashMap<>();
        item.put(javaId, icon);
        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("format_version", 2L);
        Map<String, Object> header = new LinkedHashMap<>();
        header.put("name", "AI RP 보완");
        header.put("description", "AI 초안 RP 메타");
        header.put("uuid", dupUuid != null ? dupUuid : UUID.nameUUIDFromBytes(("ai-rp:" + sha).getBytes(StandardCharsets.UTF_8)).toString());
        header.put("version", List.of(1, 0, 0));
        header.put("min_engine_version", List.of(1, 20, 0));
        doc.put("header", header);
        Map<String, Object> mod = new LinkedHashMap<>();
        mod.put("type", "resources");
        mod.put("uuid", UUID.nameUUIDFromBytes(("ai-rp-mod:" + sha).getBytes(StandardCharsets.UTF_8)).toString());
        mod.put("version", List.of(1, 0, 0));
        doc.put("modules", List.of(mod));
        Map<String, Object> textures = new LinkedHashMap<>();
        Map<String, String> itemMap = parseAtlas(source, "item_atlas");
        if (itemMap.isEmpty()) itemMap.put(javaId, icon);
        Map<String, String> terrainMap = parseAtlas(source, "terrain_atlas");
        textures.put("item", new LinkedHashMap<>(itemMap));
        textures.put("terrain", new LinkedHashMap<>(terrainMap));
        doc.put("textures", textures);
        return Json.stringify(doc);
    }

    static Map<String, String> parseAtlas(String source, String name) {
        Map<String, String> out = new LinkedHashMap<>();
        Matcher m = Pattern.compile("\"" + name + "\":\\{([^}]*)\\}").matcher(source);
        if (m.find()) {
            Matcher p = Pattern.compile("\"([^\"]+)\":\"(textures/[a-z0-9_/:-]+)\"").matcher(m.group(1));
            while (p.find()) {
                out.put(p.group(1), p.group(2));
            }
        }
        return out;
    }

    static String buildGeyser(String prompt, String modelOverride) {
        String source = bpText(prompt);
        String jid = firstMatch(source, "\"java_id\":\"([^\"]+)\"", "aimod:magic_wand");
        String ident = firstMatch(source, "\"bedrock_identifier\":\"([^\"]+)\"", "aimod:magic_wand");
        if (modelOverride != null) ident = modelOverride;
        Map<String, Object> def = new LinkedHashMap<>();
        def.put("type", "definition");
        def.put("model", ident);
        def.put("bedrock_identifier", ident);
        Map<String, Object> items = new LinkedHashMap<>();
        items.put(jid, List.of(def));
        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("format_version", 2L);
        doc.put("items", items);
        doc.put("blocks", new LinkedHashMap<>());
        return Json.stringify(doc);
    }

    static String buildBpManifest(String prompt, String dupUuid) {
        String sha = firstMatch(bpText(prompt), "\"sha256\":\"([0-9a-f]+)\"", "sha");
        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("format_version", 2L);
        Map<String, Object> header = new LinkedHashMap<>();
        header.put("name", "AI BP Script 초안");
        header.put("description", "AI 초안 스크립트 매니페스트");
        header.put("uuid", dupUuid != null ? dupUuid : UUID.nameUUIDFromBytes(("ai-bp:" + sha).getBytes(StandardCharsets.UTF_8)).toString());
        header.put("version", List.of(1, 0, 0));
        header.put("min_engine_version", List.of(1, 20, 0));
        doc.put("header", header);
        Map<String, Object> mod = new LinkedHashMap<>();
        mod.put("type", "script");
        mod.put("language", "javascript");
        mod.put("entry", "scripts/main.js");
        mod.put("uuid", UUID.nameUUIDFromBytes(("ai-bp-mod:" + sha).getBytes(StandardCharsets.UTF_8)).toString());
        mod.put("version", List.of(1, 0, 0));
        doc.put("modules", List.of(mod));
        Map<String, Object> dep = new LinkedHashMap<>();
        dep.put("module_name", "@minecraft/server");
        dep.put("version", "1.13.0");
        doc.put("dependencies", List.of(dep));
        return Json.stringify(doc);
    }

    static final String VALID_JS = "import { world, system } from \"@minecraft/server\";\n"
            + "export const MOD = \"aimod\";\n"
            + "system.afterEvents.scriptEventReceive.subscribe((ev) => {\n"
            + "  if (ev.id === \"mc:aimod_status\") { console.log(MOD); }\n"
            + "});\n"
            + "export function onUse(player, item) {\n"
            + "  if (item && item.typeId === \"aimod_magic_wand\") { player.sendMessage(\"wand\"); }\n"
            + "}\n";
    static final String BROKEN_JS = "import { world from \"@minecraft/server\";\nexport function broken( {\n  return 1;\n";

    /** Chunk E — Geyser Extension (extension.yml + NonVanillaCustomItemDefinition Java) 유효 응답. */
    static List<Object> buildExtensionFiles(String prompt) {
        String source = bpText(prompt);
        String raw = firstMatch(source, "\"id\":\"([^\"]+)\"", "aimod");
        String jid = firstMatch(source, "\"java_id\":\"([^\"]+)\"", "aimod:magic_wand");
        String ident = firstMatch(source, "\"bedrock_identifier\":\"([^\"]+)\"", jid.contains(":") ? jid.substring(jid.indexOf(':') + 1) : jid);
        String disp = firstMatch(source, "\"display_name\":\"([^\"]+)\"", jid);
        String extId = "modbridge_" + raw.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
        if (extId.length() > 64) extId = extId.substring(0, 64);
        String nameField = "ModBridge" + raw.replaceAll("[^A-Za-z0-9_.-]", "");
        String cls = (raw.isEmpty() ? "Mod" : (Character.toUpperCase(raw.charAt(0)) + raw.substring(1))).replaceAll("[^A-Za-z0-9]", "") + "BridgeExtension";
        String yml = "id: " + extId + "\nname: " + nameField + "\nmain: com.geonhu.geyserext." + cls
                + "\napi: 2.9.3\nversion: 1.0.0\nauthors:\n  - ModConverter\n";
        String reg = "        event.register(NonVanillaCustomItemDefinition.builder(Identifier.of(\"" + jid
                + "\"), Identifier.of(\"" + ident + "\"), 0).displayName(\"" + disp
                + "\").translationString(\"item." + jid.replace(":", ".") + "\").build());\n";
        String java = "package com.geonhu.geyserext;\n\n"
                + "import org.geysermc.event.subscribe.Subscribe;\n"
                + "import org.geysermc.geyser.api.event.lifecycle.GeyserDefineCustomItemsEvent;\n"
                + "import org.geysermc.geyser.api.extension.Extension;\n"
                + "import org.geysermc.geyser.api.item.custom.v2.NonVanillaCustomItemDefinition;\n"
                + "import org.geysermc.geyser.api.util.Identifier;\n\n"
                + "public class " + cls + " implements Extension {\n"
                + "    @Subscribe\n"
                + "    public void onDefineCustomItems(GeyserDefineCustomItemsEvent event) {\n"
                + reg
                + "    }\n"
                + "}\n";
        return List.of(file("geyser_ext/extension.yml", yml),
                file("geyser_ext/src/main/java/com/geonhu/geyserext/" + cls + ".java", java));
    }

    static String configureBlock(String prompt, String provider) {
        // 테스트별 핸들러 훅
        return null;
    }

    interface Hook {
        String handle(String prompt, String provider);
    }

    static Hook hook = null;

    static String makeResponse(String prompt, String provider) {
        if (hook != null) {
            String h = hook.handle(prompt, provider);
            if (h != null) {
                return h;
            }
        }
        if (prompt.contains("[GATE0]")) {
            int n = count("gate0");
            if ("gate0_always_fail".equals(ST.mode)) {
                return "죄송하지만 JSON 대신 설명을 드립니다.";
            }
            if ("gate0_fail_once".equals(ST.mode) && n == 1) {
                return "not a json response";
            }
            return "{\"ok\": true, \"skill\": \"mod-rebuild-v1\"}";
        }
        String bp = bpText(prompt);
        if (prompt.contains("[INTEGRATED-REPAIR")) {
            count("integrated_repair");
            if (prompt.contains("UUID 중복") || prompt.contains("rp/rp_manifest.json")) {
                return filesJson("통합 수정: UUID 재발급", List.of(
                        file("rp/rp_manifest.json", buildRpManifest(prompt, null))));
            }
            return filesJson("통합 수정", new ArrayList<>());
        }
        if (prompt.contains("[REPAIR-CHUNK-A]")) {
            count("repair_a");
            return filesJson("RP 메타 수정", List.of(file("rp/rp_manifest.json", buildRpManifest(prompt, null))));
        }
        if (prompt.contains("[REPAIR-CHUNK-B]")) {
            count("repair_b");
            if ("always_bad_b".equals(ST.mode)) {
                return filesJson("Geyser 매핑 수정 실패", List.of(file("geyser/geyser_custom_mappings.json", "{broken json")));
            }
            return filesJson("Geyser 매핑 수정", List.of(file("geyser/geyser_custom_mappings.json", buildGeyser(prompt, null))));
        }
        if (prompt.contains("[REPAIR-CHUNK-C]")) {
            count("repair_c");
            return filesJson("Script 수정", List.of(
                    file("bp/manifest.json", buildBpManifest(prompt, null)),
                    file("bp/scripts/main.js", VALID_JS)));
        }
        if (prompt.contains("[REPAIR-CHUNK-D]")) {
            count("repair_d");
            return filesJson("Paper 브리지 수정", List.of(
                    file("paper_bridge/plugin.yml", "name: ModBridgeAI\nversion: 0.1.0\nmain: com.geonhu.bridge.BridgePlugin\napi-version: '1.20'\n"),
                    file("paper_bridge/src/main/java/com/geonhu/bridge/BridgePlugin.java",
                            "package com.geonhu.bridge;\nimport org.bukkit.plugin.java.JavaPlugin;\npublic final class BridgePlugin extends JavaPlugin {\n  @Override public void onEnable() { getLogger().info(\"ok\"); }\n}\n")));
        }
        if (prompt.contains("[STAGE2-CHUNK-A]")) {
            count("chunk_a");
            String dup = "dup_uuid_once".equals(ST.mode) ? UUID.nameUUIDFromBytes("shared-uuid".getBytes(StandardCharsets.UTF_8)).toString() : null;
            return filesJson("RP 보완 메타 초안", List.of(file("rp/rp_manifest.json", buildRpManifest(prompt, dup))));
        }
        if (prompt.contains("[STAGE2-CHUNK-B]")) {
            int n = count("chunk_b");
            if ("always_bad_b".equals(ST.mode)) {
                return filesJson("Geyser 초안", List.of(file("geyser/geyser_custom_mappings.json", "{broken json")));
            }
            String override = ("bad_b_once".equals(ST.mode) && n == 1) ? "not valid id!!" : null;
            return filesJson("Geyser v2 매핑 초안", List.of(file("geyser/geyser_custom_mappings.json", buildGeyser(prompt, override))));
        }
        if (prompt.contains("[STAGE2-CHUNK-C]")) {
            int n = count("chunk_c");
            String js = ("bad_js_once".equals(ST.mode) && n == 1) ? BROKEN_JS : VALID_JS;
            String dup = "dup_uuid_once".equals(ST.mode) ? UUID.nameUUIDFromBytes("shared-uuid".getBytes(StandardCharsets.UTF_8)).toString() : null;
            return filesJson("Bedrock Script 초안", List.of(
                    file("bp/manifest.json", buildBpManifest(prompt, dup)),
                    file("bp/scripts/main.js", js)));
        }
        if (prompt.contains("[STAGE2-CHUNK-D]")) {
            count("chunk_d");
            return filesJson("Paper 브리지 초안", List.of(
                    file("paper_bridge/plugin.yml", "name: ModBridgeAI\nversion: 0.1.0\nmain: com.geonhu.bridge.BridgePlugin\napi-version: '1.20'\ncommands:\n  modbridge:\n    description: status\n"),
                    file("paper_bridge/src/main/java/com/geonhu/bridge/BridgePlugin.java",
                            "package com.geonhu.bridge;\nimport org.bukkit.plugin.java.JavaPlugin;\npublic final class BridgePlugin extends JavaPlugin {\n  @Override public void onEnable() { getLogger().info(\"bridge draft\"); }\n  @Override public void onDisable() { getLogger().info(\"off\"); }\n}\n")));
        }
        if (prompt.contains("[STAGE2-CHUNK-E]") || prompt.contains("[REPAIR-CHUNK-E]")) {
            count("chunk_e");
            return filesJson("Geyser Extension 초안", buildExtensionFiles(prompt));
        }
        return filesJson("fallback", List.of(file("src/main/java/com/example/Draft.java", "package com.example; class Draft {}")));
    }

    static synchronized int count(String key) {
        int n = ST.counters.getOrDefault(key, 0) + 1;
        ST.counters.put(key, n);
        return n;
    }

    // ------------------------------------------------------------------ asserts

    static void check(boolean cond, String desc) {
        if (cond) {
            passed++;
            System.out.println("  [PASS] " + desc);
        } else {
            failed++;
            failures.add(desc);
            System.out.println("  [FAIL] " + desc);
        }
    }

    static void checkEq(Object actual, Object expected, String desc) {
        boolean ok = expected == null ? actual == null : expected.equals(actual);
        check(ok, desc + " (expected=" + expected + ", actual=" + actual + ")");
    }

    static void section(String name) {
        System.out.println("\n=== " + name + " ===");
    }

    static void checkNoSecretInDir(Path dir, String secret, String label) throws IOException {
        if (dir == null || !Files.exists(dir)) {
            check(true, label + " (폴더 없음 - 생략)");
            return;
        }
        boolean found = false;
        String where = "";
        List<Path> files = new ArrayList<>();
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.filter(Files::isRegularFile).forEach(files::add);
        }
        for (Path p : files) {
            byte[] b = Files.readAllBytes(p);
            String s = new String(b, StandardCharsets.ISO_8859_1) + new String(b, StandardCharsets.UTF_8);
            if (secret != null && !secret.isEmpty() && s.contains(secret)) {
                found = true;
                where = p.toString();
                break;
            }
        }
        check(!found, label + " — 비밀 값 미노출" + (found ? " (발견: " + where + ")" : ""));
    }

    static AiOptions fastOpts(String provider, String model) {
        AiOptions o = new AiOptions();
        o.provider = provider;
        o.model = model;
        o.connectTimeoutSec = 3;
        o.requestTimeoutSec = 10;
        o.detectTimeoutSec = 1;
        return o;
    }

    static Map<String, Object> readReport(Path draftDir) throws IOException {
        return Json.asObject(Json.parse(Files.readString(draftDir.resolve("pipeline_report.json"), StandardCharsets.UTF_8), 100));
    }

    static String readText(Path p) throws IOException {
        return Files.readString(p, StandardCharsets.UTF_8);
    }

    static Map<String, Object> stageOf(Map<String, Object> report, int stageNum) {
        List<Object> stages = Json.asList(report.get("stages"));
        for (Object o : stages) {
            Map<String, Object> s = Json.asObject(o);
            if (s != null && s.get("stage") instanceof Number && ((Number) s.get("stage")).intValue() == stageNum) {
                return s;
            }
        }
        return null;
    }

    static Map<String, Object> chunkOf(Map<String, Object> report, String id) {
        Map<String, Object> st2 = stageOf(report, 2);
        List<Object> chunks = Json.asList(st2.get("chunks"));
        for (Object o : chunks) {
            Map<String, Object> c = Json.asObject(o);
            if (c != null && id.equals(c.get("id"))) {
                return c;
            }
        }
        return null;
    }

    static int reqCount(String marker) {
        int n = 0;
        synchronized (ST) {
            for (Req r : ST.requests) {
                if (r.prompt != null && r.prompt.contains(marker)) n++;
            }
        }
        return n;
    }

    static Req findReq(String marker) {
        synchronized (ST) {
            for (Req r : ST.requests) {
                if (r.prompt != null && r.prompt.contains(marker)) return r;
            }
        }
        return null;
    }

    static List<Req> reqsWithMarker(String marker) {
        List<Req> out = new ArrayList<>();
        synchronized (ST) {
            for (Req r : ST.requests) {
                if (r.prompt != null && r.prompt.contains(marker)) out.add(r);
            }
        }
        return out;
    }

    static void deleteRec(Path p) throws IOException {
        if (!Files.exists(p)) {
            return;
        }
        List<Path> all = new ArrayList<>();
        try (Stream<Path> walk = Files.walk(p)) {
            walk.forEach(all::add);
        }
        all.sort((a, b) -> b.getNameCount() - a.getNameCount());
        for (Path x : all) {
            Files.deleteIfExists(x);
        }
    }

    // ------------------------------------------------------------------ main

    public static void main(String[] args) throws Exception {
        work = Paths.get(args.length > 0 ? args[0] : "build/pipeline-selftest-work").toAbsolutePath().normalize();
        fixturesDir = Paths.get(args.length > 1 ? args[1] : "../../fixtures").toAbsolutePath().normalize();
        deleteRec(work);
        Files.createDirectories(work);
        Path jar = fixturesDir.resolve("parity-1.2.3.jar");
        Path heavy = fixturesDir.resolve("heavy-1.0.0.jar");
        Path below = fixturesDir.resolve("below-1.0.0.jar");
        Path empty = fixturesDir.resolve("empty-0.0.1.jar");
        if (!Files.isRegularFile(jar)) {
            System.out.println("[FATAL] fixture jar 없음: " + jar + " (tests/make_fixtures.py 먼저 실행)");
            System.exit(1);
        }
        if (findNode() == null) {
            System.out.println("[warn] node 가 PATH 에 없어 JS 검증은 정적 폴백으로 실행됩니다.");
        }

        try (MockServer mock = new MockServer()) {
            String base = mock.base();
            try {
                testNormalPipeline(base, jar);
                writeJavaParitySummary();
                testGate0RetryAndAbort(base, jar);
                testRepairLoops(base, jar);
                testClaudeProvider(base, jar);
                testBudgetModes(base, jar);
                testRouting(base, jar);
                testParityCases(base, jar, heavy, below);
                testSecurity(base, jar);
                testNoKeyAndEmptyJar(base, jar, empty);
                testValidationHelpers();
                testGeyserExtensionAndModes(base, jar);
            } catch (Throwable t) {
                failed++;
                failures.add("치명적 예외: " + t);
                t.printStackTrace();
            }
        }

        System.out.println();
        System.out.println("================================================");
        System.out.println("파이프라인 통합 테스트 통과: " + passed + " / 실패: " + failed);
        if (failed > 0) {
            for (String f : failures) System.out.println("  [FAIL] " + f);
            System.exit(1);
        }
        System.out.println("모든 파이프라인 통합 테스트 통과!");
    }

    static void writeJavaParitySummary() {
        try {
            Path draft = work.resolve("out-normal/aimod/ai_rebuild_draft");
            Map<String, Object> bp = Json.asObject(Json.parse(readText(draft.resolve("analysis_blueprint.json")), 100));
            Map<String, Object> rep = readReport(draft);
            Map<String, Object> mod = Json.asObject(bp.get("mod"));
            List<String> items = new ArrayList<>();
            for (Object o : Json.asList(bp.get("items"))) {
                Map<String, Object> it = Json.asObject(o);
                if (it != null) items.add(Json.str(it, "java_id"));
            }
            List<String> blocks = new ArrayList<>();
            for (Object o : Json.asList(bp.get("blocks"))) {
                Map<String, Object> it = Json.asObject(o);
                if (it != null) blocks.add(Json.str(it, "java_id"));
            }
            List<String> recipes = new ArrayList<>();
            Map<String, Object> rc = Json.asObject(bp.get("recipes"));
            for (Object o : Json.asList(rc == null ? null : rc.get("converted"))) {
                Map<String, Object> it = Json.asObject(o);
                if (it != null) recipes.add(Json.str(it, "identifier"));
            }
            Map<String, Object> classes = Json.asObject(bp.get("classes"));
            Map<String, Object> cats = Json.asObject(classes.get("categories"));
            List<String> catKeys = new ArrayList<>(cats == null ? new ArrayList<>() : new ArrayList<>(cats.keySet()));
            java.util.Collections.sort(catKeys);
            Map<String, Object> chunkStatuses = new LinkedHashMap<>();
            for (Object co : Json.asList(Json.asObject(stageOf(rep, 2)).get("chunks"))) {
                Map<String, Object> c = Json.asObject(co);
                if (c != null) chunkStatuses.put(String.valueOf(c.get("id")), c.get("status"));
            }
            List<String> files = new ArrayList<>();
            for (Object fo : Json.asList(Json.asObject(stageOf(rep, 3)).get("files"))) {
                files.add(String.valueOf(fo));
            }
            java.util.Collections.sort(files);
            Map<String, Object> summary = new LinkedHashMap<>();
            summary.put("mod_id", mod.get("id"));
            summary.put("loader", mod.get("loaders"));
            summary.put("items", items);
            summary.put("blocks", blocks);
            summary.put("recipes_converted", recipes);
            Map<String, Object> tex = Json.asObject(bp.get("textures"));
            summary.put("texture_count", tex.get("count"));
            summary.put("categories", catKeys);
            summary.put("class_count", classes.get("count"));
            summary.put("chunk_statuses", chunkStatuses);
            summary.put("gate0", Json.asObject(rep.get("gate0")).get("status"));
            summary.put("integrated", Json.asObject(Json.asObject(stageOf(rep, 4)).get("integrated_cross_check")).get("status"));
            summary.put("budget_effective", Json.asObject(rep.get("budget")).get("effective"));
            summary.put("parity_score", Json.asObject(rep.get("parity_score")).get("score"));
            summary.put("files", files);
            summary.put("report_version", rep.get("schema_version"));
            Files.writeString(work.resolve("java_parity_summary.json"), Json.stringify(summary), StandardCharsets.UTF_8);
            System.out.println("  [INFO] Java 패리티 요약 저장: " + work.resolve("java_parity_summary.json"));
        } catch (Exception ex) {
            System.out.println("  [warn] Java 패리티 요약 저장 실패: " + ex);
        }
    }

    static String findNode() {
        String pathEnv = System.getenv("PATH");
        if (pathEnv == null) return null;
        for (String d : pathEnv.split(java.io.File.pathSeparator)) {
            Path p = Paths.get(d, "node");
            if (Files.isExecutable(p)) return p.toString();
        }
        return null;
    }

    // ------------------------------------------------------------------ tests

    static void testNormalPipeline(String base, Path jar) throws Exception {
        section("[P1] 정상 5단계 파이프라인 + Gate0 + 단계별 게이트 + 통합 2회 (ollama auto→unlimited)");
        resetState("normal");
        hook = null;
        AiOptions o = fastOpts("ollama", "");
        o.ollamaBase = base;
        o.pipeline = true;
        o.budget = "auto";
        Path outRoot = work.resolve("out-normal");
        AiRebuildResult res = AiRebuildService.rebuild(jar, outRoot, SecurityLimits.defaults(), o);
        Path draft = outRoot.resolve("aimod").resolve("ai_rebuild_draft");
        checkEq(res.status, "ok", "상태 ok");
        checkEq(res.provider, "ollama", "provider=ollama");
        checkEq(res.model, "hf.co/acme/demo:Q4_K_M", "모델 자동 감지 + hf.co/...:quant 태그 원형 보존");
        Map<String, Object> rep = readReport(draft);
        Map<String, Object> g0 = Json.asObject(rep.get("gate0"));
        checkEq(g0.get("status"), "PASSED", "Gate0 PASSED");
        checkEq(((Number) g0.get("attempts")).intValue(), 1, "Gate0 1회 만에 통과");
        Map<String, Object> bud = Json.asObject(rep.get("budget"));
        checkEq(bud.get("effective"), "unlimited", "ollama+auto 예산: 로컬 LLM → unlimited");
        checkEq(((Number) bud.get("max_retries")).intValue(), 5, "unlimited max_retries=5");
        Map<String, Object> s1 = stageOf(rep, 1);
        checkEq(s1.get("status"), "PASSED", "Stage1 게이트 PASSED");
        checkEq(chunkOf(rep, "A").get("status"), "PASSED", "Chunk A PASSED");
        checkEq(chunkOf(rep, "B").get("status"), "PASSED", "Chunk B PASSED");
        checkEq(chunkOf(rep, "C").get("status"), "PASSED", "Chunk C PASSED");
        checkEq(chunkOf(rep, "D").get("status"), "PASSED", "Chunk D PASSED");
        Map<String, Object> s4 = stageOf(rep, 4);
        Map<String, Object> ic = Json.asObject(s4.get("integrated_cross_check"));
        checkEq(ic.get("status"), "PASSED_2X", "Stage4 통합 2회 연속 교차검증 PASSED_2X");
        check(((Number) ic.get("consecutive_clean")).intValue() >= 2, "통합 연속 클린 2회");
        check(Json.asList(ic.get("checks")).size() >= 2, "통합 검사 2회 이상 기록");
        check(res.parityScore >= 90.0, "parity_score >= 90 (실제 " + res.parityScore + ")");
        checkEq(res.verdict, "PASS", "판정 PASS");
        check(Files.isRegularFile(draft.resolve("analysis_blueprint.json")), "analysis_blueprint.json 생성");
        check(Files.isRegularFile(draft.resolve("pipeline_report.json")), "pipeline_report.json 생성");
        check(Files.isRegularFile(draft.resolve("파이프라인_검증리포트.txt")), "파이프라인_검증리포트.txt 생성");
        check(Files.isRegularFile(draft.resolve("AI_REBUILD_PLAN.md")), "AI_REBUILD_PLAN.md 생성");
        check(Files.isRegularFile(draft.resolve("README_주의사항.txt")), "README_주의사항.txt 생성");
        String txt = readText(draft.resolve("파이프라인_검증리포트.txt"));
        check(txt.contains("Gate 0") && txt.contains("Stage 4") && txt.contains("parity_score") && txt.contains("복합 AI 라우팅"),
                "텍스트 리포트에 Gate0/Stage4/parity/라우팅 기록");
        check(txt.contains("\r\n"), "텍스트 리포트 CRLF 줄바꿈");
        Map<String, Object> rt = Json.asObject(rep.get("routing"));
        checkEq(rt.get("fallback_single"), Boolean.TRUE, "단일 ollama 설정: fallback_single=true");
        check(res.filesWritten.contains("rp/rp_manifest.json") && res.filesWritten.contains("bp/scripts/main.js")
                && res.filesWritten.contains("paper_bridge/plugin.yml"), "filesWritten 핵심 파일 포함");
        Map<String, Object> chunkC = chunkOf(rep, "C");
        boolean nodeCheck = false;
        for (Object fo : Json.asList(chunkC.get("files"))) {
            Map<String, Object> f = Json.asObject(fo);
            if (f != null && String.valueOf(f.get("validator")).contains("js:node-check")) nodeCheck = true;
        }
        if (findNode() != null) {
            check(nodeCheck, "Chunk C JS 검증에 node --check 사용");
        } else {
            check(true, "(node 없음 - 정적 검사 폴백 허용)");
        }
    }

    static void testGate0RetryAndAbort(String base, Path jar) throws Exception {
        section("[P2] Gate0: 1회 실패 후 재시도 성공 / 계속 실패 시 정직 중단");
        resetState("gate0_fail_once");
        AiOptions o = fastOpts("ollama", "");
        o.ollamaBase = base;
        o.pipeline = true;
        o.budget = "medium";
        Path out1 = work.resolve("out-gate0-retry");
        AiRebuildResult res1 = AiRebuildService.rebuild(jar, out1, SecurityLimits.defaults(), o);
        Map<String, Object> rep1 = readReport(out1.resolve("aimod/ai_rebuild_draft"));
        Map<String, Object> g1 = Json.asObject(rep1.get("gate0"));
        checkEq(g1.get("status"), "PASSED", "Gate0 1회 실패 → 재시도 PASSED");
        checkEq(((Number) g1.get("attempts")).intValue(), 2, "Gate0 시도 2회");
        checkEq(res1.status, "ok", "Gate0 재시도 성공 후 파이프라인 ok");

        resetState("gate0_always_fail");
        Path out2 = work.resolve("out-gate0-fail");
        AiRebuildResult res2 = AiRebuildService.rebuild(jar, out2, SecurityLimits.defaults(), o);
        Path draft2 = out2.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> rep2 = readReport(draft2);
        Map<String, Object> g2 = Json.asObject(rep2.get("gate0"));
        checkEq(g2.get("status"), "FAILED_NEEDS_MANUAL_REVIEW", "Gate0 계속 실패: FAILED_NEEDS_MANUAL_REVIEW");
        checkEq(((Number) g2.get("attempts")).intValue(), 2, "Gate0 최초1+재시도1=2회 후 중단");
        checkEq(chunkOf(rep2, "A").get("status"), "SKIPPED_GATE0_FAILED", "Gate0 실패 시 Chunk A SKIPPED_GATE0_FAILED");
        checkEq(chunkOf(rep2, "C").get("status"), "SKIPPED_GATE0_FAILED", "Gate0 실패 시 Chunk C SKIPPED_GATE0_FAILED");
        checkEq(res2.status, "error", "Gate0 실패: 전체 상태 error");
        check(!"PASS".equals(res2.verdict), "Gate0 실패: 판정 PASS 아님");
        check(Files.isRegularFile(draft2.resolve("files/bp/scripts/main.js")), "Gate0 실패해도 비-AI 기본 스캐폴드 유지");
        check(Files.isRegularFile(draft2.resolve("files/paper_bridge/plugin.yml")), "Gate0 실패해도 Paper 브리지 스캐폴드 유지");
    }

    static void testRepairLoops(String base, Path jar) throws Exception {
        section("[P3] 청크 재수정 루프 + 한도 초과 정직 실패 + 통합 2회 교차검증 복구");
        // B: 깨진 JSON 1차 → 재수정 복구
        resetState("bad_b_once");
        AiOptions o = fastOpts("ollama", "");
        o.ollamaBase = base;
        o.pipeline = true;
        o.budget = "medium";
        Path out1 = work.resolve("out-bad-b");
        AiRebuildResult r1 = AiRebuildService.rebuild(jar, out1, SecurityLimits.defaults(), o);
        Path d1 = out1.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> rep1 = readReport(d1);
        Map<String, Object> chb = chunkOf(rep1, "B");
        checkEq(chb.get("status"), "PASSED_AFTER_REPAIR", "청크 B: 1차 오류 → PASSED_AFTER_REPAIR");
        checkEq(((Number) Json.asObject(chb.get("gate")).get("retries")).intValue(), 1, "청크 B 재시도 1회 기록");
        Req repReq = findReq("[REPAIR-CHUNK-B]");
        check(repReq != null, "재수정 프롬프트 [REPAIR-CHUNK-B] 전송");
        if (repReq != null) {
            check(repReq.prompt.contains("geyser/geyser_custom_mappings.json"), "재수정 프롬프트에 문제 파일 경로 포함");
            check(repReq.prompt.contains("오류"), "재수정 프롬프트에 오류 로그 포함");
        }
        check(Json.asList(Json.asObject(rep1.get("files")).get("repaired")).contains("geyser/geyser_custom_mappings.json"),
                "복구 파일이 repaired 분류에 기록");
        checkEq(r1.verdict, "PASS", "복구 성공 시 판정 PASS");
        checkEq(r1.parityScore, 100.0, "복구 성공 시 parity 100.0");

        // C: 깨진 JS 1차 → node --check 오류 피드백 → 복구
        resetState("bad_js_once");
        Path out2 = work.resolve("out-bad-js");
        AiRebuildResult r2 = AiRebuildService.rebuild(jar, out2, SecurityLimits.defaults(), o);
        Path d2 = out2.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> rep2 = readReport(d2);
        checkEq(chunkOf(rep2, "C").get("status"), "PASSED_AFTER_REPAIR", "청크 C: 깨진 JS → PASSED_AFTER_REPAIR");
        Req repC = findReq("[REPAIR-CHUNK-C]");
        check(repC != null && (repC.prompt.contains("구문") || repC.prompt.contains("node --check")), "JS 재수정 프롬프트에 구문 오류 로그");
        checkEq(r2.status, "ok", "JS 복구 후 상태 ok");

        // 한도 초과: medium max_retries=2 → 최초1+재수정2 = 3회 호출 후 정직 실패
        resetState("always_bad_b");
        Path out3 = work.resolve("out-fail-b");
        AiRebuildResult r3 = AiRebuildService.rebuild(jar, out3, SecurityLimits.defaults(), o);
        Path d3 = out3.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> rep3 = readReport(d3);
        Map<String, Object> chb3 = chunkOf(rep3, "B");
        checkEq(chb3.get("status"), "FAILED_NEEDS_MANUAL_REVIEW", "한도 초과 청크 B: FAILED_NEEDS_MANUAL_REVIEW");
        checkEq(((Number) Json.asObject(chb3.get("gate")).get("retries")).intValue(), 2, "medium max_retries=2: 재시도 2회");
        checkEq(reqCount("[REPAIR-CHUNK-B]") - reqCount("[INTEGRATED-REPAIR"), 2, "재수정 프롬프트 2회");
        checkEq(Json.asObject(chb3.get("gate")).get("passed"), Boolean.FALSE, "실패 청크 gate passed=false (억지 통과 없음)");
        check(Json.asList(Json.asObject(rep3.get("files")).get("manual_check")).contains("geyser/geyser_custom_mappings.json"),
                "실패 파일이 manual_check 로 분류");
        checkEq(r3.status, "partial", "일부 청크 실패: 전체 상태 partial");
        check(r3.parityScore < 90.0, "실패 시 parity_score < 90 (실제 " + r3.parityScore + ")");
        check(!"PASS".equals(r3.verdict), "실패 시 PASS 아님");

        // 통합 오류(UUID 중복) → 통합 재수정 → 2회 연속 클린
        resetState("dup_uuid_once");
        Path out4 = work.resolve("out-dup-uuid");
        AiRebuildResult r4 = AiRebuildService.rebuild(jar, out4, SecurityLimits.defaults(), o);
        Path d4 = out4.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> rep4 = readReport(d4);
        Map<String, Object> ic4 = Json.asObject(stageOf(rep4, 4).get("integrated_cross_check"));
        checkEq(ic4.get("status"), "PASSED_AFTER_REPAIR_2X", "통합 UUID 중복 → PASSED_AFTER_REPAIR_2X");
        check(((Number) ic4.get("repairs")).intValue() >= 1, "통합 재수정 횟수 >= 1");
        Req ir = findReq("[INTEGRATED-REPAIR");
        check(ir != null, "통합 재수정 프롬프트 전송 기록");
        check(ir != null && ir.prompt.contains("UUID 중복"), "통합 재수정 프롬프트에 UUID 중복 오류 포함");
        check(((Number) ic4.get("consecutive_clean")).intValue() >= 2, "통합 재검사 2회 연속 클린");
    }

    static void testClaudeProvider(String base, Path jar) throws Exception {
        section("[P4] claude (Anthropic Messages API) 형식 + 키 미노출 + auto 예산 medium");
        resetState("normal");
        AiOptions o = fastOpts("claude", "claude-test");
        o.claudeBase = base;
        o.claudeKey = SECRET_CLAUDE;
        o.pipeline = true;
        o.budget = "auto";
        Path out = work.resolve("out-claude");
        AiRebuildResult res = AiRebuildService.rebuild(jar, out, SecurityLimits.defaults(), o);
        Path draft = out.resolve("aimod/ai_rebuild_draft");
        checkEq(res.status, "ok", "claude 파이프라인: 상태 ok");
        checkEq(res.provider, "claude", "provider=claude");
        checkEq(res.model, "claude-test", "model=claude-test");
        checkEq(res.budgetEffective, "medium", "claude+auto 예산: 유료 API → medium");
        List<Req> claudePosts = new ArrayList<>();
        synchronized (ST) {
            for (Req r : ST.requests) {
                if ("POST".equals("POST") && r.path.equals("/v1/messages")) claudePosts.add(r);
            }
        }
        check(!claudePosts.isEmpty(), "POST /v1/messages 호출 기록");
        Req first = claudePosts.get(0);
        checkEq(first.headers.get("x-api-key"), SECRET_CLAUDE, "claude: x-api-key 헤더로 키 전송");
        checkEq(first.headers.get("anthropic-version"), "2023-06-01", "claude: anthropic-version 헤더");
        check(!first.headers.containsKey("authorization"), "claude: Authorization 헤더 미사용");
        Map<String, Object> body = Json.asObject(Json.parse(first.raw, 100));
        checkEq(body.get("model"), "claude-test", "claude: model 필드");
        checkEq(((Number) body.get("max_tokens")).longValue(), 8192L, "claude: max_tokens=8192");
        check(body.get("system") instanceof String && !((String) body.get("system")).isEmpty(), "claude: system 문자열 포함");
        List<Object> msgs = Json.asList(body.get("messages"));
        check(msgs != null && msgs.size() >= 1 && "user".equals(Json.asObject(msgs.get(0)).get("role")), "claude: messages[0].role=user");
        checkNoSecretInDir(draft, SECRET_CLAUDE, "claude 초안/리포트 폴더");
        check(res.toString().indexOf(SECRET_CLAUDE) < 0, "claude: 결과 객체에 키 미포함");
        check(res.error == null || !res.error.contains(SECRET_CLAUDE), "claude: 오류 문자열에 키 평문 없음");
        // 오류 마스킹(401 응답 본문에 키)
        hook = (prompt, provider) -> null;
        resetState("normal");
        AiOptions bad = fastOpts("claude", "c");
        bad.claudeBase = "http://127.0.0.1:1";
        bad.claudeKey = "sk-ant-LEAK-CHECK";
        Path outErr = work.resolve("out-claude-err");
        AiRebuildResult re = AiRebuildService.rebuild(jar, outErr, SecurityLimits.defaults(), bad);
        checkEq(re.status, "error", "claude 연결 불가: 상태 error");
        check(!String.valueOf(re.error).contains("sk-ant-LEAK-CHECK"), "claude 연결 오류: 키 미노출");
        check(AiRebuildService.redact("x-api-key: " + SECRET_CLAUDE, o).equals("x-api-key: " + SECRET_CLAUDE)
                || AiRebuildService.redact("k=" + SECRET_CLAUDE, o).contains("***"), "claude 키 redact 동작");
        check(AiRebuildService.redact(SECRET_CLAUDE, o).contains("***") && !AiRebuildService.redact(SECRET_CLAUDE, o).contains(SECRET_CLAUDE),
                "claude 키 마스킹(***)");
    }

    static void testBudgetModes(String base, Path jar) throws Exception {
        section("[P5] 예산 모드 auto(로컬→unlimited, API→medium)/low/adaptive/unlimited");
        // auto 로컬 → unlimited 는 P1, auto API → medium 은 P4 에서 확인.
        // low: always_bad_b → 재시도 1회만
        resetState("always_bad_b");
        AiOptions o = fastOpts("ollama", "");
        o.ollamaBase = base;
        o.pipeline = true;
        o.budget = "low";
        Path outLow = work.resolve("out-low");
        AiRebuildResult rl = AiRebuildService.rebuild(jar, outLow, SecurityLimits.defaults(), o);
        Map<String, Object> repL = readReport(outLow.resolve("aimod/ai_rebuild_draft"));
        Map<String, Object> budL = Json.asObject(repL.get("budget"));
        checkEq(budL.get("effective"), "low", "low: effective=low");
        checkEq(((Number) budL.get("max_retries")).intValue(), 1, "low: max_retries=1");
        checkEq(((Number) Json.asObject(chunkOf(repL, "B").get("gate")).get("retries")).intValue(), 1, "low: 재시도 1회만");
        checkEq(reqCount("[STAGE2-CHUNK-B]") + reqCount("[REPAIR-CHUNK-B]") - reqCount("[INTEGRATED-REPAIR"), 2, "low: 청크 B 총 2회 호출(최초+1)");
        // unlimited: 프롬프트 한도 12000, 재시도 5
        resetState("bad_b_once");
        o.budget = "unlimited";
        Path outUn = work.resolve("out-unlimited");
        AiRebuildResult ru = AiRebuildService.rebuild(jar, outUn, SecurityLimits.defaults(), o);
        Map<String, Object> repU = readReport(outUn.resolve("aimod/ai_rebuild_draft"));
        Map<String, Object> budU = Json.asObject(repU.get("budget"));
        checkEq(budU.get("effective"), "unlimited", "unlimited: effective=unlimited");
        checkEq(((Number) budU.get("max_retries")).intValue(), 5, "unlimited: max_retries=5");
        checkEq(((Number) budU.get("prompt_chars")).intValue(), 12000, "unlimited: prompt_chars=12000");
        checkEq(ru.status, "ok", "unlimited: 정상 복구 ok");
        // adaptive: always_bad_b → low 시작 → 실패 시 medium → high 격상 이력
        resetState("always_bad_b");
        o.budget = "adaptive";
        Path outAd = work.resolve("out-adaptive");
        AiRebuildResult ra = AiRebuildService.rebuild(jar, outAd, SecurityLimits.defaults(), o);
        Map<String, Object> repA = readReport(outAd.resolve("aimod/ai_rebuild_draft"));
        Map<String, Object> budA = Json.asObject(repA.get("budget"));
        List<Object> hist = Json.asList(budA.get("adaptive_history"));
        checkEq(budA.get("requested"), "adaptive", "adaptive: 요청 모드 기록");
        check(hist.size() >= 2, "adaptive: 전환 이력 2회 이상 (실제 " + hist.size() + ")");
        Map<String, Object> h0 = Json.asObject(hist.get(0));
        checkEq(h0.get("from"), "low", "adaptive: low 에서 시작");
        checkEq(h0.get("to"), "medium", "adaptive: 첫 실패 → medium 격상");
        boolean reachedHigh = false;
        for (Object h : hist) {
            Map<String, Object> hm = Json.asObject(h);
            if ("high".equals(hm.get("to"))) reachedHigh = true;
        }
        check(reachedHigh, "adaptive: high 단계까지 격상 도달");
        check("medium".equals(budA.get("adaptive_final_level")) || "high".equals(budA.get("adaptive_final_level")),
                "adaptive: 최종 단계 기록(격상 후 연속 통과로 하향 가능)");
        String txtA = readText(outAd.resolve("aimod/ai_rebuild_draft/파이프라인_검증리포트.txt"));
        check(txtA.contains("adaptive 전환 이력"), "adaptive 전환 이력이 텍스트 리포트에도 기록");
    }

    static void testRouting(String base, Path jar) throws Exception {
        section("[P6] 복합 AI 라우팅 (light=gemini, strong=claude)");
        resetState("normal");
        AiOptions o = fastOpts("ollama", "");
        o.ollamaBase = base;
        o.pipeline = true;
        o.budget = "medium";
        o.lightProvider = "gemini";
        o.lightModel = "gemini-light";
        o.geminiKey = SECRET_GEMINI;
        o.geminiBase = base;
        o.strongProvider = "claude";
        o.strongModel = "claude-strong";
        o.claudeKey = SECRET_CLAUDE;
        o.claudeBase = base;
        Path out = work.resolve("out-routing");
        AiRebuildResult res = AiRebuildService.rebuild(jar, out, SecurityLimits.defaults(), o);
        Path draft = out.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> rep = readReport(draft);
        Map<String, Object> rt = Json.asObject(rep.get("routing"));
        checkEq(res.status, "ok", "복합 라우팅: 상태 ok");
        checkEq(rt.get("fallback_single"), Boolean.FALSE, "복합 라우팅: fallback_single=false");
        checkEq(Json.asObject(rt.get("light")).get("provider"), "gemini", "light provider=gemini");
        checkEq(Json.asObject(rt.get("strong")).get("provider"), "claude", "strong provider=claude");
        Map<String, String> stepProvider = new LinkedHashMap<>();
        for (Object co : Json.asList(rt.get("calls"))) {
            Map<String, Object> c = Json.asObject(co);
            if (c != null) stepProvider.put(String.valueOf(c.get("step")), String.valueOf(c.get("provider")));
        }
        checkEq(stepProvider.get("gate0"), "gemini", "Gate0 → light(gemini)");
        checkEq(stepProvider.get("chunk-A.generate"), "gemini", "Chunk A(RP JSON) → light(gemini)");
        checkEq(stepProvider.get("chunk-B.generate"), "gemini", "Chunk B(Geyser JSON) → light(gemini)");
        checkEq(stepProvider.get("chunk-C.generate"), "claude", "Chunk C(@minecraft/server JS) → strong(claude)");
        checkEq(stepProvider.get("chunk-D.generate"), "claude", "Chunk D(Paper Java) → strong(claude)");
        int geminiPosts = 0, claudePosts = 0;
        synchronized (ST) {
            for (Req r : ST.requests) {
                if (r.path.contains(":generateContent")) geminiPosts++;
                if (r.path.equals("/v1/messages")) claudePosts++;
            }
        }
        check(geminiPosts >= 3, "gemini light 서버 호출 >=3회 (실제 " + geminiPosts + ")");
        check(claudePosts >= 2, "claude strong 서버 호출 >=2회 (실제 " + claudePosts + ")");
        String txt = readText(draft.resolve("파이프라인_검증리포트.txt"));
        check(txt.contains("light : gemini / gemini-light") && txt.contains("strong: claude / claude-strong"),
                "텍스트 리포트에 light/strong 라우팅 기록");
        checkNoSecretInDir(draft, SECRET_CLAUDE, "라우팅 초안/리포트(claude 키)");
        checkNoSecretInDir(draft, SECRET_GEMINI, "라우팅 초안/리포트(gemini 키)");
        // 재수정(failure repair)은 strong(claude)로 분기되는지: bad_b_once + routing
        resetState("bad_b_once");
        Path out2 = work.resolve("out-routing-repair");
        AiRebuildResult res2 = AiRebuildService.rebuild(jar, out2, SecurityLimits.defaults(), o);
        Map<String, Object> rep2 = readReport(out2.resolve("aimod/ai_rebuild_draft"));
        Map<String, String> sp2 = new LinkedHashMap<>();
        for (Object co : Json.asList(Json.asObject(rep2.get("routing")).get("calls"))) {
            Map<String, Object> c = Json.asObject(co);
            if (c != null) sp2.put(String.valueOf(c.get("step")), String.valueOf(c.get("provider")));
        }
        checkEq(sp2.get("chunk-B.repair-1"), "claude", "실패 재수정은 strong(claude)로 라우팅");
        checkEq(res2.status, "ok", "라우팅+재수정 복구 ok");
    }

    static void testParityCases(String base, Path jar, Path heavy, Path below) throws Exception {
        section("[P7] parity_score: >=90 PASS / <90 BELOW_THRESHOLD / 상한선 도달·Mixin 과다 UNCONVERTIBLE_STOP");
        // Mixin 8개 + unlimited → 61점 → UNCONVERTIBLE_STOP
        resetState("normal");
        AiOptions o = fastOpts("ollama", "");
        o.ollamaBase = base;
        o.pipeline = true;
        o.budget = "unlimited";
        Path outH = work.resolve("out-parity-heavy");
        AiRebuildResult rh = AiRebuildService.rebuild(heavy, outH, SecurityLimits.defaults(), o);
        Path dH = outH.resolve("heavymod/ai_rebuild_draft");
        Map<String, Object> repH = readReport(dH);
        Map<String, Object> psH = Json.asObject(repH.get("parity_score"));
        check(rh.parityScore < 90.0, "Mixin 8개 모드: parity < 90 (실제 " + rh.parityScore + ")");
        checkEq(rh.verdict, "UNCONVERTIBLE_STOP", "Mixin 8개(>=6): UNCONVERTIBLE_STOP");
        boolean mixinPen = false;
        for (Object po : Json.asList(psH.get("penalties"))) {
            Map<String, Object> pm = Json.asObject(po);
            if (pm != null && String.valueOf(pm.get("name")).contains("Mixin")) mixinPen = true;
        }
        check(mixinPen, "parity 감점 내역에 Mixin 감점 기록");
        check(rh.guidance.contains("도저히 자동 변환이 어려운 모드입니다"), "UNCONVERTIBLE_STOP 안내 문구");
        checkEq(String.join("/", rh.choices), "다시 시도/수동 전환/포기", "선택 안내 [다시 시도 / 수동 전환 / 포기]");
        String txtH = readText(dH.resolve("파이프라인_검증리포트.txt"));
        check(txtH.contains("UNCONVERTIBLE_STOP") && txtH.contains("다시 시도 / 수동 전환 / 포기"), "텍스트 리포트에 UNCONVERTIBLE_STOP+선택 안내");
        check(Json.asList(psH.get("components")).size() >= 4, "parity 산출 내역(구성요소/가중치) 기록");

        // Mixin 2개 + unlimited(라운드 여유) → 85점, 상한선 미도달 → BELOW_THRESHOLD
        resetState("normal");
        Path outB = work.resolve("out-parity-below");
        AiRebuildResult rb = AiRebuildService.rebuild(below, outB, SecurityLimits.defaults(), o);
        check(rb.parityScore < 90.0, "Mixin 2개 모드: parity < 90 (실제 " + rb.parityScore + ")");
        checkEq(rb.verdict, "BELOW_THRESHOLD", "상한선 미도달 + <90 → BELOW_THRESHOLD");
        check(rb.guidance.contains("재시도 권장"), "BELOW_THRESHOLD: '부족한 단계부터 재시도 권장' 안내");

        // 상한선 도달: low + always_bad_b → full_rounds_used >= max_full_rounds(1) → UNCONVERTIBLE_STOP
        resetState("always_bad_b");
        AiOptions ol = fastOpts("ollama", "");
        ol.ollamaBase = base;
        ol.pipeline = true;
        ol.budget = "low";
        Path outC = work.resolve("out-parity-cap");
        AiRebuildResult rc = AiRebuildService.rebuild(jar, outC, SecurityLimits.defaults(), ol);
        check(rc.parityScore < 90.0, "low+실패: parity < 90 (실제 " + rc.parityScore + ")");
        checkEq(rc.verdict, "UNCONVERTIBLE_STOP", "상한선(max_full_rounds=1) 도달 → UNCONVERTIBLE_STOP");
        Map<String, Object> psC = Json.asObject(readReport(outC.resolve("aimod/ai_rebuild_draft")).get("parity_score"));
        check(((Number) psC.get("full_rounds_used")).intValue() >= ((Number) psC.get("max_full_rounds")).intValue(),
                "full_rounds_used >= max_full_rounds 기록");

        // >=90 PASS: 정상 jar medium (P1/P3에서 확인되지만 명시적으로 재확인)
        resetState("normal");
        AiOptions om = fastOpts("ollama", "");
        om.ollamaBase = base;
        om.pipeline = true;
        om.budget = "medium";
        Path outP = work.resolve("out-parity-pass");
        AiRebuildResult rp = AiRebuildService.rebuild(jar, outP, SecurityLimits.defaults(), om);
        check(rp.parityScore >= 90.0, "정상 jar: parity >= 90 (실제 " + rp.parityScore + ")");
        checkEq(rp.verdict, "PASS", ">=90 → PASS");
        Map<String, Object> psP = Json.asObject(readReport(outP.resolve("aimod/ai_rebuild_draft")).get("parity_score"));
        check(((Number) psP.get("score")).doubleValue() == rp.parityScore, "pipeline_report.json parity_score == 결과 필드");
    }

    static void testSecurity(String base, Path jar) throws Exception {
        section("[P8] 보안: 경로 탈출/절대경로/청크 밖/확장자 차단 + Key 미노출");
        resetState("normal");
        AiOptions o = fastOpts("ollama", "");
        o.ollamaBase = base;
        o.pipeline = true;
        o.budget = "medium";
        hook = (prompt, provider) -> {
            if (prompt.contains("[STAGE2-CHUNK-B]")) {
                List<Object> files = new ArrayList<>();
                files.add(file("geyser/geyser_custom_mappings.json", buildGeyser(prompt, null)));
                files.add(file("../../outside_escape.json", "{}"));
                files.add(file("/abs/evil.json", "{}"));
                files.add(file("geyser/../../escape2.json", "{}"));
                files.add(file("bp/scripts/cross_chunk.js", "export const x = 1;"));
                files.add(file("geyser/evil.exe", "MZ"));
                return filesJson("malicious mixed", files);
            }
            return null;
        };
        Path out = work.resolve("out-security");
        AiRebuildResult res = AiRebuildService.rebuild(jar, out, SecurityLimits.defaults(), o);
        hook = null;
        Path draft = out.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> rep = readReport(draft);
        StringBuilder blocked = new StringBuilder();
        for (Object co : Json.asList(Json.asObject(stageOf(rep, 2)).get("chunks"))) {
            Map<String, Object> ch = Json.asObject(co);
            List<Object> bps = Json.asList(ch.get("blocked_paths"));
            if (bps != null) {
                for (Object b : bps) {
                    Map<String, Object> bm = Json.asObject(b);
                    if (bm != null) blocked.append(bm.get("path")).append(" | ");
                }
            }
        }
        String bs = blocked.toString();
        check(bs.contains("../../outside_escape.json"), "AI 경로 탈출(../../) 차단 기록");
        check(bs.contains("/abs/evil.json"), "AI 절대경로 차단 기록");
        check(bs.contains("geyser/../../escape2.json"), "중간 .. 경로 차단 기록");
        check(bs.contains("bp/scripts/cross_chunk.js"), "청크 허용 접두사 밖 경로 차단 기록");
        check(bs.contains("geyser/evil.exe"), "허용되지 않은 확장자(.exe) 차단 기록");
        check(!Files.exists(out.resolve("aimod/outside_escape.json")), "탈출 파일 실제 미생성(1)");
        check(!Files.exists(out.resolve("aimod/escape2.json")), "탈출 파일 실제 미생성(2)");
        check(!Files.exists(Paths.get("/abs/evil.json")), "/abs/evil.json 미생성");
        check(res.status.equals("ok") || res.status.equals("partial"), "보안 차단 후에도 파이프라인 상태 기록됨: " + res.status);
        // AiRebuildService.validateDraftRelPath 기존 검증과 동일 규칙
        check(AiRebuildService.validateDraftRelPath("../x.java", 8) != null, "validateDraftRelPath: .. 차단");
        check(AiRebuildService.validateDraftRelPath("/abs/x.java", 8) != null, "validateDraftRelPath: 절대경로 차단");
        check(AiRebuildService.validateDraftRelPath("bp/scripts/main.js", 8) == null, "validateDraftRelPath: 정상 경로 허용");
    }

    static void testNoKeyAndEmptyJar(String base, Path jar, Path emptyJar) throws Exception {
        section("[P9] API 키 없음(비-AI 기본 스캐폴드 + 정직한 오류) & 빈 jar 방어");
        resetState("normal");
        AiOptions o = fastOpts("auto", "");
        o.ollamaBase = "http://127.0.0.1:1";
        o.lmstudioBase = "http://127.0.0.1:1";
        o.geminiKey = "";
        o.deepseekKey = "";
        o.openaiKey = "";
        o.claudeKey = "";
        o.pipeline = true;
        o.budget = "auto";
        Path out = work.resolve("out-nokey");
        AiRebuildResult res = AiRebuildService.rebuild(jar, out, SecurityLimits.defaults(), o);
        Path draft = out.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> rep = readReport(draft);
        checkEq(res.status, "error", "키 없음: 상태 error (억지 성공 아님)");
        check(res.error != null && res.error.contains("사용 가능한 AI 제공자를 찾지 못했습니다"), "키 없음: 정직한 안내");
        checkEq(Json.asObject(rep.get("gate0")).get("status"), "SKIPPED_NO_KEY", "키 없음: Gate0 SKIPPED_NO_KEY");
        checkEq(chunkOf(rep, "A").get("status"), "SKIPPED_NO_KEY", "키 없음: Chunk A SKIPPED_NO_KEY");
        checkEq(Json.asObject(rep.get("budget")).get("effective"), "unused(no_ai_key)", "키 없음: 예산 unused(no_ai_key)");
        for (String p : new String[]{"analysis_blueprint.json", "files/rp/rp_manifest.json", "files/geyser/geyser_custom_mappings.json",
                "files/bp/manifest.json", "files/bp/scripts/main.js", "files/paper_bridge/plugin.yml",
                "files/paper_bridge/src/main/java/com/geonhu/bridge/BridgePlugin.java", "pipeline_report.json", "파이프라인_검증리포트.txt"}) {
            check(Files.isRegularFile(draft.resolve(p)), "키 없음: 비-AI 산출물 생성 " + p);
        }
        check(res.parityScore < 90.0 && !"PASS".equals(res.verdict), "키 없음: parity<90, PASS 아님");

        // 빈 jar: Stage1 경고 + 스캐폴드 생성 + 크래시 없음
        resetState("normal");
        AiOptions oe = fastOpts("ollama", "");
        oe.ollamaBase = base;
        oe.pipeline = true;
        oe.budget = "low";
        Path outE = work.resolve("out-empty");
        AiRebuildResult re = AiRebuildService.rebuild(emptyJar, outE, SecurityLimits.defaults(), oe);
        check(!"예상치 못한 오류".equals(re.error == null ? "" : re.error), "빈 jar: 예외 크래시 없음");
        Path draftE = outE.resolve("empty-0.0.1/ai_rebuild_draft");
        check(Files.isRegularFile(draftE.resolve("analysis_blueprint.json")), "빈 jar: 블루프린트 생성");
        if (Files.isRegularFile(draftE.resolve("pipeline_report.json"))) {
            Map<String, Object> repE = readReport(draftE);
            List<Object> warns = Json.asList(Json.asObject(stageOf(repE, 1).get("gate")).get("warnings"));
            boolean emptyWarn = false;
            if (warns != null) {
                for (Object w : warns) {
                    if (String.valueOf(w).contains("빈 모드 jar")) emptyWarn = true;
                }
            }
            check(emptyWarn, "빈 jar: Stage1 경고에 '빈 모드 jar' 안내 포함");
        }
    }

    static void testValidationHelpers() {
        section("[P10] 검증 헬퍼(정적 JS/Java, manifest UUID/의존성, 텍스처, 예산 auto 헬퍼)");
        check(!AiPipelineService.staticJsCheck("export function broken( { return 1;").isEmpty(), "정적 JS: 닫히지 않은 괄호 검출");
        boolean strErr = false;
        for (String e : AiPipelineService.staticJsCheck("export const a = \"unterminated;\nexport function ok() {}\n")) {
            if (e.contains("문자열")) strErr = true;
        }
        check(strErr, "정적 JS: 닫히지 않은 문자열 검출");
        check(AiPipelineService.staticJsCheck("export default function ok() { return 1; }\n").isEmpty(), "정적 JS: 정상 export 통과");
        boolean expErr = false;
        for (String e : AiPipelineService.staticJsCheck("export if (x) { }\n")) {
            if (e.contains("export")) expErr = true;
        }
        check(expErr, "정적 JS: 잘못된 export 구문 검출");

        Path fakeFiles = work.resolve("validation-files");
        try {
            Files.createDirectories(fakeFiles.resolve("bp").resolve("scripts"));
            Files.writeString(fakeFiles.resolve("bp").resolve("scripts").resolve("main.js"), AiPipelineService.scaffoldForChunk(AiPipelineService.CHUNKS.get(2), emptyBp(), emptyInfo()).get("bp/scripts/main.js"));
        } catch (IOException ignored) {
        }
        String badMan = "{\"format_version\":2,\"header\":{\"name\":\"x\",\"description\":\"y\",\"uuid\":\"not-a-uuid\"},"
                + "\"modules\":[{\"type\":\"script\",\"language\":\"javascript\",\"entry\":\"scripts/main.js\"}],\"dependencies\":[]}";
        List<String> manErrs = AiPipelineService.validateBpManifest(badMan, fakeFiles).errors;
        check(String.join("|", manErrs).contains("header.uuid"), "manifest 검증: 잘못된 UUID 검출");
        check(String.join("|", manErrs).contains("@minecraft/server"), "manifest 검증: @minecraft/server 의존성 누락 검출");
        AiPipelineService.AssetInfo info = emptyInfo();
        info.rpDir = fakeFiles.resolve("rp");
        String rpBad = "{\"format_version\":2,\"header\":{\"name\":\"n\",\"description\":\"d\",\"uuid\":\"" + UUID.randomUUID()
                + "\",\"version\":[1,0,0]},\"modules\":[{\"type\":\"resources\",\"uuid\":\"" + UUID.randomUUID()
                + "\",\"version\":[1,0,0]}],\"textures\":{\"item\":{\"k\":\"textures/no/such_file\"}}}";
        List<String> rpErrs = AiPipelineService.validateRpManifest(rpBad, info, fakeFiles).errors;
        check(String.join("|", rpErrs).contains("존재하지 않습니다"), "RP manifest 검증: 없는 텍스처 경로 검출");
        String gyBad = "{\"format_version\":2,\"items\":{\"aimod:x\":[{\"type\":\"definition\",\"model\":\"BAD ID!!\"}]}}";
        check(!AiPipelineService.validateGeyserMapping(gyBad, emptyBp(), info).errors.isEmpty(), "Geyser 매핑 검증: 잘못된 모델 식별자 검출");
        String ymlBad = "name: X\nversion: 1\nmain: com.geonhu.bridge.BridgePlugin\n";
        check(String.join("|", AiPipelineService.validatePluginYml(ymlBad, fakeFiles)).contains("api-version"), "plugin.yml 검증: 필수 키 누락 검출");

        // 예산 auto 규칙
        AiPipelineService.BudgetState local = AiPipelineService.resolveBudget("auto", "ollama");
        AiPipelineService.BudgetState local2 = AiPipelineService.resolveBudget("auto", "lmstudio");
        AiPipelineService.BudgetState api = AiPipelineService.resolveBudget("auto", "claude");
        AiPipelineService.BudgetState api2 = AiPipelineService.resolveBudget("auto", "gemini");
        checkEq(local.effective, "unlimited", "auto+ollama → unlimited");
        checkEq(local2.effective, "unlimited", "auto+lmstudio → unlimited");
        checkEq(api.effective, "medium", "auto+claude → medium");
        checkEq(api2.effective, "medium", "auto+gemini → medium");
        checkEq(AiPipelineService.resolveBudget("unlimited", "claude").effective, "unlimited", "직접 지정 unlimited 유지");
        check(AiOptions.isLocalProvider("ollama") && AiOptions.isLocalProvider("lmstudio") && !AiOptions.isLocalProvider("claude"),
                "isLocalProvider 구분");
        check(AiOptions.isBudgetMode("adaptive") && AiOptions.isBudgetMode("auto") && !AiOptions.isBudgetMode("bogus"),
                "isBudgetMode 검증");
        // 정적 Java 검사
        check(!AiPipelineService.staticJavaCheck("package com.geonhu.bridge; public class BridgePlugin { ", "paper_bridge/src/main/java/com/geonhu/bridge/BridgePlugin.java").errors.isEmpty(),
                "정적 Java 검사: 닫히지 않은 중괄호 검출");
    }

    static void testGeyserExtensionAndModes(String base, Path jar) throws Exception {
        section("[P11] Chunk E Geyser Extension + 출력 모드 선택 + BedrockBundler 안내");
        // P1(normal) 산출물 재확인: out-normal
        Path draftN = work.resolve("out-normal/aimod/ai_rebuild_draft");
        Map<String, Object> repN = readReport(draftN);
        Map<String, Object> chE = chunkOf(repN, "E");
        check(chE != null && "PASSED".equals(chE.get("status")), "full 모드: Chunk E PASSED");
        check(Files.isRegularFile(draftN.resolve("files/geyser_ext/extension.yml")), "full 모드: geyser_ext/extension.yml 생성");
        Path extJava = draftN.resolve("files/geyser_ext/src/main/java/com/geonhu/geyserext/AimodBridgeExtension.java");
        check(Files.isRegularFile(extJava), "full 모드: Geyser Extension Java 생성");
        if (Files.isRegularFile(extJava)) {
            String jt = readText(extJava);
            check(jt.contains("implements Extension") && jt.contains("@Subscribe"), "Extension Java: implements Extension + @Subscribe");
            check(jt.contains("GeyserDefineCustomItemsEvent") && jt.contains("NonVanillaCustomItemDefinition")
                    && jt.contains("Identifier.of("), "Extension Java: GeyserDefineCustomItemsEvent + NonVanillaCustomItemDefinition + Identifier.of");
            String extTxt = readText(draftN.resolve("files/geyser_ext/extension.yml"));
            check(extTxt.contains("api: 2.9.3") && extTxt.contains("main: com.geonhu.geyserext."), "extension.yml: api/main 메타 키");
        }
        Map<String, Object> omN = Json.asObject(repN.get("output_mode"));
        check(omN != null && "full".equals(omN.get("id")), "리포트 output_mode.id=full");
        check(String.valueOf(omN.get("chunks")).contains("E"), "full 모드 청크 목록에 E 포함");
        Map<String, Object> bbN = Json.asObject(repN.get("bedrockbundler_guide"));
        Map<String, Object> reqN = bbN == null ? null : Json.asObject(bbN.get("requires"));
        check(reqN != null && String.valueOf(reqN.get("java")).contains("21+")
                && String.valueOf(reqN.get("server")).contains("1.21.4+")
                && String.valueOf(reqN.get("geyser")).contains("2.11.0+"), "BedrockBundler 요구사항(Java 21+/Paper 1.21.4+/Geyser 2.11.0+)");
        String txtN = readText(draftN.resolve("파이프라인_검증리포트.txt"));
        check(txtN.contains("BedrockBundler") && txtN.contains("enable-custom-content: true"), "텍스트 리포트: BedrockBundler + enable-custom-content 안내");
        check(txtN.contains("출력 모드") && txtN.contains("Geyser Extension"), "텍스트 리포트: 출력 모드/Geyser Extension 안내");

        // rp-mapping 모드
        resetState("normal");
        AiOptions oRp = fastOpts("ollama", "");
        oRp.ollamaBase = base;
        oRp.pipeline = true;
        oRp.budget = "auto";
        oRp.outputMode = "rp-mapping";
        Path outRp = work.resolve("out-mode-rp");
        AiRebuildResult rRp = AiRebuildService.rebuild(jar, outRp, SecurityLimits.defaults(), oRp);
        Path draftRp = outRp.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> repRp = readReport(draftRp);
        checkEq(rRp.status, "ok", "rp-mapping 모드: 상태 ok");
        checkEq(Json.asObject(repRp.get("output_mode")).get("id"), "rp-mapping", "rp-mapping 모드: output_mode.id 기록");
        checkEq(Json.asList(Json.asObject(stageOf(repRp, 2)).get("chunks")).size(), 2, "rp-mapping 모드: 청크 2개(A,B)만 실행");
        check(!Files.exists(draftRp.resolve("files/geyser_ext")) && !Files.exists(draftRp.resolve("files/bp")), "rp-mapping 모드: geyser_ext/bp 폴더 미생성");
        check(rRp.parityScore >= 90.0 && "PASS".equals(rRp.verdict), "rp-mapping 모드: 모드 기준 정규화 parity PASS");

        // geyser-extension 모드
        resetState("normal");
        AiOptions oGe = fastOpts("ollama", "");
        oGe.ollamaBase = base;
        oGe.pipeline = true;
        oGe.budget = "auto";
        oGe.outputMode = "geyser-extension";
        Path outGe = work.resolve("out-mode-ge");
        AiRebuildResult rGe = AiRebuildService.rebuild(jar, outGe, SecurityLimits.defaults(), oGe);
        Path draftGe = outGe.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> repGe = readReport(draftGe);
        checkEq(rGe.status, "ok", "geyser-extension 모드: 상태 ok");
        checkEq(Json.asList(Json.asObject(stageOf(repGe, 2)).get("chunks")).size(), 1, "geyser-extension 모드: 청크 E 만 실행");
        check(Files.isDirectory(draftGe.resolve("files/geyser_ext")) && !Files.exists(draftGe.resolve("files/rp")), "geyser-extension 모드: files 는 geyser_ext/ 만");
        check(rGe.parityScore >= 90.0 && "PASS".equals(rGe.verdict), "geyser-extension 모드: parity PASS");

        // geyser-extension 무키 스캐폴드
        resetState("normal");
        AiOptions oNk = fastOpts("auto", "");
        oNk.ollamaBase = "http://127.0.0.1:1";
        oNk.lmstudioBase = "http://127.0.0.1:1";
        oNk.geminiKey = ""; oNk.deepseekKey = ""; oNk.openaiKey = ""; oNk.claudeKey = "";
        oNk.pipeline = true;
        oNk.outputMode = "geyser-extension";
        Path outNk = work.resolve("out-mode-ge-nokey");
        AiRebuildResult rNk = AiRebuildService.rebuild(jar, outNk, SecurityLimits.defaults(), oNk);
        Path draftNk = outNk.resolve("aimod/ai_rebuild_draft");
        Map<String, Object> repNk = readReport(draftNk);
        checkEq(Json.asList(Json.asObject(stageOf(repNk, 2)).get("chunks")).size(), 1, "geyser-ext 무키: 청크 E 만");
        checkEq(chunkOf(repNk, "E").get("status"), "SKIPPED_NO_KEY", "geyser-ext 무키: SKIPPED_NO_KEY");
        Path nkYml = draftNk.resolve("files/geyser_ext/extension.yml");
        check(Files.isRegularFile(nkYml), "geyser-ext 무키: 비-AI extension.yml 스캐폴드 생성");
        if (Files.isRegularFile(nkYml)) {
            List<String> eerr = AiPipelineService.validateExtensionYml(readText(nkYml), draftNk.resolve("files"));
            check(eerr.isEmpty(), "geyser-ext 무키: 스캐폴드 extension.yml 검증 통과 (" + eerr + ")");
            List<Path> jp = new ArrayList<>();
            try (Stream<Path> w = Files.walk(draftNk.resolve("files/geyser_ext"))) {
                w.filter(p -> p.toString().endsWith(".java")).forEach(jp::add);
            }
            checkEq(jp.size(), 1, "geyser-ext 무키: Java 스캐폴드 1개");
            if (!jp.isEmpty()) {
                String rel = draftNk.resolve("files").relativize(jp.get(0)).toString().replace('\\', '/');
                List<String> jerr = AiPipelineService.validateGeyserExtJava(readText(jp.get(0)), rel);
                check(jerr.isEmpty(), "geyser-ext 무키: Java 스캐폴드 검증 통과 (" + jerr + ")");
            }
        }

        // 검증 오류 검출력
        String badYml = "id: Bad ID!!\nname: bad name!\nmain: com.geonhu.geyserext.NoClass\napi: 2.9\n";
        List<String> berr = AiPipelineService.validateExtensionYml(badYml, draftNk.resolve("files"));
        String bj = String.join("|", berr);
        check(bj.contains("id 형식") && bj.contains("name 형식") && bj.contains("api 형식")
                && bj.contains("필수 키 누락: version") && bj.contains("main 클래스 파일이 없습니다"), "extension.yml 검증: 잘못된 id/name/api/누락/클래스 부재 검출");
        List<String> jbad = AiPipelineService.validateGeyserExtJava("package x;\npublic class A { }\n", "geyser_ext/src/main/java/x/A.java");
        String jbs = String.join("|", jbad);
        check(jbs.contains("implements Extension") && jbs.contains("GeyserDefineCustomItemsEvent")
                && jbs.contains("NonVanillaCustomItemDefinition") && jbs.contains("@Subscribe"), "Extension Java 검증: implements/이벤트/정의/@Subscribe 누락 검출");
        // 모드 별칭/정규화
        checkEq(AiOptions.normalizeOutputMode("rp_mapping"), "rp-mapping", "출력 모드 별칭 rp_mapping → rp-mapping");
        checkEq(AiOptions.normalizeOutputMode(""), "full", "출력 모드 미지정 → full");
        checkEq(AiPipelineService.resolveOutputMode("nonsense").id, "full", "출력 모드 미인식 → full 폴백");
        checkEq(AiPipelineService.activeChunks(AiPipelineService.resolveOutputMode("geyser-extension")).size(), 1, "activeChunks(geyser-extension) = 1");
    }

    static Map<String, Object> emptyBp() {
        Map<String, Object> bp = new LinkedHashMap<>();
        bp.put("mod", new LinkedHashMap<>(Map.of("id", "aimod", "name", "AI Test Mod", "version", "1.2.3")));
        bp.put("source_jar", new LinkedHashMap<>(Map.of("sha256", "abc123")));
        bp.put("items", new ArrayList<>());
        bp.put("blocks", new ArrayList<>());
        bp.put("textures", new LinkedHashMap<>(Map.of("files", new ArrayList<>(), "count", 0L)));
        return bp;
    }

    static AiPipelineService.AssetInfo emptyInfo() {
        AiPipelineService.AssetInfo info = new AiPipelineService.AssetInfo();
        info.rpDir = work.resolve("no-rp");
        return info;
    }
}
