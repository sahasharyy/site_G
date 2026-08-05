import { prisma } from "@/lib/db";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const image = await prisma.productImage.findUnique({ where: { productId: id } });
  if (!image) return new Response("Not found", { status: 404 });

  const body = new Uint8Array(image.data);
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": image.mimeType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Length": String(body.byteLength),
    },
  });
}
