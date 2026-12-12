import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createApp } from '../server.js'

const home = mkdtempSync(join(tmpdir(), 'webnote-'))
for (const key of ['HOME', 'USERPROFILE', 'TEMP', 'TMP', 'TMPDIR', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME']) process.env[key] = home
after(() => rmSync(home, { force: true, recursive: true }))

const user = { username: 'Hà', password: 'fixture-pass' }
const setupCode = 'test-once'
async function start(t, directory = mkdtempSync(join(home, 'data-'))) {
  const app = createApp({ directory, setupCode, maxMiB: 3 })
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  const stop = () => new Promise(resolve => app.close(resolve))
  t.after(async () => { if (app.listening) await stop() })
  const base = 'http://127.0.0.1:' + app.address().port + '/api/'
  const send = (route, method = 'GET', body, cookie = '', version = '') =>
    fetch(base + route, { method, body, headers: { 'X-WebNote': '1', cookie, 'If-Match': version } })
  async function login(create = false) {
    const response = await send(create ? 'setup' : 'login', 'POST', JSON.stringify(create ? { ...user, code: setupCode } : user))
    assert.equal(response.status, 200)
    return response.headers.get('set-cookie').split(';')[0]
  }
  return { send, login, stop, directory }
}

test('rejects an invalid setup code without creating a user', async t => {
  const { send } = await start(t)
  const result = await send('setup', 'POST', JSON.stringify({ ...user, code: 'wrong' }))
  assert.equal(result.status, 403)
  assert.equal((await (await send('session')).json()).setup, true)
})

test('requires authentication for list, contents and download and closes setup permanently', async t => {
  const { send, login } = await start(t)
  const token = await login(true)
  const saved = await send('files?note&name=test.txt', 'POST', 'private note', token)
  const { id } = await saved.json()
  assert.equal(saved.status, 201)
  assert.equal((await send('setup', 'POST', JSON.stringify({ ...user, code: setupCode }))).status, 409)
  assert.equal((await send('logout', 'POST', null, token)).status, 200)
  for (const route of ['files', 'files/' + id, 'files/' + id + '/download']) {
    assert.equal((await send(route, 'GET', undefined, token)).status, 401)
  }
  assert.equal((await send('login', 'POST', JSON.stringify({ ...user, password: 'bad-password' }))).status, 401)
})

test('two devices cannot overwrite or delete a newer revision', async t => {
  const { send, login } = await start(t)
  const a = await login(true)
  const b = await login()
  const item = await (await send('files?name=note.txt', 'POST', 'initial', a)).json()
  const route = 'files/' + item.id
  const reads = await send(route, 'GET', null, b)
  assert.equal((await reads.json()).content, 'initial')
  const results = await Promise.all([send(route, 'PUT', 'máy A', a, item.version), send(route, 'PUT', 'máy B', b, item.version)])
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409])
  assert.equal((await send(route, 'DELETE', null, b, item.version)).status, 409)
  const saved = await (await send(route, 'GET', null, a)).json()
  assert.equal(saved.content, results[0].ok ? 'máy A' : 'máy B')
  assert.equal((await send(route, 'DELETE', null, a, saved.item.version)).status, 200)
  assert.deepEqual(await (await send('files', 'GET', null, b)).json(), [])
})

test('preserves independent same-name uploads and account across server replacement', async t => {
  const first = await start(t)
  const token = await first.login(true)
  const data = Buffer.from([0, 222, 160, 255, 5])
  const route = 'files?name=' + encodeURIComponent('Bản ghi.txt')
  const one = await (await first.send(route, 'POST', data, token)).json()
  const two = await (await first.send(route, 'POST', 'Xin chào 😀', token)).json()
  await first.stop()
  const stored = readFileSync(join(first.directory, 'account.json'), 'utf8')
  assert.equal(stored.includes(user.password), false)
  assert.equal(JSON.parse(stored).username, user.username)
  const next = await start(t, first.directory)
  const fresh = await next.login()
  const list = await (await next.send('files', 'GET', null, fresh)).json()
  assert.deepEqual(list.map(item => [item.name, item.text]), [['Bản ghi.txt', true], ['Bản ghi.txt', false]])
  const download = await next.send('files/' + one.id + '/download', 'GET', null, fresh)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), data)
  const text = await next.send('files/' + two.id, 'GET', null, fresh)
  assert.equal((await text.json()).content, 'Xin chào 😀')
})

test('rejects unsafe names and oversized files without keeping partial data', async t => {
  const { send, login, directory } = await start(t)
  const token = await login(true)
  assert.equal((await send('files?name=..%2Fx', 'POST', 'bad', token)).status, 400)
  const huge = Buffer.alloc(3 * 1024 ** 2 + 1)
  assert.equal((await send('files?name=x', 'POST', huge, token)).status, 413)
  assert.deepEqual(readdirSync(join(directory, 'files')), [])
})
