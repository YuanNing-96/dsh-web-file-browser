/** Path presentation helpers for the directory listing. */
import { dirname } from 'node:path'

/**
 * Report the parent directory, or null at a filesystem root.
 * @param path - Absolute directory path.
 * @returns The parent path, or null.
 */
export function parentOf(path) {
  const parent = dirname(path)
  return parent === path ? null : parent
}
