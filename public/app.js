const $ = selector => document.querySelector(selector)
const editor = $('#content')
const title = $('#filename')
const gate = $('#gate')
const workspace = $('#workspace')
const status = $('#connection')
const phone = matchMedia('(max-width: 50rem)')
const endpoint = '/api/files'
const path = item => endpoint + '/' + item.id
const download = item => path(item) + '/download'
const sizes = ['B', 'KiB', 'MiB', 'GiB']
const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
let current = null
let original = ''
let lineBreak = '\n'
let bom = ''
let items = []
let limits
let etag = ''
let revision = 0
let loading = false
let saving = false
let uploading = false
let noticeTimer
let pollTimer

function size(bytes) {
  let i = 0
  while (bytes >= 1024 && i < sizes.length - 1) {
    i++
    bytes /= 1024
  }
  return +bytes.toFixed(1) + ' ' + sizes[i]
}

function notify(message) {
  clearTimeout(noticeTimer)
  $('#message').textContent = message
  $('#message').hidden = false
  noticeTimer = setTimeout(() => { $('#message').hidden = true }, 4000)
}

function confirmAction(heading, detail, action) {
  const dialog = $('#dialog')
  $('dialog h2').textContent = heading
  $('dialog p').textContent = detail
  $('dialog .danger').textContent = action
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise(resolve => {
    dialog.onclose = () => resolve(dialog.returnValue === 'confirm')
  })
}

async function api(url, method = 'GET', body, headers = {}) {
  try {
    const response = await fetch(url, { method, body, headers: { 'X-WebNote': '1', ...headers } })
    if (response.status === 304) return { ok: true, unchanged: true }
    if (response.status === 401 && !workspace.hidden) showGate(false, 'Phiên đã hết hạn. Đăng nhập lại để tiếp tục.')
    if (response.status === 413) return { ok: false, error: 'File quá lớn. Hãy kiểm tra giới hạn tải lên.' }
    const data = await response.json()
    return response.ok ? { ok: true, data, etag: response.headers.get('ETag') }
      : { ok: false, status: response.status, error: data.error }
  } catch {
    return { ok: false, error: 'Không liên lạc được với máy chủ. Hãy kiểm tra kết nối và thử lại.' }
  }
}

function showGate(setup, message = '') {
  clearInterval(pollTimer)
  $('#message').hidden = $('#progress').hidden = true
  if ($('#dialog').open) $('#dialog').close('cancel')
  $('#loading').hidden = true
  workspace.hidden = true
  gate.hidden = false
  $('#authError').textContent = message
  $('#accessTitle').textContent = setup ? 'Tạo tài khoản' : 'Đăng nhập'
  $('#accessHint').textContent = setup ? 'Thiết lập kho cá nhân để dùng trên mọi thiết bị.' : 'Mở kho ghi chú và file của bạn.'
  $('#accessAction').textContent = setup ? 'Tạo tài khoản' : 'Đăng nhập'
  $('#setup').hidden = !setup
  $('#code').disabled = !setup
  $('#code').required = setup
  $('#password').autocomplete = setup ? 'new-password' : 'current-password'
}

function enter(username) {
  $('#loading').hidden = true
  gate.hidden = true
  workspace.hidden = false
  $('#identity').textContent = username
  $('#max').textContent = 'Tối đa ' + limits.maxMiB + ' MiB mỗi file'
  $('#access').reset()
  if (!current && !dirty()) display(null)
  etag = ''
  refresh()
  clearInterval(pollTimer)
  pollTimer = setInterval(() => { if (!document.hidden) refresh() }, 3000)
}

$('#reveal').onclick = event => {
  const visible = $('#password').type === 'text'
  $('#password').type = visible ? 'password' : 'text'
  event.currentTarget.setAttribute('aria-label', visible ? 'Hiện mật khẩu' : 'Ẩn mật khẩu')
}

$('#access').onsubmit = async event => {
  event.preventDefault()
  const button = $('#access button[type=submit]')
  if (button.disabled) return
  button.disabled = true
  $('#authError').textContent = ''
  const payload = Object.fromEntries(new FormData(event.target))
  const result = await api($('#setup').hidden ? '/api/login' : '/api/setup', 'POST', JSON.stringify(payload))
  button.disabled = false
  if (!result.ok) {
    if (result.status === 409) return start()
    $('#authError').textContent = result.error
    return
  }
  if ($('#password').type === 'text') $('#reveal').click()
  enter(result.data.username)
}

$('#logout').onclick = async () => {
  if (!await canLeave()) return
  const result = await api('/api/logout', 'POST')
  if (!result.ok) return notify(result.error)
  items = []
  workspace.classList.remove('editing')
  $('#identity').textContent = ''
  $('#search').value = ''
  display(null)
  showGate(false)
}

async function start() {
  const result = await api('/api/session')
  if (!result.ok) {
    $('#loading').textContent = result.error + ' Đang thử lại…'
    setTimeout(start, 4000)
    return
  }
  limits = result.data
  if (limits.username) enter(limits.username)
  else showGate(limits.setup)
}

function badge(node, item) {
  const type = !item || item.text ? 'text' : /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(item.name) ? 'image' : 'file'
  node.className = 'badge ' + type
  node.querySelector('use').setAttribute('href', '#i-' + type)
}

function render() {
  const query = $('#search').value.trim().normalize().toLowerCase()
  const matches = items.filter(item => item.name.toLowerCase().includes(query))
  $('#count').textContent = items.length
  const list = $('#list')
  const rows = document.createDocumentFragment()
  for (const item of matches) {
    const row = $('#row').content.firstElementChild.cloneNode(true)
    row.classList.toggle('selected', current?.id === item.id)
    badge(row.querySelector('.badge'), item)
    row.querySelector('strong').textContent = item.name
    row.querySelector('small').textContent = size(item.size) + ' · ' + dateFormat.format(item.modified)
    row.querySelector('.open').title = item.name
    row.querySelector('.open').onclick = () => select(item)
    const copy = row.querySelector('.quick')
    copy.hidden = !item.text
    copy.setAttribute('aria-label', 'Sao chép ' + item.name)
    copy.onclick = () => copyItem(item)
    row.querySelector('a').href = download(item)
    row.querySelector('a').setAttribute('aria-label', 'Tải xuống ' + item.name)
    rows.append(row)
  }
  if (!matches.length) {
    const empty = document.createElement('p')
    empty.textContent = query ? 'Không có file phù hợp.' : 'Chưa có file. Tạo ghi chú hoặc tải file lên để bắt đầu.'
    rows.append(empty)
  }
  list.replaceChildren(rows)
}

function conflict(deleted) {
  $('#reason').textContent = deleted ? 'File đã bị xóa trên máy khác.' : 'Có bản mới hơn trên máy khác.'
  $('#reload').textContent = deleted ? 'Đóng file' : 'Mở bản mới'
  $('#duplicate').hidden = !current.text
  $('#conflict').hidden = false
}

async function refresh() {
  if (workspace.hidden) return
  const turn = ++revision
  const result = await api(endpoint, 'GET', undefined, etag ? { 'If-None-Match': etag } : {})
  if (turn !== revision || workspace.hidden) return
  status.classList.toggle('offline', !result.ok)
  status.textContent = result.ok ? 'Đã kết nối' : 'Đang kết nối lại'
  if (!result.ok || result.unchanged) return
  etag = result.etag
  items = result.data
  if (current && !saving) {
    const latest = items.find(item => item.id === current.id)
    if (latest?.version !== current.version) conflict(!latest)
  }
  render()
}

function dirty() {
  return editor.value !== original || (!current && title.value !== '')
}

function update() {
  const binary = current && !current.text
  const bytes = new Blob([value()]).size
  const hint = phone.matches ? 'Ghi chú mới' : 'Ctrl + S để lưu'
  $('#state').textContent = saving ? 'Đang lưu…' : dirty() ? 'Chưa lưu' : current ? 'Đã lưu' : hint
  $('#info').textContent = binary ? size(current.size) : size(bytes) + ' / ' + size(limits.textLimit)
  $('#save').disabled = saving || !dirty()
  $('#copy').disabled = !editor.value
  editor.readOnly = saving || loading
  title.readOnly = Boolean(current) || saving || loading
  $('#delete').disabled = saving || loading
}

function display(item, content = '') {
  current = item
  const binary = item && !item.text
  title.value = item?.name ?? ''
  title.title = title.value
  lineBreak = content.includes('\r\n') && !content.replaceAll('\r\n', '').includes('\n') ? '\r\n' : '\n'
  bom = content.startsWith('\ufeff') ? '\ufeff' : ''
  editor.value = content.slice(bom.length)
  original = editor.value
  editor.hidden = Boolean(binary)
  badge($('#badge'), item)
  $('#delete').hidden = !item
  $('#download').hidden = !item || binary
  $('#download').href = item ? download(item) : ''
  $('#copy').hidden = $('#save').hidden = Boolean(binary)
  $('#binary').hidden = !binary
  $('#binary strong').textContent = binary ? item.name : ''
  $('#binary span').textContent = binary ? 'Có thể sửa trực tiếp văn bản UTF-8 đến ' + size(limits.textLimit) + '. Tải file này về để mở trên máy.' : ''
  $('#binary a').href = binary ? download(item) : ''
  $('#conflict').hidden = true
  update()
  render()
}

function value() {
  return bom + (lineBreak === '\n' ? editor.value : editor.value.replaceAll('\n', lineBreak))
}

async function canLeave() {
  if (saving || loading || uploading) {
    notify('Vui lòng chờ thao tác hiện tại hoàn tất.')
    return false
  }
  return !dirty() || confirmAction('Bỏ thay đổi?', 'Phần vừa sửa chưa được lưu trên máy chủ.', 'Bỏ thay đổi')
}

async function select(item) {
  if (!await canLeave()) return
  let data
  if (item?.text) {
    loading = true
    update()
    $('#state').textContent = 'Đang mở…'
    const result = await api(path(item) + '?version=' + item.version)
    loading = false
    update()
    if (!result.ok) {
      refresh()
      return notify(result.error)
    }
    data = result.data.content
  }
  display(item, data)
  workspace.classList.add('editing')
  if (!item || !phone.matches) editor.focus()
}

function noteName(copy) {
  let name = title.value.trim()
  if (copy) return [...name.replace(/\.txt$/i, '')].slice(0, 55).join('') + ' (bản riêng).txt'
  if (!name) name = 'Ghi chú ' + new Date().toLocaleString('sv-SE').replaceAll(':', '-')
  return name.includes('.') ? name : name + '.txt'
}

async function save(copy = false) {
  if (saving || loading || editor.hidden || (!copy && !dirty())) return
  const data = value()
  if (!data && !current) return notify('Hãy nhập nội dung ghi chú.')
  if (new Blob([data]).size > limits.textLimit) return notify('Ghi chú vượt ' + size(limits.textLimit) + '. Hãy tải lên dưới dạng file.')
  saving = true
  update()
  const result = current && !copy
    ? await api(path(current), 'PUT', data, { 'If-Match': current.version })
    : await api(endpoint + '?note&name=' + encodeURIComponent(noteName(copy)), 'POST', data)
  saving = false
  update()
  if (!result.ok) {
    if ([404, 409].includes(result.status)) conflict(result.status === 404)
    return notify(result.error)
  }
  $('#search').value = ''
  display(result.data, data)
  $('#list').scrollTop = 0
  refresh()
  notify(copy ? 'Đã lưu bản riêng' : 'Đã lưu ' + current.name)
}

async function remove() {
  if (!current || saving || loading) return
  const item = current
  if (!await confirmAction('Xóa file?', '“' + item.name + '” và mọi thay đổi chưa lưu sẽ bị xóa vĩnh viễn.', 'Xóa file')) return
  saving = true
  update()
  const result = await api(path(item), 'DELETE', undefined, { 'If-Match': item.version })
  saving = false
  update()
  if (!result.ok) {
    refresh()
    return notify(result.error)
  }
  display(null)
  workspace.classList.remove('editing')
  refresh()
  notify('Đã xóa file')
}

async function copyItem(item) {
  let content = editor.value
  if (item) {
    const result = await api(path(item) + '?version=' + item.version)
    if (!result.ok) return notify(result.error)
    content = result.data.content
  }
  try {
    await navigator.clipboard.writeText(content)
    notify('Đã sao chép nội dung')
  } catch {
    if (!item) {
      editor.focus()
      editor.select()
    }
    notify(item ? 'Mở file để sao chép thủ công.' : 'Nội dung đã được chọn. Hãy dùng lệnh sao chép trên máy.')
  }
}

async function upload(files) {
  if (!files.length) return
  if (uploading) return notify('Đang tải lên. Hãy thử lại sau khi hoàn tất.')
  uploading = true
  const progress = $('#progress')
  progress.hidden = false
  const failures = []
  for (const [i, file] of files.entries()) {
    progress.textContent = 'Đang tải ' + (i + 1) + '/' + files.length + ' · ' + file.name
    const result = file.size > limits.maxMiB * 1024 ** 2
      ? { ok: false, error: 'Vượt ' + limits.maxMiB + ' MiB.' }
      : await api(endpoint + '?name=' + encodeURIComponent(file.name), 'POST', file)
    if (workspace.hidden) break
    if (!result.ok) failures.push(file.name + ' · ' + result.error)
    else {
      $('#search').value = ''
      $('#list').scrollTop = 0
      refresh()
    }
  }
  uploading = false
  progress.hidden = true
  if (workspace.hidden) return
  const summary = 'Đã tải lên ' + (files.length - failures.length) + '/' + files.length + ' file'
  notify(failures.length ? summary + '. ' + failures[0] : summary)
}

$('#picker').onchange = event => {
  upload([...event.target.files])
  event.target.value = ''
}
$('#drop').onclick = $('#upload').onclick = () => $('#picker').click()
document.ondragover = event => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  $('#overlay').hidden = workspace.hidden
}
document.ondragleave = event => {
  if (!event.relatedTarget) $('#overlay').hidden = true
}
document.ondrop = event => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  $('#overlay').hidden = true
  if (!workspace.hidden) upload([...event.dataTransfer.files])
}

$('#new').onclick = () => select(null)
$('#search').oninput = render
$('#delete').onclick = remove
$('#back').onclick = async () => {
  if (!await canLeave()) return
  display(null)
  workspace.classList.remove('editing')
}
$('#reload').onclick = () => select(items.find(item => item.id === current.id) ?? null)
$('#duplicate').onclick = () => save(true)
$('#save').onclick = () => save()
$('#copy').onclick = () => copyItem()
title.oninput = editor.oninput = update
document.onkeydown = event => {
  if (workspace.hidden || $('#dialog').open) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    save()
  }
}
document.onvisibilitychange = () => { if (!document.hidden) refresh() }
window.addEventListener('beforeunload', event => {
  if (dirty() || uploading || saving) {
    event.preventDefault()
    event.returnValue = true
  }
})
start()
