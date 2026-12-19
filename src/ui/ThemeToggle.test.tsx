import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeToggle } from './ThemeToggle'
import { setThemeChoice, THEME_STORAGE_KEY, useTheme, type Theme } from './theme'

function GameScreen({ theme }: { theme: Theme }) {
  useTheme(theme)
  return null
}

const applied = () => document.documentElement.dataset.theme

describe('ThemeToggle', () => {
  afterEach(() => {
    cleanup()
    setThemeChoice('auto')
  })

  it('follows the game on auto, then locks light or dark on this phone', async () => {
    render(
      <>
        <GameScreen theme="night" />
        <ThemeToggle />
      </>,
    )
    const toggle = screen.getByTestId('theme-toggle')
    expect(toggle).toHaveAttribute('data-choice', 'auto')
    expect(applied()).toBe('night')

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('data-choice', 'light')
    expect(applied()).toBe('day')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('data-choice', 'dark')
    expect(applied()).toBe('night')

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('data-choice', 'auto')
    expect(applied()).toBe('night')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  })

  it('keeps a locked choice when the game moves from night to day', () => {
    setThemeChoice('dark')
    const { rerender } = render(<GameScreen theme="night" />)
    rerender(<GameScreen theme="day" />)
    expect(applied()).toBe('night')
    cleanup()
    expect(applied()).toBe('night')
  })
})
