import { werewolfRoom } from '../games/werewolf/online/werewolfRoom'
import type { RoomGame } from './roomGame'

function anyGame<Draft, State>(game: RoomGame<Draft, State>): RoomGame<unknown, unknown> {
  return game as unknown as RoomGame<unknown, unknown>
}

export const ROOM_GAMES: Record<string, RoomGame<unknown, unknown>> = {
  werewolf: anyGame(werewolfRoom),
}
