import { route } from "@/lib/api/route";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { deleteMessage } from "@/lib/services/support";

/** Customers can delete their own support / live chat messages. */
export const DELETE = route({ auth: "user", rateLimit: RATE_LIMITS.support }, async ({ session, params, ip }) =>
  deleteMessage(params.id, { id: session.user.id, email: session.user.email, ip, isStaff: false }),
);
