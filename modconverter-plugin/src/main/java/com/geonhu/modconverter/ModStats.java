package com.geonhu.modconverter;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 모드 1개 분석 통계(리포트/정규화 요약에 사용). */
public final class ModStats {
    public int textures = 0;
    public int itemTextures = 0;
    public int terrainTextures = 0;
    public final List<String> textureNamespaces = new ArrayList<>();

    public final List<String> langFiles = new ArrayList<>();
    public int langEntries = 0;
    public final List<String> langErrors = new ArrayList<>();
    public int langScanned = 0;
    public int langSkippedKeys = 0;
    public final List<String> nonUtf8Files = new ArrayList<>();

    public int soundFiles = 0;
    public int soundEvents = 0;
    public final List<String> soundErrors = new ArrayList<>();
    public final List<String> soundUnresolved = new ArrayList<>();
    public final List<String> soundEventNames = new ArrayList<>();

    public int itemModels = 0;
    public int itemIds = 0;
    public int blockModels = 0;
    public int mappingEntries = 0;
    public final List<String> mappingSkippedVanilla = new ArrayList<>();
    public final List<String> mappingCollisions = new ArrayList<>();
    public final List<String> mappingCmdDuplicates = new ArrayList<>();
    public final Map<String, List<Long>> mappingCustomModelData = new LinkedHashMap<>();

    public final List<String> modelErrors = new ArrayList<>();
    public final List<String> blockstateErrors = new ArrayList<>();
    public int blockstates = 0;
    public final List<BlockstateEntry> blockstateList = new ArrayList<>();

    public final List<String> textureErrors = new ArrayList<>();
    public final List<String> textureCollisions = new ArrayList<>();
    public final List<String> recipeWarnings = new ArrayList<>();
    public final List<String> archiveWarnings = new ArrayList<>();

    public final List<ConvertedRecipe> recipesConverted = new ArrayList<>();
    public final List<SkippedRecipe> recipesSkipped = new ArrayList<>();

    public final List<String> itemTextureKeys = new ArrayList<>();
    public final List<String> terrainTextureKeys = new ArrayList<>();
    public final List<String> modelList = new ArrayList<>();
    public final List<String> blockModelList = new ArrayList<>();

    public static final class BlockstateEntry {
        public final String id;
        public final int variants;
        public final int multipart;

        public BlockstateEntry(String id, int variants, int multipart) {
            this.id = id;
            this.variants = variants;
            this.multipart = multipart;
        }
    }

    public static final class ConvertedRecipe {
        public final String source;
        public final String output;
        public final String javaType;
        public final String bedrockType;
        public final String identifier;

        public ConvertedRecipe(String source, String output, String javaType, String bedrockType, String identifier) {
            this.source = source;
            this.output = output;
            this.javaType = javaType;
            this.bedrockType = bedrockType;
            this.identifier = identifier;
        }
    }

    public static final class SkippedRecipe {
        public final String file;
        public final String type;
        public final String reason;

        public SkippedRecipe(String file, String type, String reason) {
            this.file = file;
            this.type = type;
            this.reason = reason;
        }
    }

    public String namespaceSummary() {
        return String.join(", ", new java.util.TreeSet<>(textureNamespaces));
    }
}

