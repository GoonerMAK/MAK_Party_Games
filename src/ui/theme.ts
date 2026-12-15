import { useEffect } from 'react'

export type Theme = 'night' | 'day' | null

export function useTheme(theme: Theme): void {
  useEffect(() => {
    const root = document.documentElement
    if (theme) root.dataset.theme = theme
    else delete root.dataset.theme
    return () => {
      delete root.dataset.theme
    }
  }, [theme])
}
