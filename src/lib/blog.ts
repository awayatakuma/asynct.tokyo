import fs from 'node:fs'
import { works } from '../works'
import path from 'node:path'
import matter from 'gray-matter'
import { createSatteriMarkdownProcessor } from '@astrojs/markdown-satteri'

export interface BlogHeading {
  depth: number
  slug: string
  text: string
}

export interface BlogPostMeta {
  slug: string
  title: string
  date: string
  description: string
  emoji: string
  tags: string[]
  lang: 'ja' | 'en'
  readingMinutes: number
}

export interface BlogPost extends BlogPostMeta {
  html: string
  headings: BlogHeading[]
}

interface LinkMeta {
  url: string
  title?: string
  description?: string
  image?: string
  siteName?: string
}

const BLOG_DIR = path.resolve(process.cwd(), 'src/contents/blog')
const LINK_CACHE_PATH = path.resolve(process.cwd(), 'link-metadata-cache.json')

let linkCache: Record<string, LinkMeta> | null = null
function getLinkCache(): Record<string, LinkMeta> {
  if (linkCache) return linkCache
  try {
    linkCache = JSON.parse(fs.readFileSync(LINK_CACHE_PATH, 'utf8')) as Record<
      string,
      LinkMeta
    >
  } catch {
    linkCache = {}
  }
  return linkCache
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function renderLinkCard(
  url: string,
  title: string,
  description?: string,
  badge?: string,
): string {
  const host = badge || hostOf(url)
  const descHtml = description
    ? `<span class="link-card-desc">${escapeHtml(description)}</span>`
    : ''
  return `<a class="blog-link-card" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><span class="link-card-body"><strong class="link-card-title">${escapeHtml(title)}</strong>${descHtml}<span class="link-card-host">${escapeHtml(host)}</span></span></a>`
}

function preprocessMdx(rawBody: string): string {
  // Replace <AmazonCard ... /> JSX blocks with semantic link card HTML
  return rawBody.replace(
    /<AmazonCard\s+([\s\S]*?)\/>/g,
    (_match, attrs: string) => {
      const pick = (name: string) => {
        const m = attrs.match(new RegExp(`${name}=["']([\\s\\S]*?)["']`))
        return m ? m[1] : ''
      }
      const url = pick('url')
      const title = pick('title') || 'Amazon'
      const description = pick('description')
      if (!url) return ''
      return `\n\n${renderLinkCard(url, title, description, 'Amazon.co.jp')}\n\n`
    },
  )
}

function postprocessHtml(html: string): string {
  const cache = getLinkCache()

  // Upgrade standalone bare-URL paragraphs (<p><a href="URL">URL</a></p>) into rich link cards
  let out = html.replace(
    /<p><a href="(https?:\/\/[^"]+)">(https?:\/\/[^<]+)<\/a><\/p>/g,
    (_m, href: string, text: string) => {
      const normalized = href.replace(/&amp;/g, '&')
      const normalizedText = text.replace(/&amp;/g, '&')
      if (normalized !== normalizedText) return _m
      // Use the public project name even when GitHub metadata contains the old handle.
      const portfolio = works.find(work => work.id === 'portfolio' && work.url === normalized)
      if (portfolio) return renderLinkCard(normalized, portfolio.title, 'Source code for this portfolio and blog.', 'GitHub')
      const meta = cache[normalized]
      const title = meta?.title?.trim() || hostOf(normalized)
      const desc = meta?.description?.trim()
      return renderLinkCard(normalized, title, desc, meta?.siteName || undefined)
    },
  )

  // Wrap Shiki code blocks with an OS-style language + Copy button bar
  out = out.replace(
    /<pre([^>]*?)data-language="([^"]*)"([^>]*)>([\s\S]*?)<\/pre>/g,
    (_m, pre1: string, lang: string, pre2: string, inner: string) => {
      const label = (lang || 'text').toUpperCase()
      return `<div class="code-window"><div class="code-window-bar"><span class="code-window-lang">${escapeHtml(label)}</span><button type="button" class="code-copy-btn" aria-label="Copy code">Copy</button></div><pre${pre1}data-language="${escapeHtml(lang)}"${pre2}>${inner}</pre></div>`
    },
  )

  // Wrap tables for horizontal scroll on narrow mobile screens
  out = out.replace(/<table>([\s\S]*?)<\/table>/g, '<div class="table-wrap"><table>$1</table></div>')

  // Ensure all external links in article prose open in a new tab safely
  out = out.replace(
    /<a\b(?![^>]*\btarget=)([^>]*\bhref="https?:\/\/[^"]+"[^>]*)>/gi,
    '<a$1 target="_blank" rel="noopener noreferrer">',
  )

  // Add lazy decoding on article images
  out = out.replace(/<img /g, '<img loading="lazy" decoding="async" ')

  return out
}

function detectPostLang(
  frontmatterLang: unknown,
  title: string,
  content: string,
): 'ja' | 'en' {
  if (frontmatterLang === 'ja' || frontmatterLang === 'en') {
    return frontmatterLang
  }
  const jpPattern = /[\u3040-\u30ff\u4e00-\u9faf]/g
  if (jpPattern.test(title)) return 'ja'
  const jpCount = (content.match(jpPattern) || []).length
  return jpCount >= 20 ? 'ja' : 'en'
}

function estimateReadingMinutes(content: string): number {
  const plain = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]()-]/g, ' ')
  const jpChars = (plain.match(/[\u3040-\u30ff\u4e00-\u9faf]/g) || []).length
  const enWords = (plain.replace(/[\u3040-\u30ff\u4e00-\u9faf]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length
  const mins = jpChars / 500 + enWords / 220
  return Math.max(1, Math.round(mins))
}

let processorPromise: ReturnType<typeof createSatteriMarkdownProcessor> | null =
  null
function getProcessor() {
  if (!processorPromise) {
    processorPromise = createSatteriMarkdownProcessor({
      shikiConfig: {
        theme: 'tokyo-night',
      },
    })
  }
  return processorPromise
}

let cachedPosts: Promise<BlogPost[]> | null = null

export async function getAllPosts(): Promise<BlogPost[]> {
  if (cachedPosts) return cachedPosts
  cachedPosts = (async () => {
    const processor = await getProcessor()
    const files = fs
      .readdirSync(BLOG_DIR)
      .filter((f) => f.endsWith('.mdx') || f.endsWith('.md'))
      .sort()

    const posts: BlogPost[] = []
    for (const file of files) {
      const slug = file.replace(/\.mdx?$/, '')
      const raw = fs.readFileSync(path.join(BLOG_DIR, file), 'utf8')
      const { data, content } = matter(raw)
      const body = preprocessMdx(content)
      const rendered = await processor.render(body)
      const html = postprocessHtml(rendered.code)
      const headings: BlogHeading[] = (rendered.metadata.headings || [])
        .filter((h) => h.depth >= 2 && h.depth <= 3)
        .map((h) => ({ depth: h.depth, slug: h.slug, text: h.text }))

      const title = String(data.title || slug)
      posts.push({
        slug,
        title,
        date: String(data.date || ''),
        description: String(data.description || ''),
        emoji: String(data.emoji || '📝'),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        lang: detectPostLang(data.lang, title, content),
        readingMinutes: estimateReadingMinutes(content),
        html,
        headings,
      })
    }

    posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    return posts
  })()
  return cachedPosts
}

export async function getAllTags(): Promise<Array<{ tag: string; count: number }>> {
  const posts = await getAllPosts()
  const counts = new Map<string, number>()
  for (const p of posts) {
    for (const t of p.tags) {
      counts.set(t, (counts.get(t) || 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}
