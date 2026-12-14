import type { RoleId, RoleInfo } from './types'

function role(id: RoleId, name: string, team: RoleInfo['team'], weight: number, description: string, maxCount = 1): RoleInfo {
  return { id, name, team, weight, maxCount, description }
}

export const ROLES: Record<RoleId, RoleInfo> = {
  villager: role('villager', 'Villager', 'village', 1, 'No power.', 20),
  seer: role('seer', 'Seer', 'village', 7, 'Each night, checks if a player is a werewolf.'),
  apprenticeSeer: role('apprenticeSeer', 'Apprentice Seer', 'village', 4, 'Becomes the Seer if the Seer dies.'),
  auraSeer: role('auraSeer', 'Aura Seer', 'village', 3, 'Each night, checks if a player has a special role (anything but plain Villager or Werewolf).'),
  pi: role('pi', 'P.I.', 'village', 3, 'Once: learns if a player or either neighbour is a werewolf.'),
  bodyguard: role('bodyguard', 'Bodyguard', 'village', 3, 'Each night, protects one player (self allowed), not the same one twice in a row.'),
  priest: role('priest', 'Priest', 'village', 3, 'Once: blesses a player; the next night attack on them fails.'),
  witch: role('witch', 'Witch', 'village', 4, "One heal for the wolves' victim, one poison, each once per game."),
  hunter: role('hunter', 'Hunter', 'village', 3, 'When eliminated, takes someone down too.'),
  mason: role('mason', 'Mason', 'village', 2, 'Masons learn each other on Night 1.', 3),
  troublemaker: role('troublemaker', 'Troublemaker', 'village', 2, 'Once: the next day has two eliminations.'),
  oldHag: role('oldHag', 'Old Hag', 'village', 1, 'Each night, sends a player away for the next day: no talking or voting.'),
  spellcaster: role('spellcaster', 'Spellcaster', 'village', 1, 'Each night, silences a player for the next day; never the same player twice.'),
  toughGuy: role('toughGuy', 'Tough Guy', 'village', 3, 'Survives a wolf attack but dies at the end of the next night.'),
  diseased: role('diseased', 'Diseased', 'village', 3, "If the wolves kill them, the wolves can't hunt the next night."),
  prince: role('prince', 'Prince', 'village', 3, "Survives the first time they're voted out (role revealed)."),
  mayor: role('mayor', 'Mayor', 'village', 2, 'Vote counts twice.'),
  villageIdiot: role('villageIdiot', 'Village Idiot', 'village', 2, 'Always votes to eliminate.'),
  pacifist: role('pacifist', 'Pacifist', 'village', -2, 'Always votes to spare.'),
  ghost: role('ghost', 'Ghost', 'village', 2, 'Dies Night 1; each day can give the village one letter as a clue.'),
  oldMan: role('oldMan', 'Old Man', 'village', 0, 'Dies at the end of night (number of wolves + 1).'),
  lycan: role('lycan', 'Lycan', 'village', -1, 'Seer sees them as a werewolf.'),
  cursed: role('cursed', 'Cursed', 'village', -3, 'If the wolves attack them, they become a werewolf instead of dying.'),
  cupid: role('cupid', 'Cupid', 'village', -3, "Night 1: makes two players lovers. If one dies, so does the other. Lovers on opposite teams win if they're the last two alive."),
  werewolf: role('werewolf', 'Werewolf', 'wolves', -6, 'From Night 2, the pack picks a victim each night.', 6),
  wolfCub: role('wolfCub', 'Wolf Cub', 'wolves', -8, 'If killed, the wolves take two victims the next night.'),
  loneWolf: role('loneWolf', 'Lone Wolf', 'wolves', -5, 'Hunts with the pack but wins only as the last wolf standing.'),
  minion: role('minion', 'Minion', 'wolves', -6, "Learns the wolves on Night 1 (they don't know them). Seer sees them as not a wolf."),
  sorceress: role('sorceress', 'Sorceress', 'wolves', -3, 'Each night, checks if a player is the Seer.'),
  tanner: role('tanner', 'Tanner', 'alone', 1, 'Wins if the village votes them out.'),
  doppelganger: role('doppelganger', 'Doppelgänger', 'alone', -2, 'Night 1: picks a player; takes their role and team when they die.'),
  hoodlum: role('hoodlum', 'Hoodlum', 'alone', -1, 'Night 1: picks two players; wins if both die and the Hoodlum is alive at the end.'),
  cultLeader: role('cultLeader', 'Cult Leader', 'alone', 1, 'Each night, secretly adds a player to the cult; wins if every living player is in it.'),
}

export const ROLE_IDS = Object.keys(ROLES) as RoleId[]

export type QuickPick = { id: string; name: string; deck: RoleId[] }

export const QUICK_PICKS: QuickPick[] = [
  { id: 'classic', name: 'Classic', deck: ['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager'] },
  { id: 'twoWolves', name: 'Two wolves', deck: ['werewolf', 'werewolf', 'seer', 'bodyguard', 'villager', 'villager'] },
  { id: 'minion', name: 'Minion', deck: ['werewolf', 'minion', 'seer', 'bodyguard', 'villager', 'villager'] },
  { id: 'chaos', name: 'Chaos', deck: ['werewolf', 'tanner', 'seer', 'hunter', 'cursed', 'villager'] },
]
