import { ROLES } from './engine/roles'
import type { DeckError } from './engine/types'

export function describeError(error: DeckError): string {
  switch (error.kind) {
    case 'playerCount':
      return `Need ${error.min}–${error.max} players (have ${error.actual}).`
    case 'deckSize':
      return `Deck has ${error.deck} roles for ${error.players} players.`
    case 'tooMany':
      return `At most ${error.max} ${ROLES[error.role].name} (have ${error.actual}).`
    case 'noWolves':
      return 'Add at least one Werewolf, Wolf Cub or Lone Wolf.'
    case 'tooManyWolves':
      return `Wolves must be fewer than everyone else (${error.wolves} wolves, ${error.others} others).`
    case 'badSetting':
      return `${error.setting === 'minTurnSeconds' ? 'Minimum turn' : 'Day timer'} must be a whole number from ${error.min} to ${error.max} seconds.`
    case 'duplicateName':
      return `Name "${error.name}" is used twice.`
    case 'emptyName':
      return `Player ${error.seat + 1} needs a name.`
  }
}
