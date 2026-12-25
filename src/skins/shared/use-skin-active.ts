import { createContext, use } from 'react'

import { useVisibility } from '@/hooks/use-visibility'

export const SkinPageActiveContext = createContext(true)

export const useSkinPageVisible = () => {
  const windowVisible = useVisibility()
  const pageActive = use(SkinPageActiveContext)
  return windowVisible && pageActive
}
