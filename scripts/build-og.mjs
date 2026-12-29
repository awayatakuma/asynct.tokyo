/**
 * Generates 1200x630 asynctOS-styled OpenGraph PNG cards into public/og/.
 * Covers Home (default), Works, About, Blog index, and every blog post.
 */

import { chromium } from 'playwright'
import matter from 'gray-matter'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const previewRoot = path.resolve(__dirname, '..')
const blogDir = path.resolve(previewRoot, 'src/contents/blog')
const outDir = path.join(previewRoot, 'public', 'og')
mkdirSync(outDir, { recursive: true })

const avatarBase64 = readFileSync(path.join(previewRoot, 'public', 'profile.webp')).toString('base64')
const avatarDataUrl = `data:image/webp;base64,${avatarBase64}`

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

function buildCardHtml({ windowTitle, filePath, emoji, title, subtitle, tags = [], heroAvatar = false }) {
  const tagsHtml = tags
    .slice(0, 5)
    .map((t) => `<span class="tag">#${esc(t)}</span>`)
    .join('')

  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@600&family=IBM+Plex+Sans+JP:wght@600;700&family=Pixelify+Sans:wght@700&display=swap">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    font-family: 'IBM Plex Sans JP', sans-serif;
    background: linear-gradient(180deg, #918cef 0%, #d1aafa 34%, #ffbbd9 56%, #62c2fc 62%, #28d5eb 86%, #63e7ec 100%);
    display: grid;
    place-items: center;
    position: relative;
  }
  .grid-floor {
    position: absolute;
    inset: 58% 0 0 0;
    background-image:
      linear-gradient(rgba(255,255,255,0.28) 2px, transparent 2px),
      linear-gradient(90deg, rgba(255,255,255,0.28) 2px, transparent 2px);
    background-size: 48px 34px;
    opacity: 0.7;
  }
  .window {
    position: relative;
    z-index: 2;
    width: 1060px;
    height: 516px;
    background: #fffaf8;
    border: 4px solid #3a2468;
    border-radius: 10px;
    box-shadow: 12px 14px 0 rgba(58, 36, 104, 0.34);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .titlebar {
    height: 54px;
    background: linear-gradient(90deg, #c9b5ff 0%, #e7c2ff 52%, #ffc4e4 100%);
    border-bottom: 4px solid #3a2468;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 22px;
    font: 700 24px/1 'Pixelify Sans', monospace;
    color: #3a2468;
  }
  .win-dots { display: flex; gap: 8px; }
  .win-dot {
    width: 18px; height: 18px;
    border: 3px solid #3a2468;
    border-radius: 4px;
    background: #fff5fc;
  }
  .filebar {
    height: 36px;
    background: #3a2468;
    color: #f3eaff;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 26px;
    font: 600 16px/1 'IBM Plex Mono', monospace;
  }
  .body {
    flex: 1;
    padding: 32px 38px;
    display: flex;
    align-items: center;
    gap: 34px;
    background: #ffffff;
  }
  .avatar-box {
    width: 270px;
    height: 270px;
    flex: none;
    padding: 6px;
    background: #ffffff;
    border: 3px solid #8a78c4;
    border-radius: 8px;
    overflow: hidden;
  }
  .avatar-box img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.12);
    background: linear-gradient(180deg, #6ec1ff 0%, #aee1ff 100%);
  }
  .content {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .kicker {
    display: flex;
    align-items: center;
    gap: 14px;
    font: 600 20px/1.2 'IBM Plex Mono', monospace;
    color: #634ea0;
  }
  .emoji {
    display: inline-grid;
    place-items: center;
    width: 52px;
    height: 52px;
    font-size: 30px;
    background: #f5ecff;
    border: 2.5px solid #9d85d6;
    border-radius: 10px;
  }
  h1 {
    font: 700 ${heroAvatar ? '66px/1.05 \'Pixelify Sans\', monospace' : '40px/1.35 \'IBM Plex Sans JP\', sans-serif'};
    color: #21153b;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .sub {
    font: 600 ${heroAvatar ? '26px/1.4 \'IBM Plex Mono\', monospace' : '21px/1.5 \'IBM Plex Sans JP\', sans-serif'};
    color: #513e85;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .tags { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 4px; }
  .tag {
    padding: 5px 14px;
    border: 2px solid #6b57a8;
    border-radius: 7px;
    background: #f3ebff;
    font: 600 17px/1.2 'IBM Plex Mono', monospace;
    color: #3a2468;
  }
  .footer {
    height: 44px;
    background: #f5ecff;
    border-top: 3px solid #3a2468;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 26px;
    font: 600 17px/1 'IBM Plex Mono', monospace;
    color: #3a2468;
  }
  .mini-id {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .mini-id img {
    width: 28px;
    height: 28px;
    border-radius: 5px;
    border: 2px solid #3a2468;
    object-fit: cover;
    background: #6ec1ff;
  }
</style>
</head>
<body>
  <div class="grid-floor"></div>
  <div class="window">
    <div class="titlebar">
      <span>${esc(windowTitle)}</span>
      <div class="win-dots"><span class="win-dot"></span><span class="win-dot"></span></div>
    </div>
    <div class="filebar">
      <span>${esc(filePath)}</span>
      <span>asynct.tokyo</span>
    </div>
    <div class="body">
      ${heroAvatar ? `<div class="avatar-box"><img src="${avatarDataUrl}" alt="" /></div>` : ''}
      <div class="content">
        ${!heroAvatar ? `<div class="kicker"><span class="emoji">${esc(emoji || '📝')}</span><span>${esc(subtitle || '')}</span></div>` : ''}
        <h1>${esc(title)}</h1>
        ${heroAvatar && subtitle ? `<p class="sub">${esc(subtitle)}</p>` : ''}
        ${tagsHtml ? `<div class="tags">${tagsHtml}</div>` : ''}
      </div>
    </div>
    <div class="footer">
      <span>◆ asynctOS</span>
      <div class="mini-id">
        <img src="${avatarDataUrl}" alt="" />
        <span>@awayatakuma</span>
      </div>
    </div>
  </div>
</body>
</html>`
}

const cards = [
  {
    name: 'default',
    windowTitle: 'profile.exe · asynctOS',
    filePath: 'USER: asynct / Tokyo, Japan',
    title: 'asynct',
    subtitle: 'Software Engineer · Systems, AWS & AI',
    tags: ['Works', 'About', 'Blog'],
    heroAvatar: true,
  },
  {
    name: 'works',
    windowTitle: 'Works · asynctOS',
    filePath: 'DIR: /works (6 projects)',
    emoji: '🗂️',
    title: 'Selected Engineering Works',
    subtitle: 'sabidb · mikanos · monkey-lang · dotfiles · VRM',
    tags: ['rust', 'cpp', 'go', 'astro'],
  },
  {
    name: 'about',
    windowTitle: 'About · asynctOS',
    filePath: 'FILE: /about',
    title: 'About asynct',
    subtitle: 'Software Engineer · History, Skills & Links',
    tags: ['AWS', 'Osaka Univ.', 'Tokyo'],
    heroAvatar: true,
  },
  {
    name: 'blog',
    windowTitle: 'Blog · asynctOS',
    filePath: 'DIR: /blog',
    emoji: '🌐',
    title: 'asynctOS Engineering Blog',
    subtitle: 'Databases, Rust, AWS, LLMs & Architecture',
    tags: ['database', 'rust', 'aws', 'ai'],
  },
]

for (const file of readdirSync(blogDir).filter((f) => f.endsWith('.mdx')).sort()) {
  const slug = file.replace(/\.mdx$/, '')
  const { data } = matter(readFileSync(path.join(blogDir, file), 'utf8'))
  cards.push({
    name: slug,
    windowTitle: `Blog · asynctOS`,
    filePath: `FILE: /blog/${slug}.md`,
    emoji: data.emoji || '📝',
    title: data.title || slug,
    subtitle: String(data.date || ''),
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
  })
}

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  for (const card of cards) {
    await page.setContent(buildCardHtml(card), { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: path.join(outDir, `${card.name}.png`) })
  }
  console.log(`Generated ${cards.length} OGP cards in public/og/`)
} finally {
  await browser.close()
}
