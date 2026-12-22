package com.geonhu.modconverter;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Java 레시피 JSON 1건 → Bedrock Behavior Pack 레시피 초안.
 * 지원: crafting_shaped, crafting_shapeless, smelting, blasting, smoking, campfire_cooking, stonecutting.
 */
public final class RecipeConverter {
    private RecipeConverter() {
    }

    public static final class Result {
        public final Map<String, Object> recipe;
        public final String skipReason;
        public final String javaType;

        Result(Map<String, Object> recipe, String skipReason, String javaType) {
            this.recipe = recipe;
            this.skipReason = skipReason;
            this.javaType = javaType;
        }
    }

    public static Result convert(String ns, String stem, Object dataRaw) {
        Map<String, Object> data = Json.asObject(dataRaw);
        if (data == null) {
            return new Result(null, "JSON 최상위가 객체가 아님", "(알 수 없음)");
        }
        String jtype = Json.str(data, "type");
        String baseType = jtype.startsWith("minecraft:") ? jtype.substring(10) : jtype;
        String rid = PathSafety.sanitizeIdentifier(ns) + ":" + PathSafety.sanitizeIdentifier(stem);

        if ("crafting_shaped".equals(baseType)) {
            List<Object> pattern = Json.asList(data.get("pattern"));
            Map<String, Object> key = Json.asObject(data.get("key"));
            Map<String, Object> res = resultToObj(data.get("result"), null);
            if (pattern == null || pattern.isEmpty()) {
                return new Result(null, "pattern 형식 오류", jtype);
            }
            for (Object row : pattern) {
                if (!(row instanceof String)) {
                    return new Result(null, "pattern 형식 오류", jtype);
                }
                if (((String) row).length() > 3) {
                    return new Result(null, "pattern 이 3x3을 넘어 Bedrock 제작대에 맞지 않음", jtype);
                }
            }
            if (pattern.size() > 3) {
                return new Result(null, "pattern 이 3x3을 넘어 Bedrock 제작대에 맞지 않음", jtype);
            }
            if (key == null || key.isEmpty() || res == null) {
                return new Result(null, "key/result 형식 오류", jtype);
            }
            Map<String, Object> bkey = new LinkedHashMap<>();
            for (Map.Entry<String, Object> e : key.entrySet()) {
                String reason = ingredientSkipReason(e.getValue());
                if (reason != null) {
                    return new Result(null, reason, jtype);
                }
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("item", ingredientToItem(e.getValue()));
                bkey.put(e.getKey(), item);
            }
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("description", description(rid));
            body.put("tags", new ArrayList<>(List.of("crafting_table")));
            body.put("pattern", new ArrayList<>(pattern));
            body.put("key", bkey);
            body.put("result", res);
            Map<String, Object> recipe = new LinkedHashMap<>();
            recipe.put("format_version", "1.12");
            recipe.put("minecraft:recipe_shaped", body);
            return new Result(recipe, null, jtype);
        }

        if ("crafting_shapeless".equals(baseType)) {
            List<Object> ings = Json.asList(data.get("ingredients"));
            Map<String, Object> res = resultToObj(data.get("result"), null);
            if (ings == null || ings.isEmpty() || res == null) {
                return new Result(null, "ingredients/result 형식 오류", jtype);
            }
            if (ings.size() > 9) {
                return new Result(null, "재료가 9개를 넘어 Bedrock 제작대에 맞지 않음", jtype);
            }
            List<Object> bings = new ArrayList<>();
            for (Object ing : ings) {
                String reason = ingredientSkipReason(ing);
                if (reason != null) {
                    return new Result(null, reason, jtype);
                }
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("item", ingredientToItem(ing));
                bings.add(item);
            }
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("description", description(rid));
            body.put("tags", new ArrayList<>(List.of("crafting_table")));
            body.put("ingredients", bings);
            body.put("result", res);
            Map<String, Object> recipe = new LinkedHashMap<>();
            recipe.put("format_version", "1.12");
            recipe.put("minecraft:recipe_shapeless", body);
            return new Result(recipe, null, jtype);
        }

        String cookingTag = null;
        if ("smelting".equals(baseType)) cookingTag = "furnace";
        else if ("blasting".equals(baseType)) cookingTag = "blast_furnace";
        else if ("smoking".equals(baseType)) cookingTag = "smoker";
        else if ("campfire_cooking".equals(baseType)) cookingTag = "campfire";
        if (cookingTag != null) {
            Object ing = data.get("ingredient");
            Map<String, Object> res = resultToObj(data.get("result"), null);
            if (res == null) {
                return new Result(null, "result 형식 오류", jtype);
            }
            String reason = ingredientSkipReason(ing);
            if (reason != null) {
                return new Result(null, reason, jtype);
            }
            if (((Number) res.get("count")).longValue() > 1) {
                return new Result(null, "제련 결과 개수(>1)는 Bedrock recipe_furnace 가 지원하지 않음", jtype);
            }
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("description", description(rid));
            body.put("tags", new ArrayList<>(List.of(cookingTag)));
            body.put("input", ingredientToItem(ing));
            body.put("output", res.get("item"));
            Map<String, Object> recipe = new LinkedHashMap<>();
            recipe.put("format_version", "1.12");
            recipe.put("minecraft:recipe_furnace", body);
            return new Result(recipe, null, jtype);
        }

        if ("stonecutting".equals(baseType)) {
            Object ing = data.get("ingredient");
            Object countObj = data.containsKey("count") ? data.get("count") : Long.valueOf(1);
            Long hint = toLong(countObj, 1L);
            Map<String, Object> res = resultToObj(data.get("result"), hint);
            if (res == null) {
                return new Result(null, "result 형식 오류", jtype);
            }
            String reason = ingredientSkipReason(ing);
            if (reason != null) {
                return new Result(null, reason, jtype);
            }
            // Bedrock stonecutter 레시피는 recipe_shapeless + tags ["stonecutter"] 입니다.
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("description", description(rid));
            body.put("tags", new ArrayList<>(List.of("stonecutter")));
            List<Object> ings = new ArrayList<>();
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("item", ingredientToItem(ing));
            ings.add(item);
            body.put("ingredients", ings);
            body.put("result", res);
            Map<String, Object> recipe = new LinkedHashMap<>();
            recipe.put("format_version", "1.12");
            recipe.put("minecraft:recipe_shapeless", body);
            return new Result(recipe, null, jtype);
        }

        if (baseType.startsWith("crafting_special")) {
            return new Result(null, "특수 제작(crafting_special)은 데이터 기반 변환 불가", jtype);
        }
        if (jtype.startsWith("minecraft:")) {
            return new Result(null, "지원 범위 밖 표준 타입(" + jtype + ") - 수동 변환 필요", jtype);
        }
        return new Result(null, "커스텀 serializer(비표준 레시피: " + (jtype.isEmpty() ? "type 없음" : jtype) + ")", jtype);
    }

    private static Map<String, Object> description(String rid) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("identifier", rid);
        return d;
    }

    private static Map<String, Object> resultToObj(Object result, Long countHint) {
        String item;
        long count;
        if (result instanceof String) {
            item = (String) result;
            count = countHint != null ? countHint : 1L;
        } else {
            Map<String, Object> rm = Json.asObject(result);
            if (rm == null) {
                return null;
            }
            if (rm.get("item") instanceof String) {
                item = (String) rm.get("item");
            } else if (rm.get("id") instanceof String) {
                item = (String) rm.get("id");
            } else {
                return null;
            }
            count = toLong(rm.containsKey("count") ? rm.get("count") : (countHint != null ? countHint : 1L), 1L);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("item", item);
        out.put("count", Math.max(1L, count));
        return out;
    }

    private static long toLong(Object o, long dflt) {
        if (o instanceof Number) {
            return ((Number) o).longValue();
        }
        if (o instanceof String) {
            try {
                return Long.parseLong(((String) o).trim());
            } catch (NumberFormatException ex) {
                return dflt;
            }
        }
        return dflt;
    }

    private static String ingredientToItem(Object ing) {
        if (ing instanceof String) {
            return (String) ing;
        }
        Map<String, Object> m = Json.asObject(ing);
        if (m != null && m.get("item") instanceof String) {
            return (String) m.get("item");
        }
        return null;
    }

    private static String ingredientSkipReason(Object ing) {
        if (ing instanceof List) {
            return "재료 복수 선택지(배열)는 초안 미지원";
        }
        Map<String, Object> m = Json.asObject(ing);
        if (m != null && m.containsKey("tag") && !m.containsKey("item")) {
            return "태그 재료(#tag)는 초안 미지원";
        }
        if (ingredientToItem(ing) == null) {
            return "재료 형식이 단일 아이템이 아님";
        }
        return null;
    }
}
