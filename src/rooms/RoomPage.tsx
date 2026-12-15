import { useCallback, useEffect } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { games } from '../games/registry'
import type { GameInfo } from '../games/registry'
import { isRoomCode, newRoomCode, roomPath } from './code'
import { Lobby } from './Lobby'
import { NameForm } from './NameForm'
import type { MemberId, PublicRoom, RoomError } from './protocol'
import { ROOM_SCREENS } from './roomScreens'
import { useRoom } from './useRoom'
import type { RoomIntent } from './useRoom'
import { showToast } from '../ui/toastStore'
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
  cannotTakeHost: 'Someone else became host first, or the host is back.',
}

function HostAway({ room, you, onTake }: { room: PublicRoom; you: MemberId; onTake: () => void }) {
  if (!room.hostAway || room.hostId === you) return null
  const host = [...room.players, ...room.watchers].find((member) => member.id === room.hostId)
  const seated = room.players.some((player) => player.id === you)
  return (
    <div className={styles.notice} data-testid="host-away">
      <p>{host ? `${host.name}’s phone is away.` : 'The host’s phone is away.'} The game carries on, but only the host can move some steps.</p>
      {room.canTakeHost && seated ? (
        <button type="button" className={styles.primary} data-testid="take-host" onClick={onTake}>
          Become host
        </button>
      ) : (
        <p className={styles.muted}>{seated ? 'If they don’t come back within 30 seconds, you can take over.' : 'A player can take over soon.'}</p>
      )}
    </div>
  )
}

function RoomSession({ game, code, intent }: { game: GameInfo; code: string; intent: RoomIntent }) {
  const navigate = useNavigate()
  const retryWithNewCode = useCallback(() => navigate(roomPath(game.id, newRoomCode()), { replace: true, state: intent }), [navigate, game.id, intent])
  const { view, joinAs, reorder, remove, takeHost, controls } = useRoom(code, game.id, intent, retryWithNewCode)
  const screens = ROOM_SCREENS[game.id]
  const link = `${location.origin}${roomPath(game.id, code)}`
  const actionError = view.status === 'joined' ? view.error : undefined
  const errorId = view.status === 'joined' ? view.errorId : undefined

  useEffect(() => {
    if (actionError && errorId) showToast(ERROR_TEXT[actionError], 'error')
  }, [actionError, errorId])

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
            <HostAway room={view.room} you={view.you} onTake={takeHost} />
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
