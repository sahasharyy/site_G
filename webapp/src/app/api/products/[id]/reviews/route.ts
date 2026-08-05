import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;

  const product = await prisma.product.findUnique({ where: { id }, select: { id: true } });
  if (!product) return NextResponse.json({ error: "not_found" }, { status: 404 });

  let body: { author?: unknown; rating?: unknown; text?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const author = String(body.author ?? "").trim().slice(0, 60);
  const text = String(body.text ?? "").trim().slice(0, 1000);
  const rating = Math.round(Number(body.rating));

  if (!author) return NextResponse.json({ error: "Please add your name" }, { status: 400 });
  if (!text) return NextResponse.json({ error: "Please write a review" }, { status: 400 });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: "Rating must be 1–5 stars" }, { status: 400 });
  }

  // Customer reviews are written in one language; store the same text in both
  // columns so the review renders regardless of the active UI language.
  const review = await prisma.review.create({
    data: { productId: id, author, rating, textUa: text, textEn: text },
  });

  return NextResponse.json({
    review: { id: review.id, author: review.author, rating: review.rating, textUa: review.textUa, textEn: review.textEn },
  });
}
