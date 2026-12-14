export type GameInfo = {
  id: string
  name: string
  minPlayers: number
  maxPlayers: number
  blurb: string
  path: string
}

export const games: GameInfo[] = [
  {
    id: 'werewolf',
    name: 'Werewolf',
    minPlayers: 5,
    maxPlayers: 20,
    blurb: 'Find the wolves hiding among the villagers before they eat everyone.',
    path: '/werewolf',
  },
]
