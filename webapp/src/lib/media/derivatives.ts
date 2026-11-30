/**
 * Turning one source image into the files the storefront serves (E1).
 *
 * **Widths are fixed, not arbitrary.** A closed set means the CDN caches a
 * known number of objects and nobody can make us render an image at 4 001
 * pixels by asking for it.
 *
 * **Never upscale.** A 500 px source asked for at 1200 would produce a larger
 * file that looks worse; that derivative is simply not generated, and srcset
 * offers only the widths that exist.
 *
 * **Keys are content-addressed** from the source URL and width, so re-running
 * the mirror is idempotent, a changed source produces a new key rather than a
 * stale cache, and nothing has to be invalidated at the CDN.
 */

import { createHash } from "node:crypto";

/** The widths a derivative is generated at. */
export const WIDTHS = [400, 800, 1200, 1600] as const;

/** WebP quality: where artefacts stop being visible on product photography. */
const QUALITY = 82;

export interface Derivative {
  width: number;
  key: string;
  body: Buffer;
  contentType: "image/webp";
}

export interface ProcessedImage {
  width: number;
  height: number;
  /** The untouched original, kept so derivatives can be rebuilt. */
  originalKey: string;
  originalBody: Buffer;
  originalContentType: string;
  derivatives: Derivative[];
}

/** Twelve hex chars of SHA-256: far below collision concern for ~8 000 images. */
export function mediaKeyPrefix(sourceUrl: string): string {
  return createHash("sha256").update(sourceUrl).digest("hex").slice(0, 12);
}

export function derivativeKey(sourceUrl: string, width: number): string {
  return `media/${mediaKeyPrefix(sourceUrl)}/w${width}.webp`;
}

export function originalKey(sourceUrl: string, extension: string): string {
  const ext = extension.replace(/^\./, "").toLowerCase() || "bin";
  return `media/${mediaKeyPrefix(sourceUrl)}/original.${ext}`;
}

/** The extension to keep an original under, from its content type or URL. */
export function extensionFor(contentType: string | null, sourceUrl: string): string {
  const fromType: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
  };
  const type = contentType?.split(";")[0].trim().toLowerCase();
  if (type && fromType[type]) return fromType[type];
  const fromUrl = sourceUrl.split("?")[0].split("#")[0].match(/\.([a-z0-9]{2,5})$/i)?.[1];
  return (fromUrl ?? "bin").toLowerCase();
}

/**
 * Generate every derivative for one image.
 *
 * `sharp` is imported here rather than at module scope, so the storefront —
 * which references these types but never processes an image — does not pull a
 * native binary into its bundle.
 */
export async function processImage(
  sourceUrl: string,
  body: Buffer,
  contentType: string | null
): Promise<ProcessedImage> {
  const { default: sharp } = await import("sharp");
  const meta = await sharp(body, { failOn: "error" }).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width === 0 || height === 0) {
    throw new Error(`Could not read the dimensions of ${sourceUrl} — is it an image?`);
  }

  const encode = (target?: number) => {
    let pipeline = sharp(body, { failOn: "error" }).rotate(); // EXIF orientation first, or portraits come out sideways
    if (target) pipeline = pipeline.resize({ width: target, withoutEnlargement: true });
    return pipeline.webp({ quality: QUALITY }).toBuffer();
  };

  const derivatives: Derivative[] = [];
  for (const target of WIDTHS) {
    if (target > width) continue; // never upscale
    derivatives.push({ width: target, key: derivativeKey(sourceUrl, target), body: await encode(target), contentType: "image/webp" });
  }
  // A source narrower than every width still deserves one WebP.
  if (derivatives.length === 0) {
    derivatives.push({ width, key: derivativeKey(sourceUrl, width), body: await encode(), contentType: "image/webp" });
  }

  return {
    width,
    height,
    originalKey: originalKey(sourceUrl, extensionFor(contentType, sourceUrl)),
    originalBody: body,
    originalContentType: contentType ?? "application/octet-stream",
    derivatives,
  };
}
