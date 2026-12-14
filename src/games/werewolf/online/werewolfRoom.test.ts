import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../engine/engine'
import type { RoleId } from '../engine/types'
import { initialDraft, MIN_NIGHT_SECONDS, parseDraft, werewolfRoom } from './werewolfRoom'
import type { WerewolfDraft, WerewolfMatch, WerewolfView } from './werewolfRoom'

const SEATS = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay'].map((name, i) => ({ id: `m${i}`, name }))
const DECK: RoleId[] = ['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']

function draft(patch: Partial<WerewolfDraft> = {}): WerewolfDraft {
  return { ...initialDraft(), deck: DECK, ...patch }
}

function act(match: WerewolfMatch, memberId: string, action: unknown): WerewolfMatch {
  const result = werewolfRoom.act(match, memberId, action)
  if (!result.ok) throw new Error(`rejected ${JSON.stringify(action)}`)
  return result.state
}

function view(match: WerewolfMatch, memberId: string): WerewolfView {
  return werewolfRoom.view(match, memberId) as WerewolfView
}

describe('parseDraft', () => {
  it('starts with no cards, phone voting and a 15 s night', () => {
    expect(initialDraft()).toEqual({ deck: [], settings: DEFAULT_SETTINGS, dealMode: 'app', voting: 'phones', minNightSeconds: 15 })
  })

  it('accepts a valid draft and sorts the deck', () => {
    expect(parseDraft({ ...draft(), deck: ['villager', 'werewolf'] })?.deck).toEqual(['villager', 'werewolf'])
  })

  it('keeps numbers in range', () => {
    expect(parseDraft({ ...draft(), minNightSeconds: 1 })?.minNightSeconds).toBe(MIN_NIGHT_SECONDS.min)
    expect(parseDraft({ ...draft(), minNightSeconds: 999 })?.minNightSeconds).toBe(MIN_NIGHT_SECONDS.max)
    expect(parseDraft({ ...draft(), settings: { ...DEFAULT_SETTINGS, dayTimerSeconds: 5 } })?.settings.dayTimerSeconds).toBe(30)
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
    expect(view(match, 'm0')).toEqual({ stage: 'dealt', role: match.game.players[0].role })
  })

  it('refuses card picks, strangers and nonsense', () => {
    const match = start()
    expect(werewolfRoom.act(match, 'm0', { type: 'draw', role: 'seer' })).toEqual({ ok: false })
    expect(werewolfRoom.act(match, 'stranger', { type: 'seen' })).toEqual({ ok: false })
    expect(werewolfRoom.act(match, 'm0', { type: 'dance' })).toEqual({ ok: false })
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
    expect(view(match, 'm1')).toEqual({ stage: 'dealt', role: 'werewolf' })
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
    expect(werewolfRoom.act(start(), 'm0', { type: 'draw', role: 'witch' })).toEqual({ ok: false })
  })
})
