package com.geonhu.modconverter;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 한국어 호환성 리포트 텍스트 생성(mod_converter v12.3 리포트 형식 기반). */
public final class Report {
    private Report() {
    }

    public static final String TOOL_VERSION = "ModConverter v1.0.0 (mod_converter v12.3 핵심 기능 Java 이식)";

    public static List<String> header(String nowStr, boolean assetsWritten) {
        List<String> lines = new ArrayList<>();
        lines.add("================================================================");
        lines.add("  PC 모드 분석·자산 추출·호환 리포트 (" + TOOL_VERSION + ") - " + nowStr);
        lines.add("================================================================");
        lines.add("");
        lines.add("[정직 고지 - 반드시 읽어주세요]");
        lines.add("· 이 플러그인은 PC(Java) 모드(.jar)를 Bedrock 애드온으로 '완전 변환'하지 않습니다.");
        lines.add("  JVM 바이트코드(*.class), Mixin, 커스텀 AI/GUI/월드젠/셰이더/네트워킹은 자동으로 재빌드할 수 없습니다.");
        lines.add("· 실제로 옮길 수 있는 것만 초안으로 추출합니다: 텍스처, 언어(texts), 사운드, 모델 기반 Geyser 매핑 초안,");
        lines.add("  단순 제작/제련 레시피 JSON. 추출물은 모두 '초안'이며 인게임 동작 검증이 필요합니다.");
        lines.add("· PaperMC는 plugins/ 폴더 전용 서버입니다(plugins/*.jar 플러그인만 로드, mods/ 폴더 없음).");
        lines.add("  Fabric/Forge/NeoForge 모드는 PaperMC에 그대로 넣을 수 없습니다. 아래 대체 플러그인·접근법을 참고하세요.");
        lines.add("· Fabric/NeoForge 모드를 그대로 쓰려면 그 모드로더 서버(Fabric/NeoForge) + Geyser-Fabric/NeoForge 조합이");
        lines.add("  필요하며, 이 플러그인의 PaperMC(plugins/) 구성과는 별개의 작업입니다.");
        lines.add("· Quilt 모드는 quilt.mod.json 메타데이터를 추가로 읽습니다. 레시피는 제작·제련(용광로/블래스트/훈제/캠프화로)·절단기를 초안으로 변환합니다.");
        if (!assetsWritten) {
            lines.add("· 이 리포트는 '분석(analyze)' 모드 결과입니다. 자산 파일 추출과 RP/BP/매핑 초안 생성은");
            lines.add("  /modconvert convert <파일명.jar> 를 실행할 때 만들어집니다.");
        }
        lines.add("");
        return lines;
    }

    public static List<String> modLines(ModAnalysisResult mod, int index, boolean assetsWritten) {
        ModStats st = mod.stats;
        List<String> lines = new ArrayList<>();
        lines.add("----------------------------------------------------------------");
        lines.add("[" + index + "] " + mod.jarFile);
        lines.add("  모드 ID/이름/버전 : " + (mod.modId.isEmpty() ? "(없음)" : mod.modId) + " / " + mod.name + " / "
                + (mod.version.isEmpty() ? "(없음)" : mod.version));
        lines.add("  로더              : " + String.join(", ", mod.loaders) + " (근거 메타파일: "
                + (mod.metaFiles.isEmpty() ? "없음" : String.join(", ", mod.metaFiles)) + ")");
        lines.add("  등급              : " + mod.grade);
        lines.add("  등급 사유         : " + String.join(" / ", mod.gradeReasons));
        lines.add("  코드 분석         : *.class " + mod.classCount + "개, Mixin 설정 " + mod.mixinFiles.size()
                + "개(클래스 " + mod.mixinClassTotal + "개)");
        for (String w : head(mod.parseWarnings, 5)) {
            lines.add("      · [메타 경고] " + w);
        }
        for (String w : head(mod.archiveWarnings, 5)) {
            lines.add("      · [압축 항목 경고] " + w);
        }
        for (MetadataParser.MixinInfo mf : mod.mixinFiles) {
            lines.add("      · " + mf.file + " : mixins " + mf.mixins.size() + " / client " + mf.client.size()
                    + " / server " + mf.server.size() + (mf.parseOk ? "" : " (JSON 파싱 실패)"));
            List<String> names = new ArrayList<>();
            names.addAll(mf.mixins);
            names.addAll(mf.client);
            names.addAll(mf.server);
            if (!names.isEmpty()) {
                lines.add("        클래스: " + String.join(", ", names.subList(0, Math.min(6, names.size())))
                        + (names.size() > 6 ? " ..." : ""));
            }
        }
        if (!mod.categories.isEmpty()) {
            List<String> desc = new ArrayList<>();
            for (Map.Entry<String, List<String>> e : mod.categories.entrySet()) {
                int n = e.getValue().size();
                desc.add(Categories.CATEGORY_LABELS.getOrDefault(e.getKey(), e.getKey()) + "[" + n + (n >= 5 ? "+" : "") + "]");
            }
            lines.add("  감지 카테고리     : " + String.join(", ", desc));
        } else {
            lines.add("  감지 카테고리     : (해당 없음)");
        }
        lines.add(String.format(
                "  자산 현황         : 텍스처 %d개 / 아이템모델 %d / 블록모델 %d / 언어파일 %d / 사운드파일 %d / 레시피 %d건",
                st.textures, st.itemModels, st.blockModels, st.langScanned, st.soundFiles,
                st.recipesConverted.size() + st.recipesSkipped.size()));
        lines.add(String.format(
                "  추출 결과         : 텍스처 %d개 복사(item_texture %d, terrain_texture %d), texts %d개(%d항목), "
                        + "sound_definitions 이벤트 %d건(사운드 파일 %d개), Geyser 매핑 초안 %d건, 레시피 변환 %d건",
                st.textures, st.itemTextures, st.terrainTextures, st.langFiles.size(), st.langEntries,
                st.soundEvents, st.soundFiles, st.mappingEntries, st.recipesConverted.size()));
        if (st.langEntries > 0) {
            List<String> langs = new ArrayList<>();
            for (String l : st.langFiles) {
                langs.add(l + ".lang");
            }
            lines.add("      · texts: " + String.join(", ", langs)
                    + " (Java 키 형식 그대로 옮긴 초안 - Bedrock 커스텀 아이템 표시 이름으로 바로 쓰이지 않을 수 있음)");
        }
        if (!st.langErrors.isEmpty()) {
            lines.add("      · [경고] 언어 파일 읽기 실패: " + String.join(", ", head(st.langErrors, 10)));
        }
        if (!st.soundErrors.isEmpty()) {
            lines.add("      · [경고] 사운드 JSON 읽기 실패: " + String.join(", ", head(st.soundErrors, 10)));
        }
        if (!st.soundUnresolved.isEmpty()) {
            lines.add("      · [참고] 파일을 찾지 못해 sound_definitions 초안에서 뺀 항목 " + st.soundUnresolved.size()
                    + "건: " + String.join(", ", head(st.soundUnresolved, 5)));
        }
        if (!st.recipesConverted.isEmpty()) {
            for (ModStats.ConvertedRecipe r : st.recipesConverted) {
                lines.add("      [변환] " + baseName(r.source) + " (" + r.javaType + ") -> bp/" + r.output
                        + " (id: " + r.identifier + ")");
            }
            lines.add("      · 참고: 제련 계열의 experience/cookingtime 은 Bedrock 1.12 레시피 초안에 포함되지 않습니다.");
            lines.add("      · 참고: stonecutting 은 Bedrock recipe_shapeless(tags: stonecutter)로 변환됩니다.");
        }
        if (!st.recipesSkipped.isEmpty()) {
            for (ModStats.SkippedRecipe r : st.recipesSkipped) {
                lines.add("      [건너뜀] " + baseName(r.file) + " (" + r.type + ") : " + r.reason);
            }
        }
        if (!st.textureErrors.isEmpty()) {
            lines.add("      · [경고] 손상/0바이트 텍스처 제외: " + String.join(", ", head(st.textureErrors, 8)));
        }
        if (!st.textureCollisions.isEmpty()) {
            lines.add("      · [경고] 텍스처 경로 충돌: " + String.join(", ", head(st.textureCollisions, 5)));
        }
        if (!st.modelErrors.isEmpty()) {
            lines.add("      · [경고] 모델/JSON 오류: " + String.join(", ", head(st.modelErrors, 8)));
        }
        if (!st.nonUtf8Files.isEmpty()) {
            lines.add("      · [참고] UTF-8이 아닌 바이트가 있는 파일: " + String.join(", ", head(st.nonUtf8Files, 5)));
        }
        if (st.blockstates > 0) {
            lines.add("      · 블록 상태(blockstates) " + st.blockstates + "개 파싱(정규화 요약만, 변환 안 함)");
        }
        if (!st.mappingCollisions.isEmpty()) {
            lines.add("      · [경고] Geyser 매핑 이름 충돌: " + String.join("; ", head(st.mappingCollisions, 5)));
        }
        if (!st.mappingCmdDuplicates.isEmpty()) {
            lines.add("      · [경고] custom_model_data 중복: " + String.join("; ", head(st.mappingCmdDuplicates, 5)));
        }
        if (!st.recipeWarnings.isEmpty()) {
            lines.add("      · [경고] 레시피 출력 이름 충돌: " + String.join("; ", head(st.recipeWarnings, 5)));
        }
        if (mod.assetsWritten) {
            lines.add("  생성 파일         : output/" + mod.folderName + "/");
            lines.add("      · 리소스팩 초안 zip    : " + (mod.rpZip != null ? mod.rpZip.getFileName().toString() : "없음"));
            lines.add("      · 행동팩 초안 zip      : " + (mod.bpZip != null ? mod.bpZip.getFileName().toString() : "없음(변환된 레시피 없음)"));
            lines.add("      · Geyser 매핑 초안     : " + (mod.mappingPath != null ? "geyser_mappings/geyser_custom_mappings_draft.json" : "없음(모델 json 없음)"));
            lines.add("      · 자산 정규화 요약    : " + (mod.normalizedPath != null ? "normalized_assets.json" : "없음"));
        }
        lines.add("  변환 불가 코드    : JVM 바이트코드(*.class) 로직, Mixin 패치, 커스텀 엔티티/AI/월드젠/GUI/렌더링/셰이더/네트워킹은");
        lines.add("                      Bedrock으로 자동 이식되지 않습니다. 위 등급은 추출된 자산 초안 범위만 보장합니다.");
        List<String> alts = new ArrayList<>();
        for (String cat : mod.categories.keySet()) {
            String[][] entries = Categories.CATEGORY_ALTERNATIVES.get(cat);
            if (entries == null) {
                continue;
            }
            for (String[] e : entries) {
                String entry = "· [" + e[0] + "] " + e[1];
                if (!alts.contains(entry)) {
                    alts.add(entry);
                }
            }
        }
        lines.add("  대체 플러그인·접근법:");
        for (String e : head(alts, 12)) {
            lines.add("      " + e);
        }
        for (int i = 0; i < Math.min(3, Categories.GENERAL_ALTERNATIVES.length); i++) {
            String[] g = Categories.GENERAL_ALTERNATIVES[i];
            lines.add("      · [" + g[0] + "] " + g[1]);
        }
        lines.add("");
        return lines;
    }

    public static List<String> footer(boolean assetsWritten) {
        List<String> lines = new ArrayList<>();
        lines.add("================================================================");
        lines.add("[사용 순서 요약]");
        lines.add("1) plugins/ModConverter/input/ 폴더에 모드 .jar 파일을 넣습니다.");
        lines.add("2) 서버 콘솔 또는 게임 채팅(OP)에서 /modconvert convert <파일명.jar> 실행");
        lines.add("3) plugins/ModConverter/output/<모드>/ 안의 결과를 확인합니다.");
        lines.add("4) /modconvert install <모드> 로 *_rp.zip 을 plugins/Geyser-Spigot/packs/ 에 복사할 수 있습니다.");
        lines.add("   (기존 파일은 덮어쓰기 전에 .bak 으로 백업됩니다. Geyser config.yml 은 수정하지 않습니다.)");
        lines.add("5) Geyser 매핑 초안은 plugins/Geyser-Spigot/custom_mappings/ 에 직접 복사해야 하며,");
        lines.add("   Geyser config.yml 의 gameplay.enable-custom-content: true 설정이 필요합니다.");
        lines.add("");
        lines.add("[한계]");
        lines.add("· Java 모드의 코드/엔티티/AI/월드젠/GUI/셰이더/네트워크는 Bedrock으로 자동 실행·변환되지 않습니다.");
        lines.add("· 생성되는 RP/BP/매핑 JSON은 모두 '초안'입니다. 실제 서버·Bedrock 클라이언트에서 동작 검증이 필요합니다.");
        lines.add("");
        return lines;
    }

    public static String nowStr() {
        return LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
    }

    private static String baseName(String path) {
        int i = path.lastIndexOf('/');
        return i >= 0 ? path.substring(i + 1) : path;
    }

    private static List<String> head(List<String> list, int max) {
        return list.size() <= max ? list : list.subList(0, max);
    }
}
