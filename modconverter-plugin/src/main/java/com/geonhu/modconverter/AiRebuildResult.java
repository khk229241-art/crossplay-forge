package com.geonhu.modconverter;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** /modconvert ai-rebuild 결과(초안 생성). */
public final class AiRebuildResult {
    public String status = "error"; // "ok" | "error"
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

    public String providerModelLabel() {
        if (model == null || model.isEmpty()) {
            return provider;
        }
        return provider + " / " + model;
    }
}
