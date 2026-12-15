import { NAME_MAX_LENGTH, ROOM_CAPACITY } from './protocol'
import type { MemberId, PublicMember, PublicRoom, RoomError, RoomPhase } from './protocol'

export const HOST_TAKEOVER_MS = 30_000

export type Member = { id: MemberId; key: string; name: string }

export type Room = {
  code: string
  game: string
  hostId: MemberId
  hostAwaySince: number | null
  phase: RoomPhase
  players: Member[]
  watchers: Member[]
  draft: unknown
  match: unknown
}

export type RoomResult = { ok: true; room: Room } | { ok: false; error: RoomError }
export type JoinResult = { ok: true; room: Room; memberId: MemberId } | { ok: false; error: RoomError }

type Newcomer = { id: MemberId; key: string; name?: string }

export function cleanName(name: string | undefined): string | null {
  const trimmed = (name ?? '').trim().replace(/\s+/g, ' ')
  return trimmed.length >= 1 && trimmed.length <= NAME_MAX_LENGTH ? trimmed : null
}

export function allMembers(room: Room): Member[] {
  return [...room.players, ...room.watchers]
}

export function findByKey(room: Room, key: string): Member | undefined {
  return allMembers(room).find((member) => member.key === key)
}

export function createRoom(code: string, game: string, host: Newcomer, draft: unknown): RoomResult {
  if (host.name === undefined) return { ok: false, error: 'needName' }
  const name = cleanName(host.name)
  if (!name) return { ok: false, error: 'badName' }
  return {
    ok: true,
    room: { code, game, hostId: host.id, hostAwaySince: null, phase: 'lobby', players: [{ id: host.id, key: host.key, name }], watchers: [], draft, match: null },
  }
}

export function join(room: Room, newcomer: Newcomer): JoinResult {
  const existing = findByKey(room, newcomer.key)
  if (existing) return { ok: true, room, memberId: existing.id }
  if (newcomer.name === undefined) return { ok: false, error: 'needName' }
  const name = cleanName(newcomer.name)
  if (!name) return { ok: false, error: 'badName' }
  const members = allMembers(room)
  if (members.some((member) => member.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'nameTaken' }
  if (members.length >= ROOM_CAPACITY) return { ok: false, error: 'roomFull' }
  const member = { id: newcomer.id, key: newcomer.key, name }
  const next = room.phase === 'lobby' ? { ...room, players: [...room.players, member] } : { ...room, watchers: [...room.watchers, member] }
  return { ok: true, room: next, memberId: member.id }
}

export function reorder(room: Room, actorId: MemberId, order: MemberId[]): RoomResult {
  if (actorId !== room.hostId) return { ok: false, error: 'notHost' }
  if (room.phase !== 'lobby') return { ok: false, error: 'notInLobby' }
  const byId = new Map(room.players.map((player) => [player.id, player]))
  const isPermutation = order.length === byId.size && new Set(order).size === order.length && order.every((id) => byId.has(id))
  if (!isPermutation) return { ok: false, error: 'badOrder' }
  return { ok: true, room: { ...room, players: order.map((id) => byId.get(id)!) } }
}

export function remove(room: Room, actorId: MemberId, targetId: MemberId): RoomResult {
  if (actorId !== room.hostId) return { ok: false, error: 'notHost' }
  if (targetId === room.hostId || !allMembers(room).some((member) => member.id === targetId)) return { ok: false, error: 'notFound' }
  if (room.phase !== 'lobby' && room.players.some((member) => member.id === targetId)) return { ok: false, error: 'notInLobby' }
  return {
    ok: true,
    room: {
      ...room,
      players: room.players.filter((member) => member.id !== targetId),
      watchers: room.watchers.filter((member) => member.id !== targetId),
    },
  }
}

export function setDraft(room: Room, actorId: MemberId, draft: unknown): RoomResult {
  if (actorId !== room.hostId) return { ok: false, error: 'notHost' }
  if (room.phase !== 'lobby') return { ok: false, error: 'notInLobby' }
  return { ok: true, room: { ...room, draft } }
}

export function offlinePlayers(room: Room, online: ReadonlySet<MemberId>): Member[] {
  return room.players.filter((player) => !online.has(player.id))
}

export function beginGame(room: Room, actorId: MemberId, online: ReadonlySet<MemberId>, match: unknown): RoomResult {
  if (actorId !== room.hostId) return { ok: false, error: 'notHost' }
  if (room.phase !== 'lobby') return { ok: false, error: 'notInLobby' }
  if (offlinePlayers(room, online).length > 0) return { ok: false, error: 'playersOffline' }
  return { ok: true, room: { ...room, phase: 'playing', match } }
}

export function endGame(room: Room, actorId: MemberId): RoomResult {
  if (actorId !== room.hostId) return { ok: false, error: 'notHost' }
  if (room.phase !== 'playing') return { ok: false, error: 'notPlaying' }
  return { ok: true, room: { ...room, phase: 'lobby', match: null, players: [...room.players, ...room.watchers], watchers: [] } }
}

export function hostLeft(room: Room, now: number): Room {
  return room.hostAwaySince === null ? { ...room, hostAwaySince: now } : room
}

export function hostReturned(room: Room): Room {
  return room.hostAwaySince === null ? room : { ...room, hostAwaySince: null }
}

export function takeoverAt(room: Room, online: ReadonlySet<MemberId>): number | null {
  if (online.has(room.hostId) || room.hostAwaySince === null) return null
  return room.hostAwaySince + HOST_TAKEOVER_MS
}

export function takeHost(room: Room, actorId: MemberId, online: ReadonlySet<MemberId>, now: number): RoomResult {
  const at = takeoverAt(room, online)
  const seated = room.players.some((player) => player.id === actorId)
  if (at === null || now < at || !seated || !online.has(actorId)) return { ok: false, error: 'cannotTakeHost' }
  return { ok: true, room: { ...room, hostId: actorId, hostAwaySince: null } }
}

export function toPublic(room: Room, online: ReadonlySet<MemberId>, now: number): PublicRoom {
  const publicMember = ({ id, name }: Member): PublicMember => ({ id, name, online: online.has(id) })
  return {
    code: room.code,
    game: room.game,
    hostId: room.hostId,
    hostAway: !online.has(room.hostId),
    canTakeHost: (takeoverAt(room, online) ?? Infinity) <= now,
    phase: room.phase,
    players: room.players.map(publicMember),
    watchers: room.watchers.map(publicMember),
    draft: room.draft,
  }
}
