# Architecture

## Overview

A minimal server-rendered site: Express serves one EJS page, a
generated PDF and a read-only JSON REST API, all fed by JSON content
loaded once at startup. There is no database and the page itself does no
client-side data fetching — the content is baked into the process memory
at boot. The API exists for an external (mobile) client.

## Startup flow

1. `index.js` requires `lib/resumePdf` + `lib/llmsTxt` and calls
   `require('./lib/data').load()` → returns the full content object.
2. `lib/data.js`:
   - reads each `data/*.json.file` (paths resolved via
     `path.join(__dirname, '..', 'data')`, not the process cwd),
   - enriches the `author` object (see data-model.md → derived fields):
     `age`, `experienceYears`, resolved `myStory`, the masked/obfuscated
     contact fields (via `lib/contacts.js`), and `structuredData` (JSON-LD),
   - returns `{ author, skills, works, educations, categories, manifest }`.
3. `index.js` builds the `/llms.txt` body once (`llmsTxt.build(data)`),
   sets `trust proxy` (so `req.protocol` is `https` behind Render), wires
   middleware in this order and registers routes:
   1. security headers (nosniff, SAMEORIGIN, Referrer-Policy, HSTS),
   2. `compression()` (gzip),
   3. `/api-docs` → `swaggerAuth` + Swagger UI (mounted **before** minify —
      see features.md §10),
   4. `express-minify`,
   5. `/images` CORS header (must stay **before** `serve-static`),
   6. `serve-static` on `public/` (183d max-age, HTML 1h),
   7. `express-robots-txt`,
   8. routes, then `/api` CORS/no-store middleware + API routes, then 404.
4. Listens on `process.env.PORT || 6000`.

All of this happens once. Requests never re-read the filesystem for
content (the only per-request file-ish work is building the PDF buffer).

## Request handling

- `GET /` → `res.render('index', { author, skills, works, educations,
  categories })`. The template renders the whole single-page site.
- `GET /resume.pdf` → stamps one `generatedAt = new Date()`, calls
  `resumePdf.generateResumePdfBuffer({...data, generatedAt})`, sets
  `Content-Disposition` with a timestamped filename and **no-cache**
  headers, and sends the buffer. Regenerated on every request (see
  features.md).
- `GET /manifest*` → sends `data.manifest` as `application/json`.
- `GET /llms.txt` → sends the prebuilt `llmsTxtBody` as `text/plain`.
- `GET /sitemap*` → sends `sitemap.xml`.
- `GET /api/*` → JSON from the in-memory `data`. Relative image/PDF paths
  become absolute via `absUrl(req, p)` (uses `req.protocol` + host);
  `works`/`educations` are deep-copied before rewriting so the shared data
  is never mutated. `/api/author` whitelists fields (no raw contacts).
- `GET /api-docs`, `/api/openapi.json` → spec from `openapi.js`, guarded by
  `swaggerAuth` (Basic Auth, timing-safe compare) only when
  `SWAGGER_PASSWORD` is set.
- Fallthrough middleware → logs the URL and renders `error404`.

The rendered page also lazy-loads the Yandex Maps SDK: an inline
IntersectionObserver injects the maps script + `my_poi.js` only when the
Contact `#map` nears the viewport, keeping it off the initial load.

## Why the modules are split this way

`index.js` was originally a single file mixing file reads, business logic,
helper functions and routing, all around a shared mutable `authorJson`.
It was split so `index.js` is only routing/wiring, `lib/data.js` owns
loading + derivation, and `lib/contacts.js` owns the contact-masking
rules. This is organizational only — no runtime/perf change, since data
is still loaded once and served from memory.

## Performance note

Server-side rendering is cheap here; load time is dominated by front-end
assets, not the Node layer. A perf pass already removed dead analytics
(`ga.js`) and jwplayer, lazy-loaded Yandex Maps, and optimized the served
JPEGs (~30%), and PurgeCSS later cut ~130 KB of framework CSS
(features.md §7, §9). Remaining lever: font subsetting (CLAUDE.md →
follow-ups).
