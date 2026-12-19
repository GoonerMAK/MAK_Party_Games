import { useEffect, useSyncExternalStore } from 'react'

export type Theme = 'night' | 'day' | null

export type ThemeChoice = 'auto' | 'light' | 'dark'

export const THEME_CHOICES: ThemeChoice[] = ['auto', 'light', 'dark']

export const THEME_STORAGE_KEY = 'mak-party-games/theme'

const listeners = new Set<() => void>()
let gameTheme: Theme = null
let choice: ThemeChoice = readChoice()

function readChoice(): ThemeChoice {
  const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(THEME_STORAGE_KEY)
  return THEME_CHOICES.includes(stored as ThemeChoice) ? (stored as ThemeChoice) : 'auto'
}

function applyTheme(): void {
  const root = document.documentElement
  const theme = choice === 'light' ? 'day' : choice === 'dark' ? 'night' : gameTheme
  if (theme) root.dataset.theme = theme
  else delete root.dataset.theme
}

export function themeChoice(): ThemeChoice {
  return choice
}

export function setThemeChoice(next: ThemeChoice): void {
  choice = next
  if (next === 'auto') localStorage.removeItem(THEME_STORAGE_KEY)
  else localStorage.setItem(THEME_STORAGE_KEY, next)
  applyTheme()
  for (const listener of listeners) listener()
}

export function subscribeThemeChoice(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribeThemeChoice, themeChoice)
}

export function useTheme(theme: Theme): void {
  useEffect(() => {
    gameTheme = theme
    applyTheme()
    return () => {
      gameTheme = null
      applyTheme()
    }
  }, [theme])
}

export function useAppliedThemeChoice(): void {
  useEffect(applyTheme, [])
}
