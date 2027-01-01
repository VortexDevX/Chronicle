# Chronicle: Project and Operations Guide

This document describes the current implementation of Chronicle, a hosted personal media tracking platform and built-in novel reader. It is intended for maintainers making changes across the web app, API, database, scraper, notifications, object storage, and Android shell.

Source code and deployed configuration are authoritative. The root `README.md` is the user-facing product overview and onboarding guide; this guide retains all technical operations, architecture, local development, Docker, CI/CD, cron scheduling, novel upload/storage, API reference, and Android release documentation. Always confirm live environment and scheduler settings against deployment dashboards before modifying production schedules.

## Product boundaries

Chronicle is a hosted personal media tracking platform (not a self-hosted or open-source product) combining two related experiences:

- A private, account-scoped tracker focused on **automatic release tracking for Manhwa and Donghua** (with Android push and Telegram alerts), alongside manual tracking for **Anime** and **Light Novels**. People manage their own progress, status, ratings, notes, covers, shelves, and activity.
- A hosted novel catalogue and reading room with chapter navigation, bookmarks, saved reader preferences, and an administrator upload workflow.

Manhwa and Donghua entries can have tracker URLs for scheduled remote progress checks. Anime and Light Novel progress is manually managed. Scraped progress is discovery information: `latest_remote_progress` is separate from the user-owned `progress_current` and must never silently advance it.

Chronicle does not stream anime or donghua or host comic/manhwa chapters; its separate novel reading room serves administrator-published catalogue content.

Public SEO content is a product description, not a public view of any user's collection. Do not expose account data or add fabricated library totals to public pages.

### Public SEO and discovery routes

| Route | Purpose |
| --- | --- |
| `/` | Public product overview emphasizing automatic manhwa and donghua release tracking, anime and light novels, and the novel reading room |
| `/download` | Official Android APK release information, install guide, and checksum context |
| `/robots.txt` | Search and AI crawler policy (`app/robots.ts`) |
| `/sitemap.xml` | Public canonical URL inventory (`app/sitemap.ts`) |
| `/manifest.webmanifest` | Web app manifest (`app/manifest.ts`) |
| `/llms.txt` | Machine-readable product facts (`public/llms.txt`) |
| `/api/og` | Dynamic Open Graph preview image (`app/api/og/route.tsx`) |

Private dashboard, login, and password-reset routes emit `noindex` metadata.

## Runtime map

```text
Browser / Android WebView
        │
        ├── Next.js App Router pages and client components
        ├── /api/* routes ── proxy.ts (CORS allowlist/preflight)
        │        ├── lib/auth.ts, guards.ts, serverSession.ts
        │        ├── lib/db.ts ── Mongoose models ── MongoDB
        │        ├── lib/services/* (media, analytics, activity, cron)
        │        ├── AniList / MangaDex / optional MAL cover lookup
        │        ├── Resend email, Telegram, Firebase push
        │        └── Cloudflare R2 presigned upload / private chapter storage
        └── scheduled GET /api/cron/checkChapters (Bearer CRON_SECRET)
                 ├── bounded selection and scraping of active Manhwa/Donghua
                 ├── update latest remote progress and check diagnostics
                 ├── persist notification baselines after successful delivery
                 └── cron history for operator visibility
```

### Main directories

| Path | Responsibility |
| --- | --- |
| `app/(dashboard)/` | Authenticated home, library, updates, shelves, analytics, novel catalogue/detail, reader, and cron history pages. |
| `app/api/` | Next.js Route Handlers for auth, profile, media, search, covers, shelves, analytics, novels, uploads, push, and cron. |
| `components/` | Shared dashboard, media, dialog, navigation, and novel UI. |
| `lib/` | Auth, database connection, HTTP/config helpers, models, provider clients, scraper, novel storage, and domain services. |
| `lib/models/` | Mongoose schemas and indexes for users, media, shelves, activity, push devices, and cron history. Novel-specific models are in `lib/novels/models/`. |
| `lib/services/` | Query and mutation logic separated from route handlers, including bounded cron work and notification state. |
| `store/`, `hooks/`, `utils/`, `types/` | Client state, reusable data hooks, pure helpers, and shared TypeScript contracts. |
| `scripts/` | Operator utilities: local cron check, migration, icon export, and optional scraper proxy. |
| `android-app/` | Native Android shell tracked in Git; signing keys, `google-services.json`, `local.properties`, and Gradle caches stay ignored. |
| `e2e/` | Playwright studio, catalogue, and novel journey coverage. |

## Web application and request flow

Next.js App Router owns both server-rendered pages and API routes. The root `app/page.tsx` is the public product page; authenticated dashboard routes live in the route group. `proxy.ts` applies the configured CORS origin allowlist to `/api/*` and answers preflight requests. It is not an authorization layer: each protected route must still use the existing auth/guard helpers and enforce ownership in its database query.

The client uses Zustand stores and shared hooks for interactive media state. Keep server-owned decisions on the server. Media, shelves, bookmarks, reader preferences, and profile updates must be scoped to the authenticated user. Public cover proxy routes should validate remote URL/provider inputs and retain the existing safe-fetch behavior.

The common media API is `/api/media`; related route groups handle home, activity, analytics, unified discovery, profile, shelves, novels, reader preferences, uploads, and cron. Use each route's existing validation/service boundary rather than placing domain rules in UI components.

## Authentication, privacy, and outbound traffic

- Browser auth uses an `auth_token` cookie. `lib/auth.ts` verifies signed JWT claims; route guards and server session helpers are the authorization boundary. Do not treat CORS or a hidden UI control as access control.
- Registration, email verification, password reset, and session/version behavior use the existing auth models and email helpers. Keep one-time token storage and password hashes out of API responses and logs.
- User-owned records use `user_id` ownership. Preserve this scope in reads, writes, bulk operations, exports, analytics, and notification selection.
- `proxy.ts` reads the allowlist via `lib/origin.ts`; keep credentialed CORS restricted to exact allowed origins.
- External requests go through the existing fetch, timeout, retry, and validation helpers where available. Do not weaken SSRF protections or log secrets, reset tokens, JWTs, provider tokens, or full private storage URLs.
- Environment files contain credentials and are ignored. Never paste their values into this document, bug reports, command output, or commits.

## Media records and progress contract

`lib/models/MediaItem.ts` defines the core library record. Important fields include `user_id`, `media_type`, `status`, `progress_current`, `progress_total`, optional `tracker_url`, `latest_remote_progress`, scrape diagnostics, notification baselines, provider IDs, custom covers, linked entries, aliases, and optional `hosted_novel_slug`.

The schema has user-oriented indexes for listing and filtering and a partial unique index for deduplication. Preserve these invariants when changing imports or creation paths:

1. Manual `progress_current` remains user-controlled, including fractional chapter values.
2. A scrape updates the remote observation and scrape timestamps/status; it does not alter the user's current position.
3. Only eligible active Manhwa and Donghua entries with tracker URLs are scheduled.
4. Updates and exports remain user-scoped. Bulk operations must validate all submitted records and preserve existing deduplication semantics.
5. Novel reading can link a hosted catalogue novel into the existing media library. Opening a later chapter must not be undone by opening an earlier chapter.

For progress behavior, inspect `lib/services/cron/notificationState.ts`, `lib/services/media/`, route handlers, and their tests together. Do not infer notification state from the UI alone.

## Scheduled tracker checks and notifications

The handler is `app/api/cron/checkChapters/route.ts`; `scripts/checkCron.ts` is a local operator runner. Production requests must send `Authorization: Bearer <CRON_SECRET>`. In production, a missing secret is a configuration error. When a secret is configured, requests without an exact bearer match are unauthorized.

The checked-in handler currently:

- Selects up to 200 active Manhwa/Donghua entries ordered by least-recent attempt/check, and scans at most 50 users per run.
- Uses concurrency default 6, maximum 8; retry count defaults to 2 and is capped at 2. Scraper-level fetch attempts and timeouts are implemented in `lib/trackerScraper.ts`.
- Uses a 50,000 ms default time budget, clamps configured values to 10,000–55,000 ms, and reserves 6,000 ms for notification delivery. The route also declares `maxDuration = 60`.
- Aborts or defers unfinished work at the scan deadline, rotates scan fairness through attempt/check timestamps, records history, and returns explicit partial/deferred/failure counters.
- Tracks Telegram and push delivery separately. Notification baselines are advanced with bulk writes only for updates whose respective delivery succeeded; failed or deferred delivery must remain eligible for retry.

Note that external schedulers such as cron-job.org (see [its FAQ](https://cron-job.org/en/faq/)) close HTTP requests after 30 seconds, so deployments using that scheduler should configure `CRON_TIME_BUDGET_MS=24000` to leave response headroom. Before changing production schedules, confirm the deployed platform's timeout, the actual cron-job.org job and timezone, secret configuration, and current code. A successful HTTP response can still report partial work; inspect `partial`, deferred counters, failures, and cron history.

Scraping first uses direct HTTP with modern browser headers, timeout/retry handling, and source-specific parsing in `lib/scraper.ts` and `lib/trackerScraper.ts` — with no external release calendar dumps, third-party schedules, or artificial season offsets:

- **Manhwa**: Host-specific selectors in `lib/scraper.ts` (`arenascan.com`, `magicemperor.xyz`, `magicemperors.com`, `levelingwithgods.com`, `infinitelevelup.com`, `manhuafast.com`) plus generic chapter selectors (`.wp-manga-chapter a`, `.listing-chapters_wrap li a`, `.eplister li a`, `.eph-num a`, `.bxcl ul li a`, `a[href*="chapter-"]`, `a[href*="/chapter/"]`).
- **Donghua**: `animexin` and generic episode selectors (`.epcur.epcurlast`, `.lastend .inepcx .epcur`, `span.epcur`, plus host/generic chapter selectors and fallback episode text/URL matching).
- **Anime & Light Novels**: Manually managed in the library; novels opened in the hosted reading room sync chapter-open progress without decreasing previously saved progress.

If a target site blocks serverless datacenter IPs with HTTP 403 / Cloudflare challenges, deployments may route requests through the optional authenticated VPS reader proxy configured via `CHRONICLE_SCRAPER_PROXY_URL` and `CHRONICLE_SCRAPER_PROXY_KEY` (proxy service/configuration lives in `scripts/`). Do not bypass domain validation, request limits, or abort propagation when adding sources.

### Production notes

- Set `CRON_SECRET` in production so `/api/cron/checkChapters` rejects unauthenticated requests.
- Tune `CRON_CHECK_CONCURRENCY` if tracker notifications arrive late. Default is `6`; values above `8` are capped to avoid hammering tracker sites.
- Cron runs stop taking new tracker work before their HTTP deadline. A `200` response with `partial: true` and `deferred > 0` is healthy: deferred entries rotate by `last_attempted_at` and are retried on the next run.
- Keep `CRON_TIME_BUDGET_MS` below the scheduler timeout. The handler clamps it to `10000`–`55000` ms, defaults to `50000` ms, and reserves the final `6000` ms for notification delivery. [cron-job.org's FAQ](https://cron-job.org/en/faq/) documents a 30-second request limit, so retain a lower configured value there (for example `24000` ms) to leave timeout headroom.
- `CRON_SCRAPE_RETRIES=2` preserves full retry behavior. If the HTTP budget ends first, unfinished attempts rotate safely and continue on a later run.
- Configure `APP_ORIGIN` to the exact deployed origins that may call the API.
- Upstash Redis rate limiting is optional for local/single-instance runs, but recommended for serverless or horizontally scaled production. Without it, rate limits use process-local memory.
- `package.json` pins `postcss` through `overrides` so transitive tooling uses the patched 8.5.x line consistently.

### cron-job.org chapter check

Vercel Cron is not configured for this project. Configure one job in the [cron-job.org console](https://console.cron-job.org/) with these settings:

| Setting | Value |
| --- | --- |
| Title | `Chronicle 4-hour release check` |
| URL | `https://chroniclex.vercel.app/api/cron/checkChapters` |
| Enabled | Yes |
| Schedule | Every 4 hours, at minute `0` (`00:00`, `04:00`, `08:00`, `12:00`, `16:00`, `20:00`) |
| Time zone | `Asia/Kolkata` |
| Request method | `GET` |
| Request body | Empty |
| HTTP authentication | Disabled |
| Custom header name | `Authorization` |
| Custom header value | `Bearer <CRON_SECRET>` |
| Save response | Disabled after setup |
| Failure notification | Enabled |

Run one manual test from the cron-job.org dashboard and confirm an HTTP `200` JSON response before enabling the four-hour schedule.

## Novel catalogue, reader, and object storage

Novel catalogue metadata and chapter records are stored through the novel models under `lib/novels/models/`. Chapter content is stored in private Cloudflare R2 objects, not copied into public static assets. `lib/novels/storage/` owns key construction, R2 access, upload client support, and object verification; `lib/novels/remote-upload.ts` coordinates the prepare/presign/complete protocol.

The upload flow is:

1. An authenticated administrator submits novel metadata and ordered chapters.
2. The server validates the request and prepares stable, non-overwriting object keys.
3. The browser PUTs files directly to R2 using short-lived presigned URLs and conditional create (`If-None-Match: *`).
4. The completion action verifies expected objects before publishing catalogue records.

Keep upload ownership/admin authorization, content type and size limits, key validation, chapter ordering, completion verification, and retry behavior in sync across UI, API, and storage. R2 PUT CORS must allow the exact site origin and required request headers (`Content-Type` and `If-None-Match`). Never make private chapter objects public as a shortcut.

### Admin upload workflow

1. Sign in with an administrator account. (The migrated catalogue belongs to Vixy.)
2. Open **Novels → Upload**, or go directly to `/admin/novels/upload`.
3. Enter title, author, publication status, description, and genres. Add an optional JPEG/PNG/WebP cover (up to 3 MiB).
4. Choose ordered TXT/Markdown chapter files, or use **Or split a complete book** for a TXT/Markdown book with chapter headings (up to 50 MiB).
5. Optionally upload a file named exactly `titles.txt` to assign chapter titles automatically. Use one line per chapter, such as `Chapter 1: The Beginning`; `Chapter`, `Ch`, and `Ch.` prefixes with a colon, dash, or plain space are accepted. Missing entries fall back to `Chapter N` and every assigned title remains editable.
6. Review chapter titles/order and press **Publish novel**. Each chapter must contain text and be at most 3 MiB; up to 10,000 chapters are supported. Keep the page open until **Novel published** appears.

Existing titles cannot be overwritten by a new upload; retry an interrupted upload with the same metadata/files. Configure `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET_NAME` in the **hosting environment** — local `.env.local` does not configure Vercel.

The optional `scripts/migrateNocturne.ts` utility imports only the source catalogue/chapter index, preserving original R2 objects and excluding legacy user data; it defaults to a dry run.

### Reader controls and library sync

Opening a chapter (for example chapter 200) adds or updates the novel in the existing Chronicle Library as **Active · Chapter 200**. Earlier chapters do not lower the saved count. Reading saves only chapter-open events, with no periodic scroll/percentage tracking or Nocturne PWA.

Reader controls in `lib/novels/reader-settings.ts` include nine fonts (Book serif, Literata, Lora, Manrope, Inter, Roboto, Josefin Sans, System, Fira Code), font size, line/paragraph spacing, page width, brightness, four themes (`dark`, `light`, `night`, `amoled`), five page tints (`default`, `warm`, `sepia`, `cool`, `green`), text alignment (`left`, `justify`), continuous/paged reading (`scroll`, `paged`), and reset defaults. Settings save to the signed-in account when **Save settings** is pressed.

Focus mode hides the reader controls and fills the viewport with text. Tap the reading canvas or press **M** to toggle it; use **Exit focus** or **Escape** to return. **S** opens settings; arrow/Page Up/Page Down keys move through text. Selecting a passage does not toggle focus. Reader keyboard commands must respect editable controls and selection behavior.

### Studio interface and brand assets

The whole application uses the tokens in `app/studio.css`, including settings, novel screens, public pages, and forms. The editable logo source is `design/brand/chronicle-master.svg`; regenerate icons with `npm run icons:export` (or `npm run icons:export -- --web-only` for web-only assets). Shelf choices are preloaded with a lightweight request and invalidated when shelves change; membership updates are atomic.

## Android wrapper

Native source under `android-app/` is tracked in Git while local secrets and generated artifacts remain strictly ignored (`android-app/keystore`, `android-app/keystore.properties`, `android-app/**/*.jks`, `android-app/**/*.keystore`, `android-app/**/google-services.json`, `android-app/local.properties`, `.gradle/`, `.idea/`, `.kotlin/`, and `**/build/`). Local builds require Android Studio's JDK 17 runtime: run `gradlew.bat assembleDebug assembleRelease lintDebug lintRelease` inside `android-app/` (or `./gradlew assembleRelease` on Unix-like shells). Native Firebase push requires the local `google-services.json` (Git-ignored) for `com.vortexdevx.chronicle`. Release signing reads `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, or local `keystore.properties` with zero hardcoded credentials and falls back cleanly to unsigned/debug builds when omitted.

The Android app wraps the responsive Chronicle site in a hardened WebView and adds native offline handling, persistent account behavior, device registration, and FCM. Because it uses the responsive Chronicle UI, Cron history and MangaDex URL normalization work in both the browser and Android app without a second mobile UI. Validate these as separate paths: release build/lint, login persistence, notification permission, device registration, direct push, cron-triggered push, deep-link routing, and trusted-site file selection. A Gradle build does not prove behavior on a device. Do not claim device verification unless a device/emulator journey actually ran.

Binary APKs are excluded from Git (`public/downloads/*.apk` is ignored). Next.js redirects `/downloads/chronicle.apk` (`307 Temporary Redirect`) to GitHub Releases (overridable via `ANDROID_APK_DOWNLOAD_URL`), and `lib/androidRelease.ts` resolves APK metadata from a local file when present or the GitHub Releases API (`next: { revalidate: 3600 }`, `3000ms` timeout, graceful static fallback). Tagging `v*` (e.g., `v1.0.0`) or triggering `.github/workflows/android-release.yml` builds with Temurin JDK 17 using repository secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `GOOGLE_SERVICES_JSON_BASE64`) and attaches `chronicle.apk` and `chronicle.apk.sha256` to the GitHub Release.

## Configuration reference

Use `.env.example` as the safe starting point and `lib/config.ts`, provider clients, and deployment settings as the code-level source for requiredness. Typical configuration groups are:

| Purpose | Variables (names only) |
| --- | --- |
| Database and sessions | `MONGODB_URI`, `JWT_SECRET` |
| Canonical origins, APK redirect & email | `APP_ORIGIN`, `NEXT_PUBLIC_APP_URL`, `ANDROID_APK_DOWNLOAD_URL`, `RESEND_API_KEY`, `SENDER_EMAIL`, `SENDER_NAME`, `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION` |
| Scheduled job | `CRON_SECRET`, `CRON_BASE_URL`, `CRON_CHECK_CONCURRENCY`, `CRON_TIME_BUDGET_MS`, `CRON_SCRAPE_RETRIES` |
| Optional discovery/rate limiting | `ANILIST_RATE_LIMIT_PER_MINUTE`, `MAL_CLIENT_ID`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Notifications | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` |
| Private novel uploads | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, optional `R2_JURISDICTION` |
| Optional scrape proxy | `CHRONICLE_SCRAPER_PROXY_URL`, `CHRONICLE_SCRAPER_PROXY_KEY`, `PORT`, `CHRONICLE_PROXY_KEY` |

The list is descriptive, not a declaration that every variable is required in every environment. Do not print secret values. `.env.local` configures local Next.js only; it does not configure Vercel or another host.

## Local development and checks

Requirements and package manager: Node.js 20.19+, MongoDB (local or Atlas), npm, and the committed root `package-lock.json`. The project's scripts are defined in the root `package.json`.

### Setup

```powershell
# Install dependencies
npm ci

# Configure local environment
cp .env.example .env.local
# Edit .env.local with your MongoDB URI, JWT secret, and optional service keys

# Generate a JWT secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Start the Next.js development server
npm run dev
```

Or launch the full container stack (`mongo:7` + built Next.js app on port `3000`):

```powershell
docker compose up --build
```

Access the local application at `http://localhost:3000`.

### Available checks and utilities

```powershell
npm run format:check
npm run typecheck
npm run lint
npm run test:coverage
npm run test:e2e
npm run build
npm run cron:check
npm run icons:export
```

Continuous integration runs via `.github/workflows/ci.yml` (`quality` job + `e2e` job backed by `mongo:7` on pushes to `main` and pull requests), and signed APK publishing runs via `.github/workflows/android-release.yml`.

## API reference

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth` | No | Login, register (sends verification email), or logout |
| GET | `/api/auth` | Yes | Current session |
| POST | `/api/auth/forgot-password` | No | Send Resend password reset email |
| POST | `/api/auth/reset-password` | No | Reset password with one-time token |
| POST | `/api/auth/verify-email` | Yes | Resend account verification link |
| GET | `/api/auth/verify-email` | No | Verify email token and redirect to dashboard |
| GET | `/api/profile` | Yes | Profile, recovery email, notification settings |
| PUT | `/api/profile` | Yes | Update profile settings |
| GET / POST / PUT / DELETE | `/api/profile/avatar` | Yes | Manage profile avatar stored in R2 |
| GET | `/api/home` | Yes | Home overview (featured story, recent queue, updates, activity) |
| GET | `/api/home/featured` | Yes | Random featured story rotation |
| GET | `/api/activity` | Yes | User progress activity feed |
| GET | `/api/analytics` | Yes | Aggregated library analytics |
| GET | `/api/updates` | Yes | Unread release updates feed |
| GET | `/api/media` | Yes | List media with search/filter/sort/pagination |
| POST | `/api/media` | Yes | Create entry (single or `?bulk=1`) |
| PUT | `/api/media?id=` | Yes | Update entry |
| DELETE | `/api/media?id=` | Yes | Delete entry |
| POST | `/api/media?bulk_delete=1` | Yes | Bulk delete media entries |
| POST | `/api/media/link` | Yes | Link or unlink related entries |
| POST | `/api/media/test-tracker` | Yes | Test a Manhwa or Donghua tracker URL |
| GET | `/api/media/missing-mangadex` | Yes | Find Manhwa entries missing a MangaDex ID |
| GET | `/api/search/unified` | Yes | Omnisearch discovery for Anime, Donghua, and Manhwa |
| GET | `/api/cron/checkChapters` | Bearer `CRON_SECRET` | Scan active Manhwa/Donghua trackers and deliver push/Telegram notifications |
| GET | `/api/cron/history` | Yes | Inspect recent cron check runs and delivery status |
| GET / POST / DELETE | `/api/push/devices` | Yes | Manage registered Android FCM devices |
| POST | `/api/push/test` | Yes | Send a test Android push notification |
| GET / POST / PUT / DELETE | `/api/shelves` | Yes | Fetch, create, update, or delete user shelves and custom collections |
| GET | `/api/novels` | Yes | Browse hosted novel catalogue |
| GET | `/api/novels/[slug]` | Yes | Fetch novel details and chapter index |
| GET / POST | `/api/novels/[slug]/chapter/[chapter]` | Yes | Fetch private chapter content from R2 and record chapter-open progress |
| GET | `/api/novels/[slug]/cover` | Yes | Fetch novel cover from R2 |
| POST / PATCH | `/api/novels/[slug]/library` | Yes | Add, update, or sync hosted novel entry with user library |
| POST | `/api/novels/upload/[action]` | Admin | Prepare, presign, or complete direct-to-R2 novel uploads |
| GET / POST / PATCH / DELETE | `/api/bookmarks` | Yes | Manage saved novel passages |
| GET / PUT | `/api/reader/preferences` | Yes | Load or save reader appearance preferences |
| GET | `/api/android-release` | No | Latest Android release metadata |
| GET | `/api/manga-cover` | No | Fetch MangaDex cover URL |
| GET | `/api/anime-cover` | No | Fetch Anime/Donghua covers from AniList (with MAL fallback) |
| GET | `/api/image-proxy` | No | Cache/proxy external cover images |
| GET | `/api/og` | No | Generate Open Graph preview image |

For focused tests, use the existing Vitest or Playwright config and target the relevant test file/spec. Do not run the real cron runner against production credentials as a substitute for a fixture-based test. Full end-to-end coverage requiring real accounts, R2, FCM, email, external providers, or deployed cron should be reported separately from local unit/build results.

## Change checklist

Before changing a cross-layer feature, read this guide and follow its path through UI, route, auth/ownership, service/model, and external side effect. Inspect working-tree changes first. Preserve existing schema/data and API behavior unless a migration is deliberately designed. Add or update the narrowest relevant tests, then run applicable checks; for UI, use real desktop/mobile browser flows. For release or production claims, verify the deployed request, object, notification, Android device, or scheduler path that the claim depends on.

## Copyright and licensing

Copyright © 2026–2027 VortexDevX. All rights reserved.

`package.json` is set to `"license": "UNLICENSED"`. Chronicle is offered as a hosted service; no general license is granted to reuse, modify, redistribute, or independently deploy Chronicle's original source code. Rights otherwise granted by applicable law, GitHub's terms, or separate written permission are unaffected. Third-party dependencies, assets, and content remain subject to their respective licenses and rights.

## Related references

- User-facing hosted product overview: [`../README.md`](../README.md)
- Shared studio tokens: [`../app/studio.css`](../app/studio.css)
- Existing design-system notes: [`design-system.md`](design-system.md)
- Environment configuration template: [`../.env.example`](../.env.example)
- Automated journeys: [`../e2e/`](../e2e/)
