/** Directory listing over the composed Host filesystem. */
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { errorResponse, failureResponse, jsonResponse } from './responses.js'
import { parentOf } from './paths.js'

/** Upper bound on returned rows; extra rows are reported through `truncated`. */
export const MAX_ENTRIES = 4000

const TYPE_RANK = { directory: 0, file: 1, other: 2 }

/**
 * List one absolute directory of the host machine.
 * @param fs - Host filesystem service.
 * @param request - Incoming GET request with `path` query.
 * @returns A JSON directory listing, or a JSON failure.
 */
export async function listDirectory(fs, request) {
  const url = new URL(request.url)
  const requested = url.searchParams.get('path')
  const defaulted = requested === null || requested === ''
  const raw = defaulted ? homedir() : requested
  if (raw.includes('\0') || !isAbsolute(raw)) {
    return errorResponse(400, 'invalid-path')
  }
  const signal = request.signal
  try {
    const target = await fs.resolve(raw, { signal })
    const info = await fs.stat(target, signal)
    if (info === undefined) return errorResponse(404, 'not-found')
    if (info.type !== 'directory') return errorResponse(400, 'not-directory')
    const listed = await fs.listDir(target, signal)
    const path = isAbsolute(target.displayPath) ? resolve(target.displayPath) : resolve(raw)
    // Sockets, FIFOs and devices are not previewable files and would only be
    // dead rows in a file browser, so the listing carries regular files and
    // directories.
    const entries = listed
      .filter(child => child.type === 'directory' || child.type === 'file')
      .map(child => ({
        name: child.name,
        path: join(path, child.name),
        type: child.type,
        hidden: child.name.startsWith('.'),
        ...(child.size === undefined ? {} : { size: child.size }),
      }))
    entries.sort((left, right) => TYPE_RANK[left.type] - TYPE_RANK[right.type]
      || left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' }))
    const total = entries.length
    const truncated = total > MAX_ENTRIES
    return jsonResponse({
      path,
      parent: parentOf(path),
      home: homedir(),
      total,
      entries: truncated ? entries.slice(0, MAX_ENTRIES) : entries,
      truncated,
    })
  } catch (error) {
    return failureResponse(error)
  }
}
