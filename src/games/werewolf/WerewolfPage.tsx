import { Moon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTheme } from '../../ui/theme'
import { showToast } from '../../ui/toastStore'
import { StartRoom } from '../../rooms/StartRoom'
import { describeGameOver, describeMorning, describeTie } from './announcements'
import { DayScreen } from './DayScreen'
import { DealScreen } from './DealScreen'
import { apply, createGame, currentTurn } from './engine/engine'
import { clearGame, loadGame, saveGame } from './engine/storage'
import type { ActionError, GameAction, GameSetup, GameState } from './engine/types'
import { GameOverScreen } from './GameOverScreen'
import { HunterScreen } from './HunterScreen'
import { MorningScreen } from './MorningScreen'
import { EndTurnButton, NightTurnScreen } from './NightTurnScreen'
import { PassGate } from './PassGate'
import { PrinceScreen } from './PrinceScreen'
import { SetupScreen } from './SetupScreen'
import { speak } from './speak'
import { useNow } from './useNow'
import styles from './Werewolf.module.css'

const EMPTY_NAMES = ['', '', '', '', '']

const ERROR_TEXT: Record<ActionError, string> = {
  wrongPhase: 'That can’t be done right now.',
  notYourTurn: 'Start your turn first.',
  notAllowed: 'That isn’t allowed for you tonight.',
  invalidTarget: 'Pick a valid player.',
  tooSoon: 'Wait for the minimum turn time.',
  alreadyActed: 'You already acted this turn.',
  notActed: 'Make your choice first.',
  oneUseSpent: 'That power is already used.',
  sameTargetTwice: 'You can’t pick the same player again.',
  cardCountMismatch: 'The cards drawn don’t match the deck.',
}

function gateKey(state: GameState): string | null {
  const phase = state.phase
  if (phase.kind === 'deal') return `deal-${phase.seat}`
  if (phase.kind === 'night') return `night-${phase.night}-${phase.lap}-${phase.seat}`
  return null
}

function gateName(state: GameState): string {
  const phase = state.phase
  if (phase.kind === 'deal' || phase.kind === 'night') return state.players[phase.seat].name
  return ''
}

export function WerewolfPage() {
  const [game, setGame] = useState<GameState | null>(() => loadGame(localStorage))
  const [names, setNames] = useState<string[]>(() => game?.players.map((p) => p.name) ?? EMPTY_NAMES)
  const [openGate, setOpenGate] = useState<string | null>(null)
  const [error, setError] = useState<ActionError | null>(null)
  const [tieNotice, setTieNotice] = useState<string | null>(null)
  const now = useNow()

  const phase = game?.phase
  useTheme(!phase ? null : phase.kind === 'deal' || phase.kind === 'night' ? 'night' : 'day')
  const announcement =
    game && phase?.kind === 'morning' ? describeMorning(game.players, phase.news).join(' ') : game && phase?.kind === 'over' ? describeGameOver(game.players, phase.result) : null

  useEffect(() => {
    if (announcement && game?.setup.settings.readAloud) speak(announcement)
  }, [announcement, game?.setup.settings.readAloud])

  function start(setup: GameSetup) {
    const created = createGame(setup)
    saveGame(created, localStorage)
    setNames(setup.playerNames)
    setOpenGate(null)
    setError(null)
    setGame(created)
  }

  function dispatch(action: GameAction): boolean {
    if (!game) return false
    const result = apply(game, action)
    if (!result.ok) {
      setError(result.error)
      if (result.error !== 'cardCountMismatch') showToast(ERROR_TEXT[result.error], 'error')
      return false
    }
    saveGame(result.state, localStorage)
    const tie = result.state.log.slice(game.log.length).find((entry) => entry.kind === 'tieBreak')
    setTieNotice(tie?.kind === 'tieBreak' ? describeTie(result.state.players, tie.playerIds, tie.picked) : null)
    setError(null)
    setGame(result.state)
    return true
  }

  function newGame() {
    clearGame(localStorage)
    setTieNotice(null)
    setGame(null)
    setOpenGate(null)
    setError(null)
  }

  function content() {
    if (!game || !phase) {
      return (
        <>
          <StartRoom game="werewolf" />
          <SetupScreen key={names.join('|')} initialNames={names} onStart={start} />
        </>
      )
    }
    const key = gateKey(game)
    if (key !== null && openGate !== key) {
      return (
        <PassGate
          name={gateName(game)}
          onReady={() => {
            if (phase.kind === 'night') dispatch({ type: 'startTurn', now: Date.now() })
            setOpenGate(key)
            setError(null)
          }}
        />
      )
    }
    switch (phase.kind) {
      case 'deal':
        return (
          <DealScreen
            key={phase.seat}
            state={game}
            seat={phase.seat}
            mismatch={error === 'cardCountMismatch'}
            onSeen={(lovers) => dispatch(lovers ? { type: 'seenRole', lovers } : { type: 'seenRole' })}
            onDraw={(role, lovers) => dispatch(lovers ? { type: 'drawCard', playerId: phase.seat, role, lovers } : { type: 'drawCard', playerId: phase.seat, role })}
            onRedeal={() => dispatch({ type: 'redeal' })}
          />
        )
      case 'night': {
        const turn = currentTurn(game)
        if (!turn) return null
        return (
          <NightTurnScreen key={key} players={game.players} turn={turn} onAct={(input) => dispatch({ type: 'act', input })}>
            <EndTurnButton turn={turn} now={now} onEnd={() => dispatch({ type: 'endTurn', now: Date.now() })} />
          </NightTurnScreen>
        )
      }
      case 'morning':
        return (
          <MorningScreen players={game.players} news={phase.news}>
            <button type="button" className={styles.primary} data-testid="news-continue" onClick={() => dispatch({ type: 'continue', now: Date.now() })}>
              Continue
            </button>
          </MorningScreen>
        )
      case 'hunter':
        return (
          <HunterScreen
            key={phase.hunterId}
            players={game.players}
            hunterId={phase.hunterId}
            onShoot={(targetId) => dispatch({ type: 'hunterShoot', targetId, now: Date.now() })}
          >
            <p>Hand them the phone. They take someone down with them.</p>
          </HunterScreen>
        )
      case 'day':
        return (
          <DayScreen
            key={`${phase.day}-${phase.eliminationsLeft}`}
            state={game}
            endsAt={phase.endsAt}
            eliminationsLeft={phase.eliminationsLeft}
            now={now}
            onVote={(playerId) => dispatch({ type: 'voteOut', playerId, now: Date.now() })}
            onTie={(playerIds) => dispatch({ type: 'voteTie', playerIds, now: Date.now() })}
          />
        )
      case 'princeSaved':
        return <PrinceScreen state={game} princeId={phase.princeId} onContinue={() => dispatch({ type: 'continue', now: Date.now() })} />
      case 'over':
        return (
          <GameOverScreen players={game.players} log={game.log} result={phase.result}>
            <button type="button" className={styles.primary} data-testid="new-game" onClick={newGame}>
              New game
            </button>
          </GameOverScreen>
        )
    }
  }

  return (
    <main className={styles.page} data-testid="werewolf-page">
      <h1 className={styles.title}>
        <Moon className="size-7 text-accent-strong" aria-hidden />
        Werewolf
      </h1>
      {tieNotice && (
        <p className={styles.result} data-testid="tie-notice">
          {tieNotice}
        </p>
      )}
      {content()}
    </main>
  )
}
