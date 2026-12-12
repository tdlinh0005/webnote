import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { authentication } from './lib/auth.js'
import { storage, textLimit } from './lib/files.js'
import { credentials, json, problem } from './lib/http.js'

const assets = new Map([
  ['/', 'text/html'], ['/style.css', 'text/css'], ['/app.js', 'text/javascript'],
  ['/mark.svg', 'image/svg+xml']
].map(([path, mime]) => [path, { mime, body: readFileSync(new URL('public' + (path === '/' ? '/index.html' : path), import.meta.url)) }]))

export function createApp({ directory, setupCode, secure = false, maxMiB = 100 }) {
  if (!Number.isSafeInteger(maxMiB) || maxMiB < 2) throw Error('MAX_FILE_MB must be an integer >= 2.')
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const auth = authentication(directory, setupCode, secure)
  const files = storage(directory, maxMiB)

  async function route(req, res) {
    const url = new URL(req.url, 'http://localhost')
    const path = url.pathname
    const method = req.method
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
    if (method === 'GET') {
      const asset = assets.get(path)
      if (asset) {
        res.writeHead(200, { 'Content-Type': asset.mime + '; charset=utf-8' })
        return res.end(asset.body)
      }
      if (path === '/health') {
        const ready = auth.ready() && files.ready()
        return json(res, { ready }, ready ? 200 : 503)
      }
      if (path === '/api/session') return json(res, { ...auth.status(req), maxMiB, textLimit })
    } else if (req.headers['x-webnote'] !== '1' || req.headers['sec-fetch-site'] === 'cross-site') {
      throw problem(403, 'Yêu cầu không hợp lệ. Hãy mở lại WebNote.')
    }

    if (method === 'POST' && (path === '/api/setup' || path === '/api/login')) {
      return json(res, await auth.login(req, res, await credentials(req), path === '/api/setup'))
    }
    if (path === '/api/logout' && method === 'POST') {
      auth.logout(req, res)
      return json(res, {})
    }
    if (!auth.status(req).username) throw problem(401, 'Vui lòng đăng nhập lại.')
    if (path === '/api/files') {
      if (method === 'GET') {
        const { items, etag } = files.list()
        res.setHeader('ETag', etag)
        if (req.headers['if-none-match'] === etag) return res.writeHead(304).end()
        return json(res, items)
      }
      if (method === 'POST') {
        const name = url.searchParams.get('name') ?? ''
        return json(res, await files.save(req, null, name, url.searchParams.has('note')), 201)
      }
    }
    const match = /^\/api\/files\/([a-f0-9-]+)(\/download)?$/.exec(path)
    if (match) {
      const [, id, download] = match
      if (method === 'GET' && download) return files.download(id, res)
      if (!download && method === 'GET') return json(res, await files.text(id, url.searchParams.get('version')))
      if (!download && method === 'PUT') return json(res, await files.save(req, id))
      if (!download && method === 'DELETE') {
        files.remove(id, req)
        return json(res, {})
      }
    }
    throw problem(404, 'Không tìm thấy nội dung.')
  }

  return createServer((req, res) => {
    route(req, res).catch(error => {
      if (res.headersSent) return res.destroy()
      if (!error.status) console.error(error)
      const message = error.status ? error.message : 'Máy chủ không thể xử lý yêu cầu. Hãy thử lại hoặc kiểm tra ổ đĩa.'
      json(res, { error: message }, error.status ?? 500)
    })
  })
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST || '127.0.0.1'
  const app = createApp({
    directory: resolve(process.env.DATA_DIR || 'data'),
    setupCode: process.env.SETUP_CODE,
    secure: process.env.NODE_ENV === 'production',
    maxMiB: Number(process.env.MAX_FILE_MB || 100)
  })
  app.listen(Number(process.env.PORT ?? 3000), host, () => console.log('WebNote listening on ' + host + ':' + app.address().port))
}
