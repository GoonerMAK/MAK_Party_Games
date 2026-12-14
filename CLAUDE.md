# MAK_Party_Games

| Area | Path |
|---|---|
| Plugins (mak-kit working rules) | `.claude/settings.json` |
| Game list (one entry per game card) | `src/games/registry.ts` |
| Routes | `src/App.tsx` |
| Home page | `src/pages/Home/` |
| Werewolf screens | `src/games/werewolf/` |
| Werewolf rules engine (pure TS) | `src/games/werewolf/engine/` |
| Test contracts (input for test agent) | `docs/contracts/` |
| E2E tests (Playwright, Pixel 7) | `e2e/` |

Commands: `pnpm dev`, `pnpm test`, `pnpm test:e2e`, `pnpm lint`, `pnpm build`.

Rules:
- Always ask me before making any assumption.
- Reply terse: drop filler, pleasantries and hedging; short fragments are fine; keep every technical detail exact.
