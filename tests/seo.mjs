import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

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

// 6. Legacy static assets & Cloudflare Pages config preserved
assert.ok(existsSync('dist/favicon.ico'), 'dist/favicon.ico missing')
assert.ok(existsSync('dist/favicon.png'), 'dist/favicon.png missing')
assert.ok(existsSync('dist/apple-touch-icon.png'), 'dist/apple-touch-icon.png missing')
assert.ok(existsSync('dist/dotfile_install.sh'), 'dist/dotfile_install.sh missing')
const headers = readDist('_headers')
assert.ok(headers.includes('/feed\n  Content-Type: application/rss+xml'), 'dist/_headers missing /feed content-type')
assert.ok(headers.includes('X-Content-Type-Options: nosniff'), 'dist/_headers missing security headers')
const redirects = readDist('_redirects')
assert.ok(redirects.includes('/blog/tag /blog 301'), 'dist/_redirects missing /blog/tag redirect')

console.log('Release SEO, sitemap, robots, Cloudflare Pages config, and RSS /feed checks OK')
