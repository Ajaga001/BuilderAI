import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Runs api/analyze.js inside the dev server so `npm run dev` works without the Vercel CLI.
// Server-only env vars (no VITE_ prefix) never reach the browser bundle.
function localApi() {
  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use('/api/analyze', async (req, res) => {
        try {
          const mod = await server.ssrLoadModule('/api/analyze.js')
          const handler = mod[req.method]
          if (!handler) {
            res.statusCode = 405
            return res.end()
          }
          const chunks = []
          for await (const c of req) chunks.push(c)
          const body = Buffer.concat(chunks)
          const request = new Request(`http://localhost${req.originalUrl}`, {
            method: req.method,
            headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress || '' },
            body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
          })
          const response = await handler(request)
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (err) {
          console.error(err)
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Local API crashed: ' + err.message }))
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['ANTHROPIC_API_KEY', 'CLAUDE_MODEL', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'RATE_LIMIT_PER_HOUR', 'RATE_LIMIT_GLOBAL_PER_DAY']) {
    if (env[key] && !process.env[key]) process.env[key] = env[key]
  }
  return { plugins: [react(), localApi()] }
})
