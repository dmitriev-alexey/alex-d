# CLAUDE.md

Project memory for Claude Code. Read this first; deeper detail lives in
[`ai-docs/`](ai-docs/index.md) (start at `ai-docs/index.md`).

## What this is

Personal résumé / portfolio site for **Alexey Dmitriev** — a small
Node.js + Express app that renders a single page (EJS), generates a
résumé PDF on the fly, and exposes a read-only JSON REST API (+ Swagger
UI) — all from the same JSON content. Deployed on
Render at https://alex-d.onrender.com (auto-deploys from `master`).

## Tech stack

- Node.js (`engines: 18.x`) + Express 4
- EJS server-side templating (`templates/index.ejs`)
- `pdfmake` for server-side PDF generation
- `swagger-ui-express` for the API docs (OpenAPI 3 spec in `openapi.js`)
- `compression` (gzip) + `express-minify` (css/js minify), `serve-static`,
  `express-robots-txt`
- Front-end: a purchased theme (jQuery / Materialize / owl-carousel /
  sweetalert / Yandex Maps) under `public/assets/`. Yandex Maps is
  lazy-loaded; jwplayer was removed (unused).

## Layout

```
index.js                 routing + middleware (page, PDF, SEO files, REST API)
openapi.js               OpenAPI 3.0 spec for /api/* (served raw + via Swagger UI)
lib/data.js              loads & enriches all content from data/ (once, at startup)
lib/contacts.js          phone/email masking + obfuscation helpers
lib/resumePdf.js         builds the résumé PDF (pdfmake) from the data
lib/llmsTxt.js           builds the /llms.txt body from the data
scripts/build-docs.js    regenerates public/docs/*.pdf from data (npm run build:docs)
data/*.json.file         site content (NON-public — see gotchas)
templates/index.ejs      the single rendered page
templates/error404.ejs   404 page
public/                  static assets, images, docs, favicon (served as-is)
ai-docs/                 detailed docs + navigation index
```

Routes (all in `index.js`): `GET /` (page), `/resume.pdf` (generated PDF,
no-cache), `/manifest*`, `/llms.txt`, `/sitemap*`, REST API
`/api/{author,skills,stack,educations,categories,works,projects}` (public, CORS
`*`, `no-store`, absolute image/PDF URLs, `?category=` filter on
projects), API docs `/api-docs` (Swagger UI) + `/api/openapi.json`
(Basic Auth if `SWAGGER_PASSWORD` is set), 404 fallthrough.

## How to run / verify

```
npm install          # deps are NOT committed (node_modules is gitignored)
npm start            # === node index.js, serves on PORT or 6000
```
Smoke test: `GET /` → 200, `GET /resume.pdf` → 200 (application/pdf),
`GET /manifest.json` → 200, `GET /llms.txt` → 200 (text/plain),
`GET /api/author` → 200 JSON with **only masked** contacts,
`GET /api-docs/` → 200 (or 401 when `SWAGGER_PASSWORD` is set),
`GET /json/*` → **404** (must stay 404).

Env vars: `PORT` (default 6000), `SWAGGER_PASSWORD` (enables Basic Auth on
the API docs; unset = docs open), `SWAGGER_USER` (default `admin`). Set on
Render under Environment.

## Critical conventions & gotchas

- **Content lives in `data/`, NOT `public/`.** These files hold the
  plaintext phone/email. They were once under `public/json/` and got
  served raw (`GET /json/author.json.file` leaked contacts), defeating the
  contact protection. **Never move them back under `public/`.**
- **`.json.file` extension** is an existing convention for the content
  files — keep it; loaders in `lib/data.js` expect those names.
- **Contacts are never printed raw in the HTML *or in bot-facing files*.**
  `lib/contacts.js` masks them (`+375 25 *** ** 93`) and ships a
  reversed-base64 blob that `public/assets/js/contact-protect.js` decodes
  only on click (and on reveal it swaps `role="button"`→ real `tel:`/
  `mailto:` link). `/llms.txt` and the schema.org JSON-LD also omit
  contacts on purpose. The **PDF keeps plaintext contacts** (fetched on
  request, not crawled).
- **The user asked NOT to edit the résumé data files casually.** `data/`
  edits happen only on explicit request. (Structural additions like
  `experienceStartDate` / `myStory` were done with explicit approval.)
- **Static PDFs are generated, not hand-made.** `public/docs/DmitrievAlexeyCV.pdf`
  and `DmitrievAlexeyAboutProjects.pdf` come from `npm run build:docs`;
  after editing `data/` re-run it and commit the PDFs. The 2023 originals
  are kept as `*_2023.pdf` (user asked to keep them on disk, unlinked).
- **Role line = `author.headline`** — don't hardcode a job title in
  templates/PDF/llms/JSON-LD. The tech list is `data/stack.json.file`
  (grouped); skill bars stay in `skills.json.file` (user's choice).
- **Dynamic fields** (computed in `lib/data.js`, don't hardcode): `age`
  and `experienceYears` from birth/`experienceStartDate` dates; the
  `{{years}}` token in `author.myStory` is resolved once and shared by
  both the page and the PDF; `author.structuredData` (schema.org Person
  JSON-LD, no contacts) for the page head.
- **Don't hand-edit the theme CSS** (`public/assets/css/*`, `libs/*`).
  Site-specific styles/overrides live in the small `contact-protect.css` /
  `stack.css` / `a11y.css` (loaded last). `stack.css` also pins the skill
  slider arrows (`#skill .skl-ctrl { top: 387px }` on ≥992px — the theme
  positions them in % of the section height, which grew with the chips) and
  bottom-anchors the bar labels so two-line names don't hit the dot. The framework files (`materialize.min.css`,
  `animate.min.css`, `bootstrap.css`, `font-awesome.min.css`) are now
  **PurgeCSS-processed** (unused selectors stripped) — if the markup gains
  new classes, re-run PurgeCSS (scan `templates/*.ejs` + all JS, safelist
  owl/waves/modal/animate states) rather than editing by hand. Editing the
  theme's markup via ARIA is fine; the theme keys off classes/`data-*`,
  not `role`/`aria`.
- **Images:** the served `.jpg` under `public/images` were optimized
  in place (mozjpeg + ≤1600px). The `public/images/projects/_png` folder
  is **source masters — keep it, don't serve/delete it** (nothing links to
  it). Re-optimize by re-compressing served files in place (no path
  changes), never by touching `_png`.
- **Middleware order matters:** security headers → `compression()` →
  `/api-docs` (Swagger UI) → `express-minify` → static. Swagger UI must stay
  mounted **before** `express-minify`: its ~1.6 MB pre-minified bundle gets
  re-uglified per request otherwise, which hung `/api-docs` on Render.
- **`trust proxy` is on** so `req.protocol` is `https` behind Render — the
  API's absolute URLs (`absUrl()` in `index.js`) depend on it.
- **`node_modules` is gitignored and untracked** — rely on
  `package-lock.json` + install-on-build. Don't commit it.
- **Known dead code (left intentionally, not yet cleaned):** unused
  `var ejs` and `ensureSecure()` in `index.js`.

## Git / deploy workflow

- Historically developed on **`dynamic_pdf`**; it is now **behind
  `master`** (the REST API landed via PR #1 from
  `feature/rest-api-swagger`, later fixes went straight to `master`).
  Before working on `dynamic_pdf` again, bring it up to `master` first.
  Cloud sessions may be assigned their own branch — use that one.
- **`before_ai`** is a frozen backup branch (state before this AI work) —
  **never touch it.**
- Merge to **`master`** only when the user says "подмержи" (merge). Pushing
  `master` triggers the Render deploy. Use `--no-ff` merges.
- After a merge, `node_modules` may get pruned from the working tree
  (it was historically tracked); run `npm install` locally before testing.

## Done so far (high level; details in ai-docs/features.md)

Dynamic `/resume.pdf`; content externalized to `data/` with dynamic
`age`/`experienceYears`; contact anti-scraping (+ moved data out of
`public/`); `/llms.txt`, canonical, JSON-LD, robots/sitemap fixes;
accessibility pass; security (`npm audit fix`, untracked `node_modules`,
baseline security headers + HTML `Cache-Control`), Heroku cleanup;
`index.js` refactor; page-load perf (removed `ga.js` / jwplayer /
`roboto-bak`, lazy Yandex Maps, JPEGs optimized ~30%); PurgeCSS on the
framework CSS (~130 KB off render-blocking); Lighthouse a11y pass (zoom
restored, aria-label + contrast fixes → Accessibility 92); read-only REST
API + Swagger UI for a mobile client (PR #1), Swagger moved before
`express-minify` (hang fix), optional Basic Auth on the API docs, second
`npm audit fix` (0 vulnerabilities). New AIBY projects (DramaBay,
DeepScope, Coin ID, Chaser) added; tech stack refreshed (Dec 2026):
`headline`, new `myStory`, `stack.json.file`, per-job `stack`, per-project
`period`/`tech`, `/api/stack`, regenerated CV/AboutProjects PDFs; fixed raw
phone example in the OpenAPI `Author` schema.

## Open follow-ups (not done)

- **Visual pass, remaining:** theme logo still says "MAFIBAND". (Stack
  chips under the skill bars are done — `public/assets/css/stack.css`.)
- Missing data to ask about: `period` for recent AIBY projects, `tech` for
  WarInform / Cloudlet / Fortune Telling.
- Font subsetting (unused Roboto weights, big SVG icon-font fallbacks).
- Dead-code cleanup (`var ejs`, `ensureSecure`), unused static HTML in
  `public/` (`blog.html`, `single.html`, …).
- API routes + helpers (`absUrl`, `worksWithAbsUrls`, `swaggerAuth`) sit in
  `index.js`; could move to `lib/api.js` to keep `index.js` thin.
- No tests / no config layer yet; `engines.node` pinned at 18.x (EOL-ish).
