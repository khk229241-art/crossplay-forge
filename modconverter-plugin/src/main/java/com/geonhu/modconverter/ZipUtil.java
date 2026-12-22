package com.geonhu.modconverter;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** jar 항목 읽기(상한 포함), JSON 읽기, 문자열 디코딩, SHA-256, 자산 헤더 검사. */
public final class ZipUtil {
    private ZipUtil() {
    }

    public static final class Decoded {
        public final String text;
        public final boolean invalidUtf8;

        Decoded(String text, boolean invalidUtf8) {
            this.text = text;
            this.invalidUtf8 = invalidUtf8;
        }
    }

    public static final class JsonResult {
        public final Object data;
        public final String error;

        JsonResult(Object data, String error) {
            this.data = data;
            this.error = error;
        }
    }

    public static void addWarning(List<String> bucket, SecurityLimits lim, String msg) {
        int cap = lim == null ? 60 : lim.maxWarningBucket;
        if (bucket != null && bucket.size() < cap) {
            bucket.add(msg);
        }
    }

    /** 항목을 최대 limit 바이트까지만 읽습니다(초과 시 null). */
    public static byte[] readBytes(ZipFile zf, ZipEntry e, long limit) {
        if (e == null) {
            return null;
        }
        if (e.getSize() > limit) {
            return null;
        }
        try (InputStream in = zf.getInputStream(e)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16 * 1024];
            long total = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > limit) {
                    return null;
                }
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } catch (IOException | RuntimeException ex) {
            return null;
        }
    }

    public static byte[] readBytes(ZipFile zf, ZipEntry e, SecurityLimits lim) {
        return readBytes(zf, e, lim.maxTextBytes);
    }

    /** UTF-8(BOM 허용) 디코딩. 대체 문자가 생겼는지 함께 돌려줍니다. */
    public static Decoded decodeUtf8(byte[] raw) {
        if (raw == null) {
            return new Decoded(null, false);
        }
        int off = 0;
        if (raw.length >= 3 && (raw[0] & 0xFF) == 0xEF && (raw[1] & 0xFF) == 0xBB && (raw[2] & 0xFF) == 0xBF) {
            off = 3;
        }
        String text = new String(raw, off, raw.length - off, StandardCharsets.UTF_8);
        boolean invalid = text.indexOf('\uFFFD') >= 0;
        return new Decoded(text, invalid);
    }

    /** 문자열 리터럴을 제거한 뒤 괄호 중첩 깊이가 상한 이하인지 검사합니다. */
    public static boolean jsonDepthOk(String text, int maxDepth) {
        if (text == null || text.isEmpty()) {
            return true;
        }
        int depth = 0;
        boolean inStr = false;
        boolean esc = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (inStr) {
                if (esc) {
                    esc = false;
                } else if (c == '\\') {
                    esc = true;
                } else if (c == '"') {
                    inStr = false;
                }
                continue;
            }
            if (c == '"') {
                inStr = true;
            } else if (c == '{' || c == '[') {
                depth++;
                if (depth > maxDepth) {
                    return false;
                }
            } else if (c == '}' || c == ']') {
                depth--;
            }
        }
        return true;
    }

    public static JsonResult parseJsonBytes(byte[] raw, SecurityLimits lim) {
        if (raw == null) {
            return new JsonResult(null, "읽기 불가(크기 초과 또는 없음)");
        }
        if (raw.length > lim.maxTextBytes) {
            return new JsonResult(null, "크기 상한(" + (lim.maxTextBytes / (1024 * 1024)) + "MB) 초과");
        }
        Decoded dec = decodeUtf8(raw);
        if (dec.text == null) {
            return new JsonResult(null, "UTF-8 해독 실패");
        }
        if (!jsonDepthOk(dec.text, lim.maxJsonDepth)) {
            return new JsonResult(null, "중첩 깊이 상한(" + lim.maxJsonDepth + ") 초과");
        }
        try {
            return new JsonResult(Json.parse(dec.text, lim.maxJsonDepth), null);
        } catch (RuntimeException ex) {
            return new JsonResult(null, ex.getClass().getSimpleName());
        }
    }

    /** 파일이 없으면 data=null, error=null. */
    public static JsonResult readJsonEx(ZipFile zf, Map<String, ZipEntry> infos, String name, SecurityLimits lim) {
        ZipEntry e = infos.get(name);
        if (e == null) {
            return new JsonResult(null, null);
        }
        byte[] raw;
        try {
            raw = readBytes(zf, e, lim);
        } catch (RuntimeException ex) {
            return new JsonResult(null, "읽기 실패(" + ex.getClass().getSimpleName() + ")");
        }
        if (raw == null) {
            return new JsonResult(null, "읽기 실패(크기 초과)");
        }
        return parseJsonBytes(raw, lim);
    }

    public static Object readJson(ZipFile zf, Map<String, ZipEntry> infos, String name, SecurityLimits lim) {
        return readJsonEx(zf, infos, name, lim).data;
    }

    public static String sha256(Path file) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            try (InputStream in = Files.newInputStream(file)) {
                byte[] buf = new byte[1024 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    md.update(buf, 0, n);
                }
            }
            byte[] d = md.digest();
            StringBuilder sb = new StringBuilder();
            for (byte b : d) {
                sb.append(String.format("%02x", b & 0xFF));
            }
            return sb.toString();
        } catch (Exception ex) {
            return "";
        }
    }

    private static final byte[] PNG_SIG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    private static final byte[] JPG_SIG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF};
    private static final byte[] OGG_SIG = {'O', 'g', 'g', 'S'};
    private static final byte[] RIFF_SIG = {'R', 'I', 'F', 'F'};

    public static final class HeaderCheck {
        public final boolean ok;
        public final String reason;

        HeaderCheck(boolean ok, String reason) {
            this.ok = ok;
            this.reason = reason;
        }
    }

    /** 0바이트/손상된 파일 헤더를 스트리밍으로(16바이트만) 검사합니다. */
    public static HeaderCheck checkAssetHeader(ZipFile zf, ZipEntry e, String ext) {
        String x = ext == null ? "" : ext.toLowerCase();
        if (e == null) {
            return new HeaderCheck(false, "항목 없음");
        }
        if (e.getSize() <= 0) {
            return new HeaderCheck(false, "0바이트 파일");
        }
        byte[] head = new byte[16];
        int read;
        try (InputStream in = zf.getInputStream(e)) {
            int total = 0;
            while (total < 16) {
                int n = in.read(head, total, 16 - total);
                if (n <= 0) {
                    break;
                }
                total += n;
            }
            read = total;
        } catch (IOException | RuntimeException ex) {
            return new HeaderCheck(false, "읽기 실패(" + ex.getClass().getSimpleName() + ")");
        }
        if (read == 0) {
            return new HeaderCheck(false, "0바이트 파일");
        }
        byte[] h = Arrays.copyOf(head, read);
        if (".png".equals(x)) {
            if (h.length < PNG_SIG.length || !startsWith(h, PNG_SIG)) {
                return new HeaderCheck(false, "PNG 서명 손상(헤더 불일치)");
            }
            if (h.length >= 16 && !(h[12] == 'I' && h[13] == 'H' && h[14] == 'D' && h[15] == 'R')) {
                return new HeaderCheck(false, "PNG IHDR 청크 누락(손상)");
            }
        } else if (".jpg".equals(x) || ".jpeg".equals(x)) {
            if (h.length < JPG_SIG.length || !startsWith(h, JPG_SIG)) {
                return new HeaderCheck(false, "JPEG 서명 손상(헤더 불일치)");
            }
        } else if (".ogg".equals(x)) {
            if (h.length < OGG_SIG.length || !startsWith(h, OGG_SIG)) {
                return new HeaderCheck(false, "OGG 서명 손상(헤더 불일치)");
            }
        } else if (".wav".equals(x)) {
            if (h.length < RIFF_SIG.length || !startsWith(h, RIFF_SIG)) {
                return new HeaderCheck(false, "RIFF 서명 손상(헤더 불일치)");
            }
            if (h.length >= 12 && !(h[8] == 'W' && h[9] == 'A' && h[10] == 'V' && h[11] == 'E')) {
                return new HeaderCheck(false, "WAV 헤더 손상(WAVE 없음)");
            }
        }
        return new HeaderCheck(true, "");
    }

    private static boolean startsWith(byte[] data, byte[] prefix) {
        if (data.length < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (data[i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }

    public static void copyStream(InputStream in, OutputStream out, byte[] buf) throws IOException {
        int n;
        while ((n = in.read(buf)) > 0) {
            out.write(buf, 0, n);
        }
    }
}
