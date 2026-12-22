package com.geonhu.modconverter;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * mods.toml / neoforge.mods.toml 첫 [[mods]] 블록의 주요 값을 안전하게 최소 파싱합니다.
 * 멀티라인 기본 문자열(삼중 따옴표), 이스케이프, 따옴표 안의 #, 주석을 처리합니다.
 */
public final class TomlMini {
    private TomlMini() {
    }

    private static final String[] WANTED = {"modId", "displayName", "version", "description", "authors", "license"};
    private static final Pattern ESC_RE = Pattern.compile("\\\\(u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|.)");

    public static Map<String, String> parseTomlMods(String text, int maxLines) {
        Map<String, String> result = new LinkedHashMap<>();
        if (text == null || text.isEmpty()) {
            return result;
        }
        List<String> lines = new java.util.ArrayList<>();
        for (String l : text.split("\\r?\\n", -1)) {
            lines.add(l);
            if (lines.size() >= maxLines) {
                break;
            }
        }
        boolean inMods = false;
        int i = 0;
        int n = lines.size();
        while (i < n) {
            String raw = lines.get(i++);
            String line = stripComment(raw).trim();
            if (line.isEmpty()) {
                continue;
            }
            if (line.startsWith("[[") && line.endsWith("]]")) {
                String section = line.substring(2, line.length() - 2).trim();
                if ("mods".equals(section)) {
                    if (inMods && result.containsKey("modId")) {
                        break;
                    }
                    inMods = true;
                    continue;
                }
                if (inMods) {
                    break;
                }
                continue;
            }
            if (line.startsWith("[") && line.endsWith("]")) {
                if (inMods) {
                    break;
                }
                continue;
            }
            if (!inMods || !line.contains("=")) {
                continue;
            }
            int eq = line.indexOf('=');
            String k = line.substring(0, eq).trim().replace("\"", "").replace("'", "");
            if (!isWanted(k)) {
                continue;
            }
            String v = line.substring(eq + 1).trim();
            if (v.startsWith("\"\"\"") || v.startsWith("'''")) {
                String delim = v.substring(0, 3);
                String rest = v.substring(3);
                String body;
                int endIdx = rest.indexOf(delim);
                if (endIdx != -1) {
                    body = rest.substring(0, endIdx);
                } else {
                    StringBuilder parts = new StringBuilder(rest);
                    while (i < n) {
                        String ln = lines.get(i++);
                        int idx = ln.indexOf(delim);
                        if (idx != -1) {
                            parts.append('\n').append(ln, 0, idx);
                            break;
                        }
                        parts.append('\n').append(ln);
                    }
                    body = parts.toString();
                    if (body.startsWith("\n")) {
                        body = body.substring(1);
                    }
                }
                if ("\"\"\"".equals(delim)) {
                    body = unescape(body);
                }
                result.putIfAbsent(k, body.trim());
                continue;
            }
            String val;
            if (v.startsWith("\"")) {
                StringBuilder buf = new StringBuilder();
                boolean esc = false;
                int j = 1;
                while (j < v.length()) {
                    char ch = v.charAt(j);
                    if (esc) {
                        buf.append('\\').append(ch);
                        esc = false;
                    } else if (ch == '\\') {
                        esc = true;
                    } else if (ch == '"') {
                        break;
                    } else {
                        buf.append(ch);
                    }
                    j++;
                }
                val = unescape(buf.toString());
            } else if (v.startsWith("'")) {
                int end = v.indexOf('\'', 1);
                val = end != -1 ? v.substring(1, end) : v.substring(1);
            } else {
                val = v.trim();
            }
            result.putIfAbsent(k, val.trim());
        }
        return result;
    }

    private static boolean isWanted(String k) {
        for (String w : WANTED) {
            if (w.equals(k)) {
                return true;
            }
        }
        return false;
    }

    private static String stripComment(String line) {
        StringBuilder out = new StringBuilder();
        char quote = 0;
        boolean esc = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (quote != 0) {
                out.append(ch);
                if (quote == '"' && esc) {
                    esc = false;
                } else if (quote == '"' && ch == '\\') {
                    esc = true;
                } else if (ch == quote) {
                    quote = 0;
                }
            } else {
                if (ch == '"' || ch == '\'') {
                    quote = ch;
                    out.append(ch);
                } else if (ch == '#') {
                    break;
                } else {
                    out.append(ch);
                }
            }
        }
        return out.toString();
    }

    public static String unescape(String s) {
        Matcher m = ESC_RE.matcher(s);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String g = m.group(1);
            String rep;
            try {
                if (g.startsWith("u") && g.length() == 5) {
                    rep = String.valueOf((char) Integer.parseInt(g.substring(1), 16));
                } else if (g.startsWith("U") && g.length() == 9) {
                    int cp = Integer.parseInt(g.substring(1), 16);
                    rep = new String(Character.toChars(cp));
                } else {
                    switch (g) {
                        case "n":
                            rep = "\n";
                            break;
                        case "t":
                            rep = "\t";
                            break;
                        case "r":
                            rep = "\r";
                            break;
                        case "b":
                            rep = "\b";
                            break;
                        case "f":
                            rep = "\f";
                            break;
                        case "\"":
                            rep = "\"";
                            break;
                        case "\\":
                            rep = "\\";
                            break;
                        default:
                            rep = g;
                    }
                }
            } catch (RuntimeException ex) {
                rep = g;
            }
            m.appendReplacement(sb, Matcher.quoteReplacement(rep));
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
