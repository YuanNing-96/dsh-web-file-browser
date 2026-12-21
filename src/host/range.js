/** Single-range HTTP byte range parsing. */

/**
 * Parse one `Range: bytes=...` header against a known file size.
 * Malformed or multi-range headers are ignored, as HTTP permits; a syntactically
 * valid range outside the file is reported as unsatisfiable.
 * @param header - Raw Range header value, or null.
 * @param size - Complete file size in bytes.
 * @returns `none` (serve the whole file), `range`, `unsatisfiable`, or `ignore`.
 */
export function parseRange(header, size) {
  if (header === null || header === '') return { kind: 'none' }
  const match = /^\s*bytes=(\d*)-(\d*)\s*$/iu.exec(header)
  if (match === null) return { kind: 'ignore' }
  const [, first, last] = match
  if (first === '' && last === '') return { kind: 'ignore' }
  if (size <= 0) return { kind: 'unsatisfiable' }
  if (first === '') {
    const suffix = Number(last)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { kind: 'ignore' }
    const start = Math.max(0, size - suffix)
    return { kind: 'range', start, end: size - 1 }
  }
  const start = Number(first)
  if (!Number.isSafeInteger(start)) return { kind: 'ignore' }
  if (start >= size) return { kind: 'unsatisfiable' }
  if (last === '') return { kind: 'range', start, end: size - 1 }
  const end = Number(last)
  if (!Number.isSafeInteger(end) || end < start) return { kind: 'ignore' }
  return { kind: 'range', start, end: Math.min(end, size - 1) }
}
