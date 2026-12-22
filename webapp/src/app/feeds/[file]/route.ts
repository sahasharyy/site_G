import { feedItems, renderFeed, type FeedTarget } from "@/lib/marketing/feed";
import { feedsEnabled } from "@/lib/marketing/config";
import { localePath, type Locale } from "@/lib/locale";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * A finished feed is kept for ten minutes. At 4 000 positions building one is
 * 3 MB and a third of a second of the app's only thread, and the address is
 * public: asked for in a loop, it would slow the shop down for everyone. The
 * platforms fetch once a day. The promise is kept, not the text, so requests
 * that arrive together share one build.
 */
const KEEP_MS = 10 * 60_000;
const built = new Map<string, { xml: Promise<string>; until: number }>();

async function build(target: FeedTarget, locale: Locale): Promise<string> {
  const { items } = await feedItems(locale);
  return renderFeed(items, target, {
    title: "Geberit — Саніка Комплекс",
    link: `${siteUrl()}${localePath(locale)}`,
    now: new Date(),
  });
}

/**
 * `/feeds/google-uk.xml`, `/feeds/meta-uk.xml` — and `-en`, `-ru`.
 *
 * Off (404) unless PRODUCT_FEEDS=on. The feed hands the manufacturer's
 * photographs to an advertising platform, and whether the shop may use them so
 * is the open legal question of roadmap §2.1: switching it on is a decision.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ file: string }> }): Promise<Response> {
  const match = (await ctx.params).file.match(/^(google|meta)-(uk|en|ru)\.xml$/);
  if (!match || !feedsEnabled()) return new Response("Not found\n", { status: 404 });
  const [key, target, locale] = match as unknown as [string, FeedTarget, Locale];

  let kept = built.get(key);
  if (!kept || kept.until <= Date.now()) {
    kept = { xml: build(target, locale), until: Date.now() + KEEP_MS };
    built.set(key, kept);
    // A failed build is not worth ten minutes.
    kept.xml.catch(() => built.delete(key));
  }
  const xml = await kept.xml;
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      // For the platforms, not for search results.
      "X-Robots-Tag": "noindex",
    },
  });
}
