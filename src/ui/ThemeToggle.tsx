import { Moon, SunMoon, Sun } from 'lucide-react'
import { setThemeChoice, THEME_CHOICES, useAppliedThemeChoice, useThemeChoice, type ThemeChoice } from './theme'

const LABELS: Record<ThemeChoice, string> = {
  auto: 'Theme: auto (dark at night, light by day)',
  light: 'Theme: light',
  dark: 'Theme: dark',
}

const ICONS = { auto: SunMoon, light: Sun, dark: Moon }

export function ThemeToggle() {
  useAppliedThemeChoice()
  const choice = useThemeChoice()
  const Icon = ICONS[choice]
  const next = THEME_CHOICES[(THEME_CHOICES.indexOf(choice) + 1) % THEME_CHOICES.length]
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon absolute top-3 right-3 z-40"
      aria-label={`${LABELS[choice]}. Tap for ${next}.`}
      title={LABELS[choice]}
      data-testid="theme-toggle"
      data-choice={choice}
      onClick={() => setThemeChoice(next)}
    >
      <Icon className="size-6" aria-hidden />
    </button>
  )
}
