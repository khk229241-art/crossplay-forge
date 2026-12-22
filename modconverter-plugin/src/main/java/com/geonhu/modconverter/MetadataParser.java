package com.geonhu.modconverter;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** fabric.mod.json / quilt.mod.json / mods.toml / neoforge.mods.toml / MANIFEST.MF 메타데이터 파싱. */
public final class MetadataParser {
    private MetadataParser() {
    }

    public static final class ModMetadata {
        public String modId = "";
        public String name = "";
        public String version = "";
        public String description = "";
        public String modIdSource = "메타데이터";
        public final List<String> loaders = new ArrayList<>();
        public final List<String> metaFiles = new ArrayList<>();
        public final List<String> dependencies = new ArrayList<>();
        public final List<String> parseWarnings = new ArrayList<>();
        public int entrypointCount = 0;
        public Object fabricMixins;
        public Object quiltMixins;
    }

    public static final class MixinInfo {
        public String file = "";
        public String pkg = "";
        public final List<String> mixins = new ArrayList<>();
        public final List<String> client = new ArrayList<>();
        public final List<String> server = new ArrayList<>();
        public boolean parseOk = false;
    }

    public static ModMetadata detect(ZipFile zf, Map<String, ZipEntry> infos, String jarStem, SecurityLimits lim) {
        ModMetadata meta = new ModMetadata();

        // ---- Fabric ----
        ZipUtil.JsonResult fr = ZipUtil.readJsonEx(zf, infos, "fabric.mod.json", lim);
        if (fr.error != null) {
            ZipUtil.addWarning(meta.parseWarnings, lim, "fabric.mod.json 파싱 실패: " + fr.error);
        }
        Map<String, Object> fabric = Json.asObject(fr.data);
        if (fabric != null) {
            meta.loaders.add("Fabric");
            meta.metaFiles.add("fabric.mod.json");
            meta.modId = Json.str(fabric, "id");
            String nm = Json.str(fabric, "name");
            meta.name = nm.isEmpty() ? meta.modId : nm;
            meta.version = Json.str(fabric, "version");
            Object desc = fabric.get("description");
            if (desc instanceof String) {
                meta.description = (String) desc;
            }
            Map<String, Object> eps = Json.asObject(fabric.get("entrypoints"));
            if (eps != null) {
                for (Object v : eps.values()) {
                    List<Object> l = Json.asList(v);
                    if (l != null) {
                        meta.entrypointCount += l.size();
                    }
                }
            }
            Map<String, Object> deps = Json.asObject(fabric.get("depends"));
            if (deps != null) {
                for (String k : deps.keySet()) {
                    meta.dependencies.add(k);
                }
            }
            meta.fabricMixins = fabric.get("mixins");
        }

        // ---- Quilt ----
        ZipUtil.JsonResult qr = ZipUtil.readJsonEx(zf, infos, "quilt.mod.json", lim);
        if (qr.error != null) {
            ZipUtil.addWarning(meta.parseWarnings, lim, "quilt.mod.json 파싱 실패: " + qr.error);
        }
        Map<String, Object> quilt = Json.asObject(qr.data);
        if (quilt != null) {
            Map<String, Object> ql = Json.asObject(quilt.get("quilt_loader"));
            if (ql == null) {
                ql = new LinkedHashMap<>();
            }
            if (!ql.isEmpty() || quilt.containsKey("quilt_loader") || quilt.containsKey("schema_version")) {
                meta.loaders.add("Quilt");
                meta.metaFiles.add("quilt.mod.json");
                if (meta.modId.isEmpty()) {
                    meta.modId = Json.str(ql, "id");
                }
                if (meta.version.isEmpty()) {
                    meta.version = Json.str(ql, "version");
                }
                Map<String, Object> qmd = Json.asObject(ql.get("metadata"));
                if (qmd != null) {
                    if (meta.name.isEmpty() && !Json.str(qmd, "name").isEmpty()) {
                        meta.name = Json.str(qmd, "name");
                    }
                    Object qd = qmd.get("description");
                    if (meta.description.isEmpty() && qd instanceof String) {
                        meta.description = (String) qd;
                    }
                }
                Map<String, Object> qeps = Json.asObject(ql.get("entrypoints"));
                if (qeps != null) {
                    for (Object v : qeps.values()) {
                        List<Object> l = Json.asList(v);
                        if (l != null) {
                            meta.entrypointCount += l.size();
                        }
                    }
                }
                List<Object> qdeps = Json.asList(ql.get("depends"));
                if (qdeps != null) {
                    List<String> depIds = new ArrayList<>();
                    for (Object d : qdeps) {
                        if (d instanceof String) {
                            depIds.add((String) d);
                        } else {
                            Map<String, Object> dm = Json.asObject(d);
                            if (dm != null && !Json.str(dm, "id").isEmpty()) {
                                depIds.add(Json.str(dm, "id"));
                            }
                        }
                    }
                    if (!depIds.isEmpty()) {
                        meta.dependencies.clear();
                        meta.dependencies.addAll(depIds);
                    }
                }
                Object qmix = ql.containsKey("mixin") ? ql.get("mixin") : quilt.get("mixin");
                if (qmix != null) {
                    meta.quiltMixins = qmix;
                }
            }
        }

        // ---- Forge / NeoForge TOML ----
        String manifestVersion = "";
        String[][] tomls = {{"META-INF/neoforge.mods.toml", "NeoForge"}, {"META-INF/mods.toml", "Forge"}};
        for (String[] pair : tomls) {
            String tomlPath = pair[0];
            String loader = pair[1];
            ZipEntry e = infos.get(tomlPath);
            if (e == null) {
                continue;
            }
            byte[] raw = ZipUtil.readBytes(zf, e, lim);
            if (raw == null) {
                ZipUtil.addWarning(meta.parseWarnings, lim, tomlPath + " 크기 초과로 건너뜀");
                continue;
            }
            ZipUtil.Decoded dec = ZipUtil.decodeUtf8(raw);
            if (dec.invalidUtf8) {
                ZipUtil.addWarning(meta.parseWarnings, lim, tomlPath + " UTF-8이 아닌 바이트가 있어 대체 문자로 읽음");
            }
            Map<String, String> parsed = TomlMini.parseTomlMods(dec.text == null ? "" : dec.text, lim.maxTomlLines);
            if (parsed.isEmpty()) {
                ZipUtil.addWarning(meta.parseWarnings, lim, tomlPath + " 에서 [[mods]] 값을 찾지 못함");
                continue;
            }
            meta.loaders.add(loader);
            meta.metaFiles.add(tomlPath);
            if (meta.modId.isEmpty() && parsed.containsKey("modId")) {
                meta.modId = parsed.get("modId");
            }
            if (meta.name.isEmpty() && parsed.containsKey("displayName")) {
                meta.name = parsed.get("displayName");
            }
            if (meta.version.isEmpty() && parsed.containsKey("version")) {
                meta.version = parsed.get("version");
            }
            if (meta.description.isEmpty() && parsed.containsKey("description")) {
                meta.description = parsed.get("description");
            }
        }

        if (!meta.version.isEmpty() && meta.version.contains("${file.jarVersion}")) {
            manifestVersion = readManifestVersion(zf, infos, lim);
            if (!manifestVersion.isEmpty()) {
                meta.version = meta.version.replace("${file.jarVersion}", manifestVersion);
                if (!meta.metaFiles.contains("META-INF/MANIFEST.MF")) {
                    meta.metaFiles.add("META-INF/MANIFEST.MF");
                }
            } else {
                ZipUtil.addWarning(meta.parseWarnings, lim, "version 의 ${file.jarVersion} 을 MANIFEST.MF 에서 찾지 못함");
            }
        }

        // ---- pack.mcmeta ----
        ZipUtil.JsonResult pr = ZipUtil.readJsonEx(zf, infos, "pack.mcmeta", lim);
        if (pr.error != null) {
            ZipUtil.addWarning(meta.parseWarnings, lim, "pack.mcmeta 파싱 실패: " + pr.error);
        }
        Map<String, Object> packMeta = Json.asObject(pr.data);
        if (packMeta != null) {
            meta.metaFiles.add("pack.mcmeta");
            Map<String, Object> pack = Json.asObject(packMeta.get("pack"));
            if (pack != null && meta.description.isEmpty() && pack.get("description") != null) {
                Object d = pack.get("description");
                meta.description = d instanceof String ? (String) d : Json.stringifyCompact(d);
            }
        }

        if (meta.modId.isEmpty()) {
            meta.modId = PathSafety.sanitizeIdentifier(jarStem);
            meta.modIdSource = "파일명에서 추정";
        }
        if (meta.name.isEmpty()) {
            meta.name = jarStem;
        }
        if (meta.loaders.isEmpty()) {
            meta.loaders.add("미상(메타데이터 없음)");
        }
        return meta;
    }

    public static String readManifestVersion(ZipFile zf, Map<String, ZipEntry> infos, SecurityLimits lim) {
        ZipEntry e = infos.get("META-INF/MANIFEST.MF");
        if (e == null) {
            return "";
        }
        byte[] raw = ZipUtil.readBytes(zf, e, 64 * 1024);
        if (raw == null) {
            return "";
        }
        ZipUtil.Decoded dec = ZipUtil.decodeUtf8(raw);
        String joined = (dec.text == null ? "" : dec.text).replaceAll("\\r?\\n ", "");
        for (String line : joined.split("\\r?\\n")) {
            if (line.toLowerCase(Locale.ROOT).startsWith("implementation-version:")) {
                return line.substring(line.indexOf(':') + 1).trim();
            }
        }
        return "";
    }

    public static List<MixinInfo> detectMixins(ZipFile zf, Map<String, ZipEntry> infos,
                                               Object fabricMixins, Object quiltMixins, SecurityLimits lim) {
        List<String> candidates = new ArrayList<>();
        collectMixinCandidates(fabricMixins, candidates);
        collectMixinCandidates(quiltMixins, candidates);
        for (String name : infos.keySet()) {
            int slash = name.lastIndexOf('/');
            String base = (slash >= 0 ? name.substring(slash + 1) : name).toLowerCase(Locale.ROOT);
            if (base.endsWith(".json") && base.contains("mixins") && !name.startsWith("assets/")) {
                candidates.add(name);
            }
        }
        List<MixinInfo> result = new ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (String cand : candidates) {
            String candNorm = cand.replace('\\', '/');
            while (candNorm.startsWith("/")) {
                candNorm = candNorm.substring(1);
            }
            String match = null;
            if (infos.containsKey(candNorm)) {
                match = candNorm;
            } else {
                for (String name : infos.keySet()) {
                    if (name.equals(candNorm) || name.endsWith("/" + candNorm)) {
                        match = name;
                        break;
                    }
                }
            }
            if (match == null || seen.contains(match)) {
                continue;
            }
            seen.add(match);
            Object data = ZipUtil.readJson(zf, infos, match, lim);
            MixinInfo info = new MixinInfo();
            info.file = match;
            Map<String, Object> map = Json.asObject(data);
            if (map != null) {
                info.parseOk = true;
                info.pkg = Json.str(map, "package");
                collectStrings(map.get("mixins"), info.mixins);
                collectStrings(map.get("client"), info.client);
                collectStrings(map.get("server"), info.server);
            }
            result.add(info);
        }
        return result;
    }

    private static void collectMixinCandidates(Object src, List<String> out) {
        if (src instanceof String) {
            out.add((String) src);
        } else if (src instanceof List) {
            for (Object item : (List<?>) src) {
                if (item instanceof String) {
                    out.add((String) item);
                } else {
                    Map<String, Object> m = Json.asObject(item);
                    if (m != null && m.get("config") instanceof String) {
                        out.add((String) m.get("config"));
                    }
                }
            }
        }
    }

    private static void collectStrings(Object src, List<String> out) {
        List<Object> l = Json.asList(src);
        if (l == null) {
            return;
        }
        for (Object o : l) {
            if (o instanceof String) {
                out.add((String) o);
            }
        }
    }
}
