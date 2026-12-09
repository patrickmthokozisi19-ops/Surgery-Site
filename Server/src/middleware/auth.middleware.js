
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

        if (error) {
            // Supabase/network unavailable: do not classify as invalid token.
            if (
                error.status === 0 ||
                error.message?.toLowerCase().includes("fetch failed")
            ) {
                console.error("Supabase authentication service unavailable:", {
                    message: error.message,
                    status: error.status
                });

                return res.status(503).json({
                    message: "Authentication service temporarily unavailable. Please try again."
                });
            }

            console.error("Token verification failed:", {
                message: error.message,
                status: error.status,
                code: error.code
            });

            return res.status(401).json({
                message: "Invalid or expired access token."
            });
        }

        if (!data.user) {
            return res.status(401).json({
                message: "Invalid or expired access token."
            });
        }

        req.user = data.user;
        req.accessToken = token;

        return next();

    } catch (error) {
        console.error("Authentication middleware error:", error);

        return res.status(503).json({
            message: "Authentication service temporarily unavailable. Please try again."
        });
    }
}
