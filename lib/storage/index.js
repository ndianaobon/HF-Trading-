import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { env } from "@/lib/config";
import { randomToken } from "@/lib/security/crypto";
import { AppError } from "@/lib/api/errors";

/** Env values pasted into a hosting panel often carry stray spaces or quotes. */
const clean = (v) => String(v ?? "").trim().replace(/^["']|["']$/g, "").trim();

/**
 * Local upload folder: STORAGE_DIR ("~/…" = the hosting account's home folder),
 * else ./storage. On hosts that replace the app folder on every deploy, point
 * STORAGE_DIR outside it so uploads survive redeploys.
 */
export function localStorageRoot() {
    const dir = clean(env().STORAGE_DIR);
    if (!dir)
        return path.resolve(process.cwd(), "storage");
    return path.resolve(dir.replace(/^~(?=$|[\\/])/, () => homeDir()));
}

/**
 * The hosting account's home folder. Some hosts (e.g. Hostinger's Node.js apps)
 * run the app with HOME unset or "/", so os.homedir() is useless there; the
 * account folder is then taken from the app's path (/home/<account>/…), and as
 * a last resort the folder that contains the app.
 */
export function homeDir() {
    let infoHome = "";
    try {
        infoHome = os.userInfo().homedir;
    }
    catch {
        infoHome = "";
    }
    const usable = (p) => !!p && path.isAbsolute(p) && path.resolve(p) !== path.parse(path.resolve(p)).root;
    for (const candidate of [process.env.HOME, infoHome, os.homedir()]) {
        if (usable(candidate))
            return candidate;
    }
    const account = process.cwd().match(/^(\/home\/[^/]+)/);
    if (account)
        return account[1];
    return path.resolve(process.cwd(), "..");
}

class LocalStorage {
    root = localStorageRoot();

    resolve(key) {
        const full = path.resolve(this.root, key);
        if (!full.startsWith(this.root + path.sep))
            throw new AppError("VALIDATION_ERROR", "Invalid storage key");
        return full;
    }

    async put(key, data) {
        const full = this.resolve(key);
        await mkdir(path.dirname(full), { recursive: true });
        await writeFile(full, data);
    }

    async get(key) {
        return readFile(this.resolve(key));
    }

    async remove(key) {
        await rm(this.resolve(key), { force: true });
    }
}

class SupabaseStorage {
    url = clean(env().SUPABASE_URL).replace(/\/+$/, "");
    bucket = clean(env().SUPABASE_STORAGE_BUCKET) || "harborfinance-private";
    base = `${this.url}/storage/v1/object/${this.bucket}`;
    headers = { Authorization: `Bearer ${clean(env().SUPABASE_SERVICE_ROLE_KEY)}`, apikey: clean(env().SUPABASE_SERVICE_ROLE_KEY) };
    bucketChecked = false;

    async upload(key, data, contentType) {
        return fetch(`${this.base}/${key}`, {
            method: "POST",
            headers: { ...this.headers, "Content-Type": contentType, "x-upsert": "false" },
            body: new Uint8Array(data),
        });
    }

    /** Creates the private bucket if it doesn't exist yet (a missing bucket made every upload fail). */
    async ensureBucket() {
        const res = await fetch(`${this.url}/storage/v1/bucket`, {
            method: "POST",
            headers: { ...this.headers, "Content-Type": "application/json" },
            body: JSON.stringify({ id: this.bucket, name: this.bucket, public: false }),
        });
        if (!res.ok && res.status !== 409) {
            const detail = await res.text().catch(() => "");
            if (!/already exists|Duplicate/i.test(detail))
                throw new Error(`Supabase bucket "${this.bucket}" could not be created (${res.status}): ${detail.slice(0, 300)}`);
        }
        this.bucketChecked = true;
    }

    async put(key, data, contentType) {
        let res = await this.upload(key, data, contentType);
        if (!res.ok) {
            const detail = await res.text().catch(() => "");
            if (!this.bucketChecked && /bucket not found|not_found/i.test(detail)) {
                await this.ensureBucket();
                res = await this.upload(key, data, contentType);
                if (res.ok)
                    return;
                const retry = await res.text().catch(() => "");
                throw new Error(`Supabase storage upload failed (${res.status}): ${retry.slice(0, 300)}`);
            }
            throw new Error(`Supabase storage upload failed (${res.status}): ${detail.slice(0, 300)}`);
        }
    }

    async get(key) {
        const res = await fetch(`${this.base}/${key}`, { headers: this.headers });
        if (!res.ok)
            throw new AppError("NOT_FOUND");
        return Buffer.from(await res.arrayBuffer());
    }

    async remove(key) {
        const res = await fetch(`${this.base}/${key}`, { method: "DELETE", headers: this.headers });
        if (!res.ok && res.status !== 404)
            throw new Error(`Supabase storage delete failed (${res.status})`);
    }
}

/**
 * Local storage that still serves (and deletes) files uploaded to Supabase
 * before the switch: reads fall back to Supabase when a key isn't on disk.
 */
class LocalWithSupabaseFallback extends LocalStorage {
    legacy = new SupabaseStorage();

    async get(key) {
        try {
            return await super.get(key);
        }
        catch (err) {
            if (err?.code !== "ENOENT")
                throw err;
            return this.legacy.get(key);
        }
    }

    async remove(key) {
        await super.remove(key);
        await this.legacy.remove(key).catch(() => {});
    }
}

let provider = null;
export function storage() {
    if (!provider) {
        const supabaseReady = !!(clean(env().SUPABASE_URL) && clean(env().SUPABASE_SERVICE_ROLE_KEY));
        if (env().STORAGE_PROVIDER === "supabase") {
            if (!supabaseReady)
                throw new Error("Supabase storage is not configured");
            provider = new SupabaseStorage();
        }
        else {
            provider = supabaseReady ? new LocalWithSupabaseFallback() : new LocalStorage();
        }
    }
    return provider;
}

export const ALLOWED_UPLOAD_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
};
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/**
 * True for a non-empty file part from request.formData(). Duck-typed because
 * the global `File` class doesn't exist on Node 18.
 */
export function isUploadedFile(v) {
    return !!v && typeof v === "object" && typeof v.arrayBuffer === "function" && typeof v.size === "number" && v.size > 0;
}

/** Deletes stored files; missing files and storage errors are ignored (best effort cleanup). */
export async function removeUploads(keys) {
    await Promise.all(keys.filter(Boolean).map((key) => storage().remove(key).catch(() => {})));
}

/**
 * Validates size and type, then stores. The type comes from the file's content
 * (magic bytes), not the browser-supplied MIME type: phones and in-app browsers
 * often send "image/jpg", "application/octet-stream" or no type at all.
 */
export async function storeUpload(prefix, file) {
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
        throw new AppError("VALIDATION_ERROR", "Files must be between 1 byte and 8 MB.");
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const type = sniffType(buf);
    if (!type) {
        throw new AppError("VALIDATION_ERROR", isHeic(buf)
            ? "HEIC photos aren't supported. Please send the picture as JPG or PNG (or take a screenshot of it)."
            : "Only JPG, PNG, WEBP or PDF files are accepted.");
    }
    const ext = ALLOWED_UPLOAD_TYPES[type];
    const key = `${prefix}/${Date.now()}-${randomToken(8)}.${ext}`;
    try {
        await storage().put(key, buf, type);
    }
    catch (err) {
        console.error(`[storage] upload of ${key} failed:`, err);
        throw new AppError("UPLOAD_FAILED");
    }
    return { key, name: (file.name || `upload.${ext}`).slice(0, 200), size: file.size, type };
}

/** The allowed MIME type matching the file's leading bytes, or null. */
function sniffType(buf) {
    const hex = buf.subarray(0, 12).toString("hex");
    if (hex.startsWith("ffd8ff"))
        return "image/jpeg";
    if (hex.startsWith("89504e470d0a1a0a"))
        return "image/png";
    if (hex.startsWith("52494646") && buf.subarray(8, 12).toString() === "WEBP")
        return "image/webp";
    if (buf.subarray(0, 5).toString() === "%PDF-")
        return "application/pdf";
    return null;
}

function isHeic(buf) {
    return buf.subarray(4, 8).toString() === "ftyp" && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(buf.subarray(8, 12).toString());
}

