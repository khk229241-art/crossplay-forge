package com.geonhu.modconverter;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.ConnectException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * /modconvert ai-rebuild: 분석 단서(문자열/구조/메타데이터)만 AI에게 보내
 * PaperMC 플러그인/Geyser 대체 구현 '초안 코드'를 output/&lt;modId&gt;/ai_rebuild_draft/ 에 저장합니다.
 *
 * - 외부 라이브러리 없이 JDK 표준 java.net.http.HttpClient 만 사용
 * - API 키는 환경 변수에서만 읽고 로그/채팅/리포트/파일에 절대 출력하지 않음(오류 메시지에서 마스킹)
 * - 응답 크기 상한(기본 2MB), 연결/응답 타임아웃(기본 15s/90s)
 * - AI가 준 파일 경로는 draft/files 내부 canonical path로 엄격히 제한
 */
public final class AiRebuildService {
    private AiRebuildService() {
    }

    public static final String DRAFT_DIR_NAME = "ai_rebuild_draft";
    public static final String PLAN_FILE_NAME = "AI_REBUILD_PLAN.md";
    public static final String README_FILE_NAME = "README_주의사항.txt";

    public static final String LICENSE_NOTICE =
            "직접 만든 모드이거나 라이선스상 허용된 오픈소스 모드만 분석·재구현하세요. "
                    + "라이선스가 불명확한 모드의 코드를 복제·배포하지 마세요.";

    public static final String HONEST_NOTICE =
            "이 결과물은 AI가 만든 '초안 코드'입니다. 검토·빌드·테스트 후에만 사용하세요. "
                    + "Mixin/바이트코드/렌더링/AI/월드젠/네트워크 기능을 완벽히 자동 완성하지 않으며, "
                    + "복잡한 모드의 동작을 100% 동일하게 재현한다고 보장하지 않습니다.";

    public static final String AI_SYSTEM_PROMPT = String.join("\n",
            "당신은 Minecraft PaperMC 서버 플러그인 개발을 돕는 보조자입니다.",
            "입력은 Java 모드(.jar) 분석 단서(메타데이터, 클래스/패키지 이름, 문자열 단서, 자산 통계)이며, 원본 바이트코드가 아닙니다.",
            "목표: 이 모드의 기능을 PaperMC 플러그인(Java 17, Bukkit/Paper API) + Geyser(Bedrock 크로스플레이) 환경에서",
            "다시 구현할 수 있도록 '초안 코드'와 계획을 제안하세요.",
            "",
            "반드시 아래 형식의 순수 JSON 객체 하나만 출력하세요(마크다운 코드 블록, 설명 문장 금지):",
            "{\"summary\":\"한국어 요약\",\"warnings\":[\"주의사항\"],\"files\":[{\"path\":\"src/main/java/com/example/...\",\"content\":\"파일 전체 내용\"}]}",
            "",
            "규칙:",
            "1. 모든 설명은 한국어로 작성하세요.",
            "2. 파일 경로는 상대 경로만 사용하세요. '..', 절대 경로, 드라이브 문자, 백슬래시, Windows 예약 이름을 쓰지 마세요.",
            "3. 클래스/패키지 이름으로 기능을 추정하되, 추측인 부분은 warnings에 명시하세요.",
            "4. Java 모드의 Mixin/바이트코드/렌더링/AI/월드젠을 완전 자동 변환한다고 주장하지 마세요.",
            "5. 생성물은 '검토·빌드 후 사용하는 초안'임을 summary/warnings에 분명히 밝히세요.",
            "6. 기존 서버 플러그인(ItemsAdder, Oraxen, MythicMobs, DeluxeMenus 등)으로 대체 가능한 부분은 그렇게 제안해도 좋습니다.",
            "7. " + LICENSE_NOTICE);

    public static final class AiApiException extends Exception {
        public AiApiException(String message) {
            super(message);
        }
    }

    public static final class LocalModel {
        public final String model;
        public final String source;

        public LocalModel(String model, String source) {
            this.model = model;
            this.source = source;
        }
    }

    private static final class HttpText {
        final int status;
        final String body;

        HttpText(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static final Pattern FENCE_RE = Pattern.compile("```(?:json)?\\s*\\n(.*?)```", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);

    // ------------------------------------------------------------------ entry

    public static AiRebuildResult rebuild(Path jarPath, Path outputRoot, SecurityLimits limits, AiOptions opts) {
        if (opts != null && opts.pipeline) {
            return AiPipelineService.rebuild(jarPath, outputRoot, limits, opts);
        }
        long start = System.currentTimeMillis();
        AiRebuildResult res = new AiRebuildResult();
        if (limits == null) {
            limits = SecurityLimits.defaults();
        }
        if (opts == null) {
            opts = new AiOptions();
        }
        try {
            // 1) 분석 단서 수집 + 자산 초안(convert)도 함께 갱신해 리포트가 항상 변환 결과를 반영하게 함
            ModAnalysisResult analysis = ModAnalyzer.analyze(jarPath, outputRoot, limits, true);
            res.analysis = analysis;
            Path modDir = analysis.outputDir;
            if (modDir == null || !modDir.startsWith(outputRoot.toAbsolutePath().normalize())) {
                throw new IOException("출력 폴더 경로 검증 실패");
            }
            Path draftDir = modDir.resolve(DRAFT_DIR_NAME).normalize();
            if (!draftDir.startsWith(modDir) || draftDir.equals(modDir)) {
                throw new IOException("초안 폴더 경로 검증 실패");
            }
            res.draftDir = draftDir;

            // 2) provider / model 결정
            HttpClient detectClient = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(Math.max(1, opts.detectTimeoutSec)))
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build();
            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(Math.max(1, opts.connectTimeoutSec)))
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build();
            String requested = opts.provider == null ? "auto" : opts.provider.trim().toLowerCase(Locale.ROOT);
            if (requested.isEmpty()) {
                requested = "auto";
            }
            if (!AiOptions.isSupported(requested)) {
                throw new AiApiException("지원하지 않는 provider 입니다: " + opts.provider
                        + " (지원: gemini, deepseek, openai, claude, ollama, lmstudio, auto)");
            }
            String modelArg = opts.model == null ? "" : opts.model.trim();

            String provider;
            String model;
            String modelSource;
            if ("auto".equals(requested)) {
                LocalModel local = detectLocalModel(detectClient, opts, opts.ollamaBase);
                if (local != null) {
                    provider = "ollama";
                    model = modelArg.isEmpty() ? local.model : modelArg;
                    modelSource = modelArg.isEmpty() ? "자동 감지: ollama " + local.source : "요청 값";
                } else {
                    local = detectLocalModel(detectClient, opts, opts.lmstudioBase);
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
                        throw new AiApiException("사용 가능한 AI 제공자를 찾지 못했습니다. "
                                + "로컬 ollama/lmstudio 를 실행하거나 환경 변수 GEMINI_API_KEY / DEEPSEEK_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY 중 하나를 설정하세요. "
                                + "(또는 /modconvert ai-rebuild <파일> <provider> [model] [budget])");
                    }
                }
            } else if ("ollama".equals(requested) || "lmstudio".equals(requested)) {
                provider = requested;
                if (modelArg.isEmpty()) {
                    LocalModel local = detectLocalModel(detectClient, opts, opts.baseFor(provider));
                    if (local == null) {
                        throw new AiApiException(provider + " 에서 실행 중이거나 설치된 모델을 찾지 못했습니다. "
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
                    throw new AiApiException("환경 변수 " + AiOptions.envKeyName(provider)
                            + " 가 설정되지 않았습니다. 서버를 실행하는 환경에 해당 환경 변수를 설정한 뒤 서버를 재시작하세요. "
                            + "(API 키는 config.yml 에 저장하지 않습니다)");
                }
                model = modelArg.isEmpty() ? opts.defaultModelFor(provider) : modelArg;
                modelSource = modelArg.isEmpty() ? "기본값" : "요청 값";
            }
            String base = stripTrailingSlash(opts.baseFor(provider));
            checkBaseUrlAllowed(base);
            res.provider = provider;
            res.model = model;
            res.modelSource = modelSource;
            res.endpointHost = hostOf(base);

            // 3) 프롬프트 생성(분석 단서만, 원본 바이트코드 미전송)
            String prompt = buildPrompt(analysis, opts.maxPromptChars);
            String key = opts.keyFor(provider);

            // 4) API 호출
            String rawText;
            long respBytes;
            if ("gemini".equals(provider)) {
                HttpText ht = callGemini(client, base, model, key, prompt, opts);
                rawText = extractGeminiText(ht.body, key);
                respBytes = ht.body.length();
            } else if ("claude".equals(provider)) {
                HttpText ht = callClaude(client, base, model, key, AI_SYSTEM_PROMPT, prompt, opts);
                rawText = extractClaudeText(ht.body, key);
                respBytes = ht.body.length();
            } else {
                HttpText ht = callOpenAiCompatible(client, provider, base, model, key, prompt, opts);
                rawText = extractOpenAiText(ht.body, key);
                respBytes = ht.body.length();
            }
            res.responseBytes = respBytes;

            // 5) 응답 JSON 초안 해석
            Map<String, Object> draft = parseDraft(rawText);
            res.summary = Json.str(draft, "summary");
            List<Object> warns = Json.asList(draft.get("warnings"));
            if (warns != null) {
                for (Object w : warns) {
                    if (w != null) {
                        res.warnings.add(String.valueOf(w));
                    }
                }
            }

            // 6) 초안 폴더 생성 및 파일 기록(경로 탈출 차단)
            prepareDraftDir(draftDir);
            res.filesRoot = draftDir.resolve("files");
            Files.createDirectories(res.filesRoot);
            Path filesRoot = res.filesRoot.toAbsolutePath().normalize();
            Files.createDirectories(filesRoot);
            Path filesRootReal = filesRoot.toRealPath();
            long totalChars = 0;
            List<Object> files = Json.asList(draft.get("files"));
            if (files != null) {
                for (Object fo : files) {
                    Map<String, Object> fm = Json.asObject(fo);
                    if (fm == null) {
                        res.filesSkipped.add("(형식 오류) (파일 객체가 아님)");
                        continue;
                    }
                    String rawPath = fm.get("path") instanceof String ? (String) fm.get("path") : "";
                    Object contentObj = fm.get("content");
                    String reason = validateDraftRelPath(rawPath, opts.maxPathDepth);
                    if (reason != null) {
                        res.filesSkipped.add(rawPath + " (" + reason + ")");
                        continue;
                    }
                    if (!(contentObj instanceof String)) {
                        res.filesSkipped.add(rawPath + " (내용이 문자열이 아님)");
                        continue;
                    }
                    String content = (String) contentObj;
                    if (content.length() > opts.maxFileChars) {
                        res.filesSkipped.add(rawPath + " (파일 길이 상한 " + opts.maxFileChars + "자 초과)");
                        continue;
                    }
                    if (res.filesWritten.size() >= opts.maxFiles) {
                        res.filesSkipped.add(rawPath + " (파일 개수 상한 " + opts.maxFiles + "개 초과)");
                        continue;
                    }
                    if (totalChars + content.length() > opts.maxTotalChars) {
                        res.filesSkipped.add(rawPath + " (전체 길이 상한 " + opts.maxTotalChars + "자 초과)");
                        continue;
                    }
                    Path dest;
                    try {
                        dest = filesRoot.resolve(rawPath.replace('/', java.io.File.separatorChar)).normalize();
                    } catch (RuntimeException ex) {
                        res.filesSkipped.add(rawPath + " (경로 오류)");
                        continue;
                    }
                    if (!dest.startsWith(filesRoot) || dest.equals(filesRoot)) {
                        res.filesSkipped.add(rawPath + " (경로 탈출 차단: draft/files 밖)");
                        continue;
                    }
                    try {
                        Path parent = dest.getParent();
                        if (parent != null) {
                            Files.createDirectories(parent);
                            Path parentReal = parent.toRealPath();
                            if (!parentReal.startsWith(filesRootReal)) {
                                res.filesSkipped.add(rawPath + " (경로 탈출 차단: canonical 경로 검증 실패)");
                                continue;
                            }
                        }
                        Files.writeString(dest, content, StandardCharsets.UTF_8);
                        res.filesWritten.add("files/" + rawPath);
                        totalChars += content.length();
                    } catch (IOException ex) {
                        res.filesSkipped.add(rawPath + " (쓰기 실패: " + ex.getClass().getSimpleName() + ")");
                    }
                }
            }

            // 7) 계획/주의 문서 기록
            writeDocs(res, true);
            res.status = "ok";
        } catch (ModArchiveException ex) {
            res.status = "error";
            res.error = ex.getMessage();
        } catch (AiApiException ex) {
            res.status = "error";
            res.error = redact(ex.getMessage(), opts);
            writeErrorDocsQuietly(res);
        } catch (IOException ex) {
            res.status = "error";
            res.error = redact("파일 처리 오류: " + ex.getClass().getSimpleName() + ": " + ex.getMessage(), opts);
            writeErrorDocsQuietly(res);
        } catch (RuntimeException ex) {
            res.status = "error";
            res.error = redact("예상치 못한 오류: " + ex.getClass().getSimpleName() + ": " + ex.getMessage(), opts);
            writeErrorDocsQuietly(res);
        }
        res.elapsedMs = System.currentTimeMillis() - start;
        return res;
    }

    // ------------------------------------------------------------------ provider resolution helpers

    static String stripTrailingSlash(String s) {        String x = s == null ? "" : s.trim();
        while (x.endsWith("/")) {
            x = x.substring(0, x.length() - 1);
        }
        return x;
    }

    static String hostOf(String url) {
        try {
            URI u = URI.create(url);
            String host = u.getHost();
            if (host == null) {
                return "(host 없음)";
            }
            int port = u.getPort();
            return port > 0 ? host + ":" + port : host;
        } catch (RuntimeException ex) {
            return "(잘못된 URL)";
        }
    }

    /** AI 베이스 URL 은 https 만 허용합니다(로컬 LLM 용 loopback http 예외). */
    static void checkBaseUrlAllowed(String base) throws AiApiException {
        URI u;
        try {
            u = URI.create(base);
        } catch (RuntimeException ex) {
            throw new AiApiException("AI API 베이스 URL 형식이 올바르지 않습니다.");
        }
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        String host = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
        if ("https".equals(scheme)) {
            return;
        }
        boolean loopback = "localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host) || "[::1]".equals(host);
        if ("http".equals(scheme) && loopback) {
            return;
        }
        throw new AiApiException("AI API 베이스 URL 은 https 주소만 허용됩니다(로컬 loopback http 제외).");
    }

    static String chatCompletionsUrl(String base) {
        String b = stripTrailingSlash(base);
        if (b.endsWith("/v1")) {
            return b + "/chat/completions";
        }
        return b + "/v1/chat/completions";
    }

    /** GET /api/ps(실행 중) → /api/tags(설치됨) → /v1/models(OpenAI 호환) 순으로 자동 감지. 모델 태그 원형 보존. */
    public static LocalModel detectLocalModel(HttpClient detectClient, AiOptions opts, String baseUrl) {
        String b = stripTrailingSlash(baseUrl);
        if (b.isEmpty()) {
            return null;
        }
        String[][] probes = {
                {b + "/api/ps", "/api/ps (실행 중)"},
                {b + "/api/tags", "/api/tags (설치됨)"},
                {b + "/v1/models", "/v1/models (OpenAI 호환)"},
        };
        for (String[] probe : probes) {
            String body = httpGetBodyQuietly(detectClient, probe[0], opts.detectTimeoutSec, 512 * 1024);
            if (body == null) {
                continue;
            }
            String model = extractFirstModelName(body);
            if (model != null && !model.isEmpty()) {
                return new LocalModel(model, probe[1]);
            }
        }
        return null;
    }

    static String extractFirstModelName(String body) {
        try {
            Map<String, Object> root = Json.asObject(Json.parse(body, 100));
            if (root == null) {
                return null;
            }
            List<Object> models = Json.asList(root.get("models"));
            if (models != null) {
                for (Object o : models) {
                    Map<String, Object> m = Json.asObject(o);
                    if (m == null) {
                        continue;
                    }
                    String name = Json.str(m, "name");
                    if (name.isEmpty()) {
                        name = Json.str(m, "model");
                    }
                    if (!name.isEmpty()) {
                        return name; // 원형 그대로 보존(hf.co/owner/repo:quant 등)
                    }
                }
            }
            List<Object> data = Json.asList(root.get("data"));
            if (data != null) {
                for (Object o : data) {
                    Map<String, Object> m = Json.asObject(o);
                    if (m == null) {
                        continue;
                    }
                    String id = Json.str(m, "id");
                    if (!id.isEmpty()) {
                        return id;
                    }
                }
            }
        } catch (RuntimeException ignored) {
        }
        return null;
    }

    private static String httpGetBodyQuietly(HttpClient client, String url, int timeoutSec, long maxBytes) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(Math.max(1, timeoutSec)))
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            HttpResponse<InputStream> resp = client.send(req, HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream in = resp.body()) {
                if (resp.statusCode() / 100 != 2) {
                    return null;
                }
                byte[] data = readLimited(in, maxBytes);
                return new String(data, StandardCharsets.UTF_8);
            }
        } catch (Exception ex) {
            return null;
        }
    }

    // ------------------------------------------------------------------ HTTP calls

    private static HttpText postJson(HttpClient client, String url, Map<String, String> headers, String body,
                                     int timeoutSec, long maxBytes, String secretForRedact) throws AiApiException {
        HttpRequest.Builder rb;
        try {
            rb = HttpRequest.newBuilder(URI.create(url));
        } catch (RuntimeException ex) {
            throw new AiApiException("잘못된 API URL 입니다.");
        }
        rb.timeout(Duration.ofSeconds(Math.max(1, timeoutSec)));
        rb.header("Content-Type", "application/json");
        rb.header("Accept", "application/json");
        if (headers != null) {
            for (Map.Entry<String, String> e : headers.entrySet()) {
                rb.header(e.getKey(), e.getValue());
            }
        }
        rb.POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
        HttpResponse<InputStream> resp;
        try {
            resp = client.send(rb.build(), HttpResponse.BodyHandlers.ofInputStream());
        } catch (HttpTimeoutException ex) {
            throw new AiApiException("AI API 응답 시간 초과(" + timeoutSec + "초)");
        } catch (ConnectException ex) {
            throw new AiApiException("AI API 서버에 연결하지 못했습니다.");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new AiApiException("AI API 요청이 중단되었습니다.");
        } catch (IOException | RuntimeException ex) {
            throw new AiApiException(redact("AI API 요청 실패: " + ex.getClass().getSimpleName()
                    + (ex.getMessage() == null ? "" : ": " + ex.getMessage()), secretForRedact));
        }
        int status = resp.statusCode();
        String text;
        try (InputStream in = resp.body()) {
            byte[] data = readLimited(in, maxBytes);
            text = new String(data, StandardCharsets.UTF_8);
        } catch (AiApiException ex) {
            throw new AiApiException("AI API 응답 크기 상한(" + (maxBytes / (1024 * 1024)) + "MB) 초과");
        } catch (IOException ex) {
            throw new AiApiException("AI API 응답을 읽지 못했습니다: " + ex.getClass().getSimpleName());
        }
        if (status / 100 != 2) {
            String excerpt = text.length() > 400 ? text.substring(0, 400) : text;
            throw new AiApiException("AI API 오류(HTTP " + status + "): " + redact(excerpt, secretForRedact));
        }
        return new HttpText(status, text);
    }

    private static byte[] readLimited(InputStream in, long limit) throws IOException, AiApiException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16 * 1024];
        long total = 0;
        int n;
        while ((n = in.read(buf)) > 0) {
            total += n;
            if (total > limit) {
                throw new AiApiException("응답 크기 상한 초과");
            }
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }

    private static HttpText callGemini(HttpClient client, String base, String model, String key,
                                       String prompt, AiOptions opts) throws AiApiException {
        return callGeminiWith(client, base, model, key, AI_SYSTEM_PROMPT, prompt, opts);
    }

    private static HttpText callGeminiWith(HttpClient client, String base, String model, String key,
                                           String systemPrompt, String prompt, AiOptions opts) throws AiApiException {
        String m = model.startsWith("models/") ? model.substring("models/".length()) : model;
        String url = base + "/v1beta/models/" + urlEncode(m) + ":generateContent?key=" + urlEncode(key);
        Map<String, Object> body = new LinkedHashMap<>();
        List<Object> contents = new ArrayList<>();
        Map<String, Object> content = new LinkedHashMap<>();
        content.put("role", "user");
        List<Object> parts = new ArrayList<>();
        Map<String, Object> part = new LinkedHashMap<>();
        part.put("text", prompt);
        parts.add(part);
        content.put("parts", parts);
        contents.add(content);
        body.put("contents", contents);
        Map<String, Object> sys = new LinkedHashMap<>();
        List<Object> sysParts = new ArrayList<>();
        Map<String, Object> sysPart = new LinkedHashMap<>();
        sysPart.put("text", systemPrompt);
        sysParts.add(sysPart);
        sys.put("parts", sysParts);
        body.put("systemInstruction", sys);
        Map<String, Object> gen = new LinkedHashMap<>();
        gen.put("temperature", 0.2);
        gen.put("maxOutputTokens", 4096);
        body.put("generationConfig", gen);
        return postJson(client, url, null, Json.stringify(body), opts.requestTimeoutSec, opts.maxResponseBytes, key);
    }

    private static String extractGeminiText(String body, String secret) throws AiApiException {
        try {
            Map<String, Object> root = Json.asObject(Json.parse(body, 100));
            if (root == null) {
                throw new AiApiException("Gemini 응답 형식 오류");
            }
            Map<String, Object> err = Json.asObject(root.get("error"));
            if (err != null) {
                throw new AiApiException("Gemini API 오류: " + redact(Json.str(err, "message"), secret));
            }
            List<Object> cands = Json.asList(root.get("candidates"));
            if (cands == null || cands.isEmpty()) {
                Map<String, Object> fb = Json.asObject(root.get("promptFeedback"));
                String reason = fb == null ? "" : Json.str(fb, "blockReason");
                throw new AiApiException("Gemini 응답에 후보가 없습니다" + (reason.isEmpty() ? "" : " (blockReason=" + reason + ")"));
            }
            Map<String, Object> first = Json.asObject(cands.get(0));
            Map<String, Object> content = first == null ? null : Json.asObject(first.get("content"));
            List<Object> parts = content == null ? null : Json.asList(content.get("parts"));
            if (parts == null) {
                throw new AiApiException("Gemini 응답에 텍스트가 없습니다");
            }
            StringBuilder sb = new StringBuilder();
            for (Object p : parts) {
                Map<String, Object> pm = Json.asObject(p);
                if (pm != null && pm.get("text") instanceof String) {
                    sb.append((String) pm.get("text"));
                }
            }
            if (sb.length() == 0) {
                throw new AiApiException("Gemini 응답 텍스트가 비어 있습니다");
            }
            return sb.toString();
        } catch (Json.JsonException ex) {
            throw new AiApiException("Gemini 응답 JSON 파싱 실패");
        }
    }

    private static HttpText callOpenAiCompatible(HttpClient client, String provider, String base, String model,
                                                 String key, String prompt, AiOptions opts) throws AiApiException {
        return callOpenAiWith(client, provider, base, model, key, AI_SYSTEM_PROMPT, prompt, opts);
    }

    private static HttpText callOpenAiWith(HttpClient client, String provider, String base, String model,
                                           String key, String systemPrompt, String prompt, AiOptions opts) throws AiApiException {
        String url = chatCompletionsUrl(base);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        List<Object> messages = new ArrayList<>();
        Map<String, Object> sysMsg = new LinkedHashMap<>();
        sysMsg.put("role", "system");
        sysMsg.put("content", systemPrompt);
        messages.add(sysMsg);
        Map<String, Object> userMsg = new LinkedHashMap<>();
        userMsg.put("role", "user");
        userMsg.put("content", prompt);
        messages.add(userMsg);
        body.put("messages", messages);
        body.put("temperature", 0.2);
        body.put("stream", false);
        Map<String, String> headers = null;
        if (key != null && !key.isEmpty()) {
            headers = new LinkedHashMap<>();
            headers.put("Authorization", "Bearer " + key);
        }
        return postJson(client, url, headers, Json.stringify(body), opts.requestTimeoutSec, opts.maxResponseBytes, key);
    }

    /** Anthropic Messages API 호출: POST {base}/v1/messages, x-api-key 헤더, anthropic-version 고정. */
    private static HttpText callClaude(HttpClient client, String base, String model, String key,
                                       String systemPrompt, String prompt, AiOptions opts) throws AiApiException {
        String b = stripTrailingSlash(base);
        String root = b.endsWith("/v1") ? b : b + "/v1";
        String url = root + "/messages";
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("max_tokens", 8192L);
        body.put("system", systemPrompt);
        List<Object> messages = new ArrayList<>();
        Map<String, Object> userMsg = new LinkedHashMap<>();
        userMsg.put("role", "user");
        userMsg.put("content", prompt);
        messages.add(userMsg);
        body.put("messages", messages);
        body.put("temperature", 0.2);
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("x-api-key", key);
        headers.put("anthropic-version", "2023-06-01");
        return postJson(client, url, headers, Json.stringify(body), opts.requestTimeoutSec, opts.maxResponseBytes, key);
    }

    /** 파이프라인/레거시 공용: provider 별로 호출하고 응답 텍스트를 추출합니다. */
    static String callModel(HttpClient client, String provider, String base, String model, String key,
                            String systemPrompt, String prompt, AiOptions opts) throws AiApiException {
        if ("gemini".equals(provider)) {
            HttpText ht = callGeminiWith(client, base, model, key, systemPrompt, prompt, opts);
            return extractGeminiText(ht.body, key);
        }
        if ("claude".equals(provider)) {
            HttpText ht = callClaude(client, base, model, key, systemPrompt, prompt, opts);
            return extractClaudeText(ht.body, key);
        }
        HttpText ht = callOpenAiWith(client, provider, base, model, key, systemPrompt, prompt, opts);
        return extractOpenAiText(ht.body, key);
    }

    /** Anthropic Messages 응답({content:[{type:"text", text:...}]})에서 텍스트를 추출합니다. */
    static String extractClaudeText(String body, String secret) throws AiApiException {
        try {
            Map<String, Object> root = Json.asObject(Json.parse(body, 100));
            if (root == null) {
                throw new AiApiException("Claude 응답 형식 오류");
            }
            Map<String, Object> err = Json.asObject(root.get("error"));
            if (err != null) {
                String msg = Json.str(err, "message");
                if (msg.isEmpty()) {
                    msg = Json.stringifyCompact(err);
                }
                throw new AiApiException("Claude API 오류: " + redact(msg, secret));
            }
            StringBuilder sb = new StringBuilder();
            List<Object> content = Json.asList(root.get("content"));
            if (content != null) {
                for (Object o : content) {
                    Map<String, Object> cm = Json.asObject(o);
                    if (cm != null && "text".equals(Json.str(cm, "type")) && cm.get("text") instanceof String) {
                        sb.append((String) cm.get("text"));
                    }
                }
            }
            String text = sb.toString().trim();
            if (text.isEmpty()) {
                String stop = Json.str(root, "stop_reason");
                throw new AiApiException("Claude 응답 텍스트가 비어 있습니다" + (stop.isEmpty() ? "" : " (stop_reason=" + stop + ")"));
            }
            return text;
        } catch (Json.JsonException ex) {
            throw new AiApiException("Claude 응답 JSON 파싱 실패");
        }
    }

    private static String extractOpenAiText(String body, String secret) throws AiApiException {
        try {
            Map<String, Object> root = Json.asObject(Json.parse(body, 100));
            if (root == null) {
                throw new AiApiException("AI 응답 형식 오류");
            }
            Map<String, Object> err = Json.asObject(root.get("error"));
            if (err != null) {
                String msg = Json.str(err, "message");
                if (msg.isEmpty()) {
                    msg = Json.stringifyCompact(err);
                }
                throw new AiApiException("AI API 오류: " + redact(msg, secret));
            }
            List<Object> choices = Json.asList(root.get("choices"));
            if (choices == null || choices.isEmpty()) {
                throw new AiApiException("AI 응답에 choices 가 없습니다");
            }
            Map<String, Object> first = Json.asObject(choices.get(0));
            Map<String, Object> msg = first == null ? null : Json.asObject(first.get("message"));
            String content = msg == null ? "" : Json.str(msg, "content");
            if (content.isEmpty() && msg != null) {
                content = Json.str(msg, "reasoning_content");
            }
            if (content == null || content.isEmpty()) {
                throw new AiApiException("AI 응답 텍스트가 비어 있습니다");
            }
            return content;
        } catch (Json.JsonException ex) {
            throw new AiApiException("AI 응답 JSON 파싱 실패");
        }
    }

    // ------------------------------------------------------------------ prompt & draft parsing

    public static String buildPrompt(ModAnalysisResult a, int maxChars) {
        StringBuilder sb = new StringBuilder();
        sb.append("[모드 정보]\n");
        sb.append("jar: ").append(a.jarFile).append(" (sha256: ").append(a.jarSha256).append(")\n");
        sb.append("modId: ").append(a.modId).append(" / name: ").append(a.name).append(" / version: ")
                .append(a.version.isEmpty() ? "(미상)" : a.version).append('\n');
        sb.append("loaders: ").append(String.join(", ", a.loaders)).append('\n');
        sb.append("description: ").append(a.description).append('\n');
        sb.append("등급: ").append(a.grade).append(" (").append(String.join(" / ", a.gradeReasons)).append(")\n");
        sb.append("class 수: ").append(a.classCount).append(", mixin 파일 수: ").append(a.mixinFiles.size()).append('\n');
        sb.append("\n[감지 카테고리]\n");
        if (a.categories.isEmpty()) {
            sb.append("(없음)\n");
        } else {
            for (Map.Entry<String, List<String>> e : a.categories.entrySet()) {
                sb.append("- ").append(Categories.CATEGORY_LABELS.getOrDefault(e.getKey(), e.getKey()))
                        .append(": ").append(String.join(", ", e.getValue())).append('\n');
            }
        }
        sb.append("\n[상위 패키지]\n");
        for (Map<String, Object> p : a.packages) {
            sb.append("- ").append(p.get("package")).append(" (classes=").append(p.get("classes"))
                    .append(", bytes=").append(p.get("bytes")).append(")\n");
        }
        sb.append("\n[클래스 이름 샘플]\n");
        if (a.classSamples.isEmpty()) {
            sb.append("(없음)\n");
        } else {
            sb.append(String.join("\n", a.classSamples)).append('\n');
        }
        sb.append("\n[문자열 단서(상수풀에서 뽑은 식별자 모양 문자열, 원본 바이트코드 아님)]\n");
        if (a.stringClues.isEmpty()) {
            sb.append("(없음)\n");
        } else {
            sb.append(String.join(", ", a.stringClues)).append('\n');
        }
        sb.append("\n[자산/레시피 통계]\n");
        sb.append("textures=").append(a.stats.textures).append(", item_models=").append(a.stats.itemModels)
                .append(", block_models=").append(a.stats.blockModels).append(", lang_entries=").append(a.stats.langEntries)
                .append(", sound_events=").append(a.stats.soundEvents).append(", recipes_converted=")
                .append(a.stats.recipesConverted.size()).append(", recipes_skipped=").append(a.stats.recipesSkipped.size())
                .append(", geyser_mappings=").append(a.stats.mappingEntries).append('\n');
        if (!a.stats.recipesConverted.isEmpty()) {
            sb.append("변환된 레시피: ");
            List<String> ids = new ArrayList<>();
            for (ModStats.ConvertedRecipe r : a.stats.recipesConverted) {
                if (ids.size() >= 20) {
                    break;
                }
                ids.add(r.identifier + "(" + r.javaType + ")");
            }
            sb.append(String.join(", ", ids)).append('\n');
        }
        sb.append("\n[요청]\n");
        sb.append("위 단서를 바탕으로 이 모드의 기능을 PaperMC 서버 플러그인(Java 17, Bukkit/Paper API)과 ")
                .append("Geyser(Bedrock 크로스플레이)에서 다시 구현하기 위한 초안 코드를 제안하세요. ")
                .append("자동 완벽 변환이 불가능한 부분(Mixin/바이트코드/렌더링/AI/월드젠 등)은 정직하게 한계를 적고 ")
                .append("대체 플러그인(ItemsAdder/Oraxen/MythicMobs/DeluxeMenus 등)이나 단계별 구현 계획을 제시하세요. ")
                .append("응답은 반드시 지정된 JSON 스키마 하나만 출력하세요.\n");
        if (maxChars > 0 && sb.length() > maxChars) {
            return sb.substring(0, maxChars) + "\n...(프롬프트 길이 상한으로 생략)\n";
        }
        return sb.toString();
    }

    static Map<String, Object> parseDraft(String text) throws AiApiException {
        if (text == null) {
            throw new AiApiException("AI 응답이 비어 있습니다");
        }
        String t = text.replace("\uFEFF", "").trim();
        String block;
        Matcher m = FENCE_RE.matcher(t);
        if (m.find() && m.group(1).contains("{")) {
            block = m.group(1).trim();
        } else {
            int first = t.indexOf('{');
            int last = t.lastIndexOf('}');
            if (first < 0 || last < first) {
                throw new AiApiException("AI 응답에서 JSON 초안을 찾지 못했습니다");
            }
            block = t.substring(first, last + 1);
        }
        try {
            Object parsed = Json.parse(block, 100);
            Map<String, Object> obj = Json.asObject(parsed);
            if (obj == null) {
                throw new AiApiException("AI 초안 JSON 최상위가 객체가 아닙니다");
            }
            if (!(obj.get("files") instanceof List)) {
                throw new AiApiException("AI 초안 JSON에 files 배열이 없습니다");
            }
            return obj;
        } catch (Json.JsonException ex) {
            throw new AiApiException("AI 초안 JSON 파싱 실패: " + ex.getMessage());
        }
    }

    // ------------------------------------------------------------------ draft path validation

    /** 상대 경로 검증. 안전하면 null, 아니면 사유(한국어). */
    public static String validateDraftRelPath(String rawPath, int maxDepth) {
        if (rawPath == null || rawPath.trim().isEmpty()) {
            return "빈 경로";
        }
        if (rawPath.indexOf('\0') >= 0) {
            return "NUL 문자 포함";
        }
        if (rawPath.startsWith("/")) {
            return "절대경로";
        }
        if (rawPath.contains("\\")) {
            return "역슬래시(\\) 경로";
        }
        if (rawPath.matches("^[A-Za-z]:.*")) {
            return "드라이브 문자 경로";
        }
        if (rawPath.contains(":")) {
            return "콜론(:) 포함";
        }
        String[] segs = rawPath.split("/", -1);
        if (segs.length > maxDepth) {
            return "경로 깊이 상한(" + maxDepth + ") 초과";
        }
        for (String seg : segs) {
            if (seg.isEmpty() || ".".equals(seg) || "..".equals(seg)) {
                return "상위 폴더 탈출(..) 또는 빈 조각";
            }
            if (!seg.matches("[A-Za-z0-9_.-]+")) {
                return "허용되지 않는 문자";
            }
            if (seg.startsWith(".")) {
                return "숨김 파일(.으로 시작) 경로";
            }
            if (seg.endsWith(".") || seg.endsWith(" ")) {
                return "끝에 공백/점이 붙은 경로";
            }
            if (PathSafety.isWindowsReserved(seg)) {
                return "Windows 예약 이름";
            }
        }
        return null;
    }

    private static void prepareDraftDir(Path draftDir) throws IOException {
        if (Files.exists(draftDir, java.nio.file.LinkOption.NOFOLLOW_LINKS)) {
            try (Stream<Path> walk = Files.walk(draftDir)) {
                List<Path> all = new ArrayList<>();
                walk.forEach(all::add);
                all.sort(Comparator.reverseOrder());
                for (Path p : all) {
                    Files.deleteIfExists(p);
                }
            }
        }
        Files.createDirectories(draftDir);
    }

    // ------------------------------------------------------------------ docs

    private static void writeDocs(AiRebuildResult res, boolean ok) {
        if (res.draftDir == null) {
            return;
        }
        try {
            Files.createDirectories(res.draftDir);
            StringBuilder sb = new StringBuilder();
            sb.append("# AI 재구현 초안 계획 (").append(nowStr()).append(")\n\n");
            sb.append("- 상태: ").append(ok ? "생성 완료" : "실패").append('\n');
            if (!ok && res.error != null) {
                sb.append("- 오류: ").append(res.error).append('\n');
            }
            sb.append("- provider: ").append(res.provider).append('\n');
            sb.append("- model: ").append(res.model).append('\n');
            sb.append("- 모델 선택 근거: ").append(res.modelSource).append('\n');
            sb.append("- API 호스트: ").append(res.endpointHost).append('\n');
            if (res.analysis != null) {
                sb.append("- 원본 jar: ").append(res.analysis.jarFile).append(" (sha256: ").append(res.analysis.jarSha256).append(")\n");
                sb.append("- 모드: ").append(res.analysis.name).append(" (").append(res.analysis.modId).append(") / 등급: ")
                        .append(res.analysis.grade).append('\n');
            }
            sb.append('\n').append("## 정직 고지\n").append("- ").append(HONEST_NOTICE).append('\n');
            sb.append("- ").append(LICENSE_NOTICE).append('\n');
            sb.append("- API 키는 환경 변수에서만 읽었으며 이 문서/초안 파일/로그에 저장·출력되지 않습니다.\n\n");
            if (ok) {
                sb.append("## AI 요약\n").append(res.summary.isEmpty() ? "(요약 없음)" : res.summary).append("\n\n");
                sb.append("## 주의사항(AI 경고)\n");
                if (res.warnings.isEmpty()) {
                    sb.append("- (없음)\n");
                } else {
                    for (String w : res.warnings) {
                        sb.append("- ").append(w).append('\n');
                    }
                }
                sb.append("\n## 생성 파일\n");
                if (res.filesWritten.isEmpty()) {
                    sb.append("- (없음)\n");
                } else {
                    for (String f : res.filesWritten) {
                        sb.append("- ").append(f).append('\n');
                    }
                }
                sb.append("\n## 건너뛴 파일(안전/형식/상한)\n");
                if (res.filesSkipped.isEmpty()) {
                    sb.append("- (없음)\n");
                } else {
                    for (String f : res.filesSkipped) {
                        sb.append("- ").append(f).append('\n');
                    }
                }
                sb.append("\n## 사용 방법\n");
                sb.append("1. files/ 안의 초안을 직접 검토합니다(컴파일·동작·원본 동등성 보장 없음).\n");
                sb.append("2. 필요한 부분만 복사해 PaperMC 플러그인 프로젝트로 빌드·테스트합니다.\n");
                sb.append("3. Bedrock 표시는 Geyser 매핑/리소스팩과 함께 확인합니다.\n");
            }
            res.planPath = res.draftDir.resolve(PLAN_FILE_NAME);
            Files.writeString(res.planPath, sb.toString(), StandardCharsets.UTF_8);

            StringBuilder rd = new StringBuilder();
            rd.append("[ModConverter AI 재구현 초안 - 주의사항]\r\n");
            rd.append("============================================================\r\n");
            rd.append("· 이 폴더의 파일은 AI가 만든 '초안 코드'입니다. 컴파일·동작·원본 모드와의 동등성을 보장하지 않습니다.\r\n");
            rd.append("· 반드시 직접 검토하고 빌드·테스트한 뒤에만 사용하세요.\r\n");
            rd.append("· Mixin/바이트코드/렌더링/AI/월드젠/네트워크 기능은 완전 자동 변환되지 않으며,\r\n");
            rd.append("  PaperMC 플러그인(Java 17, Bukkit/Paper API) 등으로 다시 구현해야 합니다.\r\n");
            rd.append("· 라이선스 안내: ").append(LICENSE_NOTICE).append("\r\n");
            rd.append("· API 키는 환경 변수에서만 읽으며 이 폴더/로그/리포트/채팅에 저장·출력되지 않습니다.\r\n");
            rd.append("· AI가 제안한 파일 경로는 draft/files 내부로만 제한되며, 탈출 경로는 자동으로 차단·기록됩니다.\r\n");
            res.readmePath = res.draftDir.resolve(README_FILE_NAME);
            Files.writeString(res.readmePath, rd.toString(), StandardCharsets.UTF_8);
        } catch (IOException ex) {
            // 문서 기록 실패는 치명적이지 않지만 오류 목록에 남깁니다.
            res.warnings.add("안내 문서 저장 실패: " + ex.getClass().getSimpleName());
        }
    }

    private static void writeErrorDocsQuietly(AiRebuildResult res) {
        if (res.draftDir == null) {
            return;
        }
        try {
            if (!Files.exists(res.draftDir)) {
                prepareDraftDir(res.draftDir);
            }
        } catch (IOException ignored) {
        }
        writeDocs(res, false);
    }

    // ------------------------------------------------------------------ utils

    private static String urlEncode(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private static String nowStr() {
        return LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
    }

    /** 문자열 안에 포함된 비밀 값(API 키)을 모두 "***"로 마스킹합니다. */
    public static String redact(String text, AiOptions opts) {
        if (text == null) {
            return "null";
        }
        String out = text;
        if (opts != null) {
            out = redact(out, opts.geminiKey);
            out = redact(out, opts.deepseekKey);
            out = redact(out, opts.openaiKey);
            out = redact(out, opts.claudeKey);
        }
        return out;
    }

    public static String redact(String text, String secret) {
        if (text == null) {
            return "null";
        }
        if (secret == null || secret.isEmpty()) {
            return text;
        }
        return text.replace(secret, "***");
    }
}
