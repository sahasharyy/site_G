/**
 * Standard relation include for products. The image relation selects only its
 * metadata (never the `data` blob) so listing queries stay light — image bytes
 * are streamed on demand by /api/images/[id].
 */
export const productInclude = {
  specs: true,
  finishes: true,
  reviews: true,
  image: { select: { updatedAt: true } },
} as const;
