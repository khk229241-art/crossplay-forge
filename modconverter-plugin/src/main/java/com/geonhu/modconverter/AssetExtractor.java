package com.geonhu.modconverter;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * 자산(텍스처/언어/사운드/모델/블록상태/레시피) 스캔 및 초안 추출.
 * rpRoot/bpRoot/geyserDir 가 null 이면 파일을 쓰지 않고 통계만 계산합니다(analyze 전용 모드).
 */
public final class AssetExtractor {
    private AssetExtractor() {
    }

    private static final Pattern TEXTURE_RE = Pattern.compile("^assets/([^/]+)/textures/(.+)$");
    private static final Pattern LANG_RE = Pattern.compile("^assets/([^/]+)/lang/([^/]+)\\.json$");
    private static final Pattern SOUND_RE = Pattern.compile("^assets/([^/]+)/sounds/(.+)$");
    private static final Pattern SOUNDS_JSON_RE = Pattern.compile("^assets/([^/]+)/sounds\\.json$");
    private static final Pattern BLOCKSTATE_RE = Pattern.compile("^assets/([^/]+)/blockstates/([^/]+)\\.json$");
    private static final Pattern MODEL_ITEM_RE = Pattern.compile("^assets/([^/]+)/models/item/([^/]+)\\.json$");
    private static final Pattern MODEL_BLOCK_RE = Pattern.compile("^assets/([^/]+)/models/block/([^/]+)\\.json$");
    private static final Pattern ITEM_DEF_RE = Pattern.compile("^assets/([^/]+)/items/([^/]+)\\.json$");
    private static final Pattern RECIPE_RE = Pattern.compile("^data/([^/]+)/(recipes|recipe)/([^/]+)\\.json$");
    private static final Pattern LANG_KEY_BAD_RE = Pattern.compile("[=\\r\\n\\x00-\\x1f]");

    private static final List<String> TEXTURE_EXTS = List.of(".png", ".jpg", ".jpeg", ".tga");
    private static final List<String> SOUND_EXTS = List.of(".ogg", ".wav", ".fsb", ".mp3");

    public static final class ExtractBudget {
        public final long limit;
        public long used = 0;

        public ExtractBudget(long limit) {
            this.limit = limit;
        }

        public void take(long size) {
            if (used + size > limit) {
                throw new ModArchiveException("자산 추출 총량 상한(" + (limit / (1024 * 1024)) + "MB) 초과");
            }
            used += size;
        }
    }

    private static String extOf(String rel) {
        int slash = rel.lastIndexOf('/');
        int dot = rel.lastIndexOf('.');
        if (dot <= slash) {
            return "";
        }
        return rel.substring(dot).toLowerCase(Locale.ROOT);
    }

    private static String noExt(String rel) {
        int slash = rel.lastIndexOf('/');
        int dot = rel.lastIndexOf('.');
        if (dot <= slash) {
            return rel;
        }
        return rel.substring(0, dot);
    }

    private static String baseName(String path) {
        int slash = path.lastIndexOf('/');
        return slash >= 0 ? path.substring(slash + 1) : path;
    }

    private static boolean copyEntry(ZipFile zf, ZipEntry e, Path dst) throws IOException {
        Path parent = dst.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        try (InputStream in = zf.getInputStream(e);
             OutputStream out = Files.newOutputStream(dst, StandardOpenOption.CREATE,
                     StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE)) {
            byte[] buf = new byte[256 * 1024];
            ZipUtil.copyStream(in, out, buf);
        }
        return true;
    }

    private static void writeString(Path path, String content) throws IOException {
        Path parent = path.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        Files.writeString(path, content, StandardCharsets.UTF_8,
                StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE);
    }

    // ------------------------------------------------------------------ textures

    public static void extractTextures(ZipFile zf, Map<String, ZipEntry> infos, Path rpRoot,
                                       ModStats stats, ExtractBudget budget, String packName, SecurityLimits lim) {
        Map<String, Object> itemData = new LinkedHashMap<>();
        Map<String, Object> terrainData = new LinkedHashMap<>();
        TreeSet<String> namespaces = new TreeSet<>();
        Map<String, String> usedLower = new LinkedHashMap<>();
        Path texturesRoot = rpRoot == null ? null : rpRoot.resolve("textures");

        for (Map.Entry<String, ZipEntry> en : infos.entrySet()) {
            String name = en.getKey();
            ZipEntry info = en.getValue();
            Matcher m = TEXTURE_RE.matcher(name);
            if (!m.matches()) {
                continue;
            }
            String nsRaw = m.group(1);
            String relRaw = m.group(2);
            String ext = extOf(relRaw);
            if (!TEXTURE_EXTS.contains(ext)) {
                continue;
            }
            ZipUtil.HeaderCheck hc = ZipUtil.checkAssetHeader(zf, info, ext);
            if (!hc.ok) {
                ZipUtil.addWarning(stats.textureErrors, lim, name + ": " + hc.reason);
                continue;
            }
            String ns = PathSafety.sanitizeAssetSegment(nsRaw);
            String rel = PathSafety.normalizeAssetRelpath(relRaw);
            if (rel.isEmpty()) {
                ZipUtil.addWarning(stats.textureErrors, lim, name + ": 정규화 후 빈 경로");
                continue;
            }
            String dstRel = "minecraft".equals(ns) ? rel : ns + "/" + rel;
            String lowKey = dstRel.toLowerCase(Locale.ROOT);
            if (usedLower.containsKey(lowKey) && !usedLower.get(lowKey).equals(name)) {
                ZipUtil.addWarning(stats.textureCollisions, lim,
                        name + " → " + dstRel + " (먼저 " + usedLower.get(lowKey) + " 가 사용)");
                String stem = noExt(dstRel);
                String e2 = dstRel.substring(stem.length());
                int n = 2;
                while (usedLower.containsKey((stem + "_" + n + e2).toLowerCase(Locale.ROOT))) {
                    n++;
                }
                dstRel = stem + "_" + n + e2;
            }
            usedLower.put(dstRel.toLowerCase(Locale.ROOT), name);
            long size = Math.max(0, info.getSize());
            budget.take(size);
            if (rpRoot != null) {
                Path dst = PathSafety.safeJoin(texturesRoot, dstRel);
                try {
                    copyEntry(zf, info, dst);
                } catch (IOException | RuntimeException ex) {
                    ZipUtil.addWarning(stats.textureErrors, lim, name + ": 쓰기 실패(" + ex.getClass().getSimpleName() + ")");
                    continue;
                }
            }
            stats.textures++;
            namespaces.add(ns);
            String relFinal = (!"minecraft".equals(ns) && dstRel.startsWith(ns + "/"))
                    ? dstRel.substring(ns.length() + 1) : dstRel;
            String stem = noExt(relFinal);
            String keyStem = baseName(stem);
            int slash = stem.indexOf('/');
            String firstDir = slash >= 0 ? stem.substring(0, slash) : "";
            String texKey = "minecraft".equals(ns) ? keyStem : ns + ":" + keyStem;
            String texPath = "textures/" + noExt(dstRel);
            if ("item".equals(firstDir) || "items".equals(firstDir)) {
                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("textures", new ArrayList<>(List.of(texPath)));
                itemData.put(texKey, entry);
            } else if ("block".equals(firstDir) || "blocks".equals(firstDir)) {
                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("textures", new ArrayList<>(List.of(texPath)));
                terrainData.put(texKey, entry);
            }
        }

        if (rpRoot != null) {
            try {
                if (!itemData.isEmpty()) {
                    Map<String, Object> doc = new LinkedHashMap<>();
                    doc.put("resource_pack_name", packName);
                    doc.put("texture_name", "atlas.items");
                    doc.put("texture_data", itemData);
                    writeString(rpRoot.resolve("textures").resolve("item_texture.json"), Json.stringify(doc));
                }
                if (!terrainData.isEmpty()) {
                    Map<String, Object> doc = new LinkedHashMap<>();
                    doc.put("resource_pack_name", packName);
                    doc.put("texture_name", "atlas.terrain");
                    doc.put("padding", 8);
                    doc.put("num_mip_levels", 4);
                    doc.put("texture_data", terrainData);
                    writeString(rpRoot.resolve("textures").resolve("terrain_texture.json"), Json.stringify(doc));
                }
            } catch (IOException ex) {
                ZipUtil.addWarning(stats.textureErrors, lim, "아틀라스 JSON 저장 실패: " + ex.getClass().getSimpleName());
            }
        }
        stats.itemTextures = itemData.size();
        stats.terrainTextures = terrainData.size();
        stats.textureNamespaces.clear();
        stats.textureNamespaces.addAll(namespaces);
        stats.itemTextureKeys.clear();
        stats.itemTextureKeys.addAll(sortedLimit(itemData.keySet(), 80));
        stats.terrainTextureKeys.clear();
        stats.terrainTextureKeys.addAll(sortedLimit(terrainData.keySet(), 80));
    }

    // ------------------------------------------------------------------ lang

    public static void extractLang(ZipFile zf, Map<String, ZipEntry> infos, Path rpRoot,
                                   ModStats stats, SecurityLimits lim) {
        Map<String, Map<String, String>> merged = new TreeMap<>();
        int scanned = 0;
        for (Map.Entry<String, ZipEntry> en : infos.entrySet()) {
            String name = en.getKey();
            ZipEntry info = en.getValue();
            Matcher m = LANG_RE.matcher(name);
            if (!m.matches()) {
                continue;
            }
            String ns = m.group(1);
            String stem = m.group(2);
            scanned++;
            byte[] raw = ZipUtil.readBytes(zf, info, lim);
            if (raw == null) {
                ZipUtil.addWarning(stats.langErrors, lim, ns + "/" + stem + ".json: 크기 초과");
                continue;
            }
            ZipUtil.Decoded dec = ZipUtil.decodeUtf8(raw);
            if (dec.invalidUtf8) {
                ZipUtil.addWarning(stats.nonUtf8Files, lim, name + ": UTF-8이 아닌 바이트를 대체 문자로 읽음");
            }
            ZipUtil.JsonResult jr = ZipUtil.parseJsonBytes(raw, lim);
            if (jr.error != null) {
                ZipUtil.addWarning(stats.langErrors, lim, ns + "/" + stem + ".json: " + jr.error);
                continue;
            }
            Map<String, Object> data = Json.asObject(jr.data);
            if (data == null) {
                ZipUtil.addWarning(stats.langErrors, lim, ns + "/" + stem + ".json: JSON 최상위가 객체가 아님");
                continue;
            }
            String locale = PathSafety.localeName(stem);
            Map<String, String> bucket = merged.computeIfAbsent(locale, k -> new LinkedHashMap<>());
            for (Map.Entry<String, Object> e : data.entrySet()) {
                String k = e.getKey();
                Object v = e.getValue();
                if (k == null || !(v instanceof String)) {
                    continue;
                }
                if (k.trim().isEmpty() || LANG_KEY_BAD_RE.matcher(k).find()) {
                    stats.langSkippedKeys++;
                    continue;
                }
                if (!bucket.containsKey(k)) {
                    if (bucket.size() >= lim.maxLangEntriesPerLocale) {
                        stats.langSkippedKeys++;
                        continue;
                    }
                    bucket.put(k, ((String) v).replace("\r\n", "\\n").replace("\n", "\\n"));
                }
            }
        }
        if (rpRoot != null && !merged.isEmpty()) {
            Path textsDir = rpRoot.resolve("texts");
            try {
                Files.createDirectories(textsDir);
                for (Map.Entry<String, Map<String, String>> e : merged.entrySet()) {
                    String locale = e.getKey();
                    Map<String, String> entries = e.getValue();
                    String fname = PathSafety.sanitizeFsName(locale) + ".lang";
                    StringBuilder sb = new StringBuilder();
                    for (String k : new TreeSet<>(entries.keySet())) {
                        sb.append(k).append('=').append(entries.get(k)).append('\n');
                    }
                    writeString(textsDir.resolve(fname), sb.toString());
                }
            } catch (IOException ex) {
                ZipUtil.addWarning(stats.langErrors, lim, "texts 저장 실패: " + ex.getClass().getSimpleName());
            }
        }
        stats.langFiles.clear();
        stats.langFiles.addAll(merged.keySet());
        int total = 0;
        for (Map<String, String> b : merged.values()) {
            total += b.size();
        }
        stats.langEntries = total;
        stats.langScanned = scanned;
    }

    // ------------------------------------------------------------------ sounds

    public static void extractSounds(ZipFile zf, Map<String, ZipEntry> infos, Path rpRoot,
                                     ModStats stats, ExtractBudget budget, SecurityLimits lim) {
        Map<String, Boolean> soundIndex = new LinkedHashMap<>();
        Map<String, String> usedLower = new LinkedHashMap<>();
        Path soundsRoot = rpRoot == null ? null : rpRoot.resolve("sounds");
        for (Map.Entry<String, ZipEntry> en : infos.entrySet()) {
            String name = en.getKey();
            ZipEntry info = en.getValue();
            Matcher m = SOUND_RE.matcher(name);
            if (!m.matches()) {
                continue;
            }
            String nsRaw = m.group(1);
            String relRaw = m.group(2);
            String ext = extOf(relRaw);
            if (!SOUND_EXTS.contains(ext)) {
                continue;
            }
            ZipUtil.HeaderCheck hc = ZipUtil.checkAssetHeader(zf, info, ext);
            if (!hc.ok) {
                ZipUtil.addWarning(stats.soundErrors, lim, name + ": " + hc.reason);
                continue;
            }
            String ns = PathSafety.sanitizeAssetSegment(nsRaw);
            String rel = PathSafety.normalizeAssetRelpath(relRaw);
            if (rel.isEmpty()) {
                ZipUtil.addWarning(stats.soundErrors, lim, name + ": 정규화 후 빈 경로");
                continue;
            }
            String dstRel = "minecraft".equals(ns) ? rel : ns + "/" + rel;
            String lowKey = dstRel.toLowerCase(Locale.ROOT);
            if (usedLower.containsKey(lowKey) && !usedLower.get(lowKey).equals(name)) {
                ZipUtil.addWarning(stats.soundErrors, lim,
                        name + " → " + dstRel + " 경로 충돌(먼저 " + usedLower.get(lowKey) + " 가 사용)");
                String stem = noExt(dstRel);
                String e2 = dstRel.substring(stem.length());
                int n = 2;
                while (usedLower.containsKey((stem + "_" + n + e2).toLowerCase(Locale.ROOT))) {
                    n++;
                }
                dstRel = stem + "_" + n + e2;
            }
            usedLower.put(dstRel.toLowerCase(Locale.ROOT), name);
            budget.take(Math.max(0, info.getSize()));
            if (rpRoot != null) {
                Path dst = PathSafety.safeJoin(soundsRoot, dstRel);
                try {
                    copyEntry(zf, info, dst);
                } catch (IOException | RuntimeException ex) {
                    ZipUtil.addWarning(stats.soundErrors, lim, name + ": 쓰기 실패(" + ex.getClass().getSimpleName() + ")");
                    continue;
                }
            }
            stats.soundFiles++;
            soundIndex.put("sounds/" + noExt(dstRel), Boolean.TRUE);
        }

        Map<String, Object> definitions = new LinkedHashMap<>();
        List<String> unresolved = new ArrayList<>();
        for (Map.Entry<String, ZipEntry> en : infos.entrySet()) {
            String name = en.getKey();
            ZipEntry info = en.getValue();
            Matcher m = SOUNDS_JSON_RE.matcher(name);
            if (!m.matches()) {
                continue;
            }
            String ns = m.group(1);
            byte[] raw = ZipUtil.readBytes(zf, info, lim);
            if (raw == null) {
                ZipUtil.addWarning(stats.soundErrors, lim, ns + "/sounds.json: 크기 초과");
                continue;
            }
            ZipUtil.Decoded dec = ZipUtil.decodeUtf8(raw);
            if (dec.invalidUtf8) {
                ZipUtil.addWarning(stats.nonUtf8Files, lim, name + ": UTF-8이 아닌 바이트를 대체 문자로 읽음");
            }
            ZipUtil.JsonResult jr = ZipUtil.parseJsonBytes(raw, lim);
            if (jr.error != null) {
                ZipUtil.addWarning(stats.soundErrors, lim, ns + "/sounds.json: " + jr.error);
                continue;
            }
            Map<String, Object> data = Json.asObject(jr.data);
            if (data == null) {
                continue;
            }
            for (Map.Entry<String, Object> ev : data.entrySet()) {
                Map<String, Object> evInfo = Json.asObject(ev.getValue());
                if (evInfo == null) {
                    continue;
                }
                String evKey = PathSafety.sanitizeSoundEvent(ev.getKey());
                if (evKey.isEmpty()) {
                    ZipUtil.addWarning(stats.soundErrors, lim, ns + "/sounds.json: 빈 이벤트 이름 건너뜀");
                    continue;
                }
                String cat = Json.str(evInfo, "category");
                if (cat.isEmpty()) {
                    cat = "neutral";
                }
                List<Object> entries = Json.asList(evInfo.get("sounds"));
                if (entries == null) {
                    continue;
                }
                List<Object> sounds = new ArrayList<>();
                for (Object entry : entries) {
                    String sName = null;
                    if (entry instanceof String) {
                        sName = (String) entry;
                    } else {
                        Map<String, Object> em = Json.asObject(entry);
                        if (em != null && em.get("name") instanceof String) {
                            sName = (String) em.get("name");
                        }
                    }
                    if (sName == null || sName.isEmpty()) {
                        continue;
                    }
                    String sNs;
                    String sPath;
                    int colon = sName.indexOf(':');
                    if (colon >= 0) {
                        sNs = sName.substring(0, colon);
                        sPath = sName.substring(colon + 1);
                    } else {
                        sNs = "minecraft";
                        sPath = sName;
                    }
                    String sNsN = PathSafety.sanitizeAssetSegment(sNs);
                    String sPathN = PathSafety.normalizeAssetRelpath(sPath);
                    String rel = "minecraft".equals(sNsN) ? sPathN : sNsN + "/" + sPathN;
                    String key = "sounds/" + rel;
                    if (soundIndex.containsKey(key)) {
                        boolean dup = false;
                        for (Object s : sounds) {
                            Map<String, Object> sm = Json.asObject(s);
                            if (sm != null && key.equals(sm.get("name"))) {
                                dup = true;
                                break;
                            }
                        }
                        if (!dup) {
                            Map<String, Object> sdef = new LinkedHashMap<>();
                            sdef.put("name", key);
                            sounds.add(sdef);
                        }
                    } else if (unresolved.size() < 30) {
                        unresolved.add(evKey + " -> " + key);
                    }
                }
                if (!sounds.isEmpty()) {
                    Map<String, Object> def = new LinkedHashMap<>();
                    def.put("category", cat);
                    def.put("sounds", sounds);
                    definitions.put(evKey, def);
                }
            }
        }
        if (rpRoot != null && !definitions.isEmpty()) {
            try {
                Map<String, Object> doc = new LinkedHashMap<>();
                doc.put("format_version", "1.14.0");
                Map<String, Object> sortedDefs = new LinkedHashMap<>();
                for (String k : new TreeSet<>(definitions.keySet())) {
                    sortedDefs.put(k, definitions.get(k));
                }
                doc.put("sound_definitions", sortedDefs);
                writeString(rpRoot.resolve("sounds").resolve("sound_definitions.json"), Json.stringify(doc));
            } catch (IOException ex) {
                ZipUtil.addWarning(stats.soundErrors, lim, "sound_definitions.json 저장 실패: " + ex.getClass().getSimpleName());
            }
        }
        stats.soundEvents = definitions.size();
        stats.soundUnresolved.clear();
        stats.soundUnresolved.addAll(unresolved);
        stats.soundEventNames.clear();
        stats.soundEventNames.addAll(sortedLimit(definitions.keySet(), 40));
    }

    // ------------------------------------------------------------------ blockstates

    public static void extractBlockstates(ZipFile zf, Map<String, ZipEntry> infos, ModStats stats, SecurityLimits lim) {
        List<ModStats.BlockstateEntry> items = new ArrayList<>();
        int checked = 0;
        for (String name : new TreeSet<>(infos.keySet())) {
            Matcher m = BLOCKSTATE_RE.matcher(name);
            if (!m.matches()) {
                continue;
            }
            if (checked >= lim.maxModelFiles) {
                ZipUtil.addWarning(stats.blockstateErrors, lim,
                        "블록상태 파일 검사 상한(" + lim.maxModelFiles + "개) 초과 - 나머지는 생략");
                break;
            }
            checked++;
            String ns = m.group(1);
            String stem = m.group(2);
            ZipUtil.JsonResult jr = ZipUtil.readJsonEx(zf, infos, name, lim);
            if (jr.error != null) {
                ZipUtil.addWarning(stats.blockstateErrors, lim, name + ": " + jr.error);
                continue;
            }
            Map<String, Object> data = Json.asObject(jr.data);
            if (data == null) {
                continue;
            }
            Map<String, Object> variants = Json.asObject(data.get("variants"));
            List<Object> multipart = Json.asList(data.get("multipart"));
            items.add(new ModStats.BlockstateEntry(
                    ns.toLowerCase(Locale.ROOT) + ":" + stem.toLowerCase(Locale.ROOT),
                    variants == null ? 0 : variants.size(),
                    multipart == null ? 0 : multipart.size()));
        }
        stats.blockstates = items.size();
        stats.blockstateList.clear();
        for (ModStats.BlockstateEntry e : items) {
            if (stats.blockstateList.size() >= lim.maxAssetList) {
                break;
            }
            stats.blockstateList.add(e);
        }
    }

    // ------------------------------------------------------------------ models & Geyser mappings

    private static final class CmdRef {
        final long value;
        final String source;

        CmdRef(long value, String source) {
            this.value = value;
            this.source = source;
        }
    }

    private static final class ItemEntry {
        final List<String> sources = new ArrayList<>();
        final List<CmdRef> cmd = new ArrayList<>();
    }

    public static Path extractModels(ZipFile zf, Map<String, ZipEntry> infos, Path geyserDir,
                                     ModStats stats, SecurityLimits lim) {
        TreeMap<String, ItemEntry> itemEntries = new TreeMap<>();
        List<String> blockModelList = new ArrayList<>();
        List<String> skippedVanilla = new ArrayList<>();
        int itemFileCount = 0;
        int checked = 0;
        for (String name : new TreeSet<>(infos.keySet())) {
            Matcher mItem = MODEL_ITEM_RE.matcher(name);
            Matcher mBlock = MODEL_BLOCK_RE.matcher(name);
            Matcher mIdef = ITEM_DEF_RE.matcher(name);
            boolean isItem = mItem.matches();
            boolean isBlock = false;
            boolean isIdef = false;
            if (!isItem) {
                isBlock = mBlock.matches();
                if (!isBlock) {
                    isIdef = mIdef.matches();
                }
            }
            if (!isItem && !isBlock && !isIdef) {
                continue;
            }
            if (checked >= lim.maxModelFiles) {
                ZipUtil.addWarning(stats.modelErrors, lim,
                        "모델 파일 검사 상한(" + lim.maxModelFiles + "개) 초과 - 나머지는 생략");
                break;
            }
            checked++;
            Matcher m = isItem ? mItem : (isBlock ? mBlock : mIdef);
            String ns = m.group(1);
            String stem = m.group(2);
            String javaId = PathSafety.normalizeJavaItemId(ns, stem);
            ZipUtil.JsonResult jr = ZipUtil.readJsonEx(zf, infos, name, lim);
            if (jr.error != null) {
                ZipUtil.addWarning(stats.modelErrors, lim, name + ": " + jr.error);
            }
            if (isBlock) {
                blockModelList.add(javaId);
                continue;
            }
            itemFileCount++;
            ItemEntry ent = itemEntries.computeIfAbsent(javaId, k -> new ItemEntry());
            ent.sources.add(name);
            Map<String, Object> data = Json.asObject(jr.data);
            if (data != null) {
                for (Long v : collectCmdValues(data)) {
                    ent.cmd.add(new CmdRef(v, name));
                }
            }
        }
        stats.itemModels = itemFileCount;
        stats.itemIds = itemEntries.size();
        stats.blockModels = blockModelList.size();
        stats.modelList.clear();
        for (String k : itemEntries.keySet()) {
            if (stats.modelList.size() >= 60) {
                break;
            }
            stats.modelList.add(k);
        }
        stats.blockModelList.clear();
        for (String k : new TreeSet<>(blockModelList)) {
            if (stats.blockModelList.size() >= 60) {
                break;
            }
            stats.blockModelList.add(k);
        }

        Map<String, Object> itemsMap = new LinkedHashMap<>();
        Map<String, String> usedBedrock = new LinkedHashMap<>();
        Map<String, List<Long>> cmdReport = new LinkedHashMap<>();
        for (String javaId : itemEntries.keySet()) {
            ItemEntry ent = itemEntries.get(javaId);
            if (ent.sources.size() > 1) {
                List<String> shown = ent.sources.subList(0, Math.min(4, ent.sources.size()));
                ZipUtil.addWarning(stats.mappingCollisions, lim,
                        "같은 아이템 모델 중복 정의 통합: " + javaId + " ← " + String.join(", ", shown));
            }
            String ns = javaId.contains(":") ? javaId.substring(0, javaId.indexOf(':')) : javaId;
            if ("minecraft".equals(ns)) {
                skippedVanilla.add(javaId);
                continue;
            }
            String ident = PathSafety.normalizeBedrockId(javaId);
            if (ident.isEmpty()) {
                ZipUtil.addWarning(stats.modelErrors, lim, "Bedrock 식별자로 정규화할 수 없어 매핑에서 제외: " + javaId);
                continue;
            }
            String base = ident;
            int n = 2;
            while (usedBedrock.containsKey(ident) && !usedBedrock.get(ident).equals(javaId)) {
                ident = base + "_" + n;
                n++;
            }
            if (!ident.equals(base)) {
                ZipUtil.addWarning(stats.mappingCollisions, lim,
                        "이름 충돌 자동 해결: " + javaId + " → " + ident + " (원래 " + base + " 는 "
                                + usedBedrock.get(base) + " 가 사용)");
            }
            usedBedrock.put(ident, javaId);

            TreeMap<Long, List<String>> perValue = new TreeMap<>();
            for (CmdRef ref : ent.cmd) {
                perValue.computeIfAbsent(ref.value, k -> new ArrayList<>()).add(ref.source);
            }
            List<Long> cmdVals = new ArrayList<>(perValue.keySet());
            if (!cmdVals.isEmpty()) {
                cmdReport.put(ident, cmdVals.subList(0, Math.min(100, cmdVals.size())));
                for (Long v : cmdVals) {
                    List<String> srcs = perValue.get(v);
                    if (srcs.size() > 1) {
                        ZipUtil.addWarning(stats.mappingCmdDuplicates, lim,
                                ident + " custom_model_data=" + v + " 중복 정의("
                                        + String.join(", ", srcs.subList(0, Math.min(3, srcs.size())))
                                        + ") - 하나로 통합");
                    }
                }
            }
            Map<String, Object> def = new LinkedHashMap<>();
            def.put("type", "definition");
            def.put("model", ident);
            def.put("bedrock_identifier", ident);
            List<Object> defs = new ArrayList<>();
            defs.add(def);
            itemsMap.put(javaId, defs);
        }

        stats.mappingCustomModelData.clear();
        stats.mappingCustomModelData.putAll(cmdReport);
        stats.mappingEntries = itemsMap.size();
        stats.mappingSkippedVanilla.clear();
        stats.mappingSkippedVanilla.addAll(skippedVanilla);

        Path mappingPath = null;
        if (geyserDir != null) {
            try {
                if (!itemsMap.isEmpty()) {
                    Map<String, Object> mapping = new LinkedHashMap<>();
                    mapping.put("format_version", 2);
                    mapping.put("items", itemsMap);
                    mappingPath = geyserDir.resolve("geyser_custom_mappings_draft.json");
                    writeString(mappingPath, Json.stringify(mapping));
                }
                writeString(geyserDir.resolve("geyser_custom_mappings_README.txt"),
                        mappingReadme(stats, blockModelList, skippedVanilla, cmdReport, lim));
            } catch (IOException ex) {
                ZipUtil.addWarning(stats.modelErrors, lim, "Geyser 매핑 초안 저장 실패: " + ex.getClass().getSimpleName());
            }
        }
        return mappingPath;
    }

    private static List<Long> collectCmdValues(Map<String, Object> data) {
        List<Long> out = new ArrayList<>();
        List<Object> overrides = Json.asList(data.get("overrides"));
        if (overrides != null) {
            for (Object o : overrides) {
                Map<String, Object> om = Json.asObject(o);
                if (om == null) {
                    continue;
                }
                Map<String, Object> pred = Json.asObject(om.get("predicate"));
                if (pred != null && pred.containsKey("custom_model_data")) {
                    Object v = pred.get("custom_model_data");
                    if (Json.isNumber(v)) {
                        out.add(((Number) v).longValue());
                    }
                }
                if (out.size() >= 500) {
                    return out;
                }
            }
        }
        Map<String, Object> model = Json.asObject(data.get("model"));
        if (model != null) {
            String prop = Json.str(model, "property");
            if (prop.contains("custom_model_data")) {
                List<Object> cases = Json.asList(model.get("cases"));
                if (cases != null) {
                    for (Object c : cases) {
                        Map<String, Object> cm = Json.asObject(c);
                        if (cm == null) {
                            continue;
                        }
                        Object when = cm.get("when");
                        if (Json.isNumber(when)) {
                            out.add(((Number) when).longValue());
                        } else if (when instanceof String) {
                            String w = ((String) when).trim();
                            String stripped = w.startsWith("-") ? w.substring(1) : w;
                            if (!stripped.isEmpty() && stripped.chars().allMatch(Character::isDigit)) {
                                try {
                                    out.add(Long.parseLong(w));
                                } catch (NumberFormatException ignored) {
                                }
                            }
                        }
                        if (out.size() >= 500) {
                            return out;
                        }
                    }
                }
            }
        }
        return out;
    }

    private static String mappingReadme(ModStats stats, List<String> blockModelList,
                                        List<String> skippedVanilla, Map<String, List<Long>> cmdReport,
                                        SecurityLimits lim) {
        StringBuilder sb = new StringBuilder();
        sb.append("Geyser 커스텀 매핑 초안 (자동 생성) - 반드시 검토 후 사용하세요\n");
        sb.append("============================================================\n\n");
        sb.append("[이 파일이 근거로 삼은 공식 문서]\n");
        sb.append("- Custom Items v2: https://geysermc.org/wiki/geyser/custom-items/\n");
        sb.append("  (root: format_version 2, items: {java item id: [definition...]})\n");
        sb.append("- Custom Content: https://geysermc.org/wiki/geyser/custom-content/\n");
        sb.append("- Resource Packs: https://geysermc.org/wiki/geyser/packs/\n\n");
        sb.append("[설치 위치와 조건]\n");
        sb.append("- 매핑 파일은 server/plugins/Geyser-Spigot/custom_mappings/ 폴더에 넣습니다. (이 플러그인은 자동 복사하지 않음)\n");
        sb.append("- Geyser config.yml 의 gameplay.enable-custom-content 가 true 여야 합니다.\n");
        sb.append("- Bedrock 리소스팩(rp 폴더 / *_rp.zip)도 Geyser packs 폴더에 함께 있어야 보입니다.\n\n");
        sb.append("[같은 폴더의 초안 파일]\n");
        sb.append("- geyser_custom_mappings_draft.json : items ").append(stats.mappingEntries)
                .append("개 (모델 파일명 기준 추정)\n");
        sb.append("- normalized_assets.json : 텍스처/모델/블록상태/사운드/언어 정규화 요약(상위 출력 폴더)\n\n");
        sb.append("[주의사항]\n");
        sb.append("1. 이 초안의 item 키와 model, bedrock_identifier 는 모드 jar 안의 모델 파일명(assets/<ns>/models/item/*.json,\n");
        sb.append("   assets/<ns>/items/*.json)에서 추정한 것입니다. 실제 Java 아이템 등록 ID·item_model 컴포넌트·custom_model_data 와\n");
        sb.append("   다를 수 있으므로 반드시 모드 소스/문서와 대조하세요.\n");
        sb.append("2. bedrock_identifier 는 minecraft 네임스페이스를 쓸 수 없고 소문자 [a-z0-9_.:-] 만 쓸 수 있어 자동 정규화했습니다.\n");
        sb.append("3. Bedrock 커스텀 아이템은 리소스팩에 items/<id>.json 정의와 텍스처가 필요합니다. 이 도구는 textures/item_texture.json,\n");
        sb.append("   terrain_texture.json 초안까지 만들지만 Bedrock items/*.json(display_name, 아이콘, 컴포넌트 등)은 만들지 않습니다.\n");
        sb.append("4. 초안 JSON에는 주석을 넣지 않기 위해 안내를 이 파일로 분리했습니다. Geyser 로그에 매핑 오류가 나면\n");
        sb.append("   해당 항목을 지우거나 수정해야 하며, 잘못된 매핑을 그대로 넣으면 Bedrock 접속/아이템 표시가 깨질 수 있습니다.\n");
        sb.append("5. minecraft 네임스페이스 모델(바닐라 오버라이드)은 매핑 초안에서 제외했습니다: ")
                .append(skippedVanilla.isEmpty() ? "없음" : String.join(", ", skippedVanilla.subList(0, Math.min(10, skippedVanilla.size()))))
                .append('\n');
        sb.append("6. custom_model_data 로 나뉘는 변형 모델은 하나의 정의로 합쳐 두었습니다. 변형별 매핑은 수동으로 나눠야 합니다.\n\n");
        sb.append("[이름 충돌 자동 해결 기록]\n");
        if (stats.mappingCollisions.isEmpty()) {
            sb.append("- 없음\n");
        } else {
            for (String c : stats.mappingCollisions.subList(0, Math.min(30, stats.mappingCollisions.size()))) {
                sb.append("- ").append(c).append('\n');
            }
        }
        sb.append("\n[custom_model_data 감지]\n");
        if (cmdReport.isEmpty()) {
            sb.append("- 없음\n");
        } else {
            int count = 0;
            for (String k : cmdReport.keySet()) {
                if (count++ >= 30) {
                    break;
                }
                List<Long> vals = cmdReport.get(k);
                List<String> v = new ArrayList<>();
                for (int i = 0; i < vals.size() && i < 20; i++) {
                    v.add(String.valueOf(vals.get(i)));
                }
                sb.append("- ").append(k).append(": ").append(String.join(", ", v)).append('\n');
            }
        }
        sb.append("\n[블록 모델]\n");
        sb.append("- 발견된 블록 모델: ").append(blockModelList.isEmpty() ? "없음"
                : String.join(", ", blockModelList.subList(0, Math.min(30, blockModelList.size())))).append('\n');
        sb.append("- 블록 상태(blockstates) 파싱: ").append(stats.blockstates)
                .append("개 (정규화 요약 normalized_assets.json 참고)\n");
        sb.append("  Geyser 커스텀 블록 매핑은 별도 스키마가 필요해 초안을 만들지 않았습니다.\n");
        return sb.toString();
    }

    // ------------------------------------------------------------------ recipes

    public static void extractRecipes(ZipFile zf, Map<String, ZipEntry> infos, Path bpRoot,
                                      ModStats stats, SecurityLimits lim) {
        List<ModStats.ConvertedRecipe> converted = new ArrayList<>();
        List<ModStats.SkippedRecipe> skipped = new ArrayList<>();
        Map<String, String> usedOut = new LinkedHashMap<>();
        for (String name : new TreeSet<>(infos.keySet())) {
            Matcher m = RECIPE_RE.matcher(name);
            if (!m.matches()) {
                continue;
            }
            String ns = m.group(1);
            String stem = m.group(3);
            ZipUtil.JsonResult jr = ZipUtil.readJsonEx(zf, infos, name, lim);
            if (jr.data == null || jr.error != null) {
                skipped.add(new ModStats.SkippedRecipe(name, "(알 수 없음)",
                        "JSON 파싱 실패" + (jr.error != null ? ": " + jr.error : "")));
                continue;
            }
            RecipeConverter.Result res = RecipeConverter.convert(ns, stem, jr.data);
            if (res.recipe == null) {
                skipped.add(new ModStats.SkippedRecipe(name, res.javaType.isEmpty() ? "(없음)" : res.javaType,
                        res.skipReason != null ? res.skipReason : "변환 불가"));
                continue;
            }
            String outName = PathSafety.sanitizeFsName(stem) + ".json";
            if (usedOut.containsKey(outName)) {
                String prev = usedOut.get(outName);
                String baseStem = PathSafety.sanitizeFsName(stem);
                int n = 2;
                while (usedOut.containsKey(baseStem + "_" + n + ".json")) {
                    n++;
                }
                outName = baseStem + "_" + n + ".json";
                ZipUtil.addWarning(stats.recipeWarnings, lim,
                        "레시피 출력 파일명 충돌: " + name + " → " + outName + " (먼저 " + prev + ")");
            }
            usedOut.put(outName, name);
            if (bpRoot != null) {
                Path recipesDir = bpRoot.resolve("recipes");
                try {
                    writeString(PathSafety.safeJoin(recipesDir, outName), Json.stringify(res.recipe));
                } catch (IOException | RuntimeException ex) {
                    skipped.add(new ModStats.SkippedRecipe(name, res.javaType,
                            "저장 실패(" + ex.getClass().getSimpleName() + ")"));
                    continue;
                }
            }
            String bedrockType = "";
            for (String k : res.recipe.keySet()) {
                if (k.startsWith("minecraft:")) {
                    bedrockType = k;
                    break;
                }
            }
            String identifier = "";
            Map<String, Object> body = Json.asObject(res.recipe.get(bedrockType));
            if (body != null) {
                Map<String, Object> desc = Json.asObject(body.get("description"));
                if (desc != null) {
                    identifier = Json.str(desc, "identifier");
                }
            }
            converted.add(new ModStats.ConvertedRecipe(name, "recipes/" + outName, res.javaType, bedrockType, identifier));
        }
        stats.recipesConverted.clear();
        stats.recipesConverted.addAll(converted);
        stats.recipesSkipped.clear();
        stats.recipesSkipped.addAll(skipped);
    }

    // ------------------------------------------------------------------ normalized assets

    public static Path writeNormalizedAssets(Path modFolder, ModStats stats, SecurityLimits lim) {
        if (modFolder == null) {
            return null;
        }
        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("notice", "Java 자산을 Bedrock 초안으로 정리한 목록입니다. 코드/동작은 변환되지 않았고 인게임 검증이 필요합니다.");

        Map<String, Object> tex = new LinkedHashMap<>();
        tex.put("copied", stats.textures);
        tex.put("item_atlas", stats.itemTextures);
        tex.put("terrain_atlas", stats.terrainTextures);
        tex.put("namespaces", stats.textureNamespaces);
        tex.put("errors", head(stats.textureErrors, lim.maxAssetList));
        tex.put("collisions", head(stats.textureCollisions, lim.maxAssetList));
        doc.put("textures", tex);

        Map<String, Object> models = new LinkedHashMap<>();
        models.put("item_ids", stats.itemIds);
        models.put("item", stats.modelList);
        models.put("block", stats.blockModelList);
        models.put("errors", head(stats.modelErrors, lim.maxAssetList));
        doc.put("models", models);

        List<Object> blockstates = new ArrayList<>();
        for (ModStats.BlockstateEntry e : stats.blockstateList) {
            Map<String, Object> b = new LinkedHashMap<>();
            b.put("id", e.id);
            b.put("variants", e.variants);
            b.put("multipart", e.multipart);
            blockstates.add(b);
        }
        doc.put("blockstates", blockstates);
        doc.put("blockstate_errors", head(stats.blockstateErrors, lim.maxAssetList));

        Map<String, Object> sounds = new LinkedHashMap<>();
        sounds.put("files", stats.soundFiles);
        sounds.put("events", stats.soundEvents);
        sounds.put("events_sample", stats.soundEventNames);
        sounds.put("unresolved", stats.soundUnresolved);
        sounds.put("errors", head(stats.soundErrors, lim.maxAssetList));
        doc.put("sounds", sounds);

        Map<String, Object> lang = new LinkedHashMap<>();
        lang.put("locales", stats.langFiles);
        lang.put("entries", stats.langEntries);
        lang.put("skipped_keys", stats.langSkippedKeys);
        lang.put("errors", head(stats.langErrors, lim.maxAssetList));
        doc.put("lang", lang);

        Map<String, Object> recipes = new LinkedHashMap<>();
        recipes.put("converted", stats.recipesConverted.size());
        recipes.put("skipped", stats.recipesSkipped.size());
        doc.put("recipes", recipes);

        Map<String, Object> mapping = new LinkedHashMap<>();
        mapping.put("entries", stats.mappingEntries);
        mapping.put("collisions", head(stats.mappingCollisions, lim.maxAssetList));
        mapping.put("custom_model_data", stats.mappingCustomModelData);
        doc.put("mapping", mapping);

        doc.put("warnings", head(stats.nonUtf8Files, lim.maxAssetList));

        try {
            Path path = modFolder.resolve("normalized_assets.json");
            writeString(path, Json.stringify(doc));
            return path;
        } catch (IOException ex) {
            ZipUtil.addWarning(stats.modelErrors, lim,
                    "normalized_assets.json 저장 실패: " + ex.getClass().getSimpleName());
            return null;
        }
    }

    private static List<String> head(List<String> list, int max) {
        if (list.size() <= max) {
            return new ArrayList<>(list);
        }
        return new ArrayList<>(list.subList(0, max));
    }

    private static List<String> sortedLimit(java.util.Collection<String> keys, int max) {
        List<String> out = new ArrayList<>();
        List<String> sorted = new ArrayList<>(keys);
        Collections.sort(sorted);
        for (String s : sorted) {
            if (out.size() >= max) {
                break;
            }
            out.add(s);
        }
        return out;
    }
}
