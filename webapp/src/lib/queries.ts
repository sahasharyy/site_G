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
  // Curated related products — ids only; the client resolves them from the
  // catalog it already holds, so this stays cheap on listing queries.
  links: { select: { relatedId: true, order: true }, orderBy: { order: "asc" } },
} as const;
