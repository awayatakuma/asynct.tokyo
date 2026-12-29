import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:4321'
const out = 'tests/screens/' + (process.argv[2] || 'blog-verified')
mkdirSync(out, { recursive: true })

const POSTS = [
  'acid-c-defines-which-state-is-correct',
  'refactoring-sabidb-in-gw',
  're-update-my-blog-failure',
  'prompt-engineer-for-llms-memo',
  'thoughtworks-technology-rader-volume32',
  'what-you-really-need-may-sqs',
  'amazon-kinesis-makes-you-psycho',
  'how-to-deal-with-mdx',
]

const browser = await chromium.launch({ channel: 'chrome' })
const failures = []
const verify = (ok, label) => {
  if (!ok) failures.push(label)
}

try {
  // Desktop full crawl of /blog, /blog/tag/rust, and all 8 posts
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.on('pageerror', (e) => failures.push('pageerror: ' + e.message))
  p.on('response', (r) => {
    if (r.status() >= 400) failures.push(`HTTP ${r.status()}: ${r.url()}`)
  })

  await p.goto(base + '/blog')
  await p.evaluate(() => document.fonts.ready)
  const cardCount = await p.locator('.blog-card').count()
  verify(cardCount === 8, `expected 8 blog cards, got ${cardCount}`)
  verify(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    '1440 /blog overflow',
  )
  await p.screenshot({ path: out + '/1440-blog-list.png' })

  await p.goto(base + '/blog/tag/rust')
  verify(
    (await p.locator('.blog-card').count()) >= 2,
    'tag/rust should have at least 2 posts',
  )

  for (const slug of POSTS) {
    await p.goto(base + '/blog/' + slug)
    await p.evaluate(() => document.fonts.ready)
    verify(
      (await p.locator('.blog-prose').innerText()).length > 200,
      `empty post body: ${slug}`,
    )
    const brokenImgs = await p.evaluate(() =>
      Array.from(document.querySelectorAll('.blog-prose img'))
        .filter((img) => img.complete && img.naturalWidth === 0)
        .map((img) => img.getAttribute('src')),
    )
    verify(brokenImgs.length === 0, `${slug} broken imgs: ${brokenImgs.join(',')}`)
    verify(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `1440 ${slug} overflow`,
    )
    if (slug === 'prompt-engineer-for-llms-memo') {
      verify(
        (await p.locator('.blog-link-card').count()) >= 1,
        'AmazonCard missing on prompt-engineer-for-llms-memo',
      )
      await p.screenshot({ path: out + '/1440-blog-post-jp.png' })
    }
    if (slug === 'what-you-really-need-may-sqs') {
      await p.screenshot({ path: out + '/1440-blog-post-imgs.png' })
    }
  }
  await p.close()

  // Mobile 390 & 320 overflow + readability screenshots
  for (const [w, h] of [
    [390, 844],
    [320, 680],
    [768, 900],
  ]) {
    const mp = await browser.newPage({
      viewport: { width: w, height: h },
      hasTouch: w < 761,
    })
    mp.on('pageerror', (e) => failures.push(`${w} pageerror: ` + e.message))
    await mp.goto(base + '/blog')
    await mp.evaluate(() => document.fonts.ready)
    verify(
      await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${w} /blog overflow`,
    )
    if (w === 390) await mp.screenshot({ path: out + '/390-blog-list.png' })

    await mp.goto(base + '/blog/refactoring-sabidb-in-gw')
    await mp.evaluate(() => document.fonts.ready)
    verify(
      await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${w} table post overflow`,
    )
    if (w === 390) await mp.screenshot({ path: out + '/390-blog-post.png' })
    await mp.close()
  }

  assert.deepEqual(failures, [])
  console.log('Blog QA passed! All 8 posts + tags + responsive OK')
} finally {
  await browser.close()
}
