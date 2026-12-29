import { readFileSync, readdirSync } from 'node:fs'
import matter from 'gray-matter'
const dir = 'src/contents/works/'
const order = [
  'sabidb',
  'mikanos',
  'monkey-lang',
  'dotfiles',
  'async_vrm',
  'portfolio',
]
const files = readdirSync(dir).filter((file) => /\.mdx?$/.test(file))
if (files.length !== order.length)
  throw Error('Update the Works list for new MDX entries')
const MEDIA_DIMENSIONS: Readonly<Record<string, readonly [number, number]>> = {
  'sabidb_demo.gif': [960, 929],
  'mikanos_demo.gif': [800, 550],
  'asynct_vrm.webp': [800, 505],
}

export const works = order.map((id) => {
  const { content } = matter(readFileSync(dir + id + '.mdx', 'utf8'))
  const heading = content.match(/^## \[(.+?)\]\((https:\/\/[^)]+)\)/m)
  if (!heading) throw Error('Missing work heading: ' + id)
  const [, headingTitle, url] = heading
  const title = id === 'portfolio' ? 'asynct.tokyo' : headingTitle
  const description = content
    .split('\n\n')
    .map((p) => p.trim())
    .find((p) => p && !/^(##|!|https:)/.test(p))
  if (!description) throw Error('Missing description: ' + id)
  const summary =
    id === 'sabidb'
      ? description.split(', showcasing')[0] + '.'
      : description
          .split(/(?<=\.) /)
          .slice(0, id === 'portfolio' ? 2 : 1)
          .join(' ')
  const imgMatch = content.match(/^!\[([^\]]*)\]\(\.?\/contents\/([^\s)]+)/m)
  const dims = imgMatch ? MEDIA_DIMENSIONS[imgMatch[2]] : undefined
  const media = imgMatch
    ? {
        src: `/contents/${imgMatch[2]}`,
        alt: imgMatch[1] || title,
        width: dims?.[0],
        height: dims?.[1],
      }
    : null
  return {
    id,
    title,
    url,
    summary,
    media,
    provider: new URL(url).hostname === 'github.com' ? 'GitHub' : 'VRoid Hub',
  }
})
