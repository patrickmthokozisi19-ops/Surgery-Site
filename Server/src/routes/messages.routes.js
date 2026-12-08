
import express from "express";

import { requireAuth } from "../middleware/auth.middleware.js";
import { requirePracticeMembership } from "../middleware/membership.middleware.js";

const router = express.Router();

router.use(requireAuth, requirePracticeMembership);

// POST /api/messages
// Create a direct or group conversation.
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
            (typeof name !== "string" ||
                !name.trim() ||
                name.trim().length > 100)
        ) {
            return res.status(400).json({
                message: "Group name must contain 1 to 100 characters."
            });
        }

        if (conversation_type === "direct" && member_ids.length !== 1) {
            return res.status(400).json({
                message: "A direct conversation requires one other participant."
            });
        }
console.log("MESSAGE AUTH CHECK:", {
    userId: req.user.id,
    practiceId: req.practiceId,
    memberIds: member_ids
});
        const { data: conversationId, error } =
            await req.userSupabase.rpc("create_pweb_conversation", {
                p_practice_id: req.practiceId,
                p_conversation_type: conversation_type,
                p_member_ids: member_ids,
                p_name: conversation_type === "group" ? name.trim() : null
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
/*=================================================================================*/ 
const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validUUID(value) {
    return typeof value === "string" && UUID_REGEX.test(value);
}

// GET /api/messages
// List conversations available to the signed-in user.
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

        return res.json({ conversations: data ?? [] });

    } catch (error) {
        console.error("List conversations error:", error);

        return res.status(500).json({
            message: "Could not load conversations."
        });
    }
});


// GET /api/messages/:id/messages
// Load the latest 50 messages in a conversation.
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


// POST /api/messages/:id/messages
// Send a message as the authenticated conversation member.
router.post("/:id/messages", async (req, res) => {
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
                message: "Message cannot be empty."
            });
        }

        if (body.trim().length > 10000) {
            return res.status(400).json({
                message: "Message exceeds the 10,000-character limit."
            });
        }

        // Find the sender's active membership in this conversation.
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

        const { data: message, error } = await req.userSupabase
            .from("messages")
            .insert({
                practice_id: req.practiceId,
                conversation_id: conversationId,
                sender_id: req.user.id,
                sender_membership_id: membership.id,
                body: body.trim()
            })
            .select(`
                id,
                conversation_id,
                sender_id,
                body,
                created_at
            `)
            .single();

        if (error) throw error;

        return res.status(201).json({ message });

    } catch (error) {
        console.error("Send message error:", error);

        return res.status(500).json({
            message: "Could not send message."
        });
    }
});


// GET /api/messages/:id/members
// List active participants in a conversation.

router.get("/:id/members", async (req, res) => {
    try {
        const conversationId = req.params.id;

        if (!validUUID(conversationId)) {
            return res.status(400).json({
                message: "Invalid conversation ID."
            });
        }

        const { data: members, error: membersError } =
            await req.userSupabase
                .from("conversation_members")
                .select("id, user_id, joined_at")
                .eq("practice_id", req.practiceId)
                .eq("conversation_id", conversationId)
                .is("left_at", null)
                .order("joined_at", { ascending: true });

        if (membersError) throw membersError;

        const userIds = [...new Set(
            (members || []).map(member => member.user_id)
        )];

        if (userIds.length === 0) {
            return res.json({ members: [] });
        }

        const { data: profiles, error: profilesError } =
            await req.userSupabase
                .from("profiles")
                .select("id, first_name, last_name")
                .in("id", userIds);

        if (profilesError) throw profilesError;

        const profileMap = new Map(
            (profiles || []).map(profile => [
                profile.id,
                profile
            ])
        );

        const result = members.map(member => {
            const profile = profileMap.get(member.user_id);

            return {
                ...member,
                first_name: profile?.first_name || "",
                last_name: profile?.last_name || ""
            };
        });

        return res.json({ members: result });

    } catch (error) {
        console.error("Load conversation members error:", error);

        return res.status(500).json({
            message: "Could not load conversation members."
        });
    }
});


export default router;
