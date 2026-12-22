package com.geonhu.modconverter;

import java.util.Locale;

/**
 * /modconvert ai-rebuild 옵션.
 * API 키는 반드시 환경 변수에서만 채워집니다(config.yml 저장 금지, 로그/채팅/리포트 출력 금지).
 */
public final class AiOptions {
    public String provider = "auto"; // auto | gemini | deepseek | openai | ollama | lmstudio
    public String model = "";        // 비어 있으면 자동 감지/기본값

    public String geminiBase = "https://generativelanguage.googleapis.com";
    public String deepseekBase = "https://api.deepseek.com/v1";
    public String openaiBase = "https://api.openai.com/v1";
    public String ollamaBase = "http://127.0.0.1:11434";
    public String lmstudioBase = "http://127.0.0.1:1234";

    // 환경 변수에서만 설정 (GEMINI_API_KEY / DEEPSEEK_API_KEY / OPENAI_API_KEY)
    public String geminiKey = "";
    public String deepseekKey = "";
    public String openaiKey = "";

    public String geminiModelDefault = "gemini-2.5-flash";
    public String deepseekModelDefault = "deepseek-chat";
    public String openaiModelDefault = "gpt-4o-mini";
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

    public static final String[] SUPPORTED_PROVIDERS = {"auto", "gemini", "deepseek", "openai", "ollama", "lmstudio"};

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
            case "ollama":
                return ollamaModelDefault;
            case "lmstudio":
                return lmstudioModelDefault;
            default:
                return "";
        }
    }
}
