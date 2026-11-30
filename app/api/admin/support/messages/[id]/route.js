import { z } from "zod";
import { route } from "@/lib/api/route";
import { deleteMessage, editStaffMessage } from "@/lib/services/support";

/** Edit a support reply (staff messages only; the original is kept in the audit log). */
export const PATCH = route({ admin: "support.reply", body: z.object({ body: z.string().trim().min(1).max(5000) }) }, async ({ session, params, body, ip }) =>
  editStaffMessage(params.id, body.body, { id: session.user.id, email: session.user.email, ip }),
);

/** Delete any message (customer or staff) and its files; recorded in the audit log. */
export const DELETE = route({ admin: "support.reply" }, async ({ session, params, ip }) =>
  deleteMessage(params.id, { id: session.user.id, email: session.user.email, ip, isStaff: true }),
);
