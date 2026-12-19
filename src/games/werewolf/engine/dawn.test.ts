import { describe, expect, it } from 'vitest'
import { bless, dopp, Game, guard, hag, kill, see, spell, trouble, witch } from './test/helpers'
import type { RoleId } from './types'

const V: RoleId = 'villager'

describe('morning news', () => {
  it('reports a wolf kill without the role', () => {
    const game = Game.cards(['werewolf', V, V, V, V])
    game.playNight([[0, kill(4)]])
    expect(game.news()).toEqual({
      night: 1,
      deaths: [{ playerId: 4, cause: 'wolves', role: null }],
      sentAway: null,
      silenced: null,
      ghostLetter: null,
      wolvesCannotHuntTonight: false,
    })
    expect(game.player(4).alive).toBe(false)
    expect(game.state.log).toContainEqual({
      kind: 'death',
      night: 1,
      day: null,
      death: { playerId: 4, cause: 'wolves', role: null },
    })
  })

  it('reveals the role when reveal on death is on', () => {
    const game = Game.cards(['werewolf', V, V, V, 'seer'], { settings: { revealRoleOnDeath: true } })
    game.playNight([[0, kill(4)]])
    expect(game.news().deaths).toEqual([{ playerId: 4, cause: 'wolves', role: 'seer' }])
  })

  it('always reveals a Hunter', () => {
    const game = Game.cards(['werewolf', V, V, V, 'hunter'])
    game.playNight([[0, kill(4)]])
    expect(game.news().deaths).toEqual([{ playerId: 4, cause: 'wolves', role: 'hunter' }])
    expect(game.player(4).revealed).toBe(true)
  })

  it('has no victim without wolf taps', () => {
    const game = Game.cards(['werewolf', V, V, V, V], { settings: { wolvesKillNight1: false } })
    game.playNight()
    expect(game.news().deaths).toEqual([])
  })

  it('lists deaths in seat order', () => {
    const game = Game.cards(['werewolf', 'witch', V, V, V, V])
    game.playNight([[0, kill(5)]], [[1, witch(false, 2)]])
    expect(game.news().deaths).toEqual([
      { playerId: 2, cause: 'poison', role: null },
      { playerId: 5, cause: 'wolves', role: null },
    ])
  })

  it('reports sent away and silenced players', () => {
    const game = Game.cards(['werewolf', 'oldHag', 'spellcaster', V, V, V])
    game.playNight([[0, kill(5)], [1, hag(3)], [2, spell(4)]])
    expect(game.news()).toMatchObject({ sentAway: 3, silenced: 4 })
  })

  it('breaks wolf tap ties with the seed', () => {
    const play = () => {
      const game = Game.cards(['werewolf', 'werewolf', V, V, V, V, V], { seed: 9 })
      game.playNight([[0, kill(5)], [1, kill(6)]])
      return game.news().deaths.map((d) => d.playerId)
    }
    const first = play()
    expect(first).toHaveLength(1)
    expect([5, 6]).toContain(first[0])
    expect(play()).toEqual(first)
  })

  it('takes the most tapped player', () => {
    const game = Game.cards(['werewolf', 'werewolf', 'werewolf', V, V, V, V, V, V])
    game.playNight([[0, kill(5)], [1, kill(6)], [2, kill(6)]])
    expect(game.news().deaths).toEqual([{ playerId: 6, cause: 'wolves', role: null }])
  })
})

describe('protection', () => {
  it('bodyguard saves the victim', () => {
    const game = Game.cards(['werewolf', 'bodyguard', V, V, V])
    game.playNight([[0, kill(3)], [1, guard(3)]])
    expect(game.news().deaths).toEqual([])
    expect(game.state.log).toContainEqual({ kind: 'saved', night: 1, playerId: 3, by: 'bodyguard' })
  })

  it('bodyguard may save self', () => {
    const game = Game.cards(['werewolf', 'bodyguard', V, V, V])
    game.playNight([[0, kill(1)], [1, guard(1)]])
    expect(game.news().deaths).toEqual([])
  })

  it('priest blessing lasts until it stops one attack', () => {
    const game = Game.cards(['werewolf', 'priest', V, V, V, V, V])
    game.playNight([[0, kill(2)], [1, bless(4)]])
    expect(game.news().deaths).toEqual([{ playerId: 2, cause: 'wolves', role: null }])
    game.cont()
    game.vote(null)
    game.playNight([[0, kill(4)]])
    expect(game.news().deaths).toEqual([])
    expect(game.state.log).toContainEqual({ kind: 'saved', night: 2, playerId: 4, by: 'priest' })
    game.cont()
    game.vote(null)
    game.playNight([[0, kill(4)]])
    expect(game.news().deaths).toEqual([{ playerId: 4, cause: 'wolves', role: null }])
  })

  it('bodyguard save comes first and keeps the blessing', () => {
    const game = Game.cards(['werewolf', 'bodyguard', 'priest', V, V, V])
    game.playNight([[0, kill(3)], [1, guard(3)], [2, bless(3)]])
    expect(game.state.log.filter((e) => e.kind === 'saved')).toEqual([
      { kind: 'saved', night: 1, playerId: 3, by: 'bodyguard' },
    ])
    game.cont()
    game.vote(null)
    game.playNight([[0, kill(3)], [1, guard(4)]])
    expect(game.news().deaths).toEqual([])
    expect(game.state.log).toContainEqual({ kind: 'saved', night: 2, playerId: 3, by: 'priest' })
  })

  it('witch heal saves every victim', () => {
    const game = Game.cards(['werewolf', 'witch', V, V, V])
    game.playNight([[0, kill(3)]], [[1, witch(true)]])
    expect(game.news().deaths).toEqual([])
    expect(game.state.log).toContainEqual({ kind: 'saved', night: 1, playerId: 3, by: 'witch' })
  })

  it('witch heal is not logged for a victim the bodyguard saved', () => {
    const game = Game.cards(['werewolf', 'witch', 'bodyguard', V, V])
    game.playNight([[0, kill(3)], [2, guard(3)]], [[1, witch(true)]])
    expect(game.state.log.filter((e) => e.kind === 'saved')).toEqual([
      { kind: 'saved', night: 1, playerId: 3, by: 'bodyguard' },
    ])
  })

  it('poison kills through the bodyguard', () => {
    const game = Game.cards(['werewolf', 'witch', 'bodyguard', V, V, V])
    game.playNight([[0, kill(5)], [2, guard(3)]], [[1, witch(false, 3)]])
    expect(game.news().deaths).toEqual([
      { playerId: 3, cause: 'poison', role: null },
      { playerId: 5, cause: 'wolves', role: null },
    ])
  })

  it('heal and poison can be used the same night', () => {
    const game = Game.cards(['werewolf', 'witch', V, V, V, V])
    game.playNight([[0, kill(3)]], [[1, witch(true, 4)]])
    expect(game.news().deaths).toEqual([{ playerId: 4, cause: 'poison', role: null }])
  })
})

describe('effects on wolf targets', () => {
  it('Cursed turns into a Werewolf and joins the pack', () => {
    const game = Game.cards(['werewolf', 'cursed', 'seer', V, V, V])
    game.playNight([[0, kill(1)]])
    expect(game.news().deaths).toEqual([])
    expect(game.state.log).toContainEqual({ kind: 'converted', night: 1, playerId: 1 })
    expect(game.player(1)).toMatchObject({ role: 'werewolf', originalRole: 'cursed', alive: true })
    game.cont()
    game.vote(null)
    game.turn(kill(5))
    const cursed = game.view()
    expect(cursed.playerId).toBe(1)
    expect(cursed.allowed).toEqual(['wolfKill'])
    expect(cursed.info).toContainEqual({ kind: 'pack', playerIds: [0, 1] })
    game.turn(kill(5))
    game.begin()
    game.do({ type: 'act', input: { kind: 'seer', targetId: 1 } })
    expect(game.view().result).toEqual({ kind: 'isWolf', targetId: 1, isWolf: true })
  })

  it('a healed Cursed does not turn', () => {
    const game = Game.cards(['werewolf', 'cursed', 'witch', V, V, V])
    game.playNight([[0, kill(1)]], [[2, witch(true)]])
    expect(game.player(1)).toMatchObject({ role: 'cursed', alive: true })
    expect(game.state.log.some((e) => e.kind === 'converted')).toBe(false)
  })

  it('witch victims are listed before bodyguard protection', () => {
    const game = Game.cards(['werewolf', 'werewolf', 'witch', 'cursed', 'toughGuy', 'bodyguard', V, V])
    const view = game.until(2, { lap: 2, acts: [['pack', kill(3)], [5, guard(3)]] })
    expect(view.info).toContainEqual({ kind: 'witchVictims', playerIds: [3], canHeal: true, canPoison: true })
  })

  it('Tough Guy survives the attack and dies at the end of the next night', () => {
    const game = Game.cards(['werewolf', 'toughGuy', V, V, V, V])
    game.playNight([[0, kill(1)]])
    expect(game.news().deaths).toEqual([])
    expect(game.player(1).alive).toBe(true)
    game.cont()
    game.vote(null)
    game.playNight([[0, kill(5)]])
    expect(game.news().deaths).toEqual([
      { playerId: 1, cause: 'toughGuy', role: null },
      { playerId: 5, cause: 'wolves', role: null },
    ])
  })

  it('Diseased dies and the wolves cannot hunt the next night', () => {
    const game = Game.cards(['werewolf', 'diseased', V, V, V, V])
    game.playNight([[0, kill(1)]])
    expect(game.news()).toMatchObject({
      deaths: [{ playerId: 1, cause: 'wolves', role: null }],
      wolvesCannotHuntTonight: true,
    })
    game.cont()
    game.vote(null)
    const view = game.view()
    expect(view.allowed).toEqual(['cover'])
    expect(view.info).toContainEqual({ kind: 'wolvesCannotHunt' })
    game.playNight()
    expect(game.news().deaths).toEqual([])
    game.cont()
    game.vote(null)
    expect(game.view().allowed).toEqual(['wolfKill'])
  })

  it('a dead Wolf Cub gives two kills the next night only', () => {
    const game = Game.cards(['werewolf', 'wolfCub', V, V, V, V, V, V])
    game.playNight([['pack', kill(7)]])
    game.cont()
    game.vote(1)
    const view = game.view()
    expect(view.info).toContainEqual({ kind: 'wolfKillCount', count: 2 })
    game.begin()
    expect(game.act(kill(5)).ok).toBe(false)
    expect(game.act(kill(5, 5)).ok).toBe(false)
    game.do({ type: 'act', input: { kind: 'wolfKill', targetIds: [5, 6] } })
    game.finish()
    game.playNight()
    expect(game.news().deaths).toEqual([
      { playerId: 5, cause: 'wolves', role: null },
      { playerId: 6, cause: 'wolves', role: null },
    ])
    game.cont()
    game.vote(null)
    expect(game.view().info).toContainEqual({ kind: 'wolfKillCount', count: 1 })
  })

  it('a poisoned Wolf Cub also gives two kills', () => {
    const game = Game.cards(['werewolf', 'wolfCub', 'witch', V, V, V, V, V])
    game.playNight([['pack', kill(7)]], [[2, witch(false, 1)]])
    game.cont()
    game.vote(null)
    expect(game.view().info).toContainEqual({ kind: 'wolfKillCount', count: 2 })
  })

  it('Old Man dies at the end of night pack size + 1', () => {
    const game = Game.cards(['werewolf', 'oldMan', V, V, V, V, V])
    game.nextNight([[0, kill(6)]])
    game.playNight([[0, kill(5)]])
    expect(game.news().deaths).toEqual([
      { playerId: 1, cause: 'oldMan', role: null },
      { playerId: 5, cause: 'wolves', role: null },
    ])
  })

  it('Old Man counts Wolf Cub and Lone Wolf in the pack', () => {
    const game = Game.cards(['werewolf', 'wolfCub', 'oldMan', V, V, V, V, V, V, V])
    game.nextNight([['pack', kill(9)]])
    game.playNight([['pack', kill(8)]])
    expect(game.player(2).alive).toBe(true)
    game.cont()
    game.vote(null)
    game.playNight([['pack', kill(7)]])
    expect(game.news().deaths).toContainEqual({ playerId: 2, cause: 'oldMan', role: null })
  })

  it('Ghost dies at the end of Night 1', () => {
    const game = Game.cards(['werewolf', 'ghost', V, V, V, V])
    game.playNight([[0, kill(5)]])
    expect(game.news().deaths).toEqual([
      { playerId: 1, cause: 'ghost', role: null },
      { playerId: 5, cause: 'wolves', role: null },
    ])
  })
})

describe('chain deaths and role changes', () => {
  it('a dead lover takes the partner along', () => {
    const game = Game.cards(['werewolf', 'cupid', V, V, V, V], { lovers: [3, 4] })
    game.playNight([[0, kill(4)]])
    expect(game.news().deaths).toEqual([
      { playerId: 3, cause: 'lover', role: null },
      { playerId: 4, cause: 'wolves', role: null },
    ])
  })

  it('a voted lover takes the partner along', () => {
    const game = Game.cards(['werewolf', 'cupid', V, V, V, V, V], { lovers: [3, 4] })
    game.playNight([[0, kill(6)]])
    game.cont()
    game.vote(3)
    expect(game.player(4).alive).toBe(false)
    expect(game.state.log).toContainEqual({ kind: 'death', night: null, day: 1, death: { playerId: 3, cause: 'vote', role: null } })
    expect(game.deaths()).toContainEqual([4, 'lover'])
  })

  it('Apprentice Seer becomes the Seer when the Seer dies', () => {
    const game = Game.cards(['werewolf', 'seer', 'apprenticeSeer', 'sorceress', V, V])
    game.playNight([[0, kill(1)]])
    expect(game.state.log).toContainEqual({ kind: 'roleChange', playerId: 2, from: 'apprenticeSeer', to: 'seer' })
    expect(game.player(2).role).toBe('seer')
    game.cont()
    game.vote(null)
    game.turn(kill(5))
    expect(game.view().allowed).toEqual(['seer'])
    game.turn(see(0))
    game.begin()
    game.do({ type: 'act', input: { kind: 'sorceress', targetId: 2 } })
    expect(game.view().result).toEqual({ kind: 'isSeer', targetId: 2, isSeer: true })
  })

  it('Sorceress does not see an unpromoted Apprentice Seer as the Seer', () => {
    const game = Game.cards(['sorceress', 'seer', 'apprenticeSeer', 'werewolf', V])
    game.begin()
    game.do({ type: 'act', input: { kind: 'sorceress', targetId: 2 } })
    expect(game.view().result).toEqual({ kind: 'isSeer', targetId: 2, isSeer: false })
  })

  it('Doppelgänger becomes a wolf when its pick dies', () => {
    const game = Game.cards(['werewolf', 'werewolf', 'doppelganger', 'witch', V, V, V])
    game.playNight([['pack', kill(4)], [2, dopp(0)]], [[3, witch(false, 0)]])
    expect(game.state.log).toContainEqual({ kind: 'roleChange', playerId: 2, from: 'doppelganger', to: 'werewolf' })
    expect(game.player(2).role).toBe('werewolf')
    game.cont()
    game.vote(null)
    game.turn(kill(5))
    const view = game.view()
    expect(view.playerId).toBe(2)
    expect(view.allowed).toEqual(['wolfKill'])
    expect(view.info).toContainEqual({ kind: 'becameRole', role: 'werewolf' })
    expect(view.info).toContainEqual({ kind: 'pack', playerIds: [1, 2] })
  })

  it('the Seer sees a wolf Doppelgänger as a wolf', () => {
    const game = Game.cards(['seer', 'werewolf', 'werewolf', 'doppelganger', 'witch', V, V, V])
    game.playNight([['pack', kill(5)], [3, dopp(1)]], [[4, witch(false, 1)]])
    game.cont()
    game.vote(null)
    game.begin()
    game.do({ type: 'act', input: { kind: 'seer', targetId: 3 } })
    expect(game.view().result).toEqual({ kind: 'isWolf', targetId: 3, isWolf: true })
  })
})

describe('day', () => {
  const deck: RoleId[] = ['werewolf', 'troublemaker', 'prince', 'tanner', 'hunter', V, V, V]

  it('continue starts the day with the timer and one elimination', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(7)]])
    game.do({ type: 'continue', now: 50_000 })
    expect(game.state.phase).toEqual({ kind: 'day', day: 1, eliminationsLeft: 1, endsAt: 230_000 })
  })

  it('uses the day timer setting', () => {
    const game = Game.cards(deck, { settings: { dayTimerSeconds: 45 } })
    game.playNight([[0, kill(7)]])
    game.do({ type: 'continue', now: 1000 })
    expect(game.state.phase).toMatchObject({ endsAt: 46_000 })
  })

  it('Troublemaker gives two eliminations the next day', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(7)], [1, trouble(true)]])
    game.cont()
    expect(game.state.phase).toMatchObject({ kind: 'day', eliminationsLeft: 2 })
    game.vote(5)
    expect(game.state.phase).toMatchObject({ kind: 'day', eliminationsLeft: 1 })
    game.vote(null)
    expect(game.state.phase).toEqual({ kind: 'night', night: 2, lap: 1, seat: 0 })
  })

  it('voting nobody ends the day and starts the next night', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(7)]])
    game.cont()
    game.vote(null)
    expect(game.state.phase).toEqual({ kind: 'night', night: 2, lap: 1, seat: 0 })
    expect(game.view().night).toBe(2)
  })

  it('voting a player out kills them', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(7)]])
    game.cont()
    game.vote(5)
    expect(game.player(5).alive).toBe(false)
    expect(game.deaths()).toContainEqual([5, 'vote'])
    expect(game.state.phase).toMatchObject({ kind: 'night', night: 2 })
  })

  it('voting a dead player is invalidTarget', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(7)]])
    game.cont()
    expect(game.try({ type: 'voteOut', playerId: 7, now: game.now })).toEqual({ ok: false, error: 'invalidTarget' })
  })

  it('a silenced or sent away player may still be voted out', () => {
    const game = Game.cards(['werewolf', 'oldHag', 'spellcaster', V, V, V, V])
    game.playNight([[0, kill(6)], [1, hag(3)], [2, spell(4)]])
    game.cont()
    game.vote(3)
    expect(game.player(3).alive).toBe(false)
  })

  it('Prince survives the first vote and is revealed', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(7)]])
    game.cont()
    game.vote(2)
    expect(game.state.phase).toEqual({ kind: 'princeSaved', princeId: 2 })
    expect(game.player(2)).toMatchObject({ alive: true, revealed: true })
    game.cont()
    expect(game.state.phase).toMatchObject({ kind: 'night', night: 2 })
    game.playNight([[0, kill(6)]])
    game.cont()
    game.vote(2)
    expect(game.player(2).alive).toBe(false)
  })

  it('Prince saved with an elimination left returns to the day', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(7)], [1, trouble(true)]])
    game.cont()
    game.vote(2)
    game.cont()
    expect(game.state.phase).toMatchObject({ kind: 'day', eliminationsLeft: 1 })
  })

  it('Tanner voted out wins alone at once', () => {
    const game = Game.cards(deck)
    game.playNight([[0, kill(7)], [1, trouble(true)]])
    game.cont()
    game.vote(3)
    expect(game.result()).toEqual({ winner: 'tanner', winningPlayerIds: [3], sideWinnerIds: [] })
  })
})

describe('hunter', () => {
  const deck: RoleId[] = ['werewolf', 'hunter', 'cupid', V, V, V, V]

  it('a Hunter killed at night shoots after the morning', () => {
    const game = Game.cards(deck, { lovers: [5, 6] })
    game.playNight([[0, kill(1)]])
    game.cont()
    expect(game.state.phase).toEqual({ kind: 'hunter', hunterId: 1, then: 'day' })
    expect(game.try({ type: 'hunterShoot', targetId: 1, now: game.now })).toEqual({ ok: false, error: 'invalidTarget' })
    game.shoot(3)
    expect(game.deaths()).toContainEqual([3, 'hunter'])
    expect(game.state.phase).toMatchObject({ kind: 'day', eliminationsLeft: 1 })
  })

  it('a Hunter who lets the time run out takes nobody down', () => {
    const game = Game.cards(deck, { lovers: [5, 6] })
    game.playNight([[0, kill(1)]])
    game.cont()
    game.do({ type: 'hunterShoot', targetId: null, now: game.now })
    expect(game.deaths()).toEqual([[1, 'wolves']])
    expect(game.state.phase).toMatchObject({ kind: 'day', eliminationsLeft: 1 })
  })

  it('a Hunter voted out shoots before the win check, so the village can still win', () => {
    const game = Game.cards(['werewolf', 'hunter', V, V, V, V])
    game.playNight([[0, kill(2)]])
    game.cont()
    game.vote(3)
    game.playNight([[0, kill(4)]])
    game.cont()
    game.vote(1)
    expect(game.state.phase).toEqual({ kind: 'hunter', hunterId: 1, then: 'afterVote' })
    game.shoot(0)
    expect(game.result()).toMatchObject({ winner: 'village' })
  })

  it('a Hunter killed at night shoots before the win check', () => {
    const game = Game.cards(['werewolf', 'hunter', V, V, V])
    game.playNight([[0, kill(2)]])
    game.cont()
    game.vote(3)
    game.playNight([[0, kill(1)]])
    expect(game.state.phase.kind).toBe('morning')
    game.cont()
    game.shoot(0)
    expect(game.result()).toMatchObject({ winner: 'village' })
  })

  it('a hunter shot on a lover takes the partner along', () => {
    const game = Game.cards(deck, { lovers: [5, 6] })
    game.playNight([[0, kill(1)]])
    game.cont()
    game.shoot(5)
    expect(game.deaths()).toEqual(expect.arrayContaining([[5, 'hunter'], [6, 'lover']]))
  })

  it('a Hunter voted out shoots, then the night starts', () => {
    const game = Game.cards(deck, { lovers: [3, 4] })
    game.playNight([[0, kill(6)]])
    game.cont()
    game.vote(1)
    expect(game.state.phase).toMatchObject({ kind: 'hunter', hunterId: 1 })
    expect(game.player(1).revealed).toBe(true)
    game.shoot(5)
    expect(game.state.phase).toMatchObject({ kind: 'night', night: 2, lap: 1, seat: 0 })
  })

  it('a Hunter who dies as a lover shoots', () => {
    const game = Game.cards(deck, { lovers: [1, 4] })
    game.playNight([[0, kill(4)]])
    expect(game.news().deaths).toEqual([
      { playerId: 1, cause: 'lover', role: 'hunter' },
      { playerId: 4, cause: 'wolves', role: null },
    ])
    game.cont()
    expect(game.state.phase).toMatchObject({ kind: 'hunter', hunterId: 1 })
    game.shoot(0)
    expect(game.result().winner).toBe('village')
  })
})

describe('tie-break', () => {
  const tieDeck: RoleId[] = ['werewolf', 'seer', V, V, V, V]

  function dayOne(seed: number): Game {
    const game = Game.cards(tieDeck, { seed })
    game.playNight([[0, kill(5)]])
    game.cont()
    return game
  }

  it('picks one tied player with the seed, logs it and votes them out', () => {
    const picks = new Set<number>()
    for (let seed = 1; seed <= 40; seed++) {
      const game = dayOne(seed)
      game.do({ type: 'voteTie', playerIds: [3, 2], now: game.now })
      const entry = game.state.log.find((e) => e.kind === 'tieBreak')
      expect(entry).toMatchObject({ kind: 'tieBreak', day: 1, playerIds: [2, 3] })
      const picked = entry?.kind === 'tieBreak' ? entry.picked : -1
      expect(game.state.players[picked].alive).toBe(false)
      picks.add(picked)
      const again = dayOne(seed)
      again.do({ type: 'voteTie', playerIds: [3, 2], now: again.now })
      expect(again.state.log).toEqual(game.state.log)
    }
    expect([...picks].sort()).toEqual([2, 3])
  })

  it('needs at least two living players', () => {
    const game = dayOne(1)
    expect(game.try({ type: 'voteTie', playerIds: [2], now: game.now })).toEqual({ ok: false, error: 'invalidTarget' })
    expect(game.try({ type: 'voteTie', playerIds: [2, 5], now: game.now })).toEqual({ ok: false, error: 'invalidTarget' })
  })
})
