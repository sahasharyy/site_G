/**
 * C4 verification: walk a set of typical URLs on the running site and check
 * that the `robots` meta tag and the `canonical` link say what the policy table
 * in CLAUDE.md requires.
 *
 *   npm run check:indexing            # against http://127.0.0.1:3000
 *   E2E_BASE_URL=https://… npm run check:indexing
 *
 * The expectations below are written out **literally** rather than computed by
 * calling `indexingFor`. A checker that asked the policy what the policy thinks
 * would pass with the policy broken; the point of this script is to be a second
 * opinion, so the table from CLAUDE.md is transcribed here by hand and the two
 * have to agree.
 *
 * Exits non-zero on the first disagreement, listing all of them.
 */

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

// A category and a collection that exist in the seeded catalogue.
const CAT = "/uk/category/zmyvni-klavishi";
const CATALOG = "/uk/catalog";

interface Expectation {
  /** Path, with query string, relative to the origin. */
  url: string;
  /** What CLAUDE.md's table says this row must be. */
  index: boolean;
  follow: boolean;
  /** Expected canonical, as a path. */
  canonical: string;
  /**
   * The row is about a page beyond the first. When the test catalogue is too
   * small for that page to exist, the URL must redirect to the last page,
   * every other parameter kept (QA M5) — an empty page is never served. The
   * row's meta tags are then covered by test/seo-indexing.test.ts.
   */
  paged?: boolean;
  /** The row of the table being checked, for the failure message. */
  rule: string;
}

const EXPECTATIONS: Expectation[] = [
  // ── Категорія без параметрів → index, follow ───────────────────────────────
  { url: CAT, index: true, follow: true, canonical: CAT, rule: "category, no parameters" },
  { url: CATALOG, index: true, follow: true, canonical: CATALOG, rule: "catalogue root" },
  { url: "/en/category/zmyvni-klavishi", index: true, follow: true,
    canonical: "/en/category/zmyvni-klavishi", rule: "the policy is the same in every locale" },
  { url: "/ru/category/zmyvni-klavishi", index: true, follow: true,
    canonical: "/ru/category/zmyvni-klavishi", rule: "the policy is the same in every locale" },

  // ── Категорія + один фасет із білого списку → index, follow ────────────────
  { url: `${CAT}?collection=Sigma`, index: true, follow: true,
    canonical: `${CAT}?collection=Sigma`, rule: "one white-listed facet (collection)" },
  { url: `${CAT}?color=хром`, index: true, follow: true,
    canonical: `${CAT}?color=хром`, rule: "one white-listed facet (color)" },

  // ── Дві і більше фасетних комбінацій → noindex, follow ─────────────────────
  { url: `${CAT}?collection=Sigma&color=хром`, index: false, follow: true,
    canonical: `${CAT}?collection=Sigma&color=хром`, rule: "two facets" },
  { url: `${CAT}?color=хром&color=білий`, index: false, follow: true,
    canonical: `${CAT}?color=хром&color=білий`, rule: "two values of one facet is still two combinations" },
  { url: `${CAT}?material=Пластик`, index: false, follow: true,
    canonical: `${CAT}?material=Пластик`, rule: "a facet off the white list, even alone" },

  // ── Будь-яке ?sort= → noindex, follow, канонікал на категорію ──────────────
  { url: `${CAT}?sort=price_asc`, index: false, follow: true,
    canonical: CAT, rule: "?sort= canonicalises to the category" },
  { url: `${CAT}?sort=name`, index: false, follow: true,
    canonical: CAT, rule: "?sort= canonicalises to the category" },
  { url: `${CAT}?collection=Sigma&sort=price_desc`, index: false, follow: true,
    canonical: CAT, rule: "?sort= wins over an otherwise indexable facet" },
  { url: `${CAT}?page=2&sort=price_asc`, index: false, follow: true, paged: true,
    canonical: CAT, rule: "?sort= wins over pagination" },

  // ── Пагінація → index, follow, самоканонікал ───────────────────────────────
  { url: `${CAT}?page=2`, index: true, follow: true, paged: true,
    canonical: `${CAT}?page=2`, rule: "pagination is self-canonical, not folded onto page 1" },
  { url: `${CAT}?collection=Sigma&page=3`, index: true, follow: true, paged: true,
    canonical: `${CAT}?collection=Sigma&page=3`, rule: "a white-listed facet paginates and stays indexable" },

  // ── Ціновий діапазон, наявність → noindex, follow ──────────────────────────
  { url: `${CAT}?pmin=100`, index: false, follow: true,
    canonical: `${CAT}?pmin=100`, rule: "price range" },
  { url: `${CAT}?pmin=100&pmax=500`, index: false, follow: true,
    canonical: `${CAT}?pmin=100&pmax=500`, rule: "price range" },
  { url: `${CAT}?instock=1`, index: false, follow: true,
    canonical: `${CAT}?instock=1`, rule: "availability" },

  // ── /search → noindex, follow ─────────────────────────────────────────────
  // A query on this site is carried as ?q= on the catalogue; that is the search
  // results page the table means.
  { url: `${CATALOG}?q=sigma`, index: false, follow: true,
    canonical: `${CATALOG}?q=sigma`, rule: "search results" },
  { url: `${CAT}?q=115770`, index: false, follow: true,
    canonical: `${CAT}?q=115770`, rule: "a query inside a category is still a search" },

  // ── Normalisation: a default spelled out is not a second page ──────────────
  { url: `${CAT}?sort=relevance`, index: true, follow: true,
    canonical: CAT, rule: "the default sort written out canonicalises to the bare category" },
  { url: `${CAT}?page=1`, index: true, follow: true,
    canonical: CAT, rule: "page=1 canonicalises to the bare category" },
];

/**
 * Compare two URLs as addresses rather than as strings: percent-encoding and
 * parameter order are not differences a crawler sees, and writing the
 * expectations pre-encoded would make this table unreadable.
 */
function sameAddress(a: string, b: string): boolean {
  const parse = (u: string) => {
    const [path, qs = ""] = u.split("?");
    const params = [...new URLSearchParams(qs)].map(([k, v]) => `${k}=${v}`).sort();
    return `${decodeURIComponent(path)}?${params.join("&")}`;
  };
  return parse(a) === parse(b);
}

function robotsFrom(html: string): { index: boolean; follow: boolean } | null {
  const meta = html.match(/<meta[^>]*name="robots"[^>]*>/i);
  if (!meta) {
    // No robots meta at all is Google's default, which is index,follow.
    return { index: true, follow: true };
  }
  const content = meta[0].match(/content="([^"]*)"/i)?.[1]?.toLowerCase() ?? "";
  return { index: !content.includes("noindex"), follow: !content.includes("nofollow") };
}

/**
 * Strip the origin off an absolute URL, whichever origin it carries.
 *
 * The site emits SITE_URL, which need not be the host the checker fetched —
 * `localhost` versus `127.0.0.1` is the everyday case. Comparing the string
 * prefix instead made the checker report every sitemap entry as belonging to
 * another locale.
 */
function toPath(url: string): string {
  try {
    const u = new URL(url);
    return `${u.pathname}${u.search}`;
  } catch {
    return url; // already relative
  }
}

/**
 * An href in an attribute is HTML-escaped — `&` is written `&amp;`, correctly —
 * so it has to be unescaped before it is a URL again.
 */
function unescapeHtml(v: string): string {
  return v
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function canonicalFrom(html: string): string | null {
  const link = html.match(/<link[^>]*rel="canonical"[^>]*>/i);
  const href = link?.[0].match(/href="([^"]*)"/i)?.[1];
  if (!href) return null;
  return toPath(unescapeHtml(href));
}

async function main() {
  const failures: string[] = [];
  let checked = 0;
  const redirectedPages: string[] = [];

  for (const e of EXPECTATIONS) {
    const res = await fetch(`${BASE}${e.url}`, { redirect: "manual" });
    if (e.paged && [303, 307, 308].includes(res.status)) {
      const from = new URL(e.url, BASE);
      const to = new URL(res.headers.get("location") ?? "", BASE);
      const lower = Number(to.searchParams.get("page") ?? 1) < Number(from.searchParams.get("page"));
      from.searchParams.delete("page");
      to.searchParams.delete("page");
      if (to.pathname !== from.pathname || !lower || !sameAddress(`${to.pathname}${to.search}`, `${from.pathname}${from.search}`)) {
        failures.push(`${e.url}\n    a page past the end must redirect to the last page, parameters kept; got ${to.pathname}${to.search}`);
      } else {
        redirectedPages.push(e.url);
        checked++;
      }
      continue;
    }
    if (res.status !== 200) {
      failures.push(`${e.url}\n    expected 200, got ${res.status} — the URL set is stale`);
      continue;
    }
    const html = await res.text();
    checked++;

    const robots = robotsFrom(html);
    if (!robots) {
      failures.push(`${e.url}\n    could not read a robots directive`);
      continue;
    }
    if (robots.index !== e.index || robots.follow !== e.follow) {
      const want = `${e.index ? "index" : "noindex"}, ${e.follow ? "follow" : "nofollow"}`;
      const got = `${robots.index ? "index" : "noindex"}, ${robots.follow ? "follow" : "nofollow"}`;
      failures.push(`${e.url}\n    rule: ${e.rule}\n    robots: expected "${want}", got "${got}"`);
    }

    const canonical = canonicalFrom(html);
    if (canonical === null) {
      failures.push(`${e.url}\n    rule: ${e.rule}\n    no canonical link`);
    } else if (!sameAddress(canonical, e.canonical)) {
      failures.push(
        `${e.url}\n    rule: ${e.rule}\n    canonical: expected "${e.canonical}", got "${canonical}"`
      );
    }
  }

  // The sitemap is the other half of the policy: it must list only URLs that
  // are allowed into the index.
  for (const locale of ["uk", "en", "ru"]) {
    const res = await fetch(`${BASE}/sitemap/${locale}.xml`);
    if (!res.ok) {
      failures.push(`/sitemap/${locale}.xml\n    expected 200, got ${res.status}`);
      continue;
    }
    const xml = await res.text();
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => unescapeHtml(m[1]));
    if (locs.length === 0) failures.push(`/sitemap/${locale}.xml\n    is empty`);
    for (const loc of locs) {
      checked++;
      const path = toPath(loc);
      if (path.includes("?")) {
        failures.push(`/sitemap/${locale}.xml\n    lists a URL with parameters: ${path}`);
      }
      if (!path.startsWith(`/${locale}`)) {
        failures.push(`/sitemap/${locale}.xml\n    lists another locale's URL: ${path}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} disagreement(s) with the indexing policy:\n`);
    for (const f of failures) console.error(`  ✗ ${f}\n`);
    process.exit(1);
  }
  console.log(`\n${checked} URLs checked against the indexing policy — all agree.`);
  if (redirectedPages.length) {
    console.log(
      `  ${redirectedPages.length} paged URL(s) are past the end of the test catalogue and redirect to the last page, as they must;` +
        ` their meta tags are covered by test/seo-indexing.test.ts.`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
