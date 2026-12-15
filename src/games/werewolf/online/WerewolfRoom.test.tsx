import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicRoom } from '../../../rooms/protocol'
import type { RoomControls } from '../../../rooms/roomScreens'
import type { Player, RoleId, TurnView } from '../engine/types'
import { speak } from '../speak'
import { initialDraft } from './werewolfRoom'
import type { DayView, HunterView, MorningView, NightView, OverView, WerewolfView } from './werewolfRoom'
import { WerewolfRoomPlay } from './WerewolfRoomPlay'
import { WerewolfRoomSetup } from './WerewolfRoomSetup'

vi.mock('../speak', () => ({ speak: vi.fn() }))

const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay']
const CLASSIC: RoleId[] = ['villager', 'villager', 'villager', 'villager', 'seer', 'werewolf']

function room(patch: Partial<PublicRoom> = {}): PublicRoom {
  return {
    code: 'WOLF',
    game: 'werewolf',
    hostId: 'm0',
    phase: 'lobby',
    players: NAMES.map((name, i) => ({ id: `m${i}`, name, online: true })),
    watchers: [],
    draft: initialDraft(),
    ...patch,
  }
}

function controls(): RoomControls {
  return { setup: vi.fn(), start: vi.fn(), act: vi.fn(), end: vi.fn() }
}

describe('WerewolfRoomSetup', () => {
  afterEach(cleanup)

  it('lets the host edit the deck and sends every change', async () => {
    const c = controls()
    render(<WerewolfRoomSetup room={room()} you="m0" match={null} controls={c} />)
    await userEvent.click(screen.getByTestId('quick-pick-classic'))
    expect(c.setup).toHaveBeenLastCalledWith(expect.objectContaining({ deck: CLASSIC }))
    await userEvent.click(screen.getByTestId('voting-handsUp'))
    expect(c.setup).toHaveBeenLastCalledWith(expect.objectContaining({ deck: CLASSIC, voting: 'handsUp' }))
    expect(screen.getByTestId('role-count-villager')).toHaveTextContent('4')
  })

  it('hides the pass-and-play minimum turn and offers the room settings', () => {
    render(<WerewolfRoomSetup room={room()} you="m0" match={null} controls={controls()} />)
    expect(screen.queryByTestId('setting-min-turn')).not.toBeInTheDocument()
    expect(screen.getByTestId('setting-min-night')).toHaveValue(15)
    expect(screen.getByTestId('voting-phones')).toBeChecked()
    expect(screen.getByText('Read aloud on the host’s phone')).toBeInTheDocument()
  })

  it('blocks start until the deck fits the room', async () => {
    const c = controls()
    render(<WerewolfRoomSetup room={room()} you="m0" match={null} controls={c} />)
    expect(screen.getByTestId('start-game')).toBeDisabled()
    expect(screen.getByTestId('setup-errors')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('quick-pick-classic'))
    expect(screen.queryByTestId('setup-errors')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('start-game'))
    expect(c.start).toHaveBeenCalled()
  })

  it('names offline players and blocks start', () => {
    const players = NAMES.map((name, i) => ({ id: `m${i}`, name, online: name !== 'Cal' }))
    render(<WerewolfRoomSetup room={room({ players, draft: { ...initialDraft(), deck: CLASSIC } })} you="m0" match={null} controls={controls()} />)
    expect(screen.getByTestId('setup-offline')).toHaveTextContent('Waiting for Cal to reconnect.')
    expect(screen.getByTestId('start-game')).toBeDisabled()
  })

  it('shows other players the host’s setup read-only, without a start button', () => {
    render(<WerewolfRoomSetup room={room({ draft: { ...initialDraft(), deck: CLASSIC } })} you="m3" match={null} controls={controls()} />)
    expect(screen.getByTestId('role-count-villager')).toHaveTextContent('4')
    expect(screen.getByTestId('role-add-seer')).toBeDisabled()
    expect(screen.getByTestId('setting-min-night')).toBeDisabled()
    expect(screen.queryByTestId('start-game')).not.toBeInTheDocument()
  })
})

function renderPlay(match: WerewolfView, you = 'm1') {
  const c = controls()
  render(<WerewolfRoomPlay room={room({ phase: 'playing' })} you={you} match={match} controls={c} />)
  return c
}

describe('WerewolfRoomPlay', () => {
  afterEach(cleanup)

  it('hides the role until tapped, then confirms it was seen', async () => {
    const c = renderPlay({ stage: 'deal', mode: 'app', role: 'seer', seen: false, waiting: 6 })
    expect(screen.queryByTestId('my-role')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('deal-reveal'))
    expect(screen.getByTestId('my-role-name')).toHaveTextContent('Seer')
    await userEvent.click(screen.getByTestId('deal-seen'))
    expect(c.act).toHaveBeenCalledWith({ type: 'seen' })
  })

  it('waits for the others and keeps a peek behind a tap', async () => {
    renderPlay({ stage: 'deal', mode: 'app', role: 'werewolf', seen: true, waiting: 2 })
    expect(screen.getByTestId('deal-waiting')).toHaveTextContent('Waiting for 2 more players.')
    expect(screen.queryByTestId('my-role')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('peek-role'))
    expect(screen.getByTestId('my-role-name')).toHaveTextContent('Werewolf')
    await userEvent.click(screen.getByTestId('peek-role'))
    expect(screen.queryByTestId('my-role')).not.toBeInTheDocument()
  })

  it('sends the tapped card and shows the redo message after a mismatch', async () => {
    const c = renderPlay({ stage: 'deal', mode: 'cards', options: ['villager', 'werewolf'], picked: null, waiting: 6, mismatchRound: 1, watching: false })
    expect(screen.getByTestId('deal-mismatch')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('deal-card-option-werewolf'))
    expect(c.act).toHaveBeenCalledWith({ type: 'draw', role: 'werewolf' })
  })
})

function turn(patch: Partial<TurnView>): TurnView {
  return { playerId: 1, night: 1, lap: 1, role: 'villager', allowed: ['cover'], info: [], started: true, acted: false, result: null, canEndAt: null, ...patch }
}

function nightView(patch: Partial<NightView> = {}): NightView {
  const now = Date.now()
  return {
    stage: 'night',
    now,
    night: 1,
    endsAt: now + 90_000,
    players: NAMES.map((name, id) => ({ id, name, alive: true })),
    role: 'villager',
    turn: null,
    acted: false,
    result: null,
    news: [],
    lockAt: null,
    witch: null,
    ...patch,
  }
}

describe('WerewolfRoomPlay at night', () => {
  afterEach(cleanup)

  it('shows the shared clock and sends the cover tap', async () => {
    const c = renderPlay(nightView({ turn: turn({}) }))
    expect(screen.getByTestId('night-clock')).toHaveTextContent('Night 1 · 1:30')
    expect(screen.queryByTestId('target-1')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('target-0'))
    await userEvent.click(screen.getByTestId('confirm-action'))
    expect(c.act).toHaveBeenCalledWith({ type: 'night', input: { kind: 'cover', targetId: 0 } })
    expect(screen.queryByTestId('end-turn')).not.toBeInTheDocument()
  })

  it('waits with the result and any news, without a hint of who is still acting', () => {
    renderPlay(nightView({ role: 'seer', acted: true, result: { kind: 'isWolf', targetId: 2, isWolf: false }, news: [{ kind: 'lover', playerId: 3 }] }))
    expect(screen.getByTestId('turn-result')).toHaveTextContent('Cal is NOT a werewolf')
    expect(screen.getByTestId('night-news')).toHaveTextContent('You are in love with Dee')
    expect(screen.getByTestId('night-waiting')).toHaveTextContent('Waiting for the night to end.')
  })

  it('counts down the pack’s lock', () => {
    const now = Date.now()
    renderPlay(nightView({ role: 'werewolf', now, lockAt: now + 3000, turn: turn({ role: 'werewolf', allowed: ['wolfKill'] }) }))
    expect(screen.getByTestId('wolf-lock')).toHaveTextContent('The pack agrees. Locking in 0:03.')
  })

  it('gives the Witch their choice with their own clock', async () => {
    const now = Date.now()
    const witchTurn = turn({ role: 'witch', lap: 2, allowed: ['witch'], info: [{ kind: 'witchVictims', playerIds: [2], canHeal: true, canPoison: true }] })
    const c = renderPlay(nightView({ role: 'witch', now, acted: true, witch: { turn: witchTurn, endsAt: now + 30_000 } }))
    expect(screen.getByTestId('witch-clock')).toHaveTextContent('0:30 left to decide')
    expect(screen.getByTestId('turn-info')).toHaveTextContent("Wolves' victims: Cal")
    await userEvent.click(screen.getByTestId('witch-heal'))
    await userEvent.click(screen.getByTestId('confirm-action'))
    expect(c.act).toHaveBeenCalledWith({ type: 'night', input: { kind: 'witch', heal: true, poisonTargetId: null } })
  })

  it('hides the Witch’s spent potions and a heal with no victims', () => {
    const now = Date.now()
    const spent = turn({ role: 'witch', lap: 2, allowed: ['witch'], info: [{ kind: 'witchVictims', playerIds: [2], canHeal: false, canPoison: true }] })
    renderPlay(nightView({ role: 'witch', now, acted: true, witch: { turn: spent, endsAt: now + 30_000 } }))
    expect(screen.queryByTestId('witch-heal')).not.toBeInTheDocument()
    expect(screen.getByTestId('witch-poison')).toBeInTheDocument()
    cleanup()

    const empty = turn({ role: 'witch', lap: 2, allowed: ['witch'], info: [{ kind: 'witchVictims', playerIds: [], canHeal: true, canPoison: false }] })
    renderPlay(nightView({ role: 'witch', now, acted: true, witch: { turn: empty, endsAt: now + 30_000 } }))
    expect(screen.queryByTestId('witch-heal')).not.toBeInTheDocument()
    expect(screen.queryByTestId('witch-poison')).not.toBeInTheDocument()
  })

  it('lets players without a turn watch', () => {
    renderPlay(nightView({ role: 'villager' }))
    expect(screen.getByTestId('night-watching')).toBeInTheDocument()
  })
})

function onlooker(patch: Partial<MorningView> = {}) {
  return {
    now: Date.now(),
    players: NAMES.map((name, id) => ({ id, name, alive: id !== 2 })),
    role: 'villager' as RoleId,
    alive: true,
    readAloud: false,
    ...patch,
  }
}

function morning(patch: Partial<MorningView> = {}): MorningView {
  const base = onlooker(patch)
  return {
    ...base,
    stage: 'morning',
    news: { night: 1, deaths: [{ playerId: 2, role: null }], sentAway: null, silenced: null, ghostLetter: null },
    autoAt: base.now + 15_000,
    ...patch,
  }
}

function day(patch: Partial<DayView> = {}): DayView {
  const base = onlooker()
  return {
    ...base,
    stage: 'day',
    day: 1,
    eliminationsLeft: 1,
    timer: { day: 1, endsAt: null, leftMs: 125_000 },
    deck: CLASSIC,
    sentAway: null,
    silenced: null,
    shots: [],
    ...patch,
  }
}

describe('WerewolfRoomPlay by day', () => {
  beforeEach(() => vi.mocked(speak).mockClear())
  afterEach(cleanup)

  it('gives the host Continue and tells everyone else they’re waiting', async () => {
    const c = renderPlay(morning(), 'm0')
    expect(screen.getByTestId('news-death-2')).toHaveTextContent('Cal died.')
    expect(screen.getByTestId('news-auto')).toHaveTextContent('Moving on by itself in 0:15.')
    await userEvent.click(screen.getByTestId('news-continue'))
    expect(c.act).toHaveBeenCalledWith({ type: 'continue' })
    cleanup()

    renderPlay(morning())
    expect(screen.queryByTestId('news-continue')).not.toBeInTheDocument()
    expect(screen.getByTestId('news-waiting')).toHaveTextContent('Waiting for the host. Moving on in 0:15.')
  })

  it('reads the news aloud on the host’s phone only, once, when the setting is on', () => {
    const { rerender } = render(<WerewolfRoomPlay room={room({ phase: 'playing' })} you="m0" match={morning({ readAloud: true })} controls={controls()} />)
    rerender(<WerewolfRoomPlay room={room({ phase: 'playing' })} you="m0" match={morning({ readAloud: true })} controls={controls()} />)
    expect(speak).toHaveBeenCalledTimes(1)
    expect(speak).toHaveBeenCalledWith('Cal died.')
    cleanup()

    renderPlay(morning({ readAloud: true }))
    renderPlay(morning({ readAloud: false }), 'm0')
    expect(speak).toHaveBeenCalledTimes(1)
  })

  it('marks dead players and hides their buttons', () => {
    renderPlay(day({ alive: false }), 'm2')
    expect(screen.getByTestId('dead-banner')).toBeInTheDocument()
    expect(screen.queryByTestId('peek-role')).not.toBeInTheDocument()
  })

  it('lets the Hunter pick a target, and shows everyone else the clock', async () => {
    const base = onlooker()
    const hunter: HunterView = { ...base, stage: 'hunter', hunterId: 2, endsAt: base.now + 30_000, shooting: true, alive: false }
    const c = renderPlay(hunter, 'm2')
    expect(screen.queryByTestId('hunter-target-2')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('hunter-target-4'))
    await userEvent.click(screen.getByTestId('hunter-confirm'))
    expect(c.act).toHaveBeenCalledWith({ type: 'shoot', targetId: 4 })
    cleanup()

    renderPlay({ ...hunter, shooting: false, alive: true })
    expect(screen.getByTestId('hunter-waiting')).toBeInTheDocument()
    expect(screen.getByTestId('hunter-clock')).toHaveTextContent('0:30 left to shoot')
    expect(screen.queryByTestId('hunter-confirm')).not.toBeInTheDocument()
  })

  it('shows the paused timer and the Hunter’s shot, with controls for the host only', async () => {
    const shots = [{ hunterId: 2, deaths: [{ playerId: 4, role: 'seer' as RoleId, shot: true }] }]
    const c = renderPlay(day({ shots }), 'm0')
    expect(screen.getByTestId('day-timer')).toHaveTextContent('2:05')
    expect(screen.getByTestId('day-paused')).toBeInTheDocument()
    expect(screen.getByTestId('hunter-shots')).toHaveTextContent('Cal the Hunter took Eve down. They were the Seer.')
    await userEvent.click(screen.getByTestId('timer-resume'))
    await userEvent.click(screen.getByTestId('timer-add'))
    await userEvent.click(screen.getByTestId('timer-remove'))
    expect(vi.mocked(c.act).mock.calls.map(([action]) => action)).toEqual([
      { type: 'timer', op: 'resume' },
      { type: 'timer', op: 'add' },
      { type: 'timer', op: 'remove' },
    ])
    cleanup()

    renderPlay(day({ shots: [{ hunterId: 2, deaths: [] }] }))
    expect(screen.getByTestId('hunter-shots')).toHaveTextContent('Cal the Hunter didn’t shoot.')
    expect(screen.queryByTestId('timer-resume')).not.toBeInTheDocument()
  })

  it('ends with the full story, the most cover taps and a New game button for the host', async () => {
    const players: Player[] = NAMES.map((name, id) => ({ id, name, role: CLASSIC[id], originalRole: CLASSIC[id], alive: id !== 0, revealed: false }))
    const over: OverView = {
      stage: 'over',
      result: { winner: 'wolves', winningPlayerIds: [5], sideWinnerIds: [] },
      players,
      log: [
        { kind: 'nightAction', night: 1, playerId: 1, input: { kind: 'cover', targetId: 3 } },
        { kind: 'nightAction', night: 1, playerId: 2, input: { kind: 'cover', targetId: 3 } },
        { kind: 'nightAction', night: 1, playerId: 3, input: { kind: 'cover', targetId: 1 } },
      ],
      readAloud: false,
    }
    const c = renderPlay(over, 'm0')
    expect(screen.getByTestId('final-role-5')).toHaveTextContent('Fay: Werewolf')
    expect(screen.getByTestId('most-cover-taps')).toHaveTextContent('Most tapped as cover: Dee (2 taps)')
    expect(screen.queryByTestId('end-game')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('new-game'))
    expect(c.end).toHaveBeenCalled()
    cleanup()

    renderPlay(over)
    expect(screen.queryByTestId('new-game')).not.toBeInTheDocument()
    expect(screen.getByTestId('over-waiting')).toBeInTheDocument()
  })
})
