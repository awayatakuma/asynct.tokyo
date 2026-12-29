import type { APIRoute } from 'astro'
import { getAllPosts, getAllTags } from '../lib/blog'
import { SITE_URL } from '../lib/rss'

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export const GET: APIRoute = async () => {
  const [posts, tags] = await Promise.all([getAllPosts(), getAllTags()])
  const latestPostDate = posts[0]?.date

  const staticPages: Array<{ path: string; lastmod?: string }> = [
    { path: '/', lastmod: latestPostDate },
    { path: '/about' },
    { path: '/works' },
    { path: '/blog', lastmod: latestPostDate },
    { path: '/terms' },
  ]

  const postEntries: Array<{ path: string; lastmod?: string }> = posts.map(
    (post) => ({
      path: `/blog/${post.slug}`,
      lastmod: post.date,
    }),
  )

  const tagEntries: Array<{ path: string; lastmod?: string }> = tags.map(
    ({ tag }) => ({
      path: `/blog/tag/${encodeURIComponent(tag)}`,
    }),
  )

  const entries = [...staticPages, ...postEntries, ...tagEntries]
    .map(({ path, lastmod }) => {
      const loc = `${SITE_URL}${path}`
      const mod = lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : ''
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>${mod}\n  </url>`
    })
    .join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  })
}
