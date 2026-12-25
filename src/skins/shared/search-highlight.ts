import type { SearchState } from '@/components/base'
import { buildRegex } from '@/utils/search-matcher'

export interface SearchMatchSegment {
  text: string
  match: boolean
}

const ESCAPE_PATTERN = /[.*+?^${}()|[\]\\]/g

const escapeRegex = (value: string) => value.replace(ESCAPE_PATTERN, '\\$&')

const resolveHighlightPattern = (searchState: SearchState) => {
  if (searchState.useRegularExpression) {
    return buildRegex(searchState.text)
      ? searchState.text
      : escapeRegex(searchState.text)
  }
  const escaped = escapeRegex(searchState.text)
  return searchState.matchWholeWord ? `\\b${escaped}\\b` : escaped
}

export const highlightSearchMatches = (
  text: string,
  searchState: SearchState,
): SearchMatchSegment[] => {
  const plain = text ? [{ text, match: false }] : []
  if (!text || !searchState.text.trim()) return plain

  const regex = buildRegex(
    resolveHighlightPattern(searchState),
    searchState.matchCase ? 'g' : 'gi',
  )
  if (!regex) return plain

  const segments: SearchMatchSegment[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    const matchText = match[0]
    if (matchText === '') {
      regex.lastIndex += 1
      continue
    }
    const start = match.index
    if (start > lastIndex) {
      segments.push({ text: text.slice(lastIndex, start), match: false })
    }
    segments.push({ text: matchText, match: true })
    lastIndex = start + matchText.length
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), match: false })
  }
  return segments.length > 0 ? segments : plain
}
