/** Route registration for the Host half. */
import { listDirectory } from './directory.js'
import { serveMedia } from './media.js'
import { failureResponse } from './responses.js'

/** Directory listing route. */
export const LIST_ROUTE = '/api/web-file-browser/list'

/** Byte-range media route for audio and video files. */
export const MEDIA_ROUTE = '/api/web-file-browser/media'

/**
 * Register both routes on the authenticated shared channel.
 * @param ctx - Host plugin context providing `connection` and `fs`.
 */
export function registerRoutes(ctx) {
  const { connection, fs } = ctx
  connection.fetch.register({
    path: LIST_ROUTE,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: request => guarded(() => listDirectory(fs, request)),
  })
  connection.fetch.register({
    path: MEDIA_ROUTE,
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: request => guarded(() => serveMedia(fs, request)),
  })
}

/**
 * Turn an unexpected filesystem failure into a JSON error instead of an
 * unhandled rejection on the transport.
 * @param operation - Route handler.
 * @returns The handler's response, or a mapped failure response.
 */
async function guarded(operation) {
  try {
    return await operation()
  } catch (error) {
    return failureResponse(error)
  }
}
