
import express from "express";

import { requireAuth } from "../middleware/auth.middleware.js";
import { requirePracticeMembership } from "../middleware/membership.middleware.js";
import { randomUUID } from "node:crypto";
import { uploadMessageAttachments } from "../middleware/message-upload.middleware.js";
import { validateMessageFile } from "../utils/message-file-validation.js";
import path from "node:path";
const router = express.Router();

router.use(requireAuth, requirePracticeMembership);

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validUUID(value) {
    return typeof value === "string" && UUID_REGEX.test(value);
}


// =========================================================
// POST /api/messages
// Create a direct or group conversation.
// =========================================================

router.post("/", async (req, res) => {
    try {
        const {
            conversation_type,
            member_ids,
            name
        } = req.body ?? {};

        if (!["direct", "group"].includes(conversation_type)) {
            return res.status(400).json({
                message: "Invalid conversation type."
            });
        }

        if (
            !Array.isArray(member_ids) ||
            member_ids.length < 1 ||
            member_ids.length > 49 ||
            !member_ids.every(validUUID)
        ) {
            return res.status(400).json({
                message: "Provide between 1 and 49 valid participant IDs."
            });
        }

        if (
            conversation_type === "group" &&
            (
                typeof name !== "string" ||
                !name.trim() ||
                name.trim().length > 100
            )
        ) {
            return res.status(400).json({
                message: "Group name must contain 1 to 100 characters."
            });
        }

        if (
            conversation_type === "direct" &&
            member_ids.length !== 1
        ) {
            return res.status(400).json({
                message: "A direct conversation requires one other participant."
            });
        }

        const { data: conversationId, error } =

            await req.userSupabase.rpc("create_pweb_conversation", {
                p_practice_id: req.practiceId,
                p_conversation_type: conversation_type,
                p_member_ids: member_ids,
                p_name: conversation_type === "group"
                    ? name.trim()
                    : null
            });

        if (error) {
            console.error("Create conversation error:", error);

            return res.status(400).json({
                message: "Could not create conversation. Check the participants and try again."
            });
        }

        const { data: conversation, error: fetchError } =
            await req.userSupabase
                .from("conversations")
                .select(`
                    id,
                    practice_id,
                    conversation_type,
                    name,
                    created_by,
                    created_at
                `)
                .eq("id", conversationId)
                .eq("practice_id", req.practiceId)
                .single();

        if (fetchError) {
            console.error("Fetch created conversation error:", fetchError);

            return res.status(500).json({
                message: "Conversation was created, but could not be retrieved."
            });
        }

        return res.status(201).json({ conversation });

    } catch (error) {
        console.error("Create conversation route error:", error);

        return res.status(500).json({
            message: "An unexpected error occurred."
        });
    }
});


// =========================================================
// GET /api/messages
// List conversations available to the signed-in user.
// =========================================================

router.get("/", async (req, res) => {
    try {
        const { data, error } = await req.userSupabase
            .from("conversations")
            .select(`
                id,
                practice_id,
                conversation_type,
                name,
                created_by,
                created_at
            `)
            .eq("practice_id", req.practiceId)
            .order("created_at", { ascending: false });

        if (error) throw error;

        return res.json({
            conversations: data ?? []
        });

    } catch (error) {
        console.error("List conversations error:", error);

        return res.status(500).json({
            message: "Could not load conversations."
        });
    }
});


// =========================================================
// GET /api/messages/:id/messages
// Load the latest 50 messages.
// =========================================================

router.get("/:id/messages", async (req, res) => {
    try {
        const conversationId = req.params.id;

        if (!validUUID(conversationId)) {
            return res.status(400).json({
                message: "Invalid conversation ID."
            });
        }

        const { data, error } = await req.userSupabase
            .from("messages")
            .select(`
                id,
                conversation_id,
                sender_id,
                body,
                created_at
            `)
            .eq("practice_id", req.practiceId)
            .eq("conversation_id", conversationId)
            .order("created_at", { ascending: false })
            .limit(50);

        if (error) throw error;

        return res.json({
            messages: (data ?? []).reverse()
        });

    } catch (error) {
        console.error("Load messages error:", error);

        return res.status(500).json({
            message: "Could not load messages."
        });
    }
});


// =========================================================
// POST /api/messages/:id/messages
// Send a message.
// =========================================================


router.post("/:id/messages", uploadMessageAttachments, async (req, res) => {
    const uploadedPaths = [];
    let databaseCommitted = false;
    const bucket = "pweb-message-attachments";

    const cleanupUploads = async () => {
        if (!uploadedPaths.length) return;

        const { error } = await req.userSupabase
            .storage
            .from(bucket)
            .remove(uploadedPaths);

        if (error) {
            console.error("Attachment cleanup error:", error);
        }
    };

    try {
        const conversationId = req.params.id;
        const body = req.body?.body ?? "";
        const files = req.files ?? [];

        if (!validUUID(conversationId)) {
            return res.status(400).json({
                message: "Invalid conversation ID."
            });
        }

        if (typeof body !== "string") {
            return res.status(400).json({
                message: "Invalid message body."
            });
        }

        const trimmedBody = body.trim();

        if (trimmedBody.length > 10000) {
            return res.status(400).json({
                message: "Message exceeds the 10,000-character limit."
            });
        }

        if (!trimmedBody && files.length === 0) {
            return res.status(400).json({
                message: "Message cannot be empty."
            });
        }

        if (files.length > 5) {
            return res.status(400).json({
                message: "A message can contain a maximum of 5 attachments."
            });
        }

        const totalSize = files.reduce(
            (total, file) => total + file.size,
            0
        );

        if (totalSize > 100 * 1024 * 1024) {
            return res.status(413).json({
                message: "Combined attachments cannot exceed 100 MB."
            });
        }

        // Verify active conversation membership.
        const { data: membership, error: membershipError } =
            await req.userSupabase
                .from("conversation_members")
                .select("id")
                .eq("practice_id", req.practiceId)
                .eq("conversation_id", conversationId)
                .eq("user_id", req.user.id)
                .is("left_at", null)
                .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership) {
            return res.status(403).json({
                message: "You are not an active member of this conversation."
            });
        }

        // Validate every file before uploading any file.
        const validatedFiles = [];

        for (const file of files) {
            try {
                const validated = await validateMessageFile(file);

                const originalFilename = path
                    .basename(String(file.originalname || "").replace(/\\/g, "/"))
                    .replace(/[\u0000-\u001F\u007F]/g, "")
                    .trim()
                    .slice(0, 255);

                validatedFiles.push({
                    file,
                    mime: validated.mime,
                    ext: validated.ext,
                    originalFilename: originalFilename || `attachment.${validated.ext}`
                });
            } catch (validationError) {
                return res.status(400).json({
                    message: validationError.message || "Invalid attachment."
                });
            }
        }

        // Upload validated files to private Supabase Storage.
        const attachmentRecords = [];

        for (const item of validatedFiles) {
            const storagePath =
`${req.practiceId}/${conversationId}/${randomUUID()}${item.ext}`;
            const { error: uploadError } = await req.userSupabase
                .storage
                .from(bucket)
                .upload(storagePath, item.file.buffer, {
                    contentType: item.mime,
                    upsert: false
                });

            if (uploadError) throw uploadError;

            uploadedPaths.push(storagePath);

            attachmentRecords.push({
                storage_bucket: bucket,
                storage_path: storagePath,
                original_filename: item.originalFilename,
                mime_type: item.mime,
                file_size_bytes: item.file.size
            });
        }

    
        // Create the message and its attachment records transactionally.
        console.log(
            "Attachment metadata being sent to RPC:",
            JSON.stringify(attachmentRecords, null, 2)
        );

        const { data: message, error: messageError } =
            await req.userSupabase.rpc("send_message_with_attachments", {
                p_practice_id: req.practiceId,
                p_conversation_id: conversationId,
                p_body: trimmedBody,
                p_attachments: attachmentRecords
            });

        if (messageError) throw messageError;
        databaseCommitted = true;
        // Retrieve attachment metadata without exposing storage paths.
        const { data: attachments, error: attachmentsError } =
            await req.userSupabase
                .from("message_attachments")
                .select(`
                    id,
                    original_filename,
                    mime_type,
                    file_size_bytes,
                    created_at
                `)
                .eq("practice_id", req.practiceId)
                .eq("message_id", message.id);

        if (attachmentsError) throw attachmentsError;

        return res.status(201).json({
            message,
            attachments: attachments ?? []
        });

    } catch (error) {
        console.error("Send message error:", error);

if (!databaseCommitted) {
    await cleanupUploads();
}
        return res.status(500).json({
            message: "Could not send message."
        });
    }
});



// =========================================================
// GET /api/messages/:id/draft
// Retrieve the signed-in user's conversation draft.
// =========================================================

router.get("/:id/draft", async (req, res) => {
    try {
        const conversationId = req.params.id;

        if (!validUUID(conversationId)) {
            return res.status(400).json({
                message: "Invalid conversation ID."
            });
        }

        const { data, error } = await req.userSupabase
            .from("message_drafts")
            .select("id, conversation_id, body, updated_at")
            .eq("practice_id", req.practiceId)
            .eq("conversation_id", conversationId)
            .eq("user_id", req.user.id)
            .maybeSingle();

        if (error) throw error;

        return res.json({
            draft: data ?? null
        });

    } catch (error) {
        console.error("Load message draft error:", error);

        return res.status(500).json({
            message: "Could not load message draft."
        });
    }
});


// =========================================================
// PUT /api/messages/:id/draft
// Save or update the signed-in user's draft.
// =========================================================

router.put("/:id/draft", async (req, res) => {
    try {
        const conversationId = req.params.id;
        const body = req.body?.body;

        if (!validUUID(conversationId)) {
            return res.status(400).json({
                message: "Invalid conversation ID."
            });
        }

        if (typeof body !== "string" || !body.trim()) {
            return res.status(400).json({
                message: "Draft cannot be empty."
            });
        }

        if (body.trim().length > 10000) {
            return res.status(400).json({
                message: "Draft exceeds the 10,000-character limit."
            });
        }

        const { data: draft, error } = await req.userSupabase
            .from("message_drafts")
            .upsert({
                practice_id: req.practiceId,
                conversation_id: conversationId,
                user_id: req.user.id,
                body: body.trim(),
                updated_at: new Date().toISOString()
            }, {
                onConflict: "conversation_id,user_id"
            })
            .select("id, conversation_id, body, updated_at")
            .single();

        if (error) throw error;

        return res.json({ draft });

    } catch (error) {
        console.error("Save message draft error:", error);

        return res.status(500).json({
            message: "Could not save message draft."
        });
    }
});


// =========================================================
// DELETE /api/messages/:id/draft
// Delete the signed-in user's draft.
// =========================================================

router.delete("/:id/draft", async (req, res) => {
    try {
        const conversationId = req.params.id;

        if (!validUUID(conversationId)) {
            return res.status(400).json({
                message: "Invalid conversation ID."
            });
        }

        const { error } = await req.userSupabase
            .from("message_drafts")
            .delete()
            .eq("practice_id", req.practiceId)
            .eq("conversation_id", conversationId)
            .eq("user_id", req.user.id);

        if (error) throw error;

        return res.json({
            message: "Draft deleted."
        });

    } catch (error) {
        console.error("Delete message draft error:", error);

        return res.status(500).json({
            message: "Could not delete message draft."
        });
    }
});

// =========================================================
// GET /api/messages/:id/members
// Load active conversation members and their names.
// =========================================================

router.get("/:id/members", async (req, res) => {
    try {
        const conversationId = req.params.id;

        if (!validUUID(conversationId)) {
            return res.status(400).json({
                message: "Invalid conversation ID."
            });
        }

        // 1. Retrieve active conversation memberships.
        const { data: members, error: membersError } =
            await req.userSupabase
                .from("conversation_members")
                .select("id, user_id, joined_at")
                .eq("practice_id", req.practiceId)
                .eq("conversation_id", conversationId)
                .is("left_at", null)
                .order("joined_at", { ascending: true });

        if (membersError) throw membersError;

        const userIds = [
            ...new Set((members ?? []).map(member => member.user_id))
        ];

        if (userIds.length === 0) {
            return res.json({ members: [] });
        }

        // 2. Retrieve general user profiles.
        const { data: profiles, error: profilesError } =
            await req.userSupabase
                .from("profiles")
                .select("id, first_name, last_name")
                .in("id", userIds);

        if (profilesError) throw profilesError;

        // 3. Retrieve specialist professional names.
        const { data: specialists, error: specialistsError } =
            await req.userSupabase
                .from("specialists")
                .select("user_id, full_name")
                .in("user_id", userIds)
                .eq("practice_id", req.practiceId);

        if (specialistsError) throw specialistsError;

        // 4. Create lookup maps.
        const profileMap = new Map(
            (profiles ?? []).map(profile => [
                profile.id,
                profile
            ])
        );

        const specialistMap = new Map(
            (specialists ?? []).map(specialist => [
                specialist.user_id,
                specialist.full_name
            ])
        );

        // 5. Combine membership and identity information.
        const result = members.map(member => {
            const profile = profileMap.get(member.user_id);
            const specialistName = specialistMap.get(member.user_id);

            const profileName = [
                profile?.first_name,
                profile?.last_name
            ].filter(Boolean).join(" ").trim();

            const displayName =
                profileName ||
                specialistName ||
                "Unknown member";

            return {
                ...member,
                first_name: profile?.first_name || "",
                last_name: profile?.last_name || "",
                full_name: specialistName || "",
                display_name: displayName
            };
        });

        return res.json({
            members: result
        });

    } catch (error) {
        console.error("Load conversation members error:", error);

        return res.status(500).json({
            message: "Could not load conversation members."
        });
    }
});


export default router;
