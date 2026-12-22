/**
 * Which analytics and advertising platforms are on, from the environment.
 *
 * Read per request, not at build time — not `NEXT_PUBLIC_`, which Next inlines
 * into the bundle: the image is built once in CI with no configuration.
 *
 * Every ID is checked before it is used. It ends up in the page and in the
 * address of a third-party script, and only a value that cannot be anything
 * but an ID may get there. A value that is set and wrong switches that
 * platform off and is named at startup: silently measuring nothing is how an
 * advertising budget is spent blind.
 */

const SHAPES = {
  GA4_ID: /^G-[A-Z0-9]{4,20}$/,
  GOOGLE_ADS_ID: /^AW-\d{6,14}$/,
  GOOGLE_ADS_LEAD_LABEL: /^[A-Za-z0-9_-]{6,40}$/,
  META_PIXEL_ID: /^\d{10,20}$/,
} as const;
type Variable = keyof typeof SHAPES;
type Env = Record<string, string | undefined>;

export interface MarketingConfig {
  ga4: string | null;
  ads: string | null;
  /** The Google Ads conversion a sent request counts as. */
  adsLeadLabel: string | null;
  meta: string | null;
}

function read(env: Env, name: Variable): string | null {
  const value = env[name];
  return value && SHAPES[name].test(value) ? value : null;
}

/** Null when no platform is configured: then no script, no banner, no cookie. */
export function marketingConfig(env: Env = process.env): MarketingConfig | null {
  const config: MarketingConfig = {
    ga4: read(env, "GA4_ID"),
    ads: read(env, "GOOGLE_ADS_ID"),
    adsLeadLabel: read(env, "GOOGLE_ADS_LEAD_LABEL"),
    meta: read(env, "META_PIXEL_ID"),
  };
  return config.ga4 || config.ads || config.meta ? config : null;
}

/** For the startup check: settings that are present but will not work. */
export function marketingConfigProblem(env: Env = process.env): string | null {
  const bad = (Object.keys(SHAPES) as Variable[]).filter((name) => env[name] && !read(env, name));
  if (bad.length > 0) {
    return `${bad.join(", ")}: not in the expected form (G-…, AW-…, the conversion label, the pixel's number) — ignored, nothing is measured there.`;
  }
  if (env.GOOGLE_ADS_ID && !env.GOOGLE_ADS_LEAD_LABEL) {
    return "GOOGLE_ADS_ID is set without GOOGLE_ADS_LEAD_LABEL: remarketing works, but sent requests are not reported to Google Ads as conversions.";
  }
  return null;
}

/** Product feeds for Merchant Center and Meta's catalogue; off unless "on". */
export function feedsEnabled(env: Env = process.env): boolean {
  return env.PRODUCT_FEEDS === "on";
}
