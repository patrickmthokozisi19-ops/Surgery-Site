
import { supabase } from "../config/supabase.js";

export async function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Authentication required."
        });
    }

    const token = authHeader.slice(7).trim();

    try {
        const { data, error } = await supabase.auth.getUser(token);

        if (error || !data.user) {
            console.error("Token verification failed:", {
                message: error?.message,
                status: error?.status,
                code: error?.code,
                hasUser: !!data?.user
            });

            return res.status(401).json({
                message: "Invalid or expired access token."
            });
        }

        req.user = data.user;
        req.accessToken = token;

        next();

    } catch (error) {
        console.error("Authentication middleware error:", error);

        return res.status(500).json({
            message: "Authentication could not be verified."
        });
    }
}
