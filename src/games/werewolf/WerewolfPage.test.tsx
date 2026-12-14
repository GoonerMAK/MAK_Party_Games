import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WerewolfPage } from './WerewolfPage'

const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay']

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/werewolf']}>
      <WerewolfPage />
    </MemoryRouter>,
  )
}

function nameInputs() {
  return screen.queryAllByTestId(/^player-name-input-\d+$/)
}

async function setPlayers(names: string[]) {
  const user = userEvent.setup()
  while (nameInputs().length < names.length) await user.click(screen.getByTestId('add-player'))
  while (nameInputs().length > names.length) {
    await user.click(screen.getByTestId(`remove-player-${nameInputs().length - 1}`))
  }
  for (const [seat, name] of names.entries()) {
    const input = screen.getByTestId(`player-name-input-${seat}`)
    await user.clear(input)
    await user.type(input, name)
  }
}

describe('WerewolfPage setup', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it('shows the setup screen inside the page', () => {
    renderPage()
    expect(screen.getByTestId('werewolf-page')).toContainElement(screen.getByTestId('setup-screen'))
  })

  it('quick pick replaces the deck', async () => {
    renderPage()
    const user = userEvent.setup()
    await user.click(screen.getByTestId('role-add-hunter'))
    await user.click(screen.getByTestId('quick-pick-classic'))
    expect(screen.getByTestId('role-count-werewolf')).toHaveTextContent(/^\s*1\s*$/)
    expect(screen.getByTestId('role-count-seer')).toHaveTextContent(/^\s*1\s*$/)
    expect(screen.getByTestId('role-count-villager')).toHaveTextContent(/^\s*4\s*$/)
    expect(screen.getByTestId('role-count-hunter')).toHaveTextContent(/^\s*0\s*$/)
  })

  it('shows the signed balance score', async () => {
    renderPage()
    const user = userEvent.setup()
    await user.click(screen.getByTestId('quick-pick-classic'))
    expect(screen.getByTestId('balance-score')).toHaveTextContent(/^\s*\+5\s*$/)
    await user.click(screen.getByTestId('quick-pick-twoWolves'))
    expect(screen.getByTestId('balance-score')).toHaveTextContent(/^\s*0\s*$/)
    await user.click(screen.getByTestId('role-add-werewolf'))
    expect(screen.getByTestId('balance-score')).toHaveTextContent(/^\s*-6\s*$/)
  })

  it('role add and remove change the count', async () => {
    renderPage()
    const user = userEvent.setup()
    await user.click(screen.getByTestId('quick-pick-classic'))
    await user.click(screen.getByTestId('role-add-villager'))
    expect(screen.getByTestId('role-count-villager')).toHaveTextContent(/^\s*5\s*$/)
    await user.click(screen.getByTestId('role-remove-villager'))
    await user.click(screen.getByTestId('role-remove-villager'))
    expect(screen.getByTestId('role-count-villager')).toHaveTextContent(/^\s*3\s*$/)
  })

  it('enables start only when the setup is valid', async () => {
    renderPage()
    const user = userEvent.setup()
    await setPlayers(NAMES)
    await user.click(screen.getByTestId('quick-pick-classic'))
    expect(screen.queryByTestId('setup-errors')).not.toBeInTheDocument()
    expect(screen.getByTestId('start-game')).toBeEnabled()

    await user.click(screen.getByTestId('role-add-villager'))
    expect(screen.getByTestId('setup-errors')).toBeInTheDocument()
    expect(screen.getByTestId('start-game')).toBeDisabled()

    await user.click(screen.getByTestId('role-remove-villager'))
    expect(screen.getByTestId('start-game')).toBeEnabled()

    await user.clear(screen.getByTestId('player-name-input-2'))
    await user.type(screen.getByTestId('player-name-input-2'), 'ann')
    expect(screen.getByTestId('setup-errors')).toBeInTheDocument()
    expect(screen.getByTestId('start-game')).toBeDisabled()
  })

  it('disables start with no wolves', async () => {
    renderPage()
    const user = userEvent.setup()
    await setPlayers(NAMES)
    await user.click(screen.getByTestId('quick-pick-classic'))
    await user.click(screen.getByTestId('role-remove-werewolf'))
    await user.click(screen.getByTestId('role-add-villager'))
    expect(screen.getByTestId('setup-errors')).toBeInTheDocument()
    expect(screen.getByTestId('start-game')).toBeDisabled()
  })

  it('has the default settings and lets them change', async () => {
    renderPage()
    const user = userEvent.setup()
    const wolvesNight1 = screen.getByTestId('setting-wolves-night1')
    const reveal = screen.getByTestId('setting-reveal-role')
    const readAloud = screen.getByTestId('setting-read-aloud')
    const minTurn = screen.getByTestId('setting-min-turn')
    const dayTimer = screen.getByTestId('setting-day-timer')
    expect(wolvesNight1).toBeChecked()
    expect(reveal).not.toBeChecked()
    expect(readAloud).not.toBeChecked()
    expect(minTurn).toHaveValue(5)
    expect(dayTimer).toHaveValue(180)

    await user.click(wolvesNight1)
    await user.click(reveal)
    await user.click(readAloud)
    fireEvent.change(minTurn, { target: { value: '12' } })
    fireEvent.change(dayTimer, { target: { value: '300' } })
    expect(wolvesNight1).not.toBeChecked()
    expect(reveal).toBeChecked()
    expect(readAloud).toBeChecked()
    expect(minTurn).toHaveValue(12)
    expect(dayTimer).toHaveValue(300)
  })

  it('switches deal mode', async () => {
    renderPage()
    const user = userEvent.setup()
    await user.click(screen.getByTestId('deal-mode-cards'))
    expect(screen.getByTestId('deal-mode-cards')).toBeChecked()
    expect(screen.getByTestId('deal-mode-app')).not.toBeChecked()
    await user.click(screen.getByTestId('deal-mode-app'))
    expect(screen.getByTestId('deal-mode-app')).toBeChecked()
    expect(screen.getByTestId('deal-mode-cards')).not.toBeChecked()
  })

  it('start game shows the pass gate for the first player', async () => {
    renderPage()
    const user = userEvent.setup()
    await setPlayers(NAMES)
    await user.click(screen.getByTestId('quick-pick-classic'))
    await user.click(screen.getByTestId('start-game'))
    expect(screen.queryByTestId('setup-screen')).not.toBeInTheDocument()
    expect(screen.getByTestId('pass-gate-name')).toHaveTextContent('Ann')
  })
})
