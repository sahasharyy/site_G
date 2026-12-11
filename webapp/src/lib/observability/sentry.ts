/**
 * Error reporting to Sentry (E3), without the Sentry SDK.
 *
 * Why not `@sentry/nextjs`: it wraps the Next config, instruments the client
 * bundle, uploads source maps at build time and adds a few megabytes to a
 * storefront that is deliberately server-rendered with almost no JavaScript.
 * What this site needs from Sentry is narrower — *a server error happened,
 * here is where* — and that is one HTTP request in a documented format
 * (https://develop.sentry.dev/sdk/data-model/envelopes/). Next 16 hands every
 * server error to `onRequestError` in `src/instrumentation.ts`; this module
 * turns it into an envelope.
 *
 * What it deliberately does **not** send: headers, cookies, query strings,
 * request bodies, IP addresses, user identities. The request form carries a
 * name and a phone number; an error report is not a place for them, and a
 * third-party processor is not where the retention rule (D3) can reach them.
 * Email addresses and phone-like digit runs are also scrubbed from the error
 * message itself, because a database error can quote the value it choked on.
 *
 * It never throws and never waits long: reporting an error must not become
 * a second error, or make the failing request slower than a couple of seconds.
 */

export interface Dsn {
  protocol: string;
  publicKey: string;
  host: string;
  pathPrefix: string;
  projectId: string;
  raw: string;
}

/** `https://<key>@<host>[/<prefix>]/<project>` → parts, or null if malformed. */
export function parseDsn(dsn: string | undefined): Dsn | null {
  if (!dsn) return null;
  let url: URL;
  try {
    url = new URL(dsn);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!url.username) return null;
  const segments = url.pathname.split("/").filter(Boolean);
  const projectId = segments.pop();
  if (!projectId || !/^\d+$/.test(projectId)) return null;
  return {
    protocol: url.protocol.slice(0, -1),
    publicKey: decodeURIComponent(url.username),
    host: url.host,
    pathPrefix: segments.length ? `/${segments.join("/")}` : "",
    projectId,
    raw: dsn,
  };
}

export function envelopeUrl(dsn: Dsn): string {
  return `${dsn.protocol}://${dsn.host}${dsn.pathPrefix}/api/${dsn.projectId}/envelope/`;
}

export function authHeader(dsn: Dsn): string {
  return `Sentry sentry_version=7, sentry_key=${dsn.publicKey}, sentry_client=geberit-site/1.0`;
}

/** Emails and runs of 9+ digits (with the separators phones are written with). */
export function scrub(text: string): string {
  return text
    .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, (run) => (run.replace(/\D/g, "").length >= 9 ? "[number]" : run));
}

/** The path alone: no query string, no fragment — that is where personal data leaks. */
export function scrubPath(path: string | undefined): string | undefined {
  if (!path) return undefined;
  return path.split(/[?#]/, 1)[0];
}

interface Frame {
  function?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
}

/** V8 stack lines → Sentry frames, oldest call first as Sentry expects. */
export function parseStack(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const line of stack.split("\n")) {
    const m =
      /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line) ?? null;
    if (!m) continue;
    const filename = m[2];
    frames.push({
      function: m[1] ?? "?",
      filename,
      lineno: Number(m[3]),
      colno: Number(m[4]),
      in_app: !filename.includes("node_modules") && !filename.startsWith("node:"),
    });
  }
  return frames.reverse();
}

export interface ErrorContext {
  path?: string;
  method?: string;
  routePath?: string;
  routeType?: string;
  digest?: string;
  /** For scripts: which job failed (`backup`, `purge`). */
  job?: string;
}

export interface EventOptions {
  eventId?: string;
  now?: Date;
  release?: string;
  environment?: string;
}

export function buildEvent(error: unknown, context: ErrorContext, options: EventOptions = {}) {
  const err = error instanceof Error ? error : new Error(String(error));
  const tags: Record<string, string> = {};
  if (context.routeType) tags.route_type = context.routeType;
  if (context.routePath) tags.route = context.routePath;
  if (context.digest) tags.digest = context.digest;
  if (context.job) tags.job = context.job;

  const path = scrubPath(context.path);
  return {
    event_id: options.eventId ?? crypto.randomUUID().replace(/-/g, ""),
    timestamp: (options.now ?? new Date()).getTime() / 1000,
    platform: "node",
    level: "error",
    logger: "geberit-site",
    release: options.release ?? process.env.SENTRY_RELEASE ?? undefined,
    environment: options.environment ?? process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "development",
    transaction: context.routePath ?? path,
    tags,
    // Method and path only. No headers, no cookies, no query, no body, no IP.
    request: path ? { method: context.method, url: path } : undefined,
    exception: {
      values: [
        {
          type: err.name || "Error",
          value: scrub(err.message),
          stacktrace: { frames: parseStack(err.stack) },
        },
      ],
    },
  };
}

export function serializeEnvelope(event: ReturnType<typeof buildEvent>, dsn: Dsn, sentAt = new Date()): string {
  const payload = JSON.stringify(event);
  return [
    JSON.stringify({ event_id: event.event_id, sent_at: sentAt.toISOString(), dsn: dsn.raw }),
    JSON.stringify({ type: "event", content_type: "application/json", length: Buffer.byteLength(payload) }),
    payload,
  ].join("\n");
}

export interface CaptureOptions extends EventOptions {
  dsn?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Report an error. Resolves to true if Sentry accepted it, false if reporting
 * is off (no DSN), the DSN is malformed, or delivery failed. Never rejects.
 */
export async function captureException(
  error: unknown,
  context: ErrorContext = {},
  options: CaptureOptions = {}
): Promise<boolean> {
  try {
    const dsn = parseDsn(options.dsn ?? process.env.SENTRY_DSN);
    if (!dsn) return false;
    const event = buildEvent(error, context, options);
    const send = options.fetch ?? fetch;
    const response = await send(envelopeUrl(dsn), {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": authHeader(dsn) },
      body: serializeEnvelope(event, dsn),
      signal: AbortSignal.timeout(options.timeoutMs ?? 2000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
