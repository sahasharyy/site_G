/**
 * Turning a Media row into what an `<img>` needs (E1).
 *
 * The rule that matters: **srcset is emitted only for derivatives that exist**.
 * Until the mirror has run — and it will not run before the legal question
 * about the manufacturer's photography is answered — every media row points at
 * the manufacturer's own URL, and this returns exactly that. A srcset naming
 * files that were never generated would turn a working image into a broken one
 * on every device whose width picked a missing variant.
 */

import { derivativeKey } from "./derivatives";

export interface MediaRow {
  url: string;
  storageKey: string | null;
  mirroredAt: Date | null;
  width: number | null;
  height: number | null;
  variants: number[];
}

export interface ImageSource {
  /** Always present, always something that resolves. */
  src: string;
  /** Null when there is nothing to choose between. */
  srcSet: string | null;
  width: number | null;
  height: number | null;
  /** True when serving the manufacturer's file rather than our own. */
  external: boolean;
}

/** Where mirrored objects are publicly readable — the CDN, in production. */
export function mediaPublicBase(): string {
  return (process.env.MEDIA_CDN_URL ?? "/media").replace(/\/$/, "");
}

export function mediaUrl(key: string): string {
  return `${mediaPublicBase()}/${key}`;
}

/** `sizes` is the caller's business: only the page knows how wide it draws. */
export function imageSource(media: MediaRow): ImageSource {
  const mirrored = media.mirroredAt !== null && media.variants.length > 0;
  if (!mirrored) {
    return { src: media.url, srcSet: null, width: media.width, height: media.height, external: true };
  }
  const widths = [...media.variants].sort((a, b) => a - b);
  return {
    // The largest as the fallback: a browser ignoring srcset gets a usable
    // image rather than a thumbnail stretched across the page.
    src: mediaUrl(derivativeKey(media.url, widths[widths.length - 1])),
    srcSet: widths.map((w) => `${mediaUrl(derivativeKey(media.url, w))} ${w}w`).join(", "),
    width: media.width,
    height: media.height,
    external: false,
  };
}
