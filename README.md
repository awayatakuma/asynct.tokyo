# [asynct.tokyo](https://asynct.tokyo/)

A static website built with Astro, TypeScript, and WebGL2. Deployed to Cloudflare Workers.

[![asynctOS running in Chrome with the terminal, desktop pet, and day and night themes](docs/screenshots/home.gif)](https://asynct.tokyo/)

## Quick Start

Requires **Node.js 24** and npm.

```sh
git clone https://github.com/awayatakuma/asynct.tokyo.git
cd asynct.tokyo
npm ci
npm run dev
```

Open [localhost:4321](http://localhost:4321/) or the URL printed by Astro.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Static site generation | Astro 7, TypeScript |
| Markdown processing | gray-matter, Satteri, Shiki |
| Rendering | CSS, SVG, WebGL2 |
| Testing | Node.js assertions, Cheerio, Playwright |
| CI and deployment | GitHub Actions, Cloudflare Workers Builds, Wrangler |

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local development server with hot reload. |
| `npm run check` | Check Astro components and TypeScript. |
| `npm run build` | Generate the static site in `dist/`. |
| `npm run preview` | Serve the latest production build locally. |
| `npm run build:og` | Generate Open Graph images in `public/og/` using Chrome. |
| `npm run build:links` | Fetch and cache metadata for external links. |
| `npm test` | Run the main static and browser regression suites. |

## Testing

The browser tests use **Google Chrome** and expect a production preview at `http://127.0.0.1:4321`. Stop the development server first.

```sh
npm run check
npm run build
npm run preview -- --host 127.0.0.1 --port 4321
```

In a second terminal, run the main suite and the four additional browser checks.

```sh
npm test
npm run test:idle
npm run test:intro
npm run test:about-sql
npm run test:chibi
```

For a quick check after building, run the same tests as CI without starting a browser.

```sh
npm run test:content && npm run test:seo && npm run test:dialogue
```

## Development workflow

| Branch | Changes | Cloudflare Workers Builds |
| --- | --- | --- |
| `develop` | Push directly for solo work. Merge parallel work through PRs. | Preview |
| `main` | Release via a PR from `develop` after CI passes. | Production |

```sh
git fetch origin
git switch develop
git pull --ff-only origin develop
```

[GitHub Actions](.github/workflows/ci.yml) checks pushes and PRs targeting either branch. Use merge commits to preserve shared history. After a release, fast-forward `develop` to the new `main` before starting the next change.

For concurrent work, give each task its own branch, worktree, and preview port. See [AGENTS.md](AGENTS.md) for commands and handoff instructions.

[Wrangler configuration](wrangler.jsonc) · [HTTP headers](public/_headers) · [Redirects](public/_redirects)

## License

Original source code and developer documentation are licensed under the [MIT License](LICENSE). Articles, character artwork, models, logos, and other media are excluded. See the [site terms](https://asynct.tokyo/terms/) for details.

- Anime2.5DRig runtime adapted from hakoniwa’s work — [MIT](src/lib/avatar-rig/vendor/LICENSE)
- [IBM Plex Mono](public/licenses/IBM-Plex-Mono.txt) and [Pixelify Sans](public/licenses/Pixelify-Sans.txt) — SIL Open Font License 1.1
