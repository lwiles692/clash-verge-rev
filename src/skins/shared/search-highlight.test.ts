import { describe, expect, it } from 'vitest'

import { highlightSearchMatches } from './search-highlight'

const state = (text: string, patch: Record<string, boolean> = {}) => ({
  text,
  matchCase: false,
  matchWholeWord: false,
  useRegularExpression: false,
  ...patch,
})

describe('highlightSearchMatches', () => {
  it('returns the whole text as a single non-match segment without a query', () => {
    expect(highlightSearchMatches('hello world', state(''))).toEqual([
      { text: 'hello world', match: false },
    ])
  })

  it('marks every case-insensitive occurrence', () => {
    expect(highlightSearchMatches('Error error ERROR', state('error'))).toEqual(
      [
        { text: 'Error', match: true },
        { text: ' ', match: false },
        { text: 'error', match: true },
        { text: ' ', match: false },
        { text: 'ERROR', match: true },
      ],
    )
  })

  it('respects matchCase', () => {
    expect(
      highlightSearchMatches(
        'Error error',
        state('error', { matchCase: true }),
      ),
    ).toEqual([
      { text: 'Error ', match: false },
      { text: 'error', match: true },
    ])
  })

  it('matches whole words only when requested', () => {
    expect(
      highlightSearchMatches(
        'error errors error',
        state('error', { matchWholeWord: true }),
      ),
    ).toEqual([
      { text: 'error', match: true },
      { text: ' errors ', match: false },
      { text: 'error', match: true },
    ])
  })

  it('matches regular expressions', () => {
    expect(
      highlightSearchMatches(
        'node-1 node-22',
        state('node-\\d+', { useRegularExpression: true }),
      ),
    ).toEqual([
      { text: 'node-1', match: true },
      { text: ' ', match: false },
      { text: 'node-22', match: true },
    ])
  })

  it('falls back to a literal match for an invalid regular expression', () => {
    expect(
      highlightSearchMatches(
        'a[b] c',
        state('a[b', { useRegularExpression: true }),
      ),
    ).toEqual([
      { text: 'a[b', match: true },
      { text: '] c', match: false },
    ])
  })

  it('returns a single non-match segment when nothing matches', () => {
    expect(highlightSearchMatches('hello', state('nope'))).toEqual([
      { text: 'hello', match: false },
    ])
  })
})
