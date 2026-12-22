package com.geonhu.modconverter;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** /modconvert ai-rebuild 결과(초안 생성). */
public final class AiRebuildResult {
    public String status = "error"; // "ok" | "partial" | "error"
    public String provider = "";
    public String model = "";
    public String modelSource = "";
    public String endpointHost = "";
    public String summary = "";
    public String error = "";
    public final List<String> warnings = new ArrayList<>();
    public final List<String> filesWritten = new ArrayList<>();
    public final List<String> filesSkipped = new ArrayList<>();
    public ModAnalysisResult analysis;
    public Path draftDir;
    public Path filesRoot;
    public Path planPath;
    public Path readmePath;
    public long responseBytes = 0;
    public long elapsedMs = 0;

    // ---- 5단계 파이프라인 결과 요약 ----
    public boolean pipeline = false;
    public Path blueprintPath;
    public Path pipelineReportPath;
    public Path textReportPath;
    public double parityScore = -1;
    public String verdict = "";
    public String guidance = "";
    public String gate0Status = "";
    public String budgetEffective = "";
    public String integratedStatus = "";
    public final List<String> choices = new ArrayList<>();
    public final Map<String, Object> pipelineSummary = new LinkedHashMap<>();

    public String providerModelLabel() {
        if (model == null || model.isEmpty()) {
            return provider;
        }
        return provider + " / " + model;
    }
}
