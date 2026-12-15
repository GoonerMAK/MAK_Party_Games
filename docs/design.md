# Design notes

Why the code is the way it is. The code and tests say what it does;

## Home

- Home is a game picker. Adding a game means adding one registry entry; the Home page itself never changes.
- Phone first: cards stack in one column on a 412px-wide screen, with no horizontal scroll.

## Werewolf (pass and play)

One phone goes around the table. The app is the moderator, so nobody has to sit out to run the game.

### Pure engine

The rules engine has no clock, no `Math.random` and no DOM. Time is passed in with each action and randomness comes from a seed. The same seed and the same actions always replay the same game, which is what makes full-game tests possible.

### The phone must not leak

Anyone watching the phone being passed should learn nothing about who holds which role.

- Every player takes a turn each night, in seat order. Players with no power still tap another player as cover, so every turn looks the same.
- Every turn has a minimum length, so a quick turn doesn't give away a role with nothing to do.
- If a Witch was dealt, a second lap runs every night, even after the Witch dies. Otherwise the missing lap would give away that the Witch is dead.
- If a Ghost was dealt and roles stay hidden on death, dead players keep taking turns, so the Ghost's turn doesn't stand out.
- Each private turn starts with a "pass to {name}" gate, so the previous player's screen is never shown to the next one.

### House rules

Werewolf rules vary between editions. These are the choices made here:

- The Seer sees Lycan as a wolf, and sees Minion and Sorceress as not wolves.
- The Aura Seer sees every role except Villager and Werewolf as special.
- The P.I. checks the target plus both living neighbours, wrapping around the table.
- The Witch sees every wolf victim before any protection, and one heal saves all of them.
- Bodyguard protection is applied before the Priest's blessing, and the blessing only gets used up when it actually saves someone.
- A Hunter is always revealed on death, even when roles are hidden.
- A dying Hunter shoots before the win check, so his shot can still save the village.
- The Ghost keeps its turn after death even when roles are revealed, otherwise the role would do nothing.
- Once every living player has been silenced, the Spellcaster taps for cover instead, so the night can't get stuck.
- The Witch can't heal on a night with no victims, so the heal isn't wasted.
- A deck needs fewer wolves than everyone else, otherwise the wolves win before anyone plays.
- The Old Man dies after (starting pack size + 1) nights.
- Voting out the Prince still uses up an elimination.
- The Doppelgänger joins the team of the role it copies. If it never copies a role, it can't win.
- The Lone Wolf only wins as the last wolf standing.
- The Hoodlum is a side winner only: alive, with both picks dead, when a team wins.
- The win check runs in this order, and the first match ends the game: Tanner voted out, Lovers, Cult, Village, Wolves.

### Left to the players on purpose

- The day timer is only a display. The engine never ends the day by itself, so the table decides when talking stops.
- When votes happen out loud (pass-the-phone and hands-up rooms), the Mayor's double vote, the Village Idiot always voting to eliminate and the Pacifist always voting to spare are reminders only, because the app can't see the hands.
- A silenced or sent-away player can still be voted out. The app shows a reminder and leaves the rest to the table.

## Rooms (own-phone play)

- Rooms aren't tied to a game, so every future game reuses the same lobby.
- No accounts: a seat belongs to the phone, so a locked screen or lost signal never costs a player their seat.
- Removing a player is for fixing mistakes, not stopping pranks, so there's no ban list.
- Late arrivals watch, then play the next game. Rooms outlive a game so the group keeps one code.
- Seat dragging is hand-written instead of using a library, to keep phones fast and the bundle small.
- The Cloudflare Vite plugin stays on 1.x, because 2.x drops `wrangler.jsonc`. Moving to 2.x is its own change.
- Games run on the room server, not the host's phone, so no phone can learn another player's role, even from the data it receives, and the game survives the host leaving.
- Each game plugs into the room as its own module, so the room never needs to know a game's rules.
- Seats are fixed once a game starts, because roles are tied to seats.
- If the host's phone is gone for 30 seconds, any seated player who is online can take over, in the lobby or mid-game. The wait stops a locked screen from costing the host their role, and the first tap wins so two players can't both become host.
- Steps that move on by themselves keep running while the host is away. Only host-only buttons wait, so a missing host never freezes the night.
- A returning old host is a normal player, so the room never has two hosts.

### Werewolf night in a room

- Everyone acts at once and the night waits for the slowest tap, so finishing early gives nothing away.
- The room collects the night's choices, then plays them through the same engine as pass-the-phone mode, so every role keeps one set of rules.
- A night timer skips anyone still acting, so one idle or offline phone can't stall the game.
- Wolves lock by agreeing, not with a button, because someone always forgets to press it.
- The Witch gets extra time after the wolves, and the clock includes it whenever a Witch is in the deck, so the clock never shows when the wolves finished.
- The Witch's extra time starts once both the wolves are done and she has made her first tap, so a slow Witch doesn't lose her potions without seeing them.
- Secret chats (wolves, lovers) are night only: at night every phone is busy, by day typing at the table would expose a team.
- In rooms the wolves' chat replaces the one-off note, so there's one place to talk. Pass-the-phone keeps the note, because one shared phone can't hold a private chat.
- Chat members are worked out from current roles each time, so a Cursed who turns joins the pack's chat, and dead players lose access.
- The lovers' chat opens as soon as Cupid picks, so the lovers can talk on Night 1.
- "Share my role" sends the sender's true role, so a lover can prove it. Typed messages can still bluff.
- Messages are capped at 140 characters and 30 per player per night, so the room's saved state stays small.

### Werewolf day in a room

- The host moves the room on from the morning news, so the table hears it before the day starts. A fallback moves on by itself, so an idle host can't stall the game.
- The Hunter's shot has a time limit, and no pick means no shot. One idle phone can't stall the game, the same as at night.
- Only the host controls the day timer. Like in pass-and-play, it's only a display.
- Only the host's phone reads aloud, so the room hears one voice.
- Phones never receive the "wolves can't hunt tonight" flag. It would tell everyone the Diseased was eaten.
- A lover who dies from the Hunter's shot is announced as "died too", without saying why, so the shot doesn't reveal who the lovers are.

### Werewolf vote in a room

- The host opens the vote, so nobody votes before the table has talked.
- Votes show live by name, so the table can argue over them, but totals only appear once the vote closes. Live totals would reveal the Mayor straight away.
- Most votes wins. Abstain is a vote to skip; a missing vote counts for nothing, so a host closing early can't tip the result.
- Abstain wins any tie it's part of, so a split village errs on the side of no elimination. A tie between players is broken at random by the game's seeded randomness, and every phone is told it was random.
- Once everyone has voted, the vote closes after a short countdown that doesn't restart on changes, which leaves room for last-second switches.
- Hands-up rooms and pass-the-phone get the same random tie-break through a Tie button, so ties settle the same way in every mode.
- Self-votes are allowed, so a Tanner can try to get themselves voted out.
