import { existsSync, readFileSync, writeFileSync, linkSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { problem } from './http.js'

const derive = promisify(scrypt)
const key = (password, salt) => derive(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 ** 2 })
const lifetime = 7 * 24 * 3600

export function authentication(directory, setupCode, secure) {
  const path = join(directory, 'account.json')
  const sessions = new Map()
  let account = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
  if (account && !(account.username && account.salt && /^[0-9a-f]{128}$/.test(account.hash))) {
    throw Error('Invalid account.json. Restore the data volume.')
  }
  if (!account && !setupCode) throw Error('Set SETUP_CODE before creating the first account.')

  const cookieName = secure ? '__Host-webnote' : 'webnote'
  const tokenOf = req => req.headers.cookie?.split(/;\s*/).find(c => c.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
  function cookie(res, token) {
    res.setHeader('Set-Cookie', cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + (token ? lifetime : 0) + (secure ? '; Secure' : ''))
  }

  let busy = false
  let retry = 0
  async function login(req, res, data, setup) {
    if (setup === Boolean(account)) throw problem(409, 'Trạng thái tài khoản đã thay đổi. Hãy tải lại trang.')
    if (busy || Date.now() < retry) throw problem(429, 'Vui lòng đợi vài giây rồi thử lại.')
    const username = typeof data?.username === 'string' ? data.username.trim().normalize() : ''
    const password = data?.password
    if (!username || username.length > 80 || typeof password !== 'string' || password.length < 8 || password.length > 256) {
      throw problem(400, 'Nhập tên đăng nhập và mật khẩu từ 8 đến 256 ký tự.')
    }
    busy = true
    try {
      if (setup && data.code !== setupCode) throw problem(403, 'Mã thiết lập không đúng. Hãy kiểm tra lại.')
      const salt = account?.salt ?? randomBytes(16).toString('hex')
      const digest = await key(password, salt)
      if (setup) {
        const record = { username, salt, hash: digest.toString('hex') }
        const tmp = join(directory, randomUUID() + '.tmp')
        writeFileSync(tmp, JSON.stringify(record), { flag: 'wx', mode: 0o600 })
        try {
          linkSync(tmp, path)
          account = record
        } finally {
          unlinkSync(tmp)
        }
      } else if (!timingSafeEqual(digest, Buffer.from(account.hash, 'hex')) || username !== account.username) {
        throw problem(401, 'Tên đăng nhập hoặc mật khẩu không đúng.')
      }
      sessions.delete(tokenOf(req))
      const token = randomBytes(32).toString('hex')
      for (const [id, end] of sessions) if (end <= Date.now()) sessions.delete(id)
      sessions.set(token, Date.now() + lifetime * 1000)
      cookie(res, token)
      return { username }
    } catch (error) {
      retry = Date.now() + 1500
      throw error
    } finally {
      busy = false
    }
  }

  return {
    login,
    status(req) {
      const active = sessions.get(tokenOf(req)) > Date.now()
      return { setup: !account, username: active ? account.username : null }
    },
    logout(req, res) {
      sessions.delete(tokenOf(req))
      cookie(res, '')
    },
    ready() {
      return !account || existsSync(path)
    }
  }
}
