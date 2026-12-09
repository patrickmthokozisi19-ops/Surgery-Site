
import multer from "multer";

export const MAX_FILE_SIZE = 50 * 1024 * 1024;
export const MAX_FILES = 5;
export const MAX_TOTAL_UPLOAD_SIZE = 100 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
    // Images
    "image/jpeg",
    "image/png",
    "image/webp",

    // Documents
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",

    // Text
    "text/plain",
    "text/csv"
]);

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: MAX_FILE_SIZE,
        files: MAX_FILES,
        fields: 1,
        fieldSize: 40000,
        parts: MAX_FILES + 1
    },

    fileFilter(req, file, callback) {
        if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
            return callback(
                new Error("This file type is not allowed.")
            );
        }

        callback(null, true);
    }
});

export function uploadMessageAttachments(req, res, next) {
    upload.array("attachments", MAX_FILES)(req, res, (error) => {
        if (!error) {
            return next();
        }
        const totalSize = (req.files ?? []).reduce(
            (total, file) => total + file.size,
            0
        );

        if (totalSize > MAX_TOTAL_UPLOAD_SIZE) {
            return res.status(413).json({
                message: "Combined attachments cannot exceed 100 MB."
            });
        }
        if (error instanceof multer.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return res.status(413).json({
                    message: "Each attachment must be 50 MB or smaller."
                });
            }

            if (
                error.code === "LIMIT_FILE_COUNT" ||
                error.code === "LIMIT_UNEXPECTED_FILE"
            ) {
                return res.status(400).json({
                    message: "A message can contain a maximum of 5 attachments."
                });
            }

            if (error.code === "LIMIT_FIELD_VALUE") {
                return res.status(400).json({
                    message: "Message text exceeds the allowed size."
                });
            }

            return res.status(400).json({
                message: "Invalid file upload."
            });
        }

        return res.status(415).json({
            message: error.message || "File upload rejected."
        });
    });
}
