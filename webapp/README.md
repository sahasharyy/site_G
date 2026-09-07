# Geberit Store — full-stack implementation

A fully functional Geberit e-commerce site **and admin panel**, implemented from the
Claude Design handoff prototype in `../project/Geberit Store.dc.html`. The visual design
faithfully reproduces the **Industry** blueprint design system (steel-blue on a light
technical ground, Barlow Condensed headings, square hairline-framed "blueprint" cards with
corner registration marks).

## Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Prisma 7** ORM over **PostgreSQL 16** (`@prisma/adapter-pg` driver adapter)
- No CSS framework — the Industry design tokens/classes live in `src/app/globals.css`
- Storefront state (cart, wishlist, compare, language, recent searches, this-browser's own
  orders) persists client-side in `localStorage`, mirroring the original prototype
- Catalog, orders, promo codes and warranty registrations persist server-side in the DB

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
npm test                    # 86 tests — import gateway, pricing, search index
npm run verify:schema       # schema round-trip against the data contract
npm run reindex             # rebuild the search index from the database
```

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
ADMIN_SESSION_SECRET="<random hex>"      # signs the admin session cookie
```

**PostgreSQL only** — SQLite is not a supported target. Both the schema and the
driver adapter are Postgres-specific.

## Docker

```bash
export ADMIN_SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
docker compose up --build          # http://localhost:3000
```

Compose brings up three services: `db` (PostgreSQL 16), `migrate` (one-shot) and `web`.
`web` waits for `db` to pass its health check and for `migrate` to exit successfully.

How it works:

- **Multi-stage build** — the builder installs dependencies, generates the Prisma client and
  compiles the Next.js **standalone** bundle; the runner ships only that bundle, so there is no
  `npm install` at runtime. It runs as a non-root `nextjs` user.
- **Migrations run in a separate `migrator` image**, not in the runtime one. The Prisma CLI and
  its engines weigh ~250 MB and are not shipped to production. Apply schema changes with
  `docker compose run --rm migrate`, which runs `prisma migrate deploy` followed by the
  (idempotent) seed.
- **State lives in PostgreSQL**, on the `geberit-db` volume — products, orders and admin
  accounts persist across restarts and image upgrades.
- The entrypoint fails fast if `DATABASE_URL` is unset and waits (up to 60 s) for the database
  to accept connections, so the container does not crash-loop while `db` is starting.
- Set `ADMIN_SESSION_SECRET` (the entrypoint warns if it is missing) and `SITE_URL` for correct
  canonical/OG URLs. `ADMIN_USERNAME`/`ADMIN_PASSWORD` seed the first owner account.

## Storefront (public)

- `/` — home: hero + search, category tiles, popular products, promo band, trust cells
- `/category/[id]` and `/category/all` — listing with sidebar **facet finder** (material,
  colour/finish, warranty), category + price-range filters, sort, reset
- `/search?q=` — search across name/tagline/article/category, with popular + recent chips
- `/product/[id]` — spec sheet, finish/colour swatch selector, quantity stepper, star reviews
  with a **"Write a review"** form (name + star rating + text), **related products** (admin-picked
  links, or automatic same-category suggestions when none are set); live stock states
  (in stock / low / out of stock / pre-order)
- `/cart`, `/checkout`, `/checkout/confirmation` — full cart → checkout → order flow
- `/orders` — order tracking (Received → Packing → Shipped → Delivered) for this browser's
  orders plus lookup of any order by number
- `/bundles`, `/wishlist`, `/compare`, `/stores`, `/warranty`
- **UA / EN** language toggle throughout (persisted)
- Responsive: below ~1080px the header nav collapses into a hamburger **slide-in
  drawer** (search, categories, secondary links, language toggle)

Prices, discounts, delivery and totals are **recomputed on the server** at checkout — the
client is never trusted for money.

**Inventory is real.** Each product carries an on-hand `stockQty` (plus a `preorder` flag for
items sold before stock arrives). Checkout rejects an order when the requested quantity —
summed across a product's cart lines — exceeds what's on hand, and **decrements the count on
every purchase**. The storefront badge is derived from the count: `0` → out of stock,
`1–5` → "only N left", above that → in stock; pre-order items bypass the check. Admins set
quantities directly and restock from the product form.

Demo promo codes: `GEBERIT10`, `WATER15`, `DUOFIX20` (manage more in the admin panel).

### SEO

Product and category pages emit per-page `<title>` / meta description / canonical and
Open Graph + Twitter cards (the OG image is the product photo when one is set). Product
pages also embed **schema.org `Product` JSON-LD** (price, currency, availability,
aggregate rating) for rich results. `/sitemap.xml` lists every category and product and
`/robots.txt` disallows `/admin` and `/api`. Set `SITE_URL` so absolute URLs are correct
in production.

## Admin panel

Visit **`/admin`** (linked from the storefront footer). Log in with the seeded owner
(`ADMIN_USERNAME` / `ADMIN_PASSWORD`, default `admin` / `geberit-admin`). Sessions are an
HMAC-signed, http-only cookie carrying the admin's id and role; every `/admin/*` page and
`/api/admin/*` route verifies it. Passwords are stored as salted `scrypt` hashes.

**Roles:** `OWNER` can do everything including managing other admins; `EDITOR` can manage
the catalog, orders, reviews, promos and stores but not admin accounts.

- **Dashboard** — order count, revenue, product count, low/out-of-stock alerts, recent orders
- **Products** — full CRUD: bilingual copy, price, sale rate, badge, unit, **stock quantity**
  and pre-order flag, warranty eligibility, editable **specifications** and **finishes/colours**,
  and a **product photo** upload (JPEG/PNG/WebP ≤ 3 MB, stored in the DB and served by
  `/api/images/[id]`; the storefront falls back to the blueprint icon when there's no photo),
  plus **linked products** — pick which items appear in this product's "Related products" row
  (in the order picked; leave empty for automatic same-category suggestions)
- **Categories** — create/edit/delete categories with bilingual names, sort order and a
  picker for which blueprint icon the storefront draws; deletion is refused while products
  still reference the category
- **Bundles** — create/edit/delete promo bundles, picking member products and a set price
- **Orders** — every order with customer/delivery/payment detail; update fulfilment status
  (reflected on the customer's `/orders` tracker)
- **Reviews** — moderate customer-submitted reviews (list newest-first, delete)
- **Promo codes** — create, activate/deactivate, delete
- **Stores** — create/edit/delete showrooms shown on the public store locator
- **Admins** (owner only) — create admins, change roles, reset passwords, delete
  (with guards: can't delete yourself or remove the last owner)

Admin edits are reflected live on the storefront (pages render per-request).

## Project layout

```
prisma/schema.prisma      data model
prisma/seed.ts            seed data ported from the prototype
src/lib/                  db client, i18n, pricing, order logic, admin auth, serializers
src/context/              client providers (lang, cart, wishlist, compare, recent, promo, …)
src/components/           Header, Footer, ProductCard, listing/detail views, admin components
src/app/                  routes (storefront + admin + API)
```
