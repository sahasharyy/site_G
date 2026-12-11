/**
 * Google Analytics 4 (E3) — off unless `GA4_ID` is set.
 *
 * Read at request time, not build time: deliberately not a `NEXT_PUBLIC_`
 * variable, which Next inlines into the bundle during `next build`. The
 * Docker image is built once in CI with no configuration; a measurement ID
 * baked into it would be wrong for every environment but one.
 *
 * Storefront only — this is rendered by the `[locale]` layout and the admin
 * panel has a root layout of its own, so managers' sessions are never sent to
 * Google. `anonymize_ip` is on (GA4 does not store IPs anyway; it is stated so
 * the intent survives a future change of tag).
 *
 * The ID is validated before it is written into a script: it is configuration,
 * and configuration ends up in a `<script>` only in a shape that cannot be
 * anything but an ID.
 *
 * Whether analytics cookies need a consent banner first is a legal question
 * this code does not answer — see README, *Monitoring*.
 */

const GA4_ID = /^G-[A-Z0-9]{4,20}$/;

export function ga4Id(value: string | undefined = process.env.GA4_ID): string | null {
  return value && GA4_ID.test(value) ? value : null;
}

export function Analytics({ id = ga4Id() }: { id?: string | null }) {
  if (!id || !GA4_ID.test(id)) return null;
  const init =
    "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}" +
    `gtag('js',new Date());gtag('config','${id}',{anonymize_ip:true});`;
  return (
    <>
      <script async src={`https://www.googletagmanager.com/gtag/js?id=${id}`} />
      <script dangerouslySetInnerHTML={{ __html: init }} />
    </>
  );
}
