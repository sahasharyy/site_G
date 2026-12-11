/**
 * Is the search key the app was given the master key — or any key that can
 * manage keys? (security review, then the owner's go-ahead.)
 *
 * The app needs a dozen catalogue actions (scripts/meili-key.ts creates a key
 * with exactly those). A key that can list keys can mint new ones, so a leak
 * of the app's environment would hand over the search service. Checked once at
 * startup by asking for the key list: refused is right, allowed is a warning.
 */
export async function meiliKeyProblem(
  host: string | undefined,
  key: string | undefined,
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  if (!host || !key) return null;
  try {
    const res = await fetchImpl(`${host.replace(/\/$/, "")}/keys?limit=1`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(2000),
    });
    return res.ok
      ? "MEILI_API_KEY can manage Meilisearch keys — it is the master key or as powerful. Create the app's own key with `npm run meili:key` and keep the master key with the search service."
      : null;
  } catch {
    return null; // unreachable search is reported where it is used, not here
  }
}
