# Werewolf pass-and-play contract (issue #2)

One phone is passed around the table. The app is the moderator.

Files:
- Types: `src/games/werewolf/engine/types.ts`
- Role data: `src/games/werewolf/engine/roles.ts` (`ROLES`, `ROLE_IDS`, `QUICK_PICKS`)
- Engine: `src/games/werewolf/engine/engine.ts`
- Random numbers: `src/games/werewolf/engine/rng.ts`
- Save and load: `src/games/werewolf/engine/storage.ts`
- UI: `src/games/werewolf/WerewolfPage.tsx` at `/werewolf`

The engine is pure: no `Date`, no `Math.random`, no DOM. Time comes in as `now` (ms) on actions. Randomness comes only from `setup.seed` through `rng.ts`.

## 1. Setup

- 5 to 20 players, named in seating order. Seat `i` is player id `i`. Names are trimmed. A name must not be empty or a duplicate (case-insensitive).
- Deck size equals player count. Each role up to `ROLES[id].maxCount`: Villager 20, Werewolf 6, Mason 3, all others 1.
- At least one of Werewolf, Wolf Cub or Lone Wolf.
- `validateSetup` returns every error as a `DeckError`, or `[]` when the setup is valid. `createGame` throws on an invalid setup.
- `balanceScore(deck)` is the sum of `ROLES[r].weight`. Near 0 means fair.
- `QUICK_PICKS` holds four preset 6-player decks. Picking one replaces the deck.
- Settings (`DEFAULT_SETTINGS`), all changeable on the setup screen before the game starts:
  - wolves kill on Night 1: on
  - reveal role on death: off
  - read aloud: off
  - minimum turn: 5 s (1–60)
  - day timer: 180 s (30–1800)

## 2. Dealing

`createGame` returns phase `deal` at seat 0.

- **`dealMode: 'app'`:**
  - Roles are shuffled with the seed (Fisher-Yates over `rng.ts`), so the same seed always gives the same deal.
  - Each seat in turn sees their role privately and sends `seenRole`.
  - After the last seat, the game moves to Night 1, lap 1, seat 0.
- **`dealMode: 'cards'`:**
  - Each seat in turn sends `drawCard` with the role on the card they drew.
  - At the last seat, the drawn roles are compared with the deck as a multiset. If they differ, the result is `{ ok: false, error: 'cardCountMismatch' }` and the state is unchanged.
  - `redeal` clears all draws and goes back to seat 0. It is allowed in the `deal` phase only.
- Wrong action for the phase or mode: `wrongPhase`.

## 3. Night

Nights are numbered from 1.

### Who takes a turn

- **Turn order:** players take turns in seat order, starting at seat 0.
- **Who takes part:** living players.
  - Dead players also take turns, but only if a Ghost was in the dealt deck and reveal on death is off.
  - With reveal on, dead players are skipped.
- **Two laps:**
  - Lap 1 is the main lap.
  - If a Witch was in the dealt deck, a lap 2 follows every night, with the same people in the same order. This happens even if the Witch is dead, so lap 2 gives nothing away.
  - Without a Witch, there is no lap 2.

### How each turn runs

1. `startTurn` with `now` sets `turnStartedAt = now`.
2. `act` with a `TurnInput` whose `kind` is in `currentTurn(state).allowed`.
   - Only one `act` per turn. A second one returns `alreadyActed`.
   - An input not allowed for this turn returns `notAllowed`.
   - A dead or illegal target returns `invalidTarget`.
3. `endTurn` with `now`.
   - It fails with `notActed` if there was no `act`.
   - It fails with `tooSoon` if `now < turnStartedAt + minTurnSeconds * 1000`.
   - Otherwise the next seat's turn starts.
- `currentTurn(state)`:
  - Returns the current `TurnView` in phase `night`, and `null` in every other phase.
  - `canEndAt` is `turnStartedAt + minTurnSeconds * 1000` once the turn has started, and `null` before.
  - `result` is set after the `act`.

### Lap 1: what each player can do (`allowed`)

Every player can do exactly one of the things below each turn.

| Who | `allowed` | Rules |
|---|---|---|
| Plain role or no power left | `cover` | Tap any other living player. It is recorded and has no effect. Applies to Villager, Mason, Minion, Hunter, Tough Guy, Diseased, Prince, Mayor, Village Idiot, Pacifist, Old Man, Lycan, Cursed, Tanner, and an Apprentice Seer who hasn't been promoted. |
| Wolf pack: Werewolf, Wolf Cub, Lone Wolf, and a Cursed who has turned | `wolfKill` | `targetIds` length = the wolf kill count (1, or 2 after a Wolf Cub death). Targets must be living non-pack players, all different. Optional `note`. |
| Wolf pack on Night 1 with wolves kill on Night 1 off, or the night after eating the Diseased | `cover` | Info includes `wolvesCannotHunt` (Diseased night only). |
| Seer, and an Apprentice Seer who has been promoted | `seer` | Result is `isWolf`. |
| Aura Seer | `auraSeer` | Result is `isSpecial`: true for any role except Villager and Werewolf. |
| P.I. | `pi` | Once per game. `null` means skip and saves the use. The result checks the target and both living neighbours in seat order, wrapping around the table. After use, only `cover`. |
| Sorceress | `sorceress` | Result is `isSeer`. True only for the current Seer, which includes a promoted Apprentice Seer. |
| Bodyguard | `bodyguard` | May protect self. Choosing the same target as last night returns `sameTargetTwice`. |
| Priest | `priest` | Once per game. `null` means skip. The blessing lasts until it stops one night attack. After use, only `cover`. |
| Old Hag | `oldHag` | Any living player except self. |
| Spellcaster | `spellcaster` | Any living player except self. Never the same player twice in a game: `sameTargetTwice`. |
| Troublemaker | `troublemaker` | `use: true` only once per game. After use, only `cover`. |
| Cupid | `cupid` on Night 1, `cover` after | Two different living players. Cupid may pick self. |
| Hoodlum | `hoodlum` on Night 1, `cover` after | Two different living players, not self. |
| Doppelgänger | `doppelganger` on Night 1, `cover` after | Any living player except self. |
| Cult Leader | `cultLeader` | Any living player outside the cult, not self. The Cult Leader is in the cult from the start. |
| Witch on lap 1 | `cover` | — |
| Dead Ghost | `ghost` | One letter A–Z, case-insensitive, stored uppercase. Not on Night 1. |
| Other dead players (only when they take turns) | `deadCover` | One letter A–Z. Ignored. |

Ghost on Night 1: the Ghost is alive and gets `cover`.

### `seer` result

`isWolf` is true for Werewolf, Wolf Cub, Lone Wolf, Lycan and a Cursed who has turned. It is false for Minion, Sorceress and everyone else.

A Doppelgänger reads as its current role.

### Wolf pick

- **Info each wolf sees:**
  - `pack`: the living pack, shown every night.
  - `wolfTaps`: earlier wolves' taps this night.
  - `wolfNotes`: earlier wolves' notes this night.
  - `wolfKillCount`
- **Notes:**
  - A note is either a preset (`kill`, `notThem`, `iAmSuspected`, `seerMightBe`, `followMyPick`) with an optional target, or free text.
  - Free text is 1–140 characters, trimmed. Anything else returns `notAllowed`.
- **Final victims:**
  - Count every wolf's taps and take the top `wolfKillCount` players.
  - Ties are broken by the seeded RNG.
  - With no wolf taps, there is no victim.

### Night 1 info

- Wolves see `pack`.
- The Minion sees `pack` on Night 1 only. Wolves never see the Minion.
- Masons see `masons`, the other Masons, on Night 1.
- Lovers see `lover` (their partner) on their first turn after Cupid acts, in lap 2 if there is one or else on Night 2.
- A player added to the cult sees `inCult` on their next turn.
- A Doppelgänger that has taken a role sees `becameRole` on its next turn.

### Lap 2

- **Witch, if alive and with a potion left:** `allowed` is `witch`, and info is `witchVictims`.
  - `witchVictims` lists every player the wolves picked tonight (the final victims), before any protection, including a Tough Guy or Cursed.
  - `heal: true` saves all of `witchVictims`. It uses the heal and is only allowed while the heal is unused.
  - `poisonTargetId` is any living player except the Witch. It uses the poison.
  - Both can be used on the same night.
  - `heal: false` with a `null` poison means pass.
- **Everyone else:** `cover`.

## 4. Dawn (end of last lap)

Steps run in this order:

1. **Protection:**
   - A wolf victim protected by the Bodyguard is saved.
   - Otherwise, a victim with an active Priest blessing is saved, which uses up the blessing.
   - Each save adds a log entry `saved`.
2. **Witch:** the heal saves every `witchVictims` player who was not already saved in step 1 (log entry `saved` by `witch`), so no Cursed, Tough Guy or Diseased effect applies to them. The poison kills its target, and no protection stops it.
3. **Effects on the wolves' targets that weren't saved:**
   - **Cursed:** turns into a Werewolf and joins the pack. Not dead. Log entry `converted`.
   - **Tough Guy:** survives tonight and dies at the end of the next night (cause `toughGuy`).
   - **Diseased:** dies, and the wolves `cannot hunt` next night.
   - **Wolf Cub dies (any cause):** the wolves get two kills next night.
   - **Everyone else:** dies (cause `wolves`).
   - **Tough Guy delay:** a Tough Guy attacked the night before dies now.
   - **Old Man:** dies at the end of night `N = initial pack size + 1`, where the pack is Werewolf, Wolf Cub and Lone Wolf in the dealt deck (cause `oldMan`).
   - **Ghost:** dies at the end of Night 1 (cause `ghost`).
4. **Chain deaths:** loop until no new deaths.
   - A dead lover's partner dies (cause `lover`).
5. **After the deaths:**
   - If the Seer died, the Apprentice Seer becomes the Seer. Log entry `roleChange`.
   - If the Doppelgänger's pick died, the Doppelgänger takes their role and team. Log entry `roleChange`. A Doppelgänger who becomes a wolf joins the pack.
6. **Morning news:**
   - Phase changes to `morning` with `news`.
   - `deaths[].role` is set only if reveal on death is on, or the role is Hunter (always revealed).
   - `sentAway` is the Old Hag's target, `silenced` is the Spellcaster's target, and `ghostLetter` is the Ghost's letter.
   - Deaths are listed in seat order.
7. **Win check** runs, then hunters are resolved. See sections 6 and 7.

`continue` moves the game from `morning` to `hunter` (if any Hunter died), or else to `day`.

## 5. Day

- **Entering the day:** `continue` with `now` moves to `day`, with `endsAt = now + dayTimerSeconds * 1000` and `eliminationsLeft = 2` if the Troublemaker used their power last night, or `1` otherwise.
- **Timer:** the timer is for display only. The engine never acts when it runs out.
- **Voting out:**
  - `voteOut` with a living player eliminates them. `null` means nobody is voted out.
  - Each `voteOut` uses one elimination. When none are left, the day ends.
- **Silenced or sent away:** a player who is silenced or sent away may still be voted out. The vote screen shows a reminder.
- **Prince:** the first time the Prince is voted out, they survive and are revealed. Phase changes to `princeSaved`. That vote still uses an elimination. `continue` returns to `day`, or goes to night if no eliminations are left.
- **Tanner:** if the Tanner is voted out, the game ends at once and the Tanner wins alone.
- **Hunter or lover voted out:** Hunter and lover chains resolve, then the win check runs.
- **Day ends:** the night counter goes up, and Night N+1 starts at lap 1, seat 0.

### Honour system

The app never enforces these. They are shown as reminders on the vote screen:
- Mayor's hand counts twice.
- Village Idiot always votes to eliminate.
- Pacifist always votes to spare.

## 6. Hunter

- **Reveal:** when a Hunter dies from any cause, they are always revealed, and the phase changes to `hunter` with `then` set to where the game goes next.
- **Shooting:** the phone is handed to the Hunter, who taps a target in public. `hunterShoot` takes any living player.
  - The target dies (cause `hunter`).
  - Lover chains and the Prince don't apply to hunter shots. A lover chain from the shot target still applies.
  - The win check runs after the shot.
- **More than one Hunter shot pending:** this can happen with a Doppelgänger. They are resolved in seat order.

## 7. Win check

The win check runs after every batch of deaths and conversions. The first rule that matches ends the game.

The **pack** is the living Werewolves, Wolf Cubs, Lone Wolves, turned Cursed, and Doppelgängers who have become wolves.

1. **Tanner voted out:** `tanner` wins. Only the Tanner wins.
2. **Lovers:** exactly two players are alive, they are the lovers, and they are on opposite teams. `lovers` win, and only they win.
3. **Cult:** the Cult Leader is alive and every living player is in the cult. `cult` wins, and only the Cult Leader wins.
4. **Village:** pack size is 0. `village` wins. The winners are every village-team player, alive or dead.
5. **Wolves:** pack size is at least the number of other living players. `wolves` win.
   - The winners are every wolves-team player, alive or dead, including the Minion and Sorceress.
   - The Lone Wolf wins only if it is the only member of the pack left alive. Otherwise it is left out.
6. **Side winners, added to `sideWinnerIds` on a team win only:** the Hoodlum, if alive and both of its picks are dead.

The Doppelgänger counts as the team of its current role. If it never took a role, it is alone and doesn't win.

`over.result` holds the winner, `winningPlayerIds` sorted by seat, and `sideWinnerIds`.

## 8. Saving the game

- `saveGame` writes `JSON.stringify(state)` under `STORAGE_KEY`.
- `loadGame` returns the parsed state. It returns `null` if the key is missing, the JSON is bad, or `version !== 1`.
- `clearGame` removes the key.
- The UI saves after every successful `apply`, loads on mount, and clears when the user taps New game.

## 9. UI flow and `data-testid`

All of these sit inside `werewolf-page`.

### Setup
| testid | Element |
|---|---|
| `setup-screen` | Setup root |
| `player-name-input-{seat}` | Name input |
| `add-player` | Adds an empty name row |
| `remove-player-{seat}` | Removes the row |
| `role-count-{roleId}` | Current count text for the role |
| `role-add-{roleId}` / `role-remove-{roleId}` | +1 / −1 |
| `quick-pick-{id}` | Applies `QUICK_PICKS` entry |
| `balance-score` | Text: signed score, e.g. `+3`, `0`, `-2` |
| `setup-errors` | List of error messages; absent when valid |
| `setting-wolves-night1`, `setting-reveal-role`, `setting-read-aloud` | Checkboxes |
| `setting-min-turn`, `setting-day-timer` | Number inputs (seconds) |
| `deal-mode-app`, `deal-mode-cards` | Radio buttons |
| `start-game` | Disabled while errors exist |

### Pass-the-phone gate
Each private turn first shows a gate.

| testid | Element |
|---|---|
| `pass-gate` | Gate root |
| `pass-gate-name` | Player name |
| `pass-gate-ready` | "I'm {name}", starts the turn |

### Deal
| testid | Element |
|---|---|
| `deal-role` | Role name (app mode) |
| `deal-role-description` | Role description (app mode) |
| `deal-seen` | Sends `seenRole` |
| `deal-card-option-{roleId}` | Card the player drew (cards mode). One per distinct deck role |
| `deal-mismatch` | Mismatch message |
| `deal-redeal` | Sends `redeal` |

### Night turn
| testid | Element |
|---|---|
| `night-turn` | Turn root |
| `turn-role` | Player's current role name |
| `turn-info` | Info list |
| `target-{playerId}` | Selectable target. Tap toggles selection |
| `confirm-action` | Sends `act` with the selected targets |
| `skip-action` | Sends a `null` act (P.I., Priest) or `troublemaker` `use: false` |
| `troublemaker-use` | Sends `troublemaker` `use: true` |
| `witch-heal`, `witch-poison` | Witch toggles. Poison then needs a target |
| `letter-input` | Ghost / dead letter |
| `wolf-note-preset-{preset}` | Picks preset note |
| `wolf-note-text` | Free text note |
| `turn-result` | Result text after acting |
| `end-turn` | Disabled until acted and `canEndAt` reached; shows countdown |

### Morning
| testid | Element |
|---|---|
| `morning-news` | Morning root |
| `news-death-{playerId}` | One per death; includes role text when revealed |
| `news-no-deaths` | Shown when nobody died |
| `news-sent-away`, `news-silenced`, `news-ghost-letter` | Optional lines |
| `news-continue` | Sends `continue` |

### Hunter
| testid | Element |
|---|---|
| `hunter-screen` | Hunter root |
| `hunter-target-{playerId}` | Target button |
| `hunter-confirm` | Sends `hunterShoot` |

### Day
| testid | Element |
|---|---|
| `day-screen` | Day root |
| `day-timer` | `m:ss` countdown |
| `day-reminders` | Mayor, Village Idiot, Pacifist, sent away and silenced reminders |
| `vote-target-{playerId}` | Living player |
| `vote-confirm` | Sends `voteOut` for the selected player |
| `vote-nobody` | Sends `voteOut` `null` |
| `eliminations-left` | Number |
| `prince-saved` | Prince screen, with `prince-continue` |

### Game over
| testid | Element |
|---|---|
| `game-over` | Game over root |
| `game-winner` | Text: `village`, `wolves`, `tanner`, `cult` or `lovers` |
| `final-role-{playerId}` | Name and role, with dead or alive state |
| `night-log` | Per-night list of actions and deaths |
| `new-game` | Clears the save and returns to setup with the same names |

### Read aloud

When the setting is on, the morning news and the game over text are spoken with `window.speechSynthesis` (if present). Tests should stub it.

## 10. Test plan (input for the test agent)

- **Unit tests (Vitest):**
  - `rng`: determinism and the 0–1 range.
  - `shuffle`: keeps the same multiset, is deterministic.
  - `balanceScore`, `validateSetup` (every `DeckError`), `QUICK_PICKS` (valid and 6 players).
  - Every role's `allowed`, `result` and dawn effect as listed above, plus each `ActionError`.
- **Functional tests (Vitest):**
  - 50 full games, written as a data table: seed, names, deck, settings, a script of actions, and the expected `GameResult` plus key log entries.
  - Together they cover every role at least once, every winner type, every dawn rule, and both deal modes.
- **E2E (Playwright, Pixel 7):** about 6 flows.
  - Use `page.clock` to skip turn and day timers.
  - The flows:
    1. Full pass-the-phone loop to a village win.
    2. A wolf win.
    3. The minimum-turn gate blocks `end-turn`.
    4. A Hunter and Cupid chain.
    5. Refresh mid-night resumes the same turn.
    6. Cards-mode mismatch, then redeal.
