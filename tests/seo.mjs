import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { load } from 'cheerio'

const SITE = 'https://asynct.tokyo'

const readDist = (relPath) => {
  const full = `dist/${relPath}`
  assert.ok(existsSync(full), `Missing build output: ${full}`)
  return readFileSync(full, 'utf8')
}

// 1. Public indexable pages must have index,follow + self canonical
const publicPages = [
  ['index.html', `${SITE}/`],
  ['about/index.html', `${SITE}/about`],
  ['works/index.html', `${SITE}/works`],
  ['blog/index.html', `${SITE}/blog`],
  ['terms/index.html', `${SITE}/terms`],
  ['blog/how-to-deal-with-mdx/index.html', `${SITE}/blog/how-to-deal-with-mdx`],
  ['blog/tag/aws/index.html', `${SITE}/blog/tag/aws`],
]

for (const [file, expectedCanonical] of publicPages) {
  const html = readDist(file)
  assert.match(
    html,
    /<meta name="robots" content="index,follow"/,
    `${file} should be index,follow`,
  )
  assert.ok(
    html.includes(`<link rel="canonical" href="${expectedCanonical}"`),
    `${file} missing canonical=${expectedCanonical}`,
  )
  assert.ok(
    html.includes(`<meta property="og:url" content="${expectedCanonical}"`),
    `${file} missing og:url=${expectedCanonical}`,
  )
}

// 2. Non-indexable / sandbox pages
const noindexPages = [
  ['404.html', 'noindex,nofollow', null],
  ['avatar/index.html', 'noindex,follow', `${SITE}/avatar`],
  ['avatar/chibi/index.html', 'noindex,follow', `${SITE}/avatar/chibi`],
]

for (const [file, expectedRobots, expectedCanonical] of noindexPages) {
  const html = readDist(file)
  assert.ok(
    html.includes(`<meta name="robots" content="${expectedRobots}"`),
    `${file} should have robots="${expectedRobots}"`,
  )
  if (expectedCanonical === null) {
    assert.ok(
      !html.includes('<link rel="canonical"'),
      `${file} should omit canonical`,
    )
  } else {
    assert.ok(
      html.includes(`<link rel="canonical" href="${expectedCanonical}"`),
      `${file} should have canonical=${expectedCanonical}`,
    )
  }
}

// 3. RSS feeds: both /feed.xml and legacy /feed must exist and be valid RSS 2.0
for (const [file, selfPath] of [
  ['feed.xml', '/feed.xml'],
  ['feed', '/feed'],
]) {
  const xml = readDist(file)
  assert.ok(xml.includes('<rss version="2.0"'), `${file} missing RSS header`)
  assert.ok(
    xml.includes(`href="${SITE}${selfPath}"`),
    `${file} missing self atom:link`,
  )
  assert.ok(
    xml.includes(`<link>${SITE}/blog/how-to-deal-with-mdx</link>`),
    `${file} missing blog item`,
  )
}

// 4. sitemap.xml: includes public routes, excludes sandbox/duplicate routes
const sitemap = readDist('sitemap.xml')
assert.ok(sitemap.includes(`<loc>${SITE}/</loc>`), 'sitemap missing /')
assert.ok(sitemap.includes(`<loc>${SITE}/about</loc>`), 'sitemap missing /about')
assert.ok(sitemap.includes(`<loc>${SITE}/works</loc>`), 'sitemap missing /works')
assert.ok(sitemap.includes(`<loc>${SITE}/blog</loc>`), 'sitemap missing /blog')
assert.ok(sitemap.includes(`<loc>${SITE}/terms</loc>`), 'sitemap missing /terms')
assert.ok(
  sitemap.includes(`<loc>${SITE}/blog/how-to-deal-with-mdx</loc>`),
  'sitemap missing blog post',
)
assert.ok(
  sitemap.includes(`<loc>${SITE}/blog/tag/aws</loc>`),
  'sitemap missing blog tag',
)
for (const excluded of ['/lab', '/welcome', '/terminal', '/404', '/avatar']) {
  assert.ok(
    !sitemap.includes(`<loc>${SITE}${excluded}`),
    `sitemap must not include ${excluded}`,
  )
}

assert.ok(!existsSync('dist/lab/index.html'), 'dist/lab should not exist in production build')
assert.ok(!existsSync('dist/welcome/index.html'), 'dist/welcome should not exist in production build')
assert.ok(!existsSync('dist/terminal/index.html'), 'dist/terminal should not exist in production build')

// 5. robots.txt: references sitemap and allows crawling
const robots = readDist('robots.txt')
assert.ok(robots.includes('User-agent: *'), 'robots.txt missing User-agent')
assert.ok(
  robots.includes(`Sitemap: ${SITE}/sitemap.xml`),
  'robots.txt missing Sitemap',
)
assert.ok(!robots.includes('Disallow: /welcome'), 'robots.txt should not reference removed /welcome')
assert.ok(!robots.includes('Disallow: /terminal'), 'robots.txt should not reference removed /terminal')

// 6. Legacy static assets & Cloudflare Workers config preserved
const custom404 = readDist('404.html')
assert.ok(custom404.includes('FILE_NOT_FOUND'), 'Custom 404 page missing')

assert.ok(existsSync('dist/favicon.ico'), 'dist/favicon.ico missing')
assert.ok(existsSync('dist/favicon.png'), 'dist/favicon.png missing')
assert.ok(existsSync('dist/apple-touch-icon.png'), 'dist/apple-touch-icon.png missing')
assert.ok(existsSync('dist/dotfile_install.sh'), 'dist/dotfile_install.sh missing')
const headers = readDist('_headers')
assert.ok(headers.includes('/feed\n  Content-Type: application/rss+xml'), 'dist/_headers missing /feed content-type')
assert.ok(headers.includes('X-Content-Type-Options: nosniff'), 'dist/_headers missing security headers')
const redirects = readDist('_redirects')
assert.ok(redirects.includes('/blog/tag /blog 301'), 'dist/_redirects missing /blog/tag redirect')

// 7. Language attributes, human-readable blog titles, terms accuracy & clean links
const jpPages = [
  'terms/index.html',
  'blog/acid-c-defines-which-state-is-correct/index.html',
  'blog/refactoring-sabidb-in-gw/index.html',
  'blog/re-update-my-blog-failure/index.html',
  'blog/prompt-engineer-for-llms-memo/index.html',
  'blog/thoughtworks-technology-rader-volume32/index.html',
]
for (const file of jpPages) {
  const html = readDist(file)
  assert.ok(html.includes('<html lang="ja">'), `${file} should have <html lang="ja">`)
}
const enPages = [
  'index.html',
  'about/index.html',
  'works/index.html',
  'blog/how-to-deal-with-mdx/index.html',
  'blog/amazon-kinesis-makes-you-psycho/index.html',
  'blog/what-you-really-need-may-sqs/index.html',
]
for (const file of enPages) {
  const html = readDist(file)
  assert.ok(html.includes('<html lang="en">'), `${file} should have <html lang="en">`)
}

const acidHtml = readDist('blog/acid-c-defines-which-state-is-correct/index.html')
assert.ok(
  acidHtml.includes('<title>ACIDのCだけ腑に落ちないのはなぜか――RDBMSを自作して確かめた | asynct</title>') ||
    acidHtml.includes('| asynct</title>'),
  'blog post <title> should use human-readable title | asynct',
)
assert.ok(
  !acidHtml.includes('<title>Blog · acid-c-defines-which-state-is-correct'),
  'blog post <title> must not expose raw slug',
)
assert.ok(
  !acidHtml.includes('property="og:title" content="Blog · acid-c-defines-which-state-is-correct'),
  'blog post og:title must not expose raw slug',
)
assert.ok(
  acidHtml.includes('Blog · acid-c-defines-which-state-is-correct'),
  'blog post window title should keep retro slug chrome',
)

const sqsHtml = readDist('blog/what-you-really-need-may-sqs/index.html')
assert.ok(
  !sqsHtml.includes('https://asynctp.tokyo/'),
  'SQS blog post should not link to legacy asynctp.tokyo domain',
)
assert.ok(
  sqsHtml.includes('href="/blog/amazon-kinesis-makes-you-psycho"'),
  'SQS blog post should link to relative /blog/amazon-kinesis-makes-you-psycho',
)

const termsHtml = readDist('terms/index.html')
assert.ok(termsHtml.includes('localStorage') && termsHtml.includes('sessionStorage'), 'terms should document localStorage & sessionStorage')
assert.ok(termsHtml.includes('Cloudflare Workers'), 'terms should document Cloudflare Workers')
assert.ok(termsHtml.includes('Google Fonts'), 'terms should document Google Fonts')

// 8. Every external link across all generated HTML pages must open in a new tab safely
const walkHtml = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walkHtml(p, out)
    else if (p.endsWith('.html')) out.push(p)
  }
  return out
}
const badExternalLinks = []
for (const file of walkHtml('dist')) {
  const $ = load(readFileSync(file, 'utf8'))
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') || ''
    if (!/^https?:\/\//i.test(href)) return
    const target = $(el).attr('target') || ''
    const rel = $(el).attr('rel') || ''
    if (target !== '_blank' || !rel.includes('noopener')) {
      badExternalLinks.push(`${file} -> ${href}`)
    }
  })
}
assert.deepEqual(
  badExternalLinks,
  [],
  `External links missing target=_blank/noopener: ${badExternalLinks.slice(0, 5).join(', ')}`,
)

console.log('Release SEO, sitemap, robots, Cloudflare Workers config, and RSS /feed checks OK')
