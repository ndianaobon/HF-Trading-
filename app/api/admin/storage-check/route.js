import { route } from "@/lib/api/route";
import { env } from "@/lib/config";
import os from "node:os";
import { homeDir, localStorageRoot, storage } from "@/lib/storage";

// 1x1 PNG
const PROBE = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8ffff3f0005fe02fea7d6a4510000000049454e44ae426082", "hex");

/**
 * Admin diagnostic for file uploads: writes, reads back and deletes a tiny file
 * in the configured storage and reports the exact error of the first failing step.
 * Open /api/admin/storage-check while signed in as an admin.
 */
export const GET = route({ admin: "settings.manage" }, async () => {
  const key = `support/storage-check/probe-${Date.now()}.png`;
  const result = {
    provider: env().STORAGE_PROVIDER,
    bucket: env().STORAGE_PROVIDER === "supabase" ? env().SUPABASE_STORAGE_BUCKET : null,
    folder: env().STORAGE_PROVIDER === "local" ? localStorageRoot() : null,
    appFolder: process.cwd(),
    home: { detected: homeDir(), HOME: process.env.HOME ?? null, osHomedir: os.homedir() },
    supabaseUrlSet: !!env().SUPABASE_URL,
    serviceKeySet: !!env().SUPABASE_SERVICE_ROLE_KEY,
    node: process.version,
    globalFile: typeof globalThis.File === "function",
    steps: {},
  };
  const step = async (name, fn) => {
    try {
      await fn();
      result.steps[name] = "ok";
      return true;
    } catch (err) {
      result.steps[name] = `FAILED: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
      return false;
    }
  };
  (await step("init", async () => storage())) &&
    (await step("write", () => storage().put(key, PROBE, "image/png"))) &&
    (await step("read", async () => {
      const data = await storage().get(key);
      if (data.length !== PROBE.length) throw new Error(`read back ${data.length} bytes, expected ${PROBE.length}`);
    })) &&
    (await step("delete", () => storage().remove(key)));
  result.ok = Object.values(result.steps).every((s) => s === "ok") && Object.keys(result.steps).length === 4;
  return result;
});
