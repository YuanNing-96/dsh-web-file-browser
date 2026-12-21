/** JSON responses and filesystem error mapping shared by the Host routes. */

/**
 * Build a JSON response that must never be cached.
 * @param body - JSON-serializable body.
 * @param status - HTTP status.
 * @returns The response.
 */
export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

/**
 * Build a structured failure the Client can localize.
 * @param status - HTTP status.
 * @param code - Stable machine-readable reason.
 * @param detail - Optional extra field for the Client.
 * @returns The response.
 */
export function errorResponse(status, code, detail) {
  return jsonResponse({ error: code, ...(detail === undefined ? {} : { detail }) }, status)
}

/**
 * Map a thrown filesystem or request error to a stable failure response.
 * @param error - The thrown value.
 * @returns A JSON failure response.
 */
export function failureResponse(error) {
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : ''
  switch (code) {
    case 'FS_NOT_FOUND': case 'ENOENT': case 'ENOTDIR':
      return errorResponse(404, 'not-found')
    case 'FS_PERMISSION_DENIED': case 'EACCES': case 'EPERM':
      return errorResponse(403, 'permission-denied')
    case 'FS_NOT_REGULAR_FILE':
      return errorResponse(400, 'not-regular-file')
    case 'FS_NOT_DIRECTORY':
      return errorResponse(400, 'not-directory')
    case 'FS_ABORTED':
      return errorResponse(499, 'aborted')
    default:
      return errorResponse(500, 'internal')
  }
}
