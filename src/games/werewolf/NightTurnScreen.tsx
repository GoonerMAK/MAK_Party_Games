import { useState } from 'react'
import type { ReactNode } from 'react'
import { ROLES } from './engine/roles'
import type { PlayerId, TurnInput, TurnView, WolfNote, WolfNotePreset } from './engine/types'
import { describeInfo, describeResult, NOTE_PRESETS } from './nightText'
import type { Roster } from './nightText'
import { formatClock } from './useNow'
import { buzz } from '../../ui/haptics'
import styles from './Werewolf.module.css'

type NightTurnScreenProps = {
  players: Roster
  turn: TurnView
  onAct: (input: TurnInput) => void
  notes?: boolean
  children?: ReactNode
}

type EndTurnButtonProps = {
  turn: TurnView
  now: number
  onEnd: () => void
}

const TARGET_COUNT: Partial<Record<TurnInput['kind'], number>> = { cupid: 2, hoodlum: 2 }
const SELF_ALLOWED: TurnInput['kind'][] = ['bodyguard', 'priest', 'cupid']
const SKIPPABLE: TurnInput['kind'][] = ['pi', 'priest']

function packIds(turn: TurnView): PlayerId[] {
  const pack = turn.info.find((i) => i.kind === 'pack')
  return pack && pack.kind === 'pack' ? pack.playerIds : []
}

function killCount(turn: TurnView): number {
  const info = turn.info.find((i) => i.kind === 'wolfKillCount')
  return info && info.kind === 'wolfKillCount' ? info.count : 1
}

function potions(turn: TurnView): { heal: boolean; poison: boolean } {
  const info = turn.info.find((i) => i.kind === 'witchVictims')
  if (!info || info.kind !== 'witchVictims') return { heal: false, poison: false }
  return { heal: info.canHeal && info.playerIds.length > 0, poison: info.canPoison }
}

function targetsFor(players: Roster, turn: TurnView, kind: TurnInput['kind']): Roster {
  const alive = players.filter((p) => p.alive)
  if (kind === 'wolfKill') return alive.filter((p) => !packIds(turn).includes(p.id))
  if (SELF_ALLOWED.includes(kind)) return alive
  return alive.filter((p) => p.id !== turn.playerId)
}

export function NightTurnScreen({ players, turn, onAct, notes = true, children }: NightTurnScreenProps) {
  const kind = turn.allowed[0]
  const [selected, setSelected] = useState<PlayerId[]>([])
  const [letter, setLetter] = useState('')
  const [heal, setHeal] = useState(false)
  const [poison, setPoison] = useState(false)
  const [notePreset, setNotePreset] = useState<WolfNotePreset | null>(null)
  const [noteText, setNoteText] = useState('')

  const available = potions(turn)
  const needsLetter = kind === 'ghost' || kind === 'deadCover'
  const maxTargets = kind === 'wolfKill' ? killCount(turn) : (TARGET_COUNT[kind] ?? 1)
  const showTargets = !needsLetter && kind !== 'troublemaker' && (kind !== 'witch' || poison)

  function toggle(id: PlayerId) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((x) => x !== id)
      const next = [...current, id]
      return next.length > maxTargets ? next.slice(next.length - maxTargets) : next
    })
  }

  function buildNote(): WolfNote | undefined {
    if (noteText.trim()) return { kind: 'text', text: noteText }
    if (notePreset) return selected[0] === undefined ? { kind: 'preset', preset: notePreset } : { kind: 'preset', preset: notePreset, targetId: selected[0] }
    return undefined
  }

  function confirm() {
    buzz('confirm')
    const first = selected[0]
    switch (kind) {
      case 'ghost':
      case 'deadCover':
        return onAct({ kind, letter })
      case 'wolfKill': {
        const note = buildNote()
        return onAct(note ? { kind, targetIds: selected, note } : { kind, targetIds: selected })
      }
      case 'cupid':
      case 'hoodlum':
        return onAct({ kind, targetIds: [selected[0], selected[1]] })
      case 'witch':
        return onAct({ kind, heal, poisonTargetId: poison ? (first ?? null) : null })
      case 'troublemaker':
        return onAct({ kind, use: true })
      case 'pi':
      case 'priest':
        return onAct({ kind, targetId: first ?? null })
      default:
        return onAct({ kind, targetId: first } as TurnInput)
    }
  }

  function skip() {
    if (kind === 'troublemaker') return onAct({ kind, use: false })
    if (kind === 'pi' || kind === 'priest') return onAct({ kind, targetId: null })
  }

  const confirmReady = needsLetter ? /^[a-z]$/i.test(letter) : kind === 'witch' ? !poison || selected.length === 1 : selected.length === maxTargets

  return (
    <section className={styles.screen} data-testid="night-turn">
      <p className={styles.muted}>
        Night {turn.night}
        {turn.lap === 2 ? ' · second round' : ''}
      </p>
      <h2 data-testid="turn-role">{ROLES[turn.role].name}</h2>
      <p className={styles.muted}>{ROLES[turn.role].description}</p>
      {turn.info.length > 0 && (
        <ul className={styles.info} data-testid="turn-info">
          {turn.info.map((info, i) => (
            <li key={i}>{describeInfo(players, info)}</li>
          ))}
        </ul>
      )}

      {!turn.acted && (
        <>
          <p>{promptFor(kind, maxTargets)}</p>
          {kind === 'witch' && (
            <div className={styles.row}>
              {available.heal && (
                <button type="button" aria-pressed={heal} data-testid="witch-heal" onClick={() => setHeal(!heal)}>
                  {heal ? '✓ Heal' : 'Heal'}
                </button>
              )}
              {available.poison && (
                <button type="button" aria-pressed={poison} data-testid="witch-poison" onClick={() => setPoison(!poison)}>
                  {poison ? '✓ Poison' : 'Poison'}
                </button>
              )}
            </div>
          )}
          {needsLetter && (
            <input
              aria-label="Letter"
              className={styles.letter}
              maxLength={1}
              data-testid="letter-input"
              value={letter}
              onChange={(event) => setLetter(event.target.value)}
            />
          )}
          {showTargets && (
            <div className={styles.targets}>
              {targetsFor(players, turn, kind).map((player) => (
                <button
                  key={player.id}
                  type="button"
                  aria-pressed={selected.includes(player.id)}
                  className={selected.includes(player.id) ? styles.selected : undefined}
                  data-testid={`target-${player.id}`}
                  onClick={() => toggle(player.id)}
                >
                  {player.name}
                </button>
              ))}
            </div>
          )}
          {kind === 'wolfKill' && notes && (
            <div className={styles.notes}>
              <div className={styles.row}>
                {NOTE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={notePreset === preset.id}
                    className={notePreset === preset.id ? styles.selected : undefined}
                    data-testid={`wolf-note-preset-${preset.id}`}
                    onClick={() => setNotePreset(notePreset === preset.id ? null : preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                aria-label="Note for the pack"
                placeholder="Note for the pack"
                maxLength={140}
                data-testid="wolf-note-text"
                value={noteText}
                onChange={(event) => setNoteText(event.target.value)}
              />
            </div>
          )}
          <div className={styles.row}>
            {kind === 'troublemaker' ? (
              <button type="button" className={styles.primary} data-testid="troublemaker-use" onClick={confirm}>
                Two eliminations tomorrow
              </button>
            ) : (
              <button type="button" className={styles.primary} data-testid="confirm-action" disabled={!confirmReady} onClick={confirm}>
                Confirm
              </button>
            )}
            {(SKIPPABLE.includes(kind) || kind === 'troublemaker') && (
              <button type="button" data-testid="skip-action" onClick={skip}>
                Skip
              </button>
            )}
          </div>
        </>
      )}

      {turn.acted && turn.result && (
        <p className={styles.result} data-testid="turn-result">
          {describeResult(players, turn.result)}
        </p>
      )}

      {children}
    </section>
  )
}

export function EndTurnButton({ turn, now, onEnd }: EndTurnButtonProps) {
  const canEnd = turn.acted && turn.canEndAt !== null && now >= turn.canEndAt
  return (
    <button type="button" className={styles.primary} data-testid="end-turn" disabled={!canEnd} onClick={onEnd}>
      {turn.acted && turn.canEndAt !== null && now < turn.canEndAt ? `Wait ${formatClock(turn.canEndAt - now)}` : 'End turn, pass the phone'}
    </button>
  )
}

function promptFor(kind: TurnInput['kind'], count: number): string {
  switch (kind) {
    case 'cover':
      return 'Tap who you suspect.'
    case 'deadCover':
      return 'Type any letter.'
    case 'ghost':
      return 'Give the village one letter.'
    case 'wolfKill':
      return count > 1 ? `Tap ${count} victims.` : 'Tap your victim.'
    case 'seer':
      return 'Check if a player is a werewolf.'
    case 'auraSeer':
      return 'Check if a player has a special role.'
    case 'pi':
      return 'Check a player and their neighbours, or skip.'
    case 'sorceress':
      return 'Check if a player is the Seer.'
    case 'bodyguard':
      return 'Protect a player.'
    case 'priest':
      return 'Bless a player, or skip.'
    case 'witch':
      return 'Heal the victims, poison a player, or confirm to pass.'
    case 'oldHag':
      return 'Send a player away for tomorrow.'
    case 'spellcaster':
      return 'Silence a player for tomorrow.'
    case 'troublemaker':
      return 'Make tomorrow a double elimination day?'
    case 'cupid':
      return 'Pick two lovers.'
    case 'hoodlum':
      return 'Pick two players who must die.'
    case 'doppelganger':
      return 'Pick a player to copy when they die.'
    case 'cultLeader':
      return 'Add a player to your cult.'
  }
}
