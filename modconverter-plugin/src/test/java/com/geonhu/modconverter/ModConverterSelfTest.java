package com.geonhu.modconverter;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/**
 * 독립 Java 테스트 러너(JUnit 불필요).
 * 합성 모드 jar(Fabric/Quilt/Forge/NeoForge/악성 zip-bomb·경로 탈출)로 E2E 검증합니다.
 */
public final class ModConverterSelfTest {
    private static int passed = 0;
    private static int failed = 0;
    private static final List<String> failures = new ArrayList<>();

    public static void main(String[] args) throws Exception {
        Path work = Paths.get(args.length > 0 ? args[0] : "build/selftest-work").toAbsolutePath().normalize();
        if (Files.exists(work)) {
            deleteRec(work);
        }
        Files.createDirectories(work);
        Path jarsDir = work.resolve("jars");
        Path outDir = work.resolve("out");
        Files.createDirectories(jarsDir);
        Files.createDirectories(outDir);

        try {
            testFabric(jarsDir, outDir);
            testQuilt(jarsDir, outDir);
            testForge(jarsDir, outDir);
            testNeoForge(jarsDir, outDir);
            testMalicious(jarsDir, outDir);
            testResolveInput(jarsDir, work);
            testJsonDepth();
            testInstallBackup(work);
            testReconvertSameJar(jarsDir, outDir);
        } catch (Throwable t) {
            failed++;
            failures.add("치명적 예외: " + t);
            t.printStackTrace();
        }

        System.out.println();
        System.out.println("================================================");
        System.out.println("테스트 통과: " + passed + " / 실패: " + failed);
        if (failed > 0) {
            for (String f : failures) {
                System.out.println("  [FAIL] " + f);
            }
            System.exit(1);
        }
        System.out.println("모든 테스트 통과!");
    }

    // ------------------------------------------------------------------ helpers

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

    private static byte[] png(String marker) {
        byte[] sig = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(sig);
        out.writeBytes(new byte[]{0, 0, 0, 13, 'I', 'H', 'D', 'R'});
        out.writeBytes(marker.getBytes(StandardCharsets.UTF_8));
        while (out.size() < 64) {
            out.write(1);
        }
        return out.toByteArray();
    }

    private static byte[] ogg(String marker) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(new byte[]{'O', 'g', 'g', 'S', 0, 2, 0, 0});
        out.writeBytes(marker.getBytes(StandardCharsets.UTF_8));
        while (out.size() < 96) {
            out.write(3);
        }
        return out.toByteArray();
    }

    private static byte[] cls(String... ascii) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(new byte[]{(byte) 0xCA, (byte) 0xFE, (byte) 0xBA, (byte) 0xBE});
        out.writeBytes(new byte[]{0, 0, 0, 61});
        for (String s : ascii) {
            out.write(0);
            out.writeBytes(s.getBytes(StandardCharsets.UTF_8));
            out.write(0);
        }
        return out.toByteArray();
    }

    private static void makeJar(Path dest, Map<String, byte[]> entries) throws IOException {
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(dest))) {
            for (Map.Entry<String, byte[]> e : entries.entrySet()) {
                ZipEntry ze = new ZipEntry(e.getKey());
                zos.putNextEntry(ze);
                zos.write(e.getValue());
                zos.closeEntry();
            }
        }
    }

    private static Map<String, byte[]> map() {
        return new LinkedHashMap<>();
    }

    private static void put(Map<String, byte[]> m, String name, String text) {
        m.put(name, text.getBytes(StandardCharsets.UTF_8));
    }

    private static void deleteRec(Path p) throws IOException {
        if (!Files.exists(p)) {
            return;
        }
        try (java.util.stream.Stream<Path> walk = Files.walk(p)) {
            List<Path> all = new ArrayList<>();
            walk.forEach(all::add);
            all.sort((a, b) -> b.getNameCount() - a.getNameCount());
            for (Path x : all) {
                Files.deleteIfExists(x);
            }
        }
    }

    private static Map<String, byte[]> fabricEntries() {
        Map<String, byte[]> m = map();
        put(m, "fabric.mod.json", "{"
                + "\"schemaVersion\": 1,"
                + "\"id\": \"examplemod\","
                + "\"version\": \"1.0.0\","
                + "\"name\": \"Example Mod\","
                + "\"description\": \"Fabric example mod for converter test\","
                + "\"entrypoints\": {\"main\": [\"com.example.ExampleMod\"], \"client\": [\"com.example.client.RubyClient\"]},"
                + "\"mixins\": [\"examplemod.mixins.json\"],"
                + "\"depends\": {\"fabricloader\": \">=0.15\", \"minecraft\": \"~1.21\", \"java\": \">=17\"}"
                + "}");
        put(m, "examplemod.mixins.json", "{\"required\":true,\"package\":\"com.example.mixin\","
                + "\"mixins\":[\"ExampleMixin\"],\"client\":[\"ClientMixin\"],\"server\":[]}");
        put(m, "com/example/ExampleMod.class", new String(cls("com/example/ExampleMod", "examplemod:ruby", "ruby.hum"), StandardCharsets.ISO_8859_1));
        m.put("com/example/mixin/ExampleMixin.class", cls("com/example/mixin/ExampleMixin"));
        m.put("com/example/mixin/ClientMixin.class", cls("com/example/mixin/ClientMixin"));
        m.put("com/example/entity/RubyGolemEntity.class", cls("com/example/entity/RubyGolemEntity", "net.minecraft.world.entity"));
        m.put("com/example/ai/RubyGoal.class", cls("com/example/ai/RubyGoal"));
        m.put("com/example/client/RubyClient.class", cls("com/example/client/RubyClient"));
        m.put("com/example/network/RubyPayload.class", cls("com/example/network/RubyPayload"));
        m.put("com/example/block/RubyBlockEntity.class", cls("com/example/block/RubyBlockEntity"));
        m.put("com/example/worldgen/RubyFeature.class", cls("com/example/worldgen/RubyFeature"));
        m.put("com/example/gui/RubyScreen.class", cls("com/example/gui/RubyScreen"));
        m.put("com/example/render/RubyRenderer.class", cls("com/example/render/RubyRenderer"));
        m.put("com/example/command/RubyCommand.class", cls("com/example/command/RubyCommand"));
        m.put("com/example/config/RubyConfig.class", cls("com/example/config/RubyConfig"));
        m.put("assets/examplemod/textures/item/ruby.png", png("ruby"));
        m.put("assets/examplemod/textures/block/ruby_ore.png", png("ruby_ore"));
        m.put("assets/examplemod/textures/item/broken.png", "this is not a png".getBytes(StandardCharsets.UTF_8));
        m.put("assets/minecraft/textures/item/vanilla_icon.png", png("vanilla"));
        put(m, "assets/examplemod/lang/en_us.json", "{\"item.examplemod.ruby\":\"Ruby\",\"block.examplemod.ruby_ore\":\"Ruby Ore\"}");
        put(m, "assets/examplemod/lang/ko_kr.json", "{\"item.examplemod.ruby\":\"루비\"}");
        m.put("assets/examplemod/sounds/ruby_hum.ogg", ogg("hum"));
        put(m, "assets/examplemod/sounds.json", "{\"ruby.hum\":{\"category\":\"players\",\"sounds\":[{\"name\":\"examplemod:ruby_hum\"},\"examplemod:missing\"]}}");
        put(m, "assets/examplemod/models/item/ruby.json",
                "{\"parent\":\"minecraft:item/generated\",\"textures\":{\"layer0\":\"examplemod:item/ruby\"},"
                        + "\"overrides\":[{\"predicate\":{\"custom_model_data\":1001},\"model\":\"examplemod:item/ruby_special\"}]}");
        put(m, "assets/examplemod/items/ruby_item.json",
                "{\"model\":{\"type\":\"select\",\"property\":\"custom_model_data\",\"cases\":["
                        + "{\"when\":1002,\"model\":\"examplemod:item/ruby_alt\"},"
                        + "{\"when\":\"1003\",\"model\":\"examplemod:item/ruby_alt2\"}]}}");
        put(m, "assets/examplemod/models/block/ruby_ore.json", "{\"parent\":\"minecraft:block/cube_all\"}");
        put(m, "assets/examplemod/blockstates/ruby_ore.json",
                "{\"variants\":{\"\":{\"model\":\"examplemod:block/ruby_ore\"},\"lit=true\":{\"model\":\"examplemod:block/ruby_ore\"}}}");
        put(m, "data/examplemod/recipes/ruby_from_ore.json",
                "{\"type\":\"minecraft:smelting\",\"category\":\"misc\",\"ingredient\":{\"item\":\"examplemod:ruby_ore\"},"
                        + "\"result\":\"examplemod:ruby\",\"experience\":0.7,\"cookingtime\":200}");
        put(m, "data/examplemod/recipes/ruby_sword.json",
                "{\"type\":\"minecraft:crafting_shaped\",\"pattern\":[\"R\",\"R\",\"S\"],"
                        + "\"key\":{\"R\":{\"item\":\"examplemod:ruby\"},\"S\":{\"item\":\"minecraft:stick\"}},"
                        + "\"result\":{\"item\":\"examplemod:ruby_sword\",\"count\":1}}");
        put(m, "data/examplemod/recipes/ruby_ingot.json",
                "{\"type\":\"minecraft:crafting_shapeless\",\"ingredients\":[{\"item\":\"examplemod:ruby_block\"}],"
                        + "\"result\":{\"item\":\"examplemod:ruby\",\"count\":9}}");
        put(m, "data/examplemod/recipes/ruby_blasting.json",
                "{\"type\":\"minecraft:blasting\",\"ingredient\":{\"item\":\"examplemod:ruby_ore\"},\"result\":\"examplemod:ruby\"}");
        put(m, "data/examplemod/recipes/ruby_smoking.json",
                "{\"type\":\"minecraft:smoking\",\"ingredient\":{\"item\":\"examplemod:ruby_ore\"},\"result\":\"examplemod:ruby\"}");
        put(m, "data/examplemod/recipes/ruby_campfire.json",
                "{\"type\":\"minecraft:campfire_cooking\",\"ingredient\":{\"item\":\"examplemod:ruby_ore\"},\"result\":\"examplemod:ruby\"}");
        put(m, "data/examplemod/recipes/ruby_cut.json",
                "{\"type\":\"minecraft:stonecutting\",\"ingredient\":{\"item\":\"examplemod:ruby_block\"},"
                        + "\"result\":\"examplemod:ruby_cut\",\"count\":2}");
        put(m, "data/examplemod/recipes/ruby_tag.json",
                "{\"type\":\"minecraft:crafting_shaped\",\"pattern\":[\"#\"],"
                        + "\"key\":{\"#\":{\"tag\":\"minecraft:planks\"}},\"result\":{\"item\":\"examplemod:ruby\"}}");
        put(m, "data/examplemod/tags/items/ruby.json", "{\"replace\":false,\"values\":[\"examplemod:ruby\"]}");
        return m;
    }

    // ------------------------------------------------------------------ test 1: Fabric

    private static void testFabric(Path jarsDir, Path outDir) throws Exception {
        System.out.println("\n=== [1] Fabric 합성 모드 E2E ===");
        Path jar = jarsDir.resolve("examplemod-1.0.0.jar");
        makeJar(jar, fabricEntries());
        ModAnalysisResult res = ModAnalyzer.analyze(jar, outDir, SecurityLimits.defaults(), true);

        checkEq(res.modId, "examplemod", "Fabric modId");
        checkEq(res.name, "Example Mod", "Fabric name");
        checkEq(res.version, "1.0.0", "Fabric version");
        check(res.loaders.contains("Fabric"), "Fabric 로더 감지");
        check(res.metaFiles.contains("fabric.mod.json"), "메타파일 근거 기록");
        checkEq(res.entrypointCount, 2, "entrypoint 수");
        checkEq(res.classCount, 13, "*.class 개수");
        checkEq(res.mixinFiles.size(), 1, "Mixin 설정 파일 수");
        checkEq(res.mixinClassTotal, 2, "Mixin 클래스 수(mixins+client)");
        checkEq(res.grade, Categories.GRADE_CODE, "등급: 코드 중심");
        check(res.categories.containsKey("entity"), "카테고리: entity");
        check(res.categories.containsKey("ai"), "카테고리: ai");
        check(res.categories.containsKey("blockentity"), "카테고리: blockentity");
        check(res.categories.containsKey("worldgen"), "카테고리: worldgen");
        check(res.categories.containsKey("gui"), "카테고리: gui");
        check(res.categories.containsKey("rendering"), "카테고리: rendering");
        check(res.categories.containsKey("networking"), "카테고리: networking");
        check(res.categories.containsKey("commands"), "카테고리: commands");
        check(res.categories.containsKey("config"), "카테고리: config");
        check(res.categories.containsKey("client"), "카테고리: client");
        check(res.categories.containsKey("mixins"), "카테고리: mixins");
        check(res.categories.containsKey("tags"), "카테고리: tags");

        ModStats st = res.stats;
        checkEq(st.textures, 3, "유효 텍스처 3개 추출(손상 png 제외)");
        checkEq(st.itemTextures, 2, "item_texture 아틀라스 2키(examplemod:ruby, vanilla_icon)");
        checkEq(st.terrainTextures, 1, "terrain_texture 아틀라스 1키(examplemod:ruby_ore)");
        check(st.textureErrors.size() >= 1, "손상 PNG 경고 기록");
        check(st.textureNamespaces.contains("examplemod") && st.textureNamespaces.contains("minecraft"), "텍스처 네임스페이스");
        checkEq(st.langEntries, 3, "언어 항목 3개(en_US 2 + ko_KR 1)");
        check(st.langFiles.contains("en_US") && st.langFiles.contains("ko_KR"), "언어 로케일 정규화(en_US, ko_KR)");
        checkEq(st.soundFiles, 1, "사운드 파일 1개");
        checkEq(st.soundEvents, 1, "sound_definitions 이벤트 1개");
        check(st.soundUnresolved.size() == 1, "미해결 사운드 참조 1건 기록");
        checkEq(st.blockstates, 1, "blockstates 1개 파싱");
        checkEq(st.itemModels, 2, "아이템 모델 2개");
        checkEq(st.blockModels, 1, "블록 모델 1개");
        checkEq(st.mappingEntries, 2, "Geyser 매핑 항목 2개");
        checkEq(st.mappingCustomModelData.get("examplemod:ruby"), List.of(1001L), "custom_model_data 1001 감지");
        checkEq(st.mappingCustomModelData.get("examplemod:ruby_item"), List.of(1002L, 1003L), "custom_model_data 1002,1003 감지");
        checkEq(st.recipesConverted.size(), 7, "레시피 7종 변환");
        checkEq(st.recipesSkipped.size(), 1, "태그 재료 레시피 1건 건너뜀");

        // ---- 파일 산출물 검증 ----
        Path modDir = outDir.resolve("examplemod");
        Path report = modDir.resolve("호환성_리포트.txt");
        check(Files.isRegularFile(report), "호환성_리포트.txt 생성");
        String reportText = Files.readString(report, StandardCharsets.UTF_8);
        check(reportText.contains("정직 고지"), "리포트: 정직 고지 포함");
        check(reportText.contains("examplemod"), "리포트: 모드 ID 포함");
        check(reportText.contains("레시피 변환 7건"), "리포트: 레시피 7건 표기");
        check(reportText.contains("변환 불가 코드"), "리포트: 변환 불가 코드 안내");
        check(reportText.contains("ItemsAdder") || reportText.contains("MythicMobs"), "리포트: 대체 플러그인 안내");
        check(reportText.contains("Geyser"), "리포트: Geyser 안내");
        check(reportText.contains("\r\n"), "리포트: CRLF 줄바꿈(Windows 메모장 호환)");

        Path rpZip = modDir.resolve("examplemod_rp.zip");
        Path bpZip = modDir.resolve("examplemod_bp.zip");
        check(Files.isRegularFile(rpZip), "RP zip(examplemod_rp.zip) 생성");
        check(Files.isRegularFile(bpZip), "BP zip(examplemod_bp.zip) 생성");
        checkEq(res.rpZipFiles, 10, "RP zip 파일 수(manifest 1 + 텍스처 3 + atlas 2 + texts 2 + sounds 2 = 10)");
        Map<String, byte[]> rpEntries = readZip(rpZip);
        check(rpEntries.containsKey("manifest.json"), "RP zip: manifest.json");
        check(rpEntries.containsKey("textures/examplemod/item/ruby.png"), "RP zip: textures/examplemod/item/ruby.png");
        check(rpEntries.containsKey("textures/examplemod/block/ruby_ore.png"), "RP zip: textures/examplemod/block/ruby_ore.png");
        check(rpEntries.containsKey("textures/item/vanilla_icon.png"), "RP zip: 바닐라 네임스페이스 텍스처 경로");
        check(!rpEntries.containsKey("textures/item/ruby.png"), "RP zip: examplemod 텍스처는 네임스페이스 폴더 아래 저장");
        check(rpEntries.containsKey("textures/item_texture.json"), "RP zip: item_texture.json");
        check(rpEntries.containsKey("textures/terrain_texture.json"), "RP zip: terrain_texture.json");
        check(rpEntries.containsKey("texts/en_US.lang"), "RP zip: texts/en_US.lang");
        check(rpEntries.containsKey("texts/ko_KR.lang"), "RP zip: texts/ko_KR.lang");
        check(rpEntries.containsKey("sounds/sound_definitions.json"), "RP zip: sound_definitions.json");
        String enLang = new String(rpEntries.get("texts/en_US.lang"), StandardCharsets.UTF_8);
        check(enLang.contains("item.examplemod.ruby=Ruby"), "en_US.lang 내용 확인");
        String koLang = new String(rpEntries.get("texts/ko_KR.lang"), StandardCharsets.UTF_8);
        check(koLang.contains("item.examplemod.ruby=루비"), "ko_KR.lang 한글 내용 확인");

        Map<String, Object> rpManifest = Json.asObject(Json.parse(new String(rpEntries.get("manifest.json"), StandardCharsets.UTF_8)));
        checkEq(rpManifest.get("format_version"), 2L, "RP manifest format_version=2");
        checkEq(Json.str(Json.asObject(rpManifest.get("header")), "name"), "Example Mod RP Draft", "RP manifest header.name");
        checkEq(Json.str(Json.asObject(Json.asArray(rpManifest.get("modules")).get(0)), "type"), "resources", "RP manifest module type=resources");

        Map<String, byte[]> bpEntries = readZip(bpZip);
        check(bpEntries.containsKey("manifest.json"), "BP zip: manifest.json");
        int recipeCount = 0;
        for (String n : bpEntries.keySet()) {
            if (n.startsWith("recipes/") && n.endsWith(".json")) {
                recipeCount++;
            }
        }
        checkEq(recipeCount, 7, "BP zip: recipes/*.json 7개");
        Map<String, Object> bpManifest = Json.asObject(Json.parse(new String(bpEntries.get("manifest.json"), StandardCharsets.UTF_8)));
        checkEq(Json.str(Json.asObject(Json.asArray(bpManifest.get("modules")).get(0)), "type"), "data", "BP manifest module type=data");

        // 레시피 내용 검증
        Map<String, Object> shaped = Json.asObject(Json.parse(new String(bpEntries.get("recipes/ruby_sword.json"), StandardCharsets.UTF_8)));
        checkEq(shaped.get("format_version"), "1.12", "제작 레시피 format_version=1.12");
        Map<String, Object> shapedBody = Json.asObject(shaped.get("minecraft:recipe_shaped"));
        check(shapedBody != null, "shaped: minecraft:recipe_shaped 키");
        checkEq(Json.str(Json.asObject(shapedBody.get("description")), "identifier"), "examplemod:ruby_sword", "shaped: identifier");
        checkEq(shapedBody.get("pattern"), List.of("R", "R", "S"), "shaped: pattern");
        check(Json.asObject(shapedBody.get("result")).get("item").equals("examplemod:ruby_sword"), "shaped: result.item");

        Map<String, Object> furnace = Json.asObject(Json.parse(new String(bpEntries.get("recipes/ruby_from_ore.json"), StandardCharsets.UTF_8)));
        Map<String, Object> fBody = Json.asObject(furnace.get("minecraft:recipe_furnace"));
        check(fBody != null, "제련: minecraft:recipe_furnace");
        checkEq(fBody.get("input"), "examplemod:ruby_ore", "제련: input");
        checkEq(fBody.get("output"), "examplemod:ruby", "제련: output");
        checkEq(fBody.get("tags"), List.of("furnace"), "제련: tags=[furnace]");

        Map<String, Object> blasting = Json.asObject(Json.parse(new String(bpEntries.get("recipes/ruby_blasting.json"), StandardCharsets.UTF_8)));
        checkEq(Json.asObject(blasting.get("minecraft:recipe_furnace")).get("tags"), List.of("blast_furnace"), "blasting: tags=[blast_furnace]");
        Map<String, Object> smoking = Json.asObject(Json.parse(new String(bpEntries.get("recipes/ruby_smoking.json"), StandardCharsets.UTF_8)));
        checkEq(Json.asObject(smoking.get("minecraft:recipe_furnace")).get("tags"), List.of("smoker"), "smoking: tags=[smoker]");
        Map<String, Object> campfire = Json.asObject(Json.parse(new String(bpEntries.get("recipes/ruby_campfire.json"), StandardCharsets.UTF_8)));
        checkEq(Json.asObject(campfire.get("minecraft:recipe_furnace")).get("tags"), List.of("campfire"), "campfire_cooking: tags=[campfire]");

        Map<String, Object> stonecut = Json.asObject(Json.parse(new String(bpEntries.get("recipes/ruby_cut.json"), StandardCharsets.UTF_8)));
        Map<String, Object> stBody = Json.asObject(stonecut.get("minecraft:recipe_shapeless"));
        check(stBody != null, "stonecutting: recipe_shapeless로 변환");
        checkEq(stBody.get("tags"), List.of("stonecutter"), "stonecutting: tags=[stonecutter]");
        checkEq(Json.asObject(stBody.get("result")).get("count"), 2L, "stonecutting: result.count=2");

        Map<String, Object> shapeless = Json.asObject(Json.parse(new String(bpEntries.get("recipes/ruby_ingot.json"), StandardCharsets.UTF_8)));
        Map<String, Object> shBody = Json.asObject(shapeless.get("minecraft:recipe_shapeless"));
        checkEq(Json.asObject(shBody.get("result")).get("count"), 9L, "shapeless: result.count=9");

        // Geyser mapping JSON
        Path mapPath = modDir.resolve("geyser_mappings").resolve("geyser_custom_mappings_draft.json");
        check(Files.isRegularFile(mapPath), "geyser_custom_mappings_draft.json 생성");
        Map<String, Object> mapping = Json.asObject(Json.parse(Files.readString(mapPath, StandardCharsets.UTF_8)));
        checkEq(mapping.get("format_version"), 2L, "Geyser 매핑 format_version=2");
        Map<String, Object> items = Json.asObject(mapping.get("items"));
        check(items != null && items.containsKey("examplemod:ruby"), "Geyser 매핑: examplemod:ruby 키");
        Map<String, Object> rubyDef = Json.asObject(Json.asArray(items.get("examplemod:ruby")).get(0));
        checkEq(Json.str(rubyDef, "type"), "definition", "Geyser 매핑: type=definition");
        checkEq(Json.str(rubyDef, "model"), "examplemod:ruby", "Geyser 매핑: model");
        checkEq(Json.str(rubyDef, "bedrock_identifier"), "examplemod:ruby", "Geyser 매핑: bedrock_identifier");
        check(Files.isRegularFile(modDir.resolve("geyser_mappings").resolve("geyser_custom_mappings_README.txt")), "Geyser 매핑 README 생성");
        check(Files.isRegularFile(modDir.resolve("normalized_assets.json")), "normalized_assets.json 생성");
        Map<String, Object> norm = Json.asObject(Json.parse(Files.readString(modDir.resolve("normalized_assets.json"), StandardCharsets.UTF_8)));
        check(Json.asObject(norm.get("mapping")).get("entries").equals(2L), "normalized_assets.json: mapping.entries=2");

        // ---- analyze 전용 모드 ----
        Path analyzeOut = outDir.resolve("analyze-only");
        ModAnalysisResult ar = ModAnalyzer.analyze(jar, analyzeOut, SecurityLimits.defaults(), false);
        Path aDir = analyzeOut.resolve("examplemod");
        check(Files.isRegularFile(aDir.resolve("호환성_리포트.txt")), "analyze: 리포트 생성");
        check(!Files.exists(aDir.resolve("rp")), "analyze: rp 폴더 미생성");
        check(!Files.exists(aDir.resolve("examplemod_rp.zip")), "analyze: RP zip 미생성");
        check(!Files.exists(aDir.resolve("geyser_mappings")), "analyze: 매핑 미생성");
        checkEq(ar.stats.textures, 3, "analyze: 텍스처 통계는 계산됨(파일 미기록)");
        String aReport = Files.readString(aDir.resolve("호환성_리포트.txt"), StandardCharsets.UTF_8);
        check(aReport.contains("'분석(analyze)' 모드"), "analyze: 리포트에 분석 모드 안내");
    }

    // ------------------------------------------------------------------ test 2: Quilt

    private static void testQuilt(Path jarsDir, Path outDir) throws Exception {
        System.out.println("\n=== [2] Quilt 합성 모드 E2E ===");
        Map<String, byte[]> m = map();
        put(m, "quilt.mod.json", "{"
                + "\"schema_version\": 1,"
                + "\"quilt_loader\": {"
                + "  \"id\": \"quiltgem\", \"version\": \"2.1.0\","
                + "  \"metadata\": {\"name\": \"Quilt Gem\", \"description\": \"Quilt gem test mod\"},"
                + "  \"entrypoints\": {\"main\": [\"org.quiltgem.QuiltGem\"]},"
                + "  \"depends\": [{\"id\": \"quilt_loader\", \"versions\": \">=0.20.0\"}, \"minecraft\"],"
                + "  \"mixin\": [\"quiltgem.mixins.json\"]"
                + "}}");
        put(m, "quiltgem.mixins.json", "{\"package\":\"org.quiltgem.mixin\",\"mixins\":[\"GemMixin\"]}");
        m.put("org/quiltgem/QuiltGem.class", cls("org/quiltgem/QuiltGem", "quiltgem:gem"));
        m.put("org/quiltgem/mixin/GemMixin.class", cls("org/quiltgem/mixin/GemMixin"));
        m.put("assets/quiltgem/textures/item/gem.png", png("gem"));
        put(m, "assets/quiltgem/lang/en_us.json", "{\"item.quiltgem.gem\":\"Quilt Gem\"}");
        put(m, "assets/quiltgem/models/item/gem.json", "{\"parent\":\"minecraft:item/generated\"}");
        put(m, "data/quiltgem/recipes/gem_shapeless.json",
                "{\"type\":\"minecraft:crafting_shapeless\",\"ingredients\":[{\"item\":\"quiltgem:gem\"}],"
                        + "\"result\":{\"item\":\"quiltgem:gem\",\"count\":1}}");
        Path jar = jarsDir.resolve("quiltgem-2.1.0.jar");
        makeJar(jar, m);

        ModAnalysisResult res = ModAnalyzer.analyze(jar, outDir, SecurityLimits.defaults(), true);
        checkEq(res.modId, "quiltgem", "Quilt modId");
        checkEq(res.name, "Quilt Gem", "Quilt metadata.name");
        checkEq(res.version, "2.1.0", "Quilt version");
        check(res.loaders.contains("Quilt"), "Quilt 로더 감지");
        check(res.metaFiles.contains("quilt.mod.json"), "quilt.mod.json 근거 기록");
        checkEq(res.mixinFiles.size(), 1, "Quilt mixin 감지");
        checkEq(res.grade, Categories.GRADE_CODE, "등급: 코드 중심(Mixin 카테고리 포함)");
        checkEq(res.stats.textures, 1, "Quilt 텍스처 1");
        checkEq(res.stats.langEntries, 1, "Quilt 언어 1");
        checkEq(res.stats.mappingEntries, 1, "Quilt Geyser 매핑 1");
        checkEq(res.stats.recipesConverted.size(), 1, "Quilt 레시피 1");
        check(Files.isRegularFile(outDir.resolve("quiltgem").resolve("quiltgem_rp.zip")), "Quilt RP zip");
        check(Files.isRegularFile(outDir.resolve("quiltgem").resolve("quiltgem_bp.zip")), "Quilt BP zip");
        String report = Files.readString(outDir.resolve("quiltgem").resolve("호환성_리포트.txt"), StandardCharsets.UTF_8);
        check(report.contains("Quilt") && report.contains("quiltgem"), "Quilt 리포트 내용");
    }

    // ------------------------------------------------------------------ test 3: Forge

    private static void testForge(Path jarsDir, Path outDir) throws Exception {
        System.out.println("\n=== [3] Forge(TOML 멀티라인) 합성 모드 E2E ===");
        Map<String, byte[]> m = map();
        put(m, "META-INF/MANIFEST.MF", "Manifest-Version: 1.0\r\nImplementation-Version: 3.0.0\r\nCreated-By: test\r\n");
        put(m, "META-INF/mods.toml", "modLoader=\"javafml\"\n"
                + "loaderVersion=\"[47,)\"\n"
                + "license=\"MIT\"\n\n"
                + "[[mods]]\n"
                + "modId=\"forgemod\"\n"
                + "version=\"${file.jarVersion}\"\n"
                + "displayName=\"Forge Mod\"\n"
                + "authors=\"Tester\"\n"
                + "description='''\n"
                + "Forge test mod with\n"
                + "multiline description # not a comment\n"
                + "'''\n\n"
                + "[[dependencies.forgemod]]\n"
                + "modId=\"forge\"\n"
                + "mandatory=true\n");
        m.put("com/forge/example/ForgeMod.class", cls("com/forge/example/ForgeMod", "forgemod:ingot"));
        m.put("assets/forgemod/textures/item/ingot.png", png("ingot"));
        put(m, "assets/forgemod/lang/en_us.json", "{\"item.forgemod.ingot\":\"Forge Ingot\"}");
        put(m, "assets/forgemod/models/item/ingot.json", "{\"parent\":\"minecraft:item/generated\"}");
        put(m, "data/forgemod/recipes/ingot_smelt.json",
                "{\"type\":\"minecraft:smelting\",\"ingredient\":{\"item\":\"forgemod:ore\"},\"result\":\"forgemod:ingot\"}");
        Path jar = jarsDir.resolve("forgemod-3.0.0.jar");
        makeJar(jar, m);

        ModAnalysisResult res = ModAnalyzer.analyze(jar, outDir, SecurityLimits.defaults(), true);
        checkEq(res.modId, "forgemod", "Forge modId");
        checkEq(res.name, "Forge Mod", "Forge displayName");
        checkEq(res.version, "3.0.0", "Forge ${file.jarVersion} → MANIFEST Implementation-Version 치환");
        check(res.loaders.contains("Forge"), "Forge 로더 감지");
        check(res.metaFiles.contains("META-INF/mods.toml"), "mods.toml 근거 기록");
        check(res.metaFiles.contains("META-INF/MANIFEST.MF"), "MANIFEST.MF 근거 기록");
        checkEq(res.description, "Forge test mod with\nmultiline description # not a comment", "Toml 멀티라인 description 파싱(# 포함)");
        checkEq(res.stats.recipesConverted.size(), 1, "Forge 레시피 1");
        checkEq(res.stats.textures, 1, "Forge 텍스처 1");
        check(Files.isRegularFile(outDir.resolve("forgemod").resolve("forgemod_rp.zip")), "Forge RP zip");
        check(Files.isRegularFile(outDir.resolve("forgemod").resolve("forgemod_bp.zip")), "Forge BP zip");
        String report = Files.readString(outDir.resolve("forgemod").resolve("호환성_리포트.txt"), StandardCharsets.UTF_8);
        check(report.contains("Forge") && report.contains("3.0.0"), "Forge 리포트 버전/로더");
    }

    // ------------------------------------------------------------------ test 4: NeoForge

    private static void testNeoForge(Path jarsDir, Path outDir) throws Exception {
        System.out.println("\n=== [4] NeoForge(neoforge.mods.toml) 합성 모드 E2E ===");
        Map<String, byte[]> m = map();
        put(m, "META-INF/neoforge.mods.toml", "modLoader=\"javafml\"\n"
                + "[[mods]]\n"
                + "modId=\"neomod\"\n"
                + "version=\"4.0.0\"\n"
                + "displayName=\"Neo Mod\"\n"
                + "description=\"\"\"\n"
                + "NeoForge triple double quote\\nsecond line\n"
                + "\"\"\"\n");
        m.put("assets/neomod/textures/block/neoblock.png", png("neo"));
        Path jar = jarsDir.resolve("neomod-4.0.0.jar");
        makeJar(jar, m);

        ModAnalysisResult res = ModAnalyzer.analyze(jar, outDir, SecurityLimits.defaults(), true);
        checkEq(res.modId, "neomod", "NeoForge modId");
        checkEq(res.name, "Neo Mod", "NeoForge displayName");
        checkEq(res.version, "4.0.0", "NeoForge version");
        check(res.loaders.contains("NeoForge"), "NeoForge 로더 감지");
        check(res.description.contains("NeoForge triple double quote") && res.description.contains("second line"), "NeoForge 멀티라인 description + 이스케이프");
        checkEq(res.grade, Categories.GRADE_ASSET, "등급: 자산 위주(클래스 0개)");
        check(Files.isRegularFile(outDir.resolve("neomod").resolve("neomod_rp.zip")), "NeoForge RP zip");
        check(!Files.exists(outDir.resolve("neomod").resolve("neomod_bp.zip")), "NeoForge: 레시피 없음 → BP zip 미생성");
    }

    // ------------------------------------------------------------------ test 5: malicious jars

    private static void testMalicious(Path jarsDir, Path outDir) throws Exception {
        System.out.println("\n=== [5] 악성 jar(zip-bomb / 경로 탈출) 차단 ===");
        Path evilParentCheck = outDir.getParent().resolve("evil.txt");

        // 5-1 path traversal
        Map<String, byte[]> m1 = map();
        put(m1, "fabric.mod.json", "{\"id\":\"evil\",\"version\":\"1.0.0\"}");
        m1.put("../evil.txt", "pwned".getBytes(StandardCharsets.UTF_8));
        Path j1 = jarsDir.resolve("evil-traversal.jar");
        makeJar(j1, m1);
        String e1 = expectReject(j1, outDir.resolve("mal"), "경로 탈출(..) 항목 거부");
        check(e1 != null && e1.contains("상위 폴더 탈출"), "path traversal: 사유 메시지(상위 폴더 탈출): " + e1);
        check(!Files.exists(evilParentCheck), "path traversal: 출력 폴더 밖 파일 미생성");
        Path flatEvil = workParent(outDir.resolve("mal")).resolve("evil.txt");
        check(!Files.exists(flatEvil), "path traversal: 상위 폴더에 evil.txt 없음");

        // 5-2 absolute path
        Map<String, byte[]> m2 = map();
        put(m2, "fabric.mod.json", "{\"id\":\"evil2\",\"version\":\"1.0.0\"}");
        m2.put("/etc/passwd", "root".getBytes(StandardCharsets.UTF_8));
        Path j2 = jarsDir.resolve("evil-absolute.jar");
        makeJar(j2, m2);
        String e2 = expectReject(j2, outDir.resolve("mal"), "절대경로 항목 거부");
        check(e2 != null && e2.contains("절대경로"), "absolute path: 사유 메시지(절대경로): " + e2);

        // 5-3 drive letter
        Map<String, byte[]> m3 = map();
        put(m3, "fabric.mod.json", "{\"id\":\"evil3\",\"version\":\"1.0.0\"}");
        m3.put("C:\\Windows\\evil.txt", "pwned".getBytes(StandardCharsets.UTF_8));
        Path j3 = jarsDir.resolve("evil-drive.jar");
        makeJar(j3, m3);
        String e3 = expectReject(j3, outDir.resolve("mal"), "드라이브 문자 경로 거부");
        check(e3 != null && e3.contains("드라이브 문자"), "drive path: 사유 메시지(드라이브 문자): " + e3);

        // 5-4 zip bomb (high compression ratio)
        Path j4 = jarsDir.resolve("evil-bomb-ratio.jar");
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(j4))) {
            ZipEntry meta = new ZipEntry("fabric.mod.json");
            zos.putNextEntry(meta);
            zos.write("{\"id\":\"bomb\",\"version\":\"1.0.0\"}".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            ZipEntry bomb = new ZipEntry("assets/bomb/textures/item/bomb.png");
            zos.putNextEntry(bomb);
            byte[] data = new byte[3 * 1024 * 1024];
            data[0] = (byte) 0x89;
            data[1] = 'P';
            data[2] = 'N';
            data[3] = 'G';
            data[4] = '\r';
            data[5] = '\n';
            data[6] = 0x1A;
            data[7] = '\n';
            data[12] = 'I';
            data[13] = 'H';
            data[14] = 'D';
            data[15] = 'R';
            zos.write(data);
            zos.closeEntry();
        }
        String e4 = expectReject(j4, outDir.resolve("mal"), "고압축률 zip-bomb 거부");
        check(e4 != null && e4.contains("zip-bomb"), "zip bomb ratio: 사유 메시지(zip-bomb): " + e4);

        // 5-5 entry count limit
        Map<String, byte[]> m5 = map();
        put(m5, "fabric.mod.json", "{\"id\":\"many\",\"version\":\"1.0.0\"}");
        for (int i = 0; i < 20; i++) {
            put(m5, "assets/many/file" + i + ".txt", "x");
        }
        Path j5 = jarsDir.resolve("evil-many.jar");
        makeJar(j5, m5);
        SecurityLimits smallCount = SecurityLimits.defaults();
        smallCount.maxEntries = 10;
        String e5 = expectRejectWithLimits(j5, outDir.resolve("mal"), smallCount, "항목 수 상한 초과 거부");
        check(e5 != null && e5.contains("항목 수") && e5.contains("zip-bomb"), "entry count limit: 사유 메시지: " + e5);

        // 5-6 single entry size limit
        Map<String, byte[]> m6 = map();
        put(m6, "fabric.mod.json", "{\"id\":\"big\",\"version\":\"1.0.0\"}");
        put(m6, "assets/big/big.txt", "A".repeat(5000));
        Path j6 = jarsDir.resolve("evil-big.jar");
        makeJar(j6, m6);
        SecurityLimits smallSingle = SecurityLimits.defaults();
        smallSingle.maxSingleBytes = 1000;
        String e6 = expectRejectWithLimits(j6, outDir.resolve("mal"), smallSingle, "단일 항목 크기 상한 초과 거부");
        check(e6 != null && e6.contains("항목 하나가 너무 큽니다"), "single bytes limit: 사유 메시지: " + e6);

        // 5-7 total extraction budget
        Map<String, byte[]> m7 = map();
        put(m7, "fabric.mod.json", "{\"id\":\"total\",\"version\":\"1.0.0\"}");
        m7.put("assets/total/textures/item/a.png", png("a".repeat(400)));
        m7.put("assets/total/textures/item/b.png", png("b".repeat(400)));
        Path j7 = jarsDir.resolve("evil-total.jar");
        makeJar(j7, m7);
        SecurityLimits smallTotal = SecurityLimits.defaults();
        smallTotal.maxTotalBytes = 500;
        String e7 = expectRejectWithLimits(j7, outDir.resolve("mal"), smallTotal, "누적 추출 상한 초과 거부");
        check(e7 != null && e7.contains("자산 추출 총량 상한"), "total budget: 사유 메시지: " + e7);

        // 5-8 Windows reserved name → skipped with warning but conversion continues
        Map<String, byte[]> m8 = map();
        put(m8, "fabric.mod.json", "{\"id\":\"reserved\",\"version\":\"1.0.0\"}");
        put(m8, "assets/reserved/textures/item/ok.png", "dummy");
        m8.put("assets/reserved/textures/item/ok.png", png("ok"));
        put(m8, "CON.txt", "reserved name");
        put(m8, "assets/reserved/lang/en_us.json", "{\"a.b\":\"c\"}");
        Path j8 = jarsDir.resolve("reserved-name.jar");
        makeJar(j8, m8);
        ModAnalysisResult r8 = ModAnalyzer.analyze(j8, outDir.resolve("mal"), SecurityLimits.defaults(), true);
        boolean warned = false;
        for (String w : r8.archiveWarnings) {
            if (w.contains("Windows 예약 이름")) {
                warned = true;
                break;
            }
        }
        check(warned, "예약 이름(CON.txt): 경고 후 제외");
        check(!Files.exists(outDir.resolve("mal").resolve("reserved").resolve("CON.txt")), "예약 이름 파일 미추출");

        // 5-9 NUL character entry (ZipOutputStream may refuse; test PathSafety directly)
        String nulReason = PathSafety.unsafeEntryPathReason("assets/a\0b.png");
        check(nulReason != null && nulReason.contains("널 문자"), "NUL 문자 경로 사유 판정: " + nulReason);
        check(PathSafety.unsafeEntryPathReason("assets/a/../b.png") != null, ".. 포함 경로 사유 판정");
        check(PathSafety.isWindowsReserved("NUL.png") && PathSafety.isWindowsReserved("com1"), "Windows 예약 이름 판정");
        check(PathSafety.normalizeBedrockId("ExampleMod:Ruby Item") != null
                && PathSafety.normalizeBedrockId("ExampleMod:Ruby Item").matches("^[a-z0-9_.:-]+$"), "Bedrock 식별자 정규화 문자 규칙");
        checkEq(PathSafety.normalizeBedrockId("minecraft:apple"), "", "minecraft 네임스페이스 Bedrock 매핑 제외");

        // 5-10 corrupted / empty jar
        Path j9 = jarsDir.resolve("not-a-zip.jar");
        Files.writeString(j9, "this is not a zip file", StandardCharsets.UTF_8);
        String e9 = expectReject(j9, outDir.resolve("mal"), "손상된 jar 거부");
        check(e9 != null && (e9.contains("열지 못했습니다") || e9.contains("손상")), "corrupted jar: 사유 메시지: " + e9);

        // 5-11 extraction budget failure leaves nothing outside output dir & no zip
        check(!Files.exists(outDir.resolve("mal").resolve("total").resolve("total_rp.zip")), "총량 초과: RP zip 미생성");
    }

    private static Path workParent(Path p) {
        return p.getParent();
    }

    private static String expectReject(Path jar, Path outDir, String label) {
        return expectRejectWithLimits(jar, outDir, SecurityLimits.defaults(), label);
    }

    private static String expectRejectWithLimits(Path jar, Path outDir, SecurityLimits lim, String label) {
        try {
            ModAnalyzer.analyze(jar, outDir, lim, true);
            check(false, label + " — 예외가 발생하지 않음");
            return null;
        } catch (ModArchiveException ex) {
            check(true, label + " → 차단됨");
            return ex.getMessage();
        } catch (Exception ex) {
            check(false, label + " — 예상 외 예외: " + ex);
            return ex.getMessage();
        }
    }

    // ------------------------------------------------------------------ test 6: input path resolution

    private static void testResolveInput(Path jarsDir, Path work) throws Exception {
        System.out.println("\n=== [6] input 폴더 경로 검증(resolveInputJar) ===");
        Path inputDir = work.resolve("input");
        Files.createDirectories(inputDir);
        Path outside = work.resolve("outside.jar");
        makeJar(outside, mapWithOne("fabric.mod.json", "{\"id\":\"outside\",\"version\":\"1\"}"));
        Path good = inputDir.resolve("good.jar");
        makeJar(good, mapWithOne("fabric.mod.json", "{\"id\":\"good\",\"version\":\"1\"}"));

        check(ModAnalyzer.resolveInputJar(inputDir, "good.jar").equals(good.toRealPath()), "정상 파일은 canonical 경로 반환");

        String[] bads = {"../outside.jar", "..\\outside.jar", "sub/good.jar", "sub\\good.jar", "/etc/passwd.jar",
                "C:\\evil.jar", "good.zip", "missing.jar", "", "good.jar\0.txt"};
        for (String bad : bads) {
            boolean rejected = false;
            String msg = "";
            try {
                ModAnalyzer.resolveInputJar(inputDir, bad);
            } catch (IllegalArgumentException ex) {
                rejected = true;
                msg = ex.getMessage();
            }
            check(rejected, "경로 입력 거부: " + bad.replace("\0", "\\0") + " → " + msg);
        }

        // symlink escaping input dir
        Path secret = work.resolve("secret.jar");
        makeJar(secret, mapWithOne("fabric.mod.json", "{\"id\":\"secret\",\"version\":\"1\"}"));
        Path link = inputDir.resolve("link.jar");
        try {
            Files.createSymbolicLink(link, secret);
            boolean rejected = false;
            try {
                ModAnalyzer.resolveInputJar(inputDir, "link.jar");
            } catch (IllegalArgumentException ex) {
                rejected = true;
            }
            check(rejected, "input 밖을 가리키는 심볼릭 링크 거부");
        } catch (UnsupportedOperationException | IOException ex) {
            System.out.println("  [SKIP] 심볼릭 링크 테스트 불가 환경: " + ex);
        }
    }

    private static Map<String, byte[]> mapWithOne(String k, String v) {
        Map<String, byte[]> m = map();
        put(m, k, v);
        return m;
    }

    // ------------------------------------------------------------------ test 7: JSON depth

    private static void testJsonDepth() {
        System.out.println("\n=== [7] JSON 파서 깊이 제한 ===");
        StringBuilder deep = new StringBuilder();
        for (int i = 0; i < 150; i++) deep.append('[');
        for (int i = 0; i < 150; i++) deep.append(']');
        boolean thrown;
        try {
            Json.parse(deep.toString(), 100);
            thrown = false;
        } catch (Json.JsonException ex) {
            thrown = true;
        }
        check(thrown, "150중첩 JSON → 깊이 100 상한에서 거부");
        check(!ZipUtil.jsonDepthOk(deep.toString(), 100), "jsonDepthOk: 중첩 150 거부");
        check(ZipUtil.jsonDepthOk("{\"a\":\"[[[[[[\"}", 3), "jsonDepthOk: 문자열 리터럴 안 괄호는 무시");
        Object parsed = Json.parse("{\"a\":1,\"b\":[true,null,\"x\\n\\u0041\"]}");
        check(parsed instanceof Map, "JSON 파싱 기본 동작");
        String out = Json.stringify(parsed);
        check(Json.parse(out) != null && out.contains("\"a\": 1"), "JSON 직렬화 왕복");
        check(Json.stringify(Json.parse("{\"k\":\"한글\"}")).contains("한글"), "JSON 직렬화: 한글 유지(ensure_ascii=False 상당)");
    }

    // ------------------------------------------------------------------ test 8: install backup

    private static void testInstallBackup(Path work) throws Exception {
        System.out.println("\n=== [8] Geyser packs 복사 + .bak 백업 ===");
        Path packs = work.resolve("Geyser-Spigot").resolve("packs");
        Files.createDirectories(packs);
        Path rp1 = work.resolve("src1_rp.zip");
        Files.writeString(rp1, "new-content-1", StandardCharsets.UTF_8);
        Path existing = packs.resolve("src1_rp.zip");
        Files.writeString(existing, "old-content", StandardCharsets.UTF_8);

        String msg1 = ConversionService.copyRpZipToGeyser(rp1, packs);
        check(msg1.contains("복사 완료") && msg1.contains(".bak"), "첫 복사: 완료 메시지 + .bak 안내");
        checkEq(Files.readString(existing, StandardCharsets.UTF_8), "new-content-1", "덮어쓰기 후 대상 = 새 내용");
        checkEq(Files.readString(packs.resolve("src1_rp.zip.bak"), StandardCharsets.UTF_8), "old-content", ".bak = 기존 내용");

        Files.writeString(rp1, "new-content-2", StandardCharsets.UTF_8);
        ConversionService.copyRpZipToGeyser(rp1, packs);
        checkEq(Files.readString(existing, StandardCharsets.UTF_8), "new-content-2", "두 번째 복사 후 대상 = 최신 내용");
        checkEq(Files.readString(packs.resolve("src1_rp.zip.bak"), StandardCharsets.UTF_8), "old-content", "기존 .bak(최초 원본) 보존");

        Path rp2 = work.resolve("brand_new_rp.zip");
        Files.writeString(rp2, "fresh", StandardCharsets.UTF_8);
        ConversionService.copyRpZipToGeyser(rp2, packs);
        check(Files.isRegularFile(packs.resolve("brand_new_rp.zip")), "새 파일 복사");
        check(!Files.exists(packs.resolve("brand_new_rp.zip.bak")), "새 파일은 불필요한 .bak 미생성");
    }

    // ------------------------------------------------------------------ test 9: reconvert same jar

    private static void testReconvertSameJar(Path jarsDir, Path outDir) throws Exception {
        System.out.println("\n=== [9] 같은 jar 재변환(이전 산출물 정리) ===");
        Path jar = jarsDir.resolve("examplemod-1.0.0.jar");
        Path modDir = outDir.resolve("examplemod");
        // 이전 산출물에 오래된 파일이 남아있다고 가정
        Files.writeString(modDir.resolve("old_stale.txt"), "stale", StandardCharsets.UTF_8);
        ModAnalysisResult res2 = ModAnalyzer.analyze(jar, outDir, SecurityLimits.defaults(), true);
        checkEq(res2.stats.recipesConverted.size(), 7, "재변환: 레시피 7건 유지");
        check(!Files.exists(modDir.resolve("rp").resolve("old_stale.txt")), "재변환: rp 폴더는 새로 생성(이전 오염 없음)");
        Map<String, byte[]> rp = readZip(modDir.resolve("examplemod_rp.zip"));
        checkEq(rp.size(), res2.rpZipFiles, "재변환: 새 RP zip 파일 수 일치(" + res2.rpZipFiles + ")");
    }

    // ------------------------------------------------------------------ zip reader

    private static Map<String, byte[]> readZip(Path zip) throws IOException {
        Map<String, byte[]> out = new LinkedHashMap<>();
        try (ZipFile zf = new ZipFile(zip.toFile())) {
            java.util.Enumeration<? extends ZipEntry> en = zf.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                if (e.isDirectory()) {
                    continue;
                }
                try (java.io.InputStream in = zf.getInputStream(e)) {
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        bos.write(buf, 0, n);
                    }
                    out.put(e.getName(), bos.toByteArray());
                }
            }
        }
        return out;
    }
}
