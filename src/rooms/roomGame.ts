import type { MemberId } from './protocol'

export type Seat = { id: MemberId; name: string }

export type ActResult<State> = { ok: true; state: State } | { ok: false }

export type RoomGame<Draft, State> = {
  initialDraft: () => Draft
  parseDraft: (value: unknown) => Draft | null
  canStart: (draft: Draft, seats: Seat[]) => boolean
  start: (draft: Draft, seats: Seat[], seed: number) => State
  act: (state: State, memberId: MemberId, action: unknown, now: number, hostId: MemberId) => ActResult<State>
  view: (state: State, memberId: MemberId, now: number) => unknown
  tick: (state: State, now: number) => State
  wake: (state: State, now: number) => number | null
}
