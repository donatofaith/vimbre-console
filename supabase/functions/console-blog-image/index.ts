const limit = 5 * 1024 * 1024
const bucket = 'blog-images'
const origins = new Set(['https://admin.vimbre.com', 'https://vimbre-console.vercel.app'])
const formats = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']])
const matches = (bytes: Uint8Array, offset: number, pattern: number[]) =>
  pattern.every((value, i) => bytes[offset + i] === value)
const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end))

function isImage(bytes: Uint8Array, extension: string) {
  if (extension === 'jpg') return bytes.length > 4 &&
    matches(bytes, 0, [255, 216, 255]) && matches(bytes, bytes.length - 2, [255, 217])
  if (extension === 'png') return bytes.length >= 45 &&
    matches(bytes, 0, [137, 80, 78, 71, 13, 10, 26, 10]) &&
    ascii(bytes, 12, 16) === 'IHDR' && ascii(bytes, bytes.length - 8, bytes.length - 4) === 'IEND'
  return bytes.length >= 20 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(ascii(bytes, 12, 16)) &&
    new DataView(bytes.buffer).getUint32(4, true) + 8 === bytes.length
}

Deno.serve(async req => {
  const origin = req.headers.get('origin') ?? ''
  const headers = {
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    ...(origins.has(origin) ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    } : {}),
  }
  const error = (status: number, code: string) => Response.json({ code }, { status, headers })
  if (origin && !origins.has(origin)) return error(403, 'access_denied')
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return error(405, 'method_not_allowed')

  const auth = req.headers.get('authorization')
  if (!auth?.startsWith('Bearer ')) return error(401, 'sign_in_required')
  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anon || !service) return error(503, 'unavailable')
  const type = req.headers.get('content-type') ?? ''
  const extension = formats.get(type)
  if (!extension) return error(415, 'unsupported_file')
  if (Number(req.headers.get('content-length')) > limit) return error(413, 'file_too_large')

  try {
    // The user's JWT is checked by the same RPC that guards the article editor.
    const gate = await fetch(url + '/rest/v1/rpc/console_website', {
      method: 'POST',
      headers: { apikey: anon, authorization: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_action: 'list' }),
      signal: AbortSignal.timeout(8000),
    })
    if (!gate.ok) {
      if (gate.status === 401) return error(401, 'sign_in_required')
      if (gate.status === 403) return error(403, 'access_denied')
      return error(503, 'unavailable')
    }
    const access = await gate.json()
    if (!access?.ok) return error(access?.code === 'rate_limited' ? 429 : 403, access?.code ?? 'access_denied')

    const reader = req.body?.getReader()
    if (!reader) return error(415, 'unsupported_file')
    const chunks: Uint8Array[] = []
    let length = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        length += value.byteLength
        if (length > limit) {
          await reader.cancel()
          return error(413, 'file_too_large')
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
    const bytes = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    if (!isImage(bytes, extension)) return error(415, 'unsupported_file')

    const path = crypto.randomUUID() + '.' + extension
    const uploaded = await fetch(url + '/storage/v1/object/' + bucket + '/' + path, {
      method: 'POST',
      headers: { apikey: service, authorization: 'Bearer ' + service, 'Content-Type': type, 'x-upsert': 'false' },
      body: bytes,
      signal: AbortSignal.timeout(25000),
    })
    if (!uploaded.ok) return error(503, 'unavailable')
    return Response.json({ url: url + '/storage/v1/object/public/' + bucket + '/' + path }, { headers })
  } catch {
    return error(503, 'unavailable')
  }
})
