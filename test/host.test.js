import test from 'node:test'
import assert from 'node:assert/strict'
import { listDirectory } from '../src/host/directory.js'
import { mediaTypeOf, serveMedia } from '../src/host/media.js'
import { parentOf } from '../src/host/paths.js'
import { parseRange } from '../src/host/range.js'

function listRequest(path) {
  const query = path === undefined ? '' : `?path=${encodeURIComponent(path)}`
  return new Request(`http://localhost/api/web-file-browser/list${query}`)
}

function mediaRequest(path, range) {
  const headers = range === undefined ? {} : { Range: range }
  return new Request(`http://localhost/api/web-file-browser/media?path=${encodeURIComponent(path)}`, { headers })
}

function fakeFs({ type = 'directory', entries = [], bytes = new Uint8Array(0), stat } = {}) {
  return {
    async resolve() {
      return { targetKey: 'target', displayPath: '/data/folder' }
    },
    async stat() {
      return stat === undefined ? { version: 'v1', type, size: bytes.byteLength } : stat
    },
    async listDir() {
      return entries
    },
    async readByteRange(_target, { offset, length }) {
      return bytes.slice(offset, offset + length)
    },
  }
}

test('parseRange serves the whole file without a Range header', () => {
  assert.deepEqual(parseRange(null, 100), { kind: 'none' })
  assert.deepEqual(parseRange('', 100), { kind: 'none' })
})

test('parseRange resolves common byte ranges', () => {
  assert.deepEqual(parseRange('bytes=0-99', 100), { kind: 'range', start: 0, end: 99 })
  assert.deepEqual(parseRange('bytes=10-', 100), { kind: 'range', start: 10, end: 99 })
  assert.deepEqual(parseRange('bytes=-10', 100), { kind: 'range', start: 90, end: 99 })
  assert.deepEqual(parseRange('bytes=50-500', 100), { kind: 'range', start: 50, end: 99 })
  assert.deepEqual(parseRange('bytes=-500', 20), { kind: 'range', start: 0, end: 19 })
})

test('parseRange rejects unsatisfiable and ignores malformed headers', () => {
  assert.deepEqual(parseRange('bytes=100-', 100), { kind: 'unsatisfiable' })
  assert.deepEqual(parseRange('bytes=0-', 0), { kind: 'unsatisfiable' })
  assert.deepEqual(parseRange('items=0-10', 100), { kind: 'ignore' })
  assert.deepEqual(parseRange('bytes=0-10,20-30', 100), { kind: 'ignore' })
  assert.deepEqual(parseRange('bytes=9-3', 100), { kind: 'ignore' })
})

test('parentOf returns null at the filesystem root', () => {
  assert.equal(parentOf('/a/b'), '/a')
  assert.equal(parentOf('/'), null)
})

test('mediaTypeOf maps audio and video suffixes case-insensitively', () => {
  assert.equal(mediaTypeOf('/x/song.MP3'), 'audio/mpeg')
  assert.equal(mediaTypeOf('/x/clip.webm'), 'video/webm')
  assert.equal(mediaTypeOf('/x/archive.zip'), undefined)
  assert.equal(mediaTypeOf('/x/no-extension'), undefined)
})

test('listDirectory returns sorted rows, hidden flags and parent', async () => {
  const fs = fakeFs({
    entries: [
      { name: 'z.txt', type: 'file', target: {}, size: 10 },
      { name: 'a-dir', type: 'directory', target: {}, size: 40 },
      { name: '.hidden', type: 'file', target: {}, size: 5 },
    ],
  })
  const response = await listDirectory(fs, listRequest('/data/folder'))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.path, '/data/folder')
  assert.equal(body.parent, '/data')
  assert.deepEqual(body.entries.map(entry => entry.name), ['a-dir', '.hidden', 'z.txt'])
  assert.equal(body.entries[1].hidden, true)
  assert.equal(body.entries[1].path, '/data/folder/.hidden')
  assert.equal(body.entries[0].path, '/data/folder/a-dir')
  assert.equal(body.truncated, false)
  assert.equal(body.total, 3)
})

test('listDirectory refuses invalid, missing and non-directory paths', async () => {
  const invalid = await listDirectory(fakeFs(), listRequest('relative/path'))
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).error, 'invalid-path')

  const missingFs = { ...fakeFs(), async stat() { return undefined } }
  const missing = await listDirectory(missingFs, listRequest('/data/folder'))
  assert.equal(missing.status, 404)
  assert.equal((await missing.json()).error, 'not-found')

  const file = await listDirectory(fakeFs({ type: 'file' }), listRequest('/data/folder'))
  assert.equal(file.status, 400)
  assert.equal((await file.json()).error, 'not-directory')
})

test('listDirectory filters special files and reports truncation total', async () => {
  const entries = []
  for (let index = 0; index < 4001; index += 1) {
    entries.push({ name: `f-${String(index).padStart(4, '0')}.txt`, type: 'file', target: {}, size: 1 })
  }
  entries.push({ name: 'a-socket', type: 'other', target: {} })
  const response = await listDirectory(fakeFs({ entries }), listRequest('/data/folder'))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.total, 4001)
  assert.equal(body.truncated, true)
  assert.equal(body.entries.length, 4000)
  assert.equal(body.entries.some(entry => entry.name === 'a-socket'), false)
})

test('serveMedia streams a byte range and sets validators', async () => {
  const bytes = Uint8Array.from({ length: 100 }, (_, index) => index)
  const fs = fakeFs({ type: 'file', bytes })
  const response = await serveMedia(fs, mediaRequest('/data/song.wav', 'bytes=10-19'))
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('content-type'), 'audio/wav')
  assert.equal(response.headers.get('accept-ranges'), 'bytes')
  assert.equal(response.headers.get('content-range'), 'bytes 10-19/100')
  assert.equal(response.headers.get('content-length'), '10')
  const received = new Uint8Array(await response.arrayBuffer())
  assert.deepEqual([...received], [10, 11, 12, 13, 14, 15, 16, 17, 18, 19])
})

test('serveMedia returns 416 for an unsatisfiable range', async () => {
  const fs = fakeFs({ type: 'file', bytes: new Uint8Array(10) })
  const response = await serveMedia(fs, mediaRequest('/data/song.mp3', 'bytes=50-'))
  assert.equal(response.status, 416)
  assert.equal(response.headers.get('content-range'), 'bytes */10')
})

test('serveMedia refuses unsupported media and non-regular targets', async () => {
  const unsupported = await serveMedia(fakeFs(), mediaRequest('/data/notes.txt'))
  assert.equal(unsupported.status, 415)
  assert.equal((await unsupported.json()).error, 'unsupported-media-type')

  const directory = await serveMedia(fakeFs({ type: 'directory' }), mediaRequest('/data/song.mp3'))
  assert.equal(directory.status, 400)
  assert.equal((await directory.json()).error, 'not-regular-file')

  const invalid = await serveMedia(fakeFs(), mediaRequest('relative/song.mp3'))
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).error, 'invalid-path')
})
