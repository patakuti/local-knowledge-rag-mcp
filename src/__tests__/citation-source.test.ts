import { resolve } from 'path'
import { findCitationSource } from '../utils/citation-source'
import type { SessionSearchResult } from '../types/rag.types'

const result = (path: string) => ({
  path, content: '', similarity: 1, metadata: { startLine: 3, endLine: 5 },
})
const sessions = [
  { id: 'search_abc', query: 'q', timestamp: new Date(), results: [result('docs/a b.md'), result('docs/c.md')] },
] as SessionSearchResult[]

describe('findCitationSource', () => {
  it('uses the path stored for result_id, ignoring the supplied path', () => {
    const source = findCitationSource({ result_id: 'search_abc_1', file_uri: 'file:///etc/hostname' }, sessions)
    expect(source?.absolutePath).toBe(resolve('docs/c.md'))
    expect(source?.chunk?.metadata.startLine).toBe(3)
  })

  it('accepts supplied paths that match a stored result (multi-session or no result_id)', () => {
    const expected = { absolutePath: resolve('docs/a b.md') }
    const uri = `file://${encodeURI(resolve('docs/a b.md'))}#L1-L2`
    expect(findCitationSource({ result_id: 'multi_0', file_uri: uri }, sessions)).toEqual(expected)
    expect(findCitationSource({ file_path: 'docs/a b.md' }, sessions)).toEqual(expected)
  })

  it.each([
    { file_uri: 'file:///etc/hostname' },
    { file_path: '/etc/hostname' },
    { file_path: 'docs/../../secret.md' },
    { file_uri: 'file:///%E0%A4%A' },
    { result_id: 'search_abc_99', file_uri: 'file:///etc/hostname' },
    { result_id: 'search_abc_-1' },
    {},
  ])('rejects %j', item => {
    expect(findCitationSource(item, sessions)).toBeUndefined()
  })
})
