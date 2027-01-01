<div align="center">
  <img src="./public/brand/chronicle-mark.png" alt="Chronicle logo" width="88" />
  <h1>Chronicle</h1>
  <p><strong>One library for every story.</strong></p>
  <p>Automatic release tracking for <strong>manhwa and donghua</strong>, manual tracking for anime and light novels, and a built-in reading room — on web and Android.</p>
  <p>
    <a href="https://chroniclex.vercel.app/">Open Chronicle</a> ·
    <a href="https://chroniclex.vercel.app/download">Download Android APK</a> ·
    <a href="https://github.com/VortexDevX/Chronicle/releases">Releases</a> ·
    <a href="https://github.com/VortexDevX/Chronicle/issues">Feedback</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/platform-Web%20%7C%20Android-24292f" alt="Platforms: Web and Android" />
    <img src="https://img.shields.io/github/v/release/VortexDevX/Chronicle" alt="Latest Android release" />
    <img src="https://img.shields.io/badge/status-Active%20development-22863a" alt="Active development" />
  </p>
</div>

<p align="center">
  <img src="./docs/screenshots/home.webp" alt="Chronicle home dashboard showing featured story, weekly reading activity, and new releases" width="100%" />
</p>

Chronicle replaces scattered watchlists, reading lists, and release tabs with a single private account for everything you watch and read.

## Highlights

- **Release tracking & alerts** — Scheduled checks for supported manhwa and donghua sources, an updates inbox with exact unread counts, tracker health diagnostics, and Android push (FCM) or Telegram alerts.
- **Private library** — Quick `+1` logging, one-click catch-up, statuses (`Planned`, `Active`, `On Hold`, `Dropped`, `Completed`), ratings, notes, bulk actions, custom shelves with poster stacks, and **Droppedyard** for revisiting dropped titles.
- **Discovery, stats & backups** — Search and cover lookup via AniList, MangaDex, and MyAnimeList (fallback), library analytics and recent activity, plus JSON import/export.
- **Novel reading room** — Administrator-published catalogue novels with bookmarks, favorites, customizable fonts/themes/spacing/alignment, continuous or paged reading, focus mode, and chapter-open progress sync.
- **Web & Android** — Shared responsive interface, native Android WebView shell, persistent login, offline-state handling, and native push notifications.

## Screenshots

| Library | Updates inbox |
| :---: | :---: |
| <img src="./docs/screenshots/library.webp" alt="Chronicle library view displaying anime, manhwa, donghua, and light novel entries" width="100%" /> | <img src="./docs/screenshots/updates.webp" alt="Chronicle updates inbox showing unread manhwa chapters and donghua episodes" width="100%" /> |
| **Shelves** | **Novel reading room** |
| <img src="./docs/screenshots/shelves.webp" alt="Chronicle curated shelves with stacked cover previews" width="100%" /> | <img src="./docs/screenshots/novel-reader.webp" alt="Chronicle novel reading room in light theme displaying a hosted chapter" width="100%" /> |

## Supported media

| Format | Personal progress | Automatic release checks |
| --- | --- | --- |
| **Manhwa** | Chapters (including decimals like `10.5`), status, ratings, notes | Yes, with a supported tracker URL |
| **Donghua** | Episodes, status, ratings, notes | Yes, with a supported tracker URL |
| **Anime** | Episodes, status, ratings, notes | No (manual tracking) |
| **Light novels** | Chapters, status, ratings, notes | No (manual tracking; reading room syncs opened chapters) |

Chronicle does not stream anime or donghua or host comic/manhwa chapters. Its separate novel reading room serves administrator-published catalogue novels.

## How release tracking works

Chronicle periodically checks supported manhwa and donghua source URLs to find the latest available chapter or episode. Detected releases are stored separately from your personal progress, so finding a new release never auto-marks it as read — it appears in your **Updates** inbox and triggers any Android push or Telegram alerts you have enabled.

Detection relies on third-party source pages rather than an external release calendar, so site changes, outages, or rate limits can affect individual trackers.

## Get started

**Web** — Visit [chroniclex.vercel.app](https://chroniclex.vercel.app/), create an account and verify your email, add titles, link supported tracker URLs for manhwa or donghua, and enable alerts in Settings.

**Android** — Download the signed APK from [chroniclex.vercel.app/download](https://chroniclex.vercel.app/download) or [GitHub Releases](https://github.com/VortexDevX/Chronicle/releases/latest) (each release includes a SHA-256 checksum). Allow installation from your browser or file manager if prompted, sign in with the same account, and grant notification permission for release alerts.

<p align="center">
  <img src="./docs/screenshots/mobile-home.webp" alt="Chronicle mobile home view with bottom navigation dock" width="240" />
  <br />
  <sub>Mobile home view (responsive layout shared with the Android app)</sub>
</p>

## Documentation

Built with Next.js App Router, React, TypeScript, Zustand, MongoDB, Cloudflare R2, Firebase Cloud Messaging, Telegram, Resend, and a native Android shell. Internal architecture, local development, API routes, cron configuration, and deployment details live separately from this overview:

- [Project and operations guide](./docs/CHRONICLE.md) — architecture, directory map, API reference, cron settings, novel storage, and local setup
- [Environment reference](./.env.example) · [Design system](./docs/design-system.md)
- [CI workflow](./.github/workflows/ci.yml) · [Android release workflow](./.github/workflows/android-release.yml)

## Feedback

Report bugs, tracker issues, or feature requests on [GitHub Issues](https://github.com/VortexDevX/Chronicle/issues). Include steps to reproduce, browser or Android version, and the affected media type/source for tracker issues. Do not include credentials, tokens, or private account data.

## Copyright and licensing

Copyright © 2026–2027 VortexDevX. All rights reserved.

Chronicle is provided as a hosted service through its web application and Android app. Its package is marked `UNLICENSED`, and no general license is granted to reuse, modify, redistribute, or independently deploy Chronicle's original source code. Rights otherwise granted by applicable law, GitHub's terms, or separate written permission are unaffected.

Third-party dependencies, assets, and content remain subject to their respective licenses and rights.

---

<div align="center">
  Built and maintained by <a href="https://github.com/VortexDevX">VortexDevX</a>.
</div>
