/**
 * A mirrored image, end to end (E1).
 *
 * A real image through the real pipeline, written with the local driver,
 * attached to a real product — then checking what the browser is actually
 * handed: a srcset of WebP derivatives, each of which resolves to genuine WebP
 * bytes over HTTP. That last part is the one worth having: srcset is a promise
 * about files that exist, and a test that only read the HTML would pass just as
 * happily with every derivative missing.
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { PrismaClient } from "../../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { processImage, derivativeKey } from "../../src/lib/media/derivatives";
import { LocalMediaStorage, LOCAL_MEDIA_DIR } from "../../src/lib/media/storage";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const SOURCE_URL = `https://supplier.example/e2e-${Date.now()}.png`;

let prisma: PrismaClient;
let mediaId: string | null = null;

before(async () => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
});

after(async () => {
  if (mediaId) await prisma.media.delete({ where: { id: mediaId } }).catch(() => {});
  for (const w of [400, 800, 1200, 1600]) {
    await rm(`${LOCAL_MEDIA_DIR}/${derivativeKey(SOURCE_URL, w)}`, { force: true }).catch(() => {});
  }
  await prisma?.$disconnect();
});

describe("a mirrored image reaches the browser as WebP", () => {
  test("the product page offers a srcset and every entry resolves", async () => {
    const product = await prisma.product.findFirst({ where: { isPublished: true }, select: { id: true, slug: true } });
    assert.ok(product, "no published product to attach an image to");

    const { default: sharp } = await import("sharp");
    const source = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 12, g: 74, b: 110 } } }).png().toBuffer();
    const processed = await processImage(SOURCE_URL, source, "image/png");
    const storage = new LocalMediaStorage();
    for (const d of processed.derivatives) await storage.put(d.key, d.body, d.contentType);

    const media = await prisma.media.create({
      data: {
        productId: product.id,
        url: SOURCE_URL,
        sortOrder: 0, // first, so it is the main photo
        type: "PHOTO",
        storageKey: processed.originalKey,
        mirroredAt: new Date(),
        width: processed.width,
        height: processed.height,
        variants: processed.derivatives.map((d) => d.width),
      },
    });
    mediaId = media.id;

    const html = await (await fetch(`${BASE}/uk/product/${product.slug}`)).text();
    const m = html.match(/srcSet="([^"]+)"|srcset="([^"]+)"/i);
    assert.ok(m, "the product page emitted no srcset for a mirrored image");
    const value = (m[1] ?? m[2]).replace(/&amp;/g, "&");
    for (const w of processed.derivatives.map((d) => d.width)) assert.ok(value.includes(`${w}w`), `missing ${w}w`);

    const urls = value.split(",").map((p) => p.trim().split(/\s+/)[0]);
    assert.ok(urls.length >= 3, `expected several candidates, got ${urls.length}`);
    for (const url of urls) {
      const response = await fetch(new URL(url, BASE));
      assert.equal(response.status, 200, `${url} did not resolve`);
      assert.equal(response.headers.get("content-type"), "image/webp", `${url} was not WebP`);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF");
      assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP");
    }
  });

  test("an un-mirrored image still renders, from the manufacturer's URL", async () => {
    // The whole catalogue's state until the legal question is answered.
    const product = await prisma.product.findFirst({
      where: { isPublished: true, media: { some: { mirroredAt: null, type: "PHOTO" } } },
      select: { slug: true, media: { where: { mirroredAt: null, type: "PHOTO" }, take: 1 } },
    });
    assert.ok(product, "the fixtures carry no un-mirrored photo to check");
    const html = await (await fetch(`${BASE}/uk/product/${product.slug}`)).text();
    assert.ok(html.includes(product.media[0].url), "an un-mirrored image lost its original URL");
  });

  test("the media route refuses a path that climbs out of the directory", async () => {
    for (const attempt of ["/media/../../../etc/passwd", "/media/..%2f..%2fetc%2fpasswd"]) {
      const response = await fetch(`${BASE}${attempt}`, { redirect: "manual" });
      assert.ok(response.status >= 400, `${attempt} returned ${response.status}`);
    }
  });
});
