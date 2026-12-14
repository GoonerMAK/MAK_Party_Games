# Home page contract (issue #1)

## Behaviour
- `/` shows the home page: one card per game in `games` (`src/games/registry.ts`), in list order.
- Each card shows name, player count as `{minPlayers}–{maxPlayers} players` (en dash), and the blurb.
- Tapping a card navigates to the game's `path`.
- Werewolf is the first entry: id `werewolf`, name `Werewolf`, 5–20 players, path `/werewolf`.
- `/werewolf` renders the Werewolf page.
- Unknown paths redirect to `/`.
- Adding a game = adding one entry to `games`; Home needs no change.
- Phone first: cards stack in one column at 412px wide, no horizontal scroll.

## API
- `src/games/registry.ts`: `GameInfo`, `games`.
- `src/pages/Home/Home.tsx`: `Home({ games })`, pure from props.
- `src/App.tsx`: `App()`, routes; must be rendered inside a router (`MemoryRouter` in tests, `BrowserRouter` in `main.tsx`).

## data-testid
| testid | Element |
|---|---|
| `home-page` | Home root |
| `game-card-{id}` | Card link for game `{id}` |
| `game-card-name` | Name inside a card |
| `game-card-players` | Player count inside a card |
| `game-card-blurb` | Blurb inside a card |
| `werewolf-page` | Werewolf page root |

## Test layout
- Unit/component: `src/**/*.test.tsx`, Vitest + Testing Library (`jsdom`), run `pnpm test`.
- E2E: `e2e/*.spec.ts`, Playwright Pixel 7 profile, run `pnpm test:e2e`.
