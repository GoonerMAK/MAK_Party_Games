import { useState } from 'react'
import type { RoomScreenProps } from '../../../rooms/roomScreens'
import { ROLES } from '../engine/roles'
import type { RoleId, TurnInput } from '../engine/types'
import { NightTurnScreen } from '../NightTurnScreen'
import { describeInfo, describeResult } from '../nightText'
import { formatClock, useNow } from '../useNow'
import styles from '../Werewolf.module.css'
import type { NightView, WerewolfView } from './werewolfRoom'

function RoleCard({ role }: { role: RoleId }) {
  return (
    <div data-testid="my-role">
      <h3 data-testid="my-role-name">{ROLES[role].name}</h3>
      <p data-testid="my-role-description">{ROLES[role].description}</p>
    </div>
  )
}

function PeekRole({ role }: { role: RoleId }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} data-testid="peek-role">
        {open ? 'Hide my role' : 'Peek at my role'}
      </button>
      {open && <RoleCard role={role} />}
    </>
  )
}

function waitingText(waiting: number): string {
  return waiting === 1 ? 'Waiting for 1 more player.' : `Waiting for ${waiting} more players.`
}

function AppDeal({ view, onSeen }: { view: Extract<WerewolfView, { mode: 'app' }>; onSeen: () => void }) {
  const [revealed, setRevealed] = useState(false)
  if (!view.role) return <p className={styles.muted}>Roles are being dealt. You’re watching.</p>
  if (view.seen) {
    return (
      <>
        <p data-testid="deal-waiting">{waitingText(view.waiting)}</p>
        <PeekRole role={view.role} />
      </>
    )
  }
  if (!revealed) {
    return (
      <button type="button" className={styles.primary} onClick={() => setRevealed(true)} data-testid="deal-reveal">
        Tap to see your role
      </button>
    )
  }
  return (
    <>
      <RoleCard role={view.role} />
      <button type="button" className={styles.primary} onClick={onSeen} data-testid="deal-seen">
        Got it
      </button>
    </>
  )
}

function CardsDeal({ view, onDraw }: { view: Extract<WerewolfView, { mode: 'cards' }>; onDraw: (role: RoleId) => void }) {
  if (view.watching) return <p className={styles.muted}>Players are checking their cards. You’re watching.</p>
  return (
    <>
      {view.mismatchRound > 0 && view.picked === null && (
        <p className={styles.errors} data-testid="deal-mismatch">
          The cards didn’t match the deck. Everyone, shuffle, deal again and tap your new card.
        </p>
      )}
      <p>Tap the card you drew.</p>
      <div className={styles.targets}>
        {view.options.map((role) => (
          <button
            key={role}
            type="button"
            className={view.picked === role ? styles.selected : undefined}
            aria-pressed={view.picked === role}
            onClick={() => onDraw(role)}
            data-testid={`deal-card-option-${role}`}
          >
            {ROLES[role].name}
          </button>
        ))}
      </div>
      {view.picked && <p data-testid="deal-waiting">{waitingText(view.waiting)}</p>}
    </>
  )
}

function Countdown({ until, offset, testId, children }: { until: number; offset: number; testId: string; children: (left: string) => string }) {
  const now = useNow() + offset
  return <p data-testid={testId}>{children(formatClock(until - now))}</p>
}

function RoomNight({ view, onAct }: { view: NightView; onAct: (input: TurnInput) => void }) {
  const [offset] = useState(() => view.now - Date.now())

  function body() {
    if (!view.role) return <p className={styles.muted}>The village sleeps. You’re watching.</p>
    if (view.witch) {
      return (
        <NightTurnScreen key="witch" players={view.players} turn={view.witch.turn} onAct={onAct}>
          <Countdown until={view.witch.endsAt} offset={offset} testId="witch-clock">
            {(left) => `${left} left to decide`}
          </Countdown>
        </NightTurnScreen>
      )
    }
    if (view.turn) {
      return (
        <NightTurnScreen key="turn" players={view.players} turn={view.turn} onAct={onAct}>
          {view.lockAt !== null && (
            <Countdown until={view.lockAt} offset={offset} testId="wolf-lock">
              {(left) => `The pack agrees. Locking in ${left}.`}
            </Countdown>
          )}
        </NightTurnScreen>
      )
    }
    return (
      <>
        {view.result && view.result.kind !== 'none' && (
          <p className={styles.result} data-testid="turn-result">
            {describeResult(view.players, view.result)}
          </p>
        )}
        {view.news.length > 0 && (
          <ul className={styles.info} data-testid="night-news">
            {view.news.map((info, i) => (
              <li key={i}>{describeInfo(view.players, info)}</li>
            ))}
          </ul>
        )}
        <p data-testid={view.acted ? 'night-waiting' : 'night-watching'}>
          {view.acted ? 'Waiting for the night to end.' : 'You’re out of the game. Watching the night.'}
        </p>
        <PeekRole role={view.role} />
      </>
    )
  }

  return (
    <>
      <Countdown until={view.endsAt} offset={offset} testId="night-clock">
        {(left) => `Night ${view.night} · ${left}`}
      </Countdown>
      {body()}
    </>
  )
}

export function WerewolfRoomPlay({ room, you, match, controls }: RoomScreenProps) {
  const view = match as WerewolfView | null
  const isHost = room.hostId === you

  function content() {
    if (!view) return <p className={styles.muted}>Starting…</p>
    if (view.stage === 'night') return <RoomNight view={view} onAct={(input) => controls.act({ type: 'night', input })} />
    if (view.stage === 'nightOver') {
      return (
        <>
          <p data-testid="night-over">The night is over. Morning comes in the next update.</p>
          {view.role ? <PeekRole role={view.role} /> : <p className={styles.muted}>You’re watching.</p>}
        </>
      )
    }
    if (view.mode === 'app') return <AppDeal view={view} onSeen={() => controls.act({ type: 'seen' })} />
    return <CardsDeal view={view} onDraw={(role) => controls.act({ type: 'draw', role })} />
  }

  return (
    <section className={styles.screen} data-testid="room-play">
      <h2>{view?.stage === 'night' ? 'Night' : 'Your role'}</h2>
      {content()}
      {isHost && (
        <button type="button" onClick={controls.end} data-testid="end-game">
          End game, back to lobby
        </button>
      )}
    </section>
  )
}
