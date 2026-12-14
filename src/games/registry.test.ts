import { describe, expect, it } from 'vitest'
import { games } from './registry'

describe('games registry', () => {
  it('lists Werewolf first', () => {
    expect(games[0]).toMatchObject({
      id: 'werewolf',
      name: 'Werewolf',
      minPlayers: 5,
      maxPlayers: 20,
      path: '/werewolf',
    })
  })

  it('has unique ids', () => {
    const ids = games.map((game) => game.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has unique paths', () => {
    const paths = games.map((game) => game.path)
    expect(new Set(paths).size).toBe(paths.length)
  })
})
