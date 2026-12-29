import type { APIRoute } from 'astro'
import { buildRssResponse } from '../lib/rss'

export const GET: APIRoute = () => buildRssResponse('/feed.xml')
