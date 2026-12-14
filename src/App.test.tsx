import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from './App'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

describe('App routes', () => {
  afterEach(cleanup)

  it('shows the home page at /', () => {
    renderAt('/')
    expect(screen.getByTestId('home-page')).toBeInTheDocument()
  })

  it('opens the werewolf page when the werewolf card is clicked', async () => {
    renderAt('/')
    await userEvent.click(screen.getByTestId('game-card-werewolf'))
    expect(screen.getByTestId('werewolf-page')).toBeInTheDocument()
    expect(screen.queryByTestId('home-page')).not.toBeInTheDocument()
  })

  it('renders the werewolf page at /werewolf', () => {
    renderAt('/werewolf')
    expect(screen.getByTestId('werewolf-page')).toBeInTheDocument()
  })

  it('redirects unknown paths to home', () => {
    renderAt('/nope')
    expect(screen.getByTestId('home-page')).toBeInTheDocument()
  })
})

describe('room routes', () => {
  afterEach(cleanup)

  it('offers playing on everyone’s phone on the werewolf page', () => {
    renderAt('/werewolf')
    expect(screen.getByTestId('play-own-phones')).toBeInTheDocument()
    expect(screen.getByTestId('setup-screen')).toBeInTheDocument()
  })

  it('sends an unknown game’s room link home', () => {
    renderAt('/chess/room/WOLF')
    expect(screen.getByTestId('home-page')).toBeInTheDocument()
  })

  it('sends a malformed room code back to the game', () => {
    renderAt('/werewolf/room/WO1F')
    expect(screen.getByTestId('werewolf-page')).toBeInTheDocument()
  })
})
