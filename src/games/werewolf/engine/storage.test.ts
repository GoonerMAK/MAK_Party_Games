import { describe, expect, it } from 'vitest'
import { clearGame, loadGame, saveGame, STORAGE_KEY } from './storage'
import type { GameState } from './types'

class MemoryStorage implements Storage {
  private data = new Map<string, string>()
  get length() {
    return this.data.size
  }
  clear() {
    this.data.clear()
  }
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
}

const state: GameState = {
  version: 1,
  setup: {
    playerNames: ['Ann', 'Ben', 'Cal', 'Dee', 'Eve'],
    deck: ['werewolf', 'seer', 'villager', 'villager', 'villager'],
    settings: { wolvesKillNight1: true, revealRoleOnDeath: false, readAloud: false, minTurnSeconds: 5, dayTimerSeconds: 180 },
    dealMode: 'app',
    seed: 1,
  },
  players: [
    { id: 0, name: 'Ann', role: 'werewolf', originalRole: 'werewolf', alive: true, revealed: false },
    { id: 1, name: 'Ben', role: 'seer', originalRole: 'seer', alive: false, revealed: true },
  ],
  phase: { kind: 'night', night: 2, lap: 1, seat: 3 },
  rngState: 1234,
  log: [{ kind: 'death', night: 1, day: null, death: { playerId: 1, cause: 'wolves', role: null } }],
  internal: { anything: [1, 2, 3] },
}

describe('storage', () => {
  it('saves JSON under STORAGE_KEY', () => {
    const storage = new MemoryStorage()
    saveGame(state, storage)
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(state))
  })

  it('loads what was saved', () => {
    const storage = new MemoryStorage()
    saveGame(state, storage)
    expect(loadGame(storage)).toEqual(state)
  })

  it('returns null when nothing is saved', () => {
    expect(loadGame(new MemoryStorage())).toBeNull()
  })

  it('returns null for bad JSON', () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, '{not json')
    expect(loadGame(storage)).toBeNull()
  })

  it('returns null for another version', () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...state, version: 2 }))
    expect(loadGame(storage)).toBeNull()
  })

  it('clears the saved game', () => {
    const storage = new MemoryStorage()
    saveGame(state, storage)
    storage.setItem('other', 'keep')
    clearGame(storage)
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
    expect(storage.getItem('other')).toBe('keep')
    expect(loadGame(storage)).toBeNull()
  })
})
