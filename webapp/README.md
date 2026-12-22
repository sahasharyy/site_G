# Geberit Store — full-stack implementation

Geberit catalogue for ТОВ «Саніка Комплекс». Built to `../CLAUDE.md` and
`../docs/data-contract-v1.2.md`, which are the source of truth wherever this
file disagrees with them.

The site exists for two reasons: so pages reach Google's index, and so search by
article works. The visual language is the **Industry** blueprint design system
(steel-blue on a light technical ground, Barlow Condensed headings, hairline
"blueprint" cards with corner registration marks), kept in `src/app/globals.css`.

## Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Prisma 7** ORM over **PostgreSQL 16** (`@prisma/adapter-pg` driver adapter)
- **Meilisearch** (self-hosted) for the catalogue index and article search
- No CSS framework — the Industry design tokens/classes live in `src/app/globals.css`
- Catalogue, customer requests, price overrides and import journals live in PostgreSQL

## Getting started

You need a PostgreSQL 16 instance. `docker compose up -d db` starts one on
`localhost:5432` matching the credentials in `.env.example`.

```bash
cp .env.example .env
npm install
docker compose up -d db     # or point DATABASE_URL at your own PostgreSQL
npx prisma migrate deploy   # apply the schema
npx prisma db seed          # EUR rate placeholder + the first admin account
npm run dev                 # http://localhost:3000
```

The seed carries **no catalogue**. Positions arrive through the import gateway
from the accounting system's `products` export — inventing sample articles would
put strings in the database that no manufacturer ever printed. Set
`ADMIN_USERNAME` and `ADMIN_PASSWORD` before seeding or no admin is created;
there is no default password in the code.

```bash
npm test                    # 390 tests — import gateway, pricing, search, URL state, cart, personal data, backups
npm run verify:schema       # schema round-trip against the data contract
npm run reindex             # rebuild the search index from the database
npm run check:indexing      # robots/canonical on the running site vs. the policy table
npm run load:fixtures       # the test catalogue, through the real import gateway
npm run test:e2e            # 133 tests — the site over HTTP + a real browser with JS off
```

Each of these reads `.env` itself (`--env-file-if-exists`), so they behave the
same in a fresh shell as in one where you happen to have exported
`DATABASE_URL` — a test suite that passes only for the person who set up the
terminal is not a check.

`npm test` needs a running PostgreSQL **and** Meilisearch: the import, pricing and
index behaviour it checks is transactional and referential, and a mock would prove
nothing about either. Each database-backed suite creates and drops a database of
its own, so a run never touches your development data.

## Search

Meilisearch holds one document per **published** position — unpublished positions
have no document at all, rather than being filtered out at query time, so the
storefront cannot leak one by forgetting a filter. A full reindex follows an
import and is built into a staging index then swapped in atomically, so the site
never serves an empty index; a manual edit updates just the affected documents.

The indexed price is in **euro**, not hryvnia: the rate is a constant multiplier
so ordering is identical, a hryvnia range filter converts its two bounds at query
time, and a rate change therefore needs no reindex at all.

**Article search** works whatever the customer types — `115.770.SI.5`,
`115770SI5`, `115 770 si 5`, `115-770-SI-5` are one position, because the same
normalisation runs at index time and query time. Typo tolerance is on for names
and **off for articles**: `.SI.5` and `.SI.6` may be different products, and one
typo bridging them would sell someone the wrong part with full confidence. A
query that mixes the two — `Sigma20 115.770.KK.1`, which is how a code actually
arrives — searches as text but is led by the article inside it.

A *partial* article names the product rather than one finish of it: `115770`
cannot mean white/chrome rather than matt black, since the customer has not typed
the part that distinguishes them, so it collapses to one result per colour
variant. Spare parts and finished goods never mix in one result set. An empty
result is never a dead end — the facets are dropped first, then an unrecognised
finish falls back to its variant group.

The queries this is judged on live in `test/search-cases.json` as data, so a
query that disappoints someone in the office can be added without touching code.

## Catalogue state

`/catalog` reads its entire state from the query string —
`?q=&cat=&collection=&color=&material=&instock=&pmin=&pmax=&sort=&page=` — and
renders on the server. There is no filter state in the browser, so there is none
to lose: **changing the sort order cannot drop the filters**, which is the
failure that started this project. Every control is a link whose href carries
the whole state, which also means the back button works, any view is shareable,
and a crawler can follow the catalogue without running JavaScript.

Sorting keeps the page as well as the filters — re-sorting changes the view, not
the result set. Changing a facet returns to page one, because the result set has
changed and page four of the old one means nothing.

Categories are their own pages: `/category/<slug>`, with the category in the
path and everything else in the query string, so a category has one address. A
parent lists everything beneath it, not only what is filed exactly at it — a
parent that listed nothing would be a dead end in the menu.

**The catalogue ships no JavaScript of its own.** Every control is a link, so
`/catalog` loads exactly the shared framework chunks the home page does and not
one byte more; a page with a client component (`/admin/login`) pulls an extra
chunk, which is how the test tells the difference. `npm run test:e2e` drives a
real Chromium with `javaScriptEnabled: false` and uses the catalogue as a person
would — clicking a facet, changing the sort, turning a page, searching from the
home form. If the machine already provides a Chromium under
`PLAYWRIGHT_BROWSERS_PATH`, the suite finds and uses it rather than failing on
the exact build number Playwright pins; `PLAYWRIGHT_CHROMIUM_PATH` overrides
that, and a developer machine with none of either lets Playwright resolve its
own.

## Product pages

`/product/<slug>` is server-rendered like everything else: article prominent,
gallery, attributes from the vertical model, documents, compatible positions,
and the price with its VAT breakdown and the notice that it is indicative.
Availability is one of three states the contract distinguishes — in stock, in
transit with an ETA, or on order — because "in transit" is the honest answer to
"can I have it today" and the one a customer most needs told apart.

**A discontinued position answers 200, not 404**, and says what replaced it.
Someone arriving from an old quote or an old link is exactly the person who
needs that, and the accumulated link is worth keeping.

Each page carries schema.org `Product`, `Offer` and `BreadcrumbList`, including
the `mpn` that makes a Geberit article machine-readable. `npm run test:e2e`
validates them structurally — valid JSON-LD, the fields a rich result requires,
a real currency and a schema.org availability, breadcrumb positions sequential
from one. That is the set of checks Google's validator makes, run offline;
this environment cannot reach the live tool.

## Languages

Three locales on path prefixes — `/uk/`, `/en/`, `/ru/` — with Ukrainian the
default and the canonical one. `/` redirects to `/uk` permanently.

**The prefix decides the language and nothing else does.** No `Accept-Language`
sniffing, no geolocation redirect. A crawler arriving from a datacentre in
another country must see the same page a customer sees, and a redirect keyed on
where the request came from is how a site falls out of the index — which is the
failure this project exists to undo. An unknown prefix is a 404, not a guess.

Every page carries mutual `hreflang` links across all three locales plus
`x-default`, and a canonical pointing at itself in its own locale. Each locale
has its own sitemap — `/sitemap/uk.xml`, `/sitemap/en.xml`, `/sitemap/ru.xml` —
listing only that locale's URLs. Both `robots.txt` and the sitemaps are rendered
per request rather than baked at build time, so they cannot go stale after an
import or ship with the wrong origin.

**A missing translation falls back to the Ukrainian value; a blank page is never
served.** Translations live in one `Translation` table keyed by entity, locale
and field rather than as `nameUk`/`nameEn`/`nameRu` columns, so adding a locale
is data rather than a migration. Every read goes through `pickTranslation`, so
the fallback rule exists in exactly one place.

The language switcher is a server component. It reads the current path from a
header set in `src/proxy.ts`, so switching language on a product page lands on
that product in the other language instead of the home page — without shipping
JavaScript to every storefront page or putting the links behind hydration.

## Cart and requests

**The site takes no payment and issues no invoice.** A customer fills a cart,
leaves their contact and invoicing details, and a manager picks the request up
and works in 1C as they always have. That is a decision, not a gap: automating
invoicing was the single largest risk in the plan and buys nothing the manager
does not already do faster by hand.

The cart lives in a cookie — articles and quantities, never prices. There is no
session row to create, expire or clean up, and no record of an anonymous
visitor to keep under the personal-data rules. Prices are read fresh on every
render, so a cart left open across a rate change shows today's figure. The
cookie is `httpOnly`: nothing in the browser needs to read the cart, and one a
script cannot touch is one less thing that can be rewritten before a request is
sent.

**None of it needs JavaScript.** Every control — add, change quantity, remove,
submit — is a plain `<form>` posting to a Server Action, which React renders as
an ordinary POST answered with a 303. So the cart works exactly as the
catalogue does, and a reload after submitting cannot send the request twice.
`test/e2e/request.test.ts` drives the whole flow with `fetch` and no browser at
all; if any of it needed a script, none of those requests would work.

A validation failure returns the form filled in, with the mistakes marked. The
values travel in a short-lived `httpOnly` cookie rather than the query string —
a name, a phone number and a delivery address do not belong in the address bar,
the browser history, the referer header, or anyone's access log. The cookie is
cleared in `src/proxy.ts` rather than by the page: Next forbids writing a cookie
while a Server Component renders, so a page cannot consume its own flash.

Only the fields the chosen delivery method needs are stored. Someone who types
a street address and then switches to collection does not leave their home
address in the database — the minimisation happens at the point of write, not
by hoping the form was tidy.

Mail goes through Resend, which has an HTTP API, so no SMTP dependency was
added. With no API key configured every message is written to `var/dev-inbox/`
as an `.eml` file, which is what makes "the request reached the manager" a
checkable claim in an environment with no outbound mail. **Delivery never
decides whether a request is saved**: the database write comes first and a
failed send is reported, not thrown — a manager can act on a stored request
whose email bounced, but not on one the site refused because an API was down.

The form is rate-limited to five a minute per address, so the sixth is turned
away. The address is taken from the **right-hand** end of `x-forwarded-for`,
counting past our own proxies: the header is a list each proxy appends to, a
client can send it pre-filled, and taking the left-most entry — the usual advice
for "the real client IP" — would hand the limiter's key to the caller, who then
sets a new fake address per request and is never limited.

Every price shown, in the cart and in both emails, carries the notice that it is
indicative and fixed when the invoice is raised.

Deliberately absent, per the MVP: online payment, delivery costing, promo codes,
invoice generation.

## What gets indexed

A faceted catalogue generates an effectively unbounded number of URLs. Letting a
crawler index all of them spends the crawl budget on near-duplicates and buries
the pages that matter — so the policy table in `CLAUDE.md` is implemented as
meta tags in `src/lib/seo/indexing.ts`, not left as an intention.

| URL | robots | canonical |
|---|---|---|
| Category, no parameters | `index, follow` | itself |
| Category + one white-listed facet (`collection`, `color`) | `index, follow` | itself |
| Two or more facet values | `noindex, follow` | itself |
| Any `?sort=` | `noindex, follow` | the bare category |
| Pagination | `index, follow` | itself |
| Price range, availability | `noindex, follow` | itself |
| Search (`?q=`) | `noindex, follow` | itself |

Two of those rows are load-bearing. **Pagination is self-canonical** — pointing
page 2 at page 1, the once-common trick, hides everything past the first page,
which for a 4 000-position catalogue is most of it. And a **single** white-listed
facet is indexable because one collection is a page someone searches for
("Sigma 20"), whereas a colour and a material and a mounting together is a
query. Everything is `follow` in every row: a page can be unworthy of the index
and still be the only route to pages that are not.

Defaults written out explicitly — `?sort=relevance`, `?page=1` — canonicalise to
the bare category, so they are not a second address for the same page.

The sitemap is filtered through the same function. A sitemap says "these are the
pages worth indexing", so listing one whose meta tags say `noindex` contradicts
the page itself; tying both to `indexingFor` means they cannot disagree.

```bash
npm run check:indexing      # 169 URLs on the running site
```

The checker walks real URLs and compares the served HTML against expectations
**transcribed by hand from the table above**, rather than by asking the policy
what the policy thinks — a checker that computes its own expectations passes
just as happily with the policy broken.

### For AI agents — `/llms.txt`

`/llms.txt` (the llmstxt.org convention) tells an AI agent, in plain Markdown,
who sells here and on what terms — a request, not an order; bank invoice; UAH
with 20 % VAT, indicative until invoiced; Nova Poshta, courier, pickup — and how
the site's addresses work: search by article or name (Cyrillic series names
too), the product URL with its schema.org `Product`, the catalogue's filter
parameters, the three languages. The categories, counts and series are read
from the database on each build of the response (cached for an hour).

It states only what the project's documents state, and says outright that the
site is **not** the manufacturer's nor its official representative
(roadmap §2.1), so an agent does not repeat a claim the company cannot make.
Company contacts are not in it yet: no document gives them.

## Images

**The mirror does not run yet, and that is deliberate.** The roadmap records an
unanswered legal question (§2.1): Саніка is not an official Geberit dealer, and
whether it may reproduce the manufacturer's photography has not been settled in
writing. So the gate is code, not a note somebody may not read:
`scripts/mirror-media.ts` refuses to run unless **both**
`MEDIA_MIRROR_LEGAL_CLEARANCE=granted` is set and `--confirm` is typed.
`--dry-run` is always allowed.

```bash
npm run mirror:media -- --dry-run             # always safe; changes nothing
npm run mirror:media -- --limit 20 --confirm  # the first twenty, to check by hand
```

Until then every media row points at the manufacturer's URL and the storefront
serves exactly that — which is why **srcset is emitted only for derivatives that
actually exist**. Naming files that were never generated would turn a working
image into a broken one on every device whose width picked a missing variant.

The pipeline is finished. WebP at four fixed widths — fixed, so the CDN caches a
known number of objects. Never upscaled. EXIF orientation applied before
resizing. Keys are content-addressed from the source URL, so a re-run is
idempotent and a changed source gets a new key: nothing to invalidate at the CDN.

A `media` import replaces its rows wholesale, so mirror state is carried across
it by `(productId, url)`. Without that, a routine re-import that changed nothing
would silently require every image to be re-fetched, re-encoded and re-uploaded.
A row whose URL changed inherits nothing: derivatives belong to the URL that
produced them.

Storage is one interface, two drivers: local files under `var/media/` for
development and the tests, and any S3-compatible store with `MEDIA_CDN_URL` in
front for production. Images are never in the database.

> **The signer is verified; the driver has not met a live bucket.** The S3
> driver signs its own requests (Signature V4) rather than adding an SDK for
> four HTTP calls. It reproduces, byte for byte, the signatures AWS publishes
> for its four worked S3 examples (`test/media.test.ts`), plus the spec's rules
> those examples do not exercise (parameter order, repeated spaces); every input
> that should change the signature does. What remains unproven is everything
> around the signature — endpoint and bucket addressing, a provider's quirks
> (R2, MinIO), permissions. **One upload against the real bucket is still
> required before relying on it.**

## Prices

Prices are stored in **EUR with 20 % VAT already included** and converted to
hryvnia at render time from the `eur_rate` setting — never stored in hryvnia,
because the rate is updated by hand every few quarters and a stored figure
would go quietly stale. The chain is: catalogue `priceEur` → an active
`PriceOverride` if the position has one → that override's `rateOverride` or
the global rate → hryvnia. VAT is never added on top; `resolvePrice` will only
tell you how much of a price already *is* VAT.

Overrides outrank the catalogue price and a full `products` import does not
clear them. They expire at read time, so a lapsed override stops applying the
moment the day turns, stays visible in the admin panel, and needs no sweep.

The price shown is **indicative**: the binding price is the one on the invoice
the manager raises.


`npm run build && npm run start` runs the production server.

### Environment (`.env`)

```
DATABASE_URL="postgresql://geberit:geberit@127.0.0.1:5432/geberit?schema=public"
ADMIN_USERNAME="admin"                   # seeds the initial OWNER account
ADMIN_PASSWORD="geberit-admin"           # change for anything beyond local demo
ADMIN_SESSION_SECRET="<random hex>"      # required; the app refuses to start without it
```

**PostgreSQL only** — SQLite is not a supported target. Both the schema and the
driver adapter are Postgres-specific.

## The admin panel

Seven screens, and the split between them follows the line the data contract
draws rather than the shape of the database.

**What the feed owns is shown and not editable.** On a product page the price,
name, category and lifecycle are read-only, because every `products` import
overwrites them; editing them here would be typing into a field that a nightly
job silently reverts. What a person owns — the publication flag, descriptions
and SEO text in three languages — is editable, and lives in tables the import
has no column to write to. That separation is structural, so the page can state
it plainly instead of relying on an editor's restraint.

Stock is the deliberate exception: it can be corrected by hand, because a shelf
can be counted between exports. The next import overwrites the correction, and
the screen says so.

**The EUR rate is owner-only.** It silently reprices all 4 000 positions, since
no hryvnia figure is stored anywhere — the storefront computes it at render
time. The settings screen shows what a real position will cost after the change
before it is saved, and a rate of zero or a non-number is refused rather than
stored, because a stored bad rate renders as a catalogue of plausible wrong
prices.

**Import is preview → confirm → apply, with a journal and a rollback.** An
uploaded file is staged on disk and validated before anything is written; the
preview shows the verdict, the counts, the volume anomalies and, for price
overrides, the mandatory table of what will change. A rejected file offers no
apply button and would be refused by the gateway anyway. Confirming
re-validates rather than trusting the preview, so what is applied is provably
what was approved and not merely a file with the same name. Every applied run
keeps its snapshot, and rolling back restores the database **and** the search
index together — one action, because a half-undone import leaves the storefront
and search disagreeing while looking fine.

The index is rebuilt from the restored database rather than replayed from
stored documents. A document is a pure function of a published position and the
rate, so storing thousands of them in every snapshot row would bloat the table
and go stale the moment the document shape changed.

**Price overrides get their own screen, with open-ended ones separated.** An
override outranks the catalogue price and survives a full import, so it is the
one thing that can quietly hold a position at a price the accounting system no
longer believes in. The ones with no end date never lapse on their own; they
are listed first and marked, because "which of these did we mean to be
forever?" is the question the screen exists to answer.

Authorisation is checked inside every Server Action, not only by hiding a
screen. An action is a public endpoint like any other, and `test/e2e/admin-panel.test.ts`
signs in as an editor and posts to the owner-only rate action directly to prove
it is refused.

Not here, and not returning: promo codes, bundles, reviews, stores, warranty
registration.

## Personal data

The only personal data this site holds is in a customer request. Legal pages
without technical controls underneath them are worth nothing, so all four rules
are code rather than prose.

**The fields, in full** — name, phone, email, company, ЄДРПОУ/ІПН, city,
branch, address, comment. That list lives in one constant, `PERSONAL_FIELDS`,
and a test asserts it matches the columns that actually exist: a field added
later and quietly missed by erasure would make "we delete your data" untrue by
omission rather than by intent.

**Minimisation** happens at the point of write: only the fields the chosen
delivery method needs are stored at all.

**Retention** is a year by default (`REQUEST_RETENTION_DAYS`), enforced at
*read* time as well as by the sweep. A request past its window vanishes from the
list, from the dashboard count, and its own URL answers 404 — on the day it falls
due, whether or not the scheduled job has run. Server Actions refuse it too:
hiding a form is not the same as refusing the request.

```bash
npm run purge:personal-data              # erase everything past the window
npm run purge:personal-data -- --dry-run # say what would go, change nothing
```

The sweep is what makes the data actually *go* — data that is only hidden is
still in the next database dump. It exits non-zero if anything past the window
still holds personal data.

**Erasure on request** is an owner-only, irreversible button on the request. It
clears the personal columns and keeps the number, date, status and lines, which
identify a transaction rather than a person.

**The access journal** records who opened a request, when and from where. It is
written before the details render, lives in its own table, and **survives the
request being deleted** — otherwise erasing a request would also erase the
evidence of who had read it. A journal write can never fail a page render.

## Admin security

Four rules, each of which the previous code broke.

**The application does not start without `ADMIN_SESSION_SECRET`.** There is no
fallback value anywhere — the old `process.env.X || "dev-insecure-secret"` was
a production secret the day someone forgot the variable, and it was in the
repository for anyone to read. `src/instrumentation.ts` checks at startup and
**exits non-zero**. Throwing is not enough: Next logs the error, declines to
prepare the server, and then leaves the process running and answering 500 to
everything — which a process manager reads as a healthy service. There is no
default password either; the seed creates an account only from an explicit
`ADMIN_PASSWORD`.

**Sessions are rows, so they can be withdrawn.** A signed stateless token
cannot be: once issued it is valid until it expires, so "log this person out"
means "wait up to twelve hours". A revoked session stops working on the very
next request. The cookie carries a random token and nothing else — no user id,
no role, no expiry — so a role change also applies immediately rather than when
the token the user is still holding lapses. What is stored is an HMAC of the
token keyed with the session secret, never the token, so read access to the
database hands over no working sessions and a dump alone cannot build a lookup
table. Signing out revokes; changing a password revokes everywhere.

**The guard is in `src/proxy.ts`, not in the routes.** CLAUDE.md requires it,
and per-route guards fail exactly the way this codebase already showed: a route
is added, the guard is forgotten, nothing complains. `src/app/api/admin/guard-probe/route.ts`
is a real route that checks nothing at all, and `test/e2e/admin-security.test.ts`
asserts a stranger gets 401 from it — so if the guard ever moves back into the
routes, that test fails. The allow-list of public paths is exact matches, since
a `startsWith("/admin/login")` would also admit `/admin/login-anything`.

**Ten failed sign-ins from one address and it stops answering.** Only failures
count and a success clears the counter, so mistyping twice does not put you one
slip from being locked out. The check runs before the body is parsed or scrypt
is called, so a caller being refused does not get work done on their behalf. A
missing account and a wrong password give the same answer, after the same
work — the route verifies against a throwaway hash when there is no user, so
absence cannot be timed.

### Two-factor sign-in, required of every account

Decided by the owner after the threat assessment. After the right password the
sign-in asks for a six-digit code from an authenticator app (TOTP, RFC 6238:
SHA-1, 30 s, one step of clock drift either way). An account without one —
every account on the first sign-in after this release, and every new one — is
shown a QR code and a typed key, and is let in only once a code from it is
entered. Both steps resend the password; nothing half-signed-in is kept.

- **A code is good once**: the step of the last accepted code is stored, and
  nothing at or before it is accepted again.
- **Every step is a counted attempt**, so a known password buys no free guesses
  at the code; a wrong password reveals nothing about the setup.
- **The release ends every existing session** (the migration), so nobody keeps
  working on a password-only sign-in.
- **A lost phone**: the owner resets another account under Users (its sessions
  end too); an owner without a phone runs
  `docker compose run --rm migrate npm run admin:reset-2fa -- <username>`.
- The secrets are never sent back by the users API, and the read-only database
  role cannot read them.
- Not covered: a phishing page relaying password and code live. Only
  FIDO2/passkeys stop that.

### Security review findings, and what they changed

A review that attacked the running deployment found, and these now hold:

- **Rate limits key on an address the caller cannot choose.** The login and
  request-form limits once read `X-Real-IP` — whatever the client sent —
  and, without it, put everyone in one bucket, so ten wrong passwords from
  anyone locked the owner out. `peer-address.cjs` is preloaded into the
  server (`npm start`, the image, CI) and records the TCP peer;
  `TRUSTED_PROXY_COUNT` says how many reverse proxies of ours sit in front
  (0 when exposed directly, as `docker-compose.yml` is). In production the
  app says at startup if the count is unset or the preload missing.
- **Search filter values are escaped completely** (backslashes too), so a
  facet value cannot rewrite the Meilisearch filter.
- **Product JSON-LD cannot close its `<script>`**: a description containing
  `</script>` — any editor can write one — no longer injects markup.
- **Cross-site writes to `/api/admin` are refused** (foreign Origin, or a
  non-JSON body); Server Actions get Next's own Origin check.
- **Import files up to 25 MB** upload through `POST /api/admin/imports`;
  Server Actions keep Next's 1 MB ceiling for every anonymous form.

Checked and sound: every Server Action and admin route checks the role;
login answers in the same time for unknown users; no raw SQL; nothing
personal is logged; mail headers cannot be injected; `npm audit` is clean.

Decided by the owner afterwards, and done:
- **price overrides are applied by the owner only** — an editor may upload
  and preview the file;
- **the app has its own search key**: `npm run meili:key` creates one with
  only the catalogue actions it uses (no key management, dumps or snapshots;
  indexes "*" because Meilisearch shows the reindex's index swap only to
  such keys). In production the app warns at startup if it holds a key that
  can manage keys. `docker-compose.yml` gives the master key to the search
  service alone;
- **no default database password**: `docker-compose.yml` refuses to start
  without `POSTGRES_PASSWORD`.

- **admin passwords are hashed at scrypt N=2^16** (was Node's default 2^14):
  four times the work per guess against a stolen database, ~0.17 s and
  64 MB per sign-in. Old hashes still verify and are replaced at the next
  successful sign-in. Every check does the same work — one hash at each
  cost — so the time of an answer does not tell which usernames exist.

### Penetration test of the production stack

`deploy/install.sh` brought the stack up as on a server (Caddy, HTTPS, the
app unpublished) and it was attacked from a separate container that reached
it only over the network. Found and fixed:

- **A successful sign-in no longer wipes the address's failures.** It did, so
  anyone with an account of their own could guess the owner's password
  without limit — nine guesses, one sign-in as themselves, again. A success
  now forgives itself and *its own account's* failures only; 27 attempts so
  made get 10 answers.
- **The confirmation page shows only a real request number.** It printed any
  `?no=` text, so a link on the shop's own domain could say "pay to card …".
- **Price lists between 10 and 25 MB upload.** Next buffers at most 10 MB of a
  body for the proxy and cut the rest; `proxyClientMaxBodySize` is now the
  route's own ceiling, the same as Caddy's.
- **`docker-compose.yml` passes the mail, monitoring and media settings to the
  app.** It passed none, and requests were written to a file in the container
  instead of being emailed; production now also says at startup when mail is
  not configured.

Held: only 80/443 answer (database, search, the app's port and Caddy's admin
are closed); TLS 1.2+ only; foreign `Host` never reaches the app; forged
`X-Forwarded-For` / `X-Real-IP` / peer headers do not move the rate limits;
`x-middleware-subrequest` does not skip the proxy; admin Server Actions are
unreachable from public routes and refuse editors where they are owner-only;
an editor cannot list, create, promote or reset users; a password change ends
the old session; forged cookies, cross-site and form-encoded writes are
refused; stored and reflected markup stays text in the shop and the admin;
customer email cannot add mail headers; path traversal, the image optimiser
and oversized queries go nowhere; bodies over 26 MB are cut off at Caddy.

### Threat assessment

The whole system — visitors and bots, editors and owners, the server, the
backup store, CI and dependencies, the domain and mail — was modelled, and
each threat checked against the code. The model, with what is left to the
owner, is [`docs/threat-model.md`](../docs/threat-model.md) (in Ukrainian).
Fixed:

- **The request form could mail anyone, from the shop's domain, with text of
  the sender's choosing** — the confirmation greeted the "customer" by the
  name typed in. The copy now carries nothing the sender typed, and at most
  three go to one address an hour.
- **Media links were not required to be web addresses**: a `data:` manual
  link reached the product page (React blocks `javascript:`). The gateway
  accepts http(s) only, and the page prints nothing else.
- **Mirroring fetched any address an import named** — the search service, the
  cloud metadata endpoint. It now connects to public addresses only, checked
  at connect time and on every redirect, with size and time limits.
- **Bot submissions**: a hidden trap field; a bot is told "accepted" and
  nothing is kept.
- **Dev-inbox copies of requests outlived the retention period**; the daily
  erasure removes them.
- **Off-site backup names were guessable**, so a write-only key on a taken
  server could still overwrite old copies; they carry a random part now.
- **PostgreSQL, Meilisearch and Caddy were never updated** by `install.sh`;
  it pulls them. SSH is switched to keys only when a key is in place.
- **CI**: the default token is read-only; actions are pinned to commits.

### Load test of the production stack

The stack as `deploy/install.sh` runs it, pinned to **2 CPUs and ~4 GB** (a
small VPS), with a **4 000-position catalogue** imported through the admin
panel, loaded over HTTPS through Caddy with a realistic mix (35 % product
pages, 20 % listings with filters and pages, 15 % search, categories, home,
static files; three languages; compressed).

| clients at once | pages/s | median | 99th percentile | errors |
|---|---|---|---|---|
| 10 | 45 | 0.23 s | 0.42 s | 0 |
| 25 | 49 | 0.51 s | 0.86 s | 0 |
| 50 | 49 | 1.0 s | 1.4 s | 0 |
| 100 | 51 | 1.9 s | 2.5 s | 0 |
| 200 | 54 | 3.7 s | 4.2 s | 0 |

About **50 pages a second** — 180 000 an hour; a visitor reading a page every
20–30 s, that is a thousand or more people on the site at once. Five minutes
at 50 clients: 16 375 pages, no errors, memory flat at ~450 MB. The limit is
the app's single Node thread rendering pages (a listing costs ~30 ms of CPU,
a product page ~17 ms); PostgreSQL used 17 % of a core, Meilisearch 10 %,
Caddy 7 %.

Found and fixed:
- **Under overload the app ran out of memory and restarted** (50 clients for
  three minutes; 290 requests got 502). Every page being rendered holds its
  whole React payload; dozens at once exhausted the heap. Caddy now lets at
  most 16 requests into the app and queues the rest — the same load is served
  in full, memory stays flat, and the slowest replies are three times faster.
  The app's memory is also bounded explicitly (`WEB_MEMORY`, `WEB_HEAP_MB`),
  so it cannot push the database into swap.
- **Caddy saw every client as Docker's gateway** behind a published port
  (always so for IPv6 visitors), and the rate limits counted everyone as one
  caller. Caddy runs on the host network now and reads the real address; the
  app listens on loopback only. IPv6 callers are counted per /64. CI checks
  that two clients are told apart.
- **An applied import did not update the search index.** The listing, the
  categories and search kept the old prices and stock, and listed positions
  the import had unpublished (their pages answered 404). The index is now
  rebuilt — aside, then swapped — after every applied import (~2.5 s).
- **A full price list under load outran its transaction** (121 s > 120 s,
  rolled back). Unchanged rows are no longer rewritten and queries go in
  batches: a 4 000-position feed with 10 % of prices changed applies in 22 s
  with 50 clients on the site (3 s for an unchanged feed when idle); the limit
  is now ten minutes for the worst case (every price changed at peak: ~110 s).
- **The fallback mail folder lost messages** written in the same millisecond;
  100 requests sent at once by 20 customers are now 100 saved, 200 messages,
  the sixth request from one address refused — with the storefront's 99th
  percentile unchanged at under a second.

Not done, and worth doing if traffic grows: inline styles are half of every
page's bytes and much of its render time (moving them to CSS would cut both);
a second app process on another core gave +31 % (68 pages/s) for ~400 MB more.


## Docker

```bash
export ADMIN_SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
export POSTGRES_PASSWORD=$(openssl rand -hex 16)       # no default any more
export MEILI_MASTER_KEY=$(openssl rand -hex 24)        # the search service's only
docker compose up -d search
# The app's own search key, with only the actions it needs:
export MEILI_API_KEY=$(docker compose run --rm -e MEILI_HOST=http://search:7700 \
  -e MEILI_MASTER_KEY migrate npm run -s meili:key | sed -n 's/^MEILI_API_KEY="\(.*\)"$/\1/p')
docker compose up --build          # http://localhost:3000
```

**On a real server, use `deploy/install.sh` instead** — HTTPS through Caddy, the app's port
unpublished, a firewall, nightly backups and personal-data erasure as systemd timers, secrets
generated on the server. The procedure, in Ukrainian for the owner, is in
[`deploy/README.md`](deploy/README.md); the `deploy` job in CI runs it on a clean machine —
first install, then an update — on every push.

Compose brings up four services: `db` (PostgreSQL 16), `search` (Meilisearch), `migrate`
(one-shot) and `web`. `web` waits for `db` and `search` to pass their health checks and for
`migrate` to exit successfully.

> The image is built **and run** by the `image` job in CI on every push:
> migrations and seed through the migrator image, then the runtime image
> against a real database and search index, as its non-root user — pages
> answer 200, `/app/var` is writable, the container refuses to start without
> `ADMIN_SESSION_SECRET`, and no `.eml`, `.csv`, `.env` or test file is inside.
>
> Running it in CI then found a fourth: on a fresh deployment, with no import
> yet, there was no search index at all and `/uk/catalog` answered 500. The
> migrator now builds the index (see below).
>
> Three faults were found on the way, by running the standalone bundle as
> uid 1001 in a root-owned `/app` before CI could: the server could not create
> `/app/var` (every import upload failed with `EACCES`); the build's file
> tracer had packed the dev mail inbox and every CSV in the repository into the
> bundle (`npm run check:bundle` now fails on that); and `docker-compose.yml`
> gave `ADMIN_PASSWORD` a default — a published password, which D1 removed
> from the code. It has none now: set it, or the seed creates no account. What *was* checked locally is the builder's `npm run build` with
> no environment at all, as the Docker builder runs it: that exposed a database
> client created on import, which made the image unbuildable, and is fixed
> (`src/lib/db.ts`, `test/db.test.ts`).

How it works:

- **Multi-stage build** — the builder installs dependencies, generates the Prisma client and
  compiles the Next.js **standalone** bundle; the runner ships only that bundle, so there is no
  `npm install` at runtime. It runs as a non-root `nextjs` user.
- **Migrations run in a separate `migrator` image**, not in the runtime one. The Prisma CLI and
  its engines weigh ~250 MB and are not shipped to production. Apply schema changes with
  `docker compose run --rm migrate`, which runs `prisma migrate deploy`, the (idempotent)
  seed, and a reindex — so a fresh deployment has a search index before the first import
  (without one the catalogue answered 500), and a search service that lost its data is
  repaired by the same command.
- **State lives in PostgreSQL** (`geberit-db` volume) and Meilisearch (`geberit-search`),
  both persisting across restarts and image upgrades.
- The entrypoint fails fast if `DATABASE_URL` is unset and waits (up to 60 s) for the database
  to accept connections, so the container does not crash-loop while `db` is starting.
- Set `ADMIN_SESSION_SECRET` (the entrypoint refuses to start without it) and `SITE_URL` for
  correct canonical/OG URLs. `ADMIN_USERNAME`/`ADMIN_PASSWORD` seed the first owner account;
  there is no default password, and the value in `.env.example` is for local use only.
- **Runtime state** — staged imports, and local media when S3 is not configured — lives in
  `/app/var`, on the `geberit-var` volume, owned by the image's non-root user.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and every pull request. A newer
push to the same branch cancels the run it supersedes.

**`check`** — against a real PostgreSQL 16 and Meilisearch v1.22 as service
containers, never mocks (typo tolerance, atomic index swaps and transactional
imports are properties of those systems):

1. `npm ci`
2. `prisma migrate deploy` from an empty database, then `verify:schema`
3. ESLint, then `tsc --noEmit`
4. unit tests (`npm test`) — each database-backed suite creates and drops its own database
5. the test catalogue loaded through the real import gateway (`load:fixtures`), then `reindex`
6. `npm run build`; `check:bundle` — nothing from `var/`, `test/` or data files in the bundle;
   then the server started on it
7. end-to-end tests (`npm run test:e2e`) — Playwright with JavaScript off
8. `check:indexing` — robots and canonical on every URL vs. the policy table
9. `backup:db` — dump, restore into a scratch database, compare (see *Monitoring and backups*)
10. `npm audit --audit-level=high` — reports, never fixes (see *Dependencies*)

**`image`** — once `check` passes, builds the Docker image **and runs it**: the
migrator against a fresh PostgreSQL, then the runtime image as its non-root
user, checked page by page (see *Docker*). A pull request builds and runs it
and throws it away, so a Dockerfile that stops working fails the pull request
rather than the release. Only the default branch **pushes**, to
`ghcr.io/<owner>/<repo>` (lowercased — registry names must be), tagged with the commit SHA and `latest`.

**Secrets.** None to configure. The registry login uses the workflow's own
`GITHUB_TOKEN`. The database password, Meilisearch key and session secret in
the workflow are deliberately literal: they protect services that exist for the
length of one job. Nothing in the workflow reaches production.

**What has and has not been run.** The `check` sequence was run step by step in
this environment against a database created from nothing (`geberit_ci`):
every step passed — 231 unit tests, 78 end-to-end, 175 URLs, zero advisories
(the suite has grown since; the counts at the top of this file are current).
**Both jobs now pass on GitHub**, the image included — its first build
anywhere. Getting there took five runs, each failing on something the local
rehearsal could not see:

1. an end-to-end test assumed a `.env` file exists — CI has none; fixed, and
   both suites now also pass locally with no `.env`;
2. the runner's `pg_dump` is newer than PostgreSQL 16, so test restores failed
   (and were mislabelled "corrupt") — now refused up front with the fix named,
   and `PG_BIN_DIR` selects the client;
3. that check only ran in the backup step, after the unit tests needed it;
4. `ubuntu-latest` had become 26.04, with no PostgreSQL 16 client at all —
   the job is pinned to `ubuntu-24.04`;
5. registry names must be lowercase, and this repository is `site_G`.

The image is **pushed** only from the default branch, which this work is not on
yet, so nothing is in the registry until it is merged.

**Release target is not settled.** The image is published; nothing deploys it.
Where production runs (a VPS with compose, a container platform) is a decision
for the owner, and the deployment step is left out until it is made.

## Monitoring and backups

Everything here is **off until configured**; with no variables set the site
behaves exactly as before. The variables are listed in `.env.example`.

### Errors — Sentry

Every server error (pages, route handlers, server actions) reaches
`onRequestError` in `src/instrumentation.ts`, which sends it to Sentry when
`SENTRY_DSN` is set. There is no Sentry SDK: what is needed is one HTTP request
in Sentry's envelope format, and `src/lib/observability/sentry.ts` is that
request. The SDK would have wrapped the build, instrumented the browser bundle
and added megabytes to a storefront that ships almost no JavaScript.

What a report carries: the error type, message and stack, the HTTP method,
the path **without its query string**, the route and the release. What it does
not: headers, cookies, query strings, bodies, IPs, user identities. Email
addresses and phone-like numbers are scrubbed from the message too — a
database error can quote the value it failed on, and the request form takes a
name and a phone number that a third-party processor has no business holding
past the retention window (D3).

Reporting never throws and gives up after two seconds. A DSN that is set but
malformed is reported on stderr at startup; the site still starts.

*Checked:* a server started against a missing database, with the DSN pointed at
a local endpoint, delivered one envelope per failing request, with route and
stack, and without the phone number and email that were in the query string.
Not checked: delivery to sentry.io itself, which needs an account.

### Analytics and advertising — GA4, Google Ads, Meta

| Variable | What it switches on |
|---|---|
| `GA4_ID` (`G-…`) | Google Analytics 4 |
| `GOOGLE_ADS_ID` (`AW-…`) | Google Ads: remarketing with the products seen |
| `GOOGLE_ADS_LEAD_LABEL` | a sent request as a Google Ads conversion, with its value |
| `META_PIXEL_ID` | Meta Pixel (Facebook, Instagram) |
| `META_DOMAIN_VERIFICATION` | the domain verification meta tag |
| `PRODUCT_FEEDS=on` | product feeds for Merchant Center and Meta's catalogue |

Read per request, not baked into the image. IDs are checked before use; one
that is set but malformed is ignored and named at startup.

**Consent first.** With any platform on, visitors see a banner, and until they
agree nothing third-party loads and no marketing cookie is set — GA4 included.
Google is told in consent mode v2 (basic mode). Refusing is one click of the
same weight, and "Cookie settings" in the footer takes consent back: it
deletes the platforms' cookies and reloads without them.

**What each page reports**

| Page | Google | Meta |
|---|---|---|
| every page | page view | `PageView` |
| product | `view_item` | `ViewContent` |
| catalogue, category | `view_item_list` | — |
| search | `view_search_results` (Ads; GA4 counts it itself) | `Search` |
| added to cart | `add_to_cart` | `AddToCart` |
| cart / request form | `view_cart` / `begin_checkout` | — / `InitiateCheckout` |
| request sent | `generate_lead` + the conversion | `Lead` |

A request is a **lead**, not a purchase: the shop takes requests. The request
number goes along so a conversion is not counted twice. Names, phones and
addresses never do; the pixel's own collection of clicks and page data is off.

**How it is built.** No client components (CLAUDE.md): a page prints its event as
data (`MarketingEvent`), and `public/marketing.js` reports it, following
client-side navigation too. Events from Server Actions travel in a one-minute
cookie, set only for a visitor who agreed. `test/e2e/marketing.test.ts` checks
all of it in Chromium with every request to Google and Meta blocked; the server
needs the made-up IDs CI uses (`.github/workflows/ci.yml`).

**Feeds:** `/feeds/google-uk.xml`, `/feeds/meta-uk.xml` (and `-en`, `-ru`).
Published positions in production that have a photograph; `id` is the article,
the same one the events carry. Two files because the platforms spell
availability differently. English and Russian hold only positions with a name
in that language. **Off by default:** the feeds hand the manufacturer's
photographs to advertising platforms, and the right to use them is the open
question of roadmap §2.1.

### Search Console

Verify ownership with a **DNS TXT record** on the domain — it covers every
protocol and prefix and needs nothing from the code. If a meta tag is
preferred, set `GOOGLE_SITE_VERIFICATION`; it is emitted on every storefront
page. Then submit the three sitemaps (`/sitemap/uk.xml`, `/en.xml`, `/ru.xml`),
which `robots.txt` already lists.

### Database backups — with a restore every time

```bash
npm run backup:db
```

Each run **dumps, restores the dump into a scratch database, compares every
table's row count with the source, and drops the scratch database** — and only
then gives the file its final name (`var/backups/geberit-<UTC time>.dump`). The
counts come from the same snapshot the dump is made from, so live traffic
cannot make a good backup look bad or the reverse. Any failure — including a
truncated or corrupt file, which is reported in those words — deletes the
partial file and exits non-zero, so cron notices; with `SENTRY_DSN` set it is
reported there too.

- **Credentials** go to `pg_dump`/`pg_restore` through libpq's environment,
  never the command line, where other users could read them in `ps`.
- **Client and server versions must agree.** A dump from a newer `pg_dump`
  may not restore into an older server (17 writes `SET transaction_timeout`,
  which 16 rejects), so a newer client is refused before anything is written.
  `PG_BIN_DIR` points at the right one, e.g. `/usr/lib/postgresql/16/bin`.
  CI's runner has exactly this mismatch, and that is how it was found.
- **The test restore** needs `CREATEDB` on the source server, or a separate
  server in `BACKUP_VERIFY_URL` — the better option: a restore that works on
  another machine proves more.
- **Dumps hold personal data.** Files are owner-only (0600) and the directory
  0700. Verified dumps older than `BACKUP_KEEP_DAYS` (30) are deleted — never
  the newest — because otherwise data erased under the retention rule would
  live on in every older backup. An erased request therefore disappears from
  backups at most 30 days after it disappears from the database.
- **Off-site copies are not made here.** Where they go and under whose account
  is the operator's decision; a backup on the database's own disk does not
  survive that disk. Restoring for real:
  `pg_restore --no-owner --no-privileges --dbname=<empty database> <file>`.

CI runs the whole loop on every push (step 9 above).

### Off the server, encrypted

A backup on the database's own disk does not survive that disk. With
`BACKUP_S3_*` set, every verified dump is also **encrypted and sent to
object storage at another provider** (R2, B2, S3, MinIO):

- **Encrypted to the owner's public key** (RSA-4096 sealing a fresh
  AES-256-GCM key per dump). The server holds only the public key: a
  compromised server can make new backups but cannot read old ones.
  `npm run backup:keygen -- <dir>` makes the pair — `backup-public.pem` goes
  on the server (into `webapp/backup-keys/`), `backup-private.pem` stays **with the owner, off the
  server**: it is the only way to read a backup, and losing it loses them all.
- **Never unencrypted:** with a store configured and no readable key, the run
  fails before dumping anything.
- **Write-only credentials.** Delivery is proven without reading back: the
  store's ETag must equal the MD5 of the bytes sent (and the upload carries
  Content-MD5, so damaged bytes are refused). Give the key PUT and nothing
  else, and let the **bucket's lifecycle rule** delete copies after 30 days —
  then a compromised server cannot delete the backups.
- **Daily**, from cron or a systemd timer:
  `docker compose run --rm backup` (or `npm run backup:db` outside Docker).
  The `backup` image carries the PostgreSQL 16 client.
- **Restoring:**
  `npm run backup:decrypt -- backup-private.pem geberit-….dump.enc out.dump`, then
  `pg_restore --no-owner --no-privileges --dbname=<empty database> out.dump`.
  A damaged file or the wrong key is refused in so many words. **Rehearse it
  once a quarter** with a real copy: CI proves the mechanism on every push
  (dump → encrypt → a stand-in store → decrypt → a PostgreSQL archive), only a
  drill proves the keys and accounts are where they should be.

### Read-only access for the administrator

The administrator may query the database directly — to read. Changes go
through the panel, which validates them, keeps the search index in step and
journals who looked at customers' personal data; direct SQL does none of that.

```bash
npm run db:readonly-role                 # creates geberit_readonly, prints its password once
npm run db:readonly-role -- --rotate     # new password
npm run db:readonly-role -- --drop       # remove it
```

The role reads every table **except** customers' personal columns (the same
`PERSONAL_FIELDS` the retention rule erases — name the columns you want;
`SELECT *` on requests is refused), admin sessions, password hashes and the
IPs in the access journal. It cannot write; queries stop after 30 s; at most
three connections. Re-run it after a migration to cover new tables (a new
table with personal data must first be added to `src/lib/ops/readonly-role.ts`).

**Connecting:** the database port is never opened to the network. Use an SSH
tunnel, then point DBeaver, pgAdmin or psql at the local end:

```bash
ssh -N -L 5433:127.0.0.1:5432 you@the-server
# host 127.0.0.1, port 5433, database geberit, user geberit_readonly
```

In Docker the script runs in the migrator image:
`docker compose run --rm migrate npm run db:readonly-role`.

## What exists today

The data layer is complete and the interface is not. Blocks A and B of
`docs/agent-tasks.md` are done — PostgreSQL, the schema from the data contract,
the import gateway with validation, snapshots and rollback, prices with the EUR
rate and overrides, and the search index — as are C1–C3: category pages, product
pages, the three locales, the indexing policy, and the cart and request form —
so all of blocks A, B and C are complete. Block D is the admin panel and its
security, block E the image pipeline, CI and monitoring. All of block D is done — D1
(authentication security), D2 (the admin panel), D3 (personal-data retention) — and so are
E1 (the image pipeline, built but not run against the real CDN, see *Images*) and E2
(continuous integration), and E3 (monitoring and backups) — so all of blocks A–E are done.
What remains is outside the agent's remit: the legal questions (image rights, cookie
consent, the legal pages), accounts (Sentry, GA4, Search Console, object storage), and
choosing where production runs.

Working routes (storefront routes exist under each of `/uk`, `/en`, `/ru`):

- `/` — redirects to `/uk`
- `/uk` — home, server-rendered
- `/uk/catalog`, `/uk/category/<slug>` — server-rendered listings, facets from the index
- `/uk/product/<slug>` — article, gallery, attributes, price, availability, documents
- `/uk/cart`, `/uk/request`, `/uk/request/sent` — cart and the request form, both `noindex`
- `/sitemap/{uk,en,ru}.xml`, `/robots.txt` — one sitemap per locale
- `/admin` — dashboard: catalogue counts, positions missing from the feed,
  active price overrides, the EUR rate, the last import
- `/admin/catalog`, `/admin/catalog/<article>` — publication, stock, three-language text
- `/admin/requests`, `/admin/requests/<id>` — customer requests and their statuses
- `/admin/imports`, `/admin/imports/<id>` — upload, preview, journal, rollback
- `/admin/prices` — active price overrides, open-ended ones called out
- `/admin/settings` — the EUR rate (owner only)
- `/admin/login`, `/admin/users` — authentication and admin accounts
- `/media/<key>` — mirrored images, when stored on local disk

The storefront and the admin panel have **separate root layouts** (`src/app/[locale]`
and `src/app/(admin)`): the admin panel has no locale prefix and no place in a
sitemap, and giving it its own layout keeps it from acquiring one by accident.

**The pre-rewrite storefront was removed rather than patched.** It loaded all
4 000 positions into a client-side context and filtered them in the browser —
the exact practice CLAUDE.md forbids, and the reason the old site is not
indexed. Making it compile against the new schema would have entrenched that.
Its markup is in git history (`git show c2d1499^:webapp/src/components/...`) for
the rebuild, and the design system is untouched in `src/app/globals.css`.

Removed with it, permanently: promo codes, bundles, reviews, comparison,
wishlist, the store locator, warranty registration, and the checkout/orders
flow — all outside the MVP. Orders are replaced by `OrderRequest`: the site
takes a request, and a manager raises the invoice in 1C.

## Project layout

```
prisma/schema.prisma      data model, per the data contract
prisma/seed.ts            bootstrap only: EUR rate placeholder + first admin
src/lib/import/           import gateway — parse, validate, apply, snapshot, roll back
src/lib/search/           Meilisearch documents, index settings, synchronisation
src/lib/pricing.ts        EUR → override → rate → hryvnia; VAT already included
src/lib/settings.ts       the EUR rate and other site settings
src/lib/db.ts             Prisma client (pg driver adapter)
src/lib/locale.ts         locales, path prefixes, hreflang, translation fallback
src/lib/seo/indexing.ts   the indexing policy: robots and canonical per URL shape
src/lib/cart/            cart cookie, request validation, submission, the two emails
src/lib/rate-limit.ts    fixed-window limiter for the request form and admin login
src/lib/mail.ts          Resend over HTTPS, or an .eml dev inbox when unconfigured
src/lib/admin-auth.ts    session secret, tokens, password hashing — no fallbacks
src/lib/admin-session.ts the server-side session registry: issue, resolve, revoke
src/instrumentation.ts   startup checks (no session secret, no start); server errors to Sentry
src/lib/admin/           admin service layer: import staging, actions, search snapshot,
                         personal data: retention, erasure, the access journal
src/lib/media/           image derivatives, storage (local disk or S3), srcset
src/lib/observability/   error reports to Sentry — what is sent and what never is
src/lib/ops/backup.ts    dump, test-restore, compare, prune
src/components/analytics.tsx  GA4, storefront only, off unless configured
src/proxy.ts              exposes the request path to server components
src/app/[locale]/         storefront, one root layout per locale
src/app/(admin)/          admin panel, its own root layout, no locale prefix
scripts/reindex.ts        rebuild the search index from the database
scripts/verify-schema.ts  schema round-trip against the data contract
scripts/check-indexing.ts robots/canonical on the running site vs. the policy table
scripts/load-fixtures.ts  the test catalogue, through the import gateway
scripts/purge-personal-data.ts  the scheduled retention sweep
scripts/mirror-media.ts   image mirroring — gated on legal clearance, see Images
scripts/backup-db.ts      a backup that is restored before it is kept
scripts/check-bundle.ts   what the build packed into the server bundle
test/                     unit suites; test/e2e/ over HTTP; fixtures in test/fixtures/
.github/workflows/ci.yml  CI: checks on every push, the Docker image on the default branch
```

### Dependencies

`npm audit` reports **zero vulnerabilities**, with or without `--omit=dev`.

Getting there took two steps rather than `npm audit fix`, whose only suggestion
was to *downgrade* Prisma to 6.x — which would undo the schema and the driver
adapter, a regression rather than a fix. Instead:

- `next` and `prisma` moved to the newest release inside the majors the stack
  pins (now 16.4.6 and 7.10.0), which cleared the `postcss`, `nanoid` and `sharp`
  advisories, and later a critical one in Next itself;
- the rest were reached only through the Prisma **CLI** or other tooling, so
  `overrides` pin patched releases inside their own majors: `deepmerge-ts`,
  `effect`, `fast-uri`, `js-yaml`, `mysql2`, `source-map-js`, `zod`.

CI runs `npm audit --audit-level=high` on every push, so the next advisory
arrives as a failed check rather than as a surprise.

One runtime dependency was added on purpose: **`qrcode-generator`** (2.0.4,
pinned exactly; MIT, no dependencies of its own). It draws the QR code an
authenticator app scans when two-factor sign-in is set up. A QR code is the
setup every app expects, and its encoding — versions, masks, Reed–Solomon — is
not something to write by hand for one screen. The one-time codes themselves
need no library: `src/lib/totp.ts` is RFC 6238 on `node:crypto`, checked
against the RFC's own test vectors.

The Prisma CLI itself is now a devDependency. It generates the client, runs
migrations and seeds; application code never imports it and the runtime image
never ships it. The Docker builder installs devDependencies deliberately — see
the note in the Dockerfile before adding `--omit=dev` to it.
