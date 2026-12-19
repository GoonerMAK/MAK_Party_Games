import type { PlayerId } from './engine/types'
import type { Roster } from './nightText'
import { buzz } from '../../ui/haptics'
import styles from './Werewolf.module.css'

type LoverPickerProps = { players: Roster; selected: PlayerId[]; onChange: (selected: PlayerId[]) => void }

export function LoverPicker({ players, selected, onChange }: LoverPickerProps) {
  function toggle(id: PlayerId) {
    buzz()
    if (selected.includes(id)) return onChange(selected.filter((x) => x !== id))
    onChange([...selected, id].slice(-2))
  }
  return (
    <div className={styles.notes} data-testid="lover-picker">
      <p>Pick two lovers. If one dies, so does the other. They learn it on their first night turn.</p>
      <div className={styles.targets}>
        {players.map((player) => (
          <button
            key={player.id}
            type="button"
            className={selected.includes(player.id) ? styles.selected : undefined}
            aria-pressed={selected.includes(player.id)}
            data-testid={`lover-${player.id}`}
            onClick={() => toggle(player.id)}
          >
            {player.name}
          </button>
        ))}
      </div>
    </div>
  )
}

