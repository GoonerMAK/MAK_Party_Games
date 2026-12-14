import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameInfo } from '../../games/registry'
import { Home } from './Home'

const fakeGames: GameInfo[] = [
  { id: 'alpha', name: 'Alpha', minPlayers: 5, maxPlayers: 20, blurb: 'Alpha blurb', path: '/alpha' },
  { id: 'beta', name: 'Beta', minPlayers: 2, maxPlayers: 8, blurb: 'Beta blurb', path: '/beta' },
]

function renderHome(games: GameInfo[]) {
  return render(
    <MemoryRouter>
      <Home games={games} />
    </MemoryRouter>,
  )
}

describe('Home', () => {
  afterEach(cleanup)

  it('renders the home root', () => {
    renderHome(fakeGames)
    expect(screen.getByTestId('home-page')).toBeInTheDocument()
  })

  it('renders one card per game in list order', () => {
    renderHome(fakeGames)
    const cards = screen.getAllByTestId(/^game-card-(alpha|beta)$/)
    expect(cards.map((card) => card.getAttribute('data-testid'))).toEqual(['game-card-alpha', 'game-card-beta'])
  })

  it('shows name, player count with en dash and blurb', () => {
    renderHome(fakeGames)
    const card = within(screen.getByTestId('game-card-alpha'))
    expect(card.getByTestId('game-card-name')).toHaveTextContent('Alpha')
    expect(card.getByTestId('game-card-players')).toHaveTextContent('5–20 players')
    expect(card.getByTestId('game-card-blurb')).toHaveTextContent('Alpha blurb')
  })

  it('links each card to its game path', () => {
    renderHome(fakeGames)
    expect(screen.getByTestId('game-card-alpha')).toHaveAttribute('href', '/alpha')
    expect(screen.getByTestId('game-card-beta')).toHaveAttribute('href', '/beta')
  })

  it('adds a card when a game is added to the list', () => {
    const { rerender } = renderHome(fakeGames.slice(0, 1))
    expect(screen.getAllByTestId('game-card-name')).toHaveLength(1)
    rerender(
      <MemoryRouter>
        <Home games={fakeGames} />
      </MemoryRouter>,
    )
    expect(screen.getAllByTestId('game-card-name')).toHaveLength(2)
    expect(screen.getByTestId('game-card-beta')).toBeInTheDocument()
  })

  it('renders no cards for an empty list', () => {
    renderHome([])
    expect(screen.getByTestId('home-page')).toBeInTheDocument()
    expect(screen.queryAllByTestId('game-card-name')).toHaveLength(0)
  })
})
