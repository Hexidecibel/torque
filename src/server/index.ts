// Entry point: API + the built client from STATIC_ROOT, on 127.0.0.1 only.
import './env'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createApp } from './app'
import { loadRecordings } from './replay'
import { MODEL, PROMPT_VERSION } from './agent/prompt'

const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number(process.env.PORT || 3000)
const STATIC_ROOT = process.env.STATIC_ROOT || ''

const app = createApp()

if (STATIC_ROOT && existsSync(path.join(STATIC_ROOT, 'index.html'))) {
  const indexHtml = readFileSync(path.join(STATIC_ROOT, 'index.html'), 'utf8')
  // Hashed assets are immutable; everything else revalidates. Source maps are
  // never built, and anything that is not a known public file 404s.
  app.use('/*', async (c, next) => {
    const p = c.req.path
    if (p.startsWith('/api/')) return next()
    if (p.endsWith('.map') || p.includes('/.')) return c.json({ error: 'Not found.' }, 404)
    return serveStatic({
      root: STATIC_ROOT,
      precompressed: true,
      onFound: (_p, cc) => {
        cc.header('Cache-Control', p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
      },
    })(c, next)
  })
  app.get('*', (c) => {
    const p = c.req.path
    if (p.startsWith('/api/') || /\.[a-z0-9]+$/i.test(p)) return c.json({ error: 'Not found.' }, 404)
    c.header('Cache-Control', 'no-cache')
    return c.html(indexHtml)
  })
}

serve({ fetch: app.fetch, hostname: HOST, port: PORT }, (info) => {
  if (!process.env.ANTHROPIC_API_KEY) console.log('No ANTHROPIC_API_KEY: serving recorded runs only (replay mode).')
  console.log(
    `[torque] listening on http://${HOST}:${info.port} model=${MODEL} prompt=${PROMPT_VERSION} replays=${loadRecordings().length} static=${STATIC_ROOT ? 'yes' : 'no'} live=${process.env.ANTHROPIC_API_KEY ? 'key present' : 'no key'}`,
  )
})
