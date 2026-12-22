/**
 * Analytics and advertising on the storefront: GA4, Google Ads, Meta Pixel.
 *
 * Server components that print data and a banner; the one script,
 * `public/marketing.js`, does the rest. **Nothing third-party loads, and no
 * marketing cookie is set, before the visitor agrees** — GA4 included, which
 * used to load for everyone. With no platform configured none of this is in the
 * page at all.
 *
 * Rendered by the `[locale]` layout only: the admin panel has its own root
 * layout, so managers' sessions are never measured.
 */

import { marketingConfig, type MarketingConfig } from "@/lib/marketing/config";
import type { PageEvent } from "@/lib/marketing/events";
import { jsonLdScript } from "@/lib/seo/json-ld";
import { dictionary, type Locale } from "@/lib/locale";

export function Marketing({ locale, config = marketingConfig() }: { locale: Locale; config?: MarketingConfig | null }) {
  if (!config) return null;
  const t = dictionary(locale);
  // Only who is really asked for.
  const platforms = [config.ga4 || config.ads ? "Google" : null, config.meta ? "Meta" : null].filter(Boolean).join(" / ");
  return (
    <>
      {/* Hidden until the script finds there is no answer yet. Without
          JavaScript nothing is measured, so there is nothing to ask. */}
      <section id="consent" className="consent" hidden aria-label={t.consentTitle}>
        <p>{t.consentText.replace("{platforms}", platforms)}</p>
        <div className="consent-actions">
          {/* The same weight on both: refusing is as easy as agreeing. */}
          <button type="button" className="btn btn-secondary" data-consent="denied">
            {t.consentDeny}
          </button>
          <button type="button" className="btn btn-secondary" data-consent="granted">
            {t.consentAccept}
          </button>
        </div>
      </section>
      <script
        id="mkt-config"
        type="application/json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(config) }}
      />
      <script defer src="/marketing.js" />
    </>
  );
}

/** Reopens the banner: agreeing must be as easy to take back as to give. */
export function ConsentSettings({ locale }: { locale: Locale }) {
  if (!marketingConfig()) return null;
  return (
    <button type="button" className="link-button" data-consent-open hidden>
      {dictionary(locale).consentSettings}
    </button>
  );
}

/** What this page shows, for marketing.js to report. One per page. */
export function MarketingEvent({ event }: { event: PageEvent }) {
  if (!marketingConfig()) return null;
  return (
    <script id="mkt-event" type="application/json" dangerouslySetInnerHTML={{ __html: jsonLdScript(event) }} />
  );
}
