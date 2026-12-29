import type { APIRoute } from 'astro'
import { buildRssResponse } from '../lib/rss'

// Legacy RSS URL compatibility (/feed -> same RSS 2.0 payload as /feed.xml)
export const GET: APIRoute = () => buildRssResponse('/feed')
