import { readFileSync, writeFileSync, renameSync, existsSync, rmSync, accessSync, constants, mkdirSync } from 'node:fs'
import { writeFile, readFile, open, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { join } from 'node:path'
import { problem } from './http.js'

const MiB = 1024 ** 2
export const textLimit = 2 * MiB
const isText = buffer => {
  if (buffer.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    return true
  } catch {
    return false
  }
}

function filename(value) {
  const name = value.trim().normalize()
  if (!name || name === '.' || name === '..' || /[\\/\x00-\x1f\x7f]/.test(name) || Buffer.byteLength(name) > 255) {
    throw problem(400, 'Tên file không hợp lệ. Hãy chọn tên ngắn hơn, không có dấu gạch chéo.')
  }
  return name
}

async function* limited(req, limit) {
  let bytes = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > limit) throw problem(413, 'File vượt giới hạn ' + limit / MiB + ' MiB.')
    yield chunk
  }
}

export function storage(root, maxMiB) {
  const directory = join(root, 'files')
  mkdirSync(directory, { recursive: true })
  const index = join(root, 'index.json')
  let items = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : []
  const pathOf = item => join(directory, item.version)
  let etag = '"' + randomUUID() + '"'

  function get(id, version) {
    const item = items.find(entry => entry.id === id)
    if (!item) throw problem(404, 'File đã bị xóa hoặc không tồn tại.')
    if (version && version !== item.version) throw problem(409, 'File đã thay đổi trên máy khác.')
    return item
  }

  function commit(next, old) {
    const tmp = index + '.tmp'
    try {
      writeFileSync(tmp, JSON.stringify(next), { mode: 0o600 })
      renameSync(tmp, index)
    } finally {
      rmSync(tmp, { force: true })
    }
    items = next
    etag = '"' + randomUUID() + '"'
    if (old) rm(pathOf(old)).catch(error => console.error('Could not remove old file', error))
  }

  function current(id, req) {
    const version = req.headers['if-match']
    if (!version) throw problem(428, 'Hãy mở lại file trước khi thay đổi.')
    return get(id, version)
  }

  async function save(req, id, name, note) {
    const old = id ? current(id, req) : null
    if (old && !old.text) throw problem(415, 'File này chỉ có thể tải xuống.')
    const entry = {
      id: old?.id ?? randomUUID(),
      version: randomUUID(),
      name: filename(old?.name ?? name)
    }
    const path = pathOf(entry)
    const limit = note || old ? textLimit : maxMiB * MiB
    const size = Number(req.headers['content-length'])
    if (size > limit) throw problem(413, 'File vượt giới hạn ' + limit / MiB + ' MiB.')
    try {
      await writeFile(path, limited(req, limit), { flag: 'wx', mode: 0o600 })
      const file = await open(path)
      try {
        entry.size = (await file.stat()).size
        entry.text = entry.size <= textLimit && isText(await file.readFile())
      } finally {
        await file.close()
      }
      if (!entry.text && (note || old)) throw problem(415, 'Văn bản cần ở định dạng UTF-8.')
      if (old) current(id, req)
      entry.modified = Date.now()
      commit([entry, ...items.filter(x => x.id !== id)], old)
      return entry
    } catch (error) {
      await rm(path, { force: true })
      throw error
    }
  }

  return {
    save,
    list: () => ({ items, etag }),
    remove(id, req) {
      const old = current(id, req)
      commit(items.filter(x => x !== old), old)
    },
    async text(id, version) {
      const item = get(id, version)
      if (!item.text) throw problem(415, 'File này chỉ có thể tải xuống.')
      const content = await readFile(pathOf(item), 'utf8')
      return { item, content }
    },
    async download(id, res) {
      const item = get(id)
      const file = await open(pathOf(item))
      const encoded = encodeURIComponent(item.name).replaceAll("'", '%27')
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': item.size,
        'Content-Disposition': "attachment; filename*=UTF-8''" + encoded
      })
      await pipeline(file.createReadStream(), res)
    },
    ready() {
      accessSync(directory, constants.W_OK | constants.R_OK)
      accessSync(root, constants.W_OK)
      return items.length === 0 || existsSync(index)
    }
  }
}
