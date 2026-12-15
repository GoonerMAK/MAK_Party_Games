import { isPackRole, loversOf } from '../engine/engine'
import type { GameState, PlayerId, RoleId } from '../engine/types'
import type { NightRound } from './nightRound'

export const CHAT_MAX_LENGTH = 140
export const CHAT_PER_NIGHT = 30
export const CHAT_ROOMS = ['wolves', 'lovers'] as const
export const QUICK = {
  wolves: ['kill', 'notThem', 'iAmSuspected', 'seerMightBe', 'followMyPick'],
  lovers: ['shareRole', 'trustMe', 'voteWithMe', 'protectMe'],
} as const
export const QUICK_WITH_TARGET: Quick[] = ['kill', 'notThem', 'seerMightBe']

export type ChatRoom = (typeof CHAT_ROOMS)[number]
export type Quick = (typeof QUICK)[ChatRoom][number]
export type ChatBody = { kind: 'text'; text: string } | { kind: 'quick'; quick: Quick; targetId?: PlayerId } | { kind: 'role'; role: RoleId }
export type ChatMessage = { room: ChatRoom; night: number; from: PlayerId; body: ChatBody }
export type ChatSend = { room: ChatRoom; body: { kind: 'text'; text: string } | { kind: 'quick'; quick: Quick; targetId?: PlayerId } }

function lovers(game: GameState, round: NightRound | null): PlayerId[] {
  const pair = loversOf(game)
  if (pair) return pair
  const cupid = round?.inputs.find((input) => input?.kind === 'cupid')
  return cupid?.kind === 'cupid' ? [...cupid.targetIds] : []
}

export function chatRooms(game: GameState, round: NightRound | null, seat: PlayerId): ChatRoom[] {
  const player = game.players[seat]
  if (game.phase.kind !== 'night' || !player?.alive) return []
  const rooms: ChatRoom[] = []
  if (isPackRole(player.role)) rooms.push('wolves')
  if (lovers(game, round).includes(seat)) rooms.push('lovers')
  return rooms
}

export function parseChat(value: unknown): ChatSend | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  const room = CHAT_ROOMS.find((candidate) => candidate === raw.room)
  const body = raw.body as Record<string, unknown> | null
  if (!room || typeof body !== 'object' || body === null) return null
  if (body.kind === 'text') {
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    return text.length >= 1 && text.length <= CHAT_MAX_LENGTH ? { room, body: { kind: 'text', text } } : null
  }
  const quick = (QUICK[room] as readonly string[]).find((candidate) => candidate === body.quick) as Quick | undefined
  if (body.kind !== 'quick' || !quick) return null
  if (body.targetId === undefined) return { room, body: { kind: 'quick', quick } }
  const targetId = body.targetId
  if (!QUICK_WITH_TARGET.includes(quick) || typeof targetId !== 'number' || !Number.isInteger(targetId)) return null
  return { room, body: { kind: 'quick', quick, targetId } }
}

export function sendChat(game: GameState, round: NightRound | null, chat: ChatMessage[], seat: PlayerId, send: ChatSend): ChatMessage[] | null {
  const phase = game.phase
  if (phase.kind !== 'night' || !chatRooms(game, round, seat).includes(send.room)) return null
  if (chat.filter((message) => message.night === phase.night && message.from === seat).length >= CHAT_PER_NIGHT) return null
  const body = send.body
  if (body.kind === 'quick' && body.targetId !== undefined && game.players[body.targetId]?.alive !== true) return null
  const stored: ChatBody = body.kind === 'quick' && body.quick === 'shareRole' ? { kind: 'role', role: game.players[seat].role } : body
  return [...chat, { room: send.room, night: phase.night, from: seat, body: stored }]
}

export function chatsFor(game: GameState, round: NightRound | null, chat: ChatMessage[], seat: PlayerId): { room: ChatRoom; messages: ChatMessage[] }[] {
  return chatRooms(game, round, seat).map((room) => ({ room, messages: chat.filter((message) => message.room === room) }))
}
