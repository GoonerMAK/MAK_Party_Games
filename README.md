# MAK_Party_Games

Party, card and board games for friends. One link, every game.

## Games

| Game | Status |
|---|---|
| Werewolf (33 roles) | Pass one phone |

## How it plays

- **Own phone:** join a room by link or code.
- **Pass one phone:** one device goes around, no internet needed.
- No account creation needed.

## Stack

- React + Vite + TypeScript: app
- Cloudflare PartyServer (Durable Objects): realtime rooms

## License

[MIT](LICENSE)

## Decisions

| Decision | Choice | Source |
|---|---|---|
| Role balance weights | Ultimate Werewolf card values; Hoodlum set to -1 (no official value) | [RulesPal rulebook](https://rulespal.com/ultimate-werewolf-ultimate-edition/rulebook), [role list](https://ultimatewerewolfgames.tumblr.com/roles) |
| Night order and dawn | Rulebook role effects; dawn order follows moderator convention | [RulesPal Extreme](https://rulespal.com/ultimate-werewolf-extreme/rulebook) |
| Tests | Contract first, tests by a separate agent, then code; Vitest engine games + Playwright phone flows | [TDD with coding agents](https://flaviocopes.com/tdd-with-coding-agents/), [Playwright clock](https://playwright.dev/docs/clock) |
