package com.geonhu.modconverter;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 코드/자산 카테고리 탐지, 등급 분류, 대체 플러그인 안내 데이터(mod_converter v12.3 동등). */
public final class Categories {
    private Categories() {
    }

    public static final String GRADE_ASSET = "자산 위주(일부 리소스팩/레시피 초안 가능)";
    public static final String GRADE_MIXED = "혼합(자산 추출 가능, 코드 재구현 필요)";
    public static final String GRADE_CODE = "코드 중심(자동 변환 거의 불가)";

    private static final String[] HEAVY_CATEGORIES = {"mixins", "entity", "ai", "blockentity", "worldgen", "shader", "gui"};

    public static final Map<String, String> CATEGORY_LABELS = new LinkedHashMap<>();
    public static final Map<String, String[][]> CATEGORY_ALTERNATIVES = new LinkedHashMap<>();
    public static final String[][] GENERAL_ALTERNATIVES = {
            {"최적화/성능 모드(예: Sodium류)", "PaperMC 자체 최적화 + Spark 플러그인(/spark profiler)으로 대체하거나, Paper 서버 설정을 조정하세요."},
            {"가구·커스텀 아이템·블록", "ItemsAdder / Oraxen / Nexo + Geyser 커스텀 아이템(v2) 매핑과 Bedrock 리소스팩이 표준 대안입니다."},
            {"미니맵/HUD", "Bedrock 클라이언트 애드온(UI 팩) 또는 서버 보스바/액션바 표시로 대체하세요."},
            {"권한/백업/경제/채팅", "LuckPerms(권한), CoreProtect(보호·복구), EssentialsX/Vault(기본 명령·경제) 같은 서버 플러그인을 쓰세요. PaperMC 플러그인은 Bedrock 플레이어에게도 그대로 적용됩니다."},
    };

    static {
        CATEGORY_LABELS.put("mixins", "Mixin(바이트코드 주입/패치)");
        CATEGORY_LABELS.put("entity", "엔티티 클래스");
        CATEGORY_LABELS.put("ai", "커스텀 AI(Goal/Brain/Pathfinder 등)");
        CATEGORY_LABELS.put("blockentity", "블록 엔티티/타일 엔티티");
        CATEGORY_LABELS.put("worldgen", "월드젠(바이옴/구조물/지형/특징물)");
        CATEGORY_LABELS.put("shader", "셰이더(GLSL/코어 셰이더)");
        CATEGORY_LABELS.put("gui", "커스텀 GUI/화면/메뉴");
        CATEGORY_LABELS.put("rendering", "렌더링/모델 레이어(클라이언트 전용 가능성)");
        CATEGORY_LABELS.put("networking", "네트워킹/패킷");
        CATEGORY_LABELS.put("commands", "커맨드");
        CATEGORY_LABELS.put("config", "모드 설정");
        CATEGORY_LABELS.put("client", "클라이언트 전용 코드");
        CATEGORY_LABELS.put("loot", "전리품 테이블(data)");
        CATEGORY_LABELS.put("advancements", "진행 과제(data)");
        CATEGORY_LABELS.put("tags", "태그(data)");

        CATEGORY_ALTERNATIVES.put("mixins", new String[][]{
                {"서버 플러그인 재구현", "Mixin으로 바꾸던 바닐라 동작은 Paper API 이벤트/커맨드/데이터팩으로 다시 구현해야 합니다. 바이트코드 패치는 Bedrock에 전달되지 않습니다."},
        });
        CATEGORY_ALTERNATIVES.put("entity", new String[][]{
                {"MythicMobs (+ModelEngine)", "커스텀 몹은 MythicMobs로 서버 측에서 재현하고, Bedrock 표시는 ModelEngine/리소스팩·Geyser custom entities로 별도 작업이 필요합니다(완전 호환 아님)."},
                {"Geyser 커스텀 엔티티(제한적)", "Geyser는 일부 커스텀 엔티티 매핑을 지원하지만 Bedrock 리소스팩 정의(entity definition)를 직접 작성해야 합니다."},
        });
        CATEGORY_ALTERNATIVES.put("ai", new String[][]{
                {"MythicMobs / Citizens2", "커스텀 AI는 Bedrock 클라이언트가 아니라 서버가 계산합니다. MythicMobs(몹 AI)나 Citizens(NPC) 같은 서버 플러그인으로 다시 짜면 Bedrock 플레이어도 같은 행동을 보게 됩니다."},
        });
        CATEGORY_ALTERNATIVES.put("blockentity", new String[][]{
                {"ItemsAdder / Oraxen / Nexo", "커스텀 블록·기계류는 ItemsAdder·Oraxen·Nexo 같은 서버 플러그인으로 재구현하세요. Bedrock 표시에는 Geyser 블록/아이템 매핑과 Bedrock 리소스팩이 필요합니다."},
        });
        CATEGORY_ALTERNATIVES.put("worldgen", new String[][]{
                {"서버 측 월드젠으로 재현", "월드 생성은 서버가 담당합니다. Paper 플러그인(Terra, EpicWorldGenerator 등)이나 데이터팩으로 같은 월드젠을 재현하면 Bedrock 플레이어도 동일한 월드를 보게 됩니다. 모드 전용 바이옴 생물·블록은 함께 재구현해야 합니다."},
        });
        CATEGORY_ALTERNATIVES.put("shader", new String[][]{
                {"대체 어려움(클라이언트 전용)", "Java 셰이더(OptiFine/Iris, 코어 셰이더)는 Bedrock에서 동작하지 않습니다. Bedrock은 자체 RTX/비비드 팩만 지원하므로 서버 플러그인으로 대체가 불가능합니다."},
        });
        CATEGORY_ALTERNATIVES.put("gui", new String[][]{
                {"DeluxeMenus / ChestCommands / Geyser 폼", "서버 인벤토리 GUI는 DeluxeMenus·ChestCommands 같은 플러그인으로 재구현하고, Bedrock 쪽은 Geyser의 Form UI API나 호환 가능한 플러그인을 쓰세요. 커스텀 HUD는 Bedrock 클라이언트 애드온(UI 팩)이 필요합니다."},
        });
        CATEGORY_ALTERNATIVES.put("rendering", new String[][]{
                {"클라이언트 리소스팩/애드온", "엔티티 렌더러·모델 레이어는 클라이언트 전용 코드입니다. Bedrock은 리소스팩(모델·텍스처)과 애드온으로만 대체 가능하며, 자바 렌더링 코드를 자동으로 옮길 수는 없습니다."},
        });
        CATEGORY_ALTERNATIVES.put("networking", new String[][]{
                {"서버 플러그인 재구현", "패킷/네트워크 코드는 모드 프로토콜 전용입니다. Paper 플러그인으로 서버에 필요한 기능만 다시 구현하세요(클라이언트 모드 없이 동작하도록 설계 변경 필요)."},
        });
        CATEGORY_ALTERNATIVES.put("commands", new String[][]{
                {"Paper 플러그인 커맨드", "커맨드는 서버 플러그인(Brigadier/Paper API)으로 재구현하면 Bedrock 플레이어도 그대로 사용할 수 있습니다."},
        });
        CATEGORY_ALTERNATIVES.put("config", new String[][]{
                {"플러그인 설정 파일", "모드 설정은 서버 플러그인의 config.yml 등으로 바꾸면 됩니다. 모드 설정 화면(클라이언트 GUI)은 Bedrock에 없습니다."},
        });
        CATEGORY_ALTERNATIVES.put("client", new String[][]{
                {"클라이언트 전용 - 대체 불가/애드온", "클라이언트 전용 기능(F키, 렌더링, HUD, 미니맵 등)은 서버 플러그인으로 옮길 수 없습니다. Bedrock 클라이언트 애드온을 별도로 제작해야 하며, 이 도구는 생성하지 않습니다."},
        });
        CATEGORY_ALTERNATIVES.put("loot", new String[][]{
                {"데이터팩/플러그인 전리품", "data/*/loot_tables JSON은 데이터팩이나 서버 플러그인으로 이식 가능성이 있습니다(모드 전용 아이템·함수 참조는 정리 필요). 이 도구는 자동 변환하지 않습니다."},
        });
        CATEGORY_ALTERNATIVES.put("advancements", new String[][]{
                {"데이터팩/플러그인", "진행 과제(advancement) JSON은 데이터팩으로 이식 가능성이 있습니다. Bedrock 플레이어에게는 별도 표시되지 않을 수 있습니다."},
        });
        CATEGORY_ALTERNATIVES.put("tags", new String[][]{
                {"데이터팩/플러그인", "태그 JSON은 데이터팩으로 이식하거나 플러그인 로직으로 대체하세요."},
        });
    }

    public static Map<String, List<String>> scanCategories(List<String> classNames, List<String> zipNames) {
        Map<String, List<String>> cats = new LinkedHashMap<>();
        for (String k : new String[]{"mixins", "entity", "ai", "blockentity", "worldgen", "shader",
                "gui", "rendering", "networking", "commands", "config", "client", "loot", "advancements", "tags"}) {
            cats.put(k, new ArrayList<>());
        }
        for (String cname : classNames) {
            String low = cname.toLowerCase(Locale.ROOT);
            int slash = low.lastIndexOf('/');
            String base = slash >= 0 ? low.substring(slash + 1) : low;
            if (low.contains("/entity/") || base.endsWith("entity.class")) add(cats, "entity", cname);
            if (low.contains("/ai/") || low.contains("/goal/") || base.endsWith("goal.class") || low.contains("/brain/")
                    || low.contains("/pathfind") || low.contains("/navigation/") || base.endsWith("sensor.class")) {
                add(cats, "ai", cname);
            }
            if (low.contains("blockentity") || low.contains("tileentity")) add(cats, "blockentity", cname);
            if (low.contains("worldgen") || low.contains("biomemodifier") || low.contains("/feature/") || base.endsWith("feature.class")
                    || low.contains("placedfeature") || low.contains("structureprocessor") || low.contains("structurepiece")) {
                add(cats, "worldgen", cname);
            }
            if (low.contains("/shader") || base.contains("shader")) add(cats, "shader", cname);
            if (low.contains("/gui/") || low.contains("/screen/") || base.endsWith("screen.class") || base.endsWith("menu.class")
                    || low.contains("/hud") || low.contains("/overlay/") || low.contains("/widget/")) {
                add(cats, "gui", cname);
            }
            if (low.contains("/render/") || low.contains("/renderer/") || base.endsWith("renderer.class")
                    || low.contains("entitymodel") || low.contains("modellayer") || low.contains("/client/render")) {
                add(cats, "rendering", cname);
            }
            if (low.contains("/network/") || base.endsWith("packet.class") || low.contains("payload") || low.contains("networkhandler")) {
                add(cats, "networking", cname);
            }
            if (low.contains("/command/") || base.endsWith("command.class")) add(cats, "commands", cname);
            if (low.contains("/config/") || base.endsWith("config.class") || low.contains("configscreen") || low.contains("/modmenu/")) {
                add(cats, "config", cname);
            }
            if (low.contains("/client/") || base.endsWith("client.class") || low.contains("clientmodinitializer")) {
                add(cats, "client", cname);
            }
        }
        for (String name : zipNames) {
            String low = name.toLowerCase(Locale.ROOT);
            if (low.endsWith(".fsh") || low.endsWith(".vsh") || low.endsWith(".glsl") || low.endsWith(".vert")
                    || low.endsWith(".frag") || low.contains("/shaders/")) {
                add(cats, "shader", name);
            }
            if (low.startsWith("data/")) {
                if (low.contains("/worldgen/") || low.contains("/structures/")) add(cats, "worldgen", name);
                if (low.contains("/loot_tables/")) add(cats, "loot", name);
                if (low.contains("/advancements/")) add(cats, "advancements", name);
                if (low.contains("/tags/")) add(cats, "tags", name);
            }
        }
        Map<String, List<String>> out = new LinkedHashMap<>();
        for (Map.Entry<String, List<String>> e : cats.entrySet()) {
            if (!e.getValue().isEmpty()) {
                out.put(e.getKey(), e.getValue());
            }
        }
        return out;
    }

    private static void add(Map<String, List<String>> cats, String cat, String sample) {
        List<String> bucket = cats.get(cat);
        if (bucket.size() < 5 && !bucket.contains(sample)) {
            bucket.add(sample);
        }
    }

    public static String[] classifyGrade(int classCount, Map<String, List<String>> cats) {
        List<String> heavy = new ArrayList<>();
        for (String c : HEAVY_CATEGORIES) {
            if (cats.containsKey(c)) {
                heavy.add(c);
            }
        }
        List<String> reasons = new ArrayList<>();
        reasons.add("클래스 파일 " + classCount + "개");
        if (!heavy.isEmpty()) {
            List<String> labels = new ArrayList<>();
            for (String c : heavy) {
                labels.add(CATEGORY_LABELS.getOrDefault(c, c));
            }
            reasons.add("핵심 코드 카테고리 감지: " + String.join(", ", labels));
        }
        String grade;
        if (classCount == 0) {
            grade = GRADE_ASSET;
            reasons.add("*.class 파일이 없어 코드 변환이 필요 없는 자산형 모드/팩입니다.");
        } else if (!heavy.isEmpty() || classCount >= 40) {
            grade = GRADE_CODE;
            reasons.add("코드(로직) 재구현 없이는 Bedrock에서 같은 기능을 쓸 수 없습니다.");
        } else {
            grade = GRADE_MIXED;
            reasons.add("자산은 추출 가능하지만 코드 기능은 서버 플러그인 등으로 재구현해야 합니다.");
        }
        return new String[]{grade, String.join(" / ", reasons)};
    }
}
