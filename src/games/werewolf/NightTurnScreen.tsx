import { useState } from 'react'
import { ROLES } from './engine/roles'
import type { GameState, Player, PlayerId, TurnInfo, TurnInput, TurnResult, TurnView, WolfNote, WolfNotePreset } from './engine/types'
import { formatClock } from './useNow'
import styles from './Werewolf.module.css'

type NightTurnScreenProps = {
  state: GameState
  turn: TurnView
  now: number
  onAct: (input: TurnInput) => void
  onEnd: () => void
}

const NOTE_PRESETS: { id: WolfNotePreset; label: string }[] = [
  { id: 'kill', label: 'Kill' },
  { id: 'notThem', label: 'Not them' },
  { id: 'iAmSuspected', label: "I'm suspected" },
  { id: 'seerMightBe', label: 'Seer might be' },
  { id: 'followMyPick', label: 'Follow my pick' },
]

const TARGET_COUNT: Partial<Record<TurnInput['kind'], number>> = { cupid: 2, hoodlum: 2 }
const SELF_ALLOWED: TurnInput['kind'][] = ['bodyguard', 'priest', 'cupid']
const SKIPPABLE: TurnInput['kind'][] = ['pi', 'priest']

function nameOf(state: GameState, id: PlayerId): string {
  return state.players[id]?.name ?? '?'
}

function describeNote(state: GameState, note: WolfNote): string {
  if (note.kind === 'text') return note.text
  const label = NOTE_PRESETS.find((p) => p.id === note.preset)?.label ?? note.preset
  return note.targetId === undefined ? label : `${label}: ${nameOf(state, note.targetId)}`
}

function describeInfo(state: GameState, info: TurnInfo): string {
  const names = (ids: PlayerId[]) => (ids.length ? ids.map((id) => nameOf(state, id)).join(', ') : 'nobody')
  switch (info.kind) {
    case 'pack':
      return `Wolf pack: ${names(info.playerIds)}`
    case 'masons':
      return `Other Masons: ${names(info.playerIds)}`
    case 'lover':
      return `You are in love with ${nameOf(state, info.playerId)}`
    case 'wolfTaps':
      return info.taps.length
        ? `Pack taps: ${info.taps.map((t) => `${nameOf(state, t.playerId)} → ${names(t.targetIds)}`).join('; ')}`
        : 'No wolf has tapped yet'
    case 'wolfNotes':
      return info.notes.length ? `Notes: ${info.notes.map((n) => `${nameOf(state, n.playerId)}: ${describeNote(state, n.note)}`).join('; ')}` : 'No notes yet'
    case 'wolfKillCount':
      return `Pick ${info.count} victim${info.count > 1 ? 's' : ''}`
    case 'wolvesCannotHunt':
      return 'You ate the Diseased: no hunting tonight'
    case 'witchVictims':
      return `Wolves' victims: ${names(info.playerIds)}`
    case 'becameRole':
      return `You are now the ${ROLES[info.role].name}`
    case 'inCult':
      return 'You have been added to the cult'
  }
}

function describeResult(state: GameState, result: TurnResult): string {
  switch (result.kind) {
    case 'isWolf':
      return `${nameOf(state, result.targetId)} ${result.isWolf ? 'IS' : 'is NOT'} a werewolf`
    case 'isSpecial':
      return `${nameOf(state, result.targetId)} ${result.isSpecial ? 'HAS' : 'does NOT have'} a special role`
    case 'isSeer':
      return `${nameOf(state, result.targetId)} ${result.isSeer ? 'IS' : 'is NOT'} the Seer`
    case 'none':
      return 'Done'
  }
}

function packIds(turn: TurnView): PlayerId[] {
  const pack = turn.info.find((i) => i.kind === 'pack')
  return pack && pack.kind === 'pack' ? pack.playerIds : []
}

function killCount(turn: TurnView): number {
  const info = turn.info.find((i) => i.kind === 'wolfKillCount')
  return info && info.kind === 'wolfKillCount' ? info.count : 1
}

function targetsFor(state: GameState, turn: TurnView, kind: TurnInput['kind']): Player[] {
  const alive = state.players.filter((p) => p.alive)
  if (kind === 'wolfKill') return alive.filter((p) => !packIds(turn).includes(p.id))
  if (SELF_ALLOWED.includes(kind)) return alive
  return alive.filter((p) => p.id !== turn.playerId)
}

export function NightTurnScreen({ state, turn, now, onAct, onEnd }: NightTurnScreenProps) {
  const kind = turn.allowed[0]
  const [selected, setSelected] = useState<PlayerId[]>([])
  const [letter, setLetter] = useState('')
  const [heal, setHeal] = useState(false)
  const [poison, setPoison] = useState(false)
  const [notePreset, setNotePreset] = useState<WolfNotePreset | null>(null)
  const [noteText, setNoteText] = useState('')

  const needsLetter = kind === 'ghost' || kind === 'deadCover'
  const maxTargets = kind === 'wolfKill' ? killCount(turn) : (TARGET_COUNT[kind] ?? 1)
  const showTargets = !needsLetter && kind !== 'troublemaker' && (kind !== 'witch' || poison)
  const canEnd = turn.acted && turn.canEndAt !== null && now >= turn.canEndAt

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
            <li key={i}>{describeInfo(state, info)}</li>
          ))}
        </ul>
      )}

      {!turn.acted && (
        <>
          <p>{promptFor(kind, maxTargets)}</p>
          {kind === 'witch' && (
            <div className={styles.row}>
              <button type="button" aria-pressed={heal} data-testid="witch-heal" onClick={() => setHeal(!heal)}>
                {heal ? '✓ Heal' : 'Heal'}
              </button>
              <button type="button" aria-pressed={poison} data-testid="witch-poison" onClick={() => setPoison(!poison)}>
                {poison ? '✓ Poison' : 'Poison'}
              </button>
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
              {targetsFor(state, turn, kind).map((player) => (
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
          {kind === 'wolfKill' && (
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
          {describeResult(state, turn.result)}
        </p>
      )}

      <button type="button" className={styles.primary} data-testid="end-turn" disabled={!canEnd} onClick={onEnd}>
        {turn.acted && turn.canEndAt !== null && now < turn.canEndAt ? `Wait ${formatClock(turn.canEndAt - now)}` : 'End turn, pass the phone'}
      </button>
    </section>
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
