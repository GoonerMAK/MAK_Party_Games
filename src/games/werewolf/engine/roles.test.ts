import { describe, expect, it } from 'vitest'
import { bless, cult, dopp, Game, ghost, guard, kill, killWithNote, makeSetup, pi, spell, trouble, witch } from './test/helpers'
import { turnFor } from './engine'
import type { RoleId, TurnInput } from './types'

const WOLF_KILLS_4: [0, ReturnType<typeof kill>] = [0, kill(4)]

function withRole(role: RoleId): RoleId[] {
  return ['werewolf', role, 'villager', 'villager', 'villager']
}

function act(game: Game, input: TurnInput) {
  game.begin()
  return game.try({ type: 'act', input })
}

describe('lap 1 allowed inputs on Night 1', () => {
  it.each<RoleId>([
    'villager',
    'mason',
    'minion',
    'hunter',
    'toughGuy',
    'diseased',
    'prince',
    'mayor',
    'villageIdiot',
    'pacifist',
    'oldMan',
    'lycan',
    'cursed',
    'tanner',
    'apprenticeSeer',
    'ghost',
    'witch',
  ])('%s gets cover', (role) => {
    const game = Game.cards(withRole(role))
    const view = game.until(1, { acts: [WOLF_KILLS_4] })
    expect(view.role).toBe(role)
    expect(view.lap).toBe(1)
    expect(view.allowed).toEqual(['cover'])
  })

  it.each<[RoleId, TurnInput['kind']]>([
    ['seer', 'seer'],
    ['auraSeer', 'auraSeer'],
    ['pi', 'pi'],
    ['sorceress', 'sorceress'],
    ['bodyguard', 'bodyguard'],
    ['priest', 'priest'],
    ['oldHag', 'oldHag'],
    ['spellcaster', 'spellcaster'],
    ['troublemaker', 'troublemaker'],
    ['hoodlum', 'hoodlum'],
    ['doppelganger', 'doppelganger'],
    ['cultLeader', 'cultLeader'],
  ])('%s gets %s', (role, kind) => {
    const game = Game.cards(withRole(role))
    const view = game.until(1, { acts: [WOLF_KILLS_4] })
    expect(view.allowed).toEqual([kind])
  })

  it.each<RoleId>(['werewolf', 'wolfCub', 'loneWolf'])('%s gets wolfKill', (wolf) => {
    const game = Game.cards([wolf, 'villager', 'villager', 'villager', 'villager'])
    expect(game.view().allowed).toEqual(['wolfKill'])
  })

  it('wolves get cover on Night 1 when the Night 1 kill is off', () => {
    const game = Game.cards(withRole('villager'), { settings: { wolvesKillNight1: false } })
    const view = game.view()
    expect(view.allowed).toEqual(['cover'])
    expect(view.info).not.toContainEqual({ kind: 'wolvesCannotHunt' })
    game.nextNight()
    expect(game.view().allowed).toEqual(['wolfKill'])
  })
})

describe('Night 1 only and one-use powers', () => {
  it.each<[RoleId, TurnInput]>([
    ['hoodlum', { kind: 'hoodlum', targetIds: [2, 3] }],
    ['doppelganger', { kind: 'doppelganger', targetId: 2 }],
    ['pi', { kind: 'pi', targetId: 2 }],
    ['priest', { kind: 'priest', targetId: 2 }],
    ['troublemaker', { kind: 'troublemaker', use: true }],
  ])('%s gets only cover after use', (role, input) => {
    const game = Game.cards(withRole(role))
    game.nextNight([WOLF_KILLS_4, [1, input]])
    expect(game.until(1, { acts: [[0, kill(3)]] }).allowed).toEqual(['cover'])
  })

  it.each<[RoleId, TurnInput]>([
    ['pi', { kind: 'pi', targetId: null }],
    ['priest', { kind: 'priest', targetId: null }],
    ['troublemaker', { kind: 'troublemaker', use: false }],
  ])('%s keeps the power after skipping', (role, input) => {
    const game = Game.cards(withRole(role))
    game.nextNight([WOLF_KILLS_4, [1, input]])
    expect(game.until(1, { acts: [[0, kill(3)]] }).allowed).toEqual([role])
  })

  it.each<RoleId>(['seer', 'auraSeer', 'sorceress', 'bodyguard', 'oldHag', 'spellcaster', 'cultLeader'])(
    '%s keeps the power on Night 2',
    (role) => {
      const game = Game.cards(withRole(role))
      const acts: [number, ReturnType<typeof kill>][] = [WOLF_KILLS_4]
      if (role === 'bodyguard') acts.push([1, guard(2)])
      if (role === 'cultLeader') acts.push([1, cult(2)])
      if (role === 'spellcaster') acts.push([1, spell(2)])
      game.nextNight(acts)
      expect(game.until(1, { acts: [[0, kill(3)]] }).allowed).toEqual([role])
    },
  )
})

describe('seer result', () => {
  it.each<[RoleId, boolean]>([
    ['werewolf', true],
    ['wolfCub', true],
    ['loneWolf', true],
    ['lycan', true],
    ['minion', false],
    ['sorceress', false],
    ['villager', false],
    ['tanner', false],
  ])('%s reads as isWolf %s', (role, isWolf) => {
    const game = Game.cards(['seer', role, 'werewolf', 'villager', 'villager'])
    expect(act(game, { kind: 'seer', targetId: 1 })).toMatchObject({ ok: true })
    expect(game.view().result).toEqual({ kind: 'isWolf', targetId: 1, isWolf })
  })

  it('seer may not check self', () => {
    const game = Game.cards(['seer', 'villager', 'werewolf', 'villager', 'villager'])
    expect(act(game, { kind: 'seer', targetId: 0 })).toEqual({ ok: false, error: 'invalidTarget' })
  })
})

describe('aura seer result', () => {
  it.each<[RoleId, boolean]>([
    ['villager', false],
    ['werewolf', false],
    ['seer', true],
    ['wolfCub', true],
    ['minion', true],
    ['mason', true],
    ['tanner', true],
  ])('%s reads as isSpecial %s', (role, isSpecial) => {
    const game = Game.cards(['auraSeer', role, 'werewolf', 'villager', 'villager'])
    act(game, { kind: 'auraSeer', targetId: 1 })
    expect(game.view().result).toEqual({ kind: 'isSpecial', targetId: 1, isSpecial })
  })
})

describe('sorceress result', () => {
  it.each<[number, boolean]>([
    [1, true],
    [3, false],
  ])('target %i reads as isSeer %s', (targetId, isSeer) => {
    const game = Game.cards(['sorceress', 'seer', 'werewolf', 'villager', 'villager'])
    act(game, { kind: 'sorceress', targetId })
    expect(game.view().result).toEqual({ kind: 'isSeer', targetId, isSeer })
  })
})

describe('P.I.', () => {
  const deck: RoleId[] = ['pi', 'villager', 'villager', 'werewolf', 'villager']

  it('finds a wolf next to the target, wrapping around the table', () => {
    const game = Game.cards(deck)
    act(game, { kind: 'pi', targetId: 4 })
    expect(game.view().result).toEqual({ kind: 'isWolf', targetId: 4, isWolf: true })
  })

  it('finds no wolf when none of the three is a wolf', () => {
    const game = Game.cards(deck)
    act(game, { kind: 'pi', targetId: 1 })
    expect(game.view().result).toEqual({ kind: 'isWolf', targetId: 1, isWolf: false })
  })

  it('checks the target itself', () => {
    const game = Game.cards(deck)
    act(game, { kind: 'pi', targetId: 3 })
    expect(game.view().result).toEqual({ kind: 'isWolf', targetId: 3, isWolf: true })
  })

  it('skips dead neighbours', () => {
    const game = Game.cards(deck)
    game.nextNight([[0, pi(null)], [3, kill(4)]])
    act(game, { kind: 'pi', targetId: 0 })
    expect(game.view().result).toEqual({ kind: 'isWolf', targetId: 0, isWolf: true })
  })
})

describe('wolf turn', () => {
  const deck: RoleId[] = ['werewolf', 'werewolf', 'minion', 'villager', 'villager', 'villager']

  it('shows the pack and kill count', () => {
    const game = Game.cards(deck)
    const view = game.view()
    expect(view.info).toContainEqual({ kind: 'pack', playerIds: [0, 1] })
    expect(view.info).toContainEqual({ kind: 'wolfKillCount', count: 1 })
  })

  it('shows earlier taps and notes to later wolves', () => {
    const game = Game.cards(deck)
    game.turn(killWithNote({ kind: 'preset', preset: 'kill', targetId: 4 }, 4))
    const view = game.view()
    expect(view.playerId).toBe(1)
    expect(view.info).toContainEqual({ kind: 'wolfTaps', taps: [{ playerId: 0, targetIds: [4] }] })
    expect(view.info).toContainEqual({
      kind: 'wolfNotes',
      notes: [{ playerId: 0, note: { kind: 'preset', preset: 'kill', targetId: 4 } }],
    })
  })

  it('trims free text notes', () => {
    const game = Game.cards(deck)
    game.turn(killWithNote({ kind: 'text', text: '  get Eve  ' }, 4))
    expect(game.view().info).toContainEqual({
      kind: 'wolfNotes',
      notes: [{ playerId: 0, note: { kind: 'text', text: 'get Eve' } }],
    })
  })

  it.each(['', '    ', 'x'.repeat(141)])('rejects free text %j', (text) => {
    const game = Game.cards(deck)
    expect(act(game, { kind: 'wolfKill', targetIds: [4], note: { kind: 'text', text } })).toEqual({
      ok: false,
      error: 'notAllowed',
    })
  })

  it('accepts 140 characters of free text', () => {
    const game = Game.cards(deck)
    expect(act(game, { kind: 'wolfKill', targetIds: [4], note: { kind: 'text', text: 'x'.repeat(140) } })).toMatchObject({
      ok: true,
    })
  })

  it.each([[[0]], [[1]], [[9]]])('rejects pack or unknown target %j', (targetIds) => {
    const game = Game.cards(deck)
    expect(act(game, { kind: 'wolfKill', targetIds })).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('rejects a kill count other than wolfKillCount', () => {
    const game = Game.cards(deck)
    expect(act(game, { kind: 'wolfKill', targetIds: [3, 4] }).ok).toBe(false)
  })

  it('rejects a dead target', () => {
    const game = Game.cards(deck)
    game.nextNight([['pack', kill(5)]])
    expect(act(game, { kind: 'wolfKill', targetIds: [5] })).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('wolves never see the Minion, and the Minion sees the pack on Night 1 only', () => {
    const game = Game.cards(deck)
    expect(game.view().info).toContainEqual({ kind: 'pack', playerIds: [0, 1] })
    const minion = game.until(2, { acts: [['pack', kill(5)]] })
    expect(minion.allowed).toEqual(['cover'])
    expect(minion.info).toContainEqual({ kind: 'pack', playerIds: [0, 1] })
    game.turn()
    game.playNight()
    game.cont()
    game.vote(null)
    const wolfNight2 = game.view()
    expect(wolfNight2.info).toContainEqual({ kind: 'pack', playerIds: [0, 1] })
    const minionNight2 = game.until(2, { acts: [['pack', kill(4)]] })
    expect(minionNight2.info.some((i) => i.kind === 'pack')).toBe(false)
  })
})

describe('Night 1 info', () => {
  it('masons see the other masons', () => {
    const game = Game.cards(['werewolf', 'mason', 'mason', 'mason', 'villager'])
    expect(game.until(1, { acts: [WOLF_KILLS_4] }).info).toContainEqual({ kind: 'masons', playerIds: [2, 3] })
  })

  it.each(['app', 'cards'] as const)('lovers are linked at the deal (%s) and see it on their first Night 1 turn, before the wolf picks', (dealMode) => {
    const game = Game.start(['villager', 'villager', 'cupid', 'werewolf', 'villager'], { dealMode, lovers: ['villager#0', 'werewolf'] })
    const lover = game.id('villager#0')
    const wolf = game.id('werewolf')
    expect(turnFor(game.state, lover, 1)?.info).toContainEqual({ kind: 'lover', playerId: wolf })
    const wolfTurn = turnFor(game.state, wolf, 1)
    expect(wolfTurn?.allowed).toEqual(['wolfKill'])
    expect(wolfTurn?.info).toContainEqual({ kind: 'lover', playerId: lover })
    expect(game.state.log[0]).toEqual({ kind: 'nightAction', night: 1, playerId: game.id('cupid'), input: { kind: 'cupid', targetIds: [lover, wolf] } })
  })

  it('Cupid only taps cover at night', () => {
    const game = Game.cards(withRole('cupid'), { lovers: [2, 3] })
    expect(game.until(1, { acts: [WOLF_KILLS_4] }).allowed).toEqual(['cover'])
  })

  it('Cupid must link two different players at the deal, self allowed, and nobody else may link', () => {
    const cards = new Game(makeSetup(['cupid', 'werewolf', 'villager', 'villager', 'villager'], { dealMode: 'cards' }))
    expect(cards.try({ type: 'drawCard', playerId: 0, role: 'cupid' })).toEqual({ ok: false, error: 'invalidTarget' })
    expect(cards.try({ type: 'drawCard', playerId: 0, role: 'cupid', lovers: [2, 2] })).toEqual({ ok: false, error: 'invalidTarget' })
    expect(cards.try({ type: 'drawCard', playerId: 0, role: 'villager', lovers: [0, 2] })).toEqual({ ok: false, error: 'notAllowed' })
    expect(cards.try({ type: 'drawCard', playerId: 0, role: 'cupid', lovers: [0, 2] })).toMatchObject({ ok: true })
    const app = Game.start(['cupid', 'werewolf', 'villager', 'villager', 'villager'], { lovers: ['cupid', 'werewolf'] })
    expect(app.state.log[0]).toMatchObject({ input: { kind: 'cupid' } })
  })

  it('a redeal drops the link, so the new Cupid picks again', () => {
    const game = new Game(makeSetup(['cupid', 'werewolf', 'villager', 'villager', 'villager'], { dealMode: 'cards' }))
    game.do({ type: 'drawCard', playerId: 0, role: 'cupid', lovers: [3, 4] })
    game.do({ type: 'redeal' })
    for (const [seat, role] of (['villager', 'werewolf', 'cupid', 'villager', 'villager'] as RoleId[]).entries()) {
      game.do(role === 'cupid' ? { type: 'drawCard', playerId: seat, role, lovers: [0, 1] } : { type: 'drawCard', playerId: seat, role })
    }
    expect(game.view().info).toContainEqual({ kind: 'lover', playerId: 1 })
    expect(game.state.log.filter((entry) => entry.kind === 'nightAction')).toHaveLength(1)
  })

  it('a player added to the cult sees inCult on their next turn', () => {
    const game = Game.cards(['villager', 'werewolf', 'cultLeader', 'villager', 'villager'])
    game.nextNight([[1, kill(4)], [2, cult(0)]])
    expect(game.view().info).toContainEqual({ kind: 'inCult' })
  })

  it('a Doppelgänger that took a role sees becameRole and uses it', () => {
    const game = Game.cards(['doppelganger', 'werewolf', 'seer', 'villager', 'villager'])
    game.nextNight([[0, dopp(2)], [1, kill(2)]])
    const view = game.view()
    expect(view.role).toBe('seer')
    expect(view.allowed).toEqual(['seer'])
    expect(view.info).toContainEqual({ kind: 'becameRole', role: 'seer' })
    expect(game.state.log).toContainEqual({ kind: 'roleChange', playerId: 0, from: 'doppelganger', to: 'seer' })
  })
})

describe('target rules', () => {
  it.each<[RoleId, TurnInput]>([
    ['oldHag', { kind: 'oldHag', targetId: 0 }],
    ['spellcaster', { kind: 'spellcaster', targetId: 0 }],
    ['hoodlum', { kind: 'hoodlum', targetIds: [0, 2] }],
    ['hoodlum', { kind: 'hoodlum', targetIds: [2, 2] }],
    ['doppelganger', { kind: 'doppelganger', targetId: 0 }],
    ['cultLeader', { kind: 'cultLeader', targetId: 0 }],
  ])('%s rejects %j', (role, input) => {
    const game = Game.cards([role, 'werewolf', 'villager', 'villager', 'villager'])
    expect(act(game, input)).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('bodyguard may protect self but not the same player two nights running', () => {
    const game = Game.cards(['bodyguard', 'werewolf', 'villager', 'villager', 'villager'])
    expect(act(game, { kind: 'bodyguard', targetId: 0 })).toMatchObject({ ok: true })
    game.finish()
    game.playNight([[1, kill(4)]])
    game.cont()
    game.vote(null)
    expect(act(game, { kind: 'bodyguard', targetId: 0 })).toEqual({ ok: false, error: 'sameTargetTwice' })
    expect(game.try({ type: 'act', input: { kind: 'bodyguard', targetId: 2 } })).toMatchObject({ ok: true })
  })

  it('spellcaster never picks the same player twice in a game', () => {
    const game = Game.cards(['spellcaster', 'werewolf', 'villager', 'villager', 'villager', 'villager'])
    game.nextNight([[0, spell(2)], [1, kill(5)]])
    game.nextNight([[0, spell(3)], [1, kill(4)]])
    expect(act(game, { kind: 'spellcaster', targetId: 2 })).toEqual({ ok: false, error: 'sameTargetTwice' })
  })

  it('cult leader cannot add a player already in the cult', () => {
    const game = Game.cards(['cultLeader', 'werewolf', 'villager', 'villager', 'villager'])
    game.nextNight([[0, cult(2)], [1, kill(4)]])
    expect(act(game, { kind: 'cultLeader', targetId: 2 })).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('priest may skip and bless later', () => {
    const game = Game.cards(['priest', 'werewolf', 'villager', 'villager', 'villager'])
    game.nextNight([[0, bless(null)], [1, kill(4)]])
    expect(act(game, { kind: 'priest', targetId: 2 })).toMatchObject({ ok: true })
  })

  it('troublemaker use true is once per game', () => {
    const game = Game.cards(['troublemaker', 'werewolf', 'villager', 'villager', 'villager', 'villager'])
    game.playNight([[0, trouble(true)], [1, kill(5)]])
    game.cont()
    game.vote(null)
    game.vote(null)
    expect(act(game, { kind: 'troublemaker', use: true })).toEqual({ ok: false, error: 'notAllowed' })
  })
})

describe('witch', () => {
  const deck: RoleId[] = ['werewolf', 'witch', 'toughGuy', 'villager', 'villager', 'villager']

  it('gets cover in lap 1 and witch with the victims in lap 2', () => {
    const game = Game.cards(deck)
    expect(game.until(1, { acts: [[0, kill(2)]] }).allowed).toEqual(['cover'])
    const view = game.until(1, { lap: 2 })
    expect(view.allowed).toEqual(['witch'])
    expect(view.info).toContainEqual({ kind: 'witchVictims', playerIds: [2], canHeal: true, canPoison: true })
  })

  it('lap 2 has the same people in the same order, others get cover', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(3)]])
    const lap2 = game.turns.filter((t) => t.lap === 2).map((t) => t.playerId)
    expect(lap2).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('others get cover in lap 2', () => {
    const game = Game.cards(deck)
    expect(game.until(0, { lap: 2, acts: [[0, kill(3)]] }).allowed).toEqual(['cover'])
  })

  it('cannot poison self', () => {
    const game = Game.cards(deck)
    game.until(1, { lap: 2, acts: [[0, kill(3)]] })
    expect(act(game, { kind: 'witch', heal: false, poisonTargetId: 1 })).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('a second heal is oneUseSpent', () => {
    const game = Game.cards(deck)
    game.nextNight([[0, kill(3)]], [[1, { kind: 'witch', heal: true, poisonTargetId: null }]])
    game.until(1, { lap: 2, acts: [[0, kill(4)]] })
    expect(act(game, { kind: 'witch', heal: true, poisonTargetId: null })).toEqual({ ok: false, error: 'oneUseSpent' })
    expect(game.try({ type: 'act', input: { kind: 'witch', heal: false, poisonTargetId: 0 } })).toMatchObject({ ok: true })
  })

  it('a second poison is oneUseSpent', () => {
    const game = Game.cards(['werewolf', 'werewolf', 'witch', 'villager', 'villager', 'villager', 'villager'])
    game.nextNight([['pack', kill(3)]], [[2, { kind: 'witch', heal: false, poisonTargetId: 0 }]])
    game.until(2, { lap: 2, acts: [['pack', kill(4)]] })
    expect(act(game, { kind: 'witch', heal: false, poisonTargetId: 1 })).toEqual({ ok: false, error: 'oneUseSpent' })
  })

  it('gets cover in lap 2 once both potions are used', () => {
    const game = Game.cards(['werewolf', 'werewolf', 'witch', 'villager', 'villager', 'villager', 'villager'])
    game.nextNight([['pack', kill(3)]], [[2, { kind: 'witch', heal: true, poisonTargetId: 0 }]])
    expect(game.until(2, { lap: 2, acts: [['pack', kill(4)]] }).allowed).toEqual(['cover'])
  })

  it('lap 2 still happens after the Witch dies, without the Witch', () => {
    const game = Game.cards(['werewolf', 'witch', 'villager', 'villager', 'villager', 'villager'])
    game.nextNight([[0, kill(1)]])
    game.playNight([[0, kill(2)]])
    const lap2 = game.turns.filter((t) => t.night === 2 && t.lap === 2).map((t) => t.playerId)
    expect(lap2).toEqual([0, 2, 3, 4, 5])
  })

  it('there is no lap 2 without a Witch', () => {
    const game = Game.cards(withRole('villager'))
    game.playNight([WOLF_KILLS_4])
    expect(game.turns.some((t) => t.lap === 2)).toBe(false)
  })
})

describe('dead players and the Ghost', () => {
  const deck: RoleId[] = ['werewolf', 'ghost', 'villager', 'villager', 'villager', 'villager']

  it('the dead Ghost writes a letter and other dead players get deadCover', () => {
    const game = Game.cards(deck)
    game.nextNight([[0, kill(2)]])
    expect(game.until(1, { acts: [[0, kill(3)]] }).allowed).toEqual(['ghost'])
    game.turn({ kind: 'ghost', letter: 'q' })
    expect(game.view()).toMatchObject({ playerId: 2, allowed: ['deadCover'] })
    game.turn({ kind: 'deadCover', letter: 'z' })
    game.playNight()
    expect(game.news().ghostLetter).toBe('Q')
    expect(game.turns.filter((t) => t.night === 2).map((t) => t.playerId)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it.each(['1', 'ab', '', 'é'])('rejects ghost letter %j', (letter) => {
    const game = Game.cards(deck)
    game.nextNight([[0, kill(2)]])
    game.until(1, { acts: [[0, kill(3)]] })
    expect(act(game, { kind: 'ghost', letter }).ok).toBe(false)
  })

  it('rejects a bad dead cover letter', () => {
    const game = Game.cards(deck)
    game.nextNight([[0, kill(2)]])
    game.until(2, { acts: [[0, kill(3)]] })
    expect(act(game, { kind: 'deadCover', letter: '7' }).ok).toBe(false)
  })

  it('dead players are skipped when roles are revealed on death, except the Ghost', () => {
    const game = Game.cards(deck, { settings: { revealRoleOnDeath: true } })
    game.nextNight([[0, kill(2)]])
    game.playNight([[0, kill(3)], [1, ghost('k')]])
    expect(game.turns.filter((t) => t.night === 2).map((t) => t.playerId)).toEqual([0, 1, 3, 4, 5])
    expect(game.news().ghostLetter).toBe('K')
  })
})

describe('review fixes', () => {
  it('the Spellcaster falls back to a cover tap once everyone left has been silenced', () => {
    const game = Game.cards(['werewolf', 'spellcaster', 'villager', 'villager', 'villager', 'villager', 'villager'], { settings: { wolvesKillNight1: false } })
    game.playNight([[1, spell(0)]])
    game.cont()
    game.vote(null)
    for (const [silence, victim] of [[2, 5], [3, 6], [4, 2]]) {
      game.playNight([[1, spell(silence)], [0, kill(victim)]])
      game.cont()
      game.vote(null)
    }
    expect(game.until(1, { acts: [[0, kill(3)]] }).allowed).toEqual(['cover'])
  })

  it('the Witch can’t heal on a night with no victims, and her turn says which potions are left', () => {
    const game = Game.cards(['werewolf', 'witch', 'villager', 'villager', 'villager'], { settings: { wolvesKillNight1: false } })
    const view = game.until(1, { lap: 2 })
    expect(view.info).toContainEqual({ kind: 'witchVictims', playerIds: [], canHeal: true, canPoison: true })
    game.begin()
    expect(game.act(witch(true))).toEqual({ ok: false, error: 'notAllowed' })
  })
})
