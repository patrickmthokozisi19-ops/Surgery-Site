
import { fileTypeFromBuffer } from "file-type";
import yauzl from "yauzl";
import path from "node:path";

/* =========================================================
   OFFICE DOCUMENT TYPES
========================================================= */

const OFFICE_TYPES = {
    ".docx": {
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        entry: "word/document.xml",
        contentType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
    },

    ".xlsx": {
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        entry: "xl/workbook.xml",
        contentType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"
    },

    ".pptx": {
        mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        entry: "ppt/presentation.xml",
        contentType:
            "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"
    }
};

/* =========================================================
   SIMPLE FILE TYPES
========================================================= */

const SIMPLE_TYPES = {
    ".jpg": {
        mime: "image/jpeg"
    },

    ".jpeg": {
        mime: "image/jpeg"
    },

    ".png": {
        mime: "image/png"
    },

    ".webp": {
        mime: "image/webp"
    },

    ".pdf": {
        mime: "application/pdf"
    },

    ".txt": {
        mime: "text/plain"
    },

    ".csv": {
        mime: "text/csv"
    }
};

/* =========================================================
   TEXT FILE VALIDATION
========================================================= */

function validateTextFile(buffer) {
    let content;

    try {
        content = new TextDecoder("utf-8", {
            fatal: true
        }).decode(buffer);
    } catch {
        throw new Error("Text file must use valid UTF-8 encoding.");
    }

    if (content.includes("\0")) {
        throw new Error("Text file contains invalid binary data.");
    }
}

/* =========================================================
   OFFICE DOCUMENT ARCHIVE VALIDATION
========================================================= */

function inspectOfficeDocument(buffer, expected) {
    return new Promise((resolve, reject) => {
        yauzl.fromBuffer(
            buffer,
            {
                lazyEntries: true,
                validateEntrySizes: true
            },
            (error, zipFile) => {
                if (error || !zipFile) {
                    return reject(
                        new Error("Invalid Office document archive.")
                    );
                }

                let entryCount = 0;
                let totalUncompressedSize = 0;

                let documentFound = false;
                let contentTypesFound = false;
                let contentTypesValid = false;

                let settled = false;

                const fail = (message) => {
                    if (settled) return;

                    settled = true;

                    try {
                        zipFile.close();
                    } catch {
                        // Archive may already be closed.
                    }

                    reject(new Error(message));
                };

                zipFile.on("error", () => {
                    fail("Could not read Office document archive.");
                });

                zipFile.on("entry", (entry) => {
                    if (settled) return;

                    entryCount++;

                    if (entryCount > 2000) {
                        return fail(
                            "Office document contains too many files."
                        );
                    }

                    totalUncompressedSize += entry.uncompressedSize || 0;

                    if (totalUncompressedSize > 100 * 1024 * 1024) {
                        return fail(
                            "Office document expands beyond the allowed size."
                        );
                    }

                    if (entry.fileName === expected.entry) {
                        documentFound = true;
                    }

                    if (entry.fileName === "[Content_Types].xml") {
                        contentTypesFound = true;

                        zipFile.openReadStream(
                            entry,
                            (streamError, stream) => {
                                if (settled) return;

                                if (streamError || !stream) {
                                    return fail(
                                        "Could not inspect Office document types."
                                    );
                                }

                                const chunks = [];
                                let totalSize = 0;

                                stream.on("data", (chunk) => {
                                    totalSize += chunk.length;

                                    if (totalSize > 1024 * 1024) {
                                        stream.destroy();

                                        return fail(
                                            "Office document type information is too large."
                                        );
                                    }

                                    chunks.push(chunk);
                                });

                                stream.on("error", () => {
                                    fail(
                                        "Could not read Office document types."
                                    );
                                });

                                stream.on("end", () => {
                                    if (settled) return;

                                    const xml = Buffer.concat(chunks)
                                        .toString("utf8");

                                    contentTypesValid = xml.includes(
                                        expected.contentType
                                    );

                                    zipFile.readEntry();
                                });
                            }
                        );

                        return;
                    }

                    zipFile.readEntry();
                });

                zipFile.on("end", () => {
                    if (settled) return;

                    if (
                        !contentTypesFound ||
                        !contentTypesValid ||
                        !documentFound
                    ) {
                        return fail(
                            "Invalid Office document archive."
                        );
                    }

                    settled = true;
                    resolve();
                });

                zipFile.readEntry();
            }
        );
    });
}

/* =========================================================
   MAIN FILE VALIDATION
========================================================= */

export async function validateMessageFile(file) {
    if (!file || !Buffer.isBuffer(file.buffer)) {
        throw new Error("Invalid uploaded file.");
    }

    const ext = path.extname(file.originalname || "").toLowerCase();
    const claimedMime = file.mimetype;

    if (!ext || !claimedMime) {
        throw new Error("File extension or MIME type is missing.");
    }

    /* Office documents */

    const officeType = OFFICE_TYPES[ext];

    if (officeType) {
        if (claimedMime !== officeType.mime) {
            throw new Error(
                "File type does not match its extension."
            );
        }

        const detected = await fileTypeFromBuffer(file.buffer);

        if (!detected || detected.mime !== officeType.mime) {
            throw new Error("Invalid Office document archive.");
        }

        await inspectOfficeDocument(file.buffer, officeType);

        return {
            mime: officeType.mime,
            ext
        };
    }

    /* Images, PDF and text files */

    const simpleType = SIMPLE_TYPES[ext];

    if (!simpleType || claimedMime !== simpleType.mime) {
        throw new Error("Unsupported or invalid file type.");
    }

    if (simpleType.mime.startsWith("text/")) {
        validateTextFile(file.buffer);
    } else {
        const detected = await fileTypeFromBuffer(file.buffer);

        if (!detected || detected.mime !== simpleType.mime) {
            throw new Error(
                "File content does not match its extension."
            );
        }
    }

    return {
        mime: simpleType.mime,
        ext
    };
}
