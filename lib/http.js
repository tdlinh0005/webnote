export function problem(status, message) {
  return Object.assign(new Error(message), { status })
}

export function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

export async function credentials(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 4096) throw problem(413, 'Thông tin đăng nhập quá dài.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw problem(400, 'Thông tin đăng nhập không hợp lệ.')
  }
}
