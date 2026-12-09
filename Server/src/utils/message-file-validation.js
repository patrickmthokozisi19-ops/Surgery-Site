
import { fileTypeFromBuffer } from "file-type";
import yauzl from "yauzl";
import path from "node:path";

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

const SIMPLE_TYPES = {
    ".jpg": { mime: "image/jpeg", ext: "jpg" },
    ".jpeg": { mime: "image/jpeg", ext: "jpg" },
    ".png": { mime: "image/png", ext: "png" },
    ".webp": { mime: "image/webp", ext: "webp" },
    ".pdf": { mime: "application/pdf", ext: "pdf" },
    ".txt": { mime: "text/plain", ext: "txt" },
    ".csv": { mime: "text/csv", ext: "csv" }
};

function inspectOfficeDocument(buffer, expected) {
    return new Promise((resolve, reject) => {
        yauzl.fromBuffer(
            buffer,
            {
                lazyEntries: true,
                validateEntrySizes: true
            },
            (error, zipFile) => {
                if (error) return reject(error);

                let contentTypesFound = false;
                let documentFound = false;
                let contentTypesValid = false;
                let entryCount = 0;
                let totalUncompressedSize = 0;

                const fail = (message) => {
                    zipFile.close();
                    reject(new Error(message));
                };

                zipFile.on("error", () => {
                    reject(new Error("Invalid Office document archive."));
                });

                zipFile.on("entry", (entry) => {
                    entryCount++;
                    totalUncompressedSize += entry.uncompressedSize;

                    if (
                        entryCount > 2000 ||
                        totalUncompressedSize > 100 * 1024 * 1024
                    ) {
                        return fail("Office document archive exceeds inspection limits.");
                    }

                    if (entry.fileName === "[Content_Types].xml") {
                        contentTypesFound = true;

                        zipFile.openReadStream(entry, (streamError, stream) => {
                            if (streamError) {
                                return fail("Could not inspect Office document.");
                            }

                            const chunks = [];
                            let size = 0;

                            stream.on("data", (chunk) => {
                                size += chunk.length;

                                if (size > 1024 * 1024) {
                                    stream.destroy(
                                        new Error("Office metadata is too large.")
                                    );
                                    return;
                                }

                                chunks.push(chunk);
                            });

                            stream.on("error", () => {
                                fail("Could not read Office document metadata.");
                            });

                            stream.on("end", () => {
                                const xml = Buffer.concat(chunks).toString("utf8");

                                contentTypesValid =
                                    xml.includes(expected.contentType);

                                zipFile.readEntry();
                            });
                        });

                        return;
                    }

                    if (entry.fileName === expected.entry) {
                        documentFound = true;
                    }

                    zipFile.readEntry();
                });

                zipFile.on("end", () => {
                    if (
                        contentTypesFound &&
                        contentTypesValid &&
                        documentFound
                    ) {
                        return resolve();
                    }

                    reject(new Error("File is not a valid supported Office document."));
                });

                zipFile.readEntry();
            }
        );
    });
}

function validateTextFile(buffer) {
    try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);

        if (text.includes("\u0000")) {
            throw new Error("Binary content is not allowed in text files.");
        }
    } catch {
        throw new Error("Text files must contain valid UTF-8 text.");
    }
}

export async function validateMessageFile(file) {
    if (!file?.buffer || !Buffer.isBuffer(file.buffer)) {
        throw new Error("Invalid uploaded file.");
    }

    const extension = path.extname(file.originalname || "").toLowerCase();

    const simpleType = SIMPLE_TYPES[extension];

    if (simpleType) {
        if (simpleType.mime.startsWith("text/")) {
            if (file.mimetype !== simpleType.mime) {
                throw new Error("File type does not match its extension.");
            }

            validateTextFile(file.buffer);

            return {
                mime: simpleType.mime,
                ext: simpleType.ext
            };
        }

        const detected = await fileTypeFromBuffer(file.buffer);

        if (
            !detected ||
            detected.mime !== simpleType.mime
        ) {
            throw new Error("File contents do not match the claimed file type.");
        }

        return {
            mime: simpleType.mime,
            ext: simpleType.ext
        };
    }

    const officeType = OFFICE_TYPES[extension];

    if (officeType) {
        if (file.mimetype !== officeType.mime) {
            throw new Error("Office file type does not match its extension.");
        }

        const detected = await fileTypeFromBuffer(file.buffer);

        if (detected?.mime !== "application/zip") {
            throw new Error("Invalid Office document archive.");
        }

        await inspectOfficeDocument(file.buffer, officeType);

        return {
            mime: officeType.mime,
            ext: extension.slice(1)
        };
    }

    throw new Error("This file type is not supported.");
}
