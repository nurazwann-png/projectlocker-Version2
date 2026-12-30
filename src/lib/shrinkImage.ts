/**
 * Makes a smaller copy of a photo in the browser before it is uploaded, so a 5 MB phone photo
 * becomes a few hundred KB that still looks sharp full screen. Respects the photo's rotation
 * (EXIF). Animated GIFs are left alone.
 */
export const PHOTO_EDGE = 1600; // longest side of the stored photo
export const THUMB_EDGE = 480; // longest side of the thumbnail used on cards and strips

export function canShrink(type: string) {
  return ["image/jpeg", "image/png", "image/webp"].includes(type);
}

async function encode(bitmap: ImageBitmap, edge: number, quality: number): Promise<Blob | null> {
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", quality));
  // Browsers without WebP encoding hand back a PNG; use JPEG instead
  if (out && out.type === "image/webp") return out;
  return new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
}

const rename = (name: string, type: string) => name.replace(/\.[^.]+$/, "") + (type === "image/webp" ? ".webp" : ".jpg");

/** Returns the photo to store (smaller, unless the original already is) and a thumbnail. */
export async function shrinkImage(file: File): Promise<{ photo: File; thumb: File | null }> {
  if (!canShrink(file.type) || typeof createImageBitmap !== "function") return { photo: file, thumb: null };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { photo: file, thumb: null };
  }
  try {
    const [big, small] = await Promise.all([encode(bitmap, PHOTO_EDGE, 0.85), encode(bitmap, THUMB_EDGE, 0.78)]);
    const photo = big && big.size < file.size ? new File([big], rename(file.name, big.type), { type: big.type }) : file;
    const thumb = small ? new File([small], rename(file.name, small.type).replace(/(\.\w+)$/, "-thumb$1"), { type: small.type }) : null;
    return { photo, thumb };
  } finally {
    bitmap.close();
  }
}
