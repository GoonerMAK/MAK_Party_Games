import type { GameState } from './types'

export const STORAGE_KEY = 'mak-party-games/werewolf'

export function saveGame(state: GameState, storage: Storage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(state))
}

export function loadGame(storage: Storage): GameState | null {
  const raw = storage.getItem(STORAGE_KEY)
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw) as GameState | null
    return parsed && parsed.version === 1 ? parsed : null
  } catch {
    return null
  }
}

export function clearGame(storage: Storage): void {
  storage.removeItem(STORAGE_KEY)
}
