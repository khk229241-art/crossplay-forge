package com.geonhu.modconverter;

/** 손상되었거나 안전하지 않은 모드 jar. */
public class ModArchiveException extends RuntimeException {
    public ModArchiveException(String message) {
        super(message);
    }

    public ModArchiveException(String message, Throwable cause) {
        super(message, cause);
    }
}
