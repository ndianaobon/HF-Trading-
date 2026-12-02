// Prepares user-picked files for upload. Phone photos are often HEIC (iPhone),
// larger than the 8 MB limit, or labelled with an odd MIME type; images that
// the server wouldn't accept as-is are re-encoded to JPEG in the browser.

export const MAX_UPLOAD = 8 * 1024 * 1024;
export const UPLOAD_ACCEPT = "image/*,application/pdf";

const PASS_THROUGH = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const MAX_SIDE = 2560;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    img.src = url;
  });
}

async function toJpeg(file) {
  const { img, url } = await loadImage(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.85, 0.7, 0.55]) {
      const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", q));
      if (blob && blob.size <= MAX_UPLOAD) {
        const name = (file.name || "photo").replace(/\.[^.]*$/, "") + ".jpg";
        return new File([blob], name, { type: "image/jpeg" });
      }
    }
    throw new Error("too-large");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const isImage = (f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name || "");

/**
 * Returns an upload-ready File, or throws an Error with a user-facing message.
 * Accepted JPG/PNG/WEBP/PDF files under 8 MB are returned unchanged.
 */
export async function prepareUpload(file) {
  const type = file.type === "image/jpg" ? "image/jpeg" : file.type;
  const unlabelled = !type || type === "application/octet-stream";
  // The server identifies the real type from the content, so unlabelled files can go as-is.
  if ((PASS_THROUGH.has(type) || (unlabelled && !isImage(file))) && file.size <= MAX_UPLOAD) return file;
  if (type === "application/pdf") throw new Error(`${file.name} is larger than 8 MB.`);
  if (!isImage(file) && !unlabelled) throw new Error(`${file.name}: only photos (JPG, PNG, WEBP) or PDF files can be attached.`);
  try {
    return await toJpeg(file);
  } catch {
    throw new Error(`${file.name} couldn't be read. Please send it as a JPG or PNG, or take a screenshot of it.`);
  }
}

/** prepareUpload for several files; throws on the first unusable one. */
export const prepareUploads = (files) => Promise.all(Array.from(files, prepareUpload));
