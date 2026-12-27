import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { readJsonBody } from '../local-service/readJsonBody.mjs'

test('preserves multibyte text split across request chunks', async () => {
  const original = {name:'Ångström — 世界'}
  const bytes = Buffer.from(JSON.stringify(original))
  const stream = Readable.from([...bytes].map(byte => Buffer.from([byte])))
  assert.deepEqual(await readJsonBody(stream, bytes.length), original)
})

test('checks the raw byte budget before decoding', async () => {
  const bytes = Buffer.from(JSON.stringify({name:'世界'}))
  await assert.rejects(readJsonBody(Readable.from([bytes]), bytes.length-1),
    error => error.status === 413 && error.message === 'TOO_LARGE')
})

test('rejects malformed UTF-8 and malformed JSON', async () => {
  for (const bytes of [Buffer.from([0x22, 0xff, 0x22]), Buffer.from('{')]) {
    await assert.rejects(readJsonBody(Readable.from([bytes])),
      error => error.status === 400 && error.message === 'INVALID_JSON')
  }
})
