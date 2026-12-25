import { useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'

import type { ModalProps } from './native-modal'
import { HOME_CARD_ITEMS, type HomeCardsSettings } from './use-home-cards'

export function SkinHomeCardsModal({
  Modal,
  open,
  onClose,
  homeCards,
  onSave,
}: {
  Modal: ComponentType<ModalProps>
  open: boolean
  onClose: () => void
  homeCards: HomeCardsSettings
  onSave: (next: HomeCardsSettings) => Promise<void> | void
}) {
  if (!open) return null
  return (
    <HomeCardsDialog
      Modal={Modal}
      homeCards={homeCards}
      onSave={onSave}
      onClose={onClose}
    />
  )
}

function HomeCardsDialog({
  Modal,
  onClose,
  homeCards,
  onSave,
}: {
  Modal: ComponentType<ModalProps>
  onClose: () => void
  homeCards: HomeCardsSettings
  onSave: (next: HomeCardsSettings) => Promise<void> | void
}) {
  const { t } = useTranslation()
  const [cards, setCards] = useState(homeCards)
  const [saving, setSaving] = useState(false)

  const toggle = (key: string) => {
    setCards((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const save = async () => {
    if (saving) return
    setSaving(true)
    try {
      await onSave(cards)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      size={420}
      title={t('home.page.settings.title')}
      onClose={() => {
        if (!saving) onClose()
      }}
      footer={
        <>
          <button
            type="button"
            className="skin-button"
            disabled={saving}
            onClick={onClose}
          >
            {t('shared.actions.cancel')}
          </button>
          <button
            type="button"
            className="skin-button primary"
            disabled={saving}
            onClick={save}
          >
            {t('shared.actions.save')}
          </button>
        </>
      }
    >
      <div className="skin-stack" inert={saving}>
        {HOME_CARD_ITEMS.map((item) => (
          <label className="skin-check" key={item.key}>
            <input
              type="checkbox"
              checked={cards[item.key] ?? false}
              onChange={() => toggle(item.key)}
            />
            {t(item.labelKey)}
          </label>
        ))}
      </div>
    </Modal>
  )
}
