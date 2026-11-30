import { NextResponse } from "next/server";
import { LocalMediaStorage } from "@/lib/media/storage";

export const dynamic = "force-dynamic";

/**
 * Serves mirrored media when the local driver is in use (E1).
 *
 * In production a CDN fronts an object store and this route is never reached.
 * It exists so development and the tests exercise the same code path as
 * production rather than a stub. Not under `public/`: files written at runtime
 * into a statically served directory are cached by path with no way to reason
 * about them, and `public/` is baked into the Docker image at build time.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const { key } = await ctx.params;
  const path = key.join("/");
  try {
    const body = await new LocalMediaStorage().read(path);
    return new NextResponse(new Uint8Array(body), {
      headers: {
        "content-type": contentTypeFor(path),
        // Content-addressed: the name changes when the bytes do.
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    // Includes an unsafe-key rejection, which should read as "no such file".
    return new NextResponse("Not found", { status: 404 });
  }
}

function contentTypeFor(path: string): string {
  switch (path.split(".").pop()?.toLowerCase()) {
    case "webp": return "image/webp";
    case "jpg":
    case "jpeg": return "image/jpeg";
    case "png": return "image/png";
    case "gif": return "image/gif";
    case "avif": return "image/avif";
    default: return "application/octet-stream";
  }
}
