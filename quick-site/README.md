# EMEA Book of Business — Quick (static upload)

This folder builds a **static** site (`dist/`) that loads data with **Quick Data Warehouse** (`quick.auth` + `quick.dw.querySync`) when served at **`https://<subdomain>.quick.shopify.io`**.

---

## Step-by-step: build and upload

### 1. Install dependencies (once per clone, or after dependency changes)

```bash
cd emea-book-of-business/quick-site
npm install
```

### 2. Produce the files Quick needs

```bash
npm run build
```

This creates **`dist/`** with:

- **`index.html`** — the only HTML entry (use this one, not `index.html` in the parent `quick-site/` folder).
- **`assets/`** — one or more **`.js`** and **`.css`** files (hashed names).

### 3. Upload to Quick

1. Open **Quick** in your browser (drag-and-drop “DROP YOUR FILES HERE”).
2. Choose your **subdomain** if prompted (site URL: `https://<subdomain>.quick.shopify.io`).
3. Upload **everything inside `dist/`**:
   - **`index.html`**
   - the **`assets`** folder (entire folder, not only one file)

Keep the same layout as on disk: `index.html` next to `assets/`, so the script/style links work.

### 4. Open the live site

Visit **`https://<subdomain>.quick.shopify.io`**.

### 5. First-time BigQuery access

On first load, the app requests **BigQuery** scope so **`querySync`** can run. **Approve** the Google/OAuth prompt if it appears. If you see an error, use **Retry** after approving.

You need **warehouse access** to `shopify-dw` under your Shopify identity (not `GOOGLE_APPLICATION_CREDENTIALS` on your laptop — that applies to the **Next.js** app in the parent folder, not this Quick bundle).

---

## After changing the app

1. Edit code in the repo (shared components live under **`../src/`**).
2. Run **`npm run build`** again in **`quick-site/`**.
3. Re-upload the **new** contents of **`dist/`** (replace old files).

---

## Local development (without Quick)

Terminal A — Next API (BigQuery via ADC):

```bash
cd emea-book-of-business
npm install
npm run dev
```

Terminal B — Vite (proxies `/api` to port 3000):

```bash
cd emea-book-of-business/quick-site
npm install
npm run dev
```

Open **http://localhost:5173**. The dashboard loads data via **`GET /api/emea-book-of-business`** on the Next server.

Optional: set **`VITE_EMEA_BOB_API`** to a full URL to the JSON API (e.g. another environment).

---

## Troubleshooting

| Symptom | What to try |
|--------|-------------|
| Blank page or no styles | You uploaded only `index.html` — add the **`assets/`** folder next to it. |
| Wrong “Not on Quick / VITE_EMEA_BOB_API” on Quick | Rebuild with the latest code and re-upload **`dist/`**. The app treats **`*.quick.shopify.io`** and **`quick.shopify.io`** as Quick. |
| `window.quick` / Data Warehouse errors | Open the site from the **Quick URL**, hard-refresh; confirm DW is enabled for your Quick site. |
| Works locally but not on Quick | You’re not using **`dist/`** output — always run **`npm run build`** and upload **`dist/`** (not the repo root `quick-site/index.html`). |
