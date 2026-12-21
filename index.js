/**
 * Host half of the DSH web file browser.
 *
 * Registers two owner-authenticated routes on the shared `/api` channel:
 *   GET /api/web-file-browser/list   list one directory of the host machine
 *   GET /api/web-file-browser/media  stream one audio/video file with byte ranges
 *
 * Both routes are read-only and served through DSH's connection fence, so only
 * the authenticated owner of this Web deployment can call them. The Client half
 * is a browser bundle (`./client`) that renders the file browser page, the
 * audio and video previewers, and the open-in-browser action.
 */
import { registerRoutes } from './src/host/routes.js'

/** Cordis service dependencies: the authenticated transport and the host filesystem. */
export const inject = ['connection', 'fs']

/**
 * Register this plugin's routes. The registrations belong to this plugin's
 * context, so disabling or unloading the bundle removes them.
 * @param ctx - Host plugin context with `connection` and `fs`.
 */
export function apply(ctx) {
  // Web-only budget: the desktop app already opens host files in local
  // applications, so installing this bundle there adds nothing.
  if (typeof process !== 'undefined' && process.versions?.electron !== undefined) return
  registerRoutes(ctx)
}
