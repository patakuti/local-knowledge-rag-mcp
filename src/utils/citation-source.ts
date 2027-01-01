import { resolve } from 'path'
import type { SearchResult, SessionSearchResult } from '../types/rag.types.js'

export type CitationSource = {
  /** Absolute path of a file that appeared in a stored search result */
  absolutePath: string
  /** The cited chunk, when result_id identifies it */
  chunk?: SearchResult
}

function findChunk(resultId: unknown, sessions: SessionSearchResult[]): SearchResult | undefined {
  if (typeof resultId !== 'string') return undefined
  // Format: "<session id>_<index>"
  const match = /^(.+)_(\d+)$/.exec(resultId)
  if (!match) return undefined
  return sessions.find(session => session.id === match[1])?.results[Number(match[2])]
}

function requestedPath(item: { file_uri?: unknown; file_path?: unknown }): string | undefined {
  if (typeof item.file_uri === 'string' && item.file_uri.startsWith('file://')) {
    try {
      return resolve(decodeURIComponent(item.file_uri.slice('file://'.length).split('#')[0]))
    } catch {
      return undefined // Malformed percent-encoding
    }
  }
  return typeof item.file_path === 'string' && item.file_path ? resolve(item.file_path) : undefined
}

/**
 * Determine which file a citation may be resolved against.
 *
 * Citation fields come from the model and are untrusted, so the returned path
 * always originates from a stored search result: the one result_id identifies,
 * or else one whose path equals the requested file.
 */
export function findCitationSource(
  item: { result_id?: unknown; file_uri?: unknown; file_path?: unknown },
  sessions: SessionSearchResult[]
): CitationSource | undefined {
  const chunk = findChunk(item.result_id, sessions)
  if (chunk) {
    return { absolutePath: resolve(chunk.path), chunk }
  }

  const requested = requestedPath(item)
  if (requested === undefined) return undefined

  const known = sessions.some(session =>
    session.results.some(result => resolve(result.path) === requested)
  )
  return known ? { absolutePath: requested } : undefined
}
