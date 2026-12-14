import { useCallback } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { games } from '../games/registry'
import type { GameInfo } from '../games/registry'
import { isRoomCode, newRoomCode, roomPath } from './code'
import { Lobby } from './Lobby'
import { NameForm } from './NameForm'
import type { RoomError } from './protocol'
import { ROOM_SCREENS } from './roomScreens'
import { useRoom } from './useRoom'
import type { RoomIntent } from './useRoom'
import styles from './Room.module.css'

const ERROR_TEXT: Record<RoomError, string> = {
  noRoom: 'There’s no room with this code. Check the code, or ask the host for the link.',
  codeTaken: 'That room code is taken.',
  wrongGame: 'This room is for a different game.',
  needName: 'Type your name to join.',
  badName: 'Names need 1 to 20 characters.',
  nameTaken: 'Someone in the room already has that name.',
  roomFull: 'This room is full (20 people).',
  notHost: 'Only the host can do that.',
  badOrder: 'The seats changed. Try again.',
  notFound: 'That player already left.',
  badMessage: 'Something went wrong. Try again.',
  notInLobby: 'That can only be done before the game starts.',
  notPlaying: 'The game has already ended.',
  playersOffline: 'Everyone needs to be online to start.',
  badSetup: 'That setup isn’t valid.',
  cannotStart: 'The deck doesn’t fit the room yet.',
  badAction: 'That can’t be done right now.',
}

function RoomSession({ game, code, intent }: { game: GameInfo; code: string; intent: RoomIntent }) {
  const navigate = useNavigate()
  const retryWithNewCode = useCallback(() => navigate(roomPath(game.id, newRoomCode()), { replace: true, state: intent }), [navigate, game.id, intent])
  const { view, joinAs, reorder, remove, controls } = useRoom(code, game.id, intent, retryWithNewCode)
  const screens = ROOM_SCREENS[game.id]
  const link = `${location.origin}${roomPath(game.id, code)}`

  function content() {
    switch (view.status) {
      case 'connecting':
        return <p className={styles.muted}>Connecting…</p>
      case 'failed':
        return (
          <>
            <p className={styles.error} role="alert" data-testid="room-error">
              {ERROR_TEXT[view.error]}
            </p>
            <Link to={game.path}>Back to {game.name}</Link>
          </>
        )
      case 'needName':
        return (
          <>
            {view.removed && (
              <p className={styles.muted} data-testid="room-removed">
                The host removed you. You can join again with a name.
              </p>
            )}
            <NameForm
              submitLabel={intent.create ? 'Create room' : 'Join room'}
              error={view.error ? ERROR_TEXT[view.error] : undefined}
              onSubmit={joinAs}
              testId="join-room"
            />
          </>
        )
      case 'joined':
        return (
          <>
            {view.error && (
              <p className={styles.error} role="alert">
                {ERROR_TEXT[view.error]}
              </p>
            )}
            {view.room.phase === 'lobby' ? (
              <>
                <Lobby room={view.room} you={view.you} link={link} onReorder={reorder} onRemove={remove} />
                {screens && <screens.Setup room={view.room} you={view.you} match={view.match} controls={controls} />}
              </>
            ) : (
              screens && <screens.Play room={view.room} you={view.you} match={view.match} controls={controls} />
            )}
          </>
        )
    }
  }

  return (
    <main className={styles.page} data-testid="room-page">
      <h1 className={styles.title}>
        {game.name} · Room {code}
      </h1>
      {content()}
    </main>
  )
}

export function RoomPage() {
  const params = useParams()
  const location = useLocation()
  const game = games.find((candidate) => candidate.id === params.game)
  const code = params.code ?? ''
  if (!game) return <Navigate to="/" replace />
  if (!isRoomCode(code)) {
    const upper = code.toUpperCase()
    return <Navigate to={isRoomCode(upper) ? roomPath(game.id, upper) : game.path} replace />
  }
  const intent = (location.state as RoomIntent | null) ?? {}
  return <RoomSession key={code} game={game} code={code} intent={intent} />
}
