import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PublicRoom } from '../../../rooms/protocol'
import type { RoomControls } from '../../../rooms/roomScreens'
import type { RoleId, TurnView } from '../engine/types'
import { initialDraft } from './werewolfRoom'
import type { NightView, WerewolfView } from './werewolfRoom'
import { WerewolfRoomPlay } from './WerewolfRoomPlay'
import { WerewolfRoomSetup } from './WerewolfRoomSetup'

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

  it('shows the end of the night with a peek, and an end button for the host only', async () => {
    renderPlay({ stage: 'nightOver', role: 'villager' })
    expect(screen.getByTestId('night-over')).toBeInTheDocument()
    expect(screen.queryByTestId('end-game')).not.toBeInTheDocument()
    cleanup()

    const c = renderPlay({ stage: 'nightOver', role: 'seer' }, 'm0')
    await userEvent.click(screen.getByTestId('end-game'))
    expect(c.end).toHaveBeenCalled()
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
    const witchTurn = turn({ role: 'witch', lap: 2, allowed: ['witch'], info: [{ kind: 'witchVictims', playerIds: [2] }] })
    const c = renderPlay(nightView({ role: 'witch', now, acted: true, witch: { turn: witchTurn, endsAt: now + 30_000 } }))
    expect(screen.getByTestId('witch-clock')).toHaveTextContent('0:30 left to decide')
    expect(screen.getByTestId('turn-info')).toHaveTextContent("Wolves' victims: Cal")
    await userEvent.click(screen.getByTestId('witch-heal'))
    await userEvent.click(screen.getByTestId('confirm-action'))
    expect(c.act).toHaveBeenCalledWith({ type: 'night', input: { kind: 'witch', heal: true, poisonTargetId: null } })
  })

  it('lets players without a turn watch', () => {
    renderPlay(nightView({ role: 'villager' }))
    expect(screen.getByTestId('night-watching')).toBeInTheDocument()
  })
})
