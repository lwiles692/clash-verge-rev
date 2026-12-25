import { CloseRounded } from '@mui/icons-material'
import {
  GlobalStyles,
  Box,
  Button,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  TextField,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { SettingsSearchContext } from './settings-search-context'
import { useSettingsSearch } from './use-settings-search'

export function SettingsSearch({
  children,
}: {
  children: (
    header: ReactNode,
    results: ReactNode,
    hidden: boolean,
  ) => ReactNode
}) {
  const { t } = useTranslation()
  const {
    registry,
    rootRef,
    inputRef,
    query,
    changeQuery,
    selected,
    showPage,
    searching,
    restoreResults,
    results,
    onInputKeyDown,
    onRootKeyDown,
    resultProps,
  } = useSettingsSearch('.base-container > section')
  const header = (
    <Box
      sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}
    >
      <TextField
        inputRef={inputRef}
        size="small"
        label={t('settings.search.placeholder')}
        value={query}
        onChange={(e) => changeQuery(e.target.value)}
        onKeyDown={onInputKeyDown}
      />
      {searching && (
        <IconButton
          aria-label={t('settings.search.clear')}
          onClick={() => changeQuery('')}
        >
          <CloseRounded />
        </IconButton>
      )}
      {showPage && (
        <Button onClick={restoreResults}>{t('settings.search.back')}</Button>
      )}
    </Box>
  )
  const resultView =
    searching && !showPage ? (
      <List aria-label={t('settings.search.results')}>
        {results.length ? (
          results.map((entry, index) => (
            <ListItemButton
              key={entry.id}
              selected={selected === index}
              {...resultProps(entry, index)}
            >
              <ListItemText
                primary={t(entry.name)}
                secondary={`${t(entry.section)} / ${t(entry.path)}`}
              />
            </ListItemButton>
          ))
        ) : (
          <Typography sx={{ p: 2 }}>{t('settings.search.empty')}</Typography>
        )}
      </List>
    ) : null
  return (
    <SettingsSearchContext value={registry}>
      <GlobalStyles
        styles={{
          '[data-search-highlight]': {
            outline: '2px solid #6b70e8',
            outlineOffset: -2,
          },
        }}
      />
      <Box
        ref={rootRef}
        onKeyDown={onRootKeyDown}
        sx={{
          height: '100%',
          '& .base-page > header': {
            flex: '0 0 auto',
            minHeight: 58,
            flexWrap: 'wrap',
            gap: 1,
            py: 1,
          },
        }}
      >
        {children(header, resultView, searching && !showPage)}
      </Box>
    </SettingsSearchContext>
  )
}
