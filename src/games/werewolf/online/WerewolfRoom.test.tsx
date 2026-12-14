import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PublicRoom } from '../../../rooms/protocol'
import type { RoomControls } from '../../../rooms/roomScreens'
import type { RoleId } from '../engine/types'
import { initialDraft } from './werewolfRoom'
import type { WerewolfView } from './werewolfRoom'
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

  it('shows the finished deal with a peek, and an end button for the host only', async () => {
    renderPlay({ stage: 'dealt', role: 'villager' })
    expect(screen.getByTestId('deal-done')).toBeInTheDocument()
    expect(screen.queryByTestId('end-game')).not.toBeInTheDocument()
    cleanup()

    const c = renderPlay({ stage: 'dealt', role: 'seer' }, 'm0')
    await userEvent.click(screen.getByTestId('end-game'))
    expect(c.end).toHaveBeenCalled()
  })
})
