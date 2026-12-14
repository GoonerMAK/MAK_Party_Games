import type { ComponentType } from 'react'
import { WerewolfRoomPlay } from '../games/werewolf/online/WerewolfRoomPlay'
import { WerewolfRoomSetup } from '../games/werewolf/online/WerewolfRoomSetup'
import type { MemberId, PublicRoom } from './protocol'

export type RoomControls = {
  setup: (draft: unknown) => void
  start: () => void
  act: (action: unknown) => void
  end: () => void
}

export type RoomScreenProps = { room: PublicRoom; you: MemberId; match: unknown; controls: RoomControls }

export const ROOM_SCREENS: Record<string, { Setup: ComponentType<RoomScreenProps>; Play: ComponentType<RoomScreenProps> }> = {
  werewolf: { Setup: WerewolfRoomSetup, Play: WerewolfRoomPlay },
}
