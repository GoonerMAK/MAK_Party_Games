import { ROLES } from './engine/roles'
import type { Player, PlayerId, TurnInfo, TurnResult, WolfNote, WolfNotePreset } from './engine/types'
import type { ChatBody, Quick } from './online/nightChat'

export type Roster = Pick<Player, 'id' | 'name' | 'alive'>[]

export const NOTE_PRESETS: { id: WolfNotePreset; label: string }[] = [
  { id: 'kill', label: 'Kill' },
  { id: 'notThem', label: 'Not them' },
  { id: 'iAmSuspected', label: "I'm suspected" },
  { id: 'seerMightBe', label: 'Seer might be' },
  { id: 'followMyPick', label: 'Follow my pick' },
]

export function nameOf(players: Roster, id: PlayerId): string {
  return players.find((player) => player.id === id)?.name ?? '?'
}

export function describeNote(players: Roster, note: WolfNote): string {
  if (note.kind === 'text') return note.text
  const label = NOTE_PRESETS.find((p) => p.id === note.preset)?.label ?? note.preset
  return note.targetId === undefined ? label : `${label}: ${nameOf(players, note.targetId)}`
}

export function describeInfo(players: Roster, info: TurnInfo): string {
  const names = (ids: PlayerId[]) => (ids.length ? ids.map((id) => nameOf(players, id)).join(', ') : 'nobody')
  switch (info.kind) {
    case 'pack':
      return `Wolf pack: ${names(info.playerIds)}`
    case 'masons':
      return `Other Masons: ${names(info.playerIds)}`
    case 'lover':
      return `You are in love with ${nameOf(players, info.playerId)}`
    case 'wolfTaps':
      return info.taps.length
        ? `Pack taps: ${info.taps.map((t) => `${nameOf(players, t.playerId)} → ${names(t.targetIds)}`).join('; ')}`
        : 'No wolf has tapped yet'
    case 'wolfNotes':
      return info.notes.length ? `Notes: ${info.notes.map((n) => `${nameOf(players, n.playerId)}: ${describeNote(players, n.note)}`).join('; ')}` : 'No notes yet'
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

export function describeResult(players: Roster, result: TurnResult): string {
  switch (result.kind) {
    case 'isWolf':
      return `${nameOf(players, result.targetId)} ${result.isWolf ? 'IS' : 'is NOT'} a werewolf`
    case 'isSpecial':
      return `${nameOf(players, result.targetId)} ${result.isSpecial ? 'HAS' : 'does NOT have'} a special role`
    case 'isSeer':
      return `${nameOf(players, result.targetId)} ${result.isSeer ? 'IS' : 'is NOT'} the Seer`
    case 'none':
      return 'Done'
  }
}

export const QUICK_LABELS: Record<Quick, string> = {
  kill: 'Kill',
  notThem: 'Not them',
  iAmSuspected: "I'm suspected",
  seerMightBe: 'Seer might be',
  followMyPick: 'Follow my pick',
  shareRole: 'Share my role',
  trustMe: 'Trust me',
  voteWithMe: 'Vote with me',
  protectMe: 'Protect me',
}

export function describeChat(players: Roster, body: ChatBody): string {
  if (body.kind === 'text') return body.text
  if (body.kind === 'role') return `I'm the ${ROLES[body.role].name}.`
  const label = QUICK_LABELS[body.quick]
  return body.targetId === undefined ? label : `${label}: ${nameOf(players, body.targetId)}`
}

export function loversOrUndefined(selected: PlayerId[]): [PlayerId, PlayerId] | undefined {
  return selected.length === 2 ? [selected[0], selected[1]] : undefined
}
