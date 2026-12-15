import { ArrowRight, Smartphone, Users } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { isRoomCode, newRoomCode, normalizeRoomCode, roomPath } from './code'
import { NameForm } from './NameForm'
import type { RoomIntent } from './useRoom'
import styles from './Room.module.css'

export function StartRoom({ game }: { game: string }) {
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [code, setCode] = useState('')
  const normalized = normalizeRoomCode(code)

  function create(name: string) {
    const intent: RoomIntent = { create: true, name }
    navigate(roomPath(game, newRoomCode()), { state: intent })
  }

  function joinByCode(event: FormEvent) {
    event.preventDefault()
    if (isRoomCode(normalized)) navigate(roomPath(game, normalized))
  }

  return (
    <section className={styles.start} data-testid="start-room">
      <div className={styles.panel}>
        <h2 className="flex items-center gap-2">
          <Users className="size-5 text-accent-strong" aria-hidden />
          Everyone on their own phone
        </h2>
        <p className={styles.muted}>Best for a group: each phone shows only its owner’s role, and the app keeps time.</p>
        {creating ? (
          <NameForm submitLabel="Create room" onSubmit={create} testId="create-room" />
        ) : (
          <button type="button" className={styles.primary} onClick={() => setCreating(true)} data-testid="play-own-phones">
            Create a room
            <ArrowRight className="size-4" aria-hidden />
          </button>
        )}
        <form className={styles.codeForm} onSubmit={joinByCode}>
          <label className={styles.field}>
            Joining a friend? Enter their room code
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              maxLength={4}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="WOLF"
              data-testid="join-code-input"
            />
          </label>
          <button type="submit" disabled={!isRoomCode(normalized)} data-testid="join-code-submit">
            Join
          </button>
        </form>
      </div>
      <h2 className="flex items-center gap-2">
        <Smartphone className="size-5 text-accent-strong" aria-hidden />
        Or pass one phone around
      </h2>
    </section>
  )
}
