package com.geonhu.modconverter;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** 폴더를 ZIP(mcpack 초안)으로 묶습니다. 심볼릭 링크는 건너뜁니다. */
public final class ZipPacker {
    private ZipPacker() {
    }

    public static int zipFolder(Path folder, Path outZip) throws IOException {
        List<Path> files = new ArrayList<>();
        try (Stream<Path> walk = Files.walk(folder)) {
            walk.filter(p -> Files.isRegularFile(p, java.nio.file.LinkOption.NOFOLLOW_LINKS))
                    .forEach(files::add);
        }
        List<String> rels = new ArrayList<>();
        Collections.sort(files);
        Path outAbs = outZip.toAbsolutePath().normalize();
        for (Path p : files) {
            if (p.toAbsolutePath().normalize().equals(outAbs)) {
                continue;
            }
            rels.add(folder.relativize(p).toString().replace('\\', '/'));
        }
        Collections.sort(rels);
        int count = 0;
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(outZip))) {
            byte[] buf = new byte[256 * 1024];
            for (String rel : rels) {
                Path p = folder.resolve(rel);
                if (!p.toAbsolutePath().normalize().startsWith(folder.toAbsolutePath().normalize())) {
                    continue;
                }
                ZipEntry ze = new ZipEntry(rel);
                zos.putNextEntry(ze);
                try (InputStream in = Files.newInputStream(p)) {
                    ZipUtil.copyStream(in, zos, buf);
                }
                zos.closeEntry();
                count++;
            }
        }
        return count;
    }
}
