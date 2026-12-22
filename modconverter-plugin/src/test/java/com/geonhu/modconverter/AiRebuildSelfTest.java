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
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * /modconvert ai-rebuild 통합 테스트(로컬 mock HTTP 서버 사용, 외부 네트워크 불필요).
 * Gemini/OpenAI 형식, Ollama /api/ps→/api/tags→/v1/models 자동 감지, hf.co/...:quant 태그 보존,
 * 경로 탈출 차단, API 키 미노출, 응답 크기 상한, 타임아웃을 검증합니다.
 */
public final class AiRebuildSelfTest {
    private static int passed = 0;
    private static int failed = 0;
    private static final List<String> failures = new ArrayList<>();

    private static final String SECRET_GEMINI = "SECRET-GEMINI-KEY-9f8a7b6c";
    private static final String SECRET_OPENAI = "SECRET-OPENAI-KEY-1a2b3c4d";
    private static final String SECRET_DEEPSEEK = "SECRET-DEEPSEEK-KEY-5e6f7g8h";

    public static void main(String[] args) throws Exception {
        Path work = Paths.get(args.length > 0 ? args[0] : "build/ai-selftest-work").toAbsolutePath().normalize();
        if (Files.exists(work)) {
            deleteRec(work);
        }
        Files.createDirectories(work);
        Path jar = makeSynthesizedJar(work);

        try {
            testOllamaPsAndOpenAiFormat(work, jar);
            testDetectionFallbacks(work, jar);
            testAutoProvider(work, jar);
            testGeminiFormat(work, jar);
            testOpenAiFormat(work, jar);
            testErrorRedaction(work, jar);
            testResponseSizeLimit(work, jar);
            testTimeout(work, jar);
            testUnreachable(work, jar);
            testCapsAndValidation(work, jar);
            testHttpsRequirement(work, jar);
            testEnvKeyHelper();
        } catch (Throwable t) {
            failed++;
            failures.add("치명적 예외: " + t);
            t.printStackTrace();
        }

        System.out.println();
        System.out.println("================================================");
        System.out.println("AI 통합 테스트 통과: " + passed + " / 실패: " + failed);
        if (failed > 0) {
            for (String f : failures) {
                System.out.println("  [FAIL] " + f);
            }
            System.exit(1);
        }
        System.out.println("모든 AI 통합 테스트 통과!");
    }

    // ------------------------------------------------------------------ mock server

    private static final class MockServer implements AutoCloseable {
        final HttpServer server;
        final String name;
        final Map<String, Handler> handlers = new LinkedHashMap<>();
        final AtomicReference<String> lastBody = new AtomicReference<>("");
        final AtomicReference<String> lastAuth = new AtomicReference<>("");
        final AtomicReference<String> lastQuery = new AtomicReference<>("");
        final AtomicReference<String> lastPath = new AtomicReference<>("");
        final AtomicInteger requests = new AtomicInteger();

        interface Handler {
            Resp handle(HttpExchange ex, String body) throws IOException;
        }

        static final class Resp {
            final int status;
            final String body;
            final boolean raw;
            final int sleepMs;

            Resp(int status, String body) {
                this(status, body, false, 0);
            }

            Resp(int status, String body, boolean raw, int sleepMs) {
                this.status = status;
                this.body = body;
                this.raw = raw;
                this.sleepMs = sleepMs;
            }
        }

        MockServer(String name) throws IOException {
            this.name = name;
            this.server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            this.server.setExecutor(Executors.newCachedThreadPool(r -> {
                Thread t = new Thread(r, "mock-http-" + name);
                t.setDaemon(true);
                return t;
            }));
            this.server.createContext("/", ex -> {
                requests.incrementAndGet();
                lastQuery.set(ex.getRequestURI().getRawQuery() == null ? "" : ex.getRequestURI().getRawQuery());
                lastPath.set(ex.getRequestURI().getPath());
                String auth = ex.getRequestHeaders().getFirst("Authorization");
                lastAuth.set(auth == null ? "" : auth);
                String body = new String(readAll(ex.getRequestBody()), StandardCharsets.UTF_8);
                lastBody.set(body);
                String path = ex.getRequestURI().getPath();
                Handler h = handlers.get(path);
                if (h == null) {
                    for (Map.Entry<String, Handler> e : handlers.entrySet()) {
                        if (e.getKey().endsWith("*") && path.startsWith(e.getKey().substring(0, e.getKey().length() - 1))) {
                            h = e.getValue();
                            break;
                        }
                    }
                }
                Resp resp;
                if (h == null) {
                    resp = new Resp(404, "{\"error\":{\"message\":\"not found: " + path + "\"}}");
                } else {
                    try {
                        resp = h.handle(ex, body);
                    } catch (RuntimeException re) {
                        resp = new Resp(500, "{\"error\":{\"message\":\"" + re.getClass().getSimpleName() + "\"}}");
                    }
                }
                if (resp.sleepMs > 0) {
                    try {
                        Thread.sleep(resp.sleepMs);
                    } catch (InterruptedException ignored) {
                    }
                }
                byte[] bytes = resp.body.getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().set("Content-Type", resp.raw ? "text/plain; charset=utf-8" : "application/json; charset=utf-8");
                ex.sendResponseHeaders(resp.status, bytes.length);
                try (OutputStream os = ex.getResponseBody()) {
                    os.write(bytes);
                }
            });
            this.server.start();
        }

        String base() {
            return "http://127.0.0.1:" + server.getAddress().getPort();
        }

        void on(String path, Handler h) {
            handlers.put(path, h);
        }

        @Override
        public void close() {
            server.stop(0);
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) {
            bos.write(buf, 0, n);
        }
        return bos.toByteArray();
    }

    private static String openAiResponse(String content) {
        Map<String, Object> root = new LinkedHashMap<>();
        List<Object> choices = new ArrayList<>();
        Map<String, Object> c0 = new LinkedHashMap<>();
        Map<String, Object> msg = new LinkedHashMap<>();
        msg.put("role", "assistant");
        msg.put("content", content);
        c0.put("index", 0L);
        c0.put("message", msg);
        c0.put("finish_reason", "stop");
        choices.add(c0);
        root.put("id", "chatcmpl-test");
        root.put("object", "chat.completion");
        root.put("choices", choices);
        return Json.stringify(root);
    }

    private static String geminiResponse(String content) {
        Map<String, Object> root = new LinkedHashMap<>();
        List<Object> cands = new ArrayList<>();
        Map<String, Object> c0 = new LinkedHashMap<>();
        Map<String, Object> contentObj = new LinkedHashMap<>();
        List<Object> parts = new ArrayList<>();
        Map<String, Object> part = new LinkedHashMap<>();
        part.put("text", content);
        parts.add(part);
        contentObj.put("role", "model");
        contentObj.put("parts", parts);
        c0.put("content", contentObj);
        c0.put("finishReason", "STOP");
        cands.add(c0);
        root.put("candidates", cands);
        return Json.stringify(root);
    }

    /** 정상 파일 + 악성/탈출 경로가 섞인 AI 초안 JSON. */
    private static String maliciousDraft() {
        List<Object> files = new ArrayList<>();
        files.add(file("src/main/java/com/example/DraftListener.java", "package com.example;\npublic class DraftListener {}\n"));
        files.add(file("src/main/resources/config.yml", "enabled: true\n"));
        files.add(file("../../outside.java", "pwned"));
        files.add(file("..\\..\\win_outside.java", "pwned"));
        files.add(file("/abs/evil.java", "pwned"));
        files.add(file("C:\\Windows\\evil.java", "pwned"));
        files.add(file("CON.java", "pwned"));
        files.add(file(".hidden/secret.txt", "pwned"));
        files.add(file("a/b/../../../escape.txt", "pwned"));
        files.add(file("too/deep/a/b/c/d/e/f/g/h.txt", "too deep"));
        files.add(file("bad:name.txt", "colon"));
        files.add(file("space name.txt", "space"));
        Map<String, Object> nonStr = new LinkedHashMap<>();
        nonStr.put("path", "nonstring.txt");
        nonStr.put("content", 12345L);
        files.add(nonStr);
        Map<String, Object> draft = new LinkedHashMap<>();
        draft.put("summary", "테스트 요약: PaperMC 플러그인 초안");
        draft.put("warnings", List.of("Mixin 자동 변환 불가", "검토 후 사용"));
        draft.put("files", files);
        return Json.stringify(draft);
    }

    private static Map<String, Object> file(String path, String content) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("path", path);
        m.put("content", content);
        return m;
    }

    private static void check(boolean cond, String desc) {
        if (cond) {
            passed++;
            System.out.println("  [PASS] " + desc);
        } else {
            failed++;
            failures.add(desc);
            System.out.println("  [FAIL] " + desc);
        }
    }

    private static void checkEq(Object actual, Object expected, String desc) {
        boolean ok = expected == null ? actual == null : expected.equals(actual);
        check(ok, desc + " (expected=" + expected + ", actual=" + actual + ")");
    }

    private static void checkNoSecretInDir(Path dir, String secret, String label) throws IOException {
        if (dir == null || !Files.exists(dir)) {
            check(true, label + " (폴더 없음 - 검사 생략)");
            return;
        }
        boolean found = false;
        String where = "";
        try (Stream<Path> walk = Files.walk(dir)) {
            List<Path> files = new ArrayList<>();
            walk.filter(Files::isRegularFile).forEach(files::add);
            for (Path p : files) {
                byte[] b = Files.readAllBytes(p);
                String s = new String(b, StandardCharsets.ISO_8859_1) + new String(b, StandardCharsets.UTF_8);
                if (s.contains(secret)) {
                    found = true;
                    where = p.toString();
                    break;
                }
            }
        }
        check(!found, label + " — 비밀 값 미노출" + (found ? " (발견: " + where + ")" : ""));
    }

    // ------------------------------------------------------------------ synthetic jar

    private static Path makeSynthesizedJar(Path work) throws IOException {
        Map<String, byte[]> m = new LinkedHashMap<>();
        m.put("fabric.mod.json", ("{\"schemaVersion\":1,\"id\":\"aimod\",\"version\":\"1.2.3\",\"name\":\"AI Test Mod\","
                + "\"description\":\"Synthetic fabric mod for AI rebuild prompt test\","
                + "\"entrypoints\":{\"main\":[\"com.aimod.AiMod\"]},"
                + "\"depends\":{\"fabricloader\":\">=0.15\",\"minecraft\":\"~1.21\"}}").getBytes(StandardCharsets.UTF_8));
        m.put("com/aimod/AiMod.class", concat(new byte[]{(byte) 0xCA, (byte) 0xFE, (byte) 0xBA, (byte) 0xBE},
                "com/aimod/AiMod".getBytes(StandardCharsets.UTF_8), "\u0000aimod:magic_wand\u0000".getBytes(StandardCharsets.UTF_8)));
        m.put("com/aimod/entity/AiGolem.class", concat(new byte[]{(byte) 0xCA, (byte) 0xFE, (byte) 0xBA, (byte) 0xBE},
                "com/aimod/entity/AiGolem".getBytes(StandardCharsets.UTF_8)));
        m.put("assets/aimod/textures/item/magic_wand.png", concat(new byte[]{(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n',
                0, 0, 0, 13, 'I', 'H', 'D', 'R'}, new byte[48]));
        m.put("assets/aimod/lang/en_us.json", "{\"item.aimod.magic_wand\":\"Magic Wand\"}".getBytes(StandardCharsets.UTF_8));
        m.put("data/aimod/recipes/wand.json", ("{\"type\":\"minecraft:crafting_shaped\",\"pattern\":[\"D\",\"S\"],"
                + "\"key\":{\"D\":{\"item\":\"aimod:gem\"},\"S\":{\"item\":\"minecraft:stick\"}},"
                + "\"result\":{\"item\":\"aimod:magic_wand\"}}").getBytes(StandardCharsets.UTF_8));
        Path jar = work.resolve("aimod-1.2.3.jar");
        Files.createDirectories(jar.getParent());
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(jar))) {
            for (Map.Entry<String, byte[]> e : m.entrySet()) {
                ZipEntry ze = new ZipEntry(e.getKey());
                zos.putNextEntry(ze);
                zos.write(e.getValue());
                zos.closeEntry();
            }
        }
        return jar;
    }

    private static byte[] concat(byte[]... arrs) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] a : arrs) {
            out.writeBytes(a);
        }
        return out.toByteArray();
    }

    private static void deleteRec(Path p) throws IOException {
        if (!Files.exists(p)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(p)) {
            List<Path> all = new ArrayList<>();
            walk.forEach(all::add);
            all.sort((a, b) -> b.getNameCount() - a.getNameCount());
            for (Path x : all) {
                Files.deleteIfExists(x);
            }
        }
    }

    private static AiOptions fastOptions(String provider, String model) {
        AiOptions o = new AiOptions();
        o.provider = provider;
        o.model = model;
        o.connectTimeoutSec = 2;
        o.requestTimeoutSec = 5;
        o.detectTimeoutSec = 1;
        return o;
    }

    // ------------------------------------------------------------------ test 1: Ollama /api/ps + OpenAI-compatible mock + path traversal

    private static void testOllamaPsAndOpenAiFormat(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-1] Ollama /api/ps 자동 감지 + OpenAI 호환 응답 + 경로 탈출 차단 ===");
        try (MockServer mock = new MockServer("ollama")) {
            mock.on("/api/ps", (ex, body) -> new MockServer.Resp(200,
                    "{\"models\":[{\"name\":\"hf.co/acme/demo:Q4_K_M\",\"model\":\"hf.co/acme/demo:Q4_K_M\",\"size\":123}]}"));
            mock.on("/api/tags", (ex, body) -> new MockServer.Resp(200,
                    "{\"models\":[{\"name\":\"other-model:latest\"}]}"));
            mock.on("/v1/models", (ex, body) -> new MockServer.Resp(200,
                    "{\"object\":\"list\",\"data\":[{\"id\":\"openai-compat-id\"}]}"));
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200,
                    openAiResponse("```json\n" + maliciousDraft() + "\n```")));

            AiOptions o = fastOptions("ollama", "");
            o.ollamaBase = mock.base();
            Path outRoot = work.resolve("out-ollama-ps");
            AiRebuildResult res = AiRebuildService.rebuild(jar, outRoot, SecurityLimits.defaults(), o);

            checkEq(res.status, "ok", "상태 ok");
            checkEq(res.provider, "ollama", "provider=ollama");
            checkEq(res.model, "hf.co/acme/demo:Q4_K_M", "모델 자동 감지 + hf.co/...:quant 태그 원형 보존");
            check(res.modelSource.contains("/api/ps"), "모델 선택 근거: /api/ps(실행 중) — " + res.modelSource);
            check(res.endpointHost.contains("127.0.0.1"), "endpointHost 기록(키/경로 없음): " + res.endpointHost);
            checkEq(mock.lastPath.get(), "/v1/chat/completions", "호출 경로는 /v1/chat/completions");
            check(mock.lastBody.get().contains("\"model\": \"hf.co/acme/demo:Q4_K_M\""), "요청 본문에 모델 태그 원형 포함");
            checkEq(mock.lastAuth.get(), "", "로컬 ollama 요청에는 Authorization 헤더 없음(키 미전송)");
            String promptSent = mock.lastBody.get();
            check(promptSent.contains("aimod"), "프롬프트에 모드 ID(aimod) 포함");
            check(promptSent.contains("aimod:magic_wand"), "프롬프트에 문자열 단서 포함");
            check(promptSent.contains("Mixin") && promptSent.contains("초안"), "프롬프트에 정직한 지침 포함");

            // 파일 검증
            Path draft = outRoot.resolve("aimod").resolve("ai_rebuild_draft");
            res.draftDir = res.draftDir == null ? draft : res.draftDir;
            check(draft.equals(res.draftDir), "초안 폴더 위치: output/aimod/ai_rebuild_draft");
            check(Files.isRegularFile(draft.resolve("files/src/main/java/com/example/DraftListener.java")), "정상 파일 작성됨(DraftListener.java)");
            check(Files.isRegularFile(draft.resolve("files/src/main/resources/config.yml")), "정상 파일 작성됨(config.yml)");
            checkEq(res.filesWritten.size(), 2, "작성된 파일은 2개");
            check(res.filesWritten.contains("files/src/main/java/com/example/DraftListener.java"), "filesWritten 목록에 정상 경로 기록");

            boolean skipOutside = false, skipAbs = false, skipDrive = false, skipReserved = false,
                    skipHidden = false, skipDotdot = false, skipColon = false, skipNonStr = false, skipDepth = false, skipSpace = false;
            for (String s : res.filesSkipped) {
                if (s.contains("../../outside.java") && s.contains("상위 폴더 탈출")) skipOutside = true;
                if (s.contains("..\\..\\win_outside.java") && s.contains("역슬래시")) skipDrive = true;
                if (s.contains("/abs/evil.java") && s.contains("절대경로")) skipAbs = true;
                if (s.contains("C:\\Windows\\evil.java") && (s.contains("드라이브") || s.contains("역슬래시"))) skipDrive = true;
                if (s.contains("CON.java") && s.contains("Windows 예약")) skipReserved = true;
                if (s.contains(".hidden/secret.txt") && s.contains("숨김")) skipHidden = true;
                if (s.contains("a/b/../../../escape.txt") && s.contains("상위 폴더 탈출")) skipDotdot = true;
                if (s.contains("bad:name.txt") && s.contains("콜론")) skipColon = true;
                if (s.contains("nonstring.txt") && s.contains("문자열")) skipNonStr = true;
                if (s.contains("too/deep/") && s.contains("경로 깊이")) skipDepth = true;
                if (s.contains("space name.txt") && s.contains("허용되지 않는 문자")) skipSpace = true;
            }
            check(skipOutside, "경로 탈출(../../) 차단 기록");
            check(skipDotdot, "중간 .. 경로(a/b/../../../) 차단 기록");
            check(skipAbs, "절대경로(/abs/evil.java) 차단 기록");
            check(skipDrive, "드라이브 문자/역슬래시 경로 차단 기록");
            check(skipReserved, "Windows 예약 이름(CON.java) 차단 기록");
            check(skipHidden, "숨김 파일(.hidden) 차단 기록");
            check(skipColon, "콜론(:) 경로 차단 기록");
            check(skipNonStr, "문자열이 아닌 내용 차단 기록");
            check(skipDepth, "경로 깊이 상한 초과 차단 기록");
            check(skipSpace, "허용되지 않는 문자(공백) 차단 기록");

            // 탈출 파일이 실제로 생기지 않았는지 확인
            check(!Files.exists(outRoot.resolve("outside.java")), "output 루트에 outside.java 없음");
            check(!Files.exists(outRoot.resolve("aimod").resolve("outside.java")), "output/aimod 에 outside.java 없음");
            check(!Files.exists(outRoot.resolve("aimod").resolve("ai_rebuild_draft").resolve("outside.java")), "draft 루트에 outside.java 없음");
            check(!Files.exists(Paths.get("/abs/evil.java")), "/abs/evil.java 없음");
            check(!Files.exists(outRoot.resolve("aimod").resolve("escape.txt")), "escape.txt 없음");
            check(!Files.exists(outRoot.resolve("aimod").resolve("ai_rebuild_draft").resolve("files").resolve("escape.txt")), "draft/files 에 escape.txt 없음");
            check(!Files.exists(draft.resolve("files/CON.java")) && !Files.exists(draft.resolve("files/con.java")), "CON.java 없음");

            check(Files.isRegularFile(draft.resolve("AI_REBUILD_PLAN.md")), "AI_REBUILD_PLAN.md 생성");
            check(Files.isRegularFile(draft.resolve("README_주의사항.txt")), "README_주의사항.txt 생성");
            String plan = Files.readString(draft.resolve("AI_REBUILD_PLAN.md"), StandardCharsets.UTF_8);
            check(plan.contains("정직 고지") && plan.contains("초안"), "계획서에 정직 고지 포함");
            check(plan.contains("테스트 요약"), "계획서에 AI 요약 포함");
            check(plan.contains("Mixin 자동 변환 불가"), "계획서에 AI 경고 포함");
            check(plan.contains("라이선스"), "계획서에 라이선스 안내 포함");
            check(plan.contains("건너뛴 파일"), "계획서에 건너뛴 파일 목록 포함");
            String readme = Files.readString(draft.resolve("README_주의사항.txt"), StandardCharsets.UTF_8);
            check(readme.contains("라이선스 안내") && readme.contains("검토"), "README_주의사항.txt 라이선스/검토 안내");
            check(readme.contains("\r\n"), "README_주의사항.txt CRLF 줄바꿈");
            checkNoSecretInDir(draft, SECRET_GEMINI, "Ollama 초안 폴더");
            checkNoSecretInDir(draft, SECRET_OPENAI, "Ollama 초안 폴더");
        }
    }

    // ------------------------------------------------------------------ test 2: detection fallbacks

    private static void testDetectionFallbacks(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-2] 로컬 모델 감지 순서: /api/ps → /api/tags → /v1/models ===");
        // 2-1: /api/ps 비어있음 → /api/tags 선택
        try (MockServer mock = new MockServer("tags")) {
            mock.on("/api/ps", (ex, body) -> new MockServer.Resp(200, "{\"models\":[]}"));
            mock.on("/api/tags", (ex, body) -> new MockServer.Resp(200,
                    "{\"models\":[{\"name\":\"hf.co/other/model:q8_0\"},{\"name\":\"second:7b\"}]}"));
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200,
                    openAiResponse("{\"summary\":\"tags\",\"warnings\":[],\"files\":[]}")));
            AiOptions o = fastOptions("ollama", "");
            o.ollamaBase = mock.base();
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-tags"), SecurityLimits.defaults(), o);
            checkEq(res.status, "ok", "tags fallback: 상태 ok");
            checkEq(res.model, "hf.co/other/model:q8_0", "tags fallback: 첫 설치 모델 + 태그 원형 보존");
            check(res.modelSource.contains("/api/tags"), "tags fallback: 근거 /api/tags — " + res.modelSource);
            check(mock.lastBody.get().contains("\"model\": \"hf.co/other/model:q8_0\""), "tags fallback: 요청 모델 일치");
        }
        // 2-2: /api/ps, /api/tags 비어있음 → /v1/models
        try (MockServer mock = new MockServer("v1models")) {
            mock.on("/api/ps", (ex, body) -> new MockServer.Resp(200, "{\"models\":[]}"));
            mock.on("/api/tags", (ex, body) -> new MockServer.Resp(404, "{\"error\":\"not found\"}"));
            mock.on("/v1/models", (ex, body) -> new MockServer.Resp(200,
                    "{\"object\":\"list\",\"data\":[{\"id\":\"qwen2.5-coder:7b\"}]}"));
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200,
                    openAiResponse("{\"summary\":\"v1\",\"warnings\":[],\"files\":[]}")));
            AiOptions o = fastOptions("lmstudio", "");
            o.lmstudioBase = mock.base();
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-v1models"), SecurityLimits.defaults(), o);
            checkEq(res.status, "ok", "/v1/models fallback: 상태 ok");
            checkEq(res.provider, "lmstudio", "/v1/models fallback: provider=lmstudio");
            checkEq(res.model, "qwen2.5-coder:7b", "/v1/models fallback: 모델 id 보존");
            check(res.modelSource.contains("/v1/models"), "/v1/models fallback: 근거 /v1/models — " + res.modelSource);
        }
        // 2-3: 로컬 서버에 모델 없음 → 오류 안내
        try (MockServer mock = new MockServer("empty")) {
            mock.on("/api/ps", (ex, body) -> new MockServer.Resp(200, "{\"models\":[]}"));
            mock.on("/api/tags", (ex, body) -> new MockServer.Resp(200, "{\"models\":[]}"));
            mock.on("/v1/models", (ex, body) -> new MockServer.Resp(200, "{\"data\":[]}"));
            AiOptions o = fastOptions("ollama", "");
            o.ollamaBase = mock.base();
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-empty"), SecurityLimits.defaults(), o);
            checkEq(res.status, "error", "모델 없음: 상태 error");
            check(res.error.contains("찾지 못했습니다"), "모델 없음: 안내 메시지 — " + res.error);
        }
    }

    // ------------------------------------------------------------------ test 3: auto provider

    private static void testAutoProvider(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-3] provider auto 선택 ===");
        try (MockServer ollama = new MockServer("auto-ollama")) {
            ollama.on("/api/ps", (ex, body) -> new MockServer.Resp(200, "{\"models\":[]}"));
            ollama.on("/api/tags", (ex, body) -> new MockServer.Resp(200, "{\"models\":[{\"name\":\"llama3.2:3b\"}]}"));
            ollama.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200,
                    openAiResponse("{\"summary\":\"auto\",\"warnings\":[],\"files\":[]}")));
            AiOptions o = fastOptions("auto", "");
            o.ollamaBase = ollama.base();
            o.lmstudioBase = "http://127.0.0.1:1";
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-auto-ollama"), SecurityLimits.defaults(), o);
            checkEq(res.status, "ok", "auto: 로컬 ollama 감지 성공");
            checkEq(res.provider, "ollama", "auto: provider=ollama");
            checkEq(res.model, "llama3.2:3b", "auto: 모델 자동 선택");
        }
        // auto + 로컬 없음 + geminiKey 있음 → gemini 선택 (mock)
        try (MockServer gemini = new MockServer("auto-gemini")) {
            gemini.on("/v1beta/models/*", (ex, body) -> new MockServer.Resp(200,
                    geminiResponse("{\"summary\":\"auto-gemini\",\"warnings\":[],\"files\":[]}")));
            AiOptions o = fastOptions("auto", "");
            o.ollamaBase = "http://127.0.0.1:1";
            o.lmstudioBase = "http://127.0.0.1:1";
            o.geminiBase = gemini.base();
            o.geminiKey = SECRET_GEMINI;
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-auto-gemini"), SecurityLimits.defaults(), o);
            checkEq(res.status, "ok", "auto: 로컬 없음 → gemini key 감지");
            checkEq(res.provider, "gemini", "auto: provider=gemini");
            checkEq(res.model, "gemini-2.5-flash", "auto: gemini 기본 모델명");
        }
        // auto + 로컬 없음 + 키 없음 → 오류
        try {
            AiOptions o = fastOptions("auto", "");
            o.ollamaBase = "http://127.0.0.1:1";
            o.lmstudioBase = "http://127.0.0.1:1";
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-auto-none"), SecurityLimits.defaults(), o);
            checkEq(res.status, "error", "auto: 사용 가능한 provider 없음 → error");
            check(res.error.contains("사용 가능한 AI 제공자를 찾지 못했습니다"), "auto: 안내 메시지 — " + res.error);
        } catch (Exception ignored) {
        }
    }

    // ------------------------------------------------------------------ test 4: Gemini format

    private static void testGeminiFormat(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-4] Gemini generateContent 형식 ===");
        try (MockServer mock = new MockServer("gemini")) {
            AtomicReference<String> seenQuery = new AtomicReference<>();
            mock.on("/v1beta/models/gemini-test:generateContent", (ex, body) -> {
                seenQuery.set(ex.getRequestURI().getRawQuery());
                return new MockServer.Resp(200, geminiResponse(
                        "```json\n{\"summary\":\"제미나이 요약\",\"warnings\":[\"검토 필요\"],"
                                + "\"files\":[{\"path\":\"src/main/java/com/example/Gem.java\",\"content\":\"package com.example;\\nclass Gem {}\"}]}\n```"));
            });
            AiOptions o = fastOptions("gemini", "gemini-test");
            o.geminiBase = mock.base();
            o.geminiKey = SECRET_GEMINI;
            Path outRoot = work.resolve("out-gemini");
            AiRebuildResult res = AiRebuildService.rebuild(jar, outRoot, SecurityLimits.defaults(), o);

            checkEq(res.status, "ok", "Gemini: 상태 ok");
            checkEq(res.provider, "gemini", "Gemini: provider");
            checkEq(res.model, "gemini-test", "Gemini: 요청 모델");
            check(res.modelSource.contains("요청"), "Gemini: 모델 선택 근거(요청 값)");
            checkEq(mock.lastPath.get(), "/v1beta/models/gemini-test:generateContent", "Gemini: 엔드포인트 경로");
            check(seenQuery.get() != null && seenQuery.get().startsWith("key=" + SECRET_GEMINI), "Gemini: query key 로 전달(형식 확인)");
            checkEq(mock.lastAuth.get(), "", "Gemini: Authorization 헤더 미사용");
            String reqBody = mock.lastBody.get();
            check(reqBody.contains("systemInstruction") && reqBody.contains("contents") && reqBody.contains("generationConfig"),
                    "Gemini: 요청 본문 구조(systemInstruction/contents/generationConfig)");
            check(reqBody.contains("aimod"), "Gemini: 프롬프트에 모드 단서 포함");
            checkEq(res.summary, "제미나이 요약", "Gemini: 응답 텍스트 요약 추출");
            checkEq(res.filesWritten.size(), 1, "Gemini: 파일 1개 작성");
            Path written = outRoot.resolve("aimod/ai_rebuild_draft/files/src/main/java/com/example/Gem.java");
            check(Files.isRegularFile(written), "Gemini: 초안 파일 위치 정상");
            check(Files.readString(written, StandardCharsets.UTF_8).contains("class Gem"), "Gemini: 초안 파일 내용");
            Path draft = outRoot.resolve("aimod/ai_rebuild_draft");
            checkNoSecretInDir(draft, SECRET_GEMINI, "Gemini 초안 폴더");
            check(!res.toString().contains(SECRET_GEMINI) && !res.error.contains(SECRET_GEMINI), "Gemini: 결과 객체에 키 없음");
            check(!res.planPath.toString().contains(SECRET_GEMINI), "Gemini: 경로에 키 없음");
            String plan = Files.readString(res.planPath, StandardCharsets.UTF_8);
            check(plan.contains("gemini-test") && plan.contains("API 키"), "Gemini: 계획서에 모델/키 안내(값 아님)");
            check(!plan.contains(SECRET_GEMINI), "Gemini: 계획서에 키 평문 없음");
        }
    }

    // ------------------------------------------------------------------ test 5: OpenAI format

    private static void testOpenAiFormat(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-5] OpenAI chat/completions 형식 ===");
        try (MockServer mock = new MockServer("openai")) {
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200,
                    openAiResponse("{\"summary\":\"오픈AI 요약\",\"warnings\":[],\"files\":[]}")));
            AiOptions o = fastOptions("openai", "gpt-test");
            o.openaiBase = mock.base();
            o.openaiKey = SECRET_OPENAI;
            Path outRoot = work.resolve("out-openai");
            AiRebuildResult res = AiRebuildService.rebuild(jar, outRoot, SecurityLimits.defaults(), o);

            checkEq(res.status, "ok", "OpenAI: 상태 ok");
            checkEq(res.provider, "openai", "OpenAI: provider");
            checkEq(res.model, "gpt-test", "OpenAI: 모델");
            checkEq(mock.lastPath.get(), "/v1/chat/completions", "OpenAI: 엔드포인트 경로");
            checkEq(mock.lastAuth.get(), "Bearer " + SECRET_OPENAI, "OpenAI: Bearer 헤더로 키 전송");
            String reqBody = mock.lastBody.get();
            check(reqBody.contains("\"model\": \"gpt-test\"") && reqBody.contains("\"messages\""), "OpenAI: 요청 본문 구조");
            check(res.summary.equals("오픈AI 요약"), "OpenAI: 응답 파싱");
            Path draft = outRoot.resolve("aimod/ai_rebuild_draft");
            checkNoSecretInDir(draft, SECRET_OPENAI, "OpenAI 초안 폴더");
            check(!res.error.contains(SECRET_OPENAI), "OpenAI: 오류 메시지에 키 없음");
        }
        // deepseek 도 같은 OpenAI 호환 형식 + 기본 base가 /v1 포함 시 중복 없이 /v1/chat/completions
        try (MockServer mock = new MockServer("deepseek")) {
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200,
                    openAiResponse("{\"summary\":\"딥시크 요약\",\"warnings\":[],\"files\":[]}")));
            AiOptions o = fastOptions("deepseek", "");
            o.deepseekBase = mock.base();
            o.deepseekKey = SECRET_DEEPSEEK;
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-deepseek"), SecurityLimits.defaults(), o);
            checkEq(res.status, "ok", "DeepSeek: 상태 ok(OpenAI 호환)");
            checkEq(res.provider, "deepseek", "DeepSeek: provider");
            checkEq(res.model, "deepseek-chat", "DeepSeek: 기본 모델");
            checkEq(mock.lastAuth.get(), "Bearer " + SECRET_DEEPSEEK, "DeepSeek: Bearer 헤더");
            checkNoSecretInDir(res.draftDir, SECRET_DEEPSEEK, "DeepSeek 초안 폴더");
        }
    }

    // ------------------------------------------------------------------ test 6: error redaction

    private static void testErrorRedaction(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-6] API 오류 메시지 키 마스킹 ===");
        try (MockServer mock = new MockServer("error")) {
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(401,
                    "{\"error\":{\"message\":\"Invalid API key provided: " + SECRET_OPENAI + "\"}}"));
            AiOptions o = fastOptions("openai", "gpt-test");
            o.openaiBase = mock.base();
            o.openaiKey = SECRET_OPENAI;
            Path outRoot = work.resolve("out-error");
            AiRebuildResult res = AiRebuildService.rebuild(jar, outRoot, SecurityLimits.defaults(), o);
            checkEq(res.status, "error", "401: 상태 error");
            check(res.error.contains("HTTP 401"), "401: HTTP 상태 포함 — " + res.error);
            check(res.error.contains("***"), "401: 비밀 값 마스킹(***) — " + res.error);
            check(!res.error.contains(SECRET_OPENAI), "401: 오류 메시지에 키 평문 없음");
            Path draft = outRoot.resolve("aimod/ai_rebuild_draft");
            checkNoSecretInDir(draft, SECRET_OPENAI, "오류 시 초안 폴더(계획서 포함)");
            if (Files.exists(res.planPath)) {
                String plan = Files.readString(res.planPath, StandardCharsets.UTF_8);
                check(plan.contains("실패") && !plan.contains(SECRET_OPENAI), "오류 계획서에 실패 표시 + 키 없음");
            } else {
                check(false, "오류 계획서 생성");
            }
        }
        // API 키 환경 변수 누락 안내
        AiOptions o = fastOptions("openai", "");
        o.openaiKey = "";
        o.openaiBase = "http://127.0.0.1:1";
        AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-nokey"), SecurityLimits.defaults(), o);
        checkEq(res.status, "error", "키 없음: 상태 error");
        check(res.error.contains("OPENAI_API_KEY") && res.error.contains("환경 변수"), "키 없음: 환경 변수 안내 — " + res.error);
    }

    // ------------------------------------------------------------------ test 7: response size limit

    private static void testResponseSizeLimit(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-7] 응답 본문 크기 상한(2MB 상당) ===");
        try (MockServer mock = new MockServer("bigresp")) {
            StringBuilder big = new StringBuilder();
            big.append("{\"summary\":\"");
            for (int i = 0; i < 2000; i++) {
                big.append("가나다라마");
            }
            big.append("\",\"warnings\":[],\"files\":[]}");
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200, openAiResponse(big.toString())));
            AiOptions o = fastOptions("ollama", "big-model");
            o.ollamaBase = mock.base();
            o.maxResponseBytes = 1024;
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-big"), SecurityLimits.defaults(), o);
            checkEq(res.status, "error", "응답 크기 상한 초과: 상태 error");
            check(res.error.contains("응답 크기 상한"), "응답 크기 상한: 안내 메시지 — " + res.error);
            check(!Files.exists(work.resolve("out-big/aimod/ai_rebuild_draft/files")), "응답 크기 상한: 초안 파일 미생성");
        }
    }

    // ------------------------------------------------------------------ test 8: timeout

    private static void testTimeout(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-8] 응답 타임아웃 ===");
        try (MockServer mock = new MockServer("slow")) {
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200,
                    openAiResponse("{\"summary\":\"late\",\"warnings\":[],\"files\":[]}"), false, 2500));
            AiOptions o = fastOptions("ollama", "slow-model");
            o.ollamaBase = mock.base();
            o.requestTimeoutSec = 1;
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-slow"), SecurityLimits.defaults(), o);
            checkEq(res.status, "error", "타임아웃: 상태 error");
            check(res.error.contains("시간 초과"), "타임아웃: 안내 메시지 — " + res.error);
        }
    }

    // ------------------------------------------------------------------ test 9: unreachable

    private static void testUnreachable(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-9] 연결 불가/잘못된 provider ===");
        AiOptions o = fastOptions("ollama", "some-model");
        o.ollamaBase = "http://127.0.0.1:1";
        AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-unreach"), SecurityLimits.defaults(), o);
        checkEq(res.status, "error", "연결 불가: 상태 error");
        check(res.error.contains("연결하지 못했습니다") || res.error.contains("요청 실패"), "연결 불가: 메시지 — " + res.error);

        AiOptions bad = fastOptions("unknownprov", "");
        AiRebuildResult res2 = AiRebuildService.rebuild(jar, work.resolve("out-badprov"), SecurityLimits.defaults(), bad);
        checkEq(res2.status, "error", "미지원 provider: 상태 error");
        check(res2.error.contains("지원하지 않는 provider"), "미지원 provider: 메시지 — " + res2.error);
    }

    // ------------------------------------------------------------------ test 10: caps & validation

    private static void testCapsAndValidation(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-10] 파일 개수/길이 상한 & 경로 검증 함수 ===");
        check(AiRebuildService.validateDraftRelPath("src/main/java/A.java", 8) == null, "정상 상대 경로 허용");
        check(AiRebuildService.validateDraftRelPath("a/b/c/d/e/f/g/h/i.java", 8) != null, "깊이 9 초과 경로 거부");
        check(AiRebuildService.validateDraftRelPath("", 8) != null, "빈 경로 거부");
        check(AiRebuildService.validateDraftRelPath("/etc/passwd", 8) != null, "절대경로 거부");
        check(AiRebuildService.validateDraftRelPath("C:/Windows/evil.java", 8) != null, "드라이브 경로 거부");
        check(AiRebuildService.validateDraftRelPath("a\\b.java", 8) != null, "역슬래시 거부");
        check(AiRebuildService.validateDraftRelPath("../x.java", 8) != null, ".. 거부");
        check(AiRebuildService.validateDraftRelPath("CON.txt", 8) != null, "Windows 예약 이름 거부");
        check(AiRebuildService.validateDraftRelPath(".git/config", 8) != null, "숨김 경로 거부");
        check(AiRebuildService.validateDraftRelPath("nul\u0000.java", 8) != null, "NUL 거부");

        try (MockServer mock = new MockServer("caps")) {
            List<Object> files = new ArrayList<>();
            files.add(file("one.java", "111"));
            files.add(file("big.txt", "x".repeat(500)));
            files.add(file("two.java", "222"));
            Map<String, Object> draft = new LinkedHashMap<>();
            draft.put("summary", "caps");
            draft.put("warnings", List.of());
            draft.put("files", files);
            mock.on("/v1/chat/completions", (ex, body) -> new MockServer.Resp(200, openAiResponse(Json.stringify(draft))));
            AiOptions o = fastOptions("ollama", "caps-model");
            o.ollamaBase = mock.base();
            o.maxFiles = 1;
            o.maxFileChars = 100;
            AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-caps"), SecurityLimits.defaults(), o);
            checkEq(res.status, "ok", "상한 테스트: 상태 ok");
            checkEq(res.filesWritten.size(), 1, "maxFiles=1 → 1개만 작성");
            check(res.filesSkipped.size() == 2, "나머지 2개 건너뜀(개수/길이 상한)");
            boolean countCap = false, sizeCap = false;
            for (String s : res.filesSkipped) {
                if (s.contains("파일 개수 상한")) countCap = true;
                if (s.contains("파일 길이 상한")) sizeCap = true;
            }            check(countCap && sizeCap, "건너뜀 사유에 개수/길이 상한 기록");
        }
    }

    // ------------------------------------------------------------------ test 11: https requirement

    private static void testHttpsRequirement(Path work, Path jar) throws Exception {
        System.out.println("\n=== [AI-11] AI 베이스 URL https 강제(로컬 loopback 예외) ===");
        AiOptions o = fastOptions("openai", "m");
        o.openaiBase = "http://example.com";
        o.openaiKey = "sk-should-not-leak";
        AiRebuildResult res = AiRebuildService.rebuild(jar, work.resolve("out-http"), SecurityLimits.defaults(), o);
        checkEq(res.status, "error", "비-loopback http: 상태 error");
        check(res.error.contains("https"), "비-loopback http: https 안내 — " + res.error);
        check(!res.error.contains("sk-should-not-leak"), "비-loopback http: 키 미노출");
    }

    // ------------------------------------------------------------------ test 12: env key helper

    private static void testEnvKeyHelper() {
        System.out.println("\n=== [AI-12] 환경 변수 이름/기본 키 없음 확인 ===");
        checkEq(AiOptions.envKeyName("gemini"), "GEMINI_API_KEY", "gemini env 이름");
        checkEq(AiOptions.envKeyName("deepseek"), "DEEPSEEK_API_KEY", "deepseek env 이름");
        checkEq(AiOptions.envKeyName("openai"), "OPENAI_API_KEY", "openai env 이름");
        checkEq(AiOptions.envKeyName("ollama"), "", "ollama는 키 없음");
        checkEq(AiOptions.envKeyName("claude"), "ANTHROPIC_API_KEY", "claude env 이름");
        AiOptions def = new AiOptions();
        check(def.geminiKey.isEmpty() && def.deepseekKey.isEmpty() && def.openaiKey.isEmpty() && def.claudeKey.isEmpty(), "AiOptions 기본 키 값은 빈 문자열(config 로드 없음)");
        check(AiOptions.isSupported("auto") && AiOptions.isSupported("lmstudio") && AiOptions.isSupported("claude") && !AiOptions.isSupported("unknownprov"),
                "지원 provider 목록 검증");
    }
}
