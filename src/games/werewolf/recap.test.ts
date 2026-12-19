import { describe, expect, it } from 'vitest'
import { buildCoverTaps, buildRecap } from './recap'
import type { LogEntry, Player, RoleId } from './engine/types'

const ROLES: RoleId[] = ['werewolf', 'werewolf', 'seer', 'bodyguard', 'witch', 'apprenticeSeer', 'cursed']
const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus']
const players: Player[] = NAMES.map((name, id) => ({ id, name, role: ROLES[id], originalRole: ROLES[id], alive: true, revealed: false }))

describe('buildRecap', () => {
  it('tells each round in order, night deaths at the start of the next day, without cover taps, with targets and answers', () => {
    const log: LogEntry[] = [
      { kind: 'nightAction', night: 1, playerId: 0, input: { kind: 'wolfKill', targetIds: [2] } },
      { kind: 'nightAction', night: 1, playerId: 1, input: { kind: 'wolfKill', targetIds: [2] } },
      { kind: 'nightAction', night: 1, playerId: 2, input: { kind: 'seer', targetId: 1 } },
      { kind: 'nightAction', night: 1, playerId: 3, input: { kind: 'bodyguard', targetId: 4 } },
      { kind: 'nightAction', night: 1, playerId: 5, input: { kind: 'cover', targetId: 4 } },
      { kind: 'nightAction', night: 1, playerId: 4, input: { kind: 'witch', heal: false, poisonTargetId: null } },
      { kind: 'death', night: 1, day: null, death: { playerId: 2, cause: 'wolves', role: null } },
      { kind: 'roleChange', playerId: 5, from: 'apprenticeSeer', to: 'seer' },
      { kind: 'tieBreak', day: 1, playerIds: [3, 4], picked: 3 },
      { kind: 'death', night: null, day: 1, death: { playerId: 3, cause: 'vote', role: null } },
      { kind: 'nightAction', night: 2, playerId: 0, input: { kind: 'wolfKill', targetIds: [6] } },
      { kind: 'nightAction', night: 2, playerId: 1, input: { kind: 'wolfKill', targetIds: [4] } },
      { kind: 'nightAction', night: 2, playerId: 5, input: { kind: 'seer', targetId: 0 } },
      { kind: 'converted', night: 2, playerId: 6 },
    ]
    expect(buildRecap(players, log)).toEqual([
      {
        title: 'Night 1',
        lines: ['Ann (Werewolf) and Ben (Werewolf) picked Cal.', 'Cal (Seer) checked Ben: a werewolf.', 'Dee (Bodyguard) guarded Eve.'],
      },
      {
        title: 'Day 1',
        lines: [
          'Cal (Seer) was killed by the wolves.',
          'Fay (Apprentice Seer) became the Seer.',
          'Tie between Dee and Eve. The game picked Dee.',
          'Dee (Bodyguard) was voted out.',
        ],
      },
      {
        title: 'Night 2',
        lines: ['Ann (Werewolf) picked Gus.', 'Ben (Werewolf) picked Eve.', 'Fay (Seer) checked Ann: a werewolf.', 'Gus (Cursed) was attacked and became a Werewolf.'],
      },
      { title: 'Day 2', lines: ['Nobody died last night.'] },
    ])
  })

  it('lists cover taps per night', () => {
    const log: LogEntry[] = [
      { kind: 'nightAction', night: 1, playerId: 5, input: { kind: 'cover', targetId: 4 } },
      { kind: 'nightAction', night: 2, playerId: 2, input: { kind: 'deadCover', letter: 'Q' } },
    ]
    expect(buildCoverTaps(players, log)).toEqual([
      { title: 'Night 1', lines: ['Fay tapped Eve'] },
      { title: 'Night 2', lines: ['Cal (dead) tapped the letter Q'] },
    ])
  })
})
