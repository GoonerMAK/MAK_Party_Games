import { useEffect, useRef, useState } from 'react'
import type { RoomScreenProps } from '../../../rooms/roomScreens'
import { dayReminders, describeGameOver, describeMorning } from '../announcements'
import { ROLES } from '../engine/roles'
import type { PlayerId, RoleId, TurnInput } from '../engine/types'
import { GameOverScreen } from '../GameOverScreen'
import { HunterScreen } from '../HunterScreen'
import { MorningScreen } from '../MorningScreen'
import { NightTurnScreen } from '../NightTurnScreen'
import { describeInfo, describeResult } from '../nightText'
import { speak } from '../speak'
import { formatClock, useNow } from '../useNow'
import styles from '../Werewolf.module.css'
import type { DayView, HunterShot, HunterView, MorningView, NightPlayer, NightView, TimerOp, WerewolfView } from './werewolfRoom'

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

function useServerOffset(serverNow: number): number {
  const [offset] = useState(() => serverNow - Date.now())
  return offset
}

function RoomNight({ view, onAct }: { view: NightView; onAct: (input: TurnInput) => void }) {
  const offset = useServerOffset(view.now)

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

function DeadBanner() {
  return (
    <p className={styles.dead} data-testid="dead-banner">
      You’re dead. You can watch, but you can’t act.
    </p>
  )
}

function RoomMorning({ view, isHost, onContinue }: { view: MorningView; isHost: boolean; onContinue: () => void }) {
  const offset = useServerOffset(view.now)
  return (
    <MorningScreen players={view.players} news={view.news}>
      {isHost ? (
        <>
          <button type="button" className={styles.primary} data-testid="news-continue" onClick={onContinue}>
            Continue
          </button>
          <Countdown until={view.autoAt} offset={offset} testId="news-auto">
            {(left) => `Moving on by itself in ${left}.`}
          </Countdown>
        </>
      ) : (
        <Countdown until={view.autoAt} offset={offset} testId="news-waiting">
          {(left) => `Waiting for the host. Moving on in ${left}.`}
        </Countdown>
      )}
    </MorningScreen>
  )
}

function RoomHunter({ view, onShoot }: { view: HunterView; onShoot: (targetId: PlayerId) => void }) {
  const offset = useServerOffset(view.now)
  const clock = (
    <Countdown until={view.endsAt} offset={offset} testId="hunter-clock">
      {(left) => `${left} left to shoot. No pick in time means no shot.`}
    </Countdown>
  )
  if (view.shooting) {
    return (
      <HunterScreen players={view.players} hunterId={view.hunterId} onShoot={onShoot}>
        <p>Take someone down with you.</p>
        {clock}
      </HunterScreen>
    )
  }
  return (
    <>
      <h2>{view.players[view.hunterId].name} was the Hunter</h2>
      <p data-testid="hunter-waiting">They’re choosing who to take down.</p>
      {clock}
    </>
  )
}

function shotLines(players: NightPlayer[], shot: HunterShot): string[] {
  const hunter = players[shot.hunterId].name
  if (shot.deaths.length === 0) return [`${hunter} the Hunter didn’t shoot.`]
  return shot.deaths.map((death) => {
    const name = players[death.playerId].name
    const line = death.cause === 'hunter' ? `${hunter} the Hunter took ${name} down.` : `${name} died too.`
    return death.role ? `${line} They were the ${ROLES[death.role].name}.` : line
  })
}

const TIMER_BUTTONS: { op: TimerOp; label: string }[] = [
  { op: 'remove', label: '−1 min' },
  { op: 'add', label: '+1 min' },
]

function RoomDay({ view, isHost, onTimer }: { view: DayView; isHost: boolean; onTimer: (op: TimerOp) => void }) {
  const offset = useServerOffset(view.now)
  const now = useNow() + offset
  const running = view.timer.endsAt !== null
  const left = view.timer.endsAt !== null ? view.timer.endsAt - now : view.timer.leftMs
  const shots = view.shots.flatMap((shot) => shotLines(view.players, shot))
  const reminders = dayReminders(view.deck, view.players, view.sentAway, view.silenced)
  return (
    <>
      <p className={styles.timer} data-testid="day-timer">
        {formatClock(left)}
      </p>
      {!running && (
        <p className={styles.muted} data-testid="day-paused">
          Paused
        </p>
      )}
      {isHost && (
        <div className={styles.row}>
          <button type="button" data-testid={running ? 'timer-pause' : 'timer-resume'} onClick={() => onTimer(running ? 'pause' : 'resume')}>
            {running ? 'Pause' : 'Resume'}
          </button>
          {TIMER_BUTTONS.map(({ op, label }) => (
            <button key={op} type="button" data-testid={`timer-${op}`} onClick={() => onTimer(op)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {shots.length > 0 && (
        <ul className={styles.info} data-testid="hunter-shots">
          {shots.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {reminders.length > 0 && (
        <ul className={styles.info} data-testid="day-reminders">
          {reminders.map((reminder) => (
            <li key={reminder}>{reminder}</li>
          ))}
        </ul>
      )}
      <p>
        Eliminations today: <span data-testid="eliminations-left">{view.eliminationsLeft}</span>
      </p>
      <p className={styles.muted} data-testid="day-next">
        Talk it over. Voting comes in the next update.
      </p>
    </>
  )
}

function announcementOf(view: WerewolfView | null): { key: string; text: string } | null {
  if (view?.stage === 'morning' && view.readAloud) return { key: `morning-${view.news.night}`, text: describeMorning(view.players, view.news).join(' ') }
  if (view?.stage === 'over' && view.readAloud) return { key: 'over', text: describeGameOver(view.players, view.result) }
  return null
}

function titleOf(view: WerewolfView | null): string | null {
  if (!view || view.stage === 'deal') return 'Your role'
  if (view.stage === 'night') return 'Night'
  if (view.stage === 'day') return `Day ${view.day}`
  return null
}

export function WerewolfRoomPlay({ room, you, match, controls }: RoomScreenProps) {
  const view = match as WerewolfView | null
  const isHost = room.hostId === you
  const announcement = announcementOf(view)
  const lastSpoken = useRef<string | null>(null)

  useEffect(() => {
    if (!announcement || !isHost || lastSpoken.current === announcement.key) return
    lastSpoken.current = announcement.key
    speak(announcement.text)
  }, [announcement, isHost])

  function content() {
    if (!view) return <p className={styles.muted}>Starting…</p>
    switch (view.stage) {
      case 'night':
        return <RoomNight view={view} onAct={(input) => controls.act({ type: 'night', input })} />
      case 'morning':
      case 'hunter':
      case 'day':
        return (
          <>
            {view.alive === false && <DeadBanner />}
            {view.stage === 'morning' && <RoomMorning view={view} isHost={isHost} onContinue={() => controls.act({ type: 'continue' })} />}
            {view.stage === 'hunter' && <RoomHunter key={view.hunterId} view={view} onShoot={(targetId) => controls.act({ type: 'shoot', targetId })} />}
            {view.stage === 'day' && <RoomDay view={view} isHost={isHost} onTimer={(op) => controls.act({ type: 'timer', op })} />}
            {view.alive && view.role && <PeekRole role={view.role} />}
          </>
        )
      case 'over':
        return (
          <GameOverScreen players={view.players} log={view.log} result={view.result}>
            {!isHost && <p className={styles.muted} data-testid="over-waiting">Waiting for the host to start a new game.</p>}
          </GameOverScreen>
        )
      case 'deal':
        if (view.mode === 'app') return <AppDeal view={view} onSeen={() => controls.act({ type: 'seen' })} />
        return <CardsDeal view={view} onDraw={(role) => controls.act({ type: 'draw', role })} />
    }
  }

  const title = titleOf(view)
  return (
    <section className={styles.screen} data-testid="room-play">
      {title && <h2>{title}</h2>}
      {content()}
      {isHost &&
        (view?.stage === 'over' ? (
          <button type="button" className={styles.primary} onClick={controls.end} data-testid="new-game">
            New game
          </button>
        ) : (
          <button type="button" onClick={controls.end} data-testid="end-game">
            End game, back to lobby
          </button>
        ))}
    </section>
  )
}
