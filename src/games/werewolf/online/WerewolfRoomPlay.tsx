import { useEffect, useRef, useState } from 'react'
import type { RoomScreenProps } from '../../../rooms/roomScreens'
import { dayReminders, describeGameOver, describeMorning, describeTie } from '../announcements'
import { ROLES } from '../engine/roles'
import type { PlayerId, RoleId, TurnInput } from '../engine/types'
import { GameOverScreen } from '../GameOverScreen'
import { HunterScreen } from '../HunterScreen'
import { MorningScreen } from '../MorningScreen'
import { LoverPicker } from '../LoverPicker'
import { NightTurnScreen } from '../NightTurnScreen'
import { NightChat } from './NightChatPanel'
import type { ChatSend } from './nightChat'
import { describeInfo, describeResult, loversOrUndefined } from '../nightText'
import { speak } from '../speak'
import { buzz } from '../../../ui/haptics'
import { useTheme } from '../../../ui/theme'
import type { Theme } from '../../../ui/theme'
import { VoteRecorder } from '../VoteRecorder'
import { formatClock, useNow } from '../useNow'
import styles from '../Werewolf.module.css'
import type { Ballot } from './dayVote'
import type { DayView, HunterShot, HunterView, MorningView, NightPlayer, NightView, TimerOp, VerdictView, VoteView, WerewolfView } from './werewolfRoom'

function RoleCard({ role }: { role: RoleId }) {
  return (
    <div className={styles.reveal} data-testid="my-role">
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

function AppDeal({ view, onSeen }: { view: Extract<WerewolfView, { mode: 'app' }>; onSeen: (lovers?: [PlayerId, PlayerId]) => void }) {
  const [revealed, setRevealed] = useState(false)
  const [lovers, setLovers] = useState<PlayerId[]>([])
  const isCupid = view.role === 'cupid'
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
      <button
        type="button"
        className={styles.primary}
        onClick={() => {
          buzz('reveal')
          setRevealed(true)
        }}
        data-testid="deal-reveal"
      >
        Tap to see your role
      </button>
    )
  }
  return (
    <>
      <RoleCard role={view.role} />
      {isCupid && <LoverPicker players={view.players ?? []} selected={lovers} onChange={setLovers} />}
      <button
        type="button"
        className={styles.primary}
        disabled={isCupid && lovers.length !== 2}
        onClick={() => onSeen(isCupid ? loversOrUndefined(lovers) : undefined)}
        data-testid="deal-seen"
      >
        Got it
      </button>
    </>
  )
}

function CardsDeal({ view, onDraw }: { view: Extract<WerewolfView, { mode: 'cards' }>; onDraw: (role: RoleId, lovers?: [PlayerId, PlayerId]) => void }) {
  const [linking, setLinking] = useState(false)
  const [lovers, setLovers] = useState<PlayerId[]>([])
  if (view.watching) return <p className={styles.muted}>Players are checking their cards. You’re watching.</p>
  const cupidShown = linking || view.picked === 'cupid'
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
            className={(cupidShown ? role === 'cupid' : view.picked === role) ? styles.selected : undefined}
            aria-pressed={cupidShown ? role === 'cupid' : view.picked === role}
            onClick={() => {
              buzz()
              setLinking(role === 'cupid')
              if (role !== 'cupid') onDraw(role)
            }}
            data-testid={`deal-card-option-${role}`}
          >
            {ROLES[role].name}
          </button>
        ))}
      </div>
      {linking && (
        <>
          <LoverPicker players={view.players ?? []} selected={lovers} onChange={setLovers} />
          <button
            type="button"
            className={styles.primary}
            disabled={lovers.length !== 2}
            onClick={() => {
              setLinking(false)
              onDraw('cupid', loversOrUndefined(lovers))
            }}
            data-testid="deal-seen"
          >
            Got it
          </button>
        </>
      )}
      {view.picked && !linking && <p data-testid="deal-waiting">{waitingText(view.waiting)}</p>}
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

function RoomNight({ view, onAct, onChat }: { view: NightView; onAct: (input: TurnInput) => void; onChat: (send: ChatSend) => void }) {
  const offset = useServerOffset(view.now)

  function body() {
    if (!view.role) return <p className={styles.muted}>The village sleeps. You’re watching.</p>
    if (view.witch) {
      return (
        <NightTurnScreen key="witch" players={view.players} turn={view.witch.turn} onAct={onAct} notes={false}>
          <Countdown until={view.witch.endsAt} offset={offset} testId="witch-clock">
            {(left) => `${left} left to decide`}
          </Countdown>
        </NightTurnScreen>
      )
    }
    if (view.turn) {
      return (
        <NightTurnScreen key="turn" players={view.players} turn={view.turn} onAct={onAct} notes={false}>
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
      <NightChat players={view.players} chats={view.chats} onSend={onChat} />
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
    const line = death.shot ? `${hunter} the Hunter took ${name} down.` : `${name} died too.`
    return death.role ? `${line} They were the ${ROLES[death.role].name}.` : line
  })
}

const TIMER_BUTTONS: { op: TimerOp; label: string }[] = [
  { op: 'remove', label: '−1 min' },
  { op: 'add', label: '+1 min' },
]

function choiceName(players: NightPlayer[], choice: Ballot): string {
  return choice === 'abstain' ? 'Abstain' : players[choice].name
}

function RoomVote({ players, vote, isHost, offset, onVote, onClose }: {
  players: NightPlayer[]
  vote: VoteView
  isHost: boolean
  offset: number
  onVote: (choice: Ballot) => void
  onClose: () => void
}) {
  const pick = (choice: Ballot, label: string, testId: string) => (
    <button
      key={testId}
      type="button"
      aria-pressed={vote.mine === choice}
      className={vote.mine === choice ? styles.selected : undefined}
      data-testid={testId}
      onClick={() => {
        buzz('confirm')
        onVote(choice)
      }}
    >
      {label}
    </button>
  )
  return (
    <>
      <ul className={styles.info} data-testid="vote-ballots">
        {vote.ballots.map(({ playerId, choice }) => (
          <li key={playerId} data-testid={`ballot-${playerId}`}>
            {choice === null ? `${players[playerId].name}: not voted yet` : `${players[playerId].name} → ${choiceName(players, choice)}`}
          </li>
        ))}
      </ul>
      {vote.closesAt !== null && (
        <Countdown until={vote.closesAt} offset={offset} testId="vote-closing">
          {(left) => `Everyone has voted. Closing in ${left}.`}
        </Countdown>
      )}
      {vote.canVote ? (
        <div className={styles.targets}>
          {vote.players && players.filter((p) => p.alive).map((p) => pick(p.id, p.name, `cast-${p.id}`))}
          {vote.abstain && pick('abstain', 'Abstain', 'cast-abstain')}
        </div>
      ) : (
        <p className={styles.muted} data-testid="vote-cannot">
          You can’t vote today.
        </p>
      )}
      {isHost && (
        <button type="button" data-testid="vote-close" onClick={onClose}>
          Close the vote
        </button>
      )}
    </>
  )
}

function DayVoting({ view, isHost, offset, act }: { view: DayView; isHost: boolean; offset: number; act: (action: unknown) => void }) {
  if (view.voting === 'handsUp') {
    if (!isHost) return <p data-testid="handsup-waiting">Hands up! The host records the result.</p>
    return (
      <VoteRecorder
        players={view.players}
        onOut={(choice) => act({ type: 'record', choice })}
        onAbstain={() => act({ type: 'record', choice: 'abstain' })}
        onTie={(playerIds) => act({ type: 'recordTie', playerIds })}
      />
    )
  }
  if (view.vote) {
    return (
      <RoomVote
        players={view.players}
        vote={view.vote}
        isHost={isHost}
        offset={offset}
        onVote={(choice) => act({ type: 'vote', choice })}
        onClose={() => act({ type: 'closeVote' })}
      />
    )
  }
  if (!isHost) return <p className={styles.muted} data-testid="vote-waiting">Talk it over. The host starts the vote.</p>
  return (
    <button type="button" className={styles.primary} data-testid="vote-start" onClick={() => act({ type: 'startVote' })}>
      Start the vote
    </button>
  )
}

function verdictLines(view: VerdictView): string[] {
  const name = (id: number) => view.players[id].name
  if (view.out === null) return ['The village abstained. Nobody is out.']
  const lines = view.tie ? [describeTie(view.players, view.tie, view.out, view.tieVotes ?? undefined)] : []
  if (view.princeSurvived) return [...lines, `${name(view.out)} is the Prince and survives the vote.`]
  const out = `${name(view.out)} is voted out.`
  return [...lines, view.role ? `${out} They were the ${ROLES[view.role].name}.` : out]
}

function RoomVerdict({ view, isHost, onContinue }: { view: VerdictView; isHost: boolean; onContinue: () => void }) {
  const offset = useServerOffset(view.now)
  return (
    <>
      <ul className={styles.info} data-testid="verdict">
        {verdictLines(view).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {view.totals && view.totals.length > 0 && (
        <p className={styles.muted} data-testid="verdict-totals">
          {view.totals.map((total) => `${choiceName(view.players, total.choice)}: ${total.votes}`).join(' · ')}
        </p>
      )}
      {isHost ? (
        <>
          <button type="button" className={styles.primary} data-testid="verdict-continue" onClick={onContinue}>
            Continue
          </button>
          <Countdown until={view.autoAt} offset={offset} testId="verdict-auto">
            {(left) => `Moving on by itself in ${left}.`}
          </Countdown>
        </>
      ) : (
        <Countdown until={view.autoAt} offset={offset} testId="verdict-waiting">
          {(left) => `Waiting for the host. Moving on in ${left}.`}
        </Countdown>
      )}
    </>
  )
}

function RoomDay({ view, isHost, onTimer, act }: { view: DayView; isHost: boolean; onTimer: (op: TimerOp) => void; act: (action: unknown) => void }) {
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
      <DayVoting view={view} isHost={isHost} offset={offset} act={act} />
    </>
  )
}

function announcementOf(view: WerewolfView | null): { key: string; text: string } | null {
  if (view?.stage === 'morning' && view.readAloud) return { key: `morning-${view.news.night}`, text: describeMorning(view.players, view.news).join(' ') }
  if (view?.stage === 'over' && view.readAloud) return { key: 'over', text: describeGameOver(view.players, view.result) }
  return null
}

function themeOf(view: WerewolfView | null): Theme {
  if (!view) return null
  return view.stage === 'deal' || view.stage === 'night' ? 'night' : 'day'
}

function titleOf(view: WerewolfView | null): string | null {
  if (!view || view.stage === 'deal') return 'Your role'
  if (view.stage === 'night') return 'Night'
  if (view.stage === 'day') return `Day ${view.day}`
  if (view.stage === 'verdict') return 'The vote'
  return null
}

export function WerewolfRoomPlay({ room, you, match, controls }: RoomScreenProps) {
  const view = match as WerewolfView | null
  const isHost = room.hostId === you
  const announcement = announcementOf(view)
  const lastSpoken = useRef<string | null>(null)
  useTheme(themeOf(view))

  useEffect(() => {
    if (!announcement || !isHost || lastSpoken.current === announcement.key) return
    lastSpoken.current = announcement.key
    speak(announcement.text)
  }, [announcement, isHost])

  function content() {
    if (!view) return <p className={styles.muted}>Starting…</p>
    switch (view.stage) {
      case 'night':
        return <RoomNight view={view} onAct={(input) => controls.act({ type: 'night', input })} onChat={(send) => controls.act({ type: 'chat', ...send })} />
      case 'morning':
      case 'hunter':
      case 'day':
      case 'verdict':
        return (
          <>
            {view.alive === false && <DeadBanner />}
            {view.stage === 'morning' && <RoomMorning view={view} isHost={isHost} onContinue={() => controls.act({ type: 'continue' })} />}
            {view.stage === 'hunter' && <RoomHunter key={view.hunterId} view={view} onShoot={(targetId) => controls.act({ type: 'shoot', targetId })} />}
            {view.stage === 'day' && <RoomDay view={view} isHost={isHost} onTimer={(op) => controls.act({ type: 'timer', op })} act={controls.act} />}
            {view.stage === 'verdict' && <RoomVerdict view={view} isHost={isHost} onContinue={() => controls.act({ type: 'continue' })} />}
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
        if (view.mode === 'app') return <AppDeal view={view} onSeen={(lovers) => controls.act(lovers ? { type: 'seen', lovers } : { type: 'seen' })} />
        return <CardsDeal key={view.mismatchRound} view={view} onDraw={(role, lovers) => controls.act(lovers ? { type: 'draw', role, lovers } : { type: 'draw', role })} />
    }
  }

  const title = titleOf(view)
  return (
    <section key={view?.stage ?? 'starting'} className={styles.screen} data-testid="room-play">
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
