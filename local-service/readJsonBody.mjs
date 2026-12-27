import { TextDecoder } from 'node:util'

// Bound raw bytes before decoding; decode once so characters split across
// network chunks retain their original value. Invalid UTF-8 is rejected.
export async function readJsonBody(req, maximum = 4096) {
  const chunks = []
  let length = 0
  for await (const part of req) {
    const bytes = Buffer.isBuffer(part) ? part : Buffer.from(part)
    length += bytes.length
    if (length > maximum) throw Object.assign(new Error('TOO_LARGE'), {status:413})
    chunks.push(bytes)
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(Buffer.concat(chunks, length)))
  } catch {
    throw Object.assign(new Error('INVALID_JSON'), {status:400})
  }
}
