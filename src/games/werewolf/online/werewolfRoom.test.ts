import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../engine/engine'
import type { RoleId } from '../engine/types'
import { HUNTER_MS, initialDraft, MIN_NIGHT_SECONDS, MORNING_AUTO_MS, NIGHT_TIMER_SECONDS, parseDraft, werewolfRoom } from './werewolfRoom'
import type { DayView, HunterView, MorningView, NightView, OverView, VerdictView, WerewolfDraft, WerewolfMatch, WerewolfView } from './werewolfRoom'
import { decide } from './dayVote'

const SEATS = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay'].map((name, i) => ({ id: `m${i}`, name }))
const DECK: RoleId[] = ['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']

function draft(patch: Partial<WerewolfDraft> = {}): WerewolfDraft {
  return { ...initialDraft(), deck: DECK, ...patch }
}

const HOST = 'm0'

function tryAct(match: WerewolfMatch, memberId: string, action: unknown, now = 0) {
  return werewolfRoom.act(match, memberId, action, now, HOST)
}

function act(match: WerewolfMatch, memberId: string, action: unknown, now = 0): WerewolfMatch {
  const result = tryAct(match, memberId, action, now)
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
    expect(tryAct(match, 'm0', { type: 'draw', role: 'seer' }, 0)).toEqual({ ok: false })
    expect(tryAct(match, 'stranger', { type: 'seen' }, 0)).toEqual({ ok: false })
    expect(tryAct(match, 'm0', { type: 'dance' }, 0)).toEqual({ ok: false })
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
    expect(tryAct(start(), 'm0', { type: 'draw', role: 'witch' }, 0)).toEqual({ ok: false })
  })
})

describe('night on every phone', () => {
  const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus']
  const CLASSIC: RoleId[] = ['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']
  const PACK: RoleId[] = ['werewolf', 'werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']

  function nightWith(roles: RoleId[], lovers?: [number, number]): WerewolfMatch {
    const seats = roles.map((_, i) => ({ id: `m${i}`, name: NAMES[i] }))
    const start = werewolfRoom.start(draft({ deck: roles, dealMode: 'cards' }), seats, 7)
    return roles.reduce((match, role, i) => act(match, `m${i}`, role === 'cupid' ? { type: 'draw', role, lovers } : { type: 'draw', role }), start)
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
    expect(tryAct(match, 'm2', night({ kind: 'cover', targetId: 1 }), 0)).toEqual({ ok: false })
    expect(tryAct(match, 'm3', night({ kind: 'cover', targetId: 3 }), 0)).toEqual({ ok: false })
    expect(tryAct(match, 'm3', night({ kind: 'seer', targetId: 0 }), 0)).toEqual({ ok: false })
    expect(tryAct(match, 'm3', night({ kind: 'cover', targetId: 'Ann' }), 0)).toEqual({ ok: false })
    expect(tryAct(match, 'm3', night({ kind: 'cover', targetId: 0 }), 90_000)).toEqual({ ok: false })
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
    expect(view(match, 'm3', 15_000)).toMatchObject({ stage: 'morning', role: 'villager', alive: true, autoAt: 30_000 })
    expect(view(match, 'm2', 15_000)).toMatchObject({ stage: 'morning', alive: false })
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
    expect(nightOf(match, 'm0', 2000).turn?.info.some((info) => info.kind === 'wolfNotes')).toBe(false)

    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [4] }), 3000)
    expect(nightOf(match, 'm0', 3000).lockAt).toBeNull()
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [3] }), 3500)
    expect(nightOf(match, 'm0', 3500).lockAt).toBe(6500)

    match = tick(match, 6500)
    expect(nightOf(match, 'm0', 6500)).toMatchObject({ turn: null, acted: true })
    expect(tryAct(match, 'm0', night({ kind: 'wolfKill', targetIds: [4] }), 7000)).toEqual({ ok: false })
  })

  it('kills one of a split pack’s picks when the timer runs out', () => {
    let match = nightWith(PACK)
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [3] }), 1000)
    match = act(match, 'm1', night({ kind: 'wolfKill', targetIds: [4] }), 1000)
    const dead = deaths(tick(match, 90_000))
    expect(dead).toHaveLength(1)
    expect([3, 4]).toContain(dead![0])
  })

  it('has Cupid link at the deal, so the lovers know before anyone acts on Night 1', () => {
    const deck: RoleId[] = ['werewolf', 'cupid', 'villager', 'villager', 'villager', 'villager']
    const seats = deck.map((_, i) => ({ id: `m${i}`, name: NAMES[i] }))
    const start = werewolfRoom.start(draft({ deck, dealMode: 'cards' }), seats, 7)
    expect(tryAct(start, 'm1', { type: 'draw', role: 'cupid' }, 0)).toEqual({ ok: false })
    expect(tryAct(start, 'm1', { type: 'draw', role: 'cupid', lovers: [2, 2] }, 0)).toEqual({ ok: false })
    expect(tryAct(start, 'm2', { type: 'draw', role: 'villager', lovers: [2, 3] }, 0)).toEqual({ ok: false })
    const match = nightWith(deck, [0, 3])
    expect(nightOf(match, 'm0').turn?.info).toContainEqual({ kind: 'lover', playerId: 3 })
    expect(nightOf(match, 'm3').turn?.info).toContainEqual({ kind: 'lover', playerId: 0 })
    expect(nightOf(match, 'm4').turn?.info).not.toContainEqual(expect.objectContaining({ kind: 'lover' }))
    expect(nightOf(match, 'm1').turn?.allowed).toEqual(['cover'])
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
    expect(witch?.turn.info).toEqual([{ kind: 'witchVictims', playerIds: [2], canHeal: true, canPoison: true }])
    expect(nightOf(match, 'm2', 4000).witch).toBeNull()

    match = act(match, 'm1', night({ kind: 'witch', heal: true, poisonTargetId: null }), 5000)
    expect(nightOf(match, 'm1', 5000).witch).toBeNull()
    for (const id of ['m2', 'm3', 'm4', 'm5']) match = act(match, id, night({ kind: 'cover', targetId: 0 }), 5000)
    match = tick(match, 15_000)
    expect(deaths(match)).toEqual([])
  })

  it('gives a slow Witch 30 s from her own first tap', () => {
    let match = nightWith(['werewolf', 'witch', 'villager', 'villager', 'villager', 'villager'])
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [2] }), 1000)
    match = tick(match, 4000)
    match = act(match, 'm1', night({ kind: 'cover', targetId: 0 }), 40_000)
    expect(nightOf(match, 'm1', 40_000).witch?.endsAt).toBe(70_000)
    match = act(match, 'm1', night({ kind: 'witch', heal: true, poisonTargetId: null }), 69_000)
    expect(nightOf(match, 'm1', 69_000).witch).toBeNull()
  })

  it('refuses a Witch heal when the wolves picked nobody', () => {
    let match = nightWith(['werewolf', 'witch', 'villager', 'villager', 'villager', 'villager'])
    match = act(match, 'm1', night({ kind: 'cover', targetId: 0 }), 1000)
    match = tick(match, 90_000)
    expect(nightOf(match, 'm1', 90_000).witch?.turn.info).toEqual([{ kind: 'witchVictims', playerIds: [], canHeal: true, canPoison: true }])
    expect(tryAct(match, 'm1', night({ kind: 'witch', heal: true, poisonTargetId: null }), 91_000)).toEqual({ ok: false })
  })

  it('drops a wolf note in rooms, where the chat replaces it, and refuses one that is too long', () => {
    const padded = night({ kind: 'wolfKill', targetIds: [2], note: { kind: 'text', text: 'x' + ' '.repeat(1_000_000) } })
    const match = act(nightWith(CLASSIC), 'm0', padded, 1000)
    expect(match.night?.inputs[0]).toEqual({ kind: 'wolfKill', targetIds: [2] })
    const long = night({ kind: 'wolfKill', targetIds: [2], note: { kind: 'text', text: 'x'.repeat(141) } })
    expect(tryAct(nightWith(CLASSIC), 'm0', long, 1000)).toEqual({ ok: false })
  })

  it('shows watchers the night with no role and no turn', () => {
    expect(nightOf(nightWith(CLASSIC), 'watcher')).toMatchObject({ role: null, turn: null, acted: false, result: null })
  })
})

describe('morning, Hunter and day on every phone', () => {
  const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay']
  const HUNTER_DECK: RoleId[] = ['werewolf', 'hunter', 'seer', 'villager', 'villager', 'villager']
  const night = (input: unknown) => ({ type: 'night', input })

  function dawnAfterKilling(target: number, patch: Partial<WerewolfDraft> = {}): WerewolfMatch {
    const seats = HUNTER_DECK.map((_, i) => ({ id: `m${i}`, name: NAMES[i] }))
    const start = werewolfRoom.start(draft({ deck: HUNTER_DECK, dealMode: 'cards', ...patch }), seats, 7)
    let match = HUNTER_DECK.reduce((current, role, i) => act(current, `m${i}`, { type: 'draw', role }), start)
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [target] }), 1000)
    match = act(match, 'm2', night({ kind: 'seer', targetId: 0 }), 1000)
    for (const id of ['m1', 'm3', 'm4', 'm5']) match = act(match, id, night({ kind: 'cover', targetId: 0 }), 1000)
    return werewolfRoom.tick(match, 15_000)
  }

  const morning = (match: WerewolfMatch, id: string) => view(match, id, 15_000) as MorningView

  it('shows every phone the same news, without the wolves’ hunting hint', () => {
    const match = dawnAfterKilling(3, { settings: { ...DEFAULT_SETTINGS, revealRoleOnDeath: true } })
    const news = morning(match, 'm0').news
    expect(news.deaths).toEqual([{ playerId: 3, role: 'villager' }])
    for (const id of ['m1', 'm2', 'm3', 'watcher']) expect(morning(match, id).news).toEqual(news)
    expect(news).not.toHaveProperty('wolvesCannotHuntTonight')
    expect(JSON.stringify(news)).not.toContain('cause')
    expect(werewolfRoom.wake(match, 15_000)).toBe(15_000 + MORNING_AUTO_MS)
  })

  it('never tells a phone how anyone died, so lovers and poison stay secret', () => {
    const deck: RoleId[] = ['werewolf', 'cupid', 'hunter', 'villager', 'villager', 'villager']
    const seats = deck.map((_, i) => ({ id: `m${i}`, name: NAMES[i] }))
    let match = werewolfRoom.start(draft({ deck, dealMode: 'cards' }), seats, 7)
    match = deck.reduce((current, role, i) => act(current, `m${i}`, role === 'cupid' ? { type: 'draw', role, lovers: [3, 4] } : { type: 'draw', role }), match)
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [2] }), 1000)
    for (const id of ['m1', 'm2', 'm3', 'm4', 'm5']) match = act(match, id, night({ kind: 'cover', targetId: 0 }), 1000)
    match = werewolfRoom.tick(match, 15_000)
    match = act(match, HOST, { type: 'continue' }, 16_000)
    match = act(match, 'm2', { type: 'shoot', targetId: 3 }, 17_000)
    const day = view(match, 'watcher', 17_000) as DayView
    expect(day.shots).toEqual([{ hunterId: 2, deaths: [{ playerId: 3, role: null, shot: true }, { playerId: 4, role: null, shot: false }] }])
    expect(JSON.stringify(day)).not.toContain('cause')
  })

  it('moves on when the host taps Continue, and only the host', () => {
    const match = dawnAfterKilling(3)
    expect(tryAct(match, 'm1', { type: 'continue' }, 16_000)).toEqual({ ok: false })
    const day = act(match, HOST, { type: 'continue' }, 16_000)
    expect(view(day, 'm1', 16_000)).toMatchObject({ stage: 'day', day: 1, timer: { endsAt: 196_000 } })
  })

  it('moves on by itself 15 s after the news', () => {
    expect(view(werewolfRoom.tick(dawnAfterKilling(3), 29_999), 'm1', 29_999).stage).toBe('morning')
    expect(view(werewolfRoom.tick(dawnAfterKilling(3), 30_000), 'm1', 30_000).stage).toBe('day')
  })

  it('lets only the Hunter shoot, and tells everyone who went down', () => {
    let match = act(dawnAfterKilling(1), HOST, { type: 'continue' }, 16_000)
    expect(view(match, 'm1', 16_000)).toMatchObject({ stage: 'hunter', hunterId: 1, shooting: true, endsAt: 16_000 + HUNTER_MS })
    expect(view(match, 'm3', 16_000)).toMatchObject({ stage: 'hunter', shooting: false })
    expect(tryAct(match, 'm3', { type: 'shoot', targetId: 4 }, 17_000)).toEqual({ ok: false })
    match = act(match, 'm1', { type: 'shoot', targetId: 4 }, 17_000)
    const day = view(match, 'm3', 17_000) as DayView
    expect(day.shots).toEqual([{ hunterId: 1, deaths: [{ playerId: 4, role: null, shot: true }] }])
    expect(view(match, 'm4', 17_000)).toMatchObject({ stage: 'day', alive: false })
  })

  it('loses the Hunter’s shot after 30 s', () => {
    const match = act(dawnAfterKilling(1), HOST, { type: 'continue' }, 16_000)
    const later = werewolfRoom.tick(match, 16_000 + HUNTER_MS)
    expect((view(later, 'm0', 46_000) as DayView).shots).toEqual([{ hunterId: 1, deaths: [] }])
    expect(later.game.players.filter((p) => !p.alive).map((p) => p.id)).toEqual([1])
  })

  it('lets only the host pause, resume and change the day timer', () => {
    let match = act(dawnAfterKilling(3), HOST, { type: 'continue' }, 16_000)
    const timer = (m: WerewolfMatch) => (view(m, 'm2', 0) as DayView).timer
    expect(tryAct(match, 'm2', { type: 'timer', op: 'pause' }, 20_000)).toEqual({ ok: false })
    match = act(match, HOST, { type: 'timer', op: 'pause' }, 26_000)
    expect(timer(match)).toEqual({ day: 1, endsAt: null, leftMs: 170_000 })
    expect(tryAct(match, HOST, { type: 'timer', op: 'pause' }, 27_000)).toEqual({ ok: false })
    match = act(match, HOST, { type: 'timer', op: 'add' }, 30_000)
    expect(timer(match)).toEqual({ day: 1, endsAt: null, leftMs: 230_000 })
    match = act(match, HOST, { type: 'timer', op: 'resume' }, 40_000)
    expect(timer(match)).toEqual({ day: 1, endsAt: 270_000, leftMs: 230_000 })
    match = act(match, HOST, { type: 'timer', op: 'remove' }, 50_000)
    expect(timer(match).endsAt).toBe(210_000)
    for (let i = 0; i < 5; i++) match = act(match, HOST, { type: 'timer', op: 'remove' }, 60_000)
    expect(timer(match).endsAt).toBe(60_000)
    expect(tryAct(match, HOST, { type: 'timer', op: 'stop' }, 60_000)).toEqual({ ok: false })
  })

  it('ends the game on every phone with the full history once the wolves win at night', () => {
    const deck: RoleId[] = ['werewolf', 'werewolf', 'cupid', 'villager', 'villager', 'villager']
    const seats = deck.map((_, i) => ({ id: `m${i}`, name: NAMES[i] }))
    let match = werewolfRoom.start(draft({ deck, dealMode: 'cards' }), seats, 7)
    match = deck.reduce((current, role, i) => act(current, `m${i}`, role === 'cupid' ? { type: 'draw', role, lovers: [3, 4] } : { type: 'draw', role }), match)
    for (const id of ['m0', 'm1']) match = act(match, id, night({ kind: 'wolfKill', targetIds: [3] }), 1000)
    match = act(match, 'm2', night({ kind: 'cover', targetId: 5 }), 1000)
    match = act(match, 'm3', night({ kind: 'cover', targetId: 5 }), 1000)
    match = act(match, 'm4', night({ kind: 'cover', targetId: 5 }), 1000)
    match = act(match, 'm5', night({ kind: 'cover', targetId: 4 }), 1000)
    match = werewolfRoom.tick(match, 15_000)
    const over = view(match, 'm4', 15_000) as OverView
    expect(over).toMatchObject({ stage: 'over', result: { winner: 'wolves' } })
    expect(over.players.map((p) => p.role)).toEqual(deck)
    expect(over.log.filter((entry) => entry.kind === 'nightAction')).toHaveLength(7)
    expect(view(match, 'watcher', 15_000)).toEqual(over)
    expect(werewolfRoom.wake(match, 15_000)).toBeNull()
  })

  it('shows watchers the Hunter’s turn without a seat', () => {
    const match = act(dawnAfterKilling(1), HOST, { type: 'continue' }, 16_000)
    expect((view(match, 'watcher', 16_000) as HunterView).alive).toBeNull()
  })
})

describe('voting', () => {
  const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay']
  const night = (input: unknown) => ({ type: 'night', input })
  const vote = (choice: unknown) => ({ type: 'vote', choice })
  const quiet = { ...DEFAULT_SETTINGS, wolvesKillNight1: false }

  function dayWith(deck: RoleId[], patch: Partial<WerewolfDraft> = {}, nightActs: [string, unknown][] = []): WerewolfMatch {
    const seats = deck.map((_, i) => ({ id: `m${i}`, name: NAMES[i] }))
    let match = werewolfRoom.start(draft({ deck, dealMode: 'cards', settings: quiet, ...patch }), seats, 7)
    match = deck.reduce((current, role, i) => act(current, `m${i}`, { type: 'draw', role }), match)
    for (const [id, input] of nightActs) match = act(match, id, night(input), 1000)
    match = werewolfRoom.tick(match, 90_000)
    return act(match, HOST, { type: 'continue' }, 91_000)
  }

  const CLASSIC: RoleId[] = ['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']
  const dayView = (match: WerewolfMatch, id: string, now = 100_000) => view(match, id, now) as DayView
  const verdict = (match: WerewolfMatch, id = 'm1', now = 100_000) => view(match, id, now) as VerdictView
  const started = (deck: RoleId[] = CLASSIC, patch: Partial<WerewolfDraft> = {}, nightActs: [string, unknown][] = []) =>
    act(dayWith(deck, patch, nightActs), HOST, { type: 'startVote' }, 95_000)

  it('counts most votes, lets Abstain win ties with players, and leaves ties between players to chance', () => {
    expect(decide([{ choice: 2, votes: 3 }, { choice: 'abstain', votes: 2 }])).toEqual({ kind: 'out', playerId: 2 })
    expect(decide([{ choice: 2, votes: 2 }, { choice: 'abstain', votes: 3 }])).toEqual({ kind: 'abstain' })
    expect(decide([{ choice: 2, votes: 3 }, { choice: 'abstain', votes: 3 }])).toEqual({ kind: 'abstain' })
    expect(decide([{ choice: 2, votes: 2 }, { choice: 4, votes: 2 }, { choice: 'abstain', votes: 1 }])).toEqual({ kind: 'tie', playerIds: [2, 4] })
    expect(decide([])).toEqual({ kind: 'abstain' })
  })

  it('opens only when the host says, and shows every vote live without totals', () => {
    const day = dayWith(CLASSIC)
    expect(dayView(day, 'm1').vote).toBeNull()
    expect(tryAct(day, 'm1', { type: 'startVote' }, 95_000)).toEqual({ ok: false })
    expect(tryAct(day, 'm1', vote(2), 95_000)).toEqual({ ok: false })
    let match = act(day, HOST, { type: 'startVote' }, 95_000)
    match = act(match, 'm2', vote(2), 96_000)
    match = act(match, 'm3', vote('abstain'), 96_000)
    const seen = dayView(match, 'm4')
    expect(seen.vote?.ballots.slice(0, 4)).toEqual([
      { playerId: 0, choice: null },
      { playerId: 1, choice: null },
      { playerId: 2, choice: 2 },
      { playerId: 3, choice: 'abstain' },
    ])
    expect(dayView(match, 'm2').vote?.mine).toBe(2)
    expect(JSON.stringify(seen)).not.toContain('votes')
  })

  it('closes 5 s after the last voter, and a late switch counts without restarting the clock', () => {
    let match = started()
    for (const id of ['m0', 'm1', 'm2', 'm3']) match = act(match, id, vote(4), 96_000)
    match = act(match, 'm4', vote('abstain'), 97_000)
    expect(dayView(match, 'm1').vote?.closesAt).toBeNull()
    match = act(match, 'm5', vote('abstain'), 98_000)
    expect(dayView(match, 'm1').vote?.closesAt).toBe(103_000)
    match = act(match, 'm0', vote('abstain'), 102_000)
    match = act(match, 'm1', vote('abstain'), 102_500)
    expect(dayView(match, 'm1', 102_500).vote?.closesAt).toBe(103_000)
    expect(werewolfRoom.wake(match, 102_500)).toBe(103_000)
    expect(tryAct(match, 'm2', vote(1), 103_000)).toEqual({ ok: false })
    match = werewolfRoom.tick(match, 103_000)
    expect(verdict(match, 'm1', 103_000)).toMatchObject({ stage: 'verdict', out: null, totals: [{ choice: 'abstain', votes: 4 }, { choice: 4, votes: 2 }] })
  })

  it('lets the host close early, and missing votes count for nothing', () => {
    let match = started()
    match = act(match, 'm2', vote(4), 96_000)
    match = act(match, 'm3', vote(4), 96_000)
    match = act(match, 'm1', vote('abstain'), 96_000)
    expect(tryAct(match, 'm1', { type: 'closeVote' }, 97_000)).toEqual({ ok: false })
    match = act(match, HOST, { type: 'closeVote' }, 97_000)
    expect(verdict(match, 'm1', 97_000)).toMatchObject({ out: 4, tie: null, totals: [{ choice: 4, votes: 2 }, { choice: 'abstain', votes: 1 }] })
    expect(match.game.players[4].alive).toBe(false)
  })

  it('breaks a tie between players at random and says so', () => {
    let match = started()
    match = act(match, 'm0', vote(2), 96_000)
    match = act(match, 'm1', vote(2), 96_000)
    match = act(match, 'm2', vote(3), 96_000)
    match = act(match, 'm3', vote(3), 96_000)
    match = act(match, HOST, { type: 'closeVote' }, 97_000)
    const result = verdict(match, 'm1', 97_000)
    expect(result).toMatchObject({ tie: [2, 3], tieVotes: 2 })
    expect([2, 3]).toContain(result.out)
    expect(match.game.log).toContainEqual({ kind: 'tieBreak', day: 1, playerIds: [2, 3], picked: result.out })
  })

  it('shows the result until the host continues or 15 s pass, then the night starts', () => {
    let match = started()
    match = act(match, HOST, { type: 'closeVote' }, 97_000)
    expect(werewolfRoom.wake(match, 97_000)).toBe(112_000)
    expect(tryAct(match, 'm1', { type: 'continue' }, 98_000)).toEqual({ ok: false })
    expect(view(werewolfRoom.tick(match, 111_999), 'm1', 111_999).stage).toBe('verdict')
    expect(view(werewolfRoom.tick(match, 112_000), 'm1', 112_000)).toMatchObject({ stage: 'night', night: 2 })
    expect(view(act(match, HOST, { type: 'continue' }, 98_000), 'm1', 98_000)).toMatchObject({ stage: 'night', night: 2 })
  })

  it('counts the Mayor twice, even when abstaining', () => {
    let match = started(['werewolf', 'mayor', 'villager', 'villager', 'villager', 'villager'])
    match = act(match, 'm1', vote('abstain'), 96_000)
    match = act(match, 'm2', vote(3), 96_000)
    match = act(match, HOST, { type: 'closeVote' }, 97_000)
    expect(verdict(match, 'm2', 97_000)).toMatchObject({ out: null, totals: [{ choice: 'abstain', votes: 2 }, { choice: 3, votes: 1 }] })
  })

  it('holds the Village Idiot and Pacifist to their rule, allows self-votes, and shuts out the sent-away and the dead', () => {
    const deck: RoleId[] = ['werewolf', 'villageIdiot', 'pacifist', 'oldHag', 'villager', 'villager']
    const match = started(deck, { settings: { ...DEFAULT_SETTINGS, wolvesKillNight1: true } }, [
      ['m3', { kind: 'oldHag', targetId: 4 }],
      ['m0', { kind: 'wolfKill', targetIds: [5] }],
    ])
    expect(tryAct(match, 'm1', vote('abstain'), 96_000)).toEqual({ ok: false })
    expect(tryAct(match, 'm1', vote(1), 96_000).ok).toBe(true)
    expect(tryAct(match, 'm2', vote(0), 96_000)).toEqual({ ok: false })
    expect(tryAct(match, 'm2', vote('abstain'), 96_000).ok).toBe(true)
    expect(tryAct(match, 'm4', vote(0), 96_000)).toEqual({ ok: false })
    expect(tryAct(match, 'm5', vote(0), 96_000)).toEqual({ ok: false })
    expect(tryAct(match, 'm0', vote(5), 96_000)).toEqual({ ok: false })
    expect(dayView(match, 'm1').vote).toMatchObject({ canVote: true, abstain: false, players: true })
    expect(dayView(match, 'm2').vote).toMatchObject({ canVote: true, abstain: true, players: false })
    expect(dayView(match, 'm4').vote).toMatchObject({ canVote: false })
    expect(dayView(match, 'm4').vote?.ballots.map((b) => b.playerId)).toEqual([0, 1, 2, 3])
  })

  it('saves the Prince once and ends the game when the Tanner is voted out', () => {
    let prince = started(['werewolf', 'prince', 'villager', 'villager', 'villager', 'villager'])
    prince = act(prince, 'm0', vote(1), 96_000)
    prince = act(prince, HOST, { type: 'closeVote' }, 97_000)
    expect(verdict(prince, 'm2', 97_000)).toMatchObject({ out: 1, princeSurvived: true })
    prince = act(prince, HOST, { type: 'continue' }, 98_000)
    expect(prince.game.players[1].alive).toBe(true)
    expect(view(prince, 'm1', 98_000)).toMatchObject({ stage: 'night', night: 2 })

    let tanner = started(['werewolf', 'tanner', 'villager', 'villager', 'villager', 'villager'])
    tanner = act(tanner, 'm1', vote(1), 96_000)
    tanner = act(tanner, HOST, { type: 'closeVote' }, 97_000)
    expect(verdict(tanner, 'm2', 97_000)).toMatchObject({ out: 1 })
    tanner = act(tanner, HOST, { type: 'continue' }, 98_000)
    expect(view(tanner, 'm2', 98_000)).toMatchObject({ stage: 'over', result: { winner: 'tanner' } })
  })

  it('runs a second vote on a Troublemaker day', () => {
    let match = started(['werewolf', 'troublemaker', 'villager', 'villager', 'villager', 'villager'], {}, [['m1', { kind: 'troublemaker', use: true }]])
    expect(dayView(match, 'm2').eliminationsLeft).toBe(2)
    match = act(match, HOST, { type: 'closeVote' }, 97_000)
    match = act(match, HOST, { type: 'continue' }, 98_000)
    expect(dayView(match, 'm2', 98_000)).toMatchObject({ stage: 'day', eliminationsLeft: 1, vote: null })
    match = act(match, HOST, { type: 'startVote' }, 99_000)
    expect(dayView(match, 'm2', 99_000).vote).not.toBeNull()
  })

  it('lets only the hands-up host record the result, a random tie included', () => {
    const day = dayWith(CLASSIC, { voting: 'handsUp' })
    expect(tryAct(day, HOST, { type: 'startVote' }, 95_000)).toEqual({ ok: false })
    expect(tryAct(day, 'm1', { type: 'record', choice: 3 }, 95_000)).toEqual({ ok: false })
    expect(verdict(act(day, HOST, { type: 'record', choice: 3 }, 95_000), 'm1', 95_000)).toMatchObject({ out: 3, totals: null })
    expect(verdict(act(day, HOST, { type: 'record', choice: 'abstain' }, 95_000), 'm1', 95_000)).toMatchObject({ out: null })
    const tie = verdict(act(day, HOST, { type: 'recordTie', playerIds: [2, 4] }, 95_000), 'm1', 95_000)
    expect(tie).toMatchObject({ tie: [2, 4], tieVotes: null })
    expect([2, 4]).toContain(tie.out)
    expect(tryAct(dayWith(CLASSIC), HOST, { type: 'record', choice: 3 }, 95_000)).toEqual({ ok: false })
  })
})

describe('night chats', () => {
  const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay']
  const night = (input: unknown) => ({ type: 'night', input })
  const say = (room: string, text: string) => ({ type: 'chat', room, body: { kind: 'text', text } })
  const quick = (room: string, q: string, targetId?: number) => ({ type: 'chat', room, body: { kind: 'quick', quick: q, targetId } })
  const chats = (match: WerewolfMatch, id: string) => (view(match, id, 1000) as NightView).chats

  function nightWith(deck: RoleId[], patch: Partial<WerewolfDraft> = {}, lovers?: [number, number]): WerewolfMatch {
    const seats = deck.map((_, i) => ({ id: `m${i}`, name: NAMES[i] }))
    const start = werewolfRoom.start(draft({ deck, dealMode: 'cards', ...patch }), seats, 7)
    return deck.reduce((match, role, i) => act(match, `m${i}`, role === 'cupid' ? { type: 'draw', role, lovers } : { type: 'draw', role }), start)
  }

  const PACK: RoleId[] = ['werewolf', 'werewolf', 'seer', 'villager', 'villager', 'villager']

  it('lets the pack talk and tap quick messages, and no other phone sees it', () => {
    let match = nightWith(PACK)
    match = act(match, 'm0', say('wolves', '  Eve is the Seer  '), 1000)
    match = act(match, 'm1', quick('wolves', 'kill', 4), 1000)
    match = act(match, 'm1', quick('wolves', 'iAmSuspected'), 1000)
    expect(chats(match, 'm0')).toEqual([
      {
        room: 'wolves',
        messages: [
          { room: 'wolves', night: 1, from: 0, body: { kind: 'text', text: 'Eve is the Seer' } },
          { room: 'wolves', night: 1, from: 1, body: { kind: 'quick', quick: 'kill', targetId: 4 } },
          { room: 'wolves', night: 1, from: 1, body: { kind: 'quick', quick: 'iAmSuspected' } },
        ],
      },
    ])
    for (const id of ['m2', 'm3', 'watcher']) {
      expect(chats(match, id)).toEqual([])
      expect(JSON.stringify(view(match, id, 1000))).not.toContain('Seer  ')
      expect(JSON.stringify(view(match, id, 1000))).not.toContain('iAmSuspected')
    }
    expect(tryAct(match, 'm3', say('wolves', 'hi'), 1000)).toEqual({ ok: false })
    expect(tryAct(match, 'm3', say('lovers', 'hi'), 1000)).toEqual({ ok: false })
  })

  it('refuses long, empty and off-list messages, dead targets, and more than 30 a night', () => {
    let match = nightWith(PACK)
    expect(tryAct(match, 'm0', say('wolves', 'x'.repeat(141)), 1000)).toEqual({ ok: false })
    expect(tryAct(match, 'm0', say('wolves', '   '), 1000)).toEqual({ ok: false })
    expect(tryAct(match, 'm0', quick('wolves', 'shareRole'), 1000)).toEqual({ ok: false })
    expect(tryAct(match, 'm0', quick('wolves', 'iAmSuspected', 3), 1000)).toEqual({ ok: false })
    expect(tryAct(match, 'm0', quick('wolves', 'kill', 9), 1000)).toEqual({ ok: false })
    for (let i = 0; i < 30; i++) match = act(match, 'm0', say('wolves', `m${i}`), 1000)
    expect(tryAct(match, 'm0', say('wolves', 'one more'), 1000)).toEqual({ ok: false })
    expect(tryAct(match, 'm1', say('wolves', 'my turn'), 1000).ok).toBe(true)
  })

  it('opens a lovers’ chat from the start of Night 1, with a true role share, and lets a wolf lover switch chats', () => {
    let match = nightWith(['werewolf', 'cupid', 'seer', 'villager', 'villager', 'villager'], {}, [0, 3])
    expect(chats(match, 'm0').map((chat) => chat.room)).toEqual(['wolves', 'lovers'])
    expect(chats(match, 'm3').map((chat) => chat.room)).toEqual(['lovers'])
    expect(chats(match, 'm1')).toEqual([])
    match = act(match, 'm3', quick('lovers', 'shareRole'), 1000)
    match = act(match, 'm0', quick('lovers', 'trustMe'), 1000)
    expect(chats(match, 'm3')[0].messages.map((message) => message.body)).toEqual([
      { kind: 'role', role: 'villager' },
      { kind: 'quick', quick: 'trustMe' },
    ])
    expect(chats(match, 'm0')[0].messages).toEqual([])
  })

  it('lets Cupid pick themself as a lover', () => {
    const match = nightWith(['werewolf', 'cupid', 'seer', 'villager', 'villager', 'villager'], {}, [1, 4])
    expect(chats(match, 'm1').map((chat) => chat.room)).toEqual(['lovers'])
  })

  it('closes by day, keeps the history for the next night, and shuts out dead wolves', () => {
    let match = nightWith(PACK, { voting: 'handsUp' })
    match = act(match, 'm1', say('wolves', 'night one'), 1000)
    match = act(match, 'm0', night({ kind: 'wolfKill', targetIds: [3] }), 1000)
    match = act(match, 'm1', night({ kind: 'wolfKill', targetIds: [3] }), 1000)
    match = werewolfRoom.tick(match, 90_000)
    match = act(match, HOST, { type: 'continue' }, 91_000)
    expect(JSON.stringify(view(match, 'm0', 91_000))).not.toContain('night one')
    expect(tryAct(match, 'm0', say('wolves', 'by day'), 91_000)).toEqual({ ok: false })
    match = act(match, HOST, { type: 'record', choice: 1 }, 92_000)
    match = act(match, HOST, { type: 'continue' }, 93_000)
    expect(view(match, 'm0', 93_000)).toMatchObject({ stage: 'night', night: 2 })
    expect(chats(match, 'm0')[0].messages).toEqual([{ room: 'wolves', night: 1, from: 1, body: { kind: 'text', text: 'night one' } }])
    expect(chats(match, 'm1')).toEqual([])
    expect(tryAct(match, 'm1', say('wolves', 'from the grave'), 94_000)).toEqual({ ok: false })
  })
})
