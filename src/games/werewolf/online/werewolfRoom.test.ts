import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../engine/engine'
import type { RoleId } from '../engine/types'
import { initialDraft, MIN_NIGHT_SECONDS, NIGHT_TIMER_SECONDS, parseDraft, werewolfRoom } from './werewolfRoom'
import type { NightView, WerewolfDraft, WerewolfMatch, WerewolfView } from './werewolfRoom'

const SEATS = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay'].map((name, i) => ({ id: `m${i}`, name }))
const DECK: RoleId[] = ['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']

function draft(patch: Partial<WerewolfDraft> = {}): WerewolfDraft {
  return { ...initialDraft(), deck: DECK, ...patch }
}

function act(match: WerewolfMatch, memberId: string, action: unknown, now = 0): WerewolfMatch {
  const result = werewolfRoom.act(match, memberId, action, now)
  if (!result.ok) throw new Error(`rejected ${JSON.stringify(action)}`)
  return result.state
}

function view(match: WerewolfMatch, memberId: string, now = 0): WerewolfView {
  return werewolfRoom.view(match, memberId, now) as WerewolfView
}

describe('parseDraft', () => {
  it('starts with no cards, phone voting, a 15 s night and a 90 s night timer', () => {
    expect(initialDraft()).toEqual({ deck: [], settings: DEFAULT_SETTINGS, dealMode: 'app', voting: 'phones', minNightSeconds: 15, nightTimerSeconds: 90 })
  })

  it('accepts a valid draft and sorts the deck', () => {
    expect(parseDraft({ ...draft(), deck: ['villager', 'werewolf'] })?.deck).toEqual(['villager', 'werewolf'])
  })

  it('keeps numbers in range', () => {
    expect(parseDraft({ ...draft(), minNightSeconds: 1 })?.minNightSeconds).toBe(MIN_NIGHT_SECONDS.min)
    expect(parseDraft({ ...draft(), minNightSeconds: 999 })?.minNightSeconds).toBe(MIN_NIGHT_SECONDS.max)
    expect(parseDraft({ ...draft(), settings: { ...DEFAULT_SETTINGS, dayTimerSeconds: 5 } })?.settings.dayTimerSeconds).toBe(30)
    expect(parseDraft({ ...draft(), nightTimerSeconds: 1 })?.nightTimerSeconds).toBe(NIGHT_TIMER_SECONDS.min)
    expect(parseDraft({ ...draft(), nightTimerSeconds: 999 })?.nightTimerSeconds).toBe(NIGHT_TIMER_SECONDS.max)
  })

  it('never lets the night timer be shorter than the minimum night', () => {
    expect(parseDraft({ ...draft(), minNightSeconds: 100, nightTimerSeconds: 40 })?.nightTimerSeconds).toBe(100)
  })

  it('rejects unknown roles, oversized decks and bad options', () => {
    expect(parseDraft({ ...draft(), deck: ['dragon'] })).toBeNull()
    expect(parseDraft({ ...draft(), deck: Array.from({ length: 21 }, () => 'villager') })).toBeNull()
    expect(parseDraft({ ...draft(), voting: 'shout' })).toBeNull()
    expect(parseDraft({ ...draft(), dealMode: 'mail' })).toBeNull()
    expect(parseDraft({ ...draft(), settings: { ...DEFAULT_SETTINGS, readAloud: 'yes' } })).toBeNull()
    expect(parseDraft('nope')).toBeNull()
  })
})

describe('canStart', () => {
  it('needs a deck that fits the seats and has a wolf', () => {
    expect(werewolfRoom.canStart(draft(), SEATS)).toBe(true)
    expect(werewolfRoom.canStart(draft(), SEATS.slice(0, 5))).toBe(false)
    expect(werewolfRoom.canStart(draft({ deck: ['seer', 'villager', 'villager', 'villager', 'villager', 'villager'] }), SEATS)).toBe(false)
  })
})

describe('app deal', () => {
  const start = () => werewolfRoom.start(draft(), SEATS, 42)

  it('seats players in lobby order and keeps the room options', () => {
    const match = start()
    expect(match.game.players.map((p) => p.name)).toEqual(SEATS.map((s) => s.name))
    expect(match).toMatchObject({ voting: 'phones', minNightSeconds: 15 })
  })

  it('shows each phone only its own role', () => {
    const match = start()
    SEATS.forEach((seat, index) => {
      const own = view(match, seat.id)
      expect(own).toMatchObject({ stage: 'deal', mode: 'app', role: match.game.players[index].role, seen: false, waiting: 6 })
      expect(Object.keys(own).sort()).toEqual(['mode', 'role', 'seen', 'stage', 'waiting'])
    })
  })

  it('gives watchers no role', () => {
    expect(view(start(), 'watcher')).toMatchObject({ role: null })
  })

  it('counts down as players see their roles, then finishes the deal', () => {
    let match = start()
    match = act(match, 'm2', { type: 'seen' })
    expect(view(match, 'm2')).toMatchObject({ seen: true, waiting: 5 })
    expect(view(match, 'm0')).toMatchObject({ seen: false, waiting: 5 })
    for (const seat of SEATS) match = act(match, seat.id, { type: 'seen' })
    expect(match.game.phase.kind).toBe('night')
    expect(view(match, 'm0')).toMatchObject({ stage: 'night', night: 1, role: match.game.players[0].role })
  })

  it('refuses card picks, strangers and nonsense', () => {
    const match = start()
    expect(werewolfRoom.act(match, 'm0', { type: 'draw', role: 'seer' }, 0)).toEqual({ ok: false })
    expect(werewolfRoom.act(match, 'stranger', { type: 'seen' }, 0)).toEqual({ ok: false })
    expect(werewolfRoom.act(match, 'm0', { type: 'dance' }, 0)).toEqual({ ok: false })
  })
})

describe('real cards deal', () => {
  const start = () => werewolfRoom.start(draft({ dealMode: 'cards' }), SEATS, 42)

  function drawAll(match: WerewolfMatch, roles: RoleId[]): WerewolfMatch {
    return roles.reduce((current, role, seat) => act(current, `m${seat}`, { type: 'draw', role }), match)
  }

  it('offers each distinct deck role once', () => {
    expect(view(start(), 'm0')).toMatchObject({ stage: 'deal', mode: 'cards', options: ['villager', 'seer', 'werewolf'], picked: null, waiting: 6 })
  })

  it('lets a player change their pick before everyone is done', () => {
    let match = act(start(), 'm0', { type: 'draw', role: 'seer' })
    match = act(match, 'm0', { type: 'draw', role: 'villager' })
    expect(view(match, 'm0')).toMatchObject({ picked: 'villager', waiting: 5 })
  })

  it('uses the drawn cards as roles once they match the deck', () => {
    const match = drawAll(start(), ['villager', 'werewolf', 'villager', 'seer', 'villager', 'villager'])
    expect(match.game.phase.kind).toBe('night')
    expect(match.game.players.map((p) => p.role)).toEqual(['villager', 'werewolf', 'villager', 'seer', 'villager', 'villager'])
    expect(view(match, 'm1')).toMatchObject({ stage: 'night', role: 'werewolf' })
  })

  it('makes everyone pick again on a mismatch, without naming anyone', () => {
    const match = drawAll(start(), ['villager', 'villager', 'villager', 'villager', 'villager', 'villager'])
    expect(match.game.phase.kind).toBe('deal')
    for (const seat of SEATS) {
      const own = view(match, seat.id)
      expect(own).toMatchObject({ picked: null, waiting: 6, mismatchRound: 1 })
      expect(JSON.stringify(own)).not.toMatch(/Ann|Ben|Cal|Dee|Eve|Fay|m\d/)
    }
  })

  it('refuses a card that is not in the deck', () => {
    expect(werewolfRoom.act(start(), 'm0', { type: 'draw', role: 'witch' }, 0)).toEqual({ ok: false })
  })
})

describe('night on every phone', () => {
  const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus']
  const CLASSIC: RoleId[] = ['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']
  const PACK: RoleId[] = ['werewolf', 'werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']

  function nightWith(roles: RoleId[]): WerewolfMatch {
    const seats = roles.map((_, i) => ({ id: `m${i}`, name: NAMES[i] }))
    const start = werewolfRoom.start(draft({ deck: roles, dealMode: 'cards' }), seats, 7)
    return roles.reduce((match, role, i) => act(match, `m${i}`, { type: 'draw', role }), start)
  }

  const night = (input: unknown) => ({ type: 'night', input })
  const nightOf = (match: WerewolfMatch, id: string, now = 0) => view(match, id, now) as NightView
  const tick = (match: WerewolfMatch, now: number) => werewolfRoom.tick(match, now)
  const deaths = (match: WerewolfMatch) => (match.game.phase.kind === 'morning' ? match.game.phase.news.deaths.map((d) => d.playerId) : null)

  it('gives everyone a turn at once, under one clock', () => {
    const match = nightWith(CLASSIC)
    expect(nightOf(match, 'm0')).toMatchObject({ stage: 'night', night: 1, endsAt: 90_000, acted: false })
    expect(nightOf(match, 'm0').turn?.allowed).toEqual(['wolfKill'])
    expect(nightOf(match, 'm1').turn?.allowed).toEqual(['seer'])
    expect(nightOf(match, 'm2').turn?.allowed).toEqual(['cover'])
    expect(werewolfRoom.wake(match, 0)).toBe(15_000)
  })

  it('shows the Seer the answer at once, on their phone only', () => {
    const match = act(nightWith(CLASSIC), 'm1', night({ kind: 'seer', targetId: 0 }), 1000)
    expect(nightOf(match, 'm1', 1000)).toMatchObject({ turn: null, acted: true, result: { kind: 'isWolf', targetId: 0, isWolf: true } })
    expect(JSON.stringify(nightOf(match, 'm2', 1000))).not.toContain('isWolf')
  })

  it('refuses a second tap, a bad target, a malformed input and a tap after the timer', () => {
    const match = act(nightWith(CLASSIC), 'm2', night({ kind: 'cover', targetId: 0 }))
    expect(werewolfRoom.act(match, 'm2', night({ kind: 'cover', targetId: 1 }), 0)).toEqual({ ok: false })
    expect(werewolfRoom.act(match, 'm3', night({ kind: 'cover', targetId: 3 }), 0)).toEqual({ ok: false })
    expect(werewolfRoom.act(match, 'm3', night({ kind: 'seer', targetId: 0 }), 0)).toEqual({ ok: false })
    expect(werewolfRoom.act(match, 'm3', night({ kind: 'cover', targetId: 'Ann' }), 0)).toEqual({ ok: false })
    expect(werewolfRoom.act(match, 'm3', night({ kind: 'cover', targetId: 0 }), 90_000)).toEqual({ ok: false })
  })

  it('ends once everyone is done and the minimum night has passed', () => {
    let match = nightWith(CLASSIC)
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [2] }), 1000)
    match = act(match, 'm1', night({ kind: 'seer', targetId: 0 }), 1000)
    for (const id of ['m2', 'm3', 'm4', 'm5']) match = act(match, id, night({ kind: 'cover', targetId: 0 }), 1000)
    match = tick(match, 4000)
    expect(match.game.phase.kind).toBe('night')
    expect(nightOf(match, 'm0', 4000)).toMatchObject({ turn: null, acted: true, lockAt: null })
    match = tick(match, 15_000)
    expect(deaths(match)).toEqual([2])
    expect(view(match, 'm3', 15_000)).toEqual({ stage: 'nightOver', role: 'villager' })
  })

  it('skips anyone still acting when the timer runs out, and no wolf pick means no kill', () => {
    const match = tick(nightWith(CLASSIC), 90_000)
    expect(deaths(match)).toEqual([])
  })

  it('shows wolves each other’s picks live and locks 3 s after they agree', () => {
    let match = nightWith(PACK)
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [3] }), 1000)
    expect(nightOf(match, 'm1', 1000).turn?.info).toContainEqual({ kind: 'wolfTaps', taps: [{ playerId: 0, targetIds: [3] }] })
    expect(JSON.stringify(nightOf(match, 'm3', 1000))).not.toContain('wolfTaps')

    match = act(match, 'm1', night({ kind: 'wolfKill', targetIds: [4] }), 1500)
    expect(nightOf(match, 'm0', 1500).lockAt).toBeNull()
    match = act(match, 'm1', night({ kind: 'wolfKill', targetIds: [3], note: { kind: 'preset', preset: 'kill', targetId: 3 } }), 2000)
    expect(nightOf(match, 'm0', 2000).lockAt).toBe(5000)
    expect(nightOf(match, 'm0', 2000).turn?.info).toContainEqual({ kind: 'wolfNotes', notes: [{ playerId: 1, note: { kind: 'preset', preset: 'kill', targetId: 3 } }] })

    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [4] }), 3000)
    expect(nightOf(match, 'm0', 3000).lockAt).toBeNull()
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [3] }), 3500)
    expect(nightOf(match, 'm0', 3500).lockAt).toBe(6500)

    match = tick(match, 6500)
    expect(nightOf(match, 'm0', 6500)).toMatchObject({ turn: null, acted: true })
    expect(werewolfRoom.act(match, 'm0', night({ kind: 'wolfKill', targetIds: [4] }), 7000)).toEqual({ ok: false })
  })

  it('kills one of a split pack’s picks when the timer runs out', () => {
    let match = nightWith(PACK)
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [3] }), 1000)
    match = act(match, 'm1', night({ kind: 'wolfKill', targetIds: [4] }), 1000)
    const dead = deaths(tick(match, 90_000))
    expect(dead).toHaveLength(1)
    expect([3, 4]).toContain(dead![0])
  })

  it('tells Cupid’s lovers straight away, even after they have acted', () => {
    let match = nightWith(['werewolf', 'cupid', 'villager', 'villager', 'villager', 'villager'])
    match = act(match, 'm2', night({ kind: 'cover', targetId: 0 }), 500)
    match = act(match, 'm1', night({ kind: 'cupid', targetIds: [2, 3] }), 1000)
    expect(nightOf(match, 'm2', 1000).news).toEqual([{ kind: 'lover', playerId: 3 }])
    expect(nightOf(match, 'm3', 1000).turn?.info).toContainEqual({ kind: 'lover', playerId: 2 })
    expect(nightOf(match, 'm4', 1000).news).toEqual([])
  })

  it('opens the Witch’s choice once the wolves lock, on the Witch’s phone only', () => {
    let match = nightWith(['werewolf', 'witch', 'villager', 'villager', 'villager', 'villager'])
    expect(nightOf(match, 'm2').endsAt).toBe(120_000)
    match = act(match, 'm1', night({ kind: 'cover', targetId: 0 }), 500)
    expect(nightOf(match, 'm1', 500)).toMatchObject({ acted: true, witch: null })
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [2] }), 1000)
    match = tick(match, 4000)

    const witch = nightOf(match, 'm1', 4000).witch
    expect(witch?.endsAt).toBe(34_000)
    expect(witch?.turn.info).toEqual([{ kind: 'witchVictims', playerIds: [2] }])
    expect(nightOf(match, 'm2', 4000).witch).toBeNull()

    match = act(match, 'm1', night({ kind: 'witch', heal: true, poisonTargetId: null }), 5000)
    expect(nightOf(match, 'm1', 5000).witch).toBeNull()
    for (const id of ['m2', 'm3', 'm4', 'm5']) match = act(match, id, night({ kind: 'cover', targetId: 0 }), 5000)
    match = tick(match, 15_000)
    expect(deaths(match)).toEqual([])
  })

  it('shows watchers the night with no role and no turn', () => {
    expect(nightOf(nightWith(CLASSIC), 'watcher')).toMatchObject({ role: null, turn: null, acted: false, result: null })
  })
})
