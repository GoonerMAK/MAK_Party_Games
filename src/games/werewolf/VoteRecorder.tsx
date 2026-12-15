import { useState } from 'react'
import type { PlayerId } from './engine/types'
import { buzz } from '../../ui/haptics'
import styles from './Werewolf.module.css'

type VoteRecorderProps = {
  players: { id: PlayerId; name: string; alive: boolean }[]
  onOut: (playerId: PlayerId) => void
  onAbstain: () => void
  onTie: (playerIds: PlayerId[]) => void
}

export function VoteRecorder({ players, onOut, onAbstain, onTie }: VoteRecorderProps) {
  const [tie, setTie] = useState(false)
  const [selected, setSelected] = useState<PlayerId[]>([])

  function toggle(id: PlayerId) {
    if (!tie) return setSelected([id])
    setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  }

  function record(send: () => void) {
    buzz('confirm')
    send()
  }

  function switchMode(next: boolean) {
    setTie(next)
    setSelected([])
  }

  return (
    <>
      <p>{tie ? 'Select the players who tied.' : 'Hands up. Tap who was voted out.'}</p>
      <div className={styles.targets}>
        {players
          .filter((p) => p.alive)
          .map((player) => (
            <button
              key={player.id}
              type="button"
              aria-pressed={selected.includes(player.id)}
              className={selected.includes(player.id) ? styles.selected : undefined}
              data-testid={`vote-target-${player.id}`}
              onClick={() => toggle(player.id)}
            >
              {player.name}
            </button>
          ))}
      </div>
      {tie ? (
        <div className={styles.row}>
          <button
            type="button"
            className={styles.primary}
            data-testid="vote-tie-confirm"
            disabled={selected.length < 2}
            onClick={() => record(() => onTie(selected))}
          >
            Pick one at random
          </button>
          <button type="button" data-testid="vote-tie-cancel" onClick={() => switchMode(false)}>
            Back
          </button>
        </div>
      ) : (
        <div className={styles.row}>
          <button
            type="button"
            className={styles.primary}
            data-testid="vote-confirm"
            disabled={selected.length !== 1}
            onClick={() => record(() => onOut(selected[0]))}
          >
            Vote out
          </button>
          <button type="button" data-testid="vote-abstain" onClick={() => record(onAbstain)}>
            Abstain
          </button>
          <button type="button" data-testid="vote-tie" onClick={() => switchMode(true)}>
            Tie
          </button>
        </div>
      )}
    </>
  )
}
