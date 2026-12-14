import { describe, expect, it } from 'vitest'
import { currentTurn, previewAct, turnFor } from './engine'
import { Game, kill, makeSetup } from './test/helpers'
import type { RoleId } from './types'

const DECK: RoleId[] = ['villager', 'werewolf', 'seer', 'villager', 'villager']

describe('night turns', () => {
  it('has no current turn outside the night', () => {
    const game = new Game(makeSetup(DECK, { dealMode: 'cards' }))
    expect(currentTurn(game.state)).toBeNull()
  })

  it('shows the turn before it starts', () => {
    const game = Game.cards(DECK)
    expect(game.view()).toEqual({
      playerId: 0,
      night: 1,
      lap: 1,
      role: 'villager',
      allowed: ['cover'],
      info: [],
      started: false,
      acted: false,
      result: null,
      canEndAt: null,
    })
  })

  it('startTurn sets canEndAt from minTurnSeconds', () => {
    const game = Game.cards(DECK)
    game.do({ type: 'startTurn', now: 1000 })
    expect(game.view()).toMatchObject({ started: true, acted: false, canEndAt: 6000 })
  })

  it('uses a custom minimum turn', () => {
    const game = Game.cards(DECK, { settings: { minTurnSeconds: 12 } })
    game.do({ type: 'startTurn', now: 500 })
    expect(game.view().canEndAt).toBe(12500)
  })

  it('records the act and its result', () => {
    const game = Game.cards(DECK)
    game.do({ type: 'startTurn', now: 1000 })
    game.do({ type: 'act', input: { kind: 'cover', targetId: 3 } })
    expect(game.view()).toMatchObject({ acted: true, result: { kind: 'none' } })
  })

  it('endTurn is tooSoon before canEndAt and moves on at canEndAt', () => {
    const game = Game.cards(DECK)
    game.do({ type: 'startTurn', now: 1000 })
    game.do({ type: 'act', input: { kind: 'cover', targetId: 3 } })
    expect(game.try({ type: 'endTurn', now: 5999 })).toEqual({ ok: false, error: 'tooSoon' })
    game.do({ type: 'endTurn', now: 6000 })
    expect(game.state.phase).toEqual({ kind: 'night', night: 1, lap: 1, seat: 1 })
    expect(game.view()).toMatchObject({ playerId: 1, started: false, canEndAt: null })
  })

  it('endTurn without an act is notActed', () => {
    const game = Game.cards(DECK)
    game.do({ type: 'startTurn', now: 1000 })
    expect(game.try({ type: 'endTurn', now: 60000 })).toEqual({ ok: false, error: 'notActed' })
  })

  it('a second act is alreadyActed', () => {
    const game = Game.cards(DECK)
    game.begin()
    game.do({ type: 'act', input: { kind: 'cover', targetId: 3 } })
    expect(game.try({ type: 'act', input: { kind: 'cover', targetId: 4 } })).toEqual({ ok: false, error: 'alreadyActed' })
  })

  it('an input outside allowed is notAllowed', () => {
    const game = Game.cards(DECK)
    game.begin()
    expect(game.try({ type: 'act', input: { kind: 'seer', targetId: 1 } })).toEqual({ ok: false, error: 'notAllowed' })
  })

  it('cover on self is invalidTarget', () => {
    const game = Game.cards(DECK)
    game.begin()
    expect(game.try({ type: 'act', input: { kind: 'cover', targetId: 0 } })).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('cover on a dead player is invalidTarget', () => {
    const game = Game.cards(DECK)
    game.nextNight([[1, kill(4)]])
    game.begin()
    expect(game.try({ type: 'act', input: { kind: 'cover', targetId: 4 } })).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('a target outside the table is invalidTarget', () => {
    const game = Game.cards(DECK)
    game.begin()
    expect(game.try({ type: 'act', input: { kind: 'cover', targetId: 9 } })).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('day and deal actions during the night are wrongPhase', () => {
    const game = Game.cards(DECK)
    expect(game.try({ type: 'voteOut', playerId: 1, now: 1 })).toEqual({ ok: false, error: 'wrongPhase' })
    expect(game.try({ type: 'hunterShoot', targetId: 1, now: 1 })).toEqual({ ok: false, error: 'wrongPhase' })
    expect(game.try({ type: 'seenRole' })).toEqual({ ok: false, error: 'wrongPhase' })
    expect(game.try({ type: 'drawCard', playerId: 0, role: 'villager' })).toEqual({ ok: false, error: 'wrongPhase' })
  })

  it('night actions during the deal are wrongPhase', () => {
    const game = new Game(makeSetup(DECK, { dealMode: 'cards' }))
    expect(game.try({ type: 'startTurn', now: 1 })).toEqual({ ok: false, error: 'wrongPhase' })
    expect(game.try({ type: 'act', input: { kind: 'cover', targetId: 1 } })).toEqual({ ok: false, error: 'wrongPhase' })
    expect(game.try({ type: 'endTurn', now: 1 })).toEqual({ ok: false, error: 'wrongPhase' })
  })

  it('night actions during the day are wrongPhase', () => {
    const game = Game.cards(DECK)
    game.playNight([[1, kill(4)]])
    game.cont()
    expect(game.state.phase.kind).toBe('day')
    expect(currentTurn(game.state)).toBeNull()
    expect(game.try({ type: 'startTurn', now: game.now })).toEqual({ ok: false, error: 'wrongPhase' })
    expect(game.try({ type: 'hunterShoot', targetId: 0, now: game.now })).toEqual({ ok: false, error: 'wrongPhase' })
  })

  it('a draw for another seat is notYourTurn', () => {
    const game = new Game(makeSetup(DECK, { dealMode: 'cards' }))
    expect(game.try({ type: 'drawCard', playerId: 1, role: 'werewolf' })).toEqual({ ok: false, error: 'notYourTurn' })
  })

  it('players take turns in seat order and the night ends in the morning', () => {
    const game = Game.cards(DECK)
    game.playNight([[1, kill(4)]])
    expect(game.turns.map((t) => t.playerId)).toEqual([0, 1, 2, 3, 4])
    expect(game.turns.every((t) => t.lap === 1)).toBe(true)
    expect(game.state.phase.kind).toBe('morning')
  })

  it('dead players are skipped without a Ghost', () => {
    const game = Game.cards(DECK)
    game.nextNight([[1, kill(3)]])
    game.playNight([[1, kill(4)]])
    expect(game.turns.filter((t) => t.night === 2).map((t) => t.playerId)).toEqual([0, 1, 2, 4])
  })

  it('logs night actions', () => {
    const game = Game.cards(DECK)
    game.playNight([[1, kill(4)]])
    expect(game.state.log).toContainEqual({
      kind: 'nightAction',
      night: 1,
      playerId: 1,
      input: { kind: 'wolfKill', targetIds: [4] },
    })
  })
})

describe('turns for every phone at once', () => {
  it('shows any player their turn, not just the current seat', () => {
    const game = Game.cards(DECK)
    expect(turnFor(game.state, 2, 1)).toMatchObject({ playerId: 2, role: 'seer', allowed: ['seer'], lap: 1 })
    expect(turnFor(game.state, 1, 1)?.allowed).toEqual(['wolfKill'])
  })

  it('has no turn outside the night', () => {
    const game = new Game(makeSetup(DECK, { dealMode: 'cards' }))
    expect(turnFor(game.state, 0, 1)).toBeNull()
  })

  it('previews a result without changing the game', () => {
    const game = Game.cards(DECK)
    const before = JSON.stringify(game.state)
    expect(previewAct(game.state, 2, { kind: 'seer', targetId: 1 }, 1)).toEqual({ ok: true, result: { kind: 'isWolf', targetId: 1, isWolf: true } })
    expect(previewAct(game.state, 2, { kind: 'seer', targetId: 2 }, 1)).toEqual({ ok: false, error: 'invalidTarget' })
    expect(previewAct(game.state, 0, { kind: 'seer', targetId: 1 }, 1)).toEqual({ ok: false, error: 'notAllowed' })
    expect(JSON.stringify(game.state)).toBe(before)
  })

  it('passes a started turn without acting', () => {
    const game = Game.cards(DECK)
    expect(game.try({ type: 'pass' })).toEqual({ ok: false, error: 'notYourTurn' })
    game.do({ type: 'startTurn', now: 0 })
    game.do({ type: 'pass' })
    expect(game.view()).toMatchObject({ acted: true, result: { kind: 'none' } })
    expect(game.try({ type: 'pass' })).toEqual({ ok: false, error: 'alreadyActed' })
  })
})
