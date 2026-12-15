import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Lobby } from './Lobby'
import type { PublicRoom } from './protocol'
import { StartRoom } from './StartRoom'

const ROOM: PublicRoom = {
  code: 'WOLF',
  game: 'werewolf',
  hostId: 'h',
  hostAway: false,
  canTakeHost: false,
  phase: 'lobby',
  players: [
    { id: 'h', name: 'Host', online: true },
    { id: 'a', name: 'Ann', online: true },
    { id: 'b', name: 'Ben', online: false },
  ],
  watchers: [],
  draft: null,
}
const LINK = 'https://example.test/werewolf/room/WOLF'

function renderLobby(you: string, room = ROOM) {
  const onReorder = vi.fn()
  const onRemove = vi.fn()
  render(<Lobby room={room} you={you} link={LINK} onReorder={onReorder} onRemove={onRemove} />)
  return { onReorder, onRemove }
}

function seatNames() {
  return within(screen.getByTestId('lobby-players'))
    .getAllByRole('listitem')
    .map((row) => row.dataset.name)
}

describe('Lobby', () => {
  afterEach(cleanup)

  it('shows the code, a QR code for the link, and the link', () => {
    renderLobby('a')
    expect(screen.getByTestId('room-code')).toHaveTextContent('WOLF')
    expect(screen.getByTestId('room-qr')).toHaveAttribute('data-value', LINK)
    expect(screen.getByTestId('room-link')).toHaveAttribute('href', LINK)
  })

  it('lists players in seat order', () => {
    renderLobby('a')
    expect(seatNames()).toEqual(['Host', 'Ann', 'Ben'])
  })

  it('gives only the host the drag handles and remove buttons', () => {
    renderLobby('a')
    expect(screen.queryByTestId('lobby-handle-a')).not.toBeInTheDocument()
    expect(screen.queryByTestId('lobby-remove-b')).not.toBeInTheDocument()
    expect(screen.getByTestId('lobby-waiting')).toHaveTextContent('Waiting for Host')
    cleanup()

    renderLobby('h')
    expect(screen.getByTestId('lobby-handle-a')).toBeInTheDocument()
    expect(screen.getByTestId('lobby-remove-b')).toBeInTheDocument()
    expect(screen.queryByTestId('lobby-remove-h')).not.toBeInTheDocument()
    expect(screen.queryByTestId('lobby-waiting')).not.toBeInTheDocument()
  })

  it('moves a seat with the arrow keys and sends the new order', async () => {
    const { onReorder } = renderLobby('h')
    screen.getByTestId('lobby-handle-b').focus()
    await userEvent.keyboard('{ArrowUp}')
    expect(onReorder).toHaveBeenCalledWith(['h', 'b', 'a'])
    expect(seatNames()).toEqual(['Host', 'Ben', 'Ann'])
  })

  it('ignores a move past the top seat', async () => {
    const { onReorder } = renderLobby('h')
    screen.getByTestId('lobby-handle-h').focus()
    await userEvent.keyboard('{ArrowUp}')
    expect(onReorder).not.toHaveBeenCalled()
  })

  it('sends a remove for the tapped player', async () => {
    const { onRemove } = renderLobby('h')
    await userEvent.click(screen.getByTestId('lobby-remove-a'))
    expect(onRemove).toHaveBeenCalledWith('a')
  })

  it('lists watchers apart from the seats', () => {
    renderLobby('h', { ...ROOM, phase: 'playing', watchers: [{ id: 'w', name: 'Late', online: true }] })
    expect(screen.getByTestId('lobby-watchers')).toHaveTextContent('Late')
    expect(seatNames()).toEqual(['Host', 'Ann', 'Ben'])
  })
})

function ShowLocation() {
  const location = useLocation()
  return <p data-testid="location">{`${location.pathname}|${JSON.stringify(location.state)}`}</p>
}

function renderStart() {
  render(
    <MemoryRouter initialEntries={['/werewolf']}>
      <Routes>
        <Route path="/werewolf" element={<StartRoom game="werewolf" />} />
        <Route path="*" element={<ShowLocation />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('StartRoom', () => {
  afterEach(cleanup)

  it('creates a room with the typed name', async () => {
    renderStart()
    const user = userEvent.setup()
    await user.click(screen.getByTestId('play-own-phones'))
    await user.type(screen.getByTestId('create-room-name'), 'Ann')
    await user.click(screen.getByTestId('create-room-submit'))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/werewolf\/room\/[A-HJ-NP-Z]{4}\|\{"create":true,"name":"Ann"\}$/)
  })

  it('joins by a typed code in any case', async () => {
    renderStart()
    const user = userEvent.setup()
    expect(screen.getByTestId('join-code-submit')).toBeDisabled()
    await user.type(screen.getByTestId('join-code-input'), 'wolf')
    await user.click(screen.getByTestId('join-code-submit'))
    expect(screen.getByTestId('location')).toHaveTextContent('/werewolf/room/WOLF|null')
  })
})
