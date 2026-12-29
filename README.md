# asynctOS

Retro desktop-inspired portfolio and engineering blog built with Astro, TypeScript, and WebGL2.

## Preview

![asynctOS Home](docs/screenshots/home.gif)

| Works | Blog |
| --- | --- |
| ![asynctOS Works](docs/screenshots/works.png) | ![asynctOS Blog](docs/screenshots/blog.png) |

## Pages

- `/` — `terminal.exe`: Interactive retro terminal with live WebGL2 2.5D avatar, vowel lip-sync, day/night Tokyo scenery, and resident Chibi desktop pet (`chibi summon`)
- `/about` — `profile.exe`: Career history, education, certifications, and links rendered as SQL query results
- `/works` — Selected engineering projects with terminal previews and demo media
- `/blog` — Engineering blog (`/blog/[post]`, `/blog/tag/[tag]`, Shiki syntax highlighting, TOC, and link cards)
- `/feed.xml` & `/feed` — RSS 2.0 feeds for all blog posts
- `/sitemap.xml` & `/robots.txt` — Search engine sitemap and crawler directives
- `/terms` — Terms of use and privacy policy
- `/avatar` & `/avatar/chibi` — Interactive 2.5D expression & Chibi sprite studios
- `/404` — Custom 404 page

## Development

Requires Node.js 24 LTS.

```sh
npm ci
npm run dev
```

## Build & Verification

```sh
npm run check
npm run build
npm run preview -- --host 127.0.0.1 --port 4321
npm test
```

## Deployment (Cloudflare Pages)

- **Framework preset**: Astro
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Node.js version**: pinned via `.node-version` (`24`)
- **Edge headers & redirects**: `public/_headers` and `public/_redirects` (copied into `dist/`)

## Credits

- 2.5D WebGL2 avatar runtime adapted from Anime2.5DRig (MIT License, Copyright (c) 2026 hakoniwa). See `src/lib/avatar-rig/vendor/LICENSE`.
