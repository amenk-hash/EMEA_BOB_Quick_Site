# EMEA Book of Business

Standalone Next.js app: EMEA merchant accounts for the named Account Executives, with the same tabbed layout as the internal Quick Book of Business reference.

**Data is loaded from BigQuery** (`shopify-dw`) using the **same SQL and access model as Data Portal MCP** (`query_bigquery`). The Next.js API cannot invoke Cursor’s MCP at runtime; it uses `@google-cloud/bigquery` with GCP ADC (same as `uvx data-portal-mcp`). There is no mock or demo dataset.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Data Warehouse access

The API runs `EMEA_BOB_ACCOUNT_SQL` (`GET /api/emea-book-of-business`). **Pipeline** is **all open qualified opps on each account** (Banff EMEA scope), summed by **account owner** for AE charts — not filtered by `salesforce_owner_name`. See `bq-query.ts`. You need:

- `GOOGLE_APPLICATION_CREDENTIALS` pointing at a service account JSON, **or** valid [gcloud Application Default Credentials](https://cloud.google.com/docs/authentication/application-default-credentials)
- Permission to query project **`GCP_PROJECT_ID`** (defaults to **`shopify-dw`**)

This repo uses **Next.js API routes** (`/api/emea-book-of-business`) today, so **`next.config.js` does not use `output: 'export'`** — a single `quick deploy` of a static `out/` folder would **not** run those routes.

### Why the US / SI Book of Business can still “live on Quick”

[`quick deploy`](https://quick.shopify.io) (see `quick deploy --help`) publishes **static** sites: the folder must contain **`index.html`** or **`200.html`**. That does **not** run a Node server for Next API routes.

Internal Book of Business experiences (e.g. SI-facing **`sibookofbiz.quick.shopify.io`** in `emea-ae-book-of-business.md`) can still appear “on Quick” because they usually use one of these patterns:

1. **Static UI on Quick + API elsewhere** — HTML/JS built with `next export` / Vite / etc., calling a **separate** HTTPS API (Cloud Run, internal gateway, etc.) that talks to BigQuery. Quick only hosts the shell; **data never required a Node process on Quick itself**.
2. **Different product** — Not this Next.js repo; may be another stack or an embedded tool. **Ask the team that owns that site** for the exact deploy playbook if you need parity.

**Quick Data Warehouse (recommended for `*.quick.shopify.io`):** use the Vite bundle in **`quick-site/`**. It calls **`quick.auth.requestScopes`** (BigQuery) and **`quick.dw.querySync`** with the same `EMEA_BOB_ACCOUNT_SQL` as the Next API, then runs the same aggregation client-side.

**Step-by-step:** see **[`quick-site/README.md`](quick-site/README.md)** (build → upload **`dist/index.html`** + **`dist/assets/`** → open your Quick URL → approve BigQuery).

Quick summary:

```bash
cd quick-site && npm install && npm run build
```

Then upload **everything inside `quick-site/dist/`** (`index.html` + `assets/`) so relative URLs keep working.

Local dev without Quick: run **`npm run dev`** in the repo root (port 3000) and **`npm run dev`** in **`quick-site/`** (port 5173); Vite proxies **`/api`** to Next so the dashboard loads via **`GET /api/emea-book-of-business`**. Alternatively set **`VITE_EMEA_BOB_API`** to a full URL.

**Alternative:** static UI on Quick + **separate** HTTPS API (Cloud Run, etc.) — set **`VITE_EMEA_BOB_API`** at build time to that API’s URL.

### Field mapping (Excel / Google Sheet)

Warehouse ↔ UI mapping, pipeline logic, and **not-yet-implemented** metrics (e.g. RevOps PBR in USD):

- **Google Sheet (live copy):** [EMEA Book of Business — Data sources (DW mapping)](https://docs.google.com/spreadsheets/d/1dyz-SxzjNVB1Pqi6SBUgni39uPaWpBnB6iwIB65nZ3Y/edit) — same content as the CSV below; move or copy in Drive as needed.
- **Local CSV:** `docs/data-sources.csv` (open in Excel or upload to Sheets).

## Deploying a quick site (Vercel, Cloud Run, etc.)

1. **Credentials:** In production, set **`GOOGLE_APPLICATION_CREDENTIALS`** to a **service account JSON** (or use the platform’s GCP integration / workload identity) with **BigQuery Job User** + read access to `shopify-dw` datasets your SQL touches. Personal ADC from `gcloud auth` does not work on hosted builders unless you inject a key.
2. **Environment:** Set **`GCP_PROJECT_ID=shopify-dw`** (or your project) in the host’s env.
3. **Freshness:** Each load calls **`GET /api/emea-book-of-business`**, which runs BigQuery **live** (`dynamic = 'force-dynamic'`, API responses use **`Cache-Control: no-store`**). Colleagues always get **whatever the warehouse contains at request time** — there is no app-side stale cache.
4. **Warehouse lag:** `shopify-dw` tables refresh on Data Warehouse schedules (not this app). If numbers trail Salesforce by hours, that’s **pipeline SLA**, not the Next.js deploy. Use the in-app **Refresh** to re-query after DW loads.
5. **Optional:** Put the site behind **Google SSO** or IP allowlisting if the data is sensitive; the API is not authenticated by default.

## Related

See `../emea-ae-book-of-business.md` in the SE Assistant workspace for SQL filters and Quick UI parity notes.
