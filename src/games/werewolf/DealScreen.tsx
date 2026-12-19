import { useState } from 'react'
import { ROLES } from './engine/roles'
import type { GameState, PlayerId, RoleId } from './engine/types'
import { LoverPicker } from './LoverPicker'
import { loversOrUndefined } from './nightText'
import { formatClock, useNow } from './useNow'
import styles from './Werewolf.module.css'

type DealScreenProps = {
  state: GameState
  seat: number
  mismatch: boolean
  onSeen: (lovers?: [PlayerId, PlayerId]) => void
  onDraw: (role: RoleId, lovers?: [PlayerId, PlayerId]) => void
  onRedeal: () => void
}

export function DealScreen({ state, seat, mismatch, onSeen, onDraw, onRedeal }: DealScreenProps) {
  const now = useNow()
  const [shownAt] = useState(() => Date.now())
  const [picked, setPicked] = useState<RoleId | null>(null)
  const [lovers, setLovers] = useState<PlayerId[]>([])
  const appMode = state.setup.dealMode === 'app'
  const role = appMode ? state.players[seat].role : picked
  const isCupid = role === 'cupid'
  const readyAt = shownAt + state.setup.settings.minTurnSeconds * 1000
  const waiting = now < readyAt
  const ready = role !== null && !waiting && (!isCupid || lovers.length === 2)
  const pair = isCupid ? loversOrUndefined(lovers) : undefined

  const confirm = (
    <button
      type="button"
      className={styles.primary}
      data-testid="deal-seen"
      disabled={!ready}
      onClick={() => (appMode ? onSeen(pair) : picked && onDraw(picked, pair))}
    >
      {role !== null && waiting ? `Wait ${formatClock(readyAt - now)}` : 'Got it, pass the phone'}
    </button>
  )
  const picker = isCupid && <LoverPicker players={state.players} selected={lovers} onChange={setLovers} />

  if (appMode) {
    const info = ROLES[state.players[seat].role]
    return (
      <section className={styles.screen}>
        <p className={styles.muted}>Your role</p>
        <div className={styles.reveal}>
          <h2 data-testid="deal-role">{info.name}</h2>
          <p data-testid="deal-role-description">{info.description}</p>
        </div>
        {picker}
        {confirm}
      </section>
    )
  }
  const options = [...new Set(state.setup.deck)]
  return (
    <section className={styles.screen}>
      <p>Tap the card you drew.</p>
      <div className={styles.targets}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className={picked === option ? styles.selected : undefined}
            aria-pressed={picked === option}
            data-testid={`deal-card-option-${option}`}
            onClick={() => {
              setPicked(option)
              setLovers([])
            }}
          >
            {ROLES[option].name}
          </button>
        ))}
      </div>
      {picker}
      {confirm}
      {mismatch && (
        <div className={styles.errors}>
          <p data-testid="deal-mismatch">The cards drawn don't match the deck. Shuffle and deal again.</p>
          <button type="button" className={styles.primary} data-testid="deal-redeal" onClick={onRedeal}>
            Deal again
          </button>
        </div>
      )}
    </section>
  )
}
