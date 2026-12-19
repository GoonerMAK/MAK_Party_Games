# Design notes

Why the code is the way it is. The code and tests say what it does.

## Home

- Adding a game means adding one registry entry; the Home page never changes.

## Look and feel

- Tailwind and lucide icons only, no component libraries, so phones stay fast while matching the Expenditure app's look.
- Colours follow the game by default: night screens are dark and day screens light, on every phone at once, so the table feels night fall. Outside a game, the phone's own setting wins. Each phone can lock Light or Dark from the header button instead; the choice stays on that phone.
- Amber marks the main action and red only means danger, so red always reads as bad news.
- Motion is CSS only and short, so it costs no JavaScript and never slows a turn. It switches off when the phone asks for reduced motion.
- Only choices that count vibrate (a night choice, a vote, a role reveal), so a buzz means something happened.

## Werewolf engine

- Pure: no clock, randomness or DOM, so the same seed and actions replay the same game and whole games can be tested.
- One engine serves both modes, so every role keeps one set of rules.
- Nothing may leak who holds which role: powerless players tap for cover, turns have a minimum length, the Witch's round and dead players' turns run even when they'd be empty, and phones never get hidden facts (causes of death, the Diseased hint).
- House rules where editions differ: see the role tests. Choices worth knowing: a dying Hunter shoots before the win check; the Ghost keeps its turn when roles are revealed; a deck needs fewer wolves than everyone else.
- Cupid links the lovers at the deal, not on Night 1, so a wolf who is a lover always knows before choosing a victim, wherever they sit. On one phone every role screen waits the minimum turn time, so Cupid's extra taps don't stand out.
- Some rules stay with the table on purpose: the day timer never ends the day, and out-loud votes only remind about the Mayor, Village Idiot and Pacifist.

## Rooms

- Rooms aren't tied to a game, and a game runs on the server, not the host's phone, so no phone can learn another's role and the game survives the host leaving.
- No accounts: a seat belongs to the phone, so a locked screen never costs a seat.
- Removing a player fixes mistakes; there's no ban list.
- Rooms outlive a game so the group keeps one code; late arrivals watch, then join the next game.
- If the host's phone is gone, another player can take over after a short wait. The old host returns as a normal player, so there's never two hosts.
- Steps that move on by themselves keep running without a host, so nothing freezes.
- The Cloudflare Vite plugin stays on 1.x, because 2.x drops `wrangler.jsonc`.

## Werewolf in a room

- Everyone acts at once and the night waits for the slowest tap or a timer, so finishing early gives nothing away and one idle phone can't stall it.
- Wolves lock in by agreeing, not with a button. The Witch's extra time is always on the clock, so it never shows when the wolves finished.
- Chats are night only and private to their members (wolves, lovers); typing by day would expose a team. In rooms the chat replaces the wolf note.
- Only the host's phone reads aloud, so the room hears one voice.
- Votes show live by name, but totals only at the close, since live totals would reveal the Mayor.
- Most votes wins; Abstain wins any tie it's in, so a split village eliminates nobody. Ties between players are broken at random, in every mode, and every phone is told.
