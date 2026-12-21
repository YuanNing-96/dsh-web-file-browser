/** Byte-range streaming for audio and video files. */
import { extname, isAbsolute } from 'node:path'
import { errorResponse, failureResponse } from './responses.js'
import { parseRange } from './range.js'

/** Bytes read from the filesystem per stream pull. */
const CHUNK_BYTES = 1024 * 1024

/** Browser-playable audio and video media types by lower-case suffix. */
export const MEDIA_TYPES = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  opus: 'audio/ogg',
  weba: 'audio/webm',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogv: 'video/ogg',
}

/**
 * Resolve the media type of one path.
 * @param path - Host file path.
 * @returns The media type, or undefined for an unsupported suffix.
 */
export function mediaTypeOf(path) {
  const extension = extname(path).slice(1).toLowerCase()
  return Object.hasOwn(MEDIA_TYPES, extension) ? MEDIA_TYPES[extension] : undefined
}

/**
 * Serve one audio or video file with HTTP byte ranges.
 * @param fs - Host filesystem service.
 * @param request - GET or HEAD request with `path` query.
 * @returns A streamed media response, or a JSON failure.
 */
export async function serveMedia(fs, request) {
  const url = new URL(request.url)
  const path = url.searchParams.get('path')
  if (path === null || path === '' || path.includes('\0') || !isAbsolute(path)) {
    return errorResponse(400, 'invalid-path')
  }
  const type = mediaTypeOf(path)
  if (type === undefined) return errorResponse(415, 'unsupported-media-type')
  const signal = request.signal
  try {
    const target = await fs.resolve(path, { signal })
    const info = await fs.stat(target, signal)
    if (info === undefined) return errorResponse(404, 'not-found')
    if (info.type !== 'file') return errorResponse(400, 'not-regular-file')
    const size = info.size
    const headers = {
      'content-type': type,
      'accept-ranges': 'bytes',
      'cache-control': 'private, no-cache',
      'x-content-type-options': 'nosniff',
    }
    if (size === undefined) {
      // A backend without byte sizes cannot seek; stream the whole file.
      if (request.method === 'HEAD') return new Response(null, { status: 200, headers })
      return new Response(streamFile(fs, target, 0, undefined, signal), { status: 200, headers })
    }
    const range = parseRange(request.headers.get('range'), size)
    if (range.kind === 'unsatisfiable') {
      return new Response(null, {
        status: 416,
        headers: { ...headers, 'content-range': `bytes */${size}`, 'content-length': '0' },
      })
    }
    const partial = range.kind === 'range'
    const start = partial ? range.start : 0
    const end = partial ? range.end : size - 1
    const length = end - start + 1
    if (partial) headers['content-range'] = `bytes ${start}-${end}/${size}`
    headers['content-length'] = String(length)
    if (request.method === 'HEAD') return new Response(null, { status: partial ? 206 : 200, headers })
    if (length === 0) return new Response(new Uint8Array(0), { status: 200, headers })
    return new Response(streamFile(fs, target, start, length, signal), { status: partial ? 206 : 200, headers })
  } catch (error) {
    return failureResponse(error)
  }
}

/**
 * Pull a byte window from the filesystem lazily as a web stream.
 * @param fs - Host filesystem service.
 * @param target - Resolved file target.
 * @param offset - First byte offset.
 * @param length - Byte count, or undefined to stream until the file ends.
 * @param signal - Abort signal from the HTTP request.
 * @returns A ReadableStream of the requested bytes.
 */
function streamFile(fs, target, offset, length, signal) {
  let sent = 0
  return new ReadableStream({
    async pull(controller) {
      try {
        if (signal.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
        const remaining = length === undefined ? CHUNK_BYTES : Math.min(CHUNK_BYTES, length - sent)
        if (remaining <= 0) {
          controller.close()
          return
        }
        const bytes = await fs.readByteRange(target, { offset: offset + sent, length: remaining }, signal)
        if (bytes.byteLength === 0) {
          controller.close()
          return
        }
        sent += bytes.byteLength
        controller.enqueue(bytes)
        if (length !== undefined && sent >= length) controller.close()
      } catch (error) {
        controller.error(error)
      }
    },
  })
}
