import { useTranslation } from 'react-i18next'

import type { SearchState } from '@/components/base'

type SearchFlag = 'matchCase' | 'matchWholeWord' | 'useRegularExpression'

const OPTIONS: readonly {
  flag: SearchFlag
  label: string
  titleKey:
    | 'shared.placeholders.matchCase'
    | 'shared.placeholders.matchWholeWord'
    | 'shared.placeholders.useRegex'
}[] = [
  {
    flag: 'matchCase',
    label: 'Aa',
    titleKey: 'shared.placeholders.matchCase',
  },
  {
    flag: 'matchWholeWord',
    label: 'W',
    titleKey: 'shared.placeholders.matchWholeWord',
  },
  {
    flag: 'useRegularExpression',
    label: '.*',
    titleKey: 'shared.placeholders.useRegex',
  },
]

export function SkinSearchOptions({
  searchState,
  onChange,
  invalidRegex = false,
  className,
}: {
  searchState: SearchState
  onChange: (next: SearchState) => void
  invalidRegex?: boolean
  className?: string
}) {
  const { t } = useTranslation()

  return (
    <div
      className={`skin-search-options${className ? ` ${className}` : ''}`}
      role="group"
    >
      {OPTIONS.map((option) => (
        <button
          key={option.flag}
          type="button"
          className="skin-search-opt"
          aria-pressed={searchState[option.flag]}
          title={t(option.titleKey)}
          aria-label={t(option.titleKey)}
          onClick={() =>
            onChange({
              ...searchState,
              [option.flag]: !searchState[option.flag],
            })
          }
        >
          {option.label}
        </button>
      ))}
      {invalidRegex ? (
        <span className="skin-search-invalid" role="alert">
          {t('shared.validation.invalidRegex')}
        </span>
      ) : null}
    </div>
  )
}
