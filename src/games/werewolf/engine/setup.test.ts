import { describe, expect, it } from 'vitest'
import { balanceScore, createGame, currentTurn, DEFAULT_SETTINGS, MAX_PLAYERS, MIN_PLAYERS, validateSetup } from './engine'
import { QUICK_PICKS, ROLES } from './roles'
import { Game, makeSetup, NAMES } from './test/helpers'
import type { RoleId } from './types'

const CLASSIC: RoleId[] = ['werewolf', 'seer', 'villager', 'villager', 'villager']

describe('DEFAULT_SETTINGS', () => {
  it('matches the contract', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      wolvesKillNight1: true,
      revealRoleOnDeath: false,
      readAloud: false,
      minTurnSeconds: 5,
      dayTimerSeconds: 180,
    })
    expect(MIN_PLAYERS).toBe(5)
    expect(MAX_PLAYERS).toBe(20)
  })
})

describe('ROLES', () => {
  it('has the contract max counts', () => {
    expect(ROLES.villager.maxCount).toBe(20)
    expect(ROLES.werewolf.maxCount).toBe(6)
    expect(ROLES.mason.maxCount).toBe(3)
    expect(ROLES.seer.maxCount).toBe(1)
  })
})

describe('balanceScore', () => {
  it('sums role weights', () => {
    expect(balanceScore([])).toBe(0)
    expect(balanceScore(['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager'])).toBe(5)
    expect(balanceScore(['werewolf', 'werewolf', 'seer', 'bodyguard', 'villager', 'villager'])).toBe(0)
    expect(balanceScore(['werewolf', 'tanner', 'seer', 'hunter', 'cursed', 'villager'])).toBe(3)
    expect(balanceScore(['wolfCub', 'minion', 'pacifist'])).toBe(-16)
  })
})

describe('validateSetup', () => {
  it('accepts a valid setup', () => {
    expect(validateSetup(makeSetup(CLASSIC))).toEqual([])
  })

  it('reports too few players', () => {
    const setup = makeSetup(['werewolf', 'villager', 'villager', 'villager'])
    expect(validateSetup(setup)).toEqual([{ kind: 'playerCount', min: 5, max: 20, actual: 4 }])
  })

  it('reports too many players', () => {
    const deck: RoleId[] = ['werewolf', ...Array<RoleId>(20).fill('villager')]
    const names = Array.from({ length: 21 }, (_, i) => `P${i}`)
    expect(validateSetup(makeSetup(deck, { names }))).toEqual([{ kind: 'playerCount', min: 5, max: 20, actual: 21 }])
  })

  it('reports a deck that does not match the player count', () => {
    const setup = makeSetup([...CLASSIC, 'villager'], { names: NAMES.slice(0, 5) })
    expect(validateSetup(setup)).toEqual([{ kind: 'deckSize', players: 5, deck: 6 }])
  })

  it('reports too many of a role', () => {
    const deck: RoleId[] = ['werewolf', 'seer', 'seer', 'villager', 'villager']
    expect(validateSetup(makeSetup(deck))).toEqual([{ kind: 'tooMany', role: 'seer', max: 1, actual: 2 }])
  })

  it('reports more than six werewolves', () => {
    const deck: RoleId[] = [...Array<RoleId>(7).fill('werewolf'), ...Array<RoleId>(5).fill('villager')]
    expect(validateSetup(makeSetup(deck))).toEqual([
      { kind: 'tooMany', role: 'werewolf', max: 6, actual: 7 },
      { kind: 'tooManyWolves', wolves: 7, others: 5 },
    ])
  })

  it('refuses a deck where the wolves already match everyone else', () => {
    expect(validateSetup(makeSetup(['werewolf', 'werewolf', 'werewolf', 'werewolf', 'werewolf']))).toEqual([{ kind: 'tooManyWolves', wolves: 5, others: 0 }])
    expect(validateSetup(makeSetup(['werewolf', 'werewolf', 'werewolf', 'villager', 'villager', 'villager']))).toEqual([{ kind: 'tooManyWolves', wolves: 3, others: 3 }])
    expect(validateSetup(makeSetup(['werewolf', 'werewolf', 'villager', 'villager', 'villager']))).toEqual([])
  })

  it('refuses a minimum turn or day timer outside its range', () => {
    const deck: RoleId[] = ['werewolf', 'seer', 'villager', 'villager', 'villager']
    const minTurn = { kind: 'badSetting', setting: 'minTurnSeconds', min: 1, max: 60 }
    expect(validateSetup(makeSetup(deck, { settings: { minTurnSeconds: 0 } }))).toEqual([minTurn])
    expect(validateSetup(makeSetup(deck, { settings: { minTurnSeconds: -5 } }))).toEqual([minTurn])
    expect(validateSetup(makeSetup(deck, { settings: { minTurnSeconds: 1.5 } }))).toEqual([minTurn])
    expect(validateSetup(makeSetup(deck, { settings: { dayTimerSeconds: 10 } }))).toEqual([{ kind: 'badSetting', setting: 'dayTimerSeconds', min: 30, max: 1800 }])
    expect(validateSetup(makeSetup(deck, { settings: { minTurnSeconds: 1, dayTimerSeconds: 30 } }))).toEqual([])
  })

  it('reports a deck with no wolves', () => {
    const deck: RoleId[] = ['seer', 'minion', 'villager', 'villager', 'villager']
    expect(validateSetup(makeSetup(deck))).toEqual([{ kind: 'noWolves' }])
  })

  it.each<RoleId>(['werewolf', 'wolfCub', 'loneWolf'])('counts %s as a wolf', (wolf) => {
    expect(validateSetup(makeSetup([wolf, 'villager', 'villager', 'villager', 'villager']))).toEqual([])
  })

  it('reports an empty name after trimming', () => {
    const setup = makeSetup(CLASSIC, { names: ['Ann', 'Ben', '   ', 'Dee', 'Eve'] })
    expect(validateSetup(setup)).toEqual([{ kind: 'emptyName', seat: 2 }])
  })

  it('reports duplicate names ignoring case and spaces', () => {
    const setup = makeSetup(CLASSIC, { names: ['Ann', 'Ben', ' ann ', 'Dee', 'Eve'] })
    const errors = validateSetup(setup)
    expect(errors.length).toBeGreaterThan(0)
    for (const error of errors) {
      expect(error.kind).toBe('duplicateName')
      if (error.kind === 'duplicateName') expect(error.name.trim().toLowerCase()).toBe('ann')
    }
  })

  it('returns every error at once', () => {
    const setup = makeSetup(['villager', 'villager', 'villager'], { names: ['Ann', 'Ben', 'Cal', 'Dee'] })
    const errors = validateSetup(setup)
    expect(errors).toHaveLength(3)
    expect(errors).toEqual(
      expect.arrayContaining([
        { kind: 'playerCount', min: 5, max: 20, actual: 4 },
        { kind: 'deckSize', players: 4, deck: 3 },
        { kind: 'noWolves' },
      ]),
    )
  })
})

describe('QUICK_PICKS', () => {
  it('has four valid 6-player decks', () => {
    expect(QUICK_PICKS).toHaveLength(4)
    for (const pick of QUICK_PICKS) {
      expect(pick.deck).toHaveLength(6)
      expect(validateSetup(makeSetup(pick.deck))).toEqual([])
    }
  })
})

describe('createGame', () => {
  it('throws on an invalid setup', () => {
    expect(() => createGame(makeSetup(['villager', 'villager', 'villager', 'villager', 'villager']))).toThrow()
  })

  it('starts in the deal phase at seat 0 with trimmed names', () => {
    const state = createGame(makeSetup(CLASSIC, { names: [' Ann ', 'Ben', 'Cal', 'Dee', 'Eve'] }))
    expect(state.version).toBe(1)
    expect(state.phase).toEqual({ kind: 'deal', seat: 0 })
    expect(state.players.map((p) => p.id)).toEqual([0, 1, 2, 3, 4])
    expect(state.players.map((p) => p.name)).toEqual(['Ann', 'Ben', 'Cal', 'Dee', 'Eve'])
    expect(state.players.every((p) => p.alive && !p.revealed)).toBe(true)
    expect(state.log).toEqual([])
    expect(currentTurn(state)).toBeNull()
  })

  it('deals the deck as a seeded shuffle in app mode', () => {
    const deck: RoleId[] = ['werewolf', 'seer', 'bodyguard', 'witch', 'hunter', 'villager', 'villager', 'mason']
    const a = createGame(makeSetup(deck, { seed: 7 }))
    const b = createGame(makeSetup(deck, { seed: 7 }))
    expect(a.players.map((p) => p.role)).toEqual(b.players.map((p) => p.role))
    expect(a.players.map((p) => p.role).sort()).toEqual([...deck].sort())
    expect(a.players.every((p) => p.role === p.originalRole)).toBe(true)
    const deals = new Set<string>()
    for (let seed = 1; seed <= 10; seed++) {
      deals.add(createGame(makeSetup(deck, { seed })).players.map((p) => p.role).join(','))
    }
    expect(deals.size).toBeGreaterThan(1)
  })
})

describe('dealing in app mode', () => {
  it('moves to Night 1 after every seat has seen their role', () => {
    const game = new Game(makeSetup(CLASSIC))
    for (let seat = 0; seat < 5; seat++) {
      expect(game.state.phase).toEqual({ kind: 'deal', seat })
      game.do({ type: 'seenRole' })
    }
    expect(game.state.phase).toEqual({ kind: 'night', night: 1, lap: 1, seat: 0 })
  })

  it('rejects card draws', () => {
    const game = new Game(makeSetup(CLASSIC))
    expect(game.try({ type: 'drawCard', playerId: 0, role: 'werewolf' })).toEqual({ ok: false, error: 'wrongPhase' })
  })

  it('rejects seenRole after the deal', () => {
    const game = Game.start(CLASSIC)
    expect(game.try({ type: 'seenRole' })).toEqual({ ok: false, error: 'wrongPhase' })
  })
})

describe('dealing in cards mode', () => {
  const deck: RoleId[] = ['seer', 'villager', 'werewolf', 'villager', 'villager']

  it('gives each seat the drawn card and moves to Night 1', () => {
    const game = new Game(makeSetup(CLASSIC, { dealMode: 'cards' }))
    deck.forEach((role, seat) => game.do({ type: 'drawCard', playerId: seat, role }))
    expect(game.state.phase).toEqual({ kind: 'night', night: 1, lap: 1, seat: 0 })
    expect(game.state.players.map((p) => p.role)).toEqual(deck)
    expect(game.state.players.map((p) => p.originalRole)).toEqual(deck)
  })

  it('rejects seenRole', () => {
    const game = new Game(makeSetup(CLASSIC, { dealMode: 'cards' }))
    expect(game.try({ type: 'seenRole' })).toEqual({ ok: false, error: 'wrongPhase' })
  })

  it('rejects a draw for the wrong seat', () => {
    const game = new Game(makeSetup(CLASSIC, { dealMode: 'cards' }))
    expect(game.try({ type: 'drawCard', playerId: 3, role: 'villager' })).toEqual({ ok: false, error: 'notYourTurn' })
  })

  it('rejects a mismatched deck at the last seat and keeps the state', () => {
    const game = new Game(makeSetup(CLASSIC, { dealMode: 'cards' }))
    const drawn: RoleId[] = ['seer', 'villager', 'werewolf', 'villager', 'werewolf']
    drawn.slice(0, 4).forEach((role, seat) => game.do({ type: 'drawCard', playerId: seat, role }))
    const before = structuredClone(game.state)
    const result = game.try({ type: 'drawCard', playerId: 4, role: 'werewolf' })
    expect(result).toEqual({ ok: false, error: 'cardCountMismatch' })
    expect(game.state).toEqual(before)
    expect(game.state.phase).toEqual({ kind: 'deal', seat: 4 })
  })

  it('redeal clears draws and goes back to seat 0', () => {
    const game = new Game(makeSetup(CLASSIC, { dealMode: 'cards' }))
    game.do({ type: 'drawCard', playerId: 0, role: 'werewolf' })
    game.do({ type: 'drawCard', playerId: 1, role: 'werewolf' })
    game.do({ type: 'redeal' })
    expect(game.state.phase).toEqual({ kind: 'deal', seat: 0 })
    deck.forEach((role, seat) => game.do({ type: 'drawCard', playerId: seat, role }))
    expect(game.state.phase.kind).toBe('night')
    expect(game.state.players.map((p) => p.role)).toEqual(deck)
  })

  it('rejects redeal after the deal', () => {
    const game = Game.cards(deck)
    expect(game.try({ type: 'redeal' })).toEqual({ ok: false, error: 'wrongPhase' })
  })
})
