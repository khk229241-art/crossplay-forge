package com.geonhu.modconverter;

import java.util.Locale;

/**
 * /modconvert ai-rebuild 옵션.
 * API 키는 반드시 환경 변수에서만 채워집니다(config.yml 저장 금지, 로그/채팅/리포트 출력 금지).
 */
public final class AiOptions {
    public String provider = "auto"; // auto | gemini | deepseek | openai | claude | ollama | lmstudio
    public String model = "";        // 비어 있으면 자동 감지/기본값

    public String geminiBase = "https://generativelanguage.googleapis.com";
    public String deepseekBase = "https://api.deepseek.com/v1";
    public String openaiBase = "https://api.openai.com/v1";
    public String claudeBase = "https://api.anthropic.com";
    public String ollamaBase = "http://127.0.0.1:11434";
    public String lmstudioBase = "http://127.0.0.1:1234";

    // 환경 변수에서만 설정 (GEMINI_API_KEY / DEEPSEEK_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY)
    public String geminiKey = "";
    public String deepseekKey = "";
    public String openaiKey = "";
    public String claudeKey = "";

    public String geminiModelDefault = "gemini-2.5-flash";
    public String deepseekModelDefault = "deepseek-chat";
    public String openaiModelDefault = "gpt-4o-mini";
    public String claudeModelDefault = "claude-sonnet-4-5";
    public String ollamaModelDefault = "";
    public String lmstudioModelDefault = "";

    public int connectTimeoutSec = 15;
    public int requestTimeoutSec = 90;
    public int detectTimeoutSec = 3;
    public long maxResponseBytes = 2L * 1024 * 1024; // 2MB

    public int maxFiles = 40;
    public int maxFileChars = 200_000;
    public int maxTotalChars = 1_000_000;
    public int maxPathDepth = 8;
    public int maxPromptChars = 12_000;

    // ---- 5단계 파이프라인 / 예산 모드 / 복합 라우팅 ----
    /** true 면 5단계 분할 파이프라인(AiPipelineService) 실행. false 면 기존 단일 호출(레거시 호환). */
    public boolean pipeline = false;
    /** auto | low | medium | high | adaptive | unlimited */
    public String budget = "auto";
    /** 복합 AI 라우팅: 가벼운 단계(Gate0/Stage1 요약/RP·Geyser JSON)용. 비어 있으면 단일 설정 폴백. */
    public String lightProvider = "";
    public String lightModel = "";
    /** 복합 AI 라우팅: 어려운 단계(@minecraft/server JS/Paper Java/재수정)용. 비어 있으면 단일 설정 폴백. */
    public String strongProvider = "";
    public String strongModel = "";
    /** 출력 모드: full(전체 통합 A~E) | rp-mapping | bedrock-addon | paper-plugin | geyser-extension */
    public String outputMode = "full";

    public static final String[] SUPPORTED_PROVIDERS = {"auto", "gemini", "deepseek", "openai", "claude", "ollama", "lmstudio"};
    public static final String[] OUTPUT_MODES = {"full", "rp-mapping", "bedrock-addon", "paper-plugin", "geyser-extension"};

    public static boolean isSupported(String p) {
        if (p == null) {
            return false;
        }
        String x = p.toLowerCase(Locale.ROOT);
        for (String s : SUPPORTED_PROVIDERS) {
            if (s.equals(x)) {
                return true;
            }
        }
        return false;
    }

    public static String envKeyName(String provider) {
        switch (provider == null ? "" : provider.toLowerCase(Locale.ROOT)) {
            case "gemini":
                return "GEMINI_API_KEY";
            case "deepseek":
                return "DEEPSEEK_API_KEY";
            case "openai":
                return "OPENAI_API_KEY";
            case "claude":
                return "ANTHROPIC_API_KEY";
            default:
                return "";
        }
    }

    public String keyFor(String p) {
        switch (p == null ? "" : p.toLowerCase(Locale.ROOT)) {
            case "gemini":
                return geminiKey;
            case "deepseek":
                return deepseekKey;
            case "openai":
                return openaiKey;
            case "claude":
                return claudeKey;
            default:
                return "";
        }
    }

    public String baseFor(String p) {
        switch (p == null ? "" : p.toLowerCase(Locale.ROOT)) {
            case "gemini":
                return geminiBase;
            case "deepseek":
                return deepseekBase;
            case "openai":
                return openaiBase;
            case "claude":
                return claudeBase;
            case "ollama":
                return ollamaBase;
            case "lmstudio":
                return lmstudioBase;
            default:
                return "";
        }
    }

    public String defaultModelFor(String p) {
        switch (p == null ? "" : p.toLowerCase(Locale.ROOT)) {
            case "gemini":
                return geminiModelDefault;
            case "deepseek":
                return deepseekModelDefault;
            case "openai":
                return openaiModelDefault;
            case "claude":
                return claudeModelDefault;
            case "ollama":
                return ollamaModelDefault;
            case "lmstudio":
                return lmstudioModelDefault;
            default:
                return "";
        }
    }

    public static boolean isLocalProvider(String p) {
        String x = p == null ? "" : p.toLowerCase(Locale.ROOT);
        return "ollama".equals(x) || "lmstudio".equals(x);
    }

    public static boolean isBudgetMode(String b) {
        String x = b == null ? "" : b.toLowerCase(Locale.ROOT);
        return "auto".equals(x) || "low".equals(x) || "medium".equals(x)
                || "high".equals(x) || "adaptive".equals(x) || "unlimited".equals(x);
    }

    /** 출력 모드 문자열을 정식 ID 로 정규화합니다. 미인식이면 null. */
    public static String normalizeOutputMode(String m) {
        String x = m == null ? "" : m.trim().toLowerCase(Locale.ROOT);
        switch (x) {
            case "":
            case "all":
            case "full":
            case "전체":
            case "전체통합":
                return "full";
            case "rp-mapping":
            case "rp_mapping":
            case "rp":
                return "rp-mapping";
            case "bedrock-addon":
            case "bedrock_addon":
            case "addon":
            case "bp":
                return "bedrock-addon";
            case "paper-plugin":
            case "paper_plugin":
            case "plugin":
            case "paper":
                return "paper-plugin";
            case "geyser-extension":
            case "geyser_extension":
            case "geyser-ext":
            case "extension":
            case "geyser":
                return "geyser-extension";
            default:
                return null;
        }
    }
}
