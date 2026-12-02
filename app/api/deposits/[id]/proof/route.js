import { route } from "@/lib/api/route";
import { AppError } from "@/lib/api/errors";
import { isUploadedFile } from "@/lib/storage";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { attachDepositProof } from "@/lib/payments/deposit-service";

/** Adds or replaces the payment screenshot (`proof`, multipart) on a pending deposit. */
export const POST = route({ auth: "verified", rateLimit: RATE_LIMITS.money }, async ({ session, params, req }) => {
  let form;
  try {
    form = await req.formData();
  } catch {
    throw new AppError("VALIDATION_ERROR", "Invalid upload.");
  }
  const file = form.get("proof");
  if (!isUploadedFile(file)) throw new AppError("VALIDATION_ERROR", "Choose a screenshot to upload.");
  return attachDepositProof(session.user.id, params.id, file);
});
