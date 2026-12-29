import { getAllPosts } from './blog'

export const SITE_URL = 'https://asynct.tokyo'

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function toRfc2822(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00+09:00`)
  return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString()
}

export async function buildRssResponse(selfPath = '/feed.xml'): Promise<Response> {
  const posts = await getAllPosts()
  const lastBuild = posts[0]?.date
    ? toRfc2822(posts[0].date)
    : new Date().toUTCString()

  const items = posts
    .map((post) => {
      const link = `${SITE_URL}/blog/${post.slug}`
      const cats = post.tags
        .map((t) => `      <category>${escapeXml(t)}</category>`)
        .join('\n')
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${toRfc2822(post.date)}</pubDate>
      <description>${escapeXml(post.description)}</description>
${cats}
    </item>`
    })
    .join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>asynctOS · Blog</title>
    <link>${SITE_URL}/blog</link>
    <description>Software engineering notes, systems programming, AWS, and AI by asynct.</description>
    <language>ja</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
    <atom:link href="${SITE_URL}${selfPath}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
    },
  })
}
